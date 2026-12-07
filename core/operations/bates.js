/**
 * Operazione "bates": numerazione progressiva di un fascicolo.
 *
 * Si distingue dalla numerazione ordinaria per una proprietà sola, ma decisiva
 * nell'uso legale: il contatore **non riparte** a ogni documento. Un fascicolo
 * di cinque file riceve una sequenza unica, così ogni pagina ha un
 * identificativo irripetibile a cui si può fare riferimento.
 */

import path from 'node:path'
import { StandardFonts } from '@cantoo/pdf-lib'
import { operationDescriptor } from '../catalog.js'
import { engineError, operationParams } from '../errors.js'
import { loadDocument, saveDocument } from '../pdf/document.js'
import { assertNoInputOverwritten } from '../paths.js'
import { drawEdgeLabel, isStandardFontText } from '../pdf/text.js'

const descriptor = operationDescriptor('bates')

/** Etichetta Bates: prefisso, numero a cifre fisse, suffisso. */
export function formatBates({ prefix = '', number, digits = 6, suffix = '' }) {
  return `${prefix}${String(Math.trunc(number)).padStart(digits, '0')}${suffix}`
}

/**
 * Parte fissa dell'etichetta, verificata contro il font standard.
 *
 * @param {unknown} value
 * @param {string} key `prefix` o `suffix`
 */
export function assertLabelPart(value, key) {
  const text = String(value ?? '')
  if (!isStandardFontText(text)) {
    const param = descriptor.params.find((candidate) => candidate.key === key)
    throw engineError('param.notLatin', { ...operationParams(descriptor), param: key, paramLabel: param?.label ?? key })
  }
  return text
}

export default {
  ...descriptor,

  async run({ files, outputDir, params, onProgress }) {
    const prefix = assertLabelPart(params.prefix, 'prefix')
    const suffix = assertLabelPart(params.suffix, 'suffix')
    const { digits, size, position } = params

    let counter = params.start
    const outputs = []
    let pages = 0
    let bytes = 0

    // I nomi sono noti in anticipo: un ingresso chiamato `x_bates.pdf` accanto
    // a `x.pdf` verrebbe sovrascritto prima di essere letto.
    const targets = files.map((file) => path.join(outputDir, `${path.basename(file, path.extname(file))}_bates.pdf`))
    assertNoInputOverwritten(targets, files)

    for (const [index, file] of files.entries()) {
      const document = await loadDocument(file)
      const font = await document.embedFont(StandardFonts.Helvetica)

      for (const page of document.getPages()) {
        drawEdgeLabel(page, formatBates({ prefix, number: counter++, digits, suffix }), { font, size, position })
        pages++
      }

      const output = targets[index]
      bytes += await saveDocument(document, output)
      outputs.push(output)
      onProgress?.({ index, total: files.length, file: output, pages: document.getPageCount() })
    }

    return {
      output: outputDir,
      outputs,
      parts: outputs.length,
      pages,
      bytes,
      pdfa: false,
      sources: files.length,
      lastNumber: counter - 1,
    }
  },
}
