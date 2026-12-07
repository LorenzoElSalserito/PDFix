/**
 * Confronto fra percorsi: impedisce che una destinazione sovrascriva un file
 * in ingresso.
 *
 * Il main lascia scegliere la destinazione al dialogo di sistema, che accetta
 * anche il file di partenza; e un'operazione a cartella ricava i nomi dai
 * documenti, quindi può ritrovarsi a scrivere sopra un ingresso non ancora
 * letto. Il controllo sta nel motore perché è lui a scrivere.
 */

import path from 'node:path'
import { engineError } from './errors.js'

/**
 * Forma confrontabile di un percorso. Su Windows e macOS il file system di
 * solito non distingue le maiuscole, e su macOS (APFS) nemmeno le forme
 * Unicode composta e decomposta: due grafie dello stesso file devono
 * risultare uguali.
 *
 * @param {string} filePath
 * @param {string} [platform]
 */
export function comparablePath(filePath, platform = process.platform) {
  const api = platform === 'win32' ? path.win32 : path.posix
  const resolved = api.resolve(filePath)
  if (platform === 'win32') return resolved.toLowerCase()
  if (platform === 'darwin') return resolved.normalize('NFC').toLowerCase()
  // Su Linux due grafie diverse sono due file diversi.
  return resolved
}

/**
 * Lancia `output.overwritesInput` se una delle destinazioni coincide con un
 * file in ingresso.
 *
 * @param {string[]} outputs destinazioni che l'operazione sta per scrivere
 * @param {unknown[]} inputs file letti dalla richiesta (documenti e parametri)
 * @param {string} [platform]
 */
export function assertNoInputOverwritten(outputs, inputs, platform = process.platform) {
  const protectedPaths = new Set(
    inputs.filter((input) => typeof input === 'string' && input !== '').map((input) => comparablePath(input, platform)),
  )
  const clash = outputs.find((output) => protectedPaths.has(comparablePath(output, platform)))
  if (clash) throw engineError('output.overwritesInput', { path: clash })
}
