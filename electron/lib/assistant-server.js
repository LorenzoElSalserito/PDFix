/**
 * Il server MCP, come lo avvia un assistente IA installato su questo computer.
 */

import { realpathSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'

const SERVER_FILE = 'pdfix-mcp.cjs'

/**
 * Dove il sistema nega gli spazi dei nomi (Ubuntu 24.04 e successivi) il
 * lanciatore dentro l'AppImage mette `--no-sandbox` prima di tutto, e la
 * modalità Node lo rifiuta. Se lo trova già fra gli argomenti non aggiunge
 * niente: dopo il file del server arriva solo al server, che lo ignora.
 */
const APPIMAGE_ARGUMENTS = ['--no-sandbox']

/**
 * Mette il server di questa versione in un posto fisso e ne restituisce il
 * percorso: un'AppImage si monta ogni volta altrove, quindi un assistente non
 * può usare la copia dentro l'app.
 *
 * @param {{source: string, dataDir: string}} options file dell'app e cartella delle preferenze
 */
export async function installAssistantServer({ source, dataDir }) {
  const folder = path.join(dataDir, 'mcp')
  const target = path.join(folder, SERVER_FILE)
  const content = await readFile(source)
  const current = await readFile(target).catch(() => null)
  if (current?.equals(content)) return target
  await mkdir(folder, { recursive: true })
  // Attraverso un secondo file: chi avvia il server adesso non ne legge mai metà.
  const temporary = `${target}.${process.pid}.tmp`
  await writeFile(temporary, content)
  await rename(temporary, target)
  return target
}

/** La cartella può passare da un collegamento, per esempio quella temporanea; il percorso del programma no. */
function inside(folder, execPath) {
  if (!folder) return false
  let real = folder
  try {
    real = realpathSync(folder)
  } catch {
    // È la cartella di un altro programma, già chiuso.
  }
  return execPath.startsWith(`${real}/`)
}

/**
 * Comando di avvio: l'eseguibile di PDFix in modalità Node, così non serve
 * installare altro. La versione portabile per Windows non si può
 * avviare così: si scompatta ogni volta altrove, quindi non ha un comando.
 *
 * @param {{source: string, dataDir: string, execPath?: string, env?: NodeJS.ProcessEnv, platform?: NodeJS.Platform}} options
 * @returns {Promise<{command: string, args: string[], env: Record<string, string>, platform: string} | null>}
 */
export async function assistantLaunch({ source, dataDir, execPath = process.execPath, env = process.env, platform = process.platform }) {
  // Un'app avviata da un'altra AppImage o da una versione portabile ne eredita le variabili: contano solo se sono di questo programma.
  const portable = env.PORTABLE_EXECUTABLE_APP_FILENAME?.toLowerCase() === 'pdfix'
  if (portable) return null
  const appImage = inside(env.APPDIR, execPath) ? env.APPIMAGE : undefined
  return {
    command: appImage ?? execPath,
    args: [await installAssistantServer({ source, dataDir }), ...(appImage ? APPIMAGE_ARGUMENTS : [])],
    env: { ELECTRON_RUN_AS_NODE: '1', PDFIX_DATA_DIR: dataDir },
    platform,
  }
}
