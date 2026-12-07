/**
 * Confronto prima/dopo: sincronizzazione di scorrimento e zoom fra due
 * visualizzatori (VIEWER §9.2, storia V.13).
 *
 * Lo scorrimento si sincronizza **per pagina**, non per pixel: si prende la
 * pagina in cima al primo pannello e quanto se ne è già scorso (in frazione
 * della sua altezza), e si porta l'altro pannello allo stesso punto della
 * stessa pagina. Così regge pagine di misure diverse (dopo `rotate` un foglio
 * verticale diventa orizzontale) e documenti con meno pagine (si ferma
 * all'ultima). Lo zoom segue l'adattamento («Larghezza pagina» resta
 * «Larghezza pagina» in entrambi) o la scala esatta. La rotazione della vista
 * **non** si sincronizza: serve proprio a raddrizzare uno dei due documenti.
 */

import { onScopeDispose, ref, watch } from 'vue'
import { isPreset } from './zoom.js'

/** Lati del confronto, nell'ordine in cui si mostrano. */
export const COMPARE_SIDES = ['before', 'after']

/** Distanza (px) sotto cui due posizioni di scorrimento sono la stessa. */
const SCROLL_TOLERANCE = 1

/** Differenza di scala trascurabile (0,05 %): evita il rimpallo fra i due pannelli. */
const SCALE_TOLERANCE = 0.0005

/**
 * Distanza verticale di `element` dall'inizio del contenuto di `container`,
 * risalendo gli `offsetParent` (le pagine di pdf.js sono posizionate).
 */
export function offsetWithin(element, container) {
  let top = 0
  let left = 0
  let node = element
  while (node && node !== container) {
    top += node.offsetTop ?? 0
    left += node.offsetLeft ?? 0
    node = node.offsetParent
  }
  return { top, left }
}

/**
 * Punto di lettura di un pannello: pagina in cima (0-based) e frazione già
 * scorsa di quella pagina, più la frazione orizzontale.
 *
 * @param {{scrollTop: number, scrollLeft: number, scrollWidth: number, clientWidth: number}} container
 * @param {number} count pagine
 * @param {(index: number) => HTMLElement | null} pageAt `div.page` della pagina
 * @returns {{page: number, fraction: number, horizontal: number} | null}
 */
export function scrollAnchor(container, count, pageAt) {
  if (!container || count <= 0) return null
  const top = container.scrollTop
  // Ricerca binaria sull'ultima pagina che inizia sopra il bordo: le pagine sono in colonna.
  let low = 0
  let high = count - 1
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    const div = pageAt(middle)
    if (div && offsetWithin(div, container).top <= top + SCROLL_TOLERANCE) low = middle
    else high = middle - 1
  }
  const div = pageAt(low)
  if (!div) return null
  const pageTop = offsetWithin(div, container).top
  const height = div.offsetHeight || 1
  const spare = container.scrollWidth - container.clientWidth
  return {
    page: low,
    fraction: Math.min(1, Math.max(0, (top - pageTop) / height)),
    horizontal: spare > 0 ? container.scrollLeft / spare : 0,
  }
}

/**
 * Porta `container` al punto di lettura `anchor`; restituisce la posizione
 * richiesta (`null` se la pagina non c'è).
 *
 * @returns {{top: number, left: number} | null}
 */
export function scrollToAnchor(container, count, pageAt, anchor) {
  if (!container || !anchor || count <= 0) return null
  const div = pageAt(Math.min(anchor.page, count - 1))
  if (!div) return null
  const pageTop = offsetWithin(div, container).top
  const top = Math.round(pageTop + anchor.fraction * (div.offsetHeight || 0))
  const spare = container.scrollWidth - container.clientWidth
  const left = spare > 0 ? Math.round(anchor.horizontal * spare) : 0
  return { top, left }
}

/**
 * La scala da dare a `target` perché segua `source`: l'adattamento se
 * `source` ne usa uno, altrimenti la percentuale esatta; `null` se sono già
 * uguali.
 *
 * @param {{scale: number, scaleValue: string}} source stato di `useViewer`
 * @param {{scale: number, scaleValue: string}} target
 * @returns {string | number | null}
 */
export function followScale(source, target) {
  if (isPreset(source.scaleValue)) return source.scaleValue === target.scaleValue ? null : source.scaleValue
  if (Math.abs(source.scale - target.scale) <= SCALE_TOLERANCE && !isPreset(target.scaleValue)) return null
  return source.scale * 100
}

/** Pagine e contenitore di un visualizzatore di `useViewer`, se è pronto. */
function surfaceOf(viewer) {
  const pdfViewer = viewer.session?.viewer
  const container = viewer.surface?.container
  if (viewer.state.status !== 'ready' || !pdfViewer || !container) return null
  return {
    container,
    count: pdfViewer.pagesCount ?? 0,
    pageAt: (index) => pdfViewer.getPageView?.(index)?.div ?? null,
  }
}

/**
 * Sincronizzazione fra due istanze di `useViewer`.
 *
 * @param {{before: object, after: object}} viewers
 * @param {object} [options]
 * @param {boolean} [options.enabled] stato iniziale dell'interruttore
 * @param {(callback: () => void) => number} [options.schedule] `requestAnimationFrame` (iniettabile nei test)
 */
export function useCompareSync(viewers, { enabled: initial = true, schedule = globalThis.requestAnimationFrame?.bind(globalThis) } = {}) {
  const enabled = ref(Boolean(initial))
  /** Lato che l'utente ha toccato per ultimo: guida l'altro quando si riaccende. */
  const leader = ref('before')
  /** Posizioni impostate da qui: lo scorrimento che provocano non si rimanda indietro. */
  const expected = new Map()
  const pending = new Set()
  let abort = null
  const run = schedule ?? ((callback) => setTimeout(callback, 0))

  const other = (side) => (side === 'before' ? 'after' : 'before')

  /** Copia il punto di lettura di `side` nell'altro pannello. */
  function alignScroll(side) {
    const source = surfaceOf(viewers[side])
    const target = surfaceOf(viewers[other(side)])
    if (!source || !target) return false
    const anchor = scrollAnchor(source.container, source.count, source.pageAt)
    const position = scrollToAnchor(target.container, target.count, target.pageAt, anchor)
    if (!position) return false
    const { container } = target
    const before = [container.scrollTop, container.scrollLeft]
    container.scrollTop = position.top
    container.scrollLeft = position.left
    // Il browser limita la posizione al contenuto: si ricorda quella vera.
    if (container.scrollTop !== before[0] || container.scrollLeft !== before[1]) {
      expected.set(container, [container.scrollTop, container.scrollLeft])
    }
    return true
  }

  /** Porta lo zoom di `side` nell'altro pannello. */
  function alignScale(side) {
    const source = viewers[side]
    const target = viewers[other(side)]
    if (source.state.status !== 'ready' || target.state.status !== 'ready') return false
    const value = followScale(source.state, target.state)
    if (value === null) return false
    return target.setScale(value)
  }

  function onScroll(side, event) {
    const container = event.currentTarget ?? event.target
    const wanted = expected.get(container)
    if (wanted) {
      expected.delete(container)
      if (
        Math.abs(container.scrollTop - wanted[0]) <= SCROLL_TOLERANCE &&
        Math.abs(container.scrollLeft - wanted[1]) <= SCROLL_TOLERANCE
      ) {
        return
      }
    }
    // Segue solo chi guida: lo scorrimento che pdf.js fa da sé nell'altro
    // pannello (zoom ancorato, ridisegno) non deve tornare indietro.
    if (side !== leader.value || !enabled.value || pending.has(side)) return
    pending.add(side)
    // Un allineamento per fotogramma, con la posizione più recente.
    run(() => {
      pending.delete(side)
      if (enabled.value) alignScroll(side)
    })
  }

  /** Contenitori ascoltati: cambiano se i pannelli si rimontano (dialogo chiuso e riaperto). */
  let listened = []

  /** Ascolta lo scorrimento dei due contenitori, se non lo fa già. */
  function listen() {
    const containers = COMPARE_SIDES.map((side) => viewers[side].surface?.container ?? null)
    if (!containers.every(Boolean) || containers.every((container, index) => container === listened[index])) return
    listened = containers
    abort?.abort()
    abort = new AbortController()
    for (const [index, side] of COMPARE_SIDES.entries()) {
      const container = containers[index]
      container.addEventListener('scroll', (event) => onScroll(side, event), { passive: true, signal: abort.signal })
      // Guida il pannello che l'utente tocca: puntatore, rotellina, tastiera, focus.
      const lead = () => (leader.value = side)
      for (const type of ['pointerdown', 'wheel', 'keydown', 'focusin']) {
        container.addEventListener(type, lead, { passive: true, capture: true, signal: abort.signal })
      }
    }
  }

  // Zoom: chi cambia guida l'altro. L'uguaglianza ferma il rimpallo.
  for (const side of COMPARE_SIDES) {
    watch(
      () => [viewers[side].state.scale, viewers[side].state.scaleValue],
      () => {
        if (enabled.value && leader.value === side) alignScale(side)
      },
    )
  }

  // Entrambi pronti, o l'interruttore riacceso: l'altro si allinea a chi guida.
  watch(
    () => [enabled.value, ...COMPARE_SIDES.map((side) => viewers[side].state.status)],
    ([on, ...statuses]) => {
      // `surface` non è reattiva: la si guarda quando lo stato cambia (pannelli montati e pronti).
      listen()
      if (!on || !statuses.every((status) => status === 'ready')) return
      const side = leader.value
      alignScale(side)
      run(() => alignScroll(side))
    },
  )

  onScopeDispose(() => {
    abort?.abort()
    listened = []
  })

  return {
    enabled,
    leader,
    /** Accende o spegne la sincronizzazione. */
    toggle(value = !enabled.value) {
      enabled.value = Boolean(value)
    },
    /** Il lato su cui l'utente agisce (barra di un pannello, scorciatoie del menu). */
    lead(side) {
      if (COMPARE_SIDES.includes(side)) leader.value = side
    },
    alignScroll,
    alignScale,
  }
}
