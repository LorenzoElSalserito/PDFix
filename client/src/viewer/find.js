/**
 * Ricerca nel documento: stato, comandi verso `PDFFindController` e
 * scorciatoie, in funzioni pure (docs/studi/VIEWER.md RV-6).
 *
 * La ricerca vera la fa pdf.js (normalizzazione Unicode, parola intera,
 * evidenziazione nello strato di testo); qui si decide che cosa chiedergli e
 * come leggere le sue risposte.
 */

/** `FindState` di pdf.js (`web/pdf_find_controller.js`), con i nomi nostri. */
const FIND_STATUS = { 0: 'found', 1: 'notFound', 2: 'wrapped', 3: 'pending' }

/** Opzioni predefinite della barra: evidenzia tutte, senza distinguere maiuscole. */
export const DEFAULT_FIND_OPTIONS = Object.freeze({ caseSensitive: false, entireWord: false, highlightAll: true })

export function initialFindState() {
  return {
    query: '',
    /** `idle` (niente da cercare) | `pending` | `found` | `wrapped` | `notFound` */
    status: 'idle',
    current: 0,
    total: 0,
    /** Il documento non ha testo da cercare (scansione): vale solo dopo un `notFound`. */
    noText: false,
    /** Ultima ricerca all'indietro: per l'annuncio «ricominciato dalla fine». */
    previous: false,
  }
}

/**
 * Stato di pdf.js (numero) → nome nostro. Con `FindState` della libreria se
 * disponibile, così un cambio di numerazione non passa inosservato.
 *
 * @param {number} state
 * @param {Record<string, number>} [FindState]
 */
export function findStatusOf(state, FindState) {
  if (FindState) {
    const name = Object.entries(FindState).find(([, value]) => value === state)?.[0]
    const map = { FOUND: 'found', NOT_FOUND: 'notFound', WRAPPED: 'wrapped', PENDING: 'pending' }
    if (name && map[name]) return map[name]
  }
  return FIND_STATUS[state] ?? 'pending'
}

/**
 * Evento `find` per il bus di pdf.js.
 *
 * `type`: `''` nuova ricerca (pdf.js aspetta 250 ms che si smetta di
 * scrivere), `again` successivo/precedente, oppure il cambio di un'opzione
 * (`casesensitivitychange`, `entirewordchange`, `highlightallchange`).
 */
export function findEvent({ query, type = '', previous = false, caseSensitive, entireWord, highlightAll }) {
  return {
    source: null,
    type,
    query,
    caseSensitive: Boolean(caseSensitive),
    entireWord: Boolean(entireWord),
    highlightAll: Boolean(highlightAll),
    findPrevious: Boolean(previous),
    matchDiacritics: false,
  }
}

/** Opzione della barra → `type` dell'evento di pdf.js. */
export const OPTION_EVENT = {
  caseSensitive: 'casesensitivitychange',
  entireWord: 'entirewordchange',
  highlightAll: 'highlightallchange',
}

/**
 * Scorciatoie della ricerca con il visualizzatore aperto. Nessun acceleratore
 * del menu usa questi tasti, quindi arrivano al renderer su tutte le
 * piattaforme e non serve il percorso del menu dello zoom.
 *
 * @param {KeyboardEvent} event
 * @returns {'open' | 'next' | 'previous' | null}
 */
export function findShortcut(event) {
  const modifier = event.ctrlKey || event.metaKey
  const key = event.key?.length === 1 ? event.key.toLowerCase() : event.key
  if (modifier && !event.altKey && !event.shiftKey && key === 'f') return 'open'
  if (event.key === 'F3' && !modifier && !event.altKey) return event.shiftKey ? 'previous' : 'next'
  // Cmd+G / Ctrl+G: la convenzione di macOS e dei browser.
  if (modifier && !event.altKey && key === 'g') return event.shiftKey ? 'previous' : 'next'
  return null
}

/**
 * Il documento ha del testo da cercare? Si ferma alla prima pagina con testo:
 * su un documento normale costa una pagina, su una scansione le legge tutte
 * (una volta: il risultato si conserva).
 *
 * @param {object} pdfDocument `PDFDocumentProxy`
 * @param {() => boolean} [aborted] interrompe la scansione (documento chiuso)
 */
export async function documentHasText(pdfDocument, aborted = () => false) {
  for (let number = 1; number <= pdfDocument.numPages; number++) {
    if (aborted()) return true
    const page = await pdfDocument.getPage(number)
    const content = await page.getTextContent()
    if (content.items.some((item) => typeof item.str === 'string' && item.str.trim() !== '')) return true
  }
  return false
}
