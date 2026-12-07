/**
 * Test delle difese del processo principale: registro dei documenti, file
 * trascinati, operazioni richiedibili dal renderer, Content-Security-Policy e
 * navigazione della finestra.
 *
 * Sono regole pure o moduli con Electron iniettato: l'integrazione reale è
 * coperta dai test end-to-end.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync, truncateSync, writeFileSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { createDocumentRegistry } from '../electron/lib/document-registry.js'
import { operationDescriptor } from '../core/catalog.js'
import { ERROR_MESSAGES, EngineError, formatErrorMessage } from '../core/errors.js'
import { MAX_PREVIEW_MB, droppedFilePath, readPreviewBytes } from '../electron/lib/pdf-files.js'
import { requestedOperation, unregisteredPath } from '../electron/lib/operation-access.js'
import {
  CONTENT_SECURITY_POLICY,
  guardNavigation,
  installContentSecurityPolicy,
  isApplicationUrl,
  withContentSecurityPolicy,
} from '../electron/lib/web-security.js'

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures')
const sample = path.join(fixtures, 'sample1.pdf')

// ------------------------------------------------- registro dei documenti -----

test('il registro autorizza solo i percorsi ricevuti dal main', () => {
  const documents = createDocumentRegistry()
  assert.equal(documents.has(sample), false)

  documents.allow(sample)
  documents.allow([path.join(fixtures, 'sample.png'), null, '', 42])
  assert.equal(documents.has(sample), true)
  assert.equal(documents.has(path.join(fixtures, 'sample.png')), true)
  assert.equal(documents.has(path.join(fixtures, 'sample2.pdf')), false)
  assert.equal(documents.has(''), false)
  assert.equal(documents.has(undefined), false)
})

test('il registro confronta la forma assoluta del percorso', () => {
  const documents = createDocumentRegistry()
  documents.allow(sample)
  assert.equal(documents.has(path.join(fixtures, 'sottocartella', '..', 'sample1.pdf')), true)
  assert.equal(documents.has(path.join(fixtures, '..', 'fixtures', 'sample2.pdf')), false)
})

/** Errore con codice e parametri attesi: la busta del main li porta al renderer. */
const coded = (code, params) => (error) => {
  assert.ok(error instanceof EngineError, `EngineError, non ${error?.name}`)
  assert.equal(error.code, code)
  if (params) assert.deepEqual(error.params, params)
  assert.equal(error.message, formatErrorMessage(code, error.params))
  return true
}

test('i byte per l anteprima arrivano solo per file autorizzati', async () => {
  const documents = createDocumentRegistry()
  await assert.rejects(readPreviewBytes(sample, documents), /File non autorizzato/)
  await assert.rejects(readPreviewBytes(sample, documents), coded('files.notAllowed', { path: sample }))

  documents.allow(sample)
  const bytes = await readPreviewBytes(sample, documents)
  assert.equal(bytes.subarray(0, 5).toString('latin1'), '%PDF-')
})

test('un file autorizzato resta soggetto a firma e dimensione', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pdfix-preview-'))
  try {
    const fake = path.join(dir, 'falso.pdf')
    writeFileSync(fake, 'non sono un pdf')
    const huge = path.join(dir, 'enorme.pdf')
    copyFileSync(sample, huge)
    truncateSync(huge, (MAX_PREVIEW_MB + 1) * 1024 * 1024)

    const documents = createDocumentRegistry()
    documents.allow([fake, huge])
    await assert.rejects(readPreviewBytes(fake, documents), /non valido o non supportato/)
    await assert.rejects(readPreviewBytes(fake, documents), coded('files.unsupported', { path: fake }))
    await assert.rejects(readPreviewBytes(huge, documents), /troppo grande per l’anteprima/)
    await assert.rejects(
      readPreviewBytes(huge, documents),
      coded('preview.tooLarge', { size: MAX_PREVIEW_MB + 1, max: MAX_PREVIEW_MB }),
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// ------------------------------------------------------- file trascinati -----

test('un file trascinato vale per il percorso dato dal sistema operativo', () => {
  assert.equal(droppedFilePath({ path: sample, name: 'altro.pdf' }), sample)
})

test('il nome di un File costruito dalla pagina non diventa un percorso', () => {
  // Un `File` creato da uno script ha percorso vuoto e un nome a scelta.
  assert.throws(() => droppedFilePath({ path: '', name: sample }), /non valido o non supportato/)
  assert.throws(() => droppedFilePath({ path: '', name: 'sample1.pdf' }), /non valido/)
  assert.throws(() => droppedFilePath(null), /non valido/)
  assert.throws(() => droppedFilePath({ path: '', name: 'x.pdf' }), coded('files.unsupported', { path: 'x.pdf' }))
})

test('sotto test il nome è cercato nella cartella dell automazione, senza risalite', () => {
  const dropDir = path.join(tmpdir(), 'drop')
  assert.equal(droppedFilePath({ path: '', name: 'sample1.pdf' }, dropDir), path.join(dropDir, 'sample1.pdf'))
  assert.equal(
    droppedFilePath({ path: '', name: '../../etc/segreto.pdf' }, dropDir),
    path.join(dropDir, 'segreto.pdf'),
  )
})

// ------------------------------------------------ operazioni richiedibili -----

const allEnabled = { isFeatureEnabled: () => true }

const unknownOperation = (name) => ({
  failure: { ok: false, code: 'request.unknownOperation', params: { name }, error: `Operazione non valida: ${name}` },
})

test('le operazioni visibili e attive si possono chiedere', () => {
  const { descriptor, failure } = requestedOperation('merge', allEnabled)
  assert.equal(failure, undefined)
  assert.equal(descriptor.name, 'merge')
})

test('un operazione sconosciuta torna come busta d errore, non come eccezione', () => {
  assert.deepEqual(requestedOperation('inventata', allEnabled), unknownOperation('inventata'))
  assert.deepEqual(requestedOperation(undefined, allEnabled), unknownOperation('undefined'))
})

test('le operazioni nascoste non sono eseguibili dal renderer', () => {
  assert.deepEqual(requestedOperation('sign', allEnabled), unknownOperation('sign'))
  assert.deepEqual(requestedOperation('sign', { ...allEnabled, automated: true }), unknownOperation('sign'))
  assert.deepEqual(requestedOperation('diagnostics', allEnabled), unknownOperation('diagnostics'))
})

test('sotto automazione la diagnostica resta raggiungibile', () => {
  const { descriptor } = requestedOperation('diagnostics', { ...allEnabled, automated: true })
  assert.equal(descriptor.name, 'diagnostics')
})

test('una funzionalità disattivata nelle preferenze viene rifiutata', () => {
  const { failure } = requestedOperation('optimize', { isFeatureEnabled: (name) => name !== 'optimize' })
  const label = operationDescriptor('optimize').label
  assert.deepEqual(failure, {
    ok: false,
    code: 'request.featureDisabled',
    params: { operation: 'optimize', operationLabel: label },
    error: `Funzionalità disattivata nelle impostazioni: ${label}.`,
  })
})

test('i rifiuti del main hanno un codice del catalogo degli errori', () => {
  // Il renderer traduce `errors.<codice>`: un codice inventato mostrerebbe
  // l'italiano anche con l'interfaccia in inglese.
  for (const code of ['request.featureDisabled', 'files.notAllowed', 'files.unsupported', 'files.droppedUnsupported',
    'preview.tooLarge', 'engine.timeout', 'engine.outOfMemory', 'engine.startFailed', 'engine.crashed']) {
    assert.equal(typeof ERROR_MESSAGES[code], 'string', code)
  }
})

// ---------------------------------------------- Content-Security-Policy -----

function directives(policy) {
  return Object.fromEntries(
    policy.split(';').map((part) => {
      const [name, ...sources] = part.trim().split(/\s+/)
      return [name, sources]
    }),
  )
}

test('la CSP è restrittiva e compatibile con l anteprima di pdf.js', () => {
  const policy = directives(CONTENT_SECURITY_POLICY)
  assert.deepEqual(policy['default-src'], ["'none'"])
  assert.deepEqual(policy['script-src'], ["'self'", "'wasm-unsafe-eval'"])
  assert.deepEqual(policy['worker-src'], ['blob:'], 'il worker di pdf.js parte da un Blob')
  assert.ok(policy['img-src'].includes('data:') && policy['img-src'].includes('blob:'))
  assert.deepEqual(policy['connect-src'], ["'self'"], 'nessuna rete esterna')
  assert.deepEqual(policy['object-src'], ["'none'"])
  assert.deepEqual(policy['base-uri'], ["'none'"])
  assert.deepEqual(policy['frame-ancestors'], ["'none'"])
  assert.doesNotMatch(CONTENT_SECURITY_POLICY, /'unsafe-eval'/)
  assert.doesNotMatch(policy['script-src'].join(' '), /unsafe-inline/)
})

test('la CSP si applica alle pagine locali e al server di sviluppo, non ad altro', () => {
  assert.equal(isApplicationUrl('file:///opt/pdfix/resources/app.asar/dist/renderer/index.html'), true)
  assert.equal(isApplicationUrl('http://127.0.0.1:5173/src/main.js'), false)
  assert.equal(isApplicationUrl('http://127.0.0.1:5173/src/main.js', 'http://127.0.0.1:5173'), true)
  assert.equal(isApplicationUrl('https://example.com/', 'http://127.0.0.1:5173'), false)
  assert.equal(isApplicationUrl('devtools://devtools/bundled/inspector.html'), false)
})

test('l intestazione sostituisce ogni altra CSP, in qualunque maiuscolo', () => {
  const headers = withContentSecurityPolicy({ 'content-security-policy': ['*'], 'Content-Type': ['text/html'] })
  assert.deepEqual(headers, {
    'Content-Type': ['text/html'],
    'Content-Security-Policy': [CONTENT_SECURITY_POLICY],
  })
  assert.deepEqual(withContentSecurityPolicy(undefined), { 'Content-Security-Policy': [CONTENT_SECURITY_POLICY] })
})

test('la sessione aggiunge la CSP alle risposte dell applicazione', () => {
  let listener
  const session = { webRequest: { onHeadersReceived: (callback) => { listener = callback } } }
  installContentSecurityPolicy(session, { devServerUrl: 'http://127.0.0.1:5173' })

  const answer = (url) => {
    let result
    listener({ url, responseHeaders: {} }, (value) => { result = value })
    return result
  }
  assert.deepEqual(answer('file:///app/index.html').responseHeaders['Content-Security-Policy'], [
    CONTENT_SECURITY_POLICY,
  ])
  assert.ok(answer('http://127.0.0.1:5173/').responseHeaders)
  assert.deepEqual(answer('https://example.com/'), {}, 'le risposte altrui restano intatte')
})

// ----------------------------------------------------------- navigazione -----

function fakeWebContents(currentUrl) {
  const webContents = new EventEmitter()
  webContents.getURL = () => currentUrl
  webContents.setWindowOpenHandler = (handler) => { webContents.openHandler = handler }
  return webContents
}

function navigate(webContents, url) {
  let prevented = false
  webContents.emit('will-navigate', { url, preventDefault: () => { prevented = true } })
  return prevented
}

test('la finestra non naviga fuori dalla pagina dell applicazione', () => {
  const current = 'file:///app/dist/renderer/index.html'
  const webContents = fakeWebContents(current)
  guardNavigation(webContents)

  assert.equal(navigate(webContents, 'https://example.com/'), true)
  assert.equal(navigate(webContents, 'file:///home/utente/documento.pdf'), true)
  assert.equal(navigate(webContents, current), false, 'ricaricare la stessa pagina resta possibile')
})

test('nessuna nuova finestra, nemmeno per i link http', () => {
  const webContents = fakeWebContents('file:///app/index.html')
  guardNavigation(webContents)
  assert.deepEqual(webContents.openHandler({ url: 'https://example.com/' }), { action: 'deny' })
  assert.deepEqual(webContents.openHandler({ url: 'mailto:qualcuno@example.com' }), { action: 'deny' })
})

test('l elaborazione accetta solo file e parametri di tipo file passati dal main', () => {
  const documents = createDocumentRegistry()
  documents.allow(['/home/utente/a.pdf', '/home/utente/logo.png'])
  const stamp = operationDescriptor('stamp')
  const fileParam = stamp.params.find((param) => param.type === 'file')

  assert.equal(unregisteredPath(stamp, ['/home/utente/a.pdf'], { [fileParam.key]: '/home/utente/logo.png' }, documents), null)
  assert.equal(unregisteredPath(stamp, ['/etc/passwd'], {}, documents), '/etc/passwd')
  assert.equal(
    unregisteredPath(stamp, ['/home/utente/a.pdf'], { [fileParam.key]: '/home/utente/.ssh/id_rsa' }, documents),
    '/home/utente/.ssh/id_rsa',
  )
  // Un parametro facoltativo lasciato vuoto non è un percorso da controllare.
  assert.equal(unregisteredPath(stamp, ['/home/utente/a.pdf'], { [fileParam.key]: '' }, documents), null)
})
