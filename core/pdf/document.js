/**
 * Helper di basso livello per leggere, comporre e scrivere documenti PDF.
 * Tutta l'interazione con pdf-lib passa da qui, cosi' le operazioni restano
 * codice di dominio senza dettagli di libreria.
 */

import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { PDFDocument } from '@cantoo/pdf-lib'
import { engineError } from '../errors.js'
import { assertNoInputOverwritten } from '../paths.js'

export const PRODUCER = 'PDFix'

/**
 * PDF/A-1b non ammette object stream ne' cross-reference stream: la stessa
 * opzione viene usata anche per l'output ordinario, cosi' i due percorsi
 * producono file strutturalmente identici a meno dei metadati.
 *
 * L'unica eccezione e' l'ottimizzazione, che gli object stream li usa apposta
 * per ridurre la dimensione del file.
 */
const SAVE_OPTIONS = { useObjectStreams: false }

/** Traduce gli errori di caricamento di pdf-lib, scritti per chi sviluppa. */
export function describeLoadError(filePath, error) {
  const message = String(error?.message || error)
  if (/password incorrect/i.test(message)) {
    // Il messaggio non riporta mai la password: finirebbe nell'interfaccia e
    // potenzialmente in una segnalazione di errore.
    return engineError('pdf.wrongPassword')
  }
  if (/encrypted/i.test(message)) {
    return engineError('pdf.encrypted', { path: filePath })
  }
  if (/No PDF header found|Failed to parse/i.test(message)) {
    return engineError('pdf.corrupted', { path: filePath })
  }
  return engineError('pdf.loadFailed', { path: filePath, detail: message })
}

/**
 * Carica un PDF dal filesystem, normalizzando gli errori in messaggi leggibili.
 *
 * Con `password` il documento cifrato viene aperto e decifrato: da quel momento
 * è un documento come gli altri, e salvarlo produce un file senza protezione.
 *
 * @param {string} filePath
 * @param {{password?: string}} [options]
 */
export async function loadDocument(filePath, { password } = {}) {
  let bytes
  try {
    bytes = await readFile(filePath)
  } catch {
    throw engineError('files.unreadable', { path: filePath })
  }
  let document
  try {
    document = await PDFDocument.load(bytes, {
      updateMetadata: false,
      ...(password ? { password } : {}),
    })
  } catch (error) {
    throw describeLoadError(filePath, error)
  }
  // La libreria apre anche un file senza catalogo o senza pagine e si ferma
  // solo quando servono, con un errore scritto per chi sviluppa.
  try {
    document.getPageCount()
  } catch {
    throw engineError('pdf.corrupted', { path: filePath })
  }
  return document
}

/** Crea un documento vuoto con i metadati di base gia' impostati. */
export async function createDocument({ title, date = new Date() }) {
  const pdfDoc = await PDFDocument.create()
  pdfDoc.setProducer(PRODUCER)
  pdfDoc.setCreator(PRODUCER)
  pdfDoc.setTitle(title)
  pdfDoc.setCreationDate(date)
  pdfDoc.setModificationDate(date)
  return pdfDoc
}

/**
 * Nuovo documento con le pagine indicate di `source`, nell'ordine indicato.
 *
 * @param {import('@cantoo/pdf-lib').PDFDocument} source
 * @param {number[]} indices indici base zero
 * @param {{title: string}} info
 */
export async function documentFromPages(source, indices, { title }) {
  const target = await createDocument({ title })
  const pages = await target.copyPages(source, indices)
  for (const page of pages) target.addPage(page)
  return target
}

/**
 * Scrive un file per ogni gruppo di pagine, nella cartella indicata.
 *
 * Restituisce la forma comune a tutte le operazioni che riempiono una
 * cartella: `output` è la cartella, `outputs` i file prodotti in ordine,
 * `parts` quanti sono.
 *
 * @param {import('@cantoo/pdf-lib').PDFDocument} source
 * @param {{indices: number[], title: string, fileName: string}[]} parts
 * @param {{outputDir: string, inputs?: string[], onProgress?: Function}} options
 *   `inputs`: file della richiesta, che nessuna parte deve sovrascrivere
 * @returns {Promise<{output: string, outputs: string[], parts: number, pages: number, bytes: number}>}
 */
export async function writeParts(source, parts, { outputDir, inputs = [], onProgress }) {
  const outputs = parts.map((part) => path.join(outputDir, part.fileName))
  // Prima di scrivere qualunque parte: un errore a metà lascerebbe la
  // cartella con un risultato incompleto.
  assertNoInputOverwritten(outputs, inputs)
  let pages = 0
  let bytes = 0

  for (const [index, part] of parts.entries()) {
    const target = await documentFromPages(source, part.indices, { title: part.title })
    const output = outputs[index]
    bytes += await saveDocument(target, output)
    pages += part.indices.length
    onProgress?.({ index, total: parts.length, file: output, pages: part.indices.length })
  }

  return { output: outputDir, outputs, parts: outputs.length, pages, bytes }
}

/**
 * Copia tutte le pagine dei documenti sorgente nel documento di destinazione,
 * nell'ordine ricevuto.
 *
 * @param {import('@cantoo/pdf-lib').PDFDocument} target
 * @param {string[]} filePaths
 * @param {(progress: {index: number, total: number, file: string, pages: number}) => void} [onProgress]
 * @returns {Promise<number>} numero totale di pagine copiate
 */
export async function appendPages(target, filePaths, onProgress) {
  let copied = 0
  for (const [index, filePath] of filePaths.entries()) {
    const source = await loadDocument(filePath)
    const pages = await target.copyPages(source, source.getPageIndices())
    for (const page of pages) target.addPage(page)
    copied += pages.length
    onProgress?.({ index, total: filePaths.length, file: filePath, pages: pages.length })
  }
  return copied
}

/**
 * Riscrive la versione dichiarata nell'header PDF.
 *
 * pdf-lib emette sempre `%PDF-1.7`; PDF/A-1b richiede `%PDF-1.4`. La
 * sostituzione avviene su un singolo byte, quindi non sposta nulla e la tabella
 * xref resta coerente.
 */
export function patchHeaderVersion(bytes, version) {
  const header = Buffer.from(bytes.subarray(0, 8)).toString('latin1')
  if (!/^%PDF-1\.\d$/.test(header)) {
    throw engineError('pdf.badHeader')
  }
  bytes[7] = version.charCodeAt(version.length - 1)
  return bytes
}

/**
 * Serializza il documento e lo scrive su disco.
 *
 * @param {import('@cantoo/pdf-lib').PDFDocument} pdfDoc
 * @param {string} outputPath
 * @param {{headerVersion?: string, objectStreams?: boolean}} [options]
 * @returns {Promise<number>} dimensione in byte del file scritto
 */
export async function saveDocument(pdfDoc, outputPath, options = {}) {
  const bytes = await serializeDocument(pdfDoc, options)
  await writeFile(outputPath, bytes)
  return bytes.length
}

/**
 * Serializza il documento senza scriverlo.
 *
 * Serve a chi deve ancora lavorare sui byte prima di salvarli — la firma
 * digitale, che inserisce il proprio spazio riservato nel file finito.
 *
 * @param {import('@cantoo/pdf-lib').PDFDocument} pdfDoc
 * @param {{headerVersion?: string, objectStreams?: boolean}} [options]
 * @returns {Promise<Uint8Array>}
 */
export async function serializeDocument(pdfDoc, { headerVersion, objectStreams = false } = {}) {
  const bytes = await pdfDoc.save({ ...SAVE_OPTIONS, useObjectStreams: objectStreams })
  if (headerVersion) patchHeaderVersion(bytes, headerVersion)
  return bytes
}
