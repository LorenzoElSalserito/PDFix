/**
 * Zoom e tastiera del visualizzatore, come funzioni pure.
 *
 * La scala di pdf.js vale 1 alla dimensione reale (1 pt = 1/72 di pollice a
 * 96 dpi CSS): la percentuale mostrata è la scala × 100. I limiti 25–400 % e i
 * passi vengono da VIEWER RV-4 e DESIGN-BRIEF §13.1 (passi che comprendono
 * quelli dello zoom dell'interfaccia, 25–150 %).
 */

export const MIN_ZOOM = 25
export const MAX_ZOOM = 400

/** Passi di −/+ e delle scorciatoie, in percentuale. */
export const ZOOM_LEVELS = [25, 33, 50, 67, 75, 100, 125, 150, 200, 250, 300, 400]

/** Adattamenti offerti dal menu dello zoom, nei valori di `currentScaleValue`. */
export const ZOOM_PRESETS = ['auto', 'page-width', 'page-fit', 'page-actual']

/** Scala iniziale: la larghezza della pagina, ma mai oltre il 125 % (pdf.js `auto`). */
export const INITIAL_SCALE = 'auto'

/** Tolleranza: 99,6 % è già «100 %» per chi guarda il numero arrotondato. */
const EPSILON = 0.5

export function clampZoom(percent) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, percent))
}

/** Percentuale intera mostrata per una scala di pdf.js. */
export function percentOf(scale) {
  return Math.round(scale * 100)
}

/** Passo successivo a `percent`, o il massimo. */
export function nextZoom(percent) {
  return ZOOM_LEVELS.find((level) => level > percent + EPSILON) ?? MAX_ZOOM
}

/** Passo precedente a `percent`, o il minimo. */
export function previousZoom(percent) {
  return ZOOM_LEVELS.findLast((level) => level < percent - EPSILON) ?? MIN_ZOOM
}

/** `value` è un adattamento (non un numero)? */
export function isPreset(value) {
  return ZOOM_PRESETS.includes(value)
}

/** Pixel per unità di `WheelEvent.deltaMode`: pixel, righe, pagine. */
const DELTA_UNITS = [1, 16, 800]

/**
 * Ctrl+rotellina a passi: una tacca di rotellina dà un passo (mai più di uno
 * per evento, qualunque sia il `deltaY` del sistema), un touchpad — molti
 * eventi piccoli — uno ogni `threshold` pixel accumulati.
 *
 * @param {number} [threshold] pixel per passo
 * @returns {(event: {deltaY: number, deltaMode?: number}) => number} 1 =
 *   ingrandisci, −1 = riduci, 0 = ancora nulla
 */
export function wheelStepper(threshold = 40) {
  let accumulated = 0
  return (event) => {
    const delta = event.deltaY * (DELTA_UNITS[event.deltaMode ?? 0] ?? 1)
    // Cambio di verso: si riparte, altrimenti il primo passo tarda.
    if (Math.sign(delta) !== Math.sign(accumulated)) accumulated = 0
    accumulated += delta
    if (Math.abs(accumulated) < threshold) return 0
    const step = accumulated < 0 ? 1 : -1
    accumulated = 0
    return step
  }
}

/**
 * Tasti di navigazione con il focus sul documento. Le frecce su e giù e
 * PgSu/PgGiù restano allo scorrimento nativo; sinistra e destra cambiano
 * pagina solo se non c'è nulla da scorrere in orizzontale.
 *
 * @param {KeyboardEvent} event
 * @param {{horizontalOverflow: boolean}} context
 * @returns {'first'|'last'|'previous'|'next'|null}
 */
export function navigationKey(event, { horizontalOverflow = false } = {}) {
  if (event.altKey || event.shiftKey || event.metaKey) return null
  if (event.key === 'Home') return 'first'
  if (event.key === 'End') return 'last'
  if (event.ctrlKey || horizontalOverflow) return null
  if (event.key === 'ArrowLeft') return 'previous'
  if (event.key === 'ArrowRight') return 'next'
  return null
}
