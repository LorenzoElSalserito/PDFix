/**
 * Operazione "remove": elimina le pagine indicate e conserva le altre
 * nell'ordine originale.
 */

import { operationDescriptor } from '../catalog.js'
import { engineError } from '../errors.js'
import { documentFromPages, loadDocument, saveDocument } from '../pdf/document.js'
import { complementOf, parsePageSelection } from '../pdf/pages.js'

export default {
  ...operationDescriptor('remove'),

  async run({ files, output, params, onProgress }) {
    const source = await loadDocument(files[0])
    const pageCount = source.getPageCount()
    const removed = parsePageSelection(params.pages, pageCount)
    const kept = complementOf(removed, pageCount)

    if (kept.length === 0) throw engineError('pages.removeAll')

    const target = await documentFromPages(source, kept, { title: 'Documento ridotto' })
    onProgress?.({ index: 0, total: 1, file: files[0], pages: kept.length })

    const bytes = await saveDocument(target, output)
    return { output, pages: kept.length, bytes, pdfa: false, sources: 1, removed: removed.length }
  },
}
