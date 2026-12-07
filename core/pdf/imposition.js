/**
 * Imposizione: pagine di un documento ridisegnate dentro fogli nuovi.
 *
 * Le pagine sorgente vengono incorporate come disegni (`embedPages`), non
 * copiate: un'unica scansione del documento di partenza e una sola copia delle
 * risorse condivise. Annotazioni e campi modulo non sopravvivono — è il prezzo
 * dell'impaginazione, e vale per qualunque strumento faccia questa operazione.
 */

import { PDFDocument, degrees, rgb } from '@cantoo/pdf-lib'
import { cellAt, insetCell, placement, sheetGrid } from './layout.js'

/** Cornice sottile attorno a ogni pagina collocata: aiuta a tagliare diritto. */
const FRAME_COLOR = rgb(0.6, 0.6, 0.6)

/**
 * Disegna una pagina incorporata dentro una cella, rotazione compresa.
 *
 * @param {import('@cantoo/pdf-lib').PDFPage} canvas foglio di destinazione
 * @param {import('@cantoo/pdf-lib').PDFEmbeddedPage} embedded
 * @param {import('@cantoo/pdf-lib').PDFPage} page pagina sorgente, per dimensioni e rotazione
 * @param {{x: number, y: number, width: number, height: number}} cell
 * @param {{allowEnlarge?: boolean}} [options]
 */
export function drawInCell(canvas, embedded, page, cell, options) {
  const spot = placement({ ...page.getSize(), rotation: page.getRotation().angle }, cell, options)
  canvas.drawPage(embedded, {
    x: spot.x,
    y: spot.y,
    xScale: spot.scale,
    yScale: spot.scale,
    rotate: degrees(spot.rotate),
  })
}

/**
 * Dispone le pagine sui fogli di una griglia (`sheetGrid`), nell'ordine dato.
 *
 * @param {import('@cantoo/pdf-lib').PDFDocument} source
 * @param {{order: (number|null)[], perSheet: 2|4, margin: number, frame?: boolean, onSheet?: Function}} options
 *   `order` elenca, posto per posto, l'indice della pagina da collocare; `null`
 *   lascia la facciata bianca. `margin` è in punti.
 * @returns {Promise<{document: import('@cantoo/pdf-lib').PDFDocument, sheets: number}>}
 */
export async function imposePages(source, { order, perSheet, margin, frame = false, onSheet }) {
  const { columns, rows, sheet } = sheetGrid(perSheet)
  const pages = source.getPages()
  const document = await PDFDocument.create()
  const embedded = await document.embedPages(pages)

  let sheets = 0
  for (let start = 0; start < order.length; start += perSheet) {
    const canvas = document.addPage([sheet.width, sheet.height])
    sheets++

    for (let slot = 0; slot < perSheet; slot++) {
      const index = order[start + slot]
      if (index === null || index === undefined) continue

      const cell = insetCell(cellAt(slot, { columns, rows, width: sheet.width, height: sheet.height }), margin)
      drawInCell(canvas, embedded[index], pages[index], cell)
      if (frame) {
        canvas.drawRectangle({ ...cell, borderColor: FRAME_COLOR, borderWidth: 0.5 })
      }
    }

    onSheet?.({ index: start, total: order.length, sheets })
  }

  return { document, sheets }
}
