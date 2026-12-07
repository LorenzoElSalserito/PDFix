/**
 * Operazione "convert": riscrive un singolo PDF come PDF/A-1b.
 */

import { operationDescriptor } from '../catalog.js'
import { appendPages, createDocument } from '../pdf/document.js'
import { savePdfA } from '../pdf/pdfa.js'

export default {
  ...operationDescriptor('convert'),

  async run({ files, output, onProgress }) {
    const date = new Date()
    const title = 'Documento PDF/A'
    const document = await createDocument({ title, date })
    const pages = await appendPages(document, files, onProgress)
    const bytes = await savePdfA(document, output, { title, date })
    return { output, pages, bytes, pdfa: true, sources: files.length }
  },
}
