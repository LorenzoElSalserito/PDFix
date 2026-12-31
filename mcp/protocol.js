/**
 * Il Model Context Protocol, senza trasporto: entra un messaggio JSON-RPC, esce
 * la sua risposta.
 *
 * Parla due forme. In quella attuale (2026-07-28) non si negozia nulla: ogni
 * richiesta dichiara in `_meta` la versione e le capacità del client, e
 * `server/discover` dice che cosa offre il server. Gli assistenti che aprono
 * ancora con `initialize` (2025-11-25 e 2025-06-18) ricevono quella stretta di
 * mano, che vale per il resto del processo. Fra una richiesta e l'altra non
 * resta altro.
 */

const MCP_VERSION = '2026-07-28'
const MCP_LEGACY_VERSIONS = ['2025-11-25', '2025-06-18']

const META = 'io.modelcontextprotocol/'
/** Per quanto il client può tenere l'elenco: poco, perché permessi e funzionalità possono cambiare. */
const TTL_MS = 60_000

export const RPC = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
  unsupportedVersion: -32022,
}

/** Rifiuto che l'assistente deve leggere, per correggersi o dirlo alla persona: non è un errore di protocollo. */
export class ToolError extends Error {}

class RpcError extends Error {
  constructor(code, message, data) {
    super(message)
    this.code = code
    this.data = data
  }
}

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
const isId = (value) => typeof value === 'string' || Number.isInteger(value)

/** Un errore su un messaggio di cui non si è letto l'id non ne ha uno. */
export function errorResponse(id, code, message, data) {
  return { jsonrpc: '2.0', ...(id === undefined ? {} : { id }), error: { code, message, ...(data === undefined ? {} : { data }) } }
}

/**
 * @typedef {object} McpTool
 * @property {string} name
 * @property {string} title
 * @property {string} description
 * @property {object} inputSchema
 * @property {object} annotations
 * @property {(args: object, signal: AbortSignal) => Promise<unknown>} run risultato serializzabile; lancia `ToolError`
 *
 * @param {object} options
 * @param {{name: string, title: string, version: string}} options.info
 * @param {string} options.instructions
 * @param {() => Promise<McpTool[]>} options.tools strumenti offerti adesso, in ordine fisso: richiesti a ogni messaggio
 * @param {(error: unknown) => void} [options.onFailure] errori imprevisti, per il log
 */
export function createMcpServer({ info, instructions, tools, onFailure }) {
  // Acceso da `initialize`: da lì in poi le richieste non portano metadati.
  let legacy = false

  /** La richiesta è nella forma attuale? Senza metadati è malformata, a meno che il client abbia aperto con `initialize`. */
  function isModern(method, params) {
    const meta = isObject(params._meta) ? params._meta : {}
    const version = meta[`${META}protocolVersion`]
    if (version === undefined && method === 'initialize') legacy = true
    if (version === undefined && legacy && method !== 'server/discover') return false
    if (typeof version !== 'string') {
      throw new RpcError(RPC.invalidParams, `Missing _meta field ${META}protocolVersion`)
    }
    if (version !== MCP_VERSION) {
      throw new RpcError(RPC.unsupportedVersion, 'Unsupported protocol version', { supported: [MCP_VERSION], requested: version })
    }
    if (!isObject(meta[`${META}clientCapabilities`])) {
      throw new RpcError(RPC.invalidParams, `Missing _meta field ${META}clientCapabilities`)
    }
    return true
  }

  async function call(params, signal) {
    const tool = (await tools()).find((item) => item.name === params.name)
    if (!tool) throw new RpcError(RPC.invalidParams, `Unknown tool: ${String(params.name)}`)
    const args = params.arguments === undefined ? {} : params.arguments
    if (!isObject(args)) throw new RpcError(RPC.invalidParams, 'arguments must be an object')
    const content = (text, isError) => ({ content: [{ type: 'text', text }], isError })
    try {
      return content(JSON.stringify(await tool.run(args, signal), null, 2), false)
    } catch (error) {
      if (error instanceof ToolError) return content(error.message, true)
      if (signal.aborted) return content('Cancelled', true)
      onFailure?.(error)
      return content('The tool failed. Nothing more is known; try again or ask the person to check PDFix.', true)
    }
  }

  async function answer(method, params, modern, signal) {
    const complete = (result) => (modern ? { resultType: 'complete', ...result, _meta: { [`${META}serverInfo`]: info } } : result)
    const cached = (result) => complete(modern ? { ...result, ttlMs: TTL_MS, cacheScope: 'private' } : result)
    const capabilities = { tools: { listChanged: false } }

    switch (method) {
      case 'server/discover':
        return cached({ supportedVersions: [MCP_VERSION], capabilities, instructions })
      case 'tools/list':
        return cached({ tools: (await tools()).map(({ run: _run, ...tool }) => tool) })
      case 'tools/call':
        return complete(await call(params, signal))
      default:
    }
    if (!modern && method === 'initialize') {
      const asked = params.protocolVersion
      return {
        protocolVersion: MCP_LEGACY_VERSIONS.includes(asked) ? asked : MCP_LEGACY_VERSIONS[0],
        capabilities,
        serverInfo: info,
        instructions,
      }
    }
    if (!modern && method === 'ping') return {}
    throw new RpcError(RPC.methodNotFound, `Method not found: ${method}`)
  }

  return {
    /** Risposta a `message`, o `null` per una notifica. Il segnale ferma lo strumento in corso. */
    async handle(message, signal) {
      if (!isObject(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
        const id = isObject(message) && isId(message.id) ? message.id : undefined
        return errorResponse(id, RPC.invalidRequest, 'Invalid request')
      }
      if (!('id' in message)) return null
      if (!isId(message.id)) return errorResponse(undefined, RPC.invalidRequest, 'The id must be a string or an integer')
      const { id, method } = message
      try {
        const params = message.params === undefined ? {} : message.params
        if (!isObject(params)) throw new RpcError(RPC.invalidParams, 'params must be an object')
        const modern = isModern(method, params)
        return { jsonrpc: '2.0', id, result: await answer(method, params, modern, signal) }
      } catch (error) {
        if (error instanceof RpcError) return errorResponse(id, error.code, error.message, error.data)
        onFailure?.(error)
        return errorResponse(id, RPC.internal, 'Internal error')
      }
    },
  }
}
