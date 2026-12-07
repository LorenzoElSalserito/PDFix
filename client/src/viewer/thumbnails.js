/**
 * Miniature del pannello laterale: geometria della lista virtualizzata e coda
 * di rendering (docs/studi/VIEWER.md §6.6, RV-3).
 *
 * `PDFThumbnailViewer` di pdf.js non è esportato dal componente: le miniature
 * sono nostre. Tutte le caselle hanno la stessa altezza (rapporto della
 * pagina 1): la lista non salta mentre le pagine si caricano e la posizione
 * di una miniatura è un prodotto, anche con migliaia di pagine. Una pagina
 * con proporzioni diverse si disegna dentro la casella, centrata.
 */

/** Larghezza della casella in px CSS. */
export const THUMB_WIDTH = 120
/** Limiti dell'altezza della casella: pagine estreme non fanno righe enormi o schiacciate. */
export const THUMB_MIN_HEIGHT = 60
export const THUMB_MAX_HEIGHT = 200
/** Spazio verticale di una riga oltre la casella: margini, numero di pagina. */
export const ROW_EXTRA = 36
/** Righe disegnate oltre il bordo visibile, sopra e sotto. */
export const OVERSCAN = 3
/** Miniature disegnate in parallelo. */
export const MAX_CONCURRENT = 2
/** Canvas tenuti in memoria (≈ 120×170×dpr² ciascuno). */
export const CACHE_SIZE = 120

/**
 * Altezza della casella per un rapporto altezza/larghezza della pagina.
 *
 * @param {number} ratio altezza / larghezza (già ruotato per la vista)
 */
export function thumbBoxHeight(ratio) {
  const value = Number.isFinite(ratio) && ratio > 0 ? ratio : Math.SQRT2
  return Math.round(Math.min(THUMB_MAX_HEIGHT, Math.max(THUMB_MIN_HEIGHT, THUMB_WIDTH * value)))
}

/**
 * Righe da montare per la posizione di scorrimento.
 *
 * @returns {{start: number, end: number}} indici 0-based, `end` escluso
 */
export function visibleRange({ scrollTop, viewportHeight, rowHeight, count, overscan = OVERSCAN }) {
  if (count <= 0 || rowHeight <= 0) return { start: 0, end: 0 }
  const first = Math.floor(Math.max(0, scrollTop) / rowHeight)
  const last = Math.ceil((Math.max(0, scrollTop) + Math.max(0, viewportHeight)) / rowHeight)
  return { start: Math.max(0, first - overscan), end: Math.min(count, last + overscan) }
}

/**
 * Scorrimento minimo perché la riga `index` sia interamente visibile; `null`
 * se lo è già.
 */
export function scrollToReveal({ index, scrollTop, viewportHeight, rowHeight }) {
  const top = index * rowHeight
  const bottom = top + rowHeight
  if (top < scrollTop) return top
  if (bottom > scrollTop + viewportHeight) return Math.max(0, bottom - viewportHeight)
  return null
}

/**
 * Coda delle miniature: al massimo `concurrency` disegni insieme, nell'ordine
 * delle richieste; una richiesta annullata prima di partire non parte, una già
 * partita interrompe il `RenderTask` di pdf.js. I canvas finiti restano in una
 * cache LRU: tornando su una miniatura già vista non si ridisegna.
 *
 * @param {object} options
 * @param {(job: {pageNumber: number, rotation: number, width: number, height: number}) => {promise: Promise<HTMLCanvasElement>, cancel: () => void}} options.draw
 *   disegna una pagina in un canvas nuovo (pdf.js, in `useViewer`)
 * @param {number} [options.concurrency]
 * @param {number} [options.cacheSize]
 */
export function createThumbnailQueue({ draw, concurrency = MAX_CONCURRENT, cacheSize = CACHE_SIZE }) {
  /** chiave → canvas, in ordine d'uso (l'ultimo è il più recente) */
  const cache = new Map()
  const waiting = []
  const running = new Set()
  let generation = 0

  const keyOf = ({ pageNumber, rotation, width, height, dpr = 1 }) => `${pageNumber}:${rotation}:${width}x${height}@${dpr}`

  function remember(key, canvas) {
    cache.delete(key)
    cache.set(key, canvas)
    while (cache.size > cacheSize) {
      const [oldest, dropped] = cache.entries().next().value
      cache.delete(oldest)
      // Libera subito la memoria del canvas (il GC non sa quanto pesa), ma non
      // svuotare una miniatura ancora a schermo.
      if (!dropped.isConnected) {
        dropped.width = 0
        dropped.height = 0
      }
    }
  }

  function pump() {
    while (running.size < concurrency && waiting.length > 0) {
      const request = waiting.shift()
      if (request.cancelled) continue
      start(request)
    }
  }

  function start(request) {
    const current = generation
    const task = draw(request.job)
    request.task = task
    running.add(request)
    task.promise.then(
      (canvas) => {
        if (current !== generation) return
        remember(request.key, canvas)
        if (!request.cancelled) request.onCanvas(canvas)
      },
      () => {
        // Annullata o pagina non disegnabile: la casella resta vuota.
      },
    ).finally(() => {
      running.delete(request)
      pump()
    })
  }

  return {
    /**
     * Chiede la miniatura; `onCanvas` riceve il canvas (subito se in cache).
     *
     * @returns {() => void} annulla la richiesta
     */
    request(job, onCanvas) {
      const key = keyOf(job)
      const cached = cache.get(key)
      if (cached) {
        remember(key, cached)
        onCanvas(cached)
        return () => {}
      }
      const request = { job, key, onCanvas, cancelled: false, task: null }
      waiting.push(request)
      pump()
      return () => {
        if (request.cancelled) return
        request.cancelled = true
        request.task?.cancel()
      }
    },

    /** Svuota coda e cache (documento chiuso o sostituito). */
    reset() {
      generation++
      for (const request of waiting) request.cancelled = true
      waiting.length = 0
      for (const request of running) {
        request.cancelled = true
        request.task?.cancel()
      }
      for (const canvas of cache.values()) {
        canvas.width = 0
        canvas.height = 0
      }
      cache.clear()
    },

    /** Per i test e le misure. */
    get stats() {
      return { cached: cache.size, waiting: waiting.filter((request) => !request.cancelled).length, running: running.size }
    },
  }
}
