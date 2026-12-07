/**
 * Strato 5 della pagina: l'overlay di PDFix (docs/studi/VIEWER.md §8).
 *
 * Gli strati 1–4 (canvas, testo, annotazioni, editor nativo spento) sono di
 * pdf.js; sopra, ogni pagina disegnata riceve un contenitore `.pdfix-overlay`
 * in cui `PdfViewer.vue` monta con `<Teleport>` i componenti registrati qui.
 * Oggi nessuno si registra: il contenitore c'è, vuoto, e il contratto è
 * pronto per la firma (V.16) e per l'editing (EDITING.md). Il contratto è
 * scritto in PLAN §12A.1 «Estendere il visualizzatore» e fissato da
 * `client/tests/viewer-overlay-contract.test.js` (pdf.js vero).
 */

import { markRaw, shallowReactive } from 'vue'

/**
 * Conversioni fra pixel della pagina mostrata e punti PDF (origine in basso a
 * sinistra). Avvolgono il `PageViewport` di pdf.js, che conosce `/Rotate`,
 * rotazione della vista, scala e CropBox.
 *
 * @param {{convertToPdfPoint: Function, convertToViewportPoint: Function}} viewport
 */
export function pageCoordinates(viewport) {
  return {
    /** [x, y] in pixel CSS dall'angolo in alto a sinistra della pagina → punti PDF. */
    toPdf: ([x, y]) => viewport.convertToPdfPoint(x, y),
    /** [x, y] in punti PDF → pixel CSS sulla pagina. */
    toView: ([x, y]) => viewport.convertToViewportPoint(x, y),
  }
}

/** Props passate a ogni istanza di overlay montata su una pagina. */
export function overlayProps(pageNumber, viewport) {
  return {
    pageNumber,
    viewport,
    width: viewport.width,
    height: viewport.height,
    rotation: viewport.rotation,
    scale: viewport.scale,
    ...pageCoordinates(viewport),
  }
}

/** La definizione `pages` comprende la pagina? */
export function coversPage(definition, pageNumber) {
  return definition.pages === 'all' || (Array.isArray(definition.pages) && definition.pages.includes(pageNumber))
}

/**
 * Registro degli overlay di un visualizzatore.
 *
 * @returns {{
 *   list: Array<{id: string, pages: 'all'|number[], component: object, interactive: boolean}>,
 *   registerOverlay: (definition: object) => () => void,
 *   forPage: (pageNumber: number) => object[],
 * }}
 */
export function createOverlayRegistry() {
  const list = shallowReactive([])

  function registerOverlay({ id, pages = 'all', component, interactive = false }) {
    if (!id || typeof id !== 'string') throw new TypeError('registerOverlay: id mancante')
    if (!component) throw new TypeError(`registerOverlay: componente mancante per «${id}»`)
    if (pages !== 'all' && !Array.isArray(pages)) throw new TypeError(`registerOverlay: pages non valido per «${id}»`)
    if (list.some((entry) => entry.id === id)) throw new Error(`registerOverlay: «${id}» è già registrato`)
    const entry = { id, pages, component: markRaw(component), interactive: Boolean(interactive) }
    list.push(entry)
    return () => {
      const index = list.indexOf(entry)
      if (index >= 0) list.splice(index, 1)
    }
  }

  return {
    list,
    registerOverlay,
    forPage: (pageNumber) => list.filter((entry) => coversPage(entry, pageNumber)),
  }
}
