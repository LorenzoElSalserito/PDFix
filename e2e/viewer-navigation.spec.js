/**
 * Visualizzatore, Sprint 9B prima metà (storie V.7–V.10) sull'applicazione vera.
 *
 * Password: un documento cifrato con l'operazione `protect` chiede la
 * password nel visualizzatore; una errata lo dice, quella giusta lo apre,
 * Annulla chiude senza lasciare handle. Miniature: clic e tastiera portano
 * alla pagina; su 1000 pagine se ne montano poche. Indice: un PDF prodotto
 * dall'operazione `bookmarks` mostra la scheda e l'albero, che navigano.
 * Ricerca: Ctrl+F, contatore, successivo/precedente, opzioni, evidenziazione;
 * un PDF di sole immagini dice che non c'è testo. In inglese e a 800×600.
 *
 * I documenti si costruiscono qui con pdf-lib o con il motore: nessun PDF
 * binario nuovo nel repository. Ogni `close()` verifica anche la CSP.
 */

import { expect, test } from '@playwright/test'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { addFiles, fixtures, launchApp } from './helpers.js'

const PASSWORD = 'segreta-9B'

/** Pagine A4 con «Pagina N» in Helvetica; la prima dice anche «PDFix ricerca». */
async function buildTextPdf(dir, { pages = 6, name = 'testo.pdf', size = [595.28, 841.89] } = {}) {
  const { PDFDocument, StandardFonts } = await import('@cantoo/pdf-lib')
  const document = await PDFDocument.create()
  const font = await document.embedFont(StandardFonts.Helvetica)
  for (let index = 0; index < pages; index++) {
    const page = document.addPage(size)
    page.drawText(`Pagina ${index + 1}`, { x: 40, y: size[1] - 80, size: 18, font })
    if (index === 0) page.drawText('PDFix ricerca: paginazione', { x: 40, y: size[1] - 120, size: 14, font })
  }
  const output = path.join(dir, name)
  writeFileSync(output, await document.save())
  return output
}

/** Due pagine fatte solo di un'immagine: nessun testo da cercare. */
async function buildImagePdf(dir) {
  const { PDFDocument } = await import('@cantoo/pdf-lib')
  const document = await PDFDocument.create()
  const image = await document.embedPng(readFileSync(fixtures.png))
  for (let index = 0; index < 2; index++) {
    const page = document.addPage([595.28, 841.89])
    page.drawImage(image, { x: 60, y: 300, width: 400, height: 400 })
  }
  const output = path.join(dir, 'scansione.pdf')
  writeFileSync(output, await document.save())
  return output
}

/** Documento cifrato con l'operazione `protect` del motore. */
async function buildProtectedPdf(dir, source) {
  const { runRequest } = await import('../core/engine.js')
  const output = path.join(dir, 'riservato.pdf')
  const result = await runRequest({ operation: 'protect', files: [source], output, params: { userPassword: PASSWORD, ownerPassword: '' } })
  if (!result.ok) throw new Error(`protezione fallita: ${result.error}`)
  return output
}

/** Segnalibri scritti dall'operazione `bookmarks` del motore. */
async function buildBookmarkedPdf(dir, source) {
  const { runRequest } = await import('../core/engine.js')
  const output = path.join(dir, 'segnalibri.pdf')
  const result = await runRequest({
    operation: 'bookmarks',
    files: [source],
    output,
    params: { voci: '1: Introduzione\n3: Capitolo primo\n5: Capitolo secondo', apri: true },
  })
  if (!result.ok) throw new Error(`segnalibri falliti: ${result.error}`)
  return output
}

async function waitForFirstPage(page) {
  const dialog = page.getByTestId('viewer-dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.page[data-page-number="1"] canvas')).toBeAttached({ timeout: 30_000 })
  await expect(page.getByTestId('viewer-page-input')).toBeEnabled()
  return dialog
}

async function openViewer(page) {
  await addFiles(page)
  await page.getByTestId('view-file').first().click()
  return waitForFirstPage(page)
}

/** Tutti i file sotto `dir`, per cercarvi tracce della password. */
function filesUnder(dir) {
  return readdirSync(dir, { recursive: true })
    .map((name) => path.join(dir, name))
    .filter((file) => statSync(file).isFile())
}

const setWindowSize = (app, width, height) =>
  app.evaluate(
    ({ BrowserWindow }, size) => {
      const window = BrowserWindow.getAllWindows().find((candidate) => !candidate.webContents.getURL().includes('splash'))
      window.setSize(size.width, size.height)
    },
    { width, height },
  )

test.describe('visualizzatore: password, miniature, indice, ricerca', () => {
  let dir
  let text

  test.beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'pdfix-viewer-nav-'))
    text = await buildTextPdf(dir)
  })

  test.afterAll(() => rmSync(dir, { recursive: true, force: true }))

  test('documento protetto: password errata, poi giusta, e si legge; la password non resta da nessuna parte', async () => {
    const locked = await buildProtectedPdf(dir, text)
    const session = await launchApp({ openFiles: [locked] })
    const consoleText = []
    try {
      const { page } = session
      page.on('console', (message) => consoleText.push(message.text()))
      await addFiles(page)
      await page.getByTestId('view-file').click()

      const prompt = page.getByTestId('viewer-password')
      await expect(prompt).toBeVisible({ timeout: 30_000 })
      await expect(prompt).toContainText('riservato.pdf')
      const input = page.getByTestId('viewer-password-input')
      await expect(input).toBeFocused()
      await expect(input).toHaveAttribute('autocomplete', 'off')
      await expect(input).toHaveAttribute('type', 'password')

      await input.fill('sbagliata')
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('viewer-password-error')).toBeVisible({ timeout: 30_000 })
      await expect(prompt).toHaveAttribute('data-reason', 'incorrect')
      await expect(input).toHaveValue('')

      await page.getByTestId('viewer-password-toggle').click()
      await expect(input).toHaveAttribute('type', 'text')
      await input.fill(PASSWORD)
      await page.getByTestId('viewer-password-submit').click()
      await waitForFirstPage(page)
      await expect(page.locator('.page[data-page-number="1"] .textLayer')).toContainText('Pagina 1')
      await expect(page.getByTestId('viewer-password')).toHaveCount(0)
      await page.keyboard.press('Escape')
      await expect(page.getByTestId('viewer-dialog')).toHaveCount(0)
    } finally {
      await session.close({ keepData: true })
    }
    // Né preferenze, né registri, né console: la password non è stata scritta.
    for (const file of filesUnder(session.dataDir)) {
      expect(readFileSync(file).includes(PASSWORD), file).toBe(false)
    }
    expect(consoleText.join('\n')).not.toContain(PASSWORD)
    rmSync(session.dataDir, { recursive: true, force: true })
  })

  test('documento protetto: Annulla chiude in modo pulito e non lascia handle aperti', async () => {
    const locked = await buildProtectedPdf(dir, text)
    const session = await launchApp({ openFiles: [locked] })
    try {
      const { page } = session
      await addFiles(page)
      const button = page.getByTestId('view-file')
      await button.click()
      await expect(page.getByTestId('viewer-password')).toBeVisible({ timeout: 30_000 })
      await page.getByTestId('viewer-password-cancel').click()
      await expect(page.getByTestId('viewer-dialog')).toHaveCount(0)
      await expect(button).toBeFocused()

      // Esc sulla richiesta fa lo stesso.
      await button.click()
      await expect(page.getByTestId('viewer-password')).toBeVisible({ timeout: 30_000 })
      await page.keyboard.press('Escape')
      await expect(page.getByTestId('viewer-dialog')).toHaveCount(0)

      // La chiusura dell'handle è asincrona: si riprova finché il main non l'ha
      // rilasciato. Un handle davvero orfano farebbe fallire ogni tentativo.
      await expect
        .poll(
          () =>
            page.evaluate(async (file) => {
              const handles = []
              for (let i = 0; i < 16; i++) handles.push(await window.pdfix.viewer.open(file))
              await Promise.all(handles.filter((result) => result.handle).map((result) => window.pdfix.viewer.close(result.handle)))
              return handles.every((result) => result.ok !== false)
            }, locked),
          { timeout: 10_000 },
        )
        .toBe(true)
    } finally {
      await session.close()
    }
  })

  test('miniature: pannello aperto sulle finestre larghe, clic e tastiera portano alla pagina', async () => {
    const session = await launchApp({ openFiles: [text] })
    try {
      const { page } = session
      await openViewer(page)
      const sidebar = page.getByTestId('viewer-sidebar')
      await expect(sidebar).toBeVisible()
      await expect(page.getByTestId('viewer-sidebar-toggle')).toHaveAttribute('aria-pressed', 'true')
      const thumbnails = page.getByTestId('viewer-thumbnail')
      await expect(thumbnails.first()).toHaveAttribute('aria-selected', 'true')
      await expect(thumbnails.first().locator('canvas')).toBeAttached({ timeout: 30_000 })
      // Senza indice c'è solo la scheda delle miniature.
      await expect(page.getByTestId('viewer-tab-outline')).toHaveCount(0)

      await page.locator('[data-testid="viewer-thumbnail"][data-page="3"]').click()
      await expect(page.getByTestId('viewer-page-input')).toHaveValue('3')
      await expect(page.locator('[data-testid="viewer-thumbnail"][data-page="3"]')).toHaveAttribute('aria-selected', 'true')

      const list = page.getByTestId('viewer-thumbnails')
      await expect(list).toBeFocused()
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('viewer-page-input')).toHaveValue('4')
      await page.keyboard.press('End')
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('viewer-page-input')).toHaveValue('6')
      await page.keyboard.press('Home')
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('viewer-page-input')).toHaveValue('1')

      // Il pannello si chiude dalla barra; il documento si riadatta allo spazio.
      await page.getByTestId('viewer-sidebar-toggle').click()
      await expect(sidebar).toHaveCount(0)
      await page.getByTestId('viewer-sidebar-toggle').click()
      await expect(page.getByTestId('viewer-sidebar')).toBeVisible()
    } finally {
      await session.close()
    }
  })

  test('miniature su 1000 pagine: se ne montano poche e si arriva all ultima da tastiera', async () => {
    const big = await buildTextPdf(dir, { pages: 1000, name: 'mille.pdf', size: [300, 420] })
    const session = await launchApp({ openFiles: [big] })
    try {
      const { page } = session
      await openViewer(page)
      await expect(page.getByTestId('viewer-page-total')).toHaveText('di 1000')
      const thumbnails = page.getByTestId('viewer-thumbnail')
      await expect(thumbnails.first().locator('canvas')).toBeAttached({ timeout: 30_000 })
      const mounted = await thumbnails.count()
      expect(mounted).toBeGreaterThan(2)
      expect(mounted).toBeLessThan(25)
      await expect(thumbnails.first()).toHaveAttribute('aria-setsize', '1000')

      // Scorrere a metà monta altre righe, non tutte.
      await page.getByTestId('viewer-thumbnails-scroller').evaluate((element) => {
        element.scrollTop = element.scrollHeight / 2
      })
      await expect(page.locator('[data-testid="viewer-thumbnail"][data-page="500"]')).toBeAttached()
      expect(await thumbnails.count()).toBeLessThan(25)
      expect(await page.locator('[data-testid="viewer-thumbnail"] canvas').count()).toBeLessThan(25)

      await page.getByTestId('viewer-thumbnails').focus()
      await page.keyboard.press('End')
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('viewer-page-input')).toHaveValue('1000')
      await expect(page.locator('[data-testid="viewer-thumbnail"][data-page="1000"]')).toHaveAttribute('aria-selected', 'true')
    } finally {
      await session.close()
    }
  })

  test('indice di un PDF prodotto da «Crea segnalibri»: albero, clic e tastiera navigano', async () => {
    const bookmarked = await buildBookmarkedPdf(dir, text)
    const session = await launchApp({ openFiles: [bookmarked] })
    try {
      const { page } = session
      await openViewer(page)
      const tab = page.getByTestId('viewer-tab-outline')
      await expect(tab).toBeVisible()
      await tab.click()
      await expect(tab).toHaveAttribute('aria-selected', 'true')
      const tree = page.getByTestId('viewer-outline')
      await expect(tree).toHaveAttribute('role', 'tree')
      const items = page.getByTestId('viewer-outline-item')
      await expect(items).toHaveCount(3)
      await expect(items.nth(0)).toContainText('Introduzione')
      await expect(items.nth(1)).toContainText('Capitolo primo')
      await expect(items.nth(0)).toHaveAttribute('aria-current', 'location')

      await items.nth(2).click()
      await expect(page.getByTestId('viewer-page-input')).toHaveValue('5')
      await expect(items.nth(2)).toHaveAttribute('aria-current', 'location')

      await items.nth(2).focus()
      await page.keyboard.press('ArrowUp')
      await expect(items.nth(1)).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('viewer-page-input')).toHaveValue('3')

      // Frecce tra le schede: si torna alle miniature.
      await tab.focus()
      await page.keyboard.press('ArrowLeft')
      await expect(page.getByTestId('viewer-tab-thumbnails')).toHaveAttribute('aria-selected', 'true')
    } finally {
      await session.close()
    }
  })

  test('ricerca: Ctrl+F, contatore, successivo e precedente, opzioni ed evidenziazione', async () => {
    const session = await launchApp({ openFiles: [text] })
    try {
      const { page } = session
      await openViewer(page)
      await page.getByTestId('viewer-document').focus()
      await page.keyboard.press('Control+f')
      const input = page.getByTestId('viewer-find-input')
      await expect(input).toBeFocused()

      // Senza distinguere le maiuscole «Pagina» c'è sei volte, più «paginazione» a pagina 1.
      const status = page.getByTestId('viewer-find-status')
      await input.fill('Pagina')
      await expect(status).toHaveText('1 di 7', { timeout: 30_000 })
      await expect(page.locator('.textLayer .highlight.selected')).toHaveCount(1)
      await expect.poll(() => page.locator('.textLayer .highlight').count()).toBeGreaterThan(1)

      await page.keyboard.press('Enter')
      await expect(status).toHaveText('2 di 7')
      await page.keyboard.press('Enter')
      await expect(status).toHaveText('3 di 7')
      await expect(page.getByTestId('viewer-page-input')).toHaveValue('2')
      await page.keyboard.press('Shift+Enter')
      await expect(status).toHaveText('2 di 7')
      await page.keyboard.press('F3')
      await expect(status).toHaveText('3 di 7')
      // Portare in vista un risultato scorre solo il documento: il dialogo resta fermo.
      const panel = page.getByTestId('viewer-dialog').getByRole('dialog')
      expect(await panel.evaluate((element) => [element.scrollTop, element.scrollHeight - element.clientHeight])).toEqual([0, 0])

      // Maiuscole/minuscole: «pagina» compare solo dentro «paginazione».
      await input.fill('pagina')
      await expect(status).toHaveText(/di 7$/)
      await page.getByTestId('viewer-find-caseSensitive').click()
      await expect(page.getByTestId('viewer-find-caseSensitive')).toHaveAttribute('aria-pressed', 'true')
      await expect(status).toHaveText('1 di 1')
      // Parola intera: «pagina» non è una parola di «paginazione».
      await page.getByTestId('viewer-find-entireWord').click()
      await expect(status).toHaveText('Nessun risultato')
      await expect(page.getByTestId('viewer-find-notext')).toHaveCount(0)

      // Esc chiude la barra (e le evidenziazioni), non il visualizzatore.
      await input.press('Escape')
      await expect(page.getByTestId('viewer-find')).toHaveCount(0)
      await expect(page.getByTestId('viewer-dialog')).toBeVisible()
      await expect(page.locator('.textLayer .highlight')).toHaveCount(0)
    } finally {
      await session.close()
    }
  })

  test('ricerca in un PDF di sole immagini: dice che non c è testo e cita l OCR', async () => {
    const scan = await buildImagePdf(dir)
    const session = await launchApp({ openFiles: [scan] })
    try {
      const { page } = session
      await openViewer(page)
      await page.getByTestId('viewer-find-toggle').click()
      await page.getByTestId('viewer-find-input').fill('contratto')
      await expect(page.getByTestId('viewer-find-status')).toHaveText('Nessun risultato', { timeout: 30_000 })
      await expect(page.getByTestId('viewer-find-notext')).toContainText('OCR')
    } finally {
      await session.close()
    }
  })

  test('in inglese pannello, indice e ricerca parlano inglese', async () => {
    const bookmarked = await buildBookmarkedPdf(dir, text)
    const session = await launchApp({ openFiles: [bookmarked] })
    try {
      const { page } = session
      await page.getByTestId('language-select').selectOption('en')
      await openViewer(page)
      await expect(page.getByTestId('viewer-tab-thumbnails')).toHaveText('Thumbnails')
      await expect(page.getByTestId('viewer-tab-outline')).toHaveText('Contents')
      await expect(page.getByTestId('viewer-sidebar-toggle')).toHaveAttribute('aria-label', 'Side panel')
      await page.keyboard.press('Control+f')
      await expect(page.getByTestId('viewer-find-input')).toHaveAttribute('aria-label', 'Text to find')
      await page.getByTestId('viewer-find-input').fill('Pagina')
      await expect(page.getByTestId('viewer-find-status')).toHaveText('1 of 7', { timeout: 30_000 })
      await expect(page.getByTestId('viewer-find-caseSensitive')).toHaveText('Match case')
    } finally {
      await session.close()
    }
  })

  test('a 800×600 il pannello parte chiuso, si sovrappone e nulla scorre in orizzontale', async () => {
    const session = await launchApp({ openFiles: [text] })
    try {
      const { app, page } = session
      await setWindowSize(app, 800, 600)
      await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThanOrEqual(800)
      await openViewer(page)
      await expect(page.getByTestId('viewer-sidebar')).toHaveCount(0)
      await page.getByTestId('viewer-sidebar-toggle').click()
      const sidebar = page.getByTestId('viewer-sidebar')
      await expect(sidebar).toHaveAttribute('data-overlay', 'true')
      await page.keyboard.press('Control+f')
      await expect(page.getByTestId('viewer-find')).toBeVisible()
      const overflow = await page.evaluate(() => {
        const width = (id) => {
          const element = document.querySelector(`[data-testid="${id}"]`)
          return element.scrollWidth - element.clientWidth
        }
        return {
          page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          toolbar: width('viewer-toolbar'),
          find: width('viewer-find'),
        }
      })
      expect(overflow).toEqual({ page: 0, toolbar: 0, find: 0 })
      await expect(page.getByTestId('viewer-find-close')).toBeInViewport()

      // Scegliere una miniatura porta alla pagina e chiude il pannello sovrapposto.
      await page.locator('[data-testid="viewer-thumbnail"][data-page="2"]').click()
      await expect(page.getByTestId('viewer-page-input')).toHaveValue('2')
      await expect(page.getByTestId('viewer-sidebar')).toHaveCount(0)
    } finally {
      await session.close()
    }
  })
})
