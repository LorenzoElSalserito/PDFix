/**
 * Test del client del motore: limite di memoria applicato davvero al processo
 * figlio, timeout, propagazione dell'avanzamento e messaggi d'errore.
 *
 * Il motore usato qui e' il sorgente `core/child.js`, non il bundle: i test non
 * dipendono da una build precedente.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { createEngineClient } from '../electron/lib/engine-client.js'
import { describeFiles, isSupportedFile } from '../electron/lib/pdf-files.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const engineEntry = path.join(here, '..', 'core', 'child.js')
const sample1 = path.join(here, 'fixtures', 'sample1.pdf')
const sample2 = path.join(here, 'fixtures', 'sample2.pdf')

function client({ memory = 1024, timeout = 30_000 } = {}) {
  return createEngineClient({
    engineEntry,
    memoryLimitMb: () => memory,
    timeoutMs: () => timeout,
  })
}

test('il limite di memoria configurato arriva al processo di elaborazione', async () => {
  const engine = client({ memory: 640 })
  try {
    const result = await engine.run({ operation: 'diagnostics', files: [] })
    assert.equal(result.ok, true)
    assert.ok(result.execArgv.includes('--max-old-space-size=640'), 'il flag V8 e passato al figlio')
    // V8 aggiunge i semi-spazi della nuova generazione al tetto richiesto:
    // si verifica l'ordine di grandezza, non l'uguaglianza esatta.
    assert.ok(result.heapLimitMb >= 600 && result.heapLimitMb <= 900, `heap dichiarato: ${result.heapLimitMb} MB`)
  } finally {
    engine.dispose()
  }
})

test('cambiare il limite cambia il processo successivo', async () => {
  let memory = 512
  const engine = createEngineClient({
    engineEntry,
    memoryLimitMb: () => memory,
    timeoutMs: () => 30_000,
  })
  try {
    const first = await engine.run({ operation: 'diagnostics', files: [] })
    memory = 2048
    const second = await engine.run({ operation: 'diagnostics', files: [] })
    assert.ok(second.heapLimitMb > first.heapLimitMb, `${first.heapLimitMb} -> ${second.heapLimitMb}`)
  } finally {
    engine.dispose()
  }
})

test('un merge reale attraversa il confine di processo', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pdfix-client-'))
  const engine = client()
  try {
    const output = path.join(dir, 'unito.pdf')
    const progress = []
    const result = await engine.run(
      { operation: 'merge', files: [sample1, sample2], output, pdfa: true },
      { onProgress: (value) => progress.push(value) },
    )
    assert.equal(result.ok, true)
    assert.equal(result.pages, 2)
    assert.equal(progress.length, 2)
    assert.equal(engine.activeCount, 0, 'il processo figlio viene chiuso')
  } finally {
    engine.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('il timeout interrompe una elaborazione troppo lunga', async () => {
  const engine = createEngineClient({
    engineEntry,
    memoryLimitMb: () => 512,
    timeoutMs: () => 1,
  })
  try {
    const result = await engine.run({ operation: 'diagnostics', files: [] })
    assert.deepEqual(result, {
      ok: false,
      code: 'engine.timeout',
      params: { seconds: 0 },
      error: 'Elaborazione interrotta: superato il timeout di 0 s.',
    })
  } finally {
    engine.dispose()
  }
})

/** Motore finto: uno script che fa solo ciò che serve al caso. */
function fakeEngine(source) {
  const dir = mkdtempSync(path.join(tmpdir(), 'pdfix-finto-'))
  const entry = path.join(dir, 'motore.cjs')
  writeFileSync(entry, source)
  return { entry, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

test('la memoria esaurita torna con codice e limite', async () => {
  const fake = fakeEngine(
    "process.stderr.write('FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory\\n')\n" +
      'process.exit(134)\n',
  )
  const engine = createEngineClient({ engineEntry: fake.entry, memoryLimitMb: () => 300, timeoutMs: () => 10_000 })
  try {
    const result = await engine.run({ operation: 'diagnostics', files: [] })
    assert.equal(result.code, 'engine.outOfMemory')
    assert.deepEqual(result.params, { limit: 300 })
    assert.match(result.error, /limite di 300 MB/)
  } finally {
    engine.dispose()
    fake.cleanup()
  }
})

test('un motore che cade in silenzio riporta il codice d uscita', async () => {
  const fake = fakeEngine('process.exit(3)\n')
  const engine = createEngineClient({ engineEntry: fake.entry, memoryLimitMb: () => 256, timeoutMs: () => 10_000 })
  try {
    const result = await engine.run({ operation: 'diagnostics', files: [] })
    assert.deepEqual(result, {
      ok: false,
      code: 'engine.crashed',
      params: { exit: 3 },
      error: 'Motore terminato in modo anomalo (codice 3).',
    })
  } finally {
    engine.dispose()
    fake.cleanup()
  }
})

test('un motore inesistente non fa cadere l applicazione', async () => {
  const engine = createEngineClient({
    engineEntry: path.join(here, 'motore-che-non-esiste.js'),
    memoryLimitMb: () => 512,
    timeoutMs: () => 10_000,
  })
  try {
    const result = await engine.run({ operation: 'diagnostics', files: [] })
    assert.equal(result.ok, false)
    // L'eccezione di Node non ha traduzione: resta il suo testo, non la riga
    // con la versione di Node che chiude lo stderr.
    assert.equal(result.code, 'internal')
    assert.match(result.error, /Cannot find module/)
  } finally {
    engine.dispose()
  }
})

test('solo i file con la firma giusta vengono accettati', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pdfix-files-'))
  try {
    const fake = path.join(dir, 'falso.pdf')
    writeFileSync(fake, 'PK non sono un pdf')
    assert.equal(isSupportedFile(sample1), true)
    assert.equal(isSupportedFile(fake), false)
    assert.equal(isSupportedFile(path.join(dir, 'assente.pdf')), false)
    assert.equal(isSupportedFile(path.join(dir, 'documento.txt')), false)

    const described = describeFiles([sample1, sample2])
    assert.deepEqual(described.map((file) => file.name), ['sample1.pdf', 'sample2.pdf'])
    assert.ok(described[0].size > 0)
    assert.throws(() => describeFiles([fake]), /non valido o non supportato/)
    assert.throws(() => describeFiles([fake]), { code: 'files.unsupported', params: { path: fake } })

    const immagine = path.join(here, 'fixtures', 'sample.jpg')
    const travestita = path.join(dir, 'travestita.pdf')
    writeFileSync(travestita, readFileSync(immagine))
    assert.equal(isSupportedFile(travestita), false, 'una immagine con estensione .pdf non e un PDF')
    assert.deepEqual(describeFiles([immagine, sample1]).map((file) => file.kind), ['immagine', 'pdf'])
    assert.throws(() => describeFiles('non un array'), { code: 'files.invalidList' })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
