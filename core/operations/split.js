/**
 * Operazione "split": divide un documento in più file, una pagina per file o
 * per intervalli.
 *
 * Produce più di un risultato, quindi chiede una cartella invece di un file: i
 * nomi vengono numerati con la stessa larghezza per restare ordinati
 * alfabeticamente.
 */

import path from 'node:path'
import { operationDescriptor } from '../catalog.js'
import { loadDocument, writeParts } from '../pdf/document.js'
import { splitGroups } from '../pdf/pages.js'

/** `parte-01.pdf`, `parte-02.pdf`, … con tanti zeri quanti servono. */
export function partName(baseName, index, total) {
  const width = String(total).length
  return `${baseName}-${String(index + 1).padStart(width, '0')}.pdf`
}

export default {
  ...operationDescriptor('split'),

  async run({ files, outputDir, params, onProgress }) {
    const source = await loadDocument(files[0])
    const groups = splitGroups(params.mode, params.ranges, source.getPageCount())
    const baseName = path.basename(files[0], path.extname(files[0]))

    const parts = groups.map((indices, index) => ({
      indices,
      title: `${baseName} (parte ${index + 1})`,
      fileName: partName(baseName, index, groups.length),
    }))

    return { ...(await writeParts(source, parts, { outputDir, inputs: files, onProgress })), pdfa: false, sources: 1 }
  },
}
