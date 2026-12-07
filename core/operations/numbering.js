/**
 * Operazione "numbering": stampa il numero di pagina.
 */

import { StandardFonts } from '@cantoo/pdf-lib'
import { operationDescriptor } from '../catalog.js'
import { loadDocument, saveDocument } from '../pdf/document.js'
import { formatPageLabel } from '../pdf/pages.js'
import { drawEdgeLabel } from '../pdf/text.js'

export default {
  ...operationDescriptor('numbering'),

  async run({ files, output, params, onProgress }) {
    const { size, start, position } = params

    const document = await loadDocument(files[0])
    const font = await document.embedFont(StandardFonts.Helvetica)
    const pages = document.getPages()
    const total = pages.length + start - 1

    for (const [index, page] of pages.entries()) {
      drawEdgeLabel(page, formatPageLabel(params.format, start + index, total), { font, size, position })
      if (index % 25 === 0) onProgress?.({ index, total: pages.length, file: files[0], pages: index + 1 })
    }

    const bytes = await saveDocument(document, output)
    return { output, pages: pages.length, bytes, pdfa: false, sources: 1 }
  },
}
