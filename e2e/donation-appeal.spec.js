/**
 * Invito mensile a donare (docs/studi/DONAZIONI.md §6).
 *
 * Sotto automazione l'invito non compare mai: questi test lo abilitano con
 * `PDFIX_E2E_APPEAL=1` e spostano l'orologio con `PDFIX_E2E_NOW`. Le
 * preferenze vivono in una cartella condivisa fra gli avvii, come quelle vere.
 */

import { expect, test } from '@playwright/test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { addFiles, launchApp } from './helpers.js'

// Metà mese, mezzogiorno, ora locale: nessun fuso sposta il giorno di mese.
const NOVEMBER = '2026-11-15T12:00:00'
const DECEMBER = '2026-12-15T12:00:00'
const JANUARY = '2027-01-10T12:00:00'

const PAYPAL = 'https://www.paypal.com/paypalme/lorenzodemarco92'

let dataDir
test.beforeEach(() => {
  dataDir = mkdtempSync(path.join(tmpdir(), 'pdfix-e2e-appeal-'))
})
test.afterEach(() => {
  rmSync(dataDir, { recursive: true, force: true })
})

/** Avvio con l'invito abilitato, alla data indicata, sulle preferenze condivise. */
function launchAt(now, options = {}) {
  return launchApp({
    userDataDir: dataDir,
    ...options,
    env: { PDFIX_E2E_APPEAL: '1', PDFIX_E2E_NOW: now, ...(options.env ?? {}) },
  })
}

/** Stato interno dell'invito, come l'ha scritto il main. */
function storedAppeal() {
  try {
    return JSON.parse(readFileSync(path.join(dataDir, 'settings.json'), 'utf8')).donationAppeal
  } catch {
    return null // il main non ha ancora scritto nulla
  }
}

/**
 * L'invito è una risposta asincrona al montaggio: per dire che *non* compare si
 * aspetta che il main abbia risposto, cioè che il mese sia registrato.
 */
async function expectNoAppeal(page, month) {
  await expect.poll(() => storedAppeal()?.lastMonth, { timeout: 15_000 }).toBe(month)
  await page.waitForTimeout(300)
  await expect(page.getByTestId('donation-appeal')).toHaveCount(0)
}

/** Primo avvio: si aspetta che il main registri il mese, poi si chiude. */
async function firstLaunch(now, month) {
  const session = await launchAt(now)
  try {
    await expectNoAppeal(session.page, month)
  } finally {
    await session.close()
  }
}

/** Si intercetta l'apertura esterna: il test legge l'indirizzo, il browser resta chiuso. */
async function captureExternal(app) {
  await app.evaluate(({ shell }) => {
    globalThis.__aperti = []
    shell.openExternal = async (url) => {
      globalThis.__aperti.push(url)
    }
  })
  return () => app.evaluate(() => globalThis.__aperti)
}

test('primo avvio e riavvio nello stesso mese: nessun invito', async () => {
  const first = await launchAt(NOVEMBER)
  try {
    await expect(first.page.getByTestId('uploader')).toBeVisible()
    await expectNoAppeal(first.page, '2026-11')
  } finally {
    await first.close()
  }

  const again = await launchAt('2026-11-29T18:00:00')
  try {
    await expectNoAppeal(again.page, '2026-11')
  } finally {
    await again.close()
  }
})

test('il mese dopo compare dopo lo splash; un’elaborazione reale fa salire il contatore', async () => {
  // Novembre: primo avvio e un'unione vera, contata nelle preferenze locali.
  const november = await launchAt(NOVEMBER)
  try {
    const { page } = november
    await expectNoAppeal(page, '2026-11')
    await addFiles(page)
    await page.getByTestId('action-merge').click()
    await expect(page.getByTestId('status-success')).toBeVisible()
    await expect.poll(() => storedAppeal().processedTotal).toBe(1)
    expect(storedAppeal().processedMonth).toBe('2026-11')
    // La diagnostica non è un'elaborazione dell'utente.
    await page.evaluate(() => window.pdfix.diagnostics())
    expect(storedAppeal().processedTotal).toBe(1)
  } finally {
    await november.close()
  }

  // Dicembre, con lo splash vero accorciato: l'invito arriva a finestra visibile.
  const december = await launchAt(DECEMBER, { splashMs: 800 })
  try {
    const { app, page } = december
    const appeal = page.getByTestId('donation-appeal')
    await expect(appeal).toBeVisible()
    const windows = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((window) => ({ url: window.webContents.getURL(), visible: window.isVisible() })),
    )
    expect(windows.some((window) => window.url.includes('splash.html')), 'lo splash è chiuso').toBe(false)
    expect(windows.every((window) => window.visible)).toBe(true)

    await expect(page.getByRole('dialog', { name: 'PDFix vive grazie a chi lo usa' })).toBeVisible()
    await expect(page.getByTestId('appeal-processed')).toContainText(
      'Il mese scorso PDFix ha portato a termine un’elaborazione per te.',
    )
    // Il numero di funzioni viene dal catalogo.
    await expect(page.getByTestId('appeal-message')).toContainText(/\d+ funzioni per i tuoi PDF/)
    await expect(page.getByTestId('appeal-amount-10')).toBeFocused()
    expect(storedAppeal().lastMonth).toBe('2026-12')
  } finally {
    await december.close()
  }
})

test('10 € apre PayPal con l’importo; un importo non ammesso è rifiutato', async () => {
  await firstLaunch(NOVEMBER, '2026-11')

  const session = await launchAt(DECEMBER)
  try {
    const { app, page } = session
    const opened = await captureExternal(app)
    await expect(page.getByTestId('donation-appeal')).toBeVisible()

    await page.getByTestId('appeal-amount-10').click()
    await expect(page.getByTestId('appeal-thanks')).toContainText('Grazie, davvero.')
    await expect(page.getByTestId('appeal-thanks-close')).toBeFocused()
    expect(await opened()).toEqual([`${PAYPAL}/10EUR`])

    // Il renderer non sceglie l'indirizzo né importi diversi da quelli proposti.
    const refused = await page.evaluate(() => window.pdfix.donate(7))
    expect(refused).toMatchObject({ ok: false, code: 'request.invalidAmount' })
    const forged = await page.evaluate(() => window.pdfix.donate('https://esempio.test'))
    expect(forged).toMatchObject({ ok: false, code: 'request.invalidAmount' })
    expect(await opened()).toEqual([`${PAYPAL}/10EUR`])

    await page.getByTestId('appeal-thanks-close').click()
    await expect(page.getByTestId('donation-appeal')).toHaveCount(0)
  } finally {
    await session.close()
  }
})

test('chiusura brusca e riavvio nello stesso mese: l’invito non torna', async () => {
  await firstLaunch(NOVEMBER, '2026-11')

  const shown = await launchAt(DECEMBER)
  await expect(shown.page.getByTestId('donation-appeal')).toBeVisible()
  // Come un crash: nessuna chiusura ordinata, il mese era già registrato.
  shown.app.process().kill('SIGKILL')
  await shown.app.close().catch(() => {})
  expect(storedAppeal().lastMonth).toBe('2026-12')

  const again = await launchAt('2026-12-20T09:00:00')
  try {
    await expectNoAppeal(again.page, '2026-12')
  } finally {
    await again.close()
  }
})

test('Esc chiude l’invito e il focus torna all’interfaccia', async () => {
  await firstLaunch(NOVEMBER, '2026-11')

  const session = await launchAt(DECEMBER)
  try {
    const { page } = session
    await expect(page.getByTestId('donation-appeal')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('donation-appeal')).toHaveCount(0)

    // Il focus non resta in un dialogo sparito: Tab raggiunge l'interfaccia.
    await page.keyboard.press('Tab')
    const focused = await page.evaluate(() => {
      const active = document.activeElement
      return { inApp: Boolean(active && active !== document.body && document.getElementById('app')?.contains(active)) }
    })
    expect(focused.inApp).toBe(true)
    // E le scorciatoie tornano a funzionare.
    await page.keyboard.press('Control+,')
    await expect(page.getByTestId('settings-dialog')).toBeVisible()
  } finally {
    await session.close()
  }
})

test('in inglese, con il cambio d’anno', async () => {
  const first = await launchAt(DECEMBER)
  try {
    await expectNoAppeal(first.page, '2026-12')
    await first.page.getByTestId('language-select').selectOption('en')
    await expect(first.page.getByText('Merge, edit and convert PDFs')).toBeVisible()
  } finally {
    await first.close()
  }

  const session = await launchAt(JANUARY)
  try {
    const { page } = session
    await expect(page.getByRole('dialog', { name: 'PDFix lives thanks to the people who use it' })).toBeVisible()
    await expect(page.getByTestId('appeal-generic')).toContainText('If PDFix has helped you even once')
    await expect(page.getByTestId('appeal-amount-10')).toContainText('€10')
    await expect(page.getByTestId('appeal-amount-10')).toContainText('Suggested')
    await expect(page.getByTestId('appeal-not-now')).toHaveText('Not now')
    await expect(page.getByTestId('appeal-note')).toContainText('PDFix works exactly the same')
    await page.getByTestId('appeal-not-now').click()
    await expect(page.getByTestId('donation-appeal')).toHaveCount(0)
    expect(storedAppeal().lastMonth).toBe('2027-01')
  } finally {
    // `close()` verifica anche che la CSP non abbia bloccato nulla.
    await session.close()
  }
})

test('senza PDFIX_E2E_APPEAL l’automazione non vede mai l’invito', async () => {
  await firstLaunch(NOVEMBER, '2026-11')

  const session = await launchApp({ userDataDir: dataDir, env: { PDFIX_E2E_NOW: JANUARY } })
  try {
    await expect(session.page.getByTestId('uploader')).toBeVisible()
    await session.page.waitForTimeout(800)
    await expect(session.page.getByTestId('donation-appeal')).toHaveCount(0)
    expect(storedAppeal().lastMonth).toBe('2026-11')
  } finally {
    await session.close()
  }
})
