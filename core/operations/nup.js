/**
 * Operazione "nup": dispone due o quattro pagine su ogni foglio, nell'ordine
 * del documento. Il foglio del 2-up è orizzontale, quello del 4-up verticale.
 */

import { operationDescriptor } from '../catalog.js'
import { loadDocument, saveDocument } from '../pdf/document.js'
import { imposePages } from '../pdf/imposition.js'
import { PT_PER_MM } from '../pdf/layout.js'

export default {
  ...operationDescriptor('nup'),

  async run({ files, output, params, onProgress }) {
    const source = await loadDocument(files[0])
    const pageCount = source.getPageCount()

    const { document, sheets } = await imposePages(source, {
      order: Array.from({ length: pageCount }, (_, index) => index),
      perSheet: params.perFoglio,
      margin: params.marginMm * PT_PER_MM,
      frame: params.cornice,
      onSheet: ({ index, total, sheets: done }) =>
        onProgress?.({ index, total, file: files[0], pages: done }),
    })

    const bytes = await saveDocument(document, output)
    return { output, pages: sheets, sourcePages: pageCount, bytes, pdfa: false, sources: 1 }
  },
}
