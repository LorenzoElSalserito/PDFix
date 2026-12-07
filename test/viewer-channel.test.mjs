/**
 * Canale del visualizzatore nel processo principale, su file veri: apertura
 * solo di percorsi registrati, letture a intervalli con limiti, handle legati
 * alla pagina; link esterni solo `http(s)`/`mailto` e solo dopo conferma.
 *
 * I moduli non importano Electron: `webContents` è un EventEmitter con un id.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { createDocumentRegistry } from '../electron/lib/document-registry.js'
import {
  MAX_OPEN_PER_OWNER,
  MAX_READ_BYTES,
  createViewerFiles,
  releaseWithPage,
} from '../electron/lib/viewer-files.js'
import { EXTERNAL_SCHEMES, externalUrl, openExternalLink } from '../electron/lib/external-links.js'
import { createViewerPresence } from '../electron/lib/viewer-presence.js'
import { ERROR_MESSAGES, EngineError } from '../core/errors.js'

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures')
const sample = path.join(fixtures, 'sample1.pdf')
const PAGE = 1
const OTHER_PAGE = 2

/** Errore con il codice atteso: la busta del main lo porta al renderer. */
const coded = (code) => (error) => {
  assert.ok(error instanceof EngineError, `EngineError, non ${error?.name}: ${error?.message}`)
  assert.equal(error.code, code)
  return true
}

function setup(...allowed) {
  const documents = createDocumentRegistry()
  documents.allow(allowed)
  return createViewerFiles({ documents })
}

/** Cartella temporanea con un PDF più grande di una lettura massima. */
function bigPdf() {
  const dir = mkdtempSync(path.join(tmpdir(), 'pdfix-viewer-'))
  const file = path.join(dir, 'grande.pdf')
  const head = readFileSync(sample)
  const bytes = Buffer.alloc(MAX_READ_BYTES * 2 + 12345)
  head.copy(bytes)
  for (let i = head.length; i < bytes.length; i++) bytes[i] = i % 251
  writeFileSync(file, bytes)
  return { dir, file, bytes }
}

// --------------------------------------------------------------- apertura -----

test('si apre solo un PDF già nel registro', async () => {
  const files = setup(sample)
  const opened = await files.open(PAGE, sample)
  assert.match(opened.handle, /^[0-9a-f-]{36}$/)
  assert.equal(opened.size, readFileSync(sample).length)
  assert.equal(opened.name, 'sample1.pdf')

  await assert.rejects(files.open(PAGE, path.join(fixtures, 'sample2.pdf')), coded('files.notAllowed'))
  await assert.rejects(files.open(PAGE, '/etc/passwd'), coded('files.notAllowed'))
  await assert.rejects(files.open(PAGE, undefined), coded('files.notAllowed'))
  await assert.rejects(files.open(PAGE, path.join(fixtures, '..', '..', 'etc', 'passwd')), coded('files.notAllowed'))
})

test('un file registrato che non è un PDF non si apre nel visualizzatore', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pdfix-viewer-'))
  try {
    const png = path.join(fixtures, 'sample.png')
    const finto = path.join(dir, 'finto.pdf')
    writeFileSync(finto, 'non sono un pdf')
    const files = setup(png, finto)
    await assert.rejects(files.open(PAGE, png), coded('files.unsupported'))
    await assert.rejects(files.open(PAGE, finto), coded('files.unsupported'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('un file sparito dopo la registrazione viene rifiutato', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pdfix-viewer-'))
  const file = path.join(dir, 'sparito.pdf')
  copyFileSync(sample, file)
  const files = setup(file)
  rmSync(dir, { recursive: true, force: true })
  await assert.rejects(files.open(PAGE, file), coded('files.unsupported'))
})

test('una pagina non tiene aperti più documenti del limite', async () => {
  const files = setup(sample)
  for (let i = 0; i < MAX_OPEN_PER_OWNER; i++) await files.open(PAGE, sample)
  await assert.rejects(files.open(PAGE, sample), (error) => {
    coded('viewer.tooManyOpen')(error)
    assert.deepEqual(error.params, { max: MAX_OPEN_PER_OWNER })
    return true
  })
  // Il limite è per pagina.
  await files.open(OTHER_PAGE, sample)
  assert.equal(await files.closeAll(PAGE), MAX_OPEN_PER_OWNER)
  assert.equal(await files.closeAll(OTHER_PAGE), 1)
})

// ---------------------------------------------------------------- lettura -----

test('le letture restituiscono esattamente i byte del file', async () => {
  const { dir, file, bytes } = bigPdf()
  try {
    const files = setup(file)
    const { handle, size } = await files.open(PAGE, file)
    assert.equal(size, bytes.length)

    const first = await files.read(PAGE, handle, 0, 1024)
    assert.ok(first instanceof Uint8Array)
    assert.deepEqual(Buffer.from(first), bytes.subarray(0, 1024))

    const middle = await files.read(PAGE, handle, MAX_READ_BYTES, 2 * MAX_READ_BYTES)
    assert.equal(middle.length, MAX_READ_BYTES)
    assert.deepEqual(Buffer.from(middle), bytes.subarray(MAX_READ_BYTES, 2 * MAX_READ_BYTES))

    const last = await files.read(PAGE, handle, size - 10, size)
    assert.deepEqual(Buffer.from(last), bytes.subarray(size - 10))
    await files.close(PAGE, handle)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('una lettura piccola ha un buffer suo: il clone dell IPC non porta altri dati', async () => {
  const files = setup(sample)
  const { handle } = await files.open(PAGE, sample)
  const bytes = await files.read(PAGE, handle, 0, 5)
  assert.equal(bytes.byteOffset, 0)
  assert.equal(bytes.buffer.byteLength, 5)
  assert.equal(Buffer.from(bytes).toString('latin1'), '%PDF-')
  await files.closeAll(PAGE)
})

test('gli intervalli non validi sono rifiutati', async () => {
  const { dir, file } = bigPdf()
  try {
    const files = setup(file)
    const { handle, size } = await files.open(PAGE, file)
    const invalid = coded('viewer.invalidRange')
    await assert.rejects(files.read(PAGE, handle, -1, 10), invalid)
    await assert.rejects(files.read(PAGE, handle, 10, 10), invalid, 'intervallo vuoto')
    await assert.rejects(files.read(PAGE, handle, 20, 10), invalid, 'rovesciato')
    await assert.rejects(files.read(PAGE, handle, 0, size + 1), invalid, 'oltre la fine')
    await assert.rejects(files.read(PAGE, handle, 0, MAX_READ_BYTES + 1), invalid, 'troppo grande in un colpo')
    await assert.rejects(files.read(PAGE, handle, 0.5, 10), invalid)
    await assert.rejects(files.read(PAGE, handle, '0', '10'), invalid)
    await assert.rejects(files.read(PAGE, handle, 0, Number.MAX_SAFE_INTEGER + 2), invalid)
    await files.closeAll(PAGE)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('handle sconosciuti, chiusi o di un altra pagina non si leggono', async () => {
  const files = setup(sample)
  const { handle } = await files.open(PAGE, sample)
  const unknown = coded('viewer.unknownHandle')

  await assert.rejects(files.read(PAGE, 'inventato', 0, 10), unknown)
  await assert.rejects(files.read(PAGE, { handle }, 0, 10), unknown)
  await assert.rejects(files.read(OTHER_PAGE, handle, 0, 10), unknown, 'un altra pagina non legge il mio handle')
  assert.equal(await files.close(OTHER_PAGE, handle), false, 'né lo chiude')

  assert.equal(await files.close(PAGE, handle), true)
  assert.equal(await files.close(PAGE, handle), false, 'chiudere due volte non è un errore')
  await assert.rejects(files.read(PAGE, handle, 0, 10), unknown)
})

test('un file accorciato dopo l apertura dà un errore, non byte inventati', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pdfix-viewer-'))
  try {
    const file = path.join(dir, 'corto.pdf')
    copyFileSync(sample, file)
    const files = setup(file)
    const { handle, size } = await files.open(PAGE, file)
    truncateSync(file, 100)
    await assert.rejects(files.read(PAGE, handle, 0, size), coded('files.unreadable'))
    await files.closeAll(PAGE)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// ------------------------------------------------------ vita della pagina -----

function fakeContents(id) {
  const contents = new EventEmitter()
  contents.id = id
  return contents
}

test('gli handle si chiudono quando la pagina viene distrutta', async () => {
  const files = setup(sample)
  const contents = fakeContents(PAGE)
  releaseWithPage(files, contents)
  await files.open(PAGE, sample)
  await files.open(OTHER_PAGE, sample)

  contents.emit('destroyed')
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(files.openCount(PAGE), 0)
  assert.equal(files.openCount(OTHER_PAGE), 1, 'le altre pagine non sono toccate')
  await files.closeAll(OTHER_PAGE)
})

test('gli handle si chiudono al ricaricamento, non a una navigazione interna', async () => {
  const files = setup(sample)
  const contents = fakeContents(PAGE)
  releaseWithPage(files, contents)
  const { handle } = await files.open(PAGE, sample)

  contents.emit('did-start-navigation', { isMainFrame: true, isSameDocument: true })
  contents.emit('did-start-navigation', { isMainFrame: false, isSameDocument: false })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(files.openCount(PAGE), 1)

  contents.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(files.openCount(PAGE), 0)
  await assert.rejects(files.read(PAGE, handle, 0, 10), coded('viewer.unknownHandle'))
})

// --------------------------------------------------------- link esterni -----

test('solo http, https e mailto possono lasciare l applicazione', () => {
  assert.deepEqual(EXTERNAL_SCHEMES, ['http:', 'https:', 'mailto:'])
  assert.equal(externalUrl('https://example.org/percorso?q=1'), 'https://example.org/percorso?q=1')
  assert.equal(externalUrl('HTTP://Example.org'), 'http://example.org/')
  assert.equal(externalUrl('mailto:qualcuno@example.org?subject=ciao'), 'mailto:qualcuno@example.org?subject=ciao')

  for (const rifiutato of [
    'javascript:alert(1)',
    'file:///etc/passwd',
    'data:text/html,<script>1</script>',
    'blob:file:///x',
    'pdfix-doc://x',
    'chrome://settings',
    'ftp://example.org/',
    '/percorso/relativo',
    'https://banca.example@altro.example/',
    'https://utente:segreta@example.org/',
    '',
    null,
    42,
    `https://example.org/${'a'.repeat(5000)}`,
  ]) {
    assert.equal(externalUrl(rifiutato), null, String(rifiutato).slice(0, 40))
  }
})

test('un link esterno si apre solo dopo la conferma, con l URL completo', async () => {
  const asked = []
  const opened = []
  const actions = (answer) => ({
    confirm: async (href) => {
      asked.push(href)
      return answer
    },
    open: async (href) => {
      opened.push(href)
    },
  })

  assert.deepEqual(await openExternalLink('https://example.org/a b', actions(false)), {
    ok: true,
    opened: false,
    url: 'https://example.org/a%20b',
  })
  assert.deepEqual(opened, [], 'annullato: nulla si apre')

  assert.deepEqual(await openExternalLink('https://example.org/', actions(true)), {
    ok: true,
    opened: true,
    url: 'https://example.org/',
  })
  assert.deepEqual(opened, ['https://example.org/'])
  assert.deepEqual(asked, ['https://example.org/a%20b', 'https://example.org/'])
})

test('uno schema non ammesso è rifiutato prima di chiedere', async () => {
  let asked = false
  const actions = {
    confirm: async () => {
      asked = true
      return true
    },
    open: async () => assert.fail('non deve aprire'),
  }
  await assert.rejects(openExternalLink('javascript:alert(1)', actions), (error) => {
    coded('viewer.linkNotAllowed')(error)
    assert.equal(error.params.url, 'javascript:alert(1)')
    return true
  })
  await assert.rejects(openExternalLink(`file:///${'x'.repeat(500)}`, actions), (error) => {
    assert.ok(error.params.url.length <= 201, 'nel messaggio l URL rifiutato è accorciato')
    return true
  })
  assert.equal(asked, false)
})

test('i nuovi codici del visualizzatore sono nel catalogo degli errori', () => {
  for (const code of ['viewer.unknownHandle', 'viewer.invalidRange', 'viewer.tooManyOpen', 'viewer.linkNotAllowed']) {
    assert.equal(typeof ERROR_MESSAGES[code], 'string', code)
  }
})

test('la presenza del visualizzatore segue la pagina: chiusura, ricarica, distruzione', () => {
  const changes = []
  const presence = createViewerPresence({ onChange: (open) => changes.push(open) })
  const page = Object.assign(new EventEmitter(), { id: PAGE })
  const other = Object.assign(new EventEmitter(), { id: OTHER_PAGE })

  presence.set(page, true)
  presence.set(page, true)
  assert.deepEqual(changes, [true], 'una sola notifica per lo stesso stato')
  presence.set(page, false)
  assert.deepEqual(changes, [true, false])

  presence.set(page, true)
  page.emit('did-start-navigation', { isMainFrame: true, isSameDocument: true })
  assert.equal(presence.open, true, 'una navigazione interna non chiude')
  page.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false })
  assert.equal(presence.open, false, 'il ricaricamento chiude')

  presence.set(page, true)
  presence.set(other, true)
  page.emit('destroyed')
  assert.equal(presence.open, true, 'resta aperto finché un altra pagina lo dichiara')
  presence.set(other, false)
  assert.equal(presence.open, false)
  assert.equal(page.listenerCount('did-start-navigation'), 1, 'un solo ascoltatore per pagina')
})
