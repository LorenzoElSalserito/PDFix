import { describe, expect, it } from 'vitest'
import { createTranslator, dictionaries } from '../src/i18n/index.js'
import { engineErrorMessage, isFailure } from '../src/lib/errors.js'
import { ERROR_MESSAGES, EngineError, failure, formatErrorMessage } from '../../core/errors.js'

const codes = Object.keys(ERROR_MESSAGES).filter((code) => code !== 'internal')
const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort()

const it_ = createTranslator('it')
const en = createTranslator('en')

describe('dizionari degli errori del motore', () => {
  it('ogni codice del motore ha una traduzione in entrambe le lingue', () => {
    for (const code of codes) {
      expect(dictionaries.it[`errors.${code}`], code).toBeTypeOf('string')
      expect(dictionaries.en[`errors.${code}`], code).toBeTypeOf('string')
    }
  })

  it('l italiano coincide con il messaggio di riserva del motore', () => {
    for (const code of codes) expect(dictionaries.it[`errors.${code}`], code).toBe(ERROR_MESSAGES[code])
  })

  it('l inglese usa gli stessi segnaposto', () => {
    for (const code of codes) {
      expect(placeholders(dictionaries.en[`errors.${code}`]), code).toEqual(placeholders(ERROR_MESSAGES[code]))
    }
  })

  it('internal non si traduce: mostra il testo originale dell errore', () => {
    expect(dictionaries.it['errors.internal']).toBeUndefined()
    expect(dictionaries.en['errors.internal']).toBeUndefined()
  })
})

describe('engineErrorMessage', () => {
  const busta = (code, params) => failure(new EngineError(code, params))

  it('in italiano ricostruisce esattamente il messaggio del motore', () => {
    const esempi = [
      ['pages.outOfRange', { page: 99, count: 4 }],
      ['files.tooFew', { operation: 'merge', operationLabel: 'Unisci PDF', min: 2 }],
      ['files.wrongType', { operation: 'images', operationLabel: 'Immagini in PDF', extensions: ['.jpg', '.png'] }],
      ['param.aboveMax', { operation: 'watermark', param: 'size', paramLabel: 'Dimensione', max: 200 }],
      ['param.required', { operation: 'extract', param: 'pages', paramLabel: 'Pagine' }],
      ['pdf.wrongPassword', {}],
    ]
    for (const [code, params] of esempi) {
      expect(engineErrorMessage(busta(code, params), it_, 'riserva')).toBe(formatErrorMessage(code, params))
    }
  })

  it('in inglese traduce il codice, l operazione e il parametro', () => {
    expect(engineErrorMessage(busta('pages.outOfRange', { page: 9, count: 3 }), en, '')).toBe(
      'Page 9 does not exist: the document has 3 pages.',
    )
    expect(
      engineErrorMessage(busta('files.tooFew', { operation: 'merge', operationLabel: 'Unisci PDF', min: 2 }), en, ''),
    ).toBe(`“${en('operations.merge.label')}” needs at least 2 files.`)
    expect(
      engineErrorMessage(
        busta('param.required', { operation: 'extract', param: 'pages', paramLabel: 'Pagine' }),
        en,
        '',
      ),
    ).toBe(`“${en('params.pages.label')}” is required.`)
  })

  it('un parametro senza traduzione usa l etichetta arrivata dal motore', () => {
    const risultato = busta('param.notAllowed', { operation: 'formfill', param: 'campo:Nome', paramLabel: 'Nome' })
    expect(engineErrorMessage(risultato, en, '')).toBe('Value not allowed for “Nome”.')
  })

  it('codice sconosciuto o assente: mostra il testo della risposta', () => {
    expect(engineErrorMessage({ ok: false, code: 'futuro.ignoto', params: {}, error: 'Testo del motore' }, en, 'x')).toBe(
      'Testo del motore',
    )
    expect(engineErrorMessage({ ok: false, error: 'Funzionalità disattivata' }, en, 'x')).toBe('Funzionalità disattivata')
    expect(engineErrorMessage(failure(new Error('guasto della libreria')), en, 'x')).toBe('guasto della libreria')
  })

  it('senza nulla da dire usa il testo di riserva', () => {
    expect(engineErrorMessage(undefined, en, 'riserva')).toBe('riserva')
    expect(engineErrorMessage({ ok: false }, en, 'riserva')).toBe('riserva')
  })
})

describe('errori del processo principale', () => {
  const busta = (code, params) => failure(new EngineError(code, params))

  it('hanno la stessa busta del motore e si traducono', () => {
    const esempi = [
      ['engine.timeout', { seconds: 600 }, 'Processing stopped: the 600 s time limit was exceeded.'],
      ['engine.outOfMemory', { limit: 2048 }, 'Out of memory: the 2048 MB limit was exceeded. Raise it in the settings.'],
      ['engine.startFailed', {}, 'The processing engine could not be started.'],
      ['engine.crashed', { exit: 3 }, 'The processing engine stopped unexpectedly (code 3).'],
      ['files.notAllowed', { path: '/tmp/a.pdf' }, 'File not authorized: /tmp/a.pdf'],
      ['files.unsupported', { path: '/tmp/a.txt' }, 'Invalid or unsupported file: /tmp/a.txt'],
      ['preview.tooLarge', { size: 120, max: 100 }, 'Document too large for the preview (120 MB, maximum 100 MB).'],
      [
        'output.overwritesInput',
        { path: '/tmp/a.pdf' },
        'The destination would overwrite an input file: /tmp/a.pdf. Choose another name or folder.',
      ],
    ]
    for (const [code, params, inglese] of esempi) {
      expect(engineErrorMessage(busta(code, params), en, ''), code).toBe(inglese)
      expect(engineErrorMessage(busta(code, params), it_, ''), code).toBe(formatErrorMessage(code, params))
    }
  })

  it('la funzione disattivata usa l etichetta tradotta dell operazione', () => {
    const risultato = busta('request.featureDisabled', { operation: 'optimize', operationLabel: 'Ottimizza' })
    expect(engineErrorMessage(risultato, en, '')).toBe(`Feature turned off in the settings: ${en('operations.optimize.label')}.`)
  })

  it('isFailure riconosce la busta e non le risposte riuscite', () => {
    expect(isFailure(busta('files.notAllowed', { path: '/x' }))).toBe(true)
    expect(isFailure([])).toBe(false)
    expect(isFailure(new Uint8Array([1]))).toBe(false)
    expect(isFailure(null)).toBe(false)
    expect(isFailure({ ok: true })).toBe(false)
  })
})
