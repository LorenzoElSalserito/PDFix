/**
 * «Mostra nella cartella» (`files:reveal`, VIEWER V.12): il main apre il file
 * manager solo per i documenti del registro, e su file veri.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { createDocumentRegistry } from '../electron/lib/document-registry.js'
import { revealDocument } from '../electron/lib/reveal.js'
import { EngineError } from '../core/errors.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function setup() {
  const dir = mkdtempSync(path.join(tmpdir(), 'pdfix-reveal-'))
  const file = path.join(dir, 'risultato.pdf')
  writeFileSync(file, '%PDF-1.7\n')
  const documents = createDocumentRegistry()
  const shown = []
  return { dir, file, documents, shown, show: (target) => shown.push(target), cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

test('un file prodotto e registrato si mostra nella sua cartella, con il percorso assoluto', () => {
  const { file, documents, shown, show, cleanup } = setup()
  try {
    documents.allow(file)
    const relative = path.relative(process.cwd(), file)
    assert.deepEqual(revealDocument(relative, { documents, show }), { ok: true, path: file })
    assert.deepEqual(shown, [file])
  } finally {
    cleanup()
  }
})

test('un percorso fuori dal registro non apre nulla', () => {
  const { file, documents, shown, show, cleanup } = setup()
  try {
    for (const request of [file, '/etc/passwd', '', null, 42, { path: file }]) {
      assert.throws(
        () => revealDocument(request, { documents, show }),
        (error) => error instanceof EngineError && error.code === 'files.notAllowed',
      )
    }
    assert.deepEqual(shown, [])
  } finally {
    cleanup()
  }
})

test('un file registrato ma sparito dal disco dà un errore invece di una cartella vuota', () => {
  const { file, documents, shown, show, cleanup } = setup()
  try {
    documents.allow(file)
    rmSync(file)
    assert.throws(
      () => revealDocument(file, { documents, show }),
      (error) => error instanceof EngineError && error.code === 'files.unreadable',
    )
    assert.deepEqual(shown, [])
  } finally {
    cleanup()
  }
})

test('il canale è nel preload e chiama shell.showItemInFolder al momento della richiesta', () => {
  const preload = readFileSync(path.join(root, 'electron', 'preload.cjs'), 'utf8')
  assert.match(preload, /revealFile: \(filePath\) => ipcRenderer\.invoke\('files:reveal', filePath\)/)
  const channel = readFileSync(path.join(root, 'electron', 'ipc', 'files.js'), 'utf8')
  assert.match(channel, /ipcMain\.handle\('files:reveal'/)
  // Letto a ogni chiamata, non catturato all'avvio: i test e2e lo sostituiscono.
  assert.match(channel, /show: \(target\) => shell\.showItemInFolder\(target\)/)
  const bridge = readFileSync(path.join(root, 'client', 'src', 'composables', 'useBridge.js'), 'utf8')
  assert.match(bridge, /revealFile: unavailable/)
})
