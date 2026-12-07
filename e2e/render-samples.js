/**
 * Campioni di resa per pdf.js, costruiti al volo: nessun PDF binario nel
 * repository (docs/studi/VIEWER.md §13.3).
 *
 * Ognuno mette alla prova un asset offline che senza configurazione manca:
 *
 * - `jpx`: immagine JPEG 2000 → `wasm/openjpeg.wasm`;
 * - `ccitt`: scansione CCITT G3 → `wasm/jbig2.wasm` (in pdf.js 6 decodifica
 *   anche CCITT, non solo JBIG2);
 * - `cid`: testo giapponese con font CID non incorporato → `cmaps/*.bcmap`;
 * - `helvetica`: Helvetica non incorporata → `standard_fonts/`.
 *
 * I primi due disegnano un quadrato nero al centro di una pagina 200×200 pt:
 * se il decodificatore non si carica l'immagine resta bianca.
 */

import { writeFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Codestream JPEG 2000 (32×32, grigio, quadrato nero 16×16 al centro), 407
 * byte, prodotto una volta con Pillow/OpenJPEG:
 * `Image.new('L', (32, 32), 255)` + `rectangle([8, 8, 23, 23], fill=0)`,
 * `save(..., 'JPEG2000', irreversible=False, no_jp2=True)`.
 */
const JPX_SQUARE = Buffer.from(
  '/0//UQApAAAAAAAgAAAAIAAAAAAAAAAAAAAAIAAAACAAAAAAAAAAAAABBwEB/1IADAAAAAEABQQEAAH/XAATQEBISFBISFBISFBISFBISFD/ZAAlAAFDcmVhdGVkIGJ5IE9wZW5KUEVHIHZlcnNpb24gMi41LjP/kAAKAAAAAAEeAAH/k8+0CAK/x9oFH2gU/MCACdcJ1wWRz8AafgDR+AMAD7fEMqN/D7epSRK/EHkrcHzfz8BKfgJQ+0PACeP777izzolL+RWwypGrh/yTHP1/zcOIs4TrePWkjaOyxyEfEXr6Dob774XWXFCTz9/zz8B2fgOw+0UAGcqpoxdBihmsGpqXYfmnBynFJ6eqDCntsPXk4W8g3Q2WXZDt+tqKjc+vGMfUKxErANEvDMTBa/QaIRXzFmFGSc5Y2U4nkH5/USAEPZ2Xz8B2fgOw+0LActXpJ7Y/+M4bnhkiFxpxb8AuBeUo+PgIZ48+caAuQtz8E77wtU7vPLilFh4PfpSXgPSxfhI6CHdSDyTLowJPnWSMcyZ//9k=',
  'base64',
)

/**
 * Immagine CCITT G3 monodimensionale (K = 0) 32×32 con il quadrato nero
 * 16×16 al centro. Ogni riga è una sequenza di codici di Huffman modificato:
 * bianco 32 (`00011011`) per le righe vuote; bianco 8, nero 16, bianco 8
 * (`10011` `0000010111` `10011`) per le righe del quadrato.
 */
function ccittSquare() {
  let bits = ''
  for (let row = 0; row < 32; row++) {
    bits += row >= 8 && row < 24 ? '10011' + '0000010111' + '10011' : '00011011'
  }
  bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, '0')
  return Buffer.from(Array.from({ length: bits.length / 8 }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8), 2)))
}

/**
 * PDF minimo con offset dell'xref corretti.
 *
 * @param {(string | Buffer)[][]} objects ogni oggetto è un elenco di parti
 *   (dizionario come testo, flusso come Buffer)
 */
function rawPdf(objects) {
  const chunks = [Buffer.from('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n', 'latin1')]
  let length = chunks[0].length
  const offsets = []
  objects.forEach((parts, index) => {
    offsets.push(length)
    for (const part of [`${index + 1} 0 obj\n`, ...parts, '\nendobj\n']) {
      const chunk = Buffer.isBuffer(part) ? part : Buffer.from(part, 'latin1')
      chunks.push(chunk)
      length += chunk.length
    }
  })
  const xref = [
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`,
    ...offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`),
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`,
  ].join('')
  chunks.push(Buffer.from(xref, 'latin1'))
  return Buffer.concat(chunks)
}

const stream = (dictionary, data) => [`<< ${dictionary} /Length ${data.length} >>\nstream\n`, data, '\nendstream']

/** Pagina 200×200 con un'immagine 160×160 al centro. */
function imagePdf(imageDictionary, data) {
  const content = Buffer.from('q 160 0 0 160 20 20 cm /Im1 Do Q', 'latin1')
  return rawPdf([
    ['<< /Type /Catalog /Pages 2 0 R >>'],
    ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
    ['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << /XObject << /Im1 5 0 R >> >> /Contents 4 0 R >>'],
    stream('', content),
    stream(`/Type /XObject /Subtype /Image /Width 32 /Height 32 ${imageDictionary}`, data),
  ])
}

/** Pagina 200×200 con una riga di testo nel font dato. */
function textPdf(fontObjects, text) {
  const content = Buffer.from(`BT /F1 40 Tf 20 90 Td ${text} Tj ET`, 'latin1')
  return rawPdf([
    ['<< /Type /Catalog /Pages 2 0 R >>'],
    ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
    ['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>'],
    stream('', content),
    ...fontObjects,
  ])
}

/** I quattro campioni. */
export const RENDER_SAMPLES = {
  jpx: () => imagePdf('/Filter /JPXDecode', JPX_SQUARE),
  ccitt: () =>
    imagePdf(
      '/ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /CCITTFaxDecode /DecodeParms << /K 0 /Columns 32 /Rows 32 /EndOfBlock false >>',
      ccittSquare(),
    ),
  // 日本語 in UCS-2: il CMap UniJIS-UCS2-H lo porta ai CID di Adobe-Japan1.
  cid: () =>
    textPdf(
      [
        ['<< /Type /Font /Subtype /Type0 /BaseFont /HeiseiKakuGo-W5 /Encoding /UniJIS-UCS2-H /DescendantFonts [6 0 R] >>'],
        ['<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HeiseiKakuGo-W5 /CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 2 >> /FontDescriptor 7 0 R /DW 1000 >>'],
        ['<< /Type /FontDescriptor /FontName /HeiseiKakuGo-W5 /Flags 4 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 900 /Descent -200 /CapHeight 700 /StemV 80 >>'],
      ],
      '<65E5672C8A9E>',
    ),
  helvetica: () =>
    textPdf([['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>']], '(Hello)'),
}

/** Testo atteso nello strato di testo dei campioni che ne hanno. */
export const SAMPLE_TEXT = { cid: '日本語', helvetica: 'Hello' }

/**
 * Scrive i campioni in una cartella.
 *
 * @param {string} dir
 * @returns {Record<keyof typeof RENDER_SAMPLES, string>} percorsi per nome
 */
export function writeRenderSamples(dir) {
  return Object.fromEntries(
    Object.entries(RENDER_SAMPLES).map(([name, build]) => {
      const file = path.join(dir, `resa-${name}.pdf`)
      writeFileSync(file, build())
      return [name, file]
    }),
  )
}
