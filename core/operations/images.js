/**
 * Operazione "images": costruisce un PDF a partire da immagini JPG o PNG, una
 * per pagina, incorporate senza ricodifica.
 */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { operationDescriptor } from '../catalog.js'
import { engineError } from '../errors.js'
import { createDocument, saveDocument } from '../pdf/document.js'
import { detectImageFormat, embedImage, fitInside } from '../pdf/images.js'
import { PAGE_SIZES, PT_PER_MM } from '../pdf/layout.js'

/** Foglio richiesto, o `null` se la pagina prende la misura dell'immagine. */
function sheetFor(pageSize) {
  if (pageSize === 'a4') return PAGE_SIZES.a4
  if (pageSize === 'a4-orizzontale') return { width: PAGE_SIZES.a4.height, height: PAGE_SIZES.a4.width }
  return null
}

export default {
  ...operationDescriptor('images'),

  async run({ files, output, params, onProgress }) {
    const document = await createDocument({ title: 'Documento da immagini' })
    const margin = params.marginMm * PT_PER_MM
    const sheet = sheetFor(params.pageSize)

    for (const [index, filePath] of files.entries()) {
      const bytes = await readFile(filePath)
      const format = detectImageFormat(bytes)
      if (!format) throw engineError('image.unrecognized', { file: path.basename(filePath) })

      const image = await embedImage(document, { bytes, format })
      if (sheet) {
        document.addPage([sheet.width, sheet.height]).drawImage(image, fitInside(image, sheet, margin))
      } else {
        document
          .addPage([image.width, image.height])
          .drawImage(image, { x: 0, y: 0, width: image.width, height: image.height })
      }

      onProgress?.({ index, total: files.length, file: filePath, pages: 1 })
    }

    const bytes = await saveDocument(document, output)
    return { output, pages: document.getPageCount(), bytes, pdfa: false, sources: files.length }
  },
}
