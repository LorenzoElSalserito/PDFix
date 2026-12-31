/**
 * Ingresso di `dist/mcp/pdfix-mcp.cjs`, il server MCP che un assistente IA avvia:
 *   ELECTRON_RUN_AS_NODE=1 PDFIX_DATA_DIR=<preferenze di PDFix> <PDFix> pdfix-mcp.cjs
 *
 * Non apre finestre, porte o connessioni: le richieste arrivano dal suo
 * ingresso e le risposte escono dalla sua uscita. Lavora solo finché le
 * preferenze lo permettono.
 *
 * Lo stesso file, avviato con `fork`, è il motore PDF di una richiesta: così il
 * server è un file solo, che si può copiare fuori dall'app.
 */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { version } from '../package.json'
import { createEngineClient } from '../electron/lib/engine-client.js'
import { defaultSettings, effectiveMemoryLimitMb, normalizeSettings } from '../electron/lib/settings-schema.js'
import { openFolders } from './folders.js'
import { createMcpServer } from './protocol.js'
import { serveStdio } from './stdio.js'
import { toolsFor } from './tools.js'

const INSTRUCTIONS =
  'PDFix works on the PDFs of this computer, only in the folders the person chose. ' +
  'Every operation creates a new file and leaves the originals as they are. ' +
  'Passwords, certificates and signatures stay with the person, in the app. ' +
  'Operations that create files are offered only when the person allows it in PDFix.'

const log = (text) => process.stderr.write(`[PDFix MCP] ${text}\n`)

/**
 * Preferenze dell'app, rilette a ogni richiesta: una scelta fatta nella
 * finestra delle impostazioni vale subito. Un file illeggibile significa «niente».
 */
async function readSettings(dataDir) {
  try {
    return normalizeSettings(JSON.parse(await readFile(path.join(dataDir, 'settings.json'), 'utf8')))
  } catch {
    return defaultSettings()
  }
}

async function serve() {
  const dataDir = process.env.PDFIX_DATA_DIR
  if (!dataDir) {
    log('Copy the configuration again from PDFix, Settings > AI assistants.')
    return 2
  }
  const allowed = async () => (await readSettings(dataDir)).assistantAccess !== 'off'
  const notAllowed = () => log('PDFix does not let assistants in: turn this on in Settings > AI assistants.')
  if (!(await allowed())) {
    notAllowed()
    return 1
  }

  // Fermato con un segnale, o rimasto senza nessuno a cui rispondere, non deve lasciare file a metà: il lavoro in corso si interrompe e pulisce.
  const quit = new AbortController()
  process.stdout.on('error', () => quit.abort())
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.once(signal, () => quit.abort())

  let settings
  const engine = createEngineClient({
    engineEntry: process.argv[1],
    memoryLimitMb: () => effectiveMemoryLimitMb(settings),
    timeoutMs: () => settings.processTimeoutSec * 1000,
  })
  const server = createMcpServer({
    info: { name: 'pdfix', title: 'PDFix', version },
    instructions: INSTRUCTIONS,
    tools: async () => {
      settings = await readSettings(dataDir)
      return toolsFor({ settings, engine, folders: await openFolders(settings.assistantFolders) })
    },
    onFailure: (error) => log(String(error)),
  })
  const end = await serveStdio({
    input: process.stdin,
    output: process.stdout,
    server,
    allowed,
    quit: quit.signal,
  })
  if (end === 'refused') notAllowed()
  // Le risposte ancora in uscita: chiudere adesso taglierebbe l'ultima.
  await new Promise((sent) => process.stdout.write('', () => sent()))
  return end === 'refused' ? 1 : 0
}

if (typeof process.send === 'function') {
  void import('../core/child.js')
} else {
  serve().then(
    (code) => process.exit(code),
    (error) => {
      log(String(error))
      process.exit(1)
    },
  )
}
