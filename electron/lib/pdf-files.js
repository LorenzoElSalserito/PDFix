/**
 * Validazione e descrizione dei file scelti dall'utente.
 *
 * Il controllo avviene nel processo main, prima che un percorso raggiunga il
 * motore: il renderer non è mai la fonte di verità su cosa sia un file valido.
 * L'estensione da sola non basta — si leggono i primi byte, così un `.pdf` che
 * PDF non è viene fermato subito.
 */

import { closeSync, openSync, readSync, statSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { IMAGE_EXTENSIONS } from '../../core/catalog.js'
import { engineError } from '../../core/errors.js'

/** Firme riconosciute, in byte, per ogni tipo accettato. */
const SIGNATURES = {
  '.pdf': [[0x25, 0x50, 0x44, 0x46, 0x2d]], // %PDF-
  '.jpg': [[0xff, 0xd8, 0xff]],
  '.jpeg': [[0xff, 0xd8, 0xff]],
  '.png': [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
}

/** Estensioni che l'applicazione sa aprire, in qualunque operazione. */
export const ACCEPTED_EXTENSIONS = ['.pdf', ...IMAGE_EXTENSIONS]

function readHeader(filePath, length) {
  let descriptor
  try {
    descriptor = openSync(filePath, 'r')
  } catch {
    return null
  }
  try {
    const header = Buffer.alloc(length)
    const read = readSync(descriptor, header, 0, length, 0)
    return read === length ? header : null
  } catch {
    return null
  } finally {
    closeSync(descriptor)
  }
}

/** Il file esiste e il suo contenuto corrisponde davvero all'estensione? */
export function isSupportedFile(filePath) {
  if (typeof filePath !== 'string') return false
  const extension = path.extname(filePath).toLowerCase()
  const signatures = SIGNATURES[extension]
  if (!signatures) return false

  const length = Math.max(...signatures.map((signature) => signature.length))
  const header = readHeader(filePath, length)
  if (!header) return false

  return signatures.some((signature) => signature.every((byte, index) => header[index] === byte))
}

/**
 * @param {string[]} filePaths
 * @returns {{path: string, name: string, size: number, kind: 'pdf'|'immagine'}[]}
 * @throws {import('../../core/errors.js').EngineError} se un percorso non è un file supportato
 */
export function describeFiles(filePaths) {
  if (!Array.isArray(filePaths)) throw engineError('files.invalidList')
  return filePaths.map((filePath) => {
    if (!isSupportedFile(filePath)) throw engineError('files.unsupported', { path: String(filePath) })
    const extension = path.extname(filePath).toLowerCase()
    return {
      path: filePath,
      name: path.basename(filePath),
      size: statSync(filePath).size,
      kind: extension === '.pdf' ? 'pdf' : 'immagine',
    }
  })
}

/**
 * Percorso di un file trascinato nella finestra.
 *
 * Il preload invia per ogni `File` il percorso che `webUtils.getPathForFile`
 * ricava dal sistema operativo e il nome. Il percorso è l'unica fonte valida:
 * il nome lo decide chi costruisce il `File`, quindi un nome — anche assoluto —
 * non diventa mai un percorso, salvo sotto test, dove viene cercato per
 * `basename` nella cartella dell'automazione (nessuna risalita).
 *
 * @param {{path?: string, name?: string}} entry
 * @param {string|null} dropDir cartella dei file trascinati sotto test
 * @returns {string}
 * @throws {import('../../core/errors.js').EngineError} se il file non ha un percorso utilizzabile
 */
export function droppedFilePath(entry, dropDir = null) {
  const { path: filePath, name } = entry ?? {}
  if (typeof filePath === 'string' && filePath !== '') return filePath
  if (dropDir && typeof name === 'string' && name !== '') return path.join(dropDir, path.basename(name))
  throw engineError('files.unsupported', { path: typeof name === 'string' ? name : '' })
}

/** Limite oltre il quale l'anteprima non vale il trasferimento dei byte. */
export const MAX_PREVIEW_MB = 100

/**
 * Contenuto di un file, per l'anteprima nell'interfaccia.
 *
 * È l'unico caso in cui i byte di un documento arrivano al renderer. Il file
 * deve essere stato messo in mano all'applicazione dall'utente o da
 * un'operazione (`documents`), essere di un tipo che l'applicazione sa aprire
 * — si leggono i primi byte, l'estensione non basta — e non essere enorme,
 * perché attraversa il confine di processo per intero.
 *
 * @param {string} filePath
 * @param {{has: (filePath: string) => boolean}} documents registro dei documenti
 * @returns {Promise<Buffer>}
 * @throws {import('../../core/errors.js').EngineError}
 */
export async function readPreviewBytes(filePath, documents) {
  if (!documents.has(filePath)) throw engineError('files.notAllowed', { path: String(filePath) })
  if (!isSupportedFile(filePath)) throw engineError('files.unsupported', { path: filePath })
  const { size } = await stat(filePath)
  if (size > MAX_PREVIEW_MB * 1024 * 1024) {
    throw engineError('preview.tooLarge', { size: Math.round(size / 1024 / 1024), max: MAX_PREVIEW_MB })
  }
  return readFile(filePath)
}
