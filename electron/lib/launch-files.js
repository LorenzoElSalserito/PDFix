/**
 * Documenti con cui il sistema apre PDFix: «Apri con», un doppio clic, il
 * terminale. Arrivano come argomenti, percorsi o indirizzi `file:`, in mezzo
 * all'eseguibile e alle opzioni di Chromium.
 */

import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ACCEPTED_EXTENSIONS } from './pdf-files.js'

/**
 * @param {string[]} argv
 * @param {string} cwd cartella da cui è partito il comando
 * @returns {string[]} percorsi assoluti; se siano davvero documenti lo dice `describeFiles`
 */
export function launchedFiles(argv, cwd) {
  return argv.flatMap((argument) => {
    if (argument.startsWith('-')) return []
    try {
      const file = path.resolve(cwd, /^file:/i.test(argument) ? fileURLToPath(argument) : argument)
      return ACCEPTED_EXTENSIONS.includes(path.extname(file).toLowerCase()) ? [file] : []
    } catch {
      return [] // indirizzo `file:` di un altro computer
    }
  })
}
