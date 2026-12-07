/**
 * Operazione "splitbookmarks": divide un documento seguendo i suoi segnalibri.
 *
 * Ogni segnalibro di primo livello apre una parte, che arriva fino alla pagina
 * precedente il segnalibro successivo. È la divisione che serve quando un
 * fascicolo unico contiene documenti distinti già intitolati: i nomi dei file
 * prodotti vengono dai titoli, non da un contatore anonimo.
 */

import path from 'node:path'
import { operationDescriptor } from '../catalog.js'
import { engineError } from '../errors.js'
import { loadDocument, writeParts } from '../pdf/document.js'
import { bookmarkGroups, outlineTargets, safeFileName } from '../pdf/outline.js'

export default {
  ...operationDescriptor('splitbookmarks'),

  async run({ files, outputDir, onProgress }) {
    const source = await loadDocument(files[0])
    const targets = outlineTargets(source)
    if (targets.length === 0) throw engineError('bookmarks.none')

    const groups = bookmarkGroups(targets, source.getPageCount()).filter(
      (group) => group.indices.length > 0,
    )
    const baseName = path.basename(files[0], path.extname(files[0]))

    // Due segnalibri possono avere lo stesso titolo: il numero d'ordine rende
    // comunque univoco il nome del file.
    const used = new Set()
    const parts = groups.map((group, index) => {
      const label = safeFileName(group.title, `${baseName}-${index + 1}`)
      const unique = used.has(label) ? `${label}-${index + 1}` : label
      used.add(unique)
      return { indices: group.indices, title: group.title, fileName: `${unique}.pdf` }
    })

    return { ...(await writeParts(source, parts, { outputDir, inputs: files, onProgress })), pdfa: false, sources: 1 }
  },
}
