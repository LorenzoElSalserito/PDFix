/**
 * Registro dei documenti che il renderer può farsi consegnare.
 *
 * Il renderer non sceglie i file: li sceglie l'utente — finestra di dialogo,
 * trascinamento — oppure li produce un'operazione, e solo il processo
 * principale lo sa. I canali che restituiscono byte (`files:bytes`, in futuro
 * `viewer:open`) consultano questo registro: un renderer compromesso non può
 * chiedere un percorso qualunque del disco, solo quelli che l'utente ha già
 * messo in mano all'applicazione.
 */

import path from 'node:path'

export function createDocumentRegistry() {
  const allowed = new Set()

  return {
    /** Autorizza uno o più percorsi; valori che non sono percorsi sono ignorati. */
    allow(filePaths) {
      for (const filePath of [].concat(filePaths)) {
        if (typeof filePath === 'string' && filePath !== '') allowed.add(path.resolve(filePath))
      }
    },

    /** Il percorso è stato autorizzato? Il confronto avviene sulla forma assoluta. */
    has(filePath) {
      return typeof filePath === 'string' && filePath !== '' && allowed.has(path.resolve(filePath))
    },
  }
}
