/**
 * Sessione del visualizzatore: un documento aperto in un `PDFViewer` di pdf.js.
 *
 * Mette insieme loader, trasporto a intervalli e componenti di
 * `pdf_viewer.mjs` (docs/studi/VIEWER.md §6.5, §17) e possiede tutto ciò che
 * va rilasciato: documento, handle del main, ascoltatori. `close()` si può
 * chiamare in ogni momento, anche durante l'apertura, e più volte: nessun
 * handle resta aperto nel main. Non è reattiva: gli eventi del bus arrivano a
 * `onEvent`, che `useViewer` trasforma in stato.
 */

import { useBridge } from '../composables/useBridge.js'
import { loadPdfjs, loadPdfViewer } from './engine/pdfjs.js'
import { openRangeDocument } from './engine/transport.js'
import { findStatusOf } from './find.js'
import { INITIAL_SCALE } from './zoom.js'

/**
 * `TextLayerMode.ENABLE` (pdf_viewer.mjs non esporta l'enumerazione). Con
 * `enablePermissions` pdf.js passa da sé a `ENABLE_PERMISSIONS` — che vieta la
 * copia — solo se il documento non concede il permesso di copiare (RV-9):
 * impostarlo direttamente bloccherebbe la copia di ogni documento.
 */
export const TEXT_LAYER_ENABLE = 1

/** Canvas massimo per pagina: metà del predefinito, con il canvas di dettaglio per gli zoom alti (§6.8). */
export const MAX_CANVAS_PIXELS = 2 ** 24

/** Eventi del bus inoltrati a `onEvent`. */
export const SESSION_EVENTS = [
  'pagesinit',
  'pagesloaded',
  'pagechanging',
  'scalechanging',
  'rotationchanging',
  'pagerendered',
  'pagesdestroy',
]

/** Eventi della ricerca, inoltrati con lo stato già tradotto (`status`). */
export const FIND_EVENTS = ['updatefindcontrolstate', 'updatefindmatchescount']

/** La sessione è stata chiusa mentre si apriva: non è un errore da mostrare. */
export class SessionClosedError extends Error {
  constructor() {
    super('viewer session closed')
    this.name = 'SessionClosedError'
  }
}

/**
 * Link esterno dello strato delle annotazioni (non un'ancora interna `#…`).
 *
 * @param {EventTarget} target
 * @returns {string | null} URL assoluto
 */
export function externalLinkOf(target) {
  const link = target?.closest?.('.annotationLayer a[href]')
  if (!link) return null
  const href = link.getAttribute('href')
  if (!href || href.startsWith('#')) return null
  return link.href
}

/** `RenderingStates.INITIAL` di pdf.js: pagina mai disegnata, niente da liberare. */
const RENDERING_INITIAL = 0

/**
 * Libera canvas e risorse delle pagine disegnate (V.11, RV-11).
 *
 * `setDocument(null)` di pdf.js butta le viste senza distruggerle: i loro
 * canvas, anche quelli di dettaglio, restano in memoria finché il GC non
 * passa, e il GC non sa quanto pesano. `destroy()` li azzera subito. Le
 * pagine mai disegnate (quasi tutte, su 2000) si saltano.
 *
 * @param {object | null} pdfViewer `PDFViewer` di pdf.js
 * @returns {number} viste liberate
 */
export function releasePageViews(pdfViewer) {
  const count = pdfViewer?.pagesCount ?? 0
  let released = 0
  for (let index = 0; index < count; index++) {
    const view = pdfViewer.getPageView?.(index)
    if (!view || (view.renderingState === RENDERING_INITIAL && !view.pdfPage)) continue
    try {
      view.destroy()
      released++
    } catch {
      // Una vista già smontata non impedisce di liberare le altre.
    }
  }
  return released
}

/**
 * @param {object} options
 * @param {HTMLElement} options.container contenitore scorrevole, posizionato in modo assoluto
 * @param {HTMLElement} options.viewer elemento `.pdfViewer` dentro il contenitore
 * @param {object} options.l10n adattatore di localizzazione (`engine/l10n.js`)
 * @param {object} [options.bridge] ponte del preload; di norma `window.pdfix`
 * @param {(name: string, event: object) => void} [options.onEvent] eventi del bus
 * @param {(error: Error) => void} [options.onError] lettura fallita a documento aperto
 * @param {(reason: 'need' | 'incorrect') => Promise<string | null>} [options.onPassword]
 *   documento protetto: risponde con la password, o `null` per rinunciare
 *   (la sessione si chiude). Senza, pdf.js rifiuta con `PasswordException`.
 */
export function createViewerSession({
  container,
  viewer,
  l10n,
  bridge = useBridge(),
  onEvent = () => {},
  onError = () => {},
  onPassword = null,
}) {
  const abort = new AbortController()
  let closed = false
  let opened = null
  let pdfViewer = null
  let linkService = null
  let eventBus = null
  let findController = null
  let pdfDocument = null

  /**
   * I link esterni non navigano (la finestra lo vieta): si intercettano in
   * cattura e passano al main, che chiede conferma e apre il browser (§17.4).
   */
  function onClick(event) {
    const url = externalLinkOf(event.target)
    if (!url) return
    event.preventDefault()
    event.stopPropagation()
    bridge.viewer.openExternal(url)
  }

  const guard = () => {
    if (closed) throw new SessionClosedError()
  }

  /**
   * Apre il documento e lo mostra.
   *
   * @param {string} filePath percorso già autorizzato dal main
   * @returns {Promise<{name: string, size: number, pageCount: number}>}
   */
  async function open(filePath) {
    if (opened) throw new Error('viewer session already opened')
    const [pdfjs, components] = await Promise.all([loadPdfjs(), loadPdfViewer()])
    guard()
    opened = await openRangeDocument(filePath, { viewer: bridge.viewer, onError })
    // Una chiusura a metà apertura rifiuta il caricamento: non è un errore da segnalare.
    opened.promise.catch(() => {})
    if (onPassword) opened.task.onPassword = (update, reason) => askPassword(pdfjs, update, reason)
    if (closed) {
      await opened.destroy().catch(() => {})
      guard()
    }
    try {
      pdfDocument = await opened.promise
    } catch (error) {
      await opened.destroy().catch(() => {})
      guard()
      throw error
    }
    guard()

    const { EventBus, FindState, LinkTarget, PDFFindController, PDFLinkService, PDFViewer } = components
    eventBus = new EventBus()
    linkService = new PDFLinkService({
      eventBus,
      externalLinkTarget: LinkTarget.BLANK,
      externalLinkRel: 'noopener noreferrer nofollow',
    })
    // La ricerca usa il controller di pdf.js: normalizzazione, parola intera ed
    // evidenziazione nello strato di testo (VIEWER RV-6).
    findController = new PDFFindController({ eventBus, linkService })
    pdfViewer = new PDFViewer({
      container,
      viewer,
      eventBus,
      linkService,
      findController,
      l10n,
      textLayerMode: TEXT_LAYER_ENABLE,
      enablePermissions: true,
      annotationMode: pdfjs.AnnotationMode.ENABLE,
      // Strato 4 spento: l'editing userà l'overlay (EDITING.md §4.3).
      annotationEditorMode: pdfjs.AnnotationEditorType.DISABLE,
      removePageBorders: false,
      maxCanvasPixels: MAX_CANVAS_PIXELS,
      abortSignal: abort.signal,
    })
    linkService.setViewer(pdfViewer)
    // Con un `l10n` proprio PDFViewer non traduce il contenitore da sé.
    l10n.translate(container)

    eventBus.on('pagesinit', () => {
      pdfViewer.currentScaleValue = INITIAL_SCALE
      // pdf.js porta il bordo della pagina 1 in cima al contenitore: si torna
      // all'inizio perché margine e ombra del primo foglio restino visibili.
      container.scrollTop = 0
    })
    for (const name of SESSION_EVENTS) eventBus.on(name, (event) => onEvent(name, event))
    for (const name of FIND_EVENTS) {
      eventBus.on(name, (event) => onEvent(name, { ...event, status: findStatusOf(event.state, FindState) }))
    }
    container.addEventListener('click', onClick, { capture: true, signal: abort.signal })

    pdfViewer.setDocument(pdfDocument)
    linkService.setDocument(pdfDocument)
    return { name: opened.name, size: opened.size, pageCount: pdfDocument.numPages }
  }

  /**
   * Richiesta di pdf.js per un documento cifrato. La password passa solo da
   * questa closure a `update`: non è salvata, registrata né inviata al main
   * (VIEWER §6.7). Una rinuncia chiude la sessione: `open` rifiuta con
   * `SessionClosedError`, che non è un errore da mostrare.
   */
  function askPassword(pdfjs, update, reason) {
    if (closed) return
    const incorrect = reason === pdfjs.PasswordResponses?.INCORRECT_PASSWORD
    Promise.resolve()
      .then(() => onPassword(incorrect ? 'incorrect' : 'need'))
      .then(
        (password) => {
          if (closed) return
          if (typeof password === 'string') update(password)
          else close()
        },
        () => close(),
      )
  }

  /**
   * Comando di ricerca per `PDFFindController` (evento `find` del bus, vedi
   * `find.js`); `findbarclose` toglie le evidenziazioni.
   */
  function find(event) {
    eventBus?.dispatch('find', event)
  }

  function closeFind() {
    eventBus?.dispatch('findbarclose', { source: null })
  }

  /** Rilascia tutto; idempotente. Il worker condiviso resta. */
  async function close() {
    if (closed) return
    closed = true
    abort.abort()
    l10n?.release?.(container)
    try {
      releasePageViews(pdfViewer)
      pdfViewer?.setDocument(null)
      linkService?.setDocument(null)
    } finally {
      pdfViewer = null
      linkService = null
      findController = null
      eventBus = null
      pdfDocument = null
      await opened?.destroy().catch(() => {})
    }
  }

  return {
    open,
    close,
    find,
    closeFind,
    get closed() {
      return closed
    },
    /** Il `PDFViewer` di pdf.js, dopo `open`. */
    get viewer() {
      return pdfViewer
    },
    get linkService() {
      return linkService
    },
    get eventBus() {
      return eventBus
    },
    get findController() {
      return findController
    },
    get document() {
      return pdfDocument
    },
  }
}
