/**
 * Byte dei documenti per il visualizzatore, a intervalli.
 *
 * Il renderer non riceve mai un file intero né sceglie un percorso: apre un
 * documento già nel registro (`documents`) e ottiene un handle opaco, poi
 * chiede intervalli `[begin, end)` di quell'handle. pdf.js legge così solo ciò
 * che serve alle pagine mostrate, e un PDF da centinaia di MB non attraversa
 * il confine di processo (docs/studi/VIEWER.md §6.2).
 *
 * Ogni handle appartiene a una pagina (`owner`, l'id del suo `webContents`):
 * un'altra pagina non può leggerlo, e alla chiusura o al ricaricamento della
 * pagina il canale li chiude tutti (`closeAll`). Il modulo non importa
 * Electron, così si prova su file veri con `node --test`.
 */

import { randomUUID } from 'node:crypto'
import { open as openFile } from 'node:fs/promises'
import path from 'node:path'
import { engineError } from '../../core/errors.js'
import { isSupportedFile } from './pdf-files.js'

/**
 * Massimo per una lettura: multiplo dei blocchi di pdf.js (256 KB), che si
 * aspetta pezzi allineati. Il renderer spezza le richieste più grandi.
 */
export const MAX_READ_BYTES = 4 * 1024 * 1024

/** Documenti aperti insieme da una pagina: oltre, è una perdita di handle. */
export const MAX_OPEN_PER_OWNER = 16

const isOffset = (value) => Number.isSafeInteger(value) && value >= 0

/**
 * @param {{documents: {has: (filePath: string) => boolean}}} options
 */
export function createViewerFiles({ documents }) {
  /** @type {Map<string, {file: import('node:fs/promises').FileHandle, size: number, owner: number, filePath: string}>} */
  const handles = new Map()

  const ownedBy = (owner) => [...handles].filter(([, entry]) => entry.owner === owner).map(([id]) => id)

  async function release(id) {
    const entry = handles.get(id)
    if (!entry) return false
    handles.delete(id)
    await entry.file.close().catch(() => {})
    return true
  }

  return {
    /**
     * @param {number} owner id della pagina che apre
     * @param {string} filePath percorso già autorizzato
     * @returns {Promise<{handle: string, size: number, name: string}>}
     * @throws {import('../../core/errors.js').EngineError}
     */
    async open(owner, filePath) {
      if (!documents.has(filePath)) throw engineError('files.notAllowed', { path: String(filePath) })
      // Estensione e primi byte: il visualizzatore mostra solo PDF.
      if (path.extname(filePath).toLowerCase() !== '.pdf' || !isSupportedFile(filePath)) {
        throw engineError('files.unsupported', { path: filePath })
      }
      if (ownedBy(owner).length >= MAX_OPEN_PER_OWNER) {
        throw engineError('viewer.tooManyOpen', { max: MAX_OPEN_PER_OWNER })
      }

      let file
      try {
        file = await openFile(filePath, 'r')
      } catch {
        throw engineError('files.unreadable', { path: filePath })
      }
      const { size } = await file.stat()
      const id = randomUUID()
      handles.set(id, { file, size, owner, filePath })
      return { handle: id, size, name: path.basename(filePath) }
    },

    /**
     * Intervallo `[begin, end)` di un documento aperto dalla stessa pagina.
     *
     * @returns {Promise<Uint8Array>}
     */
    async read(owner, id, begin, end) {
      const entry = typeof id === 'string' ? handles.get(id) : undefined
      if (!entry || entry.owner !== owner) throw engineError('viewer.unknownHandle')
      if (!isOffset(begin) || !isOffset(end) || end <= begin || end > entry.size || end - begin > MAX_READ_BYTES) {
        throw engineError('viewer.invalidRange', { begin: String(begin), end: String(end), size: entry.size })
      }

      const length = end - begin
      // Un `Uint8Array` con il proprio buffer, non un `Buffer` del pool: il clone
      // dell'IPC copia l'intero ArrayBuffer sottostante, che conterrebbe altri dati.
      const bytes = new Uint8Array(length)
      let filled = 0
      while (filled < length) {
        const { bytesRead } = await entry.file.read(bytes, filled, length - filled, begin + filled)
        // Il file si è accorciato dopo l'apertura: i byte mancanti non esistono più.
        if (bytesRead === 0) throw engineError('files.unreadable', { path: entry.filePath })
        filled += bytesRead
      }
      return bytes
    },

    /** Chiude un handle della pagina; `false` se non esiste (già chiuso). */
    async close(owner, id) {
      const entry = typeof id === 'string' ? handles.get(id) : undefined
      if (!entry || entry.owner !== owner) return false
      return release(id)
    },

    /** Chiude tutti gli handle di una pagina: chiusura o ricaricamento. */
    async closeAll(owner) {
      const ids = ownedBy(owner)
      await Promise.all(ids.map(release))
      return ids.length
    },

    /** Handle aperti da una pagina (diagnostica e test). */
    openCount(owner) {
      return ownedBy(owner).length
    },
  }
}

/**
 * Lega gli handle di una pagina alla sua vita: si chiudono quando il
 * `webContents` viene distrutto o la pagina principale naviga altrove (un
 * ricaricamento compreso), anche se il renderer non ha fatto in tempo a
 * chiamare `viewer:close`. Una navigazione nello stesso documento (ancora,
 * `history.pushState`) non conta.
 *
 * @param {ReturnType<typeof createViewerFiles>} files
 * @param {import('electron').WebContents} contents
 */
export function releaseWithPage(files, contents) {
  const owner = contents.id
  contents.once('destroyed', () => files.closeAll(owner))
  contents.on('did-start-navigation', (details) => {
    if (details?.isMainFrame && !details.isSameDocument) files.closeAll(owner)
  })
  return owner
}
