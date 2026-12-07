/**
 * Loader unico di pdf.js e URL degli asset offline.
 *
 * pdf.js non gira sotto happy-dom: i moduli di `pdfjs-dist` sono sostituiti da
 * doppi che registrano come il loader li usa. La resa vera è coperta dagli
 * end-to-end (`e2e/viewer-engine.spec.js`), anche sull'artefatto impacchettato.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const workers = []

vi.mock('pdfjs-dist/build/pdf.min.mjs', () => {
  class PDFWorker {
    constructor() {
      this.destroyed = false
      workers.push(this)
    }
  }
  return { GlobalWorkerOptions: { workerSrc: '' }, PDFWorker, version: '6.3.289' }
})
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?raw', () => ({ default: '/* worker */' }))
vi.mock('pdfjs-dist/web/pdf_viewer.mjs', () => ({
  // Il viewer vero legge la libreria da qui al caricamento: il doppio registra
  // se era già presente.
  libraryAtImport: globalThis.pdfjsLib,
  PDFViewer: class {},
}))

import { ASSET_ROOT, assetUrls } from '../src/viewer/engine/assets.js'

describe('assetUrls', () => {
  it('nel pacchetto gli asset stanno accanto all index.html, dentro l asar', () => {
    const base = 'file:///opt/PDFix/resources/app.asar/dist/renderer/index.html'
    expect(assetUrls(base)).toEqual({
      cMapUrl: 'file:///opt/PDFix/resources/app.asar/dist/renderer/pdfjs/cmaps/',
      standardFontDataUrl: 'file:///opt/PDFix/resources/app.asar/dist/renderer/pdfjs/standard_fonts/',
      wasmUrl: 'file:///opt/PDFix/resources/app.asar/dist/renderer/pdfjs/wasm/',
    })
  })

  it('in sviluppo puntano al server di Vite', () => {
    expect(assetUrls('http://127.0.0.1:5173/').cMapUrl).toBe('http://127.0.0.1:5173/pdfjs/cmaps/')
  })

  it('ogni URL termina con / perché pdf.js vi accoda il nome del file', () => {
    for (const url of Object.values(assetUrls('file:///app/index.html'))) expect(url.endsWith('/')).toBe(true)
    expect(ASSET_ROOT).toBe('pdfjs/')
  })

  it('i percorsi con spazi e accenti restano URL validi', () => {
    const { wasmUrl } = assetUrls('file:///C:/Program%20Files/PDFix/resources/app.asar/dist/renderer/index.html')
    expect(wasmUrl).toBe('file:///C:/Program%20Files/PDFix/resources/app.asar/dist/renderer/pdfjs/wasm/')
  })
})

describe('loader di pdf.js', () => {
  let loader

  beforeEach(async () => {
    vi.resetModules()
    workers.length = 0
    delete globalThis.pdfjsLib
    loader = await import('../src/viewer/engine/pdfjs.js')
  })

  afterEach(() => {
    delete globalThis.pdfjsLib
  })

  it('carica la libreria una sola volta, con il worker da Blob', async () => {
    const [primo, secondo] = await Promise.all([loader.loadPdfjs(), loader.loadPdfjs()])
    expect(primo).toBe(secondo)
    expect(primo.GlobalWorkerOptions.workerSrc).toMatch(/^blob:/)
  })

  it('espone la libreria a pdf_viewer.mjs prima di importarlo', async () => {
    const viewer = await loader.loadPdfViewer()
    expect(viewer.libraryAtImport).toBeDefined()
    expect(viewer.libraryAtImport).toBe(await loader.loadPdfjs())
  })

  it('il worker è condiviso e si ricrea solo se distrutto', async () => {
    const primo = await loader.sharedWorker()
    expect(await loader.sharedWorker()).toBe(primo)
    primo.destroyed = true
    const nuovo = await loader.sharedWorker()
    expect(nuovo).not.toBe(primo)
    expect(workers).toHaveLength(2)
  })

  it('le opzioni del documento sono sicure e offline', async () => {
    const options = await loader.documentOptions({ data: new Uint8Array([1]) })
    expect(options).toMatchObject({
      isEvalSupported: false,
      enableXfa: false,
      useSystemFonts: false,
      useWasm: true,
      cMapPacked: true,
      disableAutoFetch: true,
      disableStream: true,
      maxImageSize: 2 ** 28,
    })
    expect(options.cMapUrl).toMatch(/\/pdfjs\/cmaps\/$/)
    expect(options.standardFontDataUrl).toMatch(/\/pdfjs\/standard_fonts\/$/)
    expect(options.wasmUrl).toMatch(/\/pdfjs\/wasm\/$/)
    expect(options.worker).toBe(workers[0])
    expect(options.data).toEqual(new Uint8Array([1]))
    // Nessuna opzione che esegua codice del documento.
    expect(options).not.toHaveProperty('enableScripting')
  })
})
