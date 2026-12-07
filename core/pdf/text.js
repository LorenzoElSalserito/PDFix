/**
 * Testo disegnato sulle pagine con i font standard del PDF.
 *
 * I font standard non vengono incorporati — pesano quanto niente — ma coprono
 * solo Latin-1: un carattere fuori da lì diventerebbe illeggibile, quindi il
 * testo va controllato prima di disegnarlo. È anche il motivo per cui le pagine
 * che li usano non sono dichiarabili PDF/A.
 */

import { rgb } from '@cantoo/pdf-lib'
import { edgePosition } from './layout.js'

/** Colore di numeri ed etichette: un grigio scuro, leggibile senza pesare. */
const LABEL_COLOR = rgb(0.2, 0.2, 0.2)

/** Il testo è disegnabile con un font standard? La stringa vuota lo è. */
export function isStandardFontText(text) {
  return /^[\x20-\xFF]*$/.test(text)
}

/**
 * Coordinate di un'etichetta accostata al bordo della pagina.
 *
 * @param {string} position una delle sei combinazioni alto/basso × sinistra/centro/destra
 */
export function labelPosition(position, { width, height, textWidth, size }) {
  return edgePosition(position, { width, height }, { width: textWidth, height: size })
}

/**
 * Scrive un'etichetta (un numero di pagina, un codice Bates) vicino al bordo.
 *
 * @param {import('@cantoo/pdf-lib').PDFPage} page
 * @param {string} label
 * @param {{font: import('@cantoo/pdf-lib').PDFFont, size: number, position: string}} style
 */
export function drawEdgeLabel(page, label, { font, size, position }) {
  const { width, height } = page.getSize()
  page.drawText(label, {
    ...labelPosition(position, { width, height, textWidth: font.widthOfTextAtSize(label, size), size }),
    size,
    font,
    color: LABEL_COLOR,
  })
}
