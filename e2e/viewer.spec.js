/**
 * Visualizzatore (Sprint 9A, storie V.4–V.6) sull'applicazione vera.
 *
 * Si apre un PDF dall'elenco con il pulsante, il doppio clic e Invio; si
 * leggono pagina e totale, si naviga, si ingrandisce (pulsanti, menu, Ctrl+0
 * del menu applicativo), si ruota la vista senza toccare il file, si trova il
 * testo nello strato di testo e lo si copia, si seguono un link interno e uno
 * esterno (con conferma simulata); Esc chiude e il focus torna alla riga.
 * Errori: file danneggiato, tradotto; il documento protetto chiede la
 * password (V.7, vedi `viewer-navigation.spec.js`). In inglese
 * l'interfaccia del visualizzatore è inglese.
 *
 * I documenti sono costruiti qui con pdf-lib o con il motore, come in
 * `helpers.js`: nessun PDF binario nuovo nel repository. Ogni `close()`
 * verifica anche che la CSP non abbia bloccato nulla.
 */

import { expect, test } from '@playwright/test'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { addFiles, buildMultiPagePdf, fixtures, launchApp } from './helpers.js'

const TEXT = 'PDFix visualizzatore testo selezionabile'
const EXTERNAL_URL = 'https://example.org/pdfix-viewer'

/**
 * Quattro pagine A4: testo selezionabile in Helvetica (font standard, dagli
 * asset offline), un link interno alla pagina 3 e uno esterno, entrambi in
 * pagina 1.
 */
async function buildLinkedPdf(dir) {
  const { PDFDocument, PDFName, PDFString, StandardFonts } = await import('@cantoo/pdf-lib')
  const document = await PDFDocument.create()
  const font = await document.embedFont(StandardFonts.Helvetica)
  const pages = Array.from({ length: 4 }, (_, index) => {
    const page = document.addPage([595.28, 841.89])
    page.drawText(index === 0 ? TEXT : `Pagina ${index + 1}`, { x: 60, y: 760, size: 18, font })
    return page
  })

  const link = (rect, action) =>
    document.context.register(
      document.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: rect, Border: [0, 0, 0], ...action }),
    )
  const internal = link([60, 600, 300, 640], { Dest: [pages[2].ref, PDFName.of('XYZ'), null, null, null] })
  const external = link([60, 500, 300, 540], {
    A: document.context.obj({ S: 'URI', URI: PDFString.of(EXTERNAL_URL) }),
  })
  pages[0].drawText('Vai a pagina 3', { x: 64, y: 612, size: 16, font })
  pages[0].drawText('Sito esterno', { x: 64, y: 512, size: 16, font })
  pages[0].node.set(PDFName.of('Annots'), document.context.obj([internal, external]))

  const output = path.join(dir, 'collegamenti.pdf')
  writeFileSync(output, await document.save())
  return output
}

/** Inizia come un PDF (il main lo accetta), ma pdf.js non vi trova nulla. */
function buildCorruptPdf(dir) {
  const output = path.join(dir, 'danneggiato.pdf')
  writeFileSync(output, Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(2048, 0x41)]))
  return output
}

/** Documento cifrato con l'operazione `protect` del motore. */
async function buildProtectedPdf(dir) {
  const { runRequest } = await import('../core/engine.js')
  const output = path.join(dir, 'protetto.pdf')
  const result = await runRequest({
    operation: 'protect',
    files: [fixtures.first],
    output,
    params: { userPassword: 'segreta', ownerPassword: '' },
  })
  if (!result.ok) throw new Error(`protezione fallita: ${result.error}`)
  return output
}

const hashOf = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')

/** Il visualizzatore ha disegnato la prima pagina. */
async function waitForFirstPage(page) {
  const dialog = page.getByTestId('viewer-dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.page[data-page-number="1"] canvas')).toBeAttached({ timeout: 30_000 })
  await expect(page.getByTestId('viewer-page-input')).toBeEnabled()
  return dialog
}

const scaleOf = (page) =>
  page.getByTestId('viewer-document').evaluate((container) =>
    Number(getComputedStyle(container.querySelector('.pdfViewer')).getPropertyValue('--scale-factor')),
  )

const zoomLabel = (page) => page.getByTestId('viewer-zoom-select').evaluate((select) => select.options[0].text)

test.describe('visualizzatore', () => {
  let dir
  let multi
  let linked

  test.beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'pdfix-viewer-'))
    multi = await buildMultiPagePdf(dir)
    linked = await buildLinkedPdf(dir)
  })

  test.afterAll(() => rmSync(dir, { recursive: true, force: true }))

  test('si apre dal pulsante della riga, mostra pagina 1 e il totale, Esc chiude e il focus torna', async () => {
    const session = await launchApp({ openFiles: [multi.output, fixtures.png] })
    try {
      const { page } = session
      await addFiles(page)
      // Le immagini non si visualizzano: il comando c'è solo sulla riga PDF.
      await expect(page.getByTestId('view-file')).toHaveCount(1)

      const button = page.getByTestId('view-file')
      await button.click()
      await waitForFirstPage(page)
      await expect(page.getByTestId('viewer-title')).toHaveText('sorgente.pdf')
      await expect(page.getByTestId('viewer-page-input')).toHaveValue('1')
      await expect(page.getByTestId('viewer-page-total')).toContainText(String(multi.pages))
      // Strato 5 montato vuoto su ogni pagina disegnata, sopra quelli di pdf.js.
      await expect(page.locator('.page[data-page-number="1"] > .pdfix-overlay')).toBeAttached()
      // Il nome accessibile della pagina viene dai dizionari del progetto.
      await expect(page.locator('.page[data-page-number="1"]')).toHaveAttribute('aria-label', 'Pagina 1')

      await page.keyboard.press('Escape')
      await expect(page.getByTestId('viewer-dialog')).toHaveCount(0)
      await expect(button).toBeFocused()
      // Il menu torna allo zoom dell'interfaccia.
      await expect
        .poll(() => session.app.evaluate(({ Menu }) => String(Menu.getApplicationMenu().getMenuItemById('zoom-in').role).toLowerCase()))
        .toBe('zoomin')
    } finally {
      await session.close()
    }
  })

  test('si apre anche con doppio clic e con Invio sulla riga', async () => {
    const session = await launchApp({ openFiles: [multi.output] })
    try {
      const { page } = session
      await addFiles(page)
      const row = page.getByTestId('file-item').first()

      await row.getByTestId('file-name').dblclick()
      await waitForFirstPage(page)
      await page.getByTestId('viewer-close').click()
      await expect(page.getByTestId('viewer-dialog')).toHaveCount(0)
      await expect(row).toBeFocused()

      await row.focus()
      await page.keyboard.press('Enter')
      await waitForFirstPage(page)
      await page.keyboard.press('Escape')
      await expect(row).toBeFocused()
    } finally {
      await session.close()
    }
  })

  test('naviga fra le pagine con il campo, i pulsanti e la tastiera', async () => {
    const session = await launchApp({ openFiles: [multi.output] })
    try {
      const { page } = session
      await addFiles(page)
      await page.getByTestId('view-file').click()
      await waitForFirstPage(page)
      const input = page.getByTestId('viewer-page-input')

      await input.fill('3')
      await input.press('Enter')
      await expect(input).toHaveValue('3')
      await page.getByTestId('viewer-next').click()
      await expect(input).toHaveValue('4')
      await expect(page.getByTestId('viewer-next')).toBeDisabled()
      await page.getByTestId('viewer-prev').click()
      await expect(input).toHaveValue('3')

      // Un numero fuori intervallo non sposta nulla e il campo torna alla pagina corrente.
      await input.fill('99')
      await input.press('Enter')
      await expect(input).toHaveValue('3')

      const documentArea = page.getByTestId('viewer-document')
      await documentArea.focus()
      await page.keyboard.press('Home')
      await expect(input).toHaveValue('1')
      await page.keyboard.press('End')
      await expect(input).toHaveValue(String(multi.pages))
    } finally {
      await session.close()
    }
  })

  test('zoom: pulsanti, adattamenti, Ctrl+rotellina e le scorciatoie del menu vanno al documento', async () => {
    const session = await launchApp({ openFiles: [multi.output] })
    try {
      const { app, page } = session
      await addFiles(page)
      await page.getByTestId('view-file').click()
      await waitForFirstPage(page)

      await page.getByTestId('viewer-zoom-select').selectOption('page-actual')
      await expect.poll(() => zoomLabel(page)).toBe('100 %')
      await page.getByTestId('viewer-zoom-in').click()
      await expect.poll(() => zoomLabel(page)).toBe('125 %')
      await page.getByTestId('viewer-zoom-out').click()
      await page.getByTestId('viewer-zoom-out').click()
      await expect.poll(() => zoomLabel(page)).toBe('75 %')

      const before = await scaleOf(page)
      await page.getByTestId('viewer-zoom-select').selectOption('page-width')
      await expect.poll(() => scaleOf(page)).not.toBe(before)

      // Ctrl+rotellina sul documento: ingrandisce il documento, non l'interfaccia.
      const zoomBefore = await page.evaluate(() => window.devicePixelRatio)
      const area = page.getByTestId('viewer-document')
      const box = await area.boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.selectOption('[data-testid="viewer-zoom-select"]', 'page-actual')
      await expect.poll(() => zoomLabel(page)).toBe('100 %')
      await page.keyboard.down('Control')
      await page.mouse.wheel(0, -120)
      await page.keyboard.up('Control')
      await expect.poll(() => zoomLabel(page)).toBe('125 %')
      expect(await page.evaluate(() => window.devicePixelRatio)).toBe(zoomBefore)

      // Con il visualizzatore aperto le voci di zoom del menu inviano l'azione
      // al documento invece di cambiare lo zoom dell'interfaccia.
      const clickMenu = (id) =>
        app.evaluate(({ Menu }, itemId) => Menu.getApplicationMenu().getMenuItemById(itemId).click(), id)
      await expect
        .poll(() => app.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('zoom-in').role ?? null))
        .toBeNull()
      await clickMenu('zoom-in')
      await expect.poll(() => zoomLabel(page)).toBe('150 %')
      await clickMenu('zoom-out')
      await expect.poll(() => zoomLabel(page)).toBe('125 %')
      await clickMenu('zoom-reset')
      await expect.poll(() => zoomLabel(page)).toBe('100 %')
      const uiZoom = await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().find((window) => !window.webContents.getURL().includes('splash')).webContents.getZoomFactor(),
      )
      expect(uiZoom).toBe(1)
    } finally {
      await session.close()
    }
  })

  test('la rotazione cambia solo la vista, non il file', async () => {
    const session = await launchApp({ openFiles: [multi.output] })
    try {
      const { page } = session
      const hash = hashOf(multi.output)
      await addFiles(page)
      await page.getByTestId('view-file').click()
      await waitForFirstPage(page)
      const firstPage = page.locator('.page[data-page-number="1"]')
      const portrait = await firstPage.boundingBox()
      expect(portrait.height).toBeGreaterThan(portrait.width)

      await page.getByTestId('viewer-rotate-cw').click()
      await expect.poll(async () => {
        const box = await firstPage.boundingBox()
        return box.width > box.height
      }).toBe(true)
      await page.getByTestId('viewer-rotate-ccw').click()
      await expect.poll(async () => {
        const box = await firstPage.boundingBox()
        return box.height > box.width
      }).toBe(true)

      await page.keyboard.press('Escape')
      expect(hashOf(multi.output)).toBe(hash)
    } finally {
      await session.close()
    }
  })

  test('il testo si seleziona e si copia; il link interno porta alla pagina 3', async () => {
    const session = await launchApp({ openFiles: [linked] })
    try {
      const { app, page } = session
      await addFiles(page)
      await page.getByTestId('view-file').click()
      await waitForFirstPage(page)

      const textLayer = page.locator('.page[data-page-number="1"] .textLayer')
      await expect(textLayer).toContainText(TEXT)
      // Selezione di tutto lo strato di testo della pagina, poi Ctrl+C.
      await textLayer.evaluate((layer) => {
        const range = document.createRange()
        const span = [...layer.querySelectorAll('span')].find((node) => node.textContent.includes('PDFix'))
        range.selectNodeContents(span)
        const selection = window.getSelection()
        selection.removeAllRanges()
        selection.addRange(range)
      })
      // Ctrl+C è il ruolo `copy` del menu Modifica, cioè `webContents.copy()`:
      // la pressione sintetica di Playwright non arriva al menu nativo.
      await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .find((window) => !window.webContents.getURL().includes('splash'))
          .webContents.copy(),
      )
      await expect
        .poll(() => app.evaluate(({ clipboard }) => clipboard.readText()))
        .toContain('PDFix visualizzatore')

      // Con una selezione attiva pdf.js stende lo strato di testo sopra i link
      // (come nel suo visualizzatore): prima la si toglie, come farebbe un clic.
      await page.evaluate(() => window.getSelection().removeAllRanges())
      const internal = page.locator('.page[data-page-number="1"] .annotationLayer a[href^="#"]')
      await expect(internal).toHaveCount(1)
      await internal.click()
      await expect(page.getByTestId('viewer-page-input')).toHaveValue('3')
    } finally {
      await session.close()
    }
  })

  test('un link esterno passa dalla conferma e si apre solo nel browser', async () => {
    const session = await launchApp({ openFiles: [linked], env: { PDFIX_E2E_EXTERNAL_ANSWER: 'open' } })
    try {
      const { app, page } = session
      await app.evaluate(({ shell }) => {
        globalThis.__aperti = []
        shell.openExternal = async (url) => {
          globalThis.__aperti.push(url)
        }
      })
      await addFiles(page)
      await page.getByTestId('view-file').click()
      await waitForFirstPage(page)
      const url = page.url()

      const external = page.locator('.page[data-page-number="1"] .annotationLayer a:not([href^="#"])')
      await expect(external).toHaveCount(1)
      await external.click()
      await expect.poll(() => app.evaluate(() => globalThis.__aperti)).toEqual([EXTERNAL_URL])
      // La finestra non ha navigato e non ne sono nate altre.
      expect(page.url()).toBe(url)
      expect(app.windows().filter((window) => !window.url().includes('splash'))).toHaveLength(1)
      await expect(page.getByTestId('viewer-dialog')).toBeVisible()
    } finally {
      await session.close()
    }
  })

  test('un file danneggiato dà un errore tradotto, con Riprova e Chiudi; uno protetto chiede la password', async () => {
    const corrupt = buildCorruptPdf(dir)
    const locked = await buildProtectedPdf(dir)
    const session = await launchApp({ openFiles: [corrupt, locked] })
    try {
      const { page } = session
      await addFiles(page)
      await expect(page.getByTestId('file-item')).toHaveCount(2)

      await page.getByTestId('view-file').nth(0).click()
      const error = page.getByTestId('viewer-error')
      await expect(error).toBeVisible({ timeout: 30_000 })
      await expect(error).toHaveAttribute('data-error', 'invalid')
      await expect(page.getByTestId('viewer-error-message')).toHaveText(
        'Il file è danneggiato o non è un PDF valido: il visualizzatore non riesce a leggerlo.',
      )
      await page.getByTestId('viewer-retry').click()
      await expect(error).toHaveAttribute('data-error', 'invalid')
      await page.getByTestId('viewer-error-close').click()
      await expect(page.getByTestId('viewer-dialog')).toHaveCount(0)

      // Dallo Sprint 9B (V.7) un documento protetto chiede la password invece
      // di dare errore; i dettagli sono in viewer-navigation.spec.js.
      await page.getByTestId('view-file').nth(1).click()
      await expect(page.getByTestId('viewer-password')).toBeVisible({ timeout: 30_000 })
      await expect(page.getByTestId('viewer-error')).toHaveCount(0)
      await page.keyboard.press('Escape')
      await expect(page.getByTestId('viewer-dialog')).toHaveCount(0)

      // Nessun handle resta aperto nel main dopo gli errori: se ne aprono fino al limite.
      // La chiusura di una sessione ferma sulla password è asincrona (pdf.js
      // chiude il worker prima del trasporto): si riprova finché il main non ha
      // rilasciato l'handle. Un handle davvero orfano farebbe fallire ogni tentativo.
      await expect
        .poll(
          () =>
            page.evaluate(async (file) => {
              const handles = []
              for (let i = 0; i < 16; i++) handles.push(await window.pdfix.viewer.open(file))
              await Promise.all(handles.filter((result) => result.handle).map((result) => window.pdfix.viewer.close(result.handle)))
              return handles.every((result) => result.ok !== false)
            }, corrupt),
          { timeout: 10_000 },
        )
        .toBe(true)
    } finally {
      await session.close()
    }
  })

  test('in inglese l interfaccia del visualizzatore è in inglese', async () => {
    const session = await launchApp({ openFiles: [multi.output] })
    try {
      const { page } = session
      await page.getByTestId('language-select').selectOption('en')
      await addFiles(page)
      await expect(page.getByTestId('view-file')).toHaveAttribute('aria-label', 'View sorgente.pdf')
      await page.getByTestId('view-file').click()
      await waitForFirstPage(page)
      await expect(page.getByTestId('viewer-next')).toHaveAttribute('aria-label', 'Next page')
      await expect(page.getByTestId('viewer-close')).toHaveAttribute('aria-label', 'Close the viewer')
      await expect(page.getByTestId('viewer-page-total')).toHaveText(`of ${multi.pages}`)
      await expect(page.locator('.page[data-page-number="1"]')).toHaveAttribute('aria-label', 'Page 1')
      await page.getByTestId('viewer-zoom-select').selectOption('page-actual')
      await expect.poll(() => zoomLabel(page)).toBe('100%')
    } finally {
      await session.close()
    }
  })

  test('a 800×600 la barra entra senza scorrimento orizzontale', async () => {
    const session = await launchApp({ openFiles: [multi.output] })
    try {
      const { app, page } = session
      await app.evaluate(({ BrowserWindow }) => {
        const window = BrowserWindow.getAllWindows().find((candidate) => !candidate.webContents.getURL().includes('splash'))
        window.setSize(800, 600)
      })
      await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThanOrEqual(800)
      await addFiles(page)
      await page.getByTestId('view-file').click()
      await waitForFirstPage(page)
      const overflow = await page.evaluate(() => ({
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        toolbar: (() => {
          const bar = document.querySelector('[data-testid="viewer-toolbar"]')
          return bar.scrollWidth - bar.clientWidth
        })(),
      }))
      expect(overflow.page).toBeLessThanOrEqual(0)
      expect(overflow.toolbar).toBeLessThanOrEqual(0)
      await expect(page.getByTestId('viewer-close')).toBeInViewport()
    } finally {
      await session.close()
    }
  })

  test('spento nelle preferenze, il comando Visualizza sparisce', async () => {
    const session = await launchApp({ openFiles: [multi.output] })
    try {
      const { page } = session
      await addFiles(page)
      await expect(page.getByTestId('view-file')).toHaveCount(1)
      await page.getByTestId('settings-open').click()
      await page.getByTestId('feature-viewer').uncheck()
      await page.getByTestId('settings-save').click()
      await expect(page.getByTestId('view-file')).toHaveCount(0)
      await page.getByTestId('file-name').first().dblclick()
      await expect(page.getByTestId('viewer-dialog')).toHaveCount(0)
    } finally {
      await session.close()
    }
  })
})
