/**
 * Operazione "merge": concatena più PDF in un unico documento, opzionalmente
 * marcato PDF/A-1b.
 */

import { operationDescriptor } from '../catalog.js'
import { appendPages, createDocument, saveDocument } from '../pdf/document.js'
import { savePdfA } from '../pdf/pdfa.js'

export default {
  ...operationDescriptor('merge'),

  async run({ files, output, pdfa, onProgress }) {
    const date = new Date()
    const title = pdfa ? 'Documento unito (PDF/A)' : 'Documento unito'
    const document = await createDocument({ title, date })
    const pages = await appendPages(document, files, onProgress)
    const bytes = pdfa ? await savePdfA(document, output, { title, date }) : await saveDocument(document, output)
    return { output, pages, bytes, pdfa, sources: files.length }
  },
}
