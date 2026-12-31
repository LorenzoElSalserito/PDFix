/**
 * Il server MCP avviato come lo avvia un assistente: un processo a parte, con
 * il file costruito in `dist/mcp`. Senza build i test si saltano.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PDFDocument } from '@cantoo/pdf-lib'
import { OPERATIONS } from '../core/catalog.js'

const { startAssistantServer } = createRequire(import.meta.url)('./mcp-client.cjs')
const here = path.dirname(fileURLToPath(import.meta.url))
const serverFile = path.join(here, '..', 'dist', 'mcp', 'pdfix-mcp.cjs')
const options = { skip: existsSync(serverFile) ? false : 'serve `npm run build:mcp`', timeout: 60_000 }

/** Una cartella aperta agli assistenti, una no, e il server avviato su quelle preferenze. */
function setUp(t, settings = {}) {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'pdfix mcp ')))
  const open = path.join(root, 'Aperta')
  const closed = path.join(root, 'Chiusa')
  for (const folder of [open, closed]) mkdirSync(folder)
  copyFileSync(path.join(here, 'fixtures', 'sample1.pdf'), path.join(open, 'uno.pdf'))
  copyFileSync(path.join(here, 'fixtures', 'sample2.pdf'), path.join(open, 'due.pdf'))
  copyFileSync(path.join(here, 'fixtures', 'sample1.pdf'), path.join(closed, 'privato.pdf'))
  const save = (values) => writeFileSync(path.join(root, 'settings.json'), JSON.stringify(values))
  save({ assistantAccess: 'write', assistantFolders: [open], ...settings })
  const start = () => {
    const server = startAssistantServer({ command: process.execPath, args: [serverFile], env: { PDFIX_DATA_DIR: root } })
    t.after(() => server.kill())
    return server
  }
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }))
  return { root, open, closed, save, start, server: start(), at: (name) => path.join(open, name) }
}

/** Un documento abbastanza grande da poter fare qualcosa mentre il motore ci lavora. */
async function writeLarge(file, pages = 4000) {
  const document = await PDFDocument.create()
  for (let index = 0; index < pages; index++) document.addPage()
  writeFileSync(file, await document.save())
}

/** Il lavoro è cominciato: nella cartella c'è il suo nome provvisorio. */
async function temporaryIn(folder) {
  while (!readdirSync(folder).some((name) => name.startsWith('.pdfix-'))) await new Promise((resolve) => setTimeout(resolve, 5))
}

const pagesOf = async (file) => (await PDFDocument.load(readFileSync(file))).getPageCount()

test('spento, o senza cartelle, il server non dà nulla', options, async (t) => {
  const { save, start, server } = setUp(t, { assistantFolders: [] })
  assert.deepEqual((await server.call('list_documents')).documents, [])
  save({ assistantAccess: 'off' })
  await assert.rejects(server.modern('tools/list'), /ended \(1\)/)
  assert.equal(await start().exited, 1)
})

test('in sola lettura descrive i documenti e non offre operazioni', options, async (t) => {
  const { server, at, open } = setUp(t, { assistantAccess: 'read' })
  assert.deepEqual(await server.tools(), ['list_documents', 'get_document', 'get_form_fields'])
  const { documents } = await server.call('list_documents')
  assert.deepEqual(documents.map((item) => item.path), [at('due.pdf'), at('uno.pdf')])
  assert.deepEqual((await server.call('list_documents', { folder: open, name: 'UNO' })).documents.map((item) => item.path), [at('uno.pdf')])
  const described = await server.call('get_document', { document: at('uno.pdf') })
  assert.equal(described.pages, await pagesOf(at('uno.pdf')))
  assert.match(described.sizes[0].mm, /^\d+ × \d+$/)
  await assert.rejects(server.call('merge', { documents: [at('uno.pdf'), at('due.pdf')] }), /Unknown tool/)
})

test('uno strumento per ogni operazione, tranne quelle che restano alla persona e quelle spente', options, async (t) => {
  const { server } = setUp(t, { features: { optimize: false } })
  const { tools } = (await server.modern('tools/list')).result
  const names = tools.map((tool) => tool.name)
  const expected = OPERATIONS.filter((operation) => !operation.hidden).map((operation) => operation.name)
  const withheld = ['protect', 'unprotect', 'signature', 'optimize']
  assert.deepEqual(names.slice(3), expected.filter((name) => !withheld.includes(name)))
  // I testi arrivano in inglese dal dizionario: nessuna parola del catalogo italiano.
  assert.match(tools.find((tool) => tool.name === 'stamp').inputSchema.properties.posizione.description, /centro = Centred/)
  assert.deepEqual(tools.find((tool) => tool.name === 'remove').inputSchema.required, ['document', 'pages'])
  assert.deepEqual(tools.find((tool) => tool.name === 'rotate').inputSchema.required, ['document'])
})

test('un’operazione crea un file nuovo e lascia gli originali come sono', options, async (t) => {
  const { server, at, open } = setUp(t)
  const before = readFileSync(at('uno.pdf'))
  const total = (await pagesOf(at('uno.pdf'))) + (await pagesOf(at('due.pdf')))
  const merged = await server.call('merge', { documents: [at('uno.pdf'), at('due.pdf')] })
  assert.equal(merged.output, at('uno-merge.pdf'))
  assert.equal(await pagesOf(merged.output), total)
  assert.equal((await server.call('merge', { documents: [at('uno.pdf'), at('due.pdf')] })).output, at('uno-merge (2).pdf'))
  await assert.rejects(server.call('rotate', { document: at('uno.pdf'), angle: 180, output: at('due.pdf') }), /Already exists/)
  const parts = await server.call('split', { document: merged.output })
  assert.equal(parts.output, at('uno-merge-split'))
  assert.equal(parts.files.length, total)
  assert.ok(parts.files.every((file) => existsSync(file)))
  assert.deepEqual(readFileSync(at('uno.pdf')), before)
  assert.ok(readdirSync(open).every((name) => !name.startsWith('.pdfix-')))
})

test('un modulo si legge e si compila per nome di campo', options, async (t) => {
  const { server, at } = setUp(t)
  const document = await PDFDocument.create()
  const page = document.addPage()
  document.getForm().createTextField('Nome').addToPage(page)
  document.getForm().createCheckBox('Socio').addToPage(page, { y: 100 })
  writeFileSync(at('modulo.pdf'), await document.save())
  assert.deepEqual((await server.call('get_form_fields', { document: at('modulo.pdf') })).map(({ name, type }) => [name, type]), [['Nome', 'text'], ['Socio', 'boolean']])
  const { output, filled } = await server.call('formfill', { document: at('modulo.pdf'), fields: { Nome: 'Ada', Socio: true } })
  assert.equal(filled, 2)
  const form = (await PDFDocument.load(readFileSync(output))).getForm()
  assert.equal(form.getTextField('Nome').getText(), 'Ada')
  assert.equal(form.getCheckBox('Socio').isChecked(), true)
  await assert.rejects(server.call('formfill', { document: at('modulo.pdf'), fields: { Cognome: 'x' } }), /No such field: Cognome.*Nome, Socio/)
  // «no» in una casella la spunterebbe: vale solo un booleano.
  await assert.rejects(server.call('formfill', { document: at('modulo.pdf'), fields: { Socio: 'no' } }), /Socio must be of type boolean/)
  await assert.rejects(server.call('formfill', { document: at('modulo.pdf'), fields: { Nome: true } }), /Nome must be of type string/)
})

test('fuori dalle cartelle aperte non legge e non scrive, nemmeno da un collegamento', options, async (t) => {
  const { server, at, closed } = setUp(t)
  const secret = path.join(closed, 'privato.pdf')
  symlinkSync(closed, at('scorciatoia'))
  for (const document of [secret, path.join(at('scorciatoia'), 'privato.pdf'), at('../Chiusa/privato.pdf')]) {
    await assert.rejects(server.call('get_document', { document }), /outside the folders/)
  }
  // Di un file fuori non si dice nemmeno se esiste.
  await assert.rejects(server.call('get_document', { document: path.join(closed, 'inesistente.pdf') }), /outside the folders/)
  await assert.rejects(server.call('rotate', { document: at('uno.pdf'), output: path.join(closed, 'copia.pdf') }), /outside the folders/)
  await assert.rejects(server.call('rotate', { document: at('uno.pdf'), output: path.join(at('scorciatoia'), 'copia.pdf') }), /outside the folders/)
  await assert.rejects(server.call('attach', { document: at('uno.pdf'), file: secret }), /outside the folders/)
  await assert.rejects(server.call('get_document', { document: 'uno.pdf' }), /full path/)
  assert.deepEqual((await server.call('list_documents')).documents.map((item) => path.basename(item.path)), ['due.pdf', 'uno.pdf'])
  assert.deepEqual(readdirSync(closed), ['privato.pdf'])
})

test('gli argomenti sbagliati tornano indietro con la spiegazione in inglese', options, async (t) => {
  const { server, at } = setUp(t)
  const document = at('uno.pdf')
  await assert.rejects(server.call('remove', { document }), /Missing argument: pages/)
  await assert.rejects(server.call('rotate', { document, angle: 45 }), /angle must be one of: 90, 180, 270/)
  await assert.rejects(server.call('nup', { document, cornice: 'false' }), /cornice must be of type boolean/)
  await assert.rejects(server.call('rotate', { document, gradi: 90 }), /Unknown argument: gradi/)
  await assert.rejects(server.call('extract', { document, pages: '999' }), /Page 999 does not exist/)
  await assert.rejects(server.call('merge', { documents: [] }), /documents must hold at least/)
  await assert.rejects(server.call('rotate', { document, constructor: 1 }), /Unknown argument: constructor/)
  await assert.rejects(server.call('watermark', { document, text: 'x', size: 5000 }), /Size.*cannot exceed 200/)
})

test('una richiesta annullata ferma il motore, non risponde e non lascia file', options, async (t) => {
  const { server, at, open } = setUp(t)
  await writeLarge(at('grande.pdf'))
  let answered = false
  void server.call('split', { document: at('grande.pdf') }).then(() => (answered = true), () => {})
  await temporaryIn(open)
  server.cancel()
  assert.equal((await server.call('get_document', { document: at('uno.pdf') })).pages, await pagesOf(at('uno.pdf')))
  assert.equal(answered, false)
  assert.deepEqual(readdirSync(open).sort(), ['due.pdf', 'grande.pdf', 'uno.pdf'])
})

test('un nome occupato mentre il lavoro è in corso non si sostituisce', options, async (t) => {
  const { server, start, at, open } = setUp(t)
  await writeLarge(at('grande.pdf'))
  const asked = server.call('rotate', { document: at('grande.pdf'), output: at('risultato.pdf') })
  const refused = assert.rejects(asked, /Already exists/)
  // Il nome è già stato controllato, il motore sta ancora lavorando.
  await new Promise((resolve) => setTimeout(resolve, 100))
  writeFileSync(at('risultato.pdf'), 'mio')
  await refused
  assert.equal(readFileSync(at('risultato.pdf'), 'utf8'), 'mio')
  // Due assistenti insieme sullo stesso documento: due risultati.
  const outputs = await Promise.all([server, start()].map((each) => each.call('rotate', { document: at('grande.pdf') })))
  assert.deepEqual(outputs.map(({ output }) => path.basename(output)).sort(), ['grande-rotate (2).pdf', 'grande-rotate.pdf'])
  assert.ok(readdirSync(open).every((name) => !name.startsWith('.pdfix-')))
})

test('fermato durante un lavoro non lascia niente a metà', { ...options, skip: options.skip || process.platform === 'win32' }, async (t) => {
  const { server, start, at, open } = setUp(t)
  await writeLarge(at('grande.pdf'))
  const names = readdirSync(open)
  for (const [each, stop] of [[server, (each) => each.kill()], [start(), (each) => each.kill('SIGHUP')], [start(), () => {}]]) {
    const lost = assert.rejects(each.call('split', { document: at('grande.pdf') }), /The server ended/)
    await temporaryIn(open)
    stop(each)
    // Anche senza segnali: i client aspettano due secondi dopo aver chiuso l'ingresso.
    const closing = Date.now()
    await each.close()
    assert.ok(Date.now() - closing < 2000)
    await lost
    assert.deepEqual(readdirSync(open), names)
  }
})

test('annullata prima di cominciare, una richiesta non crea niente', options, async (t) => {
  const { server, at, open } = setUp(t)
  const names = readdirSync(open)
  await server.call('list_documents')
  for (let index = 0; index < 8; index++) {
    void server.call('merge', { documents: [at('uno.pdf'), at('due.pdf')] }).catch(() => {})
    // Un attimo dopo: la richiesta è già stata presa in carico, il motore non è ancora partito.
    await new Promise((resolve) => setTimeout(resolve, 1))
    server.cancel()
    await server.call('list_documents')
  }
  assert.deepEqual(readdirSync(open), names)
})

test('i metadati non nominati restano come sono', options, async (t) => {
  const { server, at } = setUp(t)
  const document = await PDFDocument.create()
  document.addPage()
  document.setTitle('Vecchio')
  document.setAuthor('Ada')
  document.setKeywords(['atti, 2026'])
  writeFileSync(at('atti.pdf'), await document.save())
  const { output } = await server.call('metadata', { document: at('atti.pdf'), title: 'Nuovo' })
  const { title, author, keywords } = await server.call('get_document', { document: output })
  assert.deepEqual([title, author, keywords], ['Nuovo', 'Ada', 'atti, 2026'])
})

test('la forma attuale e la stretta di mano precedente', options, async (t) => {
  const { server, start } = setUp(t)
  const discovered = (await server.modern('server/discover')).result
  assert.deepEqual(discovered.supportedVersions, ['2026-07-28'])
  assert.equal(discovered.resultType, 'complete')
  assert.equal(discovered.cacheScope, 'private')
  assert.equal((await server.legacy('tools/list', {})).error.code, -32602)
  assert.deepEqual(
    (await server.legacy('tools/list', { _meta: { 'io.modelcontextprotocol/protocolVersion': '1999-01-01' } })).error,
    { code: -32022, message: 'Unsupported protocol version', data: { supported: ['2026-07-28'], requested: '1999-01-01' } },
  )
  assert.equal(await server.close(), 0)
  assert.deepEqual(server.strangers, [])

  const older = start()
  const { result } = await older.legacy('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x', version: '1' } })
  assert.equal(result.protocolVersion, '2025-06-18')
  assert.ok((await older.legacy('tools/list', {})).result.tools.length > 3)
  assert.equal(await older.close(), 0)
})
