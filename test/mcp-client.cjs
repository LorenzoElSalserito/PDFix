const { spawn } = require('node:child_process')
const { createInterface } = require('node:readline')

const VERSION = '2026-07-28'
const META = {
  'io.modelcontextprotocol/protocolVersion': VERSION,
  'io.modelcontextprotocol/clientInfo': { name: 'pdfix-test', version: '1' },
  'io.modelcontextprotocol/clientCapabilities': {},
}

/**
 * Avvia un server MCP con la configurazione che PDFix dà agli assistenti; di
 * questo processo passa solo l'ambiente che ha anche un'app desktop.
 */
function startAssistantServer({ command, args, env }) {
  const { PATH, HOME, USERPROFILE, SystemRoot, TEMP, TMPDIR } = process.env
  const base = Object.fromEntries(Object.entries({ PATH, HOME, USERPROFILE, SystemRoot, TEMP, TMPDIR }).filter(([, value]) => value))
  const child = spawn(command, args, { env: { ...base, ...env }, stdio: ['pipe', 'pipe', 'pipe'] })
  const waiting = new Map()
  const strangers = []
  let stderr = ''
  let nextId = 1
  child.stderr.on('data', (chunk) => (stderr += String(chunk)))
  createInterface({ input: child.stdout }).on('line', (line) => {
    let message = null
    try {
      message = JSON.parse(line)
    } catch {
      // Finisce fra gli estranei: dall'uscita possono arrivare solo messaggi del protocollo.
    }
    const resolve = message && waiting.get(message.id)
    if (!resolve) return strangers.push(line)
    waiting.delete(message.id)
    resolve(message)
  })
  const exited = new Promise((resolve) => child.on('exit', (code) => resolve(code)))
  const failed = new Promise((_, reject) => child.on('error', reject))
  failed.catch(() => {})

  const send = (method, params) => {
    const id = nextId++
    const answer = new Promise((resolve) => waiting.set(id, resolve))
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
    return Promise.race([
      answer,
      failed,
      exited.then((code) => Promise.reject(new Error(`The server ended (${code}): ${stderr}`))),
    ])
  }
  const modern = (method, params = {}) => send(method, { ...params, _meta: META })
  return {
    exited,
    /** Righe in uscita che non rispondono a nessuna richiesta: mai nessuna. */
    strangers,
    /** Una richiesta come nelle versioni che aprono con `initialize`. */
    legacy: send,
    modern,
    tools: async () => (await modern('tools/list')).result.tools.map((tool) => tool.name),
    async call(name, args = {}) {
      const { result, error } = await modern('tools/call', { name, arguments: args })
      if (error) throw new Error(error.message)
      const [{ text }] = result.content
      if (result.isError) throw new Error(text)
      return JSON.parse(text)
    },
    /** Annulla la richiesta con questo id, o l'ultima inviata. */
    cancel: (requestId = nextId - 1) =>
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId } })}\n`),
    close() {
      child.stdin.end()
      return exited
    },
    kill: (signal) => child.kill(signal),
  }
}

module.exports = { startAssistantServer }
