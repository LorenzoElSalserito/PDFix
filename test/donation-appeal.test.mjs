/**
 * Test dell'invito mensile a donare (docs/studi/DONAZIONI.md §6): decisione,
 * contatore locale delle elaborazioni, stato interno nelle preferenze e
 * indirizzo PayPal costruito nel main.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import {
  UPCOMING_FEATURE,
  answerAppeal,
  countProcessed,
  defaultDonationAppeal,
  donationAppealDecision,
  monthKey,
  normalizeDonationAppeal,
  previousMonthKey,
  processedSummary,
} from '../electron/lib/donation-appeal.js'
import {
  DONATION_AMOUNTS,
  DONATION_URL,
  SUGGESTED_AMOUNT,
  donationUrl,
} from '../electron/lib/donation.js'
import { defaultSettings, normalizeSettings, rendererPatch, rendererValues } from '../electron/lib/settings-schema.js'
import { createSettingsStore } from '../electron/lib/settings.js'
import { ERROR_MESSAGES } from '../core/errors.js'
import { OPERATIONS } from '../core/catalog.js'

/** Data nel fuso locale: il mese dell'invito è quello del calendario dell'utente. */
const at = (year, month, day = 15, hour = 12) => new Date(year, month - 1, day, hour)

function workspace() {
  const dir = mkdtempSync(path.join(tmpdir(), 'pdfix-appeal-'))
  return { file: path.join(dir, 'settings.json'), cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

// ------------------------------------------------------------ decisione -----

test('il mese è YYYY-MM nel fuso locale, con gli zeri iniziali', () => {
  assert.equal(monthKey(at(2027, 1, 1, 0)), '2027-01')
  assert.equal(monthKey(at(2026, 9)), '2026-09')
  assert.equal(monthKey(at(2026, 12, 31, 23)), '2026-12')
  assert.equal(previousMonthKey(at(2027, 1)), '2026-12', 'gennaio porta a dicembre dell’anno prima')
  assert.equal(previousMonthKey(at(2026, 10, 31)), '2026-09')
})

test('primo avvio: nessun invito, si registra il mese corrente', () => {
  assert.deepEqual(donationAppealDecision(null, at(2026, 12, 7)), { show: false, record: '2026-12' })
})

test('stesso mese: nessun invito e registro invariato', () => {
  assert.deepEqual(donationAppealDecision('2026-12', at(2026, 12, 31, 23)), { show: false, record: null })
})

test('mese nuovo: l’invito compare e il mese si registra', () => {
  assert.deepEqual(donationAppealDecision('2026-11', at(2026, 12, 1, 0)), { show: true, record: '2026-12' })
  assert.deepEqual(donationAppealDecision('2026-03', at(2026, 12)), { show: true, record: '2026-12' }, 'anche dopo mesi di pausa')
})

test('cambio d’anno: da dicembre a gennaio è un mese nuovo', () => {
  assert.deepEqual(donationAppealDecision('2026-12', at(2027, 1, 1, 0)), { show: true, record: '2027-01' })
})

test('orologio indietro: nessun invito e il registro non cambia', () => {
  assert.deepEqual(donationAppealDecision('2027-01', at(2026, 12)), { show: false, record: null })
  assert.deepEqual(donationAppealDecision('2027-01', at(2025, 6)), { show: false, record: null })
})

test('gli zeri iniziali tengono l’ordine: settembre viene prima di ottobre', () => {
  assert.deepEqual(donationAppealDecision('2026-09', at(2026, 10)), { show: true, record: '2026-10' })
  assert.deepEqual(donationAppealDecision('2026-10', at(2026, 9)), { show: false, record: null })
})

test('un registro illeggibile vale come primo avvio, mai come invito', () => {
  for (const broken of ['2026-1', '26-12', '2026-13', 42, {}, '']) {
    assert.deepEqual(donationAppealDecision(broken, at(2026, 12)), { show: false, record: '2026-12' }, String(broken))
  }
})

// ------------------------------------------------------------ contatore -----

test('il contatore somma le elaborazioni del mese e da sempre', () => {
  let state = defaultDonationAppeal()
  state = countProcessed(state, at(2026, 11, 3))
  state = countProcessed(state, at(2026, 11, 20))
  assert.equal(state.processedMonth, '2026-11')
  assert.equal(state.processedMonthCount, 2)
  assert.equal(state.processedTotal, 2)

  state = countProcessed(state, at(2026, 12, 2))
  assert.equal(state.processedMonth, '2026-12')
  assert.equal(state.processedMonthCount, 1)
  assert.equal(state.previousMonth, '2026-11')
  assert.equal(state.previousMonthCount, 2)
  assert.equal(state.processedTotal, 3)
})

test('l’invito parla del mese appena concluso, oppure del totale', () => {
  let state = defaultDonationAppeal()
  assert.deepEqual(processedSummary(state, at(2026, 12)), { month: 0, total: 0 }, 'senza elaborazioni: zero, mai una stima')

  state = countProcessed(state, at(2026, 11, 10))
  state = countProcessed(state, at(2026, 11, 11))
  assert.deepEqual(processedSummary(state, at(2026, 12, 1)), { month: 2, total: 2 }, 'novembre visto da dicembre')

  // Primo lavoro di dicembre prima che l'invito compaia: novembre resta leggibile.
  state = countProcessed(state, at(2026, 12, 1))
  assert.deepEqual(processedSummary(state, at(2026, 12, 1)), { month: 2, total: 3 })

  // Un mese di pausa: il mese precedente è vuoto, resta il totale.
  assert.deepEqual(processedSummary(state, at(2027, 2)), { month: 0, total: 3 })
  // Cambio d'anno.
  assert.deepEqual(processedSummary(state, at(2027, 1)), { month: 1, total: 3 })
})

test('valori sporchi nel file diventano zero, non numeri inventati', () => {
  const normalized = normalizeDonationAppeal({
    lastMonth: '2026-1',
    processedMonth: '2026-12',
    processedMonthCount: -3,
    previousMonth: 7,
    previousMonthCount: 'tanti',
    processedTotal: 2.5,
  })
  assert.deepEqual(normalized, { ...defaultDonationAppeal(), processedMonth: '2026-12' })
  assert.deepEqual(normalizeDonationAppeal(null), defaultDonationAppeal())
})

// ------------------------------------------------------ preferenze e IPC -----

test('lo stato dell’invito è interno: il renderer non lo vede né lo riscrive', () => {
  assert.deepEqual(defaultSettings().donationAppeal, defaultDonationAppeal())
  assert.deepEqual(
    rendererPatch({ theme: 'scuro', donationAppeal: { lastMonth: '1999-01' }, lastFolder: '/x' }),
    { theme: 'scuro' },
  )
  assert.equal('donationAppeal' in rendererValues(defaultSettings()), false)
  assert.equal(rendererValues(defaultSettings()).theme, defaultSettings().theme)
  assert.deepEqual(normalizeSettings({ donationAppeal: { lastMonth: '2026-12' } }).donationAppeal.lastMonth, '2026-12')
})

test('lo store conserva l’invito fra gli avvii e anche dopo «Ripristina predefiniti»', () => {
  const { file, cleanup } = workspace()
  try {
    const store = createSettingsStore({ filePath: file })
    store.updateDonationAppeal((state) => countProcessed({ ...state, lastMonth: '2026-11' }, at(2026, 11)))
    store.set(rendererPatch({ ...store.all(), donationAppeal: defaultDonationAppeal(), zoomPercent: 125 }))
    assert.equal(store.all().donationAppeal.lastMonth, '2026-11', 'il renderer non lo azzera')

    store.reset()
    assert.equal(store.all().zoomPercent, defaultSettings().zoomPercent)
    assert.equal(store.all().donationAppeal.lastMonth, '2026-11', 'il ripristino non lo tocca')
    assert.equal(store.all().donationAppeal.processedTotal, 1)

    const reopened = createSettingsStore({ filePath: file })
    assert.equal(reopened.all().donationAppeal.lastMonth, '2026-11')
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).donationAppeal.processedTotal, 1)
  } finally {
    cleanup()
  }
})

test('app:appeal registra il primo avvio, mostra il mese dopo, poi tace', () => {
  const { file, cleanup } = workspace()
  try {
    const settings = createSettingsStore({ filePath: file })
    const ask = (now, allowed = true) => answerAppeal({ settings, now, allowed, features: 26 })

    assert.equal(ask(at(2026, 12, 7)).show, false, 'primo avvio')
    assert.equal(settings.all().donationAppeal.lastMonth, '2026-12')
    assert.equal(ask(at(2026, 12, 28)).show, false, 'stesso mese')

    settings.updateDonationAppeal((state) => countProcessed(state, at(2026, 12, 20)))
    const january = ask(at(2027, 1, 2))
    assert.deepEqual(january, { show: true, processed: { month: 1, total: 1 }, upcoming: UPCOMING_FEATURE, features: 26 })
    assert.equal(settings.all().donationAppeal.lastMonth, '2027-01', 'registrato quando compare')
    assert.equal(ask(at(2027, 1, 2)).show, false, 'un renderer ricaricato non lo fa ricomparire')
    assert.equal(ask(at(2026, 12, 31)).show, false, 'orologio indietro')
    assert.equal(settings.all().donationAppeal.lastMonth, '2027-01')
  } finally {
    cleanup()
  }
})

test('sotto automazione senza permesso l’invito non compare e nulla si registra', () => {
  const { file, cleanup } = workspace()
  try {
    const settings = createSettingsStore({ filePath: file })
    settings.updateDonationAppeal((state) => ({ ...state, lastMonth: '2026-01' }))
    const answer = answerAppeal({ settings, now: at(2026, 12), allowed: false, features: 26 })
    assert.equal(answer.show, false)
    assert.equal(settings.all().donationAppeal.lastMonth, '2026-01')
  } finally {
    cleanup()
  }
})

test('il numero di funzioni viene dal catalogo e la riga «in arrivo» da una costante', () => {
  const visible = OPERATIONS.filter((operation) => !operation.hidden).length
  assert.ok(visible >= 20, `funzioni visibili: ${visible}`)
  assert.equal(typeof UPCOMING_FEATURE, 'string')
  assert.ok(UPCOMING_FEATURE.length > 0)
})

// --------------------------------------------------------------- PayPal -----

test('ogni importo ammesso apre PayPal.Me con importo e valuta', () => {
  assert.deepEqual(DONATION_AMOUNTS, [5, 10, 25, 50])
  assert.equal(SUGGESTED_AMOUNT, 10)
  assert.equal(donationUrl(10), `${DONATION_URL}/10EUR`)
  for (const amount of DONATION_AMOUNTS) {
    assert.match(donationUrl(amount), new RegExp(`^https://www\\.paypal\\.com/paypalme/[^/]+/${amount}EUR$`))
  }
})

test('senza importo si apre la pagina di sempre; un importo diverso è rifiutato', () => {
  assert.equal(donationUrl(), DONATION_URL)
  assert.equal(donationUrl(null), DONATION_URL)
  for (const refused of [7, 0, -10, 10.5, '10', '10EUR', 'https://esempio.test', {}, [10], NaN]) {
    assert.equal(donationUrl(refused), null, String(refused))
  }
  assert.ok(ERROR_MESSAGES['request.invalidAmount'], 'il rifiuto ha un codice tradotto')
})
