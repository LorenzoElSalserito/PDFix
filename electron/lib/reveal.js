/**
 * «Mostra nella cartella» per i file che PDFix conosce.
 *
 * Il renderer chiede di mostrare un percorso nel file manager del sistema; il
 * main lo fa solo per i documenti del registro (scelti, trascinati o prodotti
 * da `pdf:run`): una pagina compromessa non può far aprire cartelle a caso
 * (VIEWER V.12, DESIGN-BRIEF D18). Il modulo non importa Electron: la
 * funzione che apre il file manager arriva da fuori, così si prova con
 * `node --test`.
 */

import { existsSync } from 'node:fs'
import path from 'node:path'
import { engineError } from '../../core/errors.js'

/**
 * @param {unknown} filePath percorso chiesto dal renderer
 * @param {object} options
 * @param {{has: (filePath: string) => boolean}} options.documents registro dei documenti
 * @param {(filePath: string) => void} options.show `shell.showItemInFolder`
 * @returns {{ok: true, path: string}}
 * @throws {import('../../core/errors.js').EngineError} `files.notAllowed`, `files.unreadable`
 */
export function revealDocument(filePath, { documents, show }) {
  if (typeof filePath !== 'string' || !documents.has(filePath)) {
    throw engineError('files.notAllowed', { path: String(filePath) })
  }
  const absolute = path.resolve(filePath)
  // Spostato o cancellato dopo l'operazione: meglio dirlo che aprire una cartella a vuoto.
  if (!existsSync(absolute)) throw engineError('files.unreadable', { path: absolute })
  show(absolute)
  return { ok: true, path: absolute }
}
