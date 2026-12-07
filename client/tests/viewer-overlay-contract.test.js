// @vitest-environment node
/**
 * Contratto dell'overlay (strato 5, VIEWER §8, storia V.14) sul `PageViewport`
 * **vero** di pdf.js, non su un doppio: le pagine sono costruite con pdf-lib
 * e lette dalla build `legacy` di pdf.js in Node (il disegno non serve, solo
 * la geometria).
 *
 * Due casi che rompono le conversioni ingenue: una pagina con `/Rotate 90` e
 * una con MediaBox a origine non nulla e CropBox spostato. Le attese sono
 * calcolate a mano dalla geometria della pagina, non lette da pdf.js:
 *
 * - `/Rotate 90` (senso orario), scala s: (x, y) PDF → (y·s, x·s) in vista;
 * - CropBox [x0 y0 x1 y1], scala s: (x, y) → ((x − x0)·s, (y1 − y)·s).
 *
 * `toView` e `toPdf` devono rispettarle, essere l'una l'inversa dell'altra
 * anche con la rotazione della vista sommata a quella del file, e
 * `overlayProps` deve passare misure, rotazione e scala del viewport.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PDFDocument, degrees } from '@cantoo/pdf-lib'
import { createOverlayRegistry, overlayProps, pageCoordinates } from '../src/viewer/overlays.js'

// pdf.js 6 usa `Promise.withResolvers` (Node 22); la suite gira anche su Node 20.
Promise.withResolvers ??= function withResolvers() {
  let resolve
  let reject
  const promise = new Promise((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

const MEDIA = [50, 50, 662, 842]
const CROP = [100, 150, 500, 650]

let task
let rotated
let cropped

beforeAll(async () => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const document = await PDFDocument.create()
  document.addPage([612, 792]).setRotation(degrees(90))
  const page = document.addPage([612, 792])
  page.setMediaBox(MEDIA[0], MEDIA[1], MEDIA[2] - MEDIA[0], MEDIA[3] - MEDIA[1])
  page.setCropBox(CROP[0], CROP[1], CROP[2] - CROP[0], CROP[3] - CROP[1])
  task = pdfjs.getDocument({ data: await document.save(), isEvalSupported: false, useSystemFonts: false })
  const pdf = await task.promise
  rotated = await pdf.getPage(1)
  cropped = await pdf.getPage(2)
}, 30_000)

afterAll(() => task?.destroy())

const close = (actual, expected) => {
  expect(actual[0]).toBeCloseTo(expected[0], 6)
  expect(actual[1]).toBeCloseTo(expected[1], 6)
}

describe('contratto dell overlay su pdf.js vero', () => {
  it('pagina /Rotate 90: toView segue la rotazione del file, toPdf torna indietro', () => {
    expect(rotated.rotate).toBe(90)
    const scale = 1.5
    const viewport = rotated.getViewport({ scale })
    const { toPdf, toView } = pageCoordinates(viewport)
    expect([viewport.width, viewport.height]).toEqual([792 * scale, 612 * scale])
    for (const point of [[0, 0], [612, 0], [0, 792], [100, 200], [611.5, 791.25]]) {
      close(toView(point), [point[1] * scale, point[0] * scale])
      close(toPdf(toView(point)), point)
    }
  })

  it('MediaBox a origine non nulla e CropBox spostato: l origine della vista è l angolo alto-sinistro del CropBox', () => {
    expect(cropped.view).toEqual(CROP)
    const scale = 2
    const viewport = cropped.getViewport({ scale })
    const { toPdf, toView } = pageCoordinates(viewport)
    expect([viewport.width, viewport.height]).toEqual([(CROP[2] - CROP[0]) * scale, (CROP[3] - CROP[1]) * scale])
    close(toView([CROP[0], CROP[3]]), [0, 0])
    close(toView([CROP[2], CROP[1]]), [viewport.width, viewport.height])
    for (const point of [[300, 400], [123.25, 600.5], [499, 151]]) {
      close(toView(point), [(point[0] - CROP[0]) * scale, (CROP[3] - point[1]) * scale])
      close(toPdf(toView(point)), point)
    }
    // Un clic nell'angolo alto-sinistro della pagina mostrata è il punto (x0, y1) del CropBox, in punti.
    close(toPdf([0, 0]), [CROP[0], CROP[3]])
  })

  it('con la rotazione della vista sommata a quella del file le conversioni restano inverse', () => {
    for (const page of [rotated, cropped]) {
      for (const view of [0, 90, 180, 270]) {
        const viewport = page.getViewport({ scale: 1.25, rotation: (page.rotate + view) % 360 })
        const { toPdf, toView } = pageCoordinates(viewport)
        const [x0, y0, x1, y1] = page.view
        for (const point of [[x0, y0], [x1, y1], [(x0 + x1) / 2, y0 + 10]]) close(toPdf(toView(point)), point)
        // I quattro angoli della pagina finiscono negli angoli del riquadro mostrato.
        const corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map((corner) => toView(corner).map((value) => Math.round(value)))
        expect(new Set(corners.map(([x]) => x))).toEqual(new Set([0, Math.round(viewport.width)]))
        expect(new Set(corners.map(([, y]) => y))).toEqual(new Set([0, Math.round(viewport.height)]))
      }
    }
  })

  it('overlayProps passa al componente misure, rotazione, scala e le due conversioni', () => {
    const viewport = rotated.getViewport({ scale: 2, rotation: 180 })
    const props = overlayProps(4, viewport)
    expect(props).toMatchObject({ pageNumber: 4, width: viewport.width, height: viewport.height, rotation: 180, scale: 2 })
    expect(props.viewport).toBe(viewport)
    close(props.toPdf(props.toView([10, 20])), [10, 20])
  })

  it('registerOverlay: pagine scelte, interattività e rimozione', () => {
    const registry = createOverlayRegistry()
    const component = { name: 'Prova' }
    const remove = registry.registerOverlay({ id: 'prova', pages: [2], component, interactive: true })
    expect(registry.forPage(1)).toEqual([])
    expect(registry.forPage(2)).toMatchObject([{ id: 'prova', interactive: true }])
    expect(() => registry.registerOverlay({ id: 'prova', component })).toThrow(/già registrato/)
    expect(() => registry.registerOverlay({ id: 'altro', pages: 3, component })).toThrow(TypeError)
    remove()
    expect(registry.list).toHaveLength(0)
  })
})
