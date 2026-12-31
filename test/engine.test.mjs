/**
 * Test del motore PDF: registro delle operazioni, unione, conversione PDF/A e
 * generazione del profilo ICC. Eseguibili con `node --test test/`.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { PDFDocument, PDFName } from '@cantoo/pdf-lib'

import {
  builtinOperations,
  createRegistry,
  inspectRequest,
  normalizePlacement,
  registry,
  resolveParams,
  runRequest,
  validateRequest,
} from '../core/engine.js'
import { OPERATIONS, maxFilesOf, operationDescriptor, outputModeOf } from '../core/catalog.js'
import { ERROR_MESSAGES, EngineError, failure, formatErrorMessage } from '../core/errors.js'
import { assertNoInputOverwritten, comparablePath } from '../core/paths.js'
import { srgbIccProfile } from '../core/pdf/srgb-icc.js'
import { buildXmpMetadata, escapeXml, xmpDate } from '../core/pdf/metadata.js'
import { describeLoadError, documentFromPages, loadDocument, patchHeaderVersion } from '../core/pdf/document.js'
import { headerVersionFor } from '../core/pdf/pdfa.js'

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures')
const sample1 = path.join(fixtures, 'sample1.pdf')
const sample2 = path.join(fixtures, 'sample2.pdf')

function workspace() {
  const dir = mkdtempSync(path.join(tmpdir(), 'pdfix-test-'))
  return { dir, output: path.join(dir, 'out.pdf'), cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

const readOutput = (filePath) => readFileSync(filePath, 'latin1')
const loadOutput = (filePath) => PDFDocument.load(readFileSync(filePath), { updateMetadata: false })

// ------------------------------------------------------------- catalogo -----

test('il catalogo espone descrittori completi', () => {
  for (const operation of OPERATIONS) {
    assert.equal(typeof operation.name, 'string')
    assert.equal(typeof operation.label, 'string')
    assert.equal(typeof operation.minFiles, 'number')
    assert.ok(operation.maxFiles === null || typeof operation.maxFiles === 'number')
  }
  assert.equal(maxFilesOf(operationDescriptor('merge')), Number.POSITIVE_INFINITY)
  assert.equal(maxFilesOf(operationDescriptor('convert')), 1)
  assert.throws(() => operationDescriptor('inesistente'), /Operazione non valida/)
})

test('il registro rifiuta operazioni malformate e duplicate', () => {
  const empty = createRegistry([])
  assert.throws(() => empty.register({ name: 'x' }), /servono "name" e "run"/)
  empty.register({ name: 'x', run: async () => ({}) })
  assert.throws(() => empty.register({ name: 'x', run: async () => ({}) }), /già registrata/)
  assert.equal(empty.has('x'), true)
})

test('describe() nasconde le operazioni interne e non espone funzioni', () => {
  const described = registry.describe()
  assert.equal(described.some((operation) => operation.name === 'diagnostics'), false)
  for (const atteso of ['merge', 'convert', 'extract', 'remove', 'rotate', 'split', 'images', 'watermark', 'numbering', 'metadata', 'optimize']) {
    assert.ok(described.some((operation) => operation.name === atteso), `${atteso} esposta all interfaccia`)
  }
  assert.ok(described.every((operation) => typeof operation.run === 'undefined'))
})

// ------------------------------------------------------------ validazione ---

test('la validazione applica i limiti dichiarati nel catalogo', async () => {
  await assert.rejects(validateRequest({ operation: 'merge', files: [sample1], output: '/tmp/a.pdf' }), /almeno 2 file/)
  await assert.rejects(
    validateRequest({ operation: 'convert', files: [sample1, sample2], output: '/tmp/a.pdf' }),
    /massimo 1 file/,
  )
  await assert.rejects(validateRequest({ operation: 'merge', files: [sample1, sample2] }), /destinazione mancante/)
  await assert.rejects(
    validateRequest({ operation: 'merge', files: [sample1, sample2], output: '/tmp/a.txt' }),
    /estensione \.pdf/,
  )
  await assert.rejects(
    validateRequest({ operation: 'merge', files: [sample1, '/percorso/inesistente.pdf'], output: '/tmp/a.pdf' }),
    /non leggibile/,
  )
})

test('gli errori tornano come busta ok:false, non come eccezioni', async () => {
  const result = await runRequest({ operation: 'sconosciuta', files: [] })
  assert.deepEqual(result, {
    ok: false,
    code: 'request.unknownOperation',
    params: { name: 'sconosciuta' },
    error: 'Operazione non valida: sconosciuta',
  })
  assert.equal((await runRequest(undefined)).code, 'request.unknownOperation')
})

// ------------------------------------------ destinazione e file in ingresso ---

test('la destinazione non può essere un file in ingresso', async () => {
  const { dir, cleanup } = workspace()
  try {
    const primo = path.join(dir, 'primo.pdf')
    const secondo = path.join(dir, 'secondo.pdf')
    copyFileSync(sample1, primo)
    copyFileSync(sample2, secondo)
    const prima = readFileSync(secondo)

    // Stesso file scritto in un'altra forma: il confronto è sui percorsi risolti.
    const altraForma = path.join(dir, 'sotto', '..', 'secondo.pdf')
    const result = await runRequest({ operation: 'merge', files: [primo, secondo], output: altraForma })
    assert.deepEqual(result, {
      ok: false,
      code: 'output.overwritesInput',
      params: { path: altraForma },
      error: formatErrorMessage('output.overwritesInput', { path: altraForma }),
    })
    assert.deepEqual(readFileSync(secondo), prima, 'l ingresso resta intatto')

    await assert.rejects(validateRequest({ operation: 'rotate', files: [primo], output: primo }), (error) => {
      assert.equal(error.code, 'output.overwritesInput')
      return true
    })
    // Anche un file scelto come parametro è un ingresso.
    await assert.rejects(
      validateRequest({ operation: 'attach', files: [primo], output: secondo, params: { file: secondo } }),
      { code: 'output.overwritesInput' },
    )
    // Una destinazione diversa passa.
    await validateRequest({ operation: 'merge', files: [primo, secondo], output: path.join(dir, 'unito.pdf') })
  } finally {
    cleanup()
  }
})

test('il confronto dei percorsi segue il file system della piattaforma', () => {
  assert.equal(comparablePath('/Documenti/A.pdf', 'darwin'), comparablePath('/documenti/a.pdf', 'darwin'))
  assert.equal(comparablePath('C:\\Dati\\A.PDF', 'win32'), comparablePath('c:/dati/sotto/../a.pdf', 'win32'))
  assert.notEqual(comparablePath('/dati/A.pdf', 'linux'), comparablePath('/dati/a.pdf', 'linux'))
  // macOS può restituire i nomi in forma decomposta.
  assert.equal(comparablePath('/dati/perche\u0301.pdf', 'darwin'), comparablePath('/dati/perché.pdf', 'darwin'))

  assert.throws(() => assertNoInputOverwritten(['/dati/A.pdf'], ['/dati/a.pdf'], 'win32'), { code: 'output.overwritesInput' })
  assert.doesNotThrow(() => assertNoInputOverwritten(['/dati/A.pdf'], ['/dati/a.pdf'], 'linux'))
  assert.doesNotThrow(() => assertNoInputOverwritten(['/dati/a.pdf'], [undefined, '', 42], 'linux'))
})

test('le operazioni a cartella non sovrascrivono un ingresso, e non scrivono nulla', async () => {
  const { dir, output: sorgente, cleanup } = workspace()
  try {
    // bates: «x_bates.pdf» accanto a «x.pdf» verrebbe scritto prima di essere letto.
    const x = path.join(dir, 'x.pdf')
    const xBates = path.join(dir, 'x_bates.pdf')
    copyFileSync(sample1, x)
    copyFileSync(sample2, xBates)
    const prima = readFileSync(xBates)
    const bates = await runRequest({ operation: 'bates', files: [x, xBates], outputDir: dir, params: {} })
    assert.equal(bates.code, 'output.overwritesInput', bates.error)
    assert.equal(bates.params.path, xBates)
    assert.deepEqual(readFileSync(xBates), prima)
    assert.equal(existsSync(path.join(dir, 'x_bates_bates.pdf')), false, 'nessun file scritto a metà')

    // splitbookmarks: un segnalibro con lo stesso nome del documento.
    assert.equal((await runRequest({ operation: 'merge', files: [sample1, sample2], output: sorgente })).ok, true)
    const primo = path.join(dir, 'Primo.pdf')
    const indice = await runRequest({
      operation: 'bookmarks',
      files: [sorgente],
      output: primo,
      params: { voci: '1: Primo\n2: Secondo' },
    })
    assert.equal(indice.ok, true, indice.error)
    const split = await runRequest({ operation: 'splitbookmarks', files: [primo], outputDir: dir })
    assert.equal(split.code, 'output.overwritesInput', split.error)
    assert.equal(existsSync(path.join(dir, 'Secondo.pdf')), false, 'nessuna parte scritta')
    assert.equal((await loadOutput(primo)).getPageCount(), 2, 'l ingresso resta intatto')

    // In un'altra cartella la stessa richiesta riesce.
    const altrove = path.join(dir, 'parti')
    mkdirSync(altrove)
    assert.equal((await runRequest({ operation: 'splitbookmarks', files: [primo], outputDir: altrove })).ok, true)
  } finally {
    cleanup()
  }
})

// ------------------------------------------------------------------ merge ---

test('merge concatena le pagine nell’ordine ricevuto', async () => {
  const { output, cleanup } = workspace()
  try {
    const progress = []
    const result = await runRequest({ operation: 'merge', files: [sample1, sample2], output }, {
      onProgress: (value) => progress.push(value),
    })
    assert.equal(result.ok, true)
    assert.equal(result.pages, 2)
    assert.equal(result.sources, 2)
    assert.equal(result.pdfa, false)
    assert.equal(progress.length, 2)
    assert.equal(progress[1].total, 2)
    assert.ok(readOutput(output).startsWith('%PDF-'))
    const merged = await loadOutput(output)
    assert.equal(merged.getPageCount(), 2)
    assert.equal(merged.getTitle(), 'Documento unito')
    assert.equal(merged.catalog.get(PDFName.of('OutputIntents')), undefined, 'senza PDF/A nessun OutputIntent')
  } finally {
    cleanup()
  }
})

test('merge in PDF/A produce OutputIntent, XMP e header 1.4', async () => {
  const { output, cleanup } = workspace()
  try {
    const result = await runRequest({ operation: 'merge', files: [sample1, sample2], output, pdfa: true })
    assert.equal(result.ok, true)
    assert.equal(result.pdfa, true)
    const content = readOutput(output)
    assert.ok(content.startsWith('%PDF-1.4'))
    assert.match(content, /GTS_PDFA1/)
    assert.match(content, /pdfaid:part>1</)
    assert.match(content, /pdfaid:conformance>B</)
    assert.match(content, /sRGB IEC61966-2\.1/)
  } finally {
    cleanup()
  }
})

// ---------------------------------------------------------------- convert ---

test('convert marca sempre PDF/A anche senza richiederlo', async () => {
  const { output, cleanup } = workspace()
  try {
    const result = await runRequest({ operation: 'convert', files: [sample1], output, pdfa: false })
    assert.equal(result.ok, true)
    assert.equal(result.pdfa, true)
    const content = readOutput(output)
    assert.ok(content.startsWith('%PDF-1.4'))
    assert.match(content, /GTS_PDFA1/)
    assert.match(content, /pdfaid:part>1</)
    const converted = await loadOutput(output)
    assert.equal(converted.getPageCount(), result.pages)
    assert.ok(converted.catalog.get(PDFName.of('Metadata')), 'XMP nel catalogo')
    assert.ok(converted.context.trailerInfo.ID, 'identificatore di file nel trailer')
  } finally {
    cleanup()
  }
})

test('un file danneggiato produce un errore comprensibile', async () => {
  const { dir, output, cleanup } = workspace()
  try {
    const broken = path.join(dir, 'rotto.pdf')
    const fs = await import('node:fs/promises')
    await fs.writeFile(broken, 'non è un pdf')
    const result = await runRequest({ operation: 'convert', files: [broken], output })
    assert.equal(result.ok, false)
    assert.match(result.error, /illeggibile|Impossibile leggere/)
    assert.equal(result.code, 'pdf.corrupted')
    assert.deepEqual(result.params, { path: broken })
  } finally {
    cleanup()
  }
})

test('un PDF con l’intestazione giusta ma senza pagine leggibili è un file danneggiato', async () => {
  const { dir, output, cleanup } = workspace()
  const oggetto = (testo) => `%PDF-1.7\n1 0 obj\n${testo}\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF`
  const casi = { intestazione: '%PDF-1.7\nnon è un PDF', catalogo: oggetto('<<>>'), pagine: oggetto('<< /Type /Catalog >>') }
  try {
    for (const [nome, testo] of Object.entries(casi)) {
      const file = path.join(dir, `${nome}.pdf`)
      writeFileSync(file, testo)
      for (const operation of ['optimize', 'convert']) {
        const result = await runRequest({ operation, files: [file], output })
        assert.equal(result.code, 'pdf.corrupted', `${operation}, ${nome}: ${result.error}`)
      }
    }
  } finally {
    cleanup()
  }
})

// ----------------------------------------------------------- diagnostica ---

test('diagnostics riporta il limite di heap del processo', async () => {
  const result = await runRequest({ operation: 'diagnostics', files: [] })
  assert.equal(result.ok, true)
  assert.ok(result.heapLimitMb > 0)
  assert.ok(result.totalMemoryMb > 0)
})

// ------------------------------------------------------------------- ICC ---

test('il profilo ICC generato è strutturalmente valido', () => {
  const profile = Buffer.from(srgbIccProfile())
  assert.equal(profile.readUInt32BE(0), profile.length, 'la dimensione dichiarata coincide con quella reale')
  assert.equal(profile.subarray(36, 40).toString('latin1'), 'acsp')
  assert.equal(profile.subarray(16, 20).toString('latin1'), 'RGB ')
  assert.equal(profile.subarray(20, 24).toString('latin1'), 'XYZ ')

  const tagCount = profile.readUInt32BE(128)
  assert.equal(tagCount, 9)
  const tags = []
  for (let index = 0; index < tagCount; index++) {
    const base = 132 + index * 12
    const signature = profile.subarray(base, base + 4).toString('latin1')
    const offset = profile.readUInt32BE(base + 4)
    const size = profile.readUInt32BE(base + 8)
    assert.ok(offset + size <= profile.length, `tag ${signature} dentro il profilo`)
    tags.push(signature)
  }
  for (const required of ['desc', 'wtpt', 'rXYZ', 'gXYZ', 'bXYZ', 'rTRC', 'gTRC', 'bTRC', 'cprt']) {
    assert.ok(tags.includes(required), `tag ${required} presente`)
  }
})

test('il profilo ICC è deterministico', () => {
  assert.deepEqual(Buffer.from(srgbIccProfile()), Buffer.from(srgbIccProfile()))
})

// ------------------------------------------------------------------ XMP ---

test('l’XMP dichiara parte e conformità PDF/A e sfugge i caratteri XML', () => {
  const xmp = buildXmpMetadata({
    title: 'Titolo & <prova>',
    producer: 'PDFix',
    creator: 'PDFix',
    date: new Date('2026-08-30T10:00:00Z'),
  })
  assert.match(xmp, /<pdfaid:part>1<\/pdfaid:part>/)
  assert.match(xmp, /<pdfaid:conformance>B<\/pdfaid:conformance>/)
  assert.match(xmp, /Titolo &amp; &lt;prova&gt;/)
  assert.match(xmp, /<\?xpacket end="w"\?>$/)
  assert.equal(escapeXml(`"a"`), '&quot;a&quot;')
  assert.match(xmpDate(new Date(2026, 7, 30, 12, 0, 0)), /^2026-08-30T12:00:00[+-]\d{2}:\d{2}$/)
})

// --------------------------------------------------------------- header ---

test('la versione dell’header viene riscritta senza spostare byte', () => {
  const bytes = Buffer.from('%PDF-1.7\nresto del file')
  const patched = patchHeaderVersion(new Uint8Array(bytes), '1.4')
  assert.equal(Buffer.from(patched).toString('latin1').slice(0, 8), '%PDF-1.4')
  assert.equal(patched.length, bytes.length)
  assert.throws(() => patchHeaderVersion(new Uint8Array(Buffer.from('non un pdf')), '1.4'), /Header PDF inatteso/)
})

// ------------------------------------------------------- codici d'errore ---

test('ogni errore del motore ha codice, parametri e messaggio italiano di riserva', () => {
  const error = new EngineError('pages.outOfRange', { page: 9, count: 3 })
  assert.equal(error.message, 'Pagina 9 inesistente: il documento ha 3 pagine.')
  assert.deepEqual(failure(error), {
    ok: false,
    code: 'pages.outOfRange',
    params: { page: 9, count: 3 },
    error: 'Pagina 9 inesistente: il documento ha 3 pagine.',
  })
  // {operation} e {param} usano l'etichetta del catalogo, gli elenchi le virgole.
  assert.equal(
    formatErrorMessage('files.wrongType', { operation: 'images', operationLabel: 'Immagini in PDF', extensions: ['.jpg', '.png'] }),
    '«Immagini in PDF» accetta solo file .jpg, .png.',
  )
  assert.equal(formatErrorMessage('param.required', { param: 'pages' }), '«pages» è obbligatorio.')
  assert.equal(formatErrorMessage('codice.ignoto'), ERROR_MESSAGES.internal)
  for (const template of Object.values(ERROR_MESSAGES)) assert.equal(typeof template, 'string')
})

test('un errore senza codice diventa internal e conserva il proprio testo', () => {
  assert.deepEqual(failure(new Error('guasto della libreria')), {
    ok: false,
    code: 'internal',
    params: {},
    error: 'guasto della libreria',
  })
  assert.deepEqual(failure(new Error('')), { ok: false, code: 'internal', params: {}, error: ERROR_MESSAGES.internal })
  assert.equal(failure(undefined, 'request.inspectFailed').code, 'request.inspectFailed')
  assert.equal(failure(undefined, 'request.inspectFailed').error, ERROR_MESSAGES['request.inspectFailed'])
})

/** Operazione di prova: registra gli argomenti ricevuti. */
function probe(overrides = {}) {
  const calls = []
  const operation = {
    name: 'prova',
    label: 'Prova',
    minFiles: 0,
    maxFiles: 0,
    supportsPdfA: false,
    forcesPdfA: false,
    async run(args) {
      calls.push(args)
      return {}
    },
    ...overrides,
  }
  return { operation, calls, registry: createRegistry([operation]) }
}

test('un eccezione qualunque dentro un operazione torna come internal', async () => {
  const { registry: prova } = probe({
    run: async () => {
      throw new TypeError('x is undefined')
    },
  })
  const result = await runRequest({ operation: 'prova', files: [] }, { registry: prova })
  assert.deepEqual(result, { ok: false, code: 'internal', params: {}, error: 'x is undefined' })
})

test('la validazione porta codice e parametri, non solo il testo', async () => {
  const casi = [
    [{ operation: 'merge', files: [sample1], output: '/tmp/a.pdf' }, 'files.tooFew', { min: 2 }],
    [{ operation: 'convert', files: [sample1, sample2], output: '/tmp/a.pdf' }, 'files.tooMany', { max: 1 }],
    [{ operation: 'merge', files: [sample1, 42] }, 'files.invalidList', {}],
    [{ operation: 'merge', files: [sample1, sample2] }, 'output.missingPath', {}],
    [{ operation: 'merge', files: [sample1, sample2], output: '/tmp/a.txt' }, 'output.wrongExtension', { extensions: ['.pdf'] }],
    [{ operation: 'split', files: [sample1], params: { mode: 'pagina' } }, 'output.missingDir', {}],
    [{ operation: 'split', files: [sample1], outputDir: '/percorso/inesistente', params: { mode: 'pagina' } }, 'output.dirNotWritable', { path: '/percorso/inesistente' }],
    [{ operation: 'images', files: [sample1], output: '/tmp/a.pdf' }, 'files.wrongType', { extensions: ['.jpg', '.jpeg', '.png'] }],
    [{ operation: 'merge', files: [sample1, '/percorso/inesistente.pdf'], output: '/tmp/a.pdf' }, 'files.unreadable', { path: '/percorso/inesistente.pdf' }],
  ]
  for (const [request, code, expected] of casi) {
    const result = await runRequest(request)
    assert.equal(result.ok, false, code)
    assert.equal(result.code, code, `${code}: ${result.error}`)
    for (const [key, value] of Object.entries(expected)) assert.deepEqual(result.params[key], value, `${code}.${key}`)
    assert.equal(result.error, formatErrorMessage(code, result.params))
  }
  const tooFew = await runRequest({ operation: 'merge', files: [sample1], output: '/tmp/a.pdf' })
  assert.equal(tooFew.params.operation, 'merge')
  assert.equal(tooFew.params.operationLabel, 'Unisci PDF')
})

test('i parametri rifiutati indicano operazione e parametro', () => {
  const watermark = operationDescriptor('watermark')
  assert.throws(
    () => resolveParams(watermark, { size: 5000 }),
    (error) =>
      error.code === 'param.aboveMax' &&
      error.params.operation === 'watermark' &&
      error.params.param === 'size' &&
      error.params.paramLabel === 'Dimensione' &&
      error.params.max === 200,
  )
  assert.throws(() => resolveParams(watermark, { size: 2 }), { code: 'param.belowMin' })
  assert.throws(() => resolveParams(watermark, { size: 'tanto' }), { code: 'param.notNumber' })
  assert.throws(() => resolveParams(watermark, { text: '  ' }), { code: 'param.required' })
  assert.throws(() => resolveParams(operationDescriptor('rotate'), { angle: 45 }), { code: 'param.notAllowed' })
  const stamp = operationDescriptor('stamp')
  assert.throws(() => resolveParams(stamp, { image: '' }), { code: 'param.fileRequired' })
  assert.throws(
    () => resolveParams(stamp, { image: '/tmp/logo.gif' }),
    (error) => error.code === 'param.fileWrongType' && error.params.extensions.includes('.png'),
  )
  const signature = operationDescriptor('signature')
  assert.throws(() => resolveParams(signature, { image: '/tmp/f.png', placement: 'qui' }), {
    code: 'param.invalidPlacement',
  })
  assert.throws(() => resolveParams(signature, { image: '/tmp/f.png', placement: { page: 0 } }), {
    code: 'param.invalidPlacementPage',
  })
})

test('i parametri vengono normalizzati per tipo', () => {
  const values = resolveParams(operationDescriptor('nup'), { marginMm: '7', cornice: 1, extra: 'passa' })
  assert.equal(values.marginMm, 7)
  assert.equal(values.cornice, true)
  assert.equal(values.perFoglio, 2, 'valore predefinito del catalogo')
  assert.equal(values.extra, 'passa', 'i parametri non dichiarati passano invariati')
  // Un parametro nascosto da visibleWhen non viene validato.
  const split = resolveParams(operationDescriptor('split'), { mode: 'pagina', ranges: 42 })
  assert.equal(split.ranges, 42)
  const stamp = resolveParams(operationDescriptor('stamp'), { image: '  /tmp/logo.PNG  ' })
  assert.equal(stamp.image, '/tmp/logo.PNG')
  const metadata = resolveParams(operationDescriptor('metadata'), { title: null })
  assert.equal(metadata.title, '')
})

test('il piazzamento viene riportato dentro la pagina', () => {
  const param = { key: 'placement', label: 'Posizione', default: { page: 1, x: 0.5, y: 0.5, width: 0.3 } }
  assert.deepEqual(normalizePlacement({ page: 2.7, x: -1, y: 4, width: 9 }, param), {
    page: 2,
    x: 0,
    y: 1,
    width: 1,
  })
  assert.deepEqual(normalizePlacement({ x: 'a' }, param), { page: 1, x: 0.5, y: 0.5, width: 0.3 })
  assert.throws(() => normalizePlacement([], param), { code: 'param.invalidPlacement' })
})

// ------------------------------------------------------------- ispezione ---

test('inspect valida i file come run: numero, estensione, leggibilità', async () => {
  const { dir, cleanup } = workspace()
  try {
    const immagine = path.join(dir, 'foto.jpg')
    writeFileSync(immagine, readFileSync(path.join(fixtures, 'sample.jpg')))
    const casi = [
      [{ operation: 'sconosciuta', files: [] }, 'request.unknownOperation'],
      [{ operation: 'merge', files: [sample1, sample2] }, 'request.notInspectable'],
      [{ operation: 'formfill', files: [] }, 'files.tooFew'],
      [{ operation: 'formfill', files: [sample1, sample2] }, 'files.tooMany'],
      [{ operation: 'formfill', files: [immagine] }, 'files.wrongType'],
      [{ operation: 'formfill', files: ['/percorso/inesistente.pdf'] }, 'files.unreadable'],
      [{ operation: 'formfill', files: [sample1] }, 'form.noFields'],
    ]
    for (const [request, code] of casi) {
      const result = await inspectRequest(request)
      assert.equal(result.ok, false, code)
      assert.equal(result.code, code, `${code}: ${result.error}`)
      assert.equal(typeof result.error, 'string')
    }
    const nonIspezionabile = await inspectRequest({ operation: 'merge', files: [sample1, sample2] })
    assert.match(nonIspezionabile.error, /«Unisci PDF» non ha parametri da leggere/)
  } finally {
    cleanup()
  }
})

test('inspect non rifiuta mai la Promise, nemmeno senza richiesta', async () => {
  const result = await inspectRequest(undefined)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'request.unknownOperation')
})

// ----------------------------------------------------------------- PDF/A ---

test('pdfa arriva all operazione solo se il descrittore lo prevede', async () => {
  const scenari = [
    [{ supportsPdfA: false, forcesPdfA: false }, true, false],
    [{ supportsPdfA: true, forcesPdfA: false }, true, true],
    [{ supportsPdfA: true, forcesPdfA: false }, false, false],
    [{ supportsPdfA: true, forcesPdfA: true }, false, true],
  ]
  for (const [flags, requested, expected] of scenari) {
    const { registry: prova, calls } = probe(flags)
    const result = await runRequest({ operation: 'prova', files: [], pdfa: requested }, { registry: prova })
    assert.equal(result.ok, true)
    assert.equal(calls[0].pdfa, expected, JSON.stringify({ flags, requested }))
  }
})

test('chiedere PDF/A a un operazione che non lo supporta non cambia il risultato', async () => {
  const { output, cleanup } = workspace()
  try {
    const result = await runRequest({ operation: 'extract', files: [sample1], output, pdfa: true, params: { pages: '1' } })
    assert.equal(result.ok, true, result.error)
    assert.equal(result.pdfa, false)
    assert.doesNotMatch(readOutput(output), /GTS_PDFA1/)
  } finally {
    cleanup()
  }
})

test('il catalogo è coerente sul PDF/A: chi lo impone lo supporta', () => {
  for (const operation of OPERATIONS) {
    if (operation.forcesPdfA) assert.equal(operation.supportsPdfA, true, operation.name)
  }
  assert.equal(headerVersionFor(1), '1.4')
  assert.equal(headerVersionFor(3), undefined, 'PDF/A-3 resta su PDF 1.7')
})

// ------------------------------------------------------------- catalogo ---

test('ogni descrittore del catalogo ha il suo modulo e viceversa', () => {
  assert.equal(OPERATIONS.length, 28)
  assert.deepEqual(
    builtinOperations.map((operation) => operation.name).sort(),
    OPERATIONS.map((operation) => operation.name).sort(),
  )
  for (const operation of builtinOperations) {
    assert.equal(typeof operation.run, 'function', operation.name)
    assert.equal(operation.label, operationDescriptor(operation.name).label)
  }
})

test('describe() riporta inspect come flag, non come funzione', () => {
  const formfill = registry.describe().find((operation) => operation.name === 'formfill')
  assert.equal(formfill.inspect, true)
  assert.ok(registry.describe().every((operation) => typeof operation.inspect !== 'function'))
})

test('ogni operazione del catalogo è eseguita da almeno un test del motore', () => {
  const dir = path.dirname(fileURLToPath(import.meta.url))
  const sources = ['engine.test.mjs', 'operations.test.mjs'].map((file) => readFileSync(path.join(dir, file), 'utf8'))
  for (const { name } of OPERATIONS) {
    assert.ok(
      sources.some((source) => source.includes(`operation: '${name}'`)),
      `manca un test che esegua «${name}»`,
    )
  }
})

// ------------------------------------------------- risultati multi-file ---

test('le operazioni a cartella restituiscono tutte output, outputs e parts', async () => {
  const { dir, output: sorgente, cleanup } = workspace()
  try {
    // Quattro pagine con due segnalibri: basta a tutte e tre le operazioni.
    assert.equal((await runRequest({ operation: 'merge', files: [sample1, sample2, sample1, sample2], output: sorgente })).ok, true)
    const conIndice = path.join(dir, 'indice.pdf')
    const indice = await runRequest({
      operation: 'bookmarks',
      files: [sorgente],
      output: conIndice,
      params: { voci: '1: Primo\n3: Secondo' },
    })
    assert.equal(indice.ok, true, indice.error)

    const richieste = {
      split: { files: [conIndice], params: { mode: 'intervalli', ranges: '1-2,3-4' } },
      bates: { files: [sample1, sample2], params: {} },
      splitbookmarks: { files: [conIndice] },
    }
    assert.deepEqual(
      Object.keys(richieste).sort(),
      OPERATIONS.filter((operation) => outputModeOf(operation) === 'directory').map((operation) => operation.name).sort(),
    )

    for (const [operation, request] of Object.entries(richieste)) {
      const outputDir = path.join(dir, operation)
      mkdirSync(outputDir)
      const result = await runRequest({ operation, outputDir, ...request })
      assert.equal(result.ok, true, `${operation}: ${result.error}`)
      assert.equal(result.output, outputDir, `${operation}: output è la cartella`)
      assert.ok(Array.isArray(result.outputs), operation)
      assert.equal(result.parts, result.outputs.length, operation)
      assert.equal(result.parts, 2, operation)
      assert.deepEqual(readdirSync(outputDir).sort(), result.outputs.map((file) => path.basename(file)).sort())
      let pages = 0
      for (const file of result.outputs) {
        assert.equal(path.dirname(file), outputDir)
        pages += (await loadOutput(file)).getPageCount()
      }
      assert.equal(result.pages, pages, `${operation}: pages somma le pagine scritte`)
    }
  } finally {
    cleanup()
  }
})

test('le operazioni a file singolo non restituiscono outputs', async () => {
  const { output, cleanup } = workspace()
  try {
    const result = await runRequest({ operation: 'extract', files: [sample1], output, params: { pages: '1' } })
    assert.equal(result.ok, true, result.error)
    assert.equal(result.output, output)
    assert.equal('outputs' in result, false)
    assert.equal('parts' in result, false)
  } finally {
    cleanup()
  }
})

// ------------------------------------------------------------ documenti ---

test('gli errori di caricamento diventano codici comprensibili', async () => {
  assert.equal(describeLoadError('/a.pdf', new Error('Input document to `PDFDocument.load` is encrypted')).code, 'pdf.encrypted')
  assert.equal(describeLoadError('/a.pdf', new Error('Password incorrect')).code, 'pdf.wrongPassword')
  assert.doesNotMatch(describeLoadError('/a.pdf', new Error('Password incorrect')).message, /\/a\.pdf/)
  assert.equal(describeLoadError('/a.pdf', new Error('No PDF header found')).code, 'pdf.corrupted')
  const altro = describeLoadError('/a.pdf', new Error('boom'))
  assert.equal(altro.code, 'pdf.loadFailed')
  assert.equal(altro.message, 'Impossibile leggere /a.pdf: boom')
  await assert.rejects(loadDocument('/percorso/inesistente.pdf'), { code: 'files.unreadable' })
})

test('documentFromPages copia le pagine scelte nell ordine scelto', async () => {
  const sorgente = await PDFDocument.create()
  for (const width of [100, 200, 300]) sorgente.addPage([width, 100])
  const copia = await documentFromPages(sorgente, [2, 0], { title: 'Copia' })
  assert.deepEqual(copia.getPages().map((page) => page.getWidth()), [300, 100])
  assert.equal(copia.getTitle(), 'Copia')
  assert.equal(copia.getProducer(), 'PDFix')
})
