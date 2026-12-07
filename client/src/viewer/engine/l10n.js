/**
 * Adattatore di localizzazione di pdf.js verso i dizionari del progetto.
 *
 * `PDFViewer` e gli strati della pagina marcano gli elementi con
 * `data-l10n-id` / `data-l10n-args` (Fluent). Invece del `GenericL10n` di
 * pdf.js, che parla solo inglese senza file `.ftl`, questo oggetto implementa
 * la stessa interfaccia (`types/web/l10n.d.ts`) e risolve gli id dalle chiavi
 * `viewer.pdfjs.*` di `it.js`/`en.js` (docs/studi/VIEWER.md §6.5). Gli id
 * dell'editor nativo di pdf.js (strato 4, spento) arriveranno con l'editing:
 * un id sconosciuto lascia l'elemento com'è.
 */

/**
 * Id di pdf.js tradotti: chiave del dizionario e attributo in cui va il testo
 * (senza attributo, il testo diventa il contenuto dell'elemento).
 */
export const PDFJS_MESSAGES = {
  'pdfjs-page-landmark': { key: 'viewer.pdfjs.pageLandmark', attribute: 'aria-label' },
  'pdfjs-text-annotation-type': { key: 'viewer.pdfjs.annotationType', attribute: 'alt' },
  'pdfjs-show-comment-button': { key: 'viewer.pdfjs.showComment', attribute: 'title' },
  'pdfjs-annotation-date-time-string': { date: true },
  'pdfjs-rendering-error': { key: 'viewer.pdfjs.renderingError' },
  'pdfjs-loading-error': { key: 'viewer.errors.generic' },
  'pdfjs-invalid-file-error': { key: 'viewer.errors.invalid' },
  'pdfjs-missing-file-error': { key: 'viewer.errors.missing' },
  'pdfjs-password-label': { key: 'viewer.errors.password' },
}

const SELECTOR = '[data-l10n-id]'

function argsOf(element) {
  try {
    return JSON.parse(element.getAttribute('data-l10n-args') || '{}') ?? {}
  } catch {
    return {}
  }
}

export class ViewerL10n {
  #t
  #language
  #roots = new Set()
  #observer = null
  #paused = false

  /**
   * @param {object} options
   * @param {(key: string, vars?: object) => string} options.t traduttore del progetto
   * @param {() => string} options.language lingua corrente (`it`, `en`)
   */
  constructor({ t, language }) {
    this.#t = t
    this.#language = language
  }

  getLanguage() {
    return this.#language()
  }

  getDirection() {
    return 'ltr'
  }

  /** Testo di un id, o `null` se non è fra quelli tradotti. */
  message(id, args = {}) {
    const entry = PDFJS_MESSAGES[id]
    if (!entry) return null
    if (entry.date) {
      const date = new Date(Number(args.dateObj))
      if (Number.isNaN(date.getTime())) return null
      return new Intl.DateTimeFormat(this.getLanguage(), { dateStyle: 'short', timeStyle: 'medium' }).format(date)
    }
    return this.#t(entry.key, args)
  }

  async get(ids, args = null, fallback) {
    if (Array.isArray(ids)) return ids.map((id) => this.message(id) ?? id)
    return this.message(ids, args ?? {}) ?? fallback
  }

  /** Traduce un elemento marcato; restituisce `true` se lo conosceva. */
  translateElement(element) {
    const id = element.getAttribute?.('data-l10n-id')
    const entry = id && PDFJS_MESSAGES[id]
    if (!entry) return false
    const text = this.message(id, argsOf(element))
    if (text === null) return false
    if (entry.attribute) element.setAttribute(entry.attribute, text)
    else element.textContent = text
    return true
  }

  #translateTree(root) {
    if (root.nodeType !== 1) return
    if (root.hasAttribute('data-l10n-id')) this.translateElement(root)
    for (const element of root.querySelectorAll(SELECTOR)) this.translateElement(element)
  }

  #onMutations = (records) => {
    for (const record of records) {
      if (record.type === 'attributes') this.translateElement(record.target)
      else for (const node of record.addedNodes) this.#translateTree(node)
    }
  }

  #observe(root) {
    this.#observer ??= new MutationObserver(this.#onMutations)
    this.#observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-l10n-id', 'data-l10n-args'],
    })
  }

  /** Traduce `element` e tutto ciò che vi verrà aggiunto (pagine, strati). */
  async translate(element) {
    if (!element || this.#roots.has(element)) return
    this.#roots.add(element)
    this.#translateTree(element)
    if (!this.#paused) this.#observe(element)
  }

  /**
   * Smette di seguire `element`. La sessione lo chiama alla chiusura: questo
   * oggetto vive quanto il visualizzatore, e un contenitore rimasto qui
   * tratterrebbe con sé l'intero albero staccato di ogni documento aperto,
   * pagine e miniature comprese (V.11).
   */
  release(element) {
    if (!this.#roots.delete(element)) return
    // MutationObserver non sa smettere di osservare un solo nodo.
    this.#observer?.disconnect()
    if (this.#paused) return
    for (const root of this.#roots) this.#observe(root)
  }

  async translateOnce(element) {
    if (element) this.#translateTree(element)
  }

  /** Ritraduce tutto, per esempio dopo un cambio di lingua. */
  refresh() {
    for (const root of this.#roots) this.#translateTree(root)
  }

  pause() {
    if (this.#paused) return
    this.#paused = true
    this.#observer?.disconnect()
  }

  resume() {
    if (!this.#paused) return
    this.#paused = false
    for (const root of this.#roots) {
      this.#translateTree(root)
      this.#observe(root)
    }
  }

  async destroy() {
    this.#observer?.disconnect()
    this.#observer = null
    this.#roots.clear()
  }
}
