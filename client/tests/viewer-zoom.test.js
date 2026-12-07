/**
 * Zoom, rotellina e tasti del visualizzatore (funzioni pure di `viewer/zoom.js`),
 * più il registro degli overlay e le conversioni di coordinate dello strato 5.
 */

import { describe, expect, it } from 'vitest'
import { defineComponent } from 'vue'
import {
  MAX_ZOOM,
  MIN_ZOOM,
  ZOOM_LEVELS,
  clampZoom,
  isPreset,
  navigationKey,
  nextZoom,
  percentOf,
  previousZoom,
  wheelStepper,
} from '../src/viewer/zoom.js'
import { coversPage, createOverlayRegistry, overlayProps, pageCoordinates } from '../src/viewer/overlays.js'

describe('zoom', () => {
  it('resta fra 25 e 400 % (RV-4) e comprende i passi dell interfaccia', () => {
    expect([MIN_ZOOM, MAX_ZOOM]).toEqual([25, 400])
    expect(ZOOM_LEVELS[0]).toBe(MIN_ZOOM)
    expect(ZOOM_LEVELS.at(-1)).toBe(MAX_ZOOM)
    for (const step of [25, 50, 75, 100, 125, 150]) expect(ZOOM_LEVELS).toContain(step)
    expect(clampZoom(10)).toBe(25)
    expect(clampZoom(1000)).toBe(400)
    expect(clampZoom(133)).toBe(133)
  })

  it('passa al passo successivo o precedente, anche da un valore intermedio', () => {
    expect(nextZoom(100)).toBe(125)
    expect(previousZoom(100)).toBe(75)
    expect(nextZoom(92)).toBe(100)
    expect(previousZoom(92)).toBe(75)
    // 99,7 % si legge «100 %»: il passo dopo è 125, non 100.
    expect(nextZoom(99.7)).toBe(125)
    expect(nextZoom(400)).toBe(400)
    expect(previousZoom(25)).toBe(25)
  })

  it('converte la scala di pdf.js in percentuale e riconosce gli adattamenti', () => {
    expect(percentOf(1)).toBe(100)
    expect(percentOf(0.9234)).toBe(92)
    expect(isPreset('page-width')).toBe(true)
    expect(isPreset('page-actual')).toBe(true)
    expect(isPreset('150')).toBe(false)
  })
})

describe('Ctrl+rotellina', () => {
  it('una tacca di rotellina fa un passo, mai di più', () => {
    const step = wheelStepper()
    expect(step({ deltaY: -120 })).toBe(1)
    expect(step({ deltaY: 120 })).toBe(-1)
    expect(step({ deltaY: -3, deltaMode: 1 })).toBe(1)
    expect(step({ deltaY: 1, deltaMode: 2 })).toBe(-1)
  })

  it('un touchpad accumula eventi piccoli e riparte se cambia verso', () => {
    const step = wheelStepper(50)
    expect(step({ deltaY: -20 })).toBe(0)
    expect(step({ deltaY: -20 })).toBe(0)
    expect(step({ deltaY: -20 })).toBe(1)
    expect(step({ deltaY: -20 })).toBe(0)
    expect(step({ deltaY: 30 })).toBe(0)
    expect(step({ deltaY: 30 })).toBe(-1)
  })
})

describe('tasti sul documento', () => {
  const key = (name, extra = {}) => ({ key: name, altKey: false, shiftKey: false, metaKey: false, ctrlKey: false, ...extra })

  it('Inizio e Fine vanno alla prima e all ultima pagina', () => {
    expect(navigationKey(key('Home'))).toBe('first')
    expect(navigationKey(key('End'))).toBe('last')
    expect(navigationKey(key('End', { ctrlKey: true }))).toBe('last')
  })

  it('le frecce laterali cambiano pagina solo senza nulla da scorrere in orizzontale', () => {
    expect(navigationKey(key('ArrowRight'))).toBe('next')
    expect(navigationKey(key('ArrowLeft'))).toBe('previous')
    expect(navigationKey(key('ArrowRight'), { horizontalOverflow: true })).toBeNull()
  })

  it('PgSu/PgGiù, frecce verticali e combinazioni restano allo scorrimento nativo', () => {
    for (const name of ['PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', ' ']) expect(navigationKey(key(name))).toBeNull()
    expect(navigationKey(key('Home', { shiftKey: true }))).toBeNull()
    expect(navigationKey(key('ArrowLeft', { altKey: true }))).toBeNull()
  })
})

/**
 * Viewport con la stessa algebra di `PageViewport` di pdf.js: trasformazione
 * affine dalla pagina (punti, origine in basso) alla vista (pixel, origine in
 * alto), con scala, rotazione e CropBox spostato.
 */
function fakeViewport({ width = 600, height = 800, scale = 1.5, rotation = 0, offset = [0, 0] }) {
  const [ox, oy] = offset
  const cos = [1, 0, -1, 0][rotation / 90]
  const sin = [0, 1, 0, -1][rotation / 90]
  // Punto PDF → vista: (x, y) → ruotato e capovolto in y, poi scalato.
  const centerX = width / 2
  const centerY = height / 2
  const toView = (x, y) => {
    const dx = x - ox - centerX
    const dy = -(y - oy - centerY)
    const rx = dx * cos - dy * sin
    const ry = dx * sin + dy * cos
    const swap = rotation % 180 !== 0
    return [(rx + (swap ? centerY : centerX)) * scale, (ry + (swap ? centerX : centerY)) * scale]
  }
  const toPdf = (vx, vy) => {
    const swap = rotation % 180 !== 0
    const rx = vx / scale - (swap ? centerY : centerX)
    const ry = vy / scale - (swap ? centerX : centerY)
    const dx = rx * cos + ry * sin
    const dy = -rx * sin + ry * cos
    return [dx + centerX + ox, -dy + centerY + oy]
  }
  const swap = rotation % 180 !== 0
  return {
    width: (swap ? height : width) * scale,
    height: (swap ? width : height) * scale,
    rotation,
    scale,
    convertToViewportPoint: toView,
    convertToPdfPoint: toPdf,
  }
}

describe('strato 5: coordinate e registro degli overlay', () => {
  it('toPdf e toView sono l una l inversa dell altra con ogni rotazione e un CropBox spostato', () => {
    for (const rotation of [0, 90, 180, 270]) {
      const { toPdf, toView } = pageCoordinates(fakeViewport({ rotation, offset: [36, 72] }))
      const point = [123.5, 456.25]
      const [x, y] = toPdf(toView(point))
      expect(x).toBeCloseTo(point[0], 6)
      expect(y).toBeCloseTo(point[1], 6)
    }
  })

  it('passa a ogni overlay pagina, misure, rotazione, scala e conversioni', () => {
    const viewport = fakeViewport({ rotation: 90 })
    const props = overlayProps(2, viewport)
    expect(props).toMatchObject({ pageNumber: 2, width: 1200, height: 900, rotation: 90, scale: 1.5 })
    expect(typeof props.toPdf).toBe('function')
    expect(typeof props.toView).toBe('function')
  })

  it('registra, filtra per pagina e rimuove gli overlay', () => {
    const registry = createOverlayRegistry()
    const Firma = defineComponent({ render: () => null })
    const remove = registry.registerOverlay({ id: 'firma', pages: [1, 3], component: Firma })
    registry.registerOverlay({ id: 'ritaglio', pages: 'all', component: Firma, interactive: true })

    expect(registry.forPage(1).map((entry) => entry.id)).toEqual(['firma', 'ritaglio'])
    expect(registry.forPage(2).map((entry) => entry.id)).toEqual(['ritaglio'])
    expect(registry.list.find((entry) => entry.id === 'ritaglio').interactive).toBe(true)
    expect(coversPage({ pages: [3] }, 3)).toBe(true)

    remove()
    expect(registry.forPage(1).map((entry) => entry.id)).toEqual(['ritaglio'])
  })

  it('rifiuta definizioni incomplete o duplicate', () => {
    const registry = createOverlayRegistry()
    const component = defineComponent({ render: () => null })
    expect(() => registry.registerOverlay({ component })).toThrow(/id/)
    expect(() => registry.registerOverlay({ id: 'x' })).toThrow(/componente/)
    expect(() => registry.registerOverlay({ id: 'x', component, pages: 3 })).toThrow(/pages/)
    registry.registerOverlay({ id: 'x', component })
    expect(() => registry.registerOverlay({ id: 'x', component })).toThrow(/già/)
  })
})
