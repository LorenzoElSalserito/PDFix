/**
 * Operazione "booklet": imposizione a sella.
 *
 * I fogli stampati fronte/retro vengono piegati a metà e infilati uno dentro
 * l'altro: perché la lettura risulti ordinata, sul foglio esterno devono
 * finire l'ultima pagina e la prima, su quello successivo la seconda e la
 * penultima, e così restringendo. L'ordine è calcolato da `bookletOrder`.
 */

import { operationDescriptor } from '../catalog.js'
import { loadDocument, saveDocument } from '../pdf/document.js'
import { imposePages } from '../pdf/imposition.js'
import { PT_PER_MM, bookletOrder } from '../pdf/layout.js'

export default {
  ...operationDescriptor('booklet'),

  async run({ files, output, params, onProgress }) {
    const source = await loadDocument(files[0])
    const pageCount = source.getPageCount()

    // Due facciate per foglio, sempre affiancate: il libretto è un 2-up ordinato.
    const { document, sheets } = await imposePages(source, {
      order: bookletOrder(pageCount),
      perSheet: 2,
      margin: params.marginMm * PT_PER_MM,
      onSheet: ({ index, total, sheets: done }) =>
        onProgress?.({ index, total, file: files[0], pages: done }),
    })

    const bytes = await saveDocument(document, output)
    return { output, pages: sheets, sourcePages: pageCount, bytes, pdfa: false, sources: 1 }
  },
}
