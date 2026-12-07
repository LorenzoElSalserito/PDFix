/**
 * Anteprima delle pagine di un PDF dentro l'interfaccia.
 *
 * Serve a un solo scopo: far vedere la pagina su cui si colloca la firma. Il
 * documento viene disegnato da pdf.js in un canvas, senza uscire dal computer
 * e senza passare dal motore — che sa scrivere PDF, non disegnarli.
 *
 * pdf.js arriva dal loader comune (`viewer/engine/pdfjs.js`): stessa build,
 * stesso worker e stessi asset offline del visualizzatore, così anche qui si
 * vedono le scansioni JBIG2/CCITT, le immagini JPEG 2000 e i testi CJK con
 * font non incorporati.
 */

import { documentOptions, loadPdfjs } from '../viewer/engine/pdfjs.js'

/**
 * Apre un documento a partire dai suoi byte.
 *
 * @param {Uint8Array} bytes
 * @returns {Promise<{pageCount: number, renderPage: Function, destroy: Function}>}
 */
export async function openDocument(bytes) {
  const pdfjs = await loadPdfjs()
  const task = pdfjs.getDocument(
    await documentOptions({ data: bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes) }),
  )
  const document = await task.promise

  return {
    pageCount: document.numPages,

    /**
     * Disegna una pagina e ne restituisce l'immagine.
     *
     * Le dimensioni sono quelle viste dall'utente: il viewport di pdf.js tiene
     * già conto di `/Rotate`, come il piazzamento della firma.
     *
     * @param {number} number pagina, da 1
     * @param {number} width larghezza desiderata in pixel
     */
    async renderPage(number, width) {
      const page = await document.getPage(number)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: Math.max(0.1, width / base.width) })

      const canvas = globalThis.document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise
      page.cleanup()

      return { url: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height }
    },

    /**
     * Chiude il documento: si passa dal task di caricamento, che è l'oggetto
     * che pdf.js garantisce distruggibile. Il worker condiviso resta.
     */
    destroy() {
      return task.destroy()
    },
  }
}

/** Rapporto altezza/larghezza di un'immagine caricata da un URL. */
export function imageRatio(url) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image.naturalHeight / image.naturalWidth)
    image.onerror = () => reject(new Error('Immagine non leggibile.'))
    image.src = url
  })
}
