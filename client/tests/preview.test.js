/**
 * Anteprima della firma sul loader comune: la sua API non cambia, ma ora
 * passa a pdf.js le opzioni del loader (asset offline, niente eval).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

const getDocument = vi.fn()
const destroy = vi.fn(async () => {})

vi.mock('../src/viewer/engine/pdfjs.js', () => ({
  loadPdfjs: vi.fn(async () => ({ getDocument })),
  documentOptions: vi.fn(async (overrides) => ({
    isEvalSupported: false,
    cMapUrl: 'file:///app/pdfjs/cmaps/',
    standardFontDataUrl: 'file:///app/pdfjs/standard_fonts/',
    wasmUrl: 'file:///app/pdfjs/wasm/',
    worker: 'condiviso',
    ...overrides,
  })),
}))

import { openDocument } from '../src/lib/preview.js'

describe('openDocument', () => {
  beforeEach(() => {
    getDocument.mockReset()
    getDocument.mockReturnValue({ promise: Promise.resolve({ numPages: 3 }), destroy })
  })

  it('apre i byte con le opzioni del loader comune', async () => {
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46])
    const document = await openDocument(bytes)

    expect(document.pageCount).toBe(3)
    const options = getDocument.mock.calls[0][0]
    expect(options.data).toBe(bytes)
    expect(options).toMatchObject({
      isEvalSupported: false,
      cMapUrl: 'file:///app/pdfjs/cmaps/',
      standardFontDataUrl: 'file:///app/pdfjs/standard_fonts/',
      wasmUrl: 'file:///app/pdfjs/wasm/',
      worker: 'condiviso',
    })
  })

  it('accetta anche un ArrayBuffer, come prima', async () => {
    await openDocument(new Uint8Array([1, 2]).buffer)
    expect(getDocument.mock.calls[0][0].data).toEqual(new Uint8Array([1, 2]))
  })

  it('destroy chiude il documento dal task di caricamento', async () => {
    const document = await openDocument(new Uint8Array([1]))
    await document.destroy()
    expect(destroy).toHaveBeenCalledTimes(1)
  })
})
