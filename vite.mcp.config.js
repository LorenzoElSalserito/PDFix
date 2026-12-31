import { defineConfig } from 'vite'
import { builtinModules } from 'node:module'
import { fileURLToPath } from 'node:url'

/**
 * Build del server MCP: un solo file CommonJS con dentro anche il motore PDF,
 * perché l'app lo copia fuori dall'archivio asar e da lì lo avvia l'assistente.
 */
export default defineConfig({
  ssr: { noExternal: true },
  build: {
    outDir: fileURLToPath(new URL('./dist/mcp', import.meta.url)),
    emptyOutDir: true,
    ssr: true,
    target: 'node20',
    minify: false,
    sourcemap: false,
    lib: {
      entry: fileURLToPath(new URL('./mcp/index.js', import.meta.url)),
      formats: ['cjs'],
    },
    rollupOptions: {
      external: [...builtinModules, ...builtinModules.map((name) => `node:${name}`)],
      output: { entryFileNames: 'pdfix-mcp.cjs', codeSplitting: false },
    },
  },
})
