/**
 * Operazione "stamp": sovrappone un'immagine — un logo, un timbro — alle pagine.
 *
 * L'immagine viene incorporata così com'è, JPEG o PNG (vedi `pdf/images.js`):
 * la trasparenza di un PNG viene conservata dal formato stesso.
 */

import { operationDescriptor } from '../catalog.js'
import { loadDocument, saveDocument } from '../pdf/document.js'
import { embedImage, readImageFile } from '../pdf/images.js'
import { edgePosition } from '../pdf/layout.js'
import { parsePageSelection } from '../pdf/pages.js'

/**
 * Angolo in basso a sinistra dell'immagine sulla pagina.
 *
 * @param {string} position `centro` oppure alto/basso × sinistra/destra
 */
export function stampPosition(position, { width, height, imageWidth, imageHeight }) {
  if (position === 'centro') {
    return { x: (width - imageWidth) / 2, y: (height - imageHeight) / 2 }
  }
  return edgePosition(position, { width, height }, { width: imageWidth, height: imageHeight })
}

export default {
  ...operationDescriptor('stamp'),

  async run({ files, output, params, onProgress }) {
    const picture = await readImageFile(params.image)
    const document = await loadDocument(files[0])
    const image = await embedImage(document, picture)
    const ratio = image.height / image.width
    const indices = parsePageSelection(params.pages, document.getPageCount())

    for (const [step, index] of indices.entries()) {
      const page = document.getPage(index)
      const { width, height } = page.getSize()
      const imageWidth = width * (params.scala / 100)
      const imageHeight = imageWidth * ratio
      page.drawImage(image, {
        ...stampPosition(params.posizione, { width, height, imageWidth, imageHeight }),
        width: imageWidth,
        height: imageHeight,
        opacity: params.opacity / 100,
      })
      if (step % 25 === 0) {
        onProgress?.({ index: step, total: indices.length, file: files[0], pages: step + 1 })
      }
    }

    const bytes = await saveDocument(document, output)
    return {
      output,
      pages: document.getPageCount(),
      stamped: indices.length,
      bytes,
      pdfa: false,
      sources: 1,
    }
  },
}
