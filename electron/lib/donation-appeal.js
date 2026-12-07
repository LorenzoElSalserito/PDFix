/**
 * Invito mensile a sostenere PDFix (docs/studi/DONAZIONI.md).
 *
 * Solo regole, nessuna dipendenza da Electron: la decisione, il registro del
 * mese e il contatore delle elaborazioni si verificano con `node --test`.
 * Il canale `app:appeal` e l'incremento in `pdf:run` li usano così come sono.
 */

/**
 * Prossima funzione importante, mostrata nell'invito come «in arrivo».
 * È una chiave (`appeal.upcoming.<chiave>` nei dizionari), non un testo:
 * va aggiornata a ogni rilascio con una voce reale della roadmap (PLAN.md).
 */
export const UPCOMING_FEATURE = 'ocr'

/** Mese di calendario nel fuso locale, `YYYY-MM` con zeri iniziali. */
export function monthKey(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return `${String(date.getFullYear()).padStart(4, '0')}-${month}`
}

/** Mese che precede `date`, `YYYY-MM`: gennaio porta a dicembre dell'anno prima. */
export function previousMonthKey(date) {
  return monthKey(new Date(date.getFullYear(), date.getMonth() - 1, 1))
}

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

/** Un valore letto dal file è un mese valido? Un file ritoccato a mano non deve rompere la regola. */
export function isMonthKey(value) {
  return typeof value === 'string' && MONTH_PATTERN.test(value)
}

/**
 * Decide se mostrare l'invito.
 *
 * Il confronto fra stringhe `YYYY-MM` basta: lunghezza fissa, campi ordinati.
 *
 * @param {string|null} lastMonth mese dell'ultimo invito, 'YYYY-MM', o null
 * @param {Date} now
 * @returns {{show: boolean, record: string|null}} se mostrare e quale mese registrare
 */
export function donationAppealDecision(lastMonth, now) {
  const current = monthKey(now)
  // Primo avvio (o registro illeggibile): chi ha appena installato deve poter provare l'app.
  if (!isMonthKey(lastMonth)) return { show: false, record: current }
  if (current > lastMonth) return { show: true, record: current }
  // Stesso mese, oppure orologio indietro: nulla, e il registro non si tocca.
  return { show: false, record: null }
}

/** Stato interno predefinito: nessun invito registrato, nessuna elaborazione. */
export function defaultDonationAppeal() {
  return {
    lastMonth: null,
    processedMonth: null,
    processedMonthCount: 0,
    previousMonth: null,
    previousMonthCount: 0,
    processedTotal: 0,
  }
}

const count = (value) => {
  const numeric = Number(value)
  return Number.isSafeInteger(numeric) && numeric > 0 ? numeric : 0
}

const month = (value) => (isMonthKey(value) ? value : null)

/** Riporta a uno stato valido ciò che arriva dal file delle preferenze. */
export function normalizeDonationAppeal(input) {
  const source = input && typeof input === 'object' ? input : {}
  return {
    lastMonth: month(source.lastMonth),
    processedMonth: month(source.processedMonth),
    processedMonthCount: count(source.processedMonthCount),
    previousMonth: month(source.previousMonth),
    previousMonthCount: count(source.previousMonthCount),
    processedTotal: count(source.processedTotal),
  }
}

/**
 * Conta un'elaborazione riuscita. Si tengono solo il mese in corso e quello
 * prima: l'invito compare all'inizio di un mese e parla di quello appena finito.
 *
 * @param {object} state stato normalizzato
 * @param {Date} now
 * @returns {object} nuovo stato
 */
export function countProcessed(state, now) {
  const current = monthKey(now)
  const next = { ...normalizeDonationAppeal(state) }
  if (next.processedMonth !== current) {
    if (next.processedMonth !== null && next.processedMonth < current) {
      next.previousMonth = next.processedMonth
      next.previousMonthCount = next.processedMonthCount
    }
    next.processedMonth = current
    next.processedMonthCount = 0
  }
  next.processedMonthCount += 1
  next.processedTotal += 1
  return next
}

/**
 * Elaborazioni da mostrare nell'invito: quelle del mese appena concluso e
 * quelle da sempre. Nessuna stima: se il mese precedente non è registrato, vale 0.
 *
 * @returns {{month: number, total: number}}
 */
export function processedSummary(state, now) {
  const normalized = normalizeDonationAppeal(state)
  const previous = previousMonthKey(now)
  let lastMonthCount = 0
  if (normalized.processedMonth === previous) lastMonthCount = normalized.processedMonthCount
  else if (normalized.previousMonth === previous) lastMonthCount = normalized.previousMonthCount
  return { month: lastMonthCount, total: normalized.processedTotal }
}

/**
 * Risposta del canale `app:appeal`: decide, registra il mese se serve e
 * restituisce ciò che l'invito mostra. Il mese si registra qui, quando l'invito
 * sta per comparire: una chiusura brusca non lo fa tornare nello stesso mese.
 *
 * @param {object} options
 * @param {{all: () => object, updateDonationAppeal: (update: (state: object) => object) => object}} options.settings
 * @param {Date} options.now
 * @param {boolean} options.allowed false sotto automazione senza `PDFIX_E2E_APPEAL`
 * @param {number} options.features funzioni visibili del catalogo
 * @returns {{show: boolean, processed: {month: number, total: number}, upcoming: string, features: number}}
 */
export function answerAppeal({ settings, now, allowed, features }) {
  const state = normalizeDonationAppeal(settings.all().donationAppeal)
  const answer = (show) => ({ show, processed: processedSummary(state, now), upcoming: UPCOMING_FEATURE, features })
  if (!allowed) return answer(false)

  const { show, record } = donationAppealDecision(state.lastMonth, now)
  if (record) settings.updateDonationAppeal((current) => ({ ...current, lastMonth: record }))
  return answer(show)
}
