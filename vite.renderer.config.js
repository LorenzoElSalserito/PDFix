import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { createReadStream, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PDFJS_ASSET_DIR, pdfjsAssetFiles, pdfjsAssetMime } from './scripts/lib/pdfjs-assets.js'
import { reducePdfViewerCss } from './scripts/lib/pdfjs-css.js'

/**
 * cMaps, font standard e WebAssembly di pdf.js accanto all'`index.html`.
 *
 * Plugin in linea invece di una dipendenza: in build i file diventano asset del
 * bundle (`dist/renderer/pdfjs/…`, quindi dentro l'asar), in sviluppo il server
 * li serve dallo stesso percorso. Solo i nomi dell'elenco: una richiesta
 * diversa non raggiunge mai il filesystem.
 */
function pdfjsAssets() {
  const files = pdfjsAssetFiles()
  const byUrl = new Map(files.map((file) => [`/${PDFJS_ASSET_DIR}/${file.target}`, file]))

  return {
    name: 'pdfix-pdfjs-assets',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const file = byUrl.get(decodeURIComponent((request.url ?? '').split('?')[0]))
        if (!file) return next()
        response.setHeader('Content-Type', pdfjsAssetMime(file.target))
        createReadStream(file.source).pipe(response)
      })
    },
    generateBundle() {
      for (const file of files) {
        this.emitFile({
          type: 'asset',
          fileName: `${PDFJS_ASSET_DIR}/${file.target}`,
          source: readFileSync(file.source),
        })
      }
    },
  }
}

/**
 * `pdf_viewer.css` senza l'interfaccia di Firefox e l'editor di pdf.js (C31):
 * il filtro e i suoi motivi sono in `scripts/lib/pdfjs-css.js`. Gira prima del
 * plugin CSS di Vite, così le immagini delle regole tolte non entrano nel
 * bundle; vale in build e in sviluppo.
 */
function pdfjsViewerCss() {
  return {
    name: 'pdfix-pdfjs-viewer-css',
    enforce: 'pre',
    transform(code, id) {
      if (!/[\\/]pdfjs-dist[\\/]web[\\/]pdf_viewer\.css$/.test(id.split('?')[0])) return null
      return { code: reducePdfViewerCss(code), map: null }
    },
  }
}

/** Build dell'interfaccia: pagina statica caricata da `file://` dentro Electron. */
export default defineConfig({
  root: fileURLToPath(new URL('./client', import.meta.url)),
  base: './',
  plugins: [vue(), pdfjsAssets(), pdfjsViewerCss()],
  resolve: {
    alias: [
      // vuedraggable pubblica solo una build UMD con i polyfill di core-js, che
      // all'avvio prova `Function('return this')()` (bloccato dalla CSP:
      // `securitypolicyviolation` a ogni avvio) e richiede la build CommonJS di
      // Vue, compilatore compreso. Il sorgente ESM incluso nel pacchetto è lo
      // stesso componente, senza nessuna delle due cose.
      {
        find: /^vuedraggable$/,
        replacement: fileURLToPath(new URL('./node_modules/vuedraggable/src/vuedraggable.js', import.meta.url)),
      },
    ],
  },
  build: {
    outDir: fileURLToPath(new URL('./dist/renderer', import.meta.url)),
    emptyOutDir: true,
    target: 'chrome130',
  },
  server: {
    // Indirizzo esplicito: il valore predefinito `localhost` su questa macchina
    // si risolve solo in IPv6, mentre lo script `dev` attende il server su
    // 127.0.0.1 prima di avviare Electron. Senza vincolo l'attesa non termina
    // mai e la finestra non si apre.
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
})
