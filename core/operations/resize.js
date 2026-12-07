/**
 * Operazione "resize": porta tutte le pagine allo stesso formato.
 *
 * Serve dopo un'unione di documenti di provenienze diverse, dove convivono A4,
 * A5 e formati di scansione irregolari. Il contenuto viene scalato in modo
 * proporzionale e centrato: non viene mai deformato né tagliato.
 */

import { PDFDocument } from '@cantoo/pdf-lib'
import { operationDescriptor } from '../catalog.js'
import { engineError } from '../errors.js'
import { loadDocument, saveDocument } from '../pdf/document.js'
import { drawInCell } from '../pdf/imposition.js'
import { PAGE_SIZES, PT_PER_MM, insetCell, visualSize } from '../pdf/layout.js'

/**
 * Formato di destinazione richiesto dall'utente.
 *
 * «prima» prende le dimensioni viste della prima pagina, rotazione compresa:
 * è il caso d'uso «rendi tutto uguale a com'è già l'inizio del documento».
 *
 * @param {string} choice
 * @param {{width: number, height: number, rotation: number}} firstPage
 */
export function targetSize(choice, firstPage) {
  if (choice === 'prima') return visualSize(firstPage)
  if (choice === 'a4-orizzontale') {
    return { width: PAGE_SIZES.a4.height, height: PAGE_SIZES.a4.width }
  }
  const size = PAGE_SIZES[choice]
  if (!size) throw engineError('layout.unknownFormat', { format: choice })
  return { ...size }
}

export default {
  ...operationDescriptor('resize'),

  async run({ files, output, params, onProgress }) {
    const source = await loadDocument(files[0])
    const pages = source.getPages()
    const first = pages[0]
    const size = targetSize(params.formato, { ...first.getSize(), rotation: first.getRotation().angle })
    const cell = insetCell({ x: 0, y: 0, ...size }, params.marginMm * PT_PER_MM)

    const target = await PDFDocument.create()
    const embedded = await target.embedPages(pages)

    for (const [index, page] of pages.entries()) {
      const canvas = target.addPage([size.width, size.height])
      drawInCell(canvas, embedded[index], page, cell, { allowEnlarge: params.ingrandisci })
      if (index % 25 === 0) {
        onProgress?.({ index, total: pages.length, file: files[0], pages: index + 1 })
      }
    }

    const bytes = await saveDocument(target, output)
    return { output, pages: pages.length, bytes, pdfa: false, sources: 1 }
  },
}
