/**
 * Trasporto a intervalli: come le richieste di pdf.js diventano chiamate a
 * `window.pdfix.viewer` e come tornano byte ed errori.
 *
 * pdf.js è sostituito da un doppio con la stessa forma di
 * `PDFDataRangeTransport`; il canale del main è un doppio in memoria con le
 * stesse regole (limiti e busta d'errore). Il main vero è provato in
 * `test/viewer-channel.test.mjs`, l'integrazione negli end-to-end.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

class FakeRangeTransport {
  constructor(length, initialData) {
    this.length = length
    this.initialData = initialData
    this.received = []
  }

  onDataRange(begin, chunk) {
    this.received.push({ begin, chunk })
  }
}

const pdfjs = { PDFDataRangeTransport: FakeRangeTransport, getDocument: vi.fn() }

vi.mock('../src/viewer/engine/pdfjs.js', () => ({
  loadPdfjs: vi.fn(async () => pdfjs),
  documentOptions: vi.fn(async (overrides) => ({ isEvalSupported: false, ...overrides })),
}))

import {
  MAX_READ_BYTES,
  RANGE_CHUNK_SIZE,
  ViewerChannelError,
  openRangeDocument,
  rangeTransportClass,
} from '../src/viewer/engine/transport.js'

/** Canale del main in memoria: un file di `size` byte, il byte i vale i % 251. */
function fakeViewer(size, { failRead = null } = {}) {
  const open = new Set()
  const viewer = {
    open: vi.fn(async (filePath) => {
      if (!filePath.endsWith('.pdf')) {
        return { ok: false, code: 'files.notAllowed', params: { path: filePath }, error: `File non autorizzato: ${filePath}` }
      }
      open.add('h1')
      return { handle: 'h1', size, name: filePath.split('/').pop() }
    }),
    read: vi.fn(async (handle, begin, end) => {
      if (failRead?.(begin, end)) return { ok: false, code: 'files.unreadable', params: { path: 'x.pdf' }, error: 'File non leggibile: x.pdf' }
      if (!open.has(handle)) return { ok: false, code: 'viewer.unknownHandle', params: {}, error: 'chiuso' }
      if (end - begin > MAX_READ_BYTES || end > size || begin < 0 || end <= begin) {
        return { ok: false, code: 'viewer.invalidRange', params: { begin, end, size }, error: 'non valida' }
      }
      return Uint8Array.from({ length: end - begin }, (_, i) => (begin + i) % 251)
    }),
    close: vi.fn(async (handle) => open.delete(handle)),
    openExternal: vi.fn(),
    isOpen: () => open.has('h1'),
  }
  return viewer
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('IpcRangeTransport', () => {
  const Transport = rangeTransportClass(pdfjs)

  it('la classe estende PDFDataRangeTransport ed è creata una volta per libreria', () => {
    expect(new Transport({ viewer: fakeViewer(10), handle: 'h1', size: 10, initialData: null })).toBeInstanceOf(
      FakeRangeTransport,
    )
    expect(rangeTransportClass(pdfjs)).toBe(Transport)
  })

  it('una richiesta diventa una lettura e torna con lo stesso inizio', async () => {
    const viewer = fakeViewer(1_000_000)
    await viewer.open('/doc.pdf')
    const transport = new Transport({ viewer, handle: 'h1', size: 1_000_000, initialData: null })

    transport.requestDataRange(RANGE_CHUNK_SIZE, 2 * RANGE_CHUNK_SIZE)
    await flush()

    expect(viewer.read).toHaveBeenCalledWith('h1', RANGE_CHUNK_SIZE, 2 * RANGE_CHUNK_SIZE)
    const [{ begin, chunk }] = transport.received
    expect(begin).toBe(RANGE_CHUNK_SIZE)
    expect(chunk).toHaveLength(RANGE_CHUNK_SIZE)
    expect(chunk[0]).toBe(RANGE_CHUNK_SIZE % 251)
  })

  it('le richieste oltre il limite del main si spezzano e tornano ricomposte', async () => {
    const size = 2 * MAX_READ_BYTES + 1000
    const viewer = fakeViewer(size)
    await viewer.open('/doc.pdf')
    const transport = new Transport({ viewer, handle: 'h1', size, initialData: null })

    transport.requestDataRange(0, size)
    await flush()

    expect(viewer.read.mock.calls.map(([, begin, end]) => [begin, end])).toEqual([
      [0, MAX_READ_BYTES],
      [MAX_READ_BYTES, 2 * MAX_READ_BYTES],
      [2 * MAX_READ_BYTES, size],
    ])
    expect(transport.received).toHaveLength(1)
    const { chunk } = transport.received[0]
    expect(chunk).toHaveLength(size)
    expect(chunk[MAX_READ_BYTES]).toBe(MAX_READ_BYTES % 251)
    expect(chunk[size - 1]).toBe((size - 1) % 251)
  })

  it('nessuna richiesta oltre la lunghezza del file', async () => {
    const viewer = fakeViewer(1000)
    await viewer.open('/doc.pdf')
    const transport = new Transport({ viewer, handle: 'h1', size: 1000, initialData: null })

    transport.requestDataRange(0, RANGE_CHUNK_SIZE)
    transport.requestDataRange(2000, 3000)
    await flush()

    expect(viewer.read.mock.calls).toEqual([['h1', 0, 1000]])
  })

  it('un errore di lettura chiude l handle e arriva a onError con il codice', async () => {
    const viewer = fakeViewer(1000, { failRead: () => true })
    await viewer.open('/doc.pdf')
    const onError = vi.fn()
    const transport = new Transport({ viewer, handle: 'h1', size: 1000, initialData: null, onError })

    transport.requestDataRange(0, 1000)
    await flush()

    expect(onError).toHaveBeenCalledTimes(1)
    const [error] = onError.mock.calls[0]
    expect(error).toBeInstanceOf(ViewerChannelError)
    expect(error.code).toBe('files.unreadable')
    expect(error.params).toEqual({ path: 'x.pdf' })
    expect(transport.closed).toBe(true)
    expect(viewer.isOpen()).toBe(false)
    expect(transport.received).toHaveLength(0)
  })

  it('abort di pdf.js chiude l handle una volta sola e ignora le risposte tardive', async () => {
    const viewer = fakeViewer(1000)
    await viewer.open('/doc.pdf')
    const transport = new Transport({ viewer, handle: 'h1', size: 1000, initialData: null })

    transport.requestDataRange(0, 1000)
    transport.abort()
    transport.abort()
    await flush()

    expect(viewer.close).toHaveBeenCalledTimes(1)
    expect(transport.received).toHaveLength(0)
  })
})

describe('openRangeDocument', () => {
  beforeEach(() => {
    pdfjs.getDocument.mockReset()
    pdfjs.getDocument.mockImplementation(() => ({ promise: Promise.resolve({ numPages: 1 }), destroy: vi.fn(async () => {}) }))
  })

  it('apre per handle, legge il primo blocco e passa il trasporto a pdf.js', async () => {
    const size = 3 * RANGE_CHUNK_SIZE
    const viewer = fakeViewer(size)
    const opened = await openRangeDocument('/cartella/doc.pdf', { viewer, password: 'segreta' })

    expect(viewer.open).toHaveBeenCalledWith('/cartella/doc.pdf')
    expect(viewer.read).toHaveBeenCalledWith('h1', 0, RANGE_CHUNK_SIZE)
    expect(opened).toMatchObject({ name: 'doc.pdf', size, handle: 'h1' })

    const options = pdfjs.getDocument.mock.calls[0][0]
    expect(options).toMatchObject({ length: size, rangeChunkSize: RANGE_CHUNK_SIZE, password: 'segreta', isEvalSupported: false })
    expect(options.range).toBe(opened.transport)
    expect(options.range.initialData).toHaveLength(RANGE_CHUNK_SIZE)
    expect(options).not.toHaveProperty('data')
    await expect(opened.promise).resolves.toEqual({ numPages: 1 })
  })

  it('un file piccolo arriva intero con la prima lettura', async () => {
    const viewer = fakeViewer(5000)
    const opened = await openRangeDocument('/doc.pdf', { viewer })
    expect(opened.transport.initialData).toHaveLength(5000)
  })

  it('un percorso rifiutato dal main diventa un errore con il codice da tradurre', async () => {
    const viewer = fakeViewer(1000)
    const error = await openRangeDocument('/etc/passwd', { viewer }).catch((reason) => reason)
    expect(error).toBeInstanceOf(ViewerChannelError)
    expect(error.code).toBe('files.notAllowed')
    expect(error.params).toEqual({ path: '/etc/passwd' })
    expect(pdfjs.getDocument).not.toHaveBeenCalled()
  })

  it('se la prima lettura fallisce l handle viene chiuso', async () => {
    const viewer = fakeViewer(1000, { failRead: () => true })
    await expect(openRangeDocument('/doc.pdf', { viewer })).rejects.toMatchObject({ code: 'files.unreadable' })
    expect(viewer.close).toHaveBeenCalledWith('h1')
    expect(viewer.isOpen()).toBe(false)
  })

  it('una lettura fallita a documento aperto interrompe il caricamento con il suo errore', async () => {
    let reject
    const destroy = vi.fn(async () => reject(new Error('Worker was destroyed')))
    pdfjs.getDocument.mockImplementation(() => ({
      promise: new Promise((_, no) => {
        reject = no
      }),
      destroy,
    }))
    const size = 2 * RANGE_CHUNK_SIZE
    const viewer = fakeViewer(size, { failRead: (begin) => begin > 0 })
    const onError = vi.fn()
    const opened = await openRangeDocument('/doc.pdf', { viewer, onError })

    opened.transport.requestDataRange(RANGE_CHUNK_SIZE, size)
    const error = await opened.promise.catch((reason) => reason)

    expect(error).toBeInstanceOf(ViewerChannelError)
    expect(error.code).toBe('files.unreadable')
    expect(onError).toHaveBeenCalledWith(error)
    expect(destroy).toHaveBeenCalled()
  })

  it('destroy chiude il documento e l handle', async () => {
    const viewer = fakeViewer(1000)
    const opened = await openRangeDocument('/doc.pdf', { viewer })
    await opened.destroy()
    expect(opened.task.destroy).toHaveBeenCalled()
    expect(viewer.isOpen()).toBe(false)
  })
})
