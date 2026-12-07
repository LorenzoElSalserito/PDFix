/**
 * Immagini raster dentro i PDF.
 *
 * Le immagini vengono incorporate così come sono — JPEG resta JPEG, PNG resta
 * PNG — senza ricodifica: il documento non perde qualità, la trasparenza di un
 * PNG viene conservata dal formato stesso e non serve alcuna libreria grafica.
 * Il tipo si riconosce dai byte iniziali, non dall'estensione.
 */

import { readFile } from 'node:fs/promises'
import { engineError } from '../errors.js'
import { fitCentered } from './layout.js'

/** Riconosce il formato dai byte iniziali: `'jpg'`, `'png'` o `null`. */
export function detectImageFormat(bytes) {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg'
  if (
    bytes.length > 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'png'
  }
  return null
}

/**
 * Riquadro in cui inscrivere l'immagine dentro la pagina, a meno del margine,
 * mantenendone le proporzioni e senza mai ingrandirla.
 *
 * @returns {{width: number, height: number, x: number, y: number}}
 */
export function fitInside(image, page, margin) {
  const available = { width: page.width - margin * 2, height: page.height - margin * 2 }
  const { scale, x, y } = fitCentered(image, available, { allowEnlarge: false })
  return { width: image.width * scale, height: image.height * scale, x: margin + x, y: margin + y }
}

/**
 * Legge un'immagine scelta come parametro (un timbro, una firma).
 *
 * @returns {Promise<{bytes: Buffer, format: 'jpg'|'png'}>}
 */
export async function readImageFile(filePath) {
  const bytes = await readFile(filePath)
  const format = detectImageFormat(bytes)
  if (!format) throw engineError('image.notPngOrJpg')
  return { bytes, format }
}

/** Incorpora l'immagine nel documento nel suo formato originale. */
export function embedImage(document, { bytes, format }) {
  return format === 'png' ? document.embedPng(bytes) : document.embedJpg(bytes)
}
