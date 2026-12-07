/**
 * Dati binari di pdf.js che il renderer deve avere in locale: cMaps, font
 * standard e decodificatori WebAssembly.
 *
 * Un solo elenco per tre clienti: il plugin di `vite.renderer.config.js` che li
 * copia in `dist/renderer/pdfjs/` (e li serve in sviluppo), la guardia
 * `verify:packaging` che ne controlla la presenza prima di impacchettare, e i
 * test. Senza questi file pdf.js non chiede nulla alla rete, ma disegna male:
 * testi CJK con font non incorporati, font standard non incorporati, immagini
 * JPEG 2000, JBIG2 e CCITT (docs/studi/VIEWER.md §2.1, §6.4).
 */

import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

/** Cartella, dentro `dist/renderer`, che li contiene. */
export const PDFJS_ASSET_DIR = 'pdfjs'

/** Sorgente in `node_modules/pdfjs-dist`. */
export const PDFJS_DIST = path.join(repoRoot, 'node_modules', 'pdfjs-dist')

/**
 * Gruppi copiati, con il filtro dei nomi.
 *
 * Esclusi di proposito: `quickjs-eval.*` (JavaScript dei PDF, che PDFix non
 * esegue) e i `*_nowasm_fallback.js` (codice caricato con `import()` solo se il
 * WebAssembly fallisce: la CSP ammette `wasm-unsafe-eval`, il ripiego non
 * serve). `qcms_bg.wasm` viene copiato anche se oggi resta inerte: pdf.js lo
 * carica solo con `useWorkerFetch`, impossibile con il worker da Blob (§6.4).
 */
export const PDFJS_ASSET_GROUPS = [
  {
    dir: 'cmaps',
    include: (name) => name.endsWith('.bcmap') || name === 'LICENSE',
  },
  {
    dir: 'standard_fonts',
    include: (name) => /\.(pfb|ttf)$/.test(name) || name.startsWith('LICENSE_'),
  },
  {
    dir: 'wasm',
    include: (name) =>
      ['openjpeg.wasm', 'jbig2.wasm', 'qcms_bg.wasm'].includes(name) ||
      /^LICENSE_(PDFJS_)?(OPENJPEG|JBIG2|QCMS)$/.test(name),
  },
]

/**
 * File che non possono mancare nel pacchetto: uno per gruppo più i tre
 * decodificatori. Sono quelli che i test di resa usano davvero.
 */
export const REQUIRED_PDFJS_ASSETS = [
  'cmaps/UniJIS-UCS2-H.bcmap',
  'cmaps/Adobe-Japan1-UCS2.bcmap',
  'standard_fonts/FoxitSerif.pfb',
  'standard_fonts/LiberationSans-Regular.ttf',
  'wasm/openjpeg.wasm',
  'wasm/jbig2.wasm',
  'wasm/qcms_bg.wasm',
]

/**
 * Elenco dei file da copiare.
 *
 * @param {string} [source] cartella di `pdfjs-dist`
 * @returns {{source: string, target: string}[]} `target` relativo a `pdfjs/`, con `/`
 */
export function pdfjsAssetFiles(source = PDFJS_DIST) {
  return PDFJS_ASSET_GROUPS.flatMap(({ dir, include }) => {
    const folder = path.join(source, dir)
    if (!existsSync(folder)) return []
    return readdirSync(folder)
      .filter(include)
      .sort()
      .map((name) => ({ source: path.join(folder, name), target: `${dir}/${name}` }))
  })
}

/**
 * Asset obbligatori assenti da un renderer compilato.
 *
 * @param {string} rendererDir di solito `dist/renderer`
 * @returns {string[]} percorsi relativi a `rendererDir`
 */
export function missingPdfjsAssets(rendererDir) {
  return REQUIRED_PDFJS_ASSETS.map((file) => `${PDFJS_ASSET_DIR}/${file}`).filter(
    (relative) => !existsSync(path.join(rendererDir, ...relative.split('/'))),
  )
}

/** Tipo MIME servito in sviluppo: `WebAssembly.instantiate` non lo guarda, ma è corretto. */
export function pdfjsAssetMime(name) {
  return name.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream'
}
