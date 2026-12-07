/**
 * Byte dei documenti a intervalli, dal processo principale a pdf.js.
 *
 * Il visualizzatore non riceve mai un file intero: apre un handle con
 * `viewer.open(percorso)` (solo percorsi già autorizzati dal main) e pdf.js
 * chiede gli intervalli che servono alle pagine mostrate, tramite
 * `IpcRangeTransport`, sottoclasse di `PDFDataRangeTransport`
 * (docs/studi/VIEWER.md §6.2). Un errore del canale arriva come busta
 * `{ok: false, code, params, error}` e diventa `ViewerChannelError`, con lo
 * stesso codice da tradurre (`errors.<code>`).
 */

import { useBridge } from '../../composables/useBridge.js'
import { isFailure } from '../../lib/errors.js'
import { documentOptions, loadPdfjs } from './pdfjs.js'

/**
 * Blocco di pdf.js e prima lettura (intestazione e, nei file linearizzati,
 * l'xref). Deve dividere `MAX_READ_BYTES`: pdf.js vuole pezzi allineati.
 */
export const RANGE_CHUNK_SIZE = 256 * 1024

/** Massimo per chiamata, uguale a quello del main (`electron/lib/viewer-files.js`). */
export const MAX_READ_BYTES = 4 * 1024 * 1024

/** Rifiuto del canale, con il codice della busta. */
export class ViewerChannelError extends Error {
  /** @param {{code?: string, params?: object, error?: string}} result */
  constructor(result) {
    super(result?.error || 'viewer channel error')
    this.name = 'ViewerChannelError'
    this.code = result?.code ?? 'internal'
    this.params = result?.params ?? {}
    this.result = result
  }
}

function unwrap(result) {
  if (isFailure(result)) throw new ViewerChannelError(result)
  return result
}

const bytesOf = (value) => (value instanceof Uint8Array ? value : new Uint8Array(value))

/**
 * Legge `[begin, end)` in pezzi da `MAX_READ_BYTES` e li ricompone: pdf.js
 * accetta un intervallo solo con lo stesso `begin` della richiesta.
 */
async function readRange(viewer, handle, begin, end) {
  const pieces = []
  for (let start = begin; start < end; start += MAX_READ_BYTES) {
    pieces.push(viewer.read(handle, start, Math.min(start + MAX_READ_BYTES, end)))
  }
  const parts = (await Promise.all(pieces)).map((piece) => bytesOf(unwrap(piece)))
  if (parts.length === 1) return parts[0]
  const whole = new Uint8Array(end - begin)
  let offset = 0
  for (const part of parts) {
    whole.set(part, offset)
    offset += part.length
  }
  return whole
}

const classes = new WeakMap()

/**
 * Classe del trasporto per una libreria pdf.js: la superclasse esiste solo
 * dopo il caricamento pigro, quindi la classe si crea allora (una volta).
 *
 * @param {typeof import('pdfjs-dist')} pdfjs
 */
export function rangeTransportClass(pdfjs) {
  if (classes.has(pdfjs)) return classes.get(pdfjs)

  class IpcRangeTransport extends pdfjs.PDFDataRangeTransport {
    #viewer
    #handle
    #onError
    #closed = false

    /**
     * @param {object} options
     * @param {object} options.viewer `window.pdfix.viewer`
     * @param {string} options.handle handle di `viewer.open`
     * @param {number} options.size lunghezza del file
     * @param {Uint8Array} options.initialData primi byte, già letti
     * @param {(error: Error) => void} [options.onError] lettura fallita
     */
    constructor({ viewer, handle, size, initialData, onError }) {
      super(size, initialData)
      this.#viewer = viewer
      this.#handle = handle
      this.#onError = onError
    }

    get handle() {
      return this.#handle
    }

    get closed() {
      return this.#closed
    }

    requestDataRange(begin, end) {
      const stop = Math.min(end, this.length)
      if (this.#closed || begin >= stop) return
      readRange(this.#viewer, this.#handle, begin, stop).then(
        (bytes) => {
          if (!this.#closed) this.onDataRange(begin, bytes)
        },
        (error) => this.#fail(error),
      )
    }

    /** Chiamato da pdf.js alla distruzione del documento. */
    abort() {
      this.close()
    }

    /** Rilascia l'handle nel main; idempotente. */
    async close() {
      if (this.#closed) return
      this.#closed = true
      await Promise.resolve(this.#viewer.close(this.#handle)).catch(() => {})
    }

    #fail(error) {
      if (this.#closed) return
      this.close()
      this.#onError?.(error)
    }
  }

  classes.set(pdfjs, IpcRangeTransport)
  return IpcRangeTransport
}

/**
 * Apre un documento autorizzato per pdf.js, letto a intervalli.
 *
 * Se una lettura fallisce (file sparito, troppo corto), il caricamento viene
 * interrotto e `promise` rifiuta con l'errore del canale invece del generico
 * «Worker was destroyed» di pdf.js.
 *
 * @param {string} filePath percorso già nel registro del main
 * @param {object} [options] opzioni di `getDocument` aggiuntive (es. `password`)
 * @param {object} [options.viewer] ponte; di norma `window.pdfix.viewer`
 * @param {(error: Error) => void} [options.onError] lettura fallita dopo l'apertura
 * @returns {Promise<{
 *   task: import('pdfjs-dist').PDFDocumentLoadingTask,
 *   promise: Promise<import('pdfjs-dist').PDFDocumentProxy>,
 *   name: string, size: number, handle: string,
 *   transport: InstanceType<ReturnType<typeof rangeTransportClass>>,
 *   destroy: () => Promise<void>,
 * }>}
 * @throws {ViewerChannelError} se il main rifiuta l'apertura
 */
export async function openRangeDocument(filePath, { viewer = useBridge().viewer, onError, ...overrides } = {}) {
  const pdfjs = await loadPdfjs()
  const { handle, size, name } = unwrap(await viewer.open(filePath))

  try {
    const initialData = await readRange(viewer, handle, 0, Math.min(size, RANGE_CHUNK_SIZE))
    let failure = null
    let task = null
    const Transport = rangeTransportClass(pdfjs)
    const transport = new Transport({
      viewer,
      handle,
      size,
      initialData,
      onError: (error) => {
        failure = error
        onError?.(error)
        task?.destroy()
      },
    })
    task = pdfjs.getDocument(
      await documentOptions({ ...overrides, range: transport, length: size, rangeChunkSize: RANGE_CHUNK_SIZE }),
    )
    const promise = task.promise.catch((error) => {
      throw failure ?? error
    })
    return {
      task,
      promise,
      name,
      size,
      handle,
      transport,
      // `task.destroy()` chiude anche l'handle (pdf.js chiama `abort`); `close`
      // copre il caso in cui il caricamento non sia mai partito.
      destroy: async () => {
        await task.destroy()
        await transport.close()
      },
    }
  } catch (error) {
    await Promise.resolve(viewer.close(handle)).catch(() => {})
    throw error
  }
}
