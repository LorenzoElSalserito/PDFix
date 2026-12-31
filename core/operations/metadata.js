/**
 * Operazione "metadata": imposta le informazioni descrittive del documento.
 */

import { operationDescriptor } from '../catalog.js'
import { loadDocument, saveDocument } from '../pdf/document.js'

/** Le parole chiave si scrivono separate da virgola. */
export function parseKeywords(value) {
  return String(value ?? '')
    .split(',')
    .map((keyword) => keyword.trim())
    .filter((keyword) => keyword !== '')
}

const descriptor = operationDescriptor('metadata')

/** Un'informazione che non è testo (un nome, un elenco) non si può leggere: vale come assente. */
function readable(read) {
  try {
    return read() ?? ''
  } catch {
    return ''
  }
}

/** Le informazioni che il documento ha adesso, per chiave di parametro. */
export const currentValues = (document) => ({
  title: readable(() => document.getTitle()),
  author: readable(() => document.getAuthor()),
  subject: readable(() => document.getSubject()),
  keywords: readable(() => document.getKeywords()),
})

export default {
  ...descriptor,

  /** Gli stessi parametri del catalogo, che partono dai valori del documento: modificarne uno non cancella gli altri. */
  async inspect({ files }) {
    const current = currentValues(await loadDocument(files[0]))
    return descriptor.params.map((param) => ({ ...param, default: current[param.key] }))
  },

  async run({ files, output, params, onProgress }) {
    const document = await loadDocument(files[0])

    document.setTitle(params.title)
    document.setAuthor(params.author)
    document.setSubject(params.subject)
    // Una voce sola: pdf-lib unisce le voci con uno spazio, e «contratto di lavoro, ferie» perderebbe la virgola.
    document.setKeywords([parseKeywords(params.keywords).join(', ')])
    document.setModificationDate(new Date())
    onProgress?.({ index: 0, total: 1, file: files[0], pages: document.getPageCount() })

    const bytes = await saveDocument(document, output)
    return { output, pages: document.getPageCount(), bytes, pdfa: false, sources: 1 }
  },
}
