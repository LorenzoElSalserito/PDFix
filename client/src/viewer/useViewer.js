/**
 * Stato e comandi del visualizzatore, per i componenti e per l'editing.
 *
 * Una istanza per visualizzatore: `PdfViewer.vue` le presta la superficie
 * (`attach`), la barra legge lo stato e chiama i comandi. Gli eventi del bus
 * di pdf.js diventano stato reattivo (docs/studi/VIEWER.md §6.5); i comandi
 * scrivono le proprietà di `PDFViewer` (`currentPageNumber`, `currentScale`,
 * `currentScaleValue`, `pagesRotation`). Fuori da `client/src/viewer/` nessuno
 * tocca pdf.js.
 */

import { getCurrentScope, markRaw, onScopeDispose, reactive, readonly, shallowReactive, watch } from 'vue'
import { useBridge } from '../composables/useBridge.js'
import { translate, useI18n } from '../composables/useI18n.js'
import { ViewerL10n } from './engine/l10n.js'
import { viewerErrorCode, viewerErrorMessage } from './errors.js'
import { documentHasText, findEvent, initialFindState, OPTION_EVENT, DEFAULT_FIND_OPTIONS } from './find.js'
import { meaningfulPageLabels, pageFromInput } from './labels.js'
import { flattenOutline, normalizeOutline, resolveDestination, resolveOutlinePages } from './outline.js'
import { createOverlayRegistry } from './overlays.js'
import { SessionClosedError, createViewerSession } from './session.js'
import { createThumbnailQueue } from './thumbnails.js'
import { INITIAL_SCALE, MAX_ZOOM, MIN_ZOOM, clampZoom, isPreset, nextZoom, percentOf, previousZoom } from './zoom.js'

/** Rotazioni della vista ammesse da pdf.js. */
const ROTATIONS = [0, 90, 180, 270]

function initialState() {
  return {
    /** `idle` → `loading` → `ready` | `error` */
    status: 'idle',
    path: '',
    name: '',
    size: 0,
    error: '',
    errorCode: '',
    page: 1,
    pageCount: 0,
    pageLabel: null,
    /** etichette di pagina (`/PageLabels`) se il documento ne ha di significative, altrimenti `null` */
    pageLabels: null,
    /** scala di pdf.js (1 = dimensione reale) */
    scale: 1,
    /** valore richiesto: un adattamento (`auto`, `page-width`…) o il numero */
    scaleValue: INITIAL_SCALE,
    rotation: 0,
    /** altezza / larghezza della pagina 1 senza rotazione della vista (miniature) */
    pageRatio: Math.SQRT2,
    /** documento protetto: `{reason: 'need'|'incorrect', pending}` mentre si chiede la password */
    password: null,
    /** indice del documento (`outline.js`); vuoto se il documento non ne ha */
    outline: markRaw([]),
    /** pagina di ogni voce dell'indice, per evidenziare la corrente */
    outlinePages: markRaw(new Map()),
    find: initialFindState(),
  }
}

/**
 * @param {object} [options]
 * @param {object} [options.bridge] ponte del preload; di norma `window.pdfix`
 * @param {typeof createViewerSession} [options.createSession] iniettabile nei test
 */
export function useViewer({ bridge = useBridge(), createSession = createViewerSession } = {}) {
  const { language } = useI18n()
  const state = reactive(initialState())
  const overlays = createOverlayRegistry()
  /** Pagine disegnate almeno una volta: numero → `{viewport, div, error}`. */
  const pages = shallowReactive(new Map())
  const l10n = new ViewerL10n({ t: translate, language: () => language.value })

  let surface = null
  let session = null
  let generation = 0
  /** Risposta in sospeso a pdf.js per la password: solo in questa closure. */
  let passwordRequest = null
  /** «Il documento ha testo?», calcolato al primo «nessun risultato». */
  let textCheck = null
  let findOptions = { ...DEFAULT_FIND_OPTIONS }
  const thumbnailQueue = createThumbnailQueue({ draw: drawThumbnail })

  if (getCurrentScope()) {
    watch(language, () => l10n.refresh())
    onScopeDispose(() => {
      close()
      l10n.destroy()
    })
  }

  const ready = () => state.status === 'ready' && session?.viewer

  /** La superficie in cui pdf.js disegna: contenitore assoluto e `.pdfViewer`. */
  function attach(elements) {
    surface = elements
  }

  function onEvent(name, event) {
    const viewer = session?.viewer
    switch (name) {
      case 'pagesinit': {
        state.pageCount = viewer?.pagesCount ?? state.pageCount
        const viewport = viewer?.getPageView?.(0)?.viewport
        // Alla prima disegnata la vista non è ruotata: il rapporto è quello della pagina (con il suo /Rotate).
        if (viewport?.width > 0) state.pageRatio = viewport.height / viewport.width
        break
      }
      case 'pagechanging':
        state.page = event.pageNumber
        state.pageLabel = event.pageLabel ?? null
        break
      case 'scalechanging': {
        state.scale = event.scale
        state.scaleValue = event.presetValue ?? String(event.scale)
        // Gli adattamenti possono uscire da 25–400 % (finestre enormi o minuscole).
        const percent = percentOf(event.scale)
        if (viewer && (percent > MAX_ZOOM || percent < MIN_ZOOM)) viewer.currentScale = clampZoom(percent) / 100
        break
      }
      case 'rotationchanging':
        state.rotation = event.pagesRotation
        break
      case 'pagerendered': {
        if (event.isDetailView) break
        const pageView = event.source
        pages.set(event.pageNumber, {
          viewport: markRaw(pageView.viewport),
          div: markRaw(pageView.div),
          error: Boolean(event.error),
        })
        break
      }
      case 'pagesdestroy':
        pages.clear()
        break
      case 'updatefindcontrolstate':
        onFindState(event)
        break
      case 'updatefindmatchescount':
        if (state.find.query && event.matchesCount) {
          state.find.current = event.matchesCount.current
          state.find.total = event.matchesCount.total
        }
        break
      default:
    }
  }

  function onFindState(event) {
    const find = state.find
    // Risposta a una ricerca già superata (si è continuato a scrivere).
    if (typeof event.rawQuery === 'string' && event.rawQuery !== find.query) return
    if (!find.query) {
      Object.assign(find, initialFindState())
      return
    }
    find.status = event.status
    find.previous = Boolean(event.previous)
    if (event.matchesCount) {
      find.current = event.matchesCount.current
      find.total = event.matchesCount.total
    }
    if (event.status !== 'notFound') {
      find.noText = false
      return
    }
    const current = session
    textCheck ??= documentHasText(current.document, () => session !== current).catch(() => true)
    textCheck.then((hasText) => {
      if (session === current && state.find.status === 'notFound') state.find.noText = !hasText
    })
  }

  /**
   * Apre un documento; chiude prima quello eventuale. Gli errori non escono:
   * diventano `status = 'error'` con il messaggio tradotto.
   */
  async function open(path) {
    await close()
    if (!surface) throw new Error('useViewer: superficie non collegata')
    const current = ++generation
    Object.assign(state, initialState(), { status: 'loading', path })
    const opening = createSession({
      ...surface,
      l10n,
      bridge,
      onEvent: (name, event) => {
        if (session === opening) onEvent(name, event)
      },
      onError: (error) => {
        if (session === opening) fail(error)
      },
      onPassword: (reason) => (session === opening ? askPassword(reason) : Promise.resolve(null)),
    })
    session = opening
    try {
      const info = await opening.open(path)
      if (current !== generation) return
      Object.assign(state, { status: 'ready', name: info.name, size: info.size, pageCount: info.pageCount, password: null })
      loadOutline(opening)
      loadPageLabels(opening)
    } catch (error) {
      if (error instanceof SessionClosedError || current !== generation) return
      fail(error)
      await opening.close()
    }
  }

  function fail(error) {
    state.status = 'error'
    state.errorCode = viewerErrorCode(error)
    state.error = viewerErrorMessage(error, translate)
  }

  /** Chiude il documento e rilascia l'handle; idempotente. */
  async function close() {
    generation++
    const closing = session
    session = null
    cancelPassword()
    textCheck = null
    thumbnailQueue.reset()
    pages.clear()
    Object.assign(state, initialState())
    await closing?.close()
  }

  // ------------------------------------------------------------ password --

  /**
   * pdf.js chiede la password (V.7): lo stato mostra la richiesta, la
   * risposta arriva da `submitPassword` o `cancelPassword`. La password non
   * entra mai nello stato reattivo.
   */
  function askPassword(reason) {
    passwordRequest?.(null)
    return new Promise((resolve) => {
      passwordRequest = resolve
      state.status = 'password'
      state.password = { reason, pending: false }
    })
  }

  /** Prova una password; `false` se non c'è nulla da rispondere. */
  function submitPassword(password) {
    if (!passwordRequest || typeof password !== 'string' || password === '') return false
    const resolve = passwordRequest
    passwordRequest = null
    state.password = { reason: state.password?.reason ?? 'need', pending: true }
    resolve(password)
    return true
  }

  /** Rinuncia: la sessione si chiude (chi possiede il dialogo lo chiude). */
  function cancelPassword() {
    const resolve = passwordRequest
    passwordRequest = null
    resolve?.(null)
  }

  // ---------------------------------------------------- etichette di pagina --

  /**
   * Etichette di pagina: passate a pdf.js (che le mette negli eventi
   * `pagechanging` e negli `aria-label` delle pagine) e tenute nello stato per
   * la barra. Un elenco illeggibile non blocca il documento.
   */
  async function loadPageLabels(opened) {
    try {
      const labels = meaningfulPageLabels(await opened.document?.getPageLabels?.(), state.pageCount)
      if (session !== opened || !labels) return
      opened.viewer?.setPageLabels?.(labels)
      state.pageLabels = markRaw(labels)
      state.pageLabel = labels[state.page - 1] ?? null
    } catch {
      // Senza etichette la barra mostra il numero di pagina, come sempre.
    }
  }

  /**
   * Va alla pagina scritta nel campo: un'etichetta («iii») o un numero.
   *
   * @returns {number | false} la pagina raggiunta, `false` se non esiste
   */
  function goToInput(text) {
    if (!ready()) return false
    const page = pageFromInput(text, state.pageLabels, state.pageCount)
    return page !== null && goTo(page) ? page : false
  }

  // -------------------------------------------------------------- indice --

  async function loadOutline(opened) {
    try {
      const tree = normalizeOutline(await opened.document?.getOutline())
      if (session !== opened) return
      state.outline = markRaw(tree)
      if (tree.length === 0) return
      const resolved = await resolveOutlinePages(opened.document, flattenOutline(tree))
      if (session === opened) state.outlinePages = markRaw(resolved)
    } catch {
      // Un indice illeggibile non impedisce di leggere il documento: la scheda non compare.
    }
  }

  /** Va alla destinazione di una voce dell'indice (o di un link). */
  /**
   * Va a una destinazione PDF (voce dell'indice). Non passa da
   * `PDFLinkService.goToDestination`: quello, appena la pagina di arrivo ha lo
   * strato di testo, gli sposta il focus (comportamento del lettore di
   * Firefox). Qui romperebbe la navigazione da tastiera nell'albero e, se lo
   * strato era già pronto, il focus salterebbe al primo ridisegno successivo
   * (per esempio uno zoom). Si risolve la pagina e si scorre senza focus.
   */
  async function goToDestination(dest) {
    if (!ready() || !dest) return false
    const opened = session
    try {
      const target = await resolveDestination(opened.document, dest)
      if (!target || session !== opened || !ready() || target.pageNumber > state.pageCount) return false
      opened.viewer.scrollPageIntoView({ pageNumber: target.pageNumber, destArray: target.explicitDest })
      return true
    } catch {
      return false
    }
  }

  /** Attiva una voce dell'indice: destinazione interna o, se è un URL, il browser (con conferma). */
  function openOutlineItem(node) {
    if (node?.dest) return goToDestination(node.dest)
    if (node?.url) {
      bridge.viewer?.openExternal?.(node.url)
      return Promise.resolve(true)
    }
    return Promise.resolve(false)
  }

  // ------------------------------------------------------------- ricerca --

  /** Cerca `query` (nuova ricerca); le opzioni restano quelle della barra. */
  function search(query, options = {}) {
    if (!ready()) return false
    findOptions = { ...findOptions, ...options }
    const text = String(query ?? '')
    Object.assign(state.find, initialFindState(), { query: text, status: text.trim() ? 'pending' : 'idle' })
    session.find(findEvent({ ...findOptions, query: text }))
    return true
  }

  /** Risultato successivo o precedente (Invio / Maiusc+Invio, F3). */
  function findAgain({ previous = false } = {}) {
    if (!ready() || !state.find.query.trim()) return false
    session.find(findEvent({ ...findOptions, query: state.find.query, type: 'again', previous }))
    return true
  }

  /** Cambia un'opzione (maiuscole, parola intera, evidenzia tutte) e rifà la ricerca. */
  function setFindOption(name, value) {
    if (!(name in OPTION_EVENT)) return false
    findOptions = { ...findOptions, [name]: Boolean(value) }
    if (!ready() || !state.find.query) return true
    if (name !== 'highlightAll') state.find.status = 'pending'
    session.find(findEvent({ ...findOptions, query: state.find.query, type: OPTION_EVENT[name] }))
    return true
  }

  /** Barra chiusa: via le evidenziazioni; la parola resta per la prossima apertura. */
  function closeFind() {
    if (ready()) session.closeFind()
  }

  // ----------------------------------------------------------- miniature --

  /** Disegna una pagina in un canvas nuovo, adattata alla casella `width`×`height`. */
  function drawThumbnail({ pageNumber, rotation, width, height, dpr }) {
    const pdfDocument = session?.document
    let task = null
    let cancelled = false
    const promise = (async () => {
      if (!pdfDocument) throw new Error('nessun documento')
      const page = await pdfDocument.getPage(pageNumber)
      if (cancelled) throw new Error('annullata')
      const angle = ((page.rotate ?? 0) + rotation) % 360
      const base = page.getViewport({ scale: 1, rotation: angle })
      const fit = Math.min(width / base.width, height / base.height)
      const viewport = page.getViewport({ scale: fit * dpr, rotation: angle })
      const canvas = globalThis.document.createElement('canvas')
      canvas.width = Math.max(1, Math.floor(viewport.width))
      canvas.height = Math.max(1, Math.floor(viewport.height))
      canvas.style.width = `${Math.round(base.width * fit)}px`
      canvas.style.height = `${Math.round(base.height * fit)}px`
      task = page.render({ canvas, viewport })
      await task.promise
      // Le risorse della pagina si ricaricano se servono: le miniature non le trattengono.
      page.cleanup()
      return canvas
    })()
    return {
      promise,
      cancel: () => {
        cancelled = true
        task?.cancel()
      },
    }
  }

  /**
   * Chiede la miniatura di una pagina per la casella data, con la rotazione
   * della vista corrente; restituisce la funzione che annulla.
   */
  function requestThumbnail(pageNumber, { width, height, dpr = 1 }, onCanvas) {
    if (!ready()) return () => {}
    return thumbnailQueue.request({ pageNumber, rotation: state.rotation, width, height, dpr }, onCanvas)
  }

  /**
   * La superficie ha cambiato misura (finestra, pannello laterale): gli
   * adattamenti si ricalcolano, come fa il visualizzatore di pdf.js.
   */
  function refit() {
    if (!ready()) return false
    const value = state.scaleValue
    if (!isPreset(value) || value === 'page-actual') return false
    session.viewer.currentScaleValue = value
    return true
  }

  /** Riprova l'ultimo documento, dopo un errore. */
  function retry() {
    const { path } = state
    return path ? open(path) : Promise.resolve()
  }

  // ------------------------------------------------------------- comandi --

  function goTo(pageNumber) {
    if (!ready()) return false
    const target = Math.round(Number(pageNumber))
    if (!Number.isFinite(target) || target < 1 || target > state.pageCount) return false
    session.viewer.currentPageNumber = target
    return true
  }

  const next = () => goTo(state.page + 1)
  const previous = () => goTo(state.page - 1)
  const first = () => goTo(1)
  const last = () => goTo(state.pageCount)

  /**
   * Un adattamento (`auto`, `page-width`, `page-fit`, `page-actual`) o una
   * percentuale; con `origin` ([x, y] nel client) lo zoom resta ancorato al
   * puntatore, come con Ctrl+rotellina.
   */
  function setScale(value, { origin } = {}) {
    if (!ready()) return false
    const viewer = session.viewer
    if (isPreset(value)) {
      viewer.currentScaleValue = value
      return true
    }
    const percent = clampZoom(Number(value))
    if (!Number.isFinite(percent)) return false
    if (origin) viewer.updateScale({ scaleFactor: percent / 100 / viewer.currentScale, origin, drawingDelay: 400 })
    else viewer.currentScale = percent / 100
    return true
  }

  const zoomIn = (options) => setScale(nextZoom(percentOf(state.scale)), options)
  const zoomOut = (options) => setScale(previousZoom(percentOf(state.scale)), options)
  /** Ctrl/Cmd+0: dimensione reale (100 %), DESIGN-BRIEF §13.1. */
  const resetZoom = () => setScale('page-actual')

  /** Ruota la vista di ±90°: solo visiva, il file non cambia (RV-5). */
  function rotate(delta) {
    if (!ready()) return false
    const next = (((state.rotation + delta) % 360) + 360) % 360
    if (!ROTATIONS.includes(next)) return false
    session.viewer.pagesRotation = next
    return true
  }

  return {
    state: readonly(state),
    pages,
    overlays,
    attach,
    open,
    close,
    retry,
    goTo,
    goToInput,
    next,
    previous,
    first,
    last,
    setScale,
    zoomIn,
    zoomOut,
    resetZoom,
    rotate,
    refit,
    submitPassword,
    cancelPassword,
    goToDestination,
    openOutlineItem,
    search,
    findAgain,
    setFindOption,
    closeFind,
    requestThumbnail,
    /** Opzioni correnti della ricerca. */
    get findOptions() {
      return { ...findOptions }
    },
    /** Superficie collegata da `PdfViewer` (`{container, viewer}`), o `null`: serve al confronto. */
    get surface() {
      return surface
    },
    /** Per l'editing e i test: la sessione corrente (pdf.js), o `null`. */
    get session() {
      return session
    },
  }
}
