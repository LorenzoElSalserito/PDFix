/**
 * Caricamento unico di pdf.js per tutta la finestra.
 *
 * Anteprima della firma (`lib/preview.js`) e visualizzatore usano questo
 * modulo e nessun altro: una sola build (la moderna) nel bundle, un solo
 * worker, le stesse opzioni di sicurezza e gli stessi asset offline. I test dei
 * componenti lo sostituiscono con `vi.mock`: pdf.js non gira sotto happy-dom.
 *
 * Il worker parte da un Blob: la pagina vive su `file://` e Chromium rifiuta
 * uno script di worker con origine opaca (CSP: `worker-src blob:`).
 */

import { assetUrls } from './assets.js'

let library = null
let worker = null

/**
 * Libreria pdf.js, con il worker configurato. Caricata pigramente alla prima
 * richiesta: chi non apre anteprime né visualizzatore non la paga.
 *
 * `globalThis.pdfjsLib` serve a `web/pdf_viewer.mjs`, che legge la libreria da
 * lì e va quindi importato dopo (`loadPdfViewer`).
 *
 * @returns {Promise<typeof import('pdfjs-dist')>}
 */
export function loadPdfjs() {
  library ??= (async () => {
    const [pdfjs, source] = await Promise.all([
      import('pdfjs-dist/build/pdf.min.mjs'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?raw'),
    ])
    const blob = new Blob([source.default], { type: 'text/javascript' })
    pdfjs.GlobalWorkerOptions.workerSrc = URL.createObjectURL(blob)
    globalThis.pdfjsLib = pdfjs
    return pdfjs
  })().catch((error) => {
    // Un fallimento (chunk non trovato) non resta in memoria: si può riprovare.
    library = null
    throw error
  })
  return library
}

/**
 * Componenti di `pdfjs-dist/web/pdf_viewer.mjs` (`PDFViewer`, `EventBus`,
 * `PDFLinkService`, `PDFFindController`…), della stessa versione della
 * libreria: il viewer rifiuta una libreria diversa.
 *
 * @returns {Promise<typeof import('pdfjs-dist/web/pdf_viewer.mjs')>}
 */
export async function loadPdfViewer() {
  await loadPdfjs()
  return import('pdfjs-dist/web/pdf_viewer.mjs')
}

/**
 * Worker condiviso dalla finestra: non si riavvia 1,3 MB di worker a ogni
 * documento, e due documenti (prima/dopo) convivono. Distruggere un documento
 * non lo chiude; se muore, il successivo ne crea uno nuovo.
 *
 * @returns {Promise<import('pdfjs-dist').PDFWorker>}
 */
export async function sharedWorker() {
  const pdfjs = await loadPdfjs()
  if (!worker || worker.destroyed) worker = new pdfjs.PDFWorker()
  return worker
}

/**
 * Opzioni comuni di `getDocument`, senza la sorgente dei byte.
 *
 * Il documento è dato non fidato: niente `eval`, niente XFA, niente font di
 * sistema (resa identica su ogni macchina), un tetto alle immagini enormi.
 * `disableAutoFetch`/`disableStream`: si legge solo ciò che serve alle pagine
 * mostrate.
 *
 * @param {object} [overrides] opzioni aggiunte o sostituite
 */
export async function documentOptions(overrides = {}) {
  return {
    isEvalSupported: false,
    enableXfa: false,
    ...assetUrls(),
    cMapPacked: true,
    useWasm: true,
    useSystemFonts: false,
    isOffscreenCanvasSupported: true,
    maxImageSize: 2 ** 28,
    disableAutoFetch: true,
    disableStream: true,
    worker: await sharedWorker(),
    ...overrides,
  }
}
