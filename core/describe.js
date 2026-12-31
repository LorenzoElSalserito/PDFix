/**
 * Lettura di un documento senza produrre nulla: pagine, formato, metadati e
 * campi del modulo.
 *
 * L'interfaccia non ne ha bisogno, perché il documento lo mostra; serve a un
 * assistente IA, che deve sapere com'è fatto un PDF prima di lavorarci.
 */

import { stat } from 'node:fs/promises'
import { loadDocument } from './pdf/document.js'
import { describeField, readForm } from './pdf/forms.js'
import { PT_PER_MM, visualSize } from './pdf/layout.js'
import { currentValues } from './operations/metadata.js'
import { EngineError, failure } from './errors.js'

const millimetres = (points) => Math.round(points / PT_PER_MM)

/** Formati delle pagine, dal più frequente, con le dimensioni in millimetri. */
function pageSizes(pages) {
  const counts = new Map()
  for (const page of pages) {
    const { width, height } = visualSize({ ...page.getSize(), rotation: page.getRotation().angle })
    const size = [width, height].map(millimetres).join(' × ')
    counts.set(size, (counts.get(size) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([mm, count]) => ({ mm, pages: count }))
}

/** Un documento senza modulo, o con un modulo che PDFix non tratta, resta descrivibile. */
function formOf(document) {
  try {
    return readForm(document).fields.map(describeField)
  } catch (error) {
    if (error instanceof EngineError) return []
    throw error
  }
}

/**
 * @param {{files?: string[]}} request
 * @returns {Promise<{ok: true, document: object} | {ok: false, code: string, params: object, error: string}>}
 */
export async function describeRequest(request) {
  try {
    const [file] = request.files
    const document = await loadDocument(file)
    return {
      ok: true,
      document: {
        pages: document.getPageCount(),
        sizes: pageSizes(document.getPages()),
        bytes: (await stat(file)).size,
        ...currentValues(document),
        fields: formOf(document),
      },
    }
  } catch (error) {
    return failure(error)
  }
}
