/**
 * Dove pdf.js trova cMaps, font standard e decodificatori WebAssembly.
 *
 * Gli asset sono copiati in `dist/renderer/pdfjs/` dal plugin di
 * `vite.renderer.config.js` e viaggiano dentro l'asar accanto all'`index.html`:
 * gli URL sono relativi alla pagina, quindi valgono in build (`file://`) e in
 * sviluppo (server di Vite) senza configurazione. Con il worker da Blob pdf.js
 * non li scarica dal worker: li chiede al thread principale, che li legge con
 * XHR (`file://`) o `fetch` (`http://`). Lo spike V.0 ha verificato che XHR
 * `file://` dentro l'asar funziona con sandbox e CSP (docs/studi/VIEWER.md §14).
 */

/** Cartella degli asset, relativa all'`index.html`. Uguale a `PDFJS_ASSET_DIR`. */
export const ASSET_ROOT = 'pdfjs/'

/**
 * Opzioni di `getDocument` con gli URL degli asset (terminano con `/`, come
 * vuole pdf.js, che vi accoda il nome del file).
 *
 * @param {string} [baseURI] base della pagina; di norma `document.baseURI`
 * @returns {{cMapUrl: string, standardFontDataUrl: string, wasmUrl: string}}
 */
export function assetUrls(baseURI = globalThis.document?.baseURI) {
  const root = new URL(ASSET_ROOT, baseURI)
  return {
    cMapUrl: new URL('cmaps/', root).href,
    standardFontDataUrl: new URL('standard_fonts/', root).href,
    wasmUrl: new URL('wasm/', root).href,
  }
}
