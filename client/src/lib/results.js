/**
 * Azioni sull'esito di un'operazione: aprire il risultato, confrontarlo con
 * l'originale, mostrarlo nella cartella (VIEWER §9.1–§9.2, DESIGN-BRIEF D18).
 *
 * Funzioni pure: decidono *cosa* offrire guardando descrittore, file in
 * ingresso e risultato del motore; `StatusBanner` le mostra, `App.vue` le
 * esegue. I percorsi offerti sono quelli che il main ha appena messo nel
 * registro dei documenti (`pdf:run` registra `outputs`, altrimenti `output`).
 */

/** File elencati nel banner per un'uscita a cartella; gli altri si contano. */
export const LISTED_OUTPUTS = 5

/** Nome del file dal percorso, con i separatori di ogni sistema. */
export function fileNameOf(filePath) {
  return String(filePath ?? '').split(/[\\/]/).pop() ?? ''
}

export const isPdfPath = (filePath) => typeof filePath === 'string' && /\.pdf$/i.test(filePath)

/** Percorsi uguali, senza distinguere `/` e `\` (Windows). */
const samePath = (a, b) => String(a).replace(/\\/g, '/') === String(b).replace(/\\/g, '/')

/**
 * Il confronto prima/dopo ha senso per le operazioni 1→1: un solo PDF in
 * ingresso, un solo PDF in uscita, scritto altrove (se ha sovrascritto
 * l'originale non c'è più un «prima»).
 *
 * @param {{operation?: {maxFiles?: number | null}, files?: string[], result?: object}} run
 * @returns {{before: {path: string, name: string}, after: {path: string, name: string}} | null}
 */
export function comparePair({ operation, files, result } = {}) {
  if (!result?.ok || result.canceled || Array.isArray(result.outputs)) return null
  if (operation?.maxFiles !== 1 || !Array.isArray(files) || files.length !== 1) return null
  const [source] = files
  const { output } = result
  if (!isPdfPath(source) || !isPdfPath(output) || samePath(source, output)) return null
  return {
    before: { path: source, name: fileNameOf(source) },
    after: { path: output, name: fileNameOf(output) },
  }
}

/**
 * Cosa offrire nel banner di successo.
 *
 * @param {object} run
 * @param {object} run.result risultato riuscito di `pdf:run`
 * @param {object} [run.operation] descrittore dell'operazione eseguita
 * @param {string[]} [run.files] file in ingresso
 * @param {boolean} [run.viewer] il visualizzatore è attivo nelle preferenze
 * @returns {{
 *   open: Array<{path: string, name: string}>,
 *   more: number,
 *   folder: boolean,
 *   reveal: string | null,
 *   compare: ReturnType<typeof comparePair>,
 * }}
 */
export function resultActions({ result, operation, files, viewer = true } = {}) {
  const none = { open: [], more: 0, folder: false, reveal: null, compare: null }
  if (!result?.ok || result.canceled) return none

  if (Array.isArray(result.outputs)) {
    // Uscita a cartella: `output` è la cartella, i documenti sono in `outputs`.
    const outputs = result.outputs.filter((entry) => typeof entry === 'string' && entry !== '')
    const pdfs = viewer ? outputs.filter(isPdfPath) : []
    return {
      open: pdfs.slice(0, LISTED_OUTPUTS).map((path) => ({ path, name: fileNameOf(path) })),
      more: Math.max(0, pdfs.length - LISTED_OUTPUTS),
      folder: true,
      // Il primo file prodotto, selezionato nella sua cartella.
      reveal: outputs[0] ?? null,
      compare: null,
    }
  }

  const { output } = result
  if (typeof output !== 'string' || output === '') return none
  return {
    open: viewer && isPdfPath(output) ? [{ path: output, name: fileNameOf(output) }] : [],
    more: 0,
    folder: false,
    reveal: output,
    compare: viewer ? comparePair({ operation, files, result }) : null,
  }
}
