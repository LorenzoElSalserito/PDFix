/**
 * Visualizzatore, Sprint 9B seconda metà (storie V.11–V.14) sull'applicazione
 * vera.
 *
 * Documenti grandi: 2000 pagine, prima pagina entro 3 s, memoria stabile dopo
 * 10 aperture e chiusure, nessun handle `viewer:*` orfano. Il risultato di
 * un'operazione si apre dal banner, si mostra nella cartella (con
 * `shell.showItemInFolder` sostituito nel main) e si confronta con
 * l'originale; la divisione non offre il confronto. Contratto dell'overlay
 * su una pagina `/Rotate 90` e su una con CropBox spostato, controllato sui
 * pixel disegnati da pdf.js. Etichette di pagina, inglese, 800×600.
 *
 * I documenti si costruiscono qui con pdf-lib: nessun PDF binario nuovo nel
 * repository. Ogni `close()` verifica anche la CSP.
 */

import { expect, test } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { addFiles, launchApp } from './helpers.js'

/** Margine per le macchine della CI, più lente e condivise (V.11: 3 s in locale). */
const FIRST_PAGE_MS = process.env.CI ? 6_000 : 3_000

/** Pagine A4 con «Pagina N»; `labels` scrive anche un /PageLabels nel catalogo. */
async function buildTextPdf(dir, { pages = 6, name = 'testo.pdf', labels = null } = {}) {
  const { PDFDocument, StandardFonts } = await import('@cantoo/pdf-lib')
  const document = await PDFDocument.create()
  const font = await document.embedFont(StandardFonts.Helvetica)
  for (let index = 0; index < pages; index++) {
    const page = document.addPage([595.28, 841.89])
    page.drawText(`Pagina ${index + 1}`, { x: 40, y: 760, size: 18, font })
  }
  if (labels) document.catalog.set(document.context.obj('PageLabels'), document.context.obj({ Nums: labels }))
  const output = path.join(dir, name)
  writeFileSync(output, await document.save())
  return output
}

/**
 * Le due pagine che rompono le conversioni ingenue, ognuna con un quadrato
 * nero in coordinate PDF note:
 * 1. 612×792 con `/Rotate 90`, quadrato [100, 200]–[160, 260];
 * 2. MediaBox [50 50 662 842], CropBox [100 150 500 650], quadrato [300, 400]–[340, 440].
 */
async function buildGeometryPdf(dir) {
  const { PDFDocument, degrees, rgb } = await import('@cantoo/pdf-lib')
  const document = await PDFDocument.create()
  const rotated = document.addPage([612, 792])
  rotated.setRotation(degrees(90))
  rotated.drawRectangle({ x: 100, y: 200, width: 60, height: 60, color: rgb(0, 0, 0) })
  const cropped = document.addPage([612, 792])
  cropped.setMediaBox(50, 50, 612, 792)
  cropped.setCropBox(100, 150, 400, 500)
  cropped.drawRectangle({ x: 300, y: 400, width: 40, height: 40, color: rgb(0, 0, 0) })
  const output = path.join(dir, 'geometria.pdf')
  writeFileSync(output, await document.save())
  return output
}

const setWindowSize = (app, width, height) =>
  app.evaluate(
    ({ BrowserWindow }, size) => {
      const window = BrowserWindow.getAllWindows().find((candidate) => !candidate.webContents.getURL().includes('splash'))
      window.setSize(size.width, size.height)
    },
    { width, height },
  )

async function waitForFirstPage(page, scope = page.getByTestId('viewer-dialog')) {
  await expect(scope).toBeVisible()
  await expect(scope.locator('.page[data-page-number="1"] canvas').first()).toBeAttached({ timeout: 30_000 })
}

/**
 * Nessun handle `viewer:*` resta aperto: il main ne concede 16 per finestra,
 * quindi 16 aperture riescono solo se tutti i precedenti sono stati chiusi.
 * La chiusura è asincrona: si riprova finché il main non li ha rilasciati.
 */
async function expectNoOrphanHandles(page, file) {
  await expect
    .poll(
      () =>
        page.evaluate(async (target) => {
          const handles = []
          for (let i = 0; i < 16; i++) handles.push(await window.pdfix.viewer.open(target))
          await Promise.all(handles.filter((result) => result.handle).map((result) => window.pdfix.viewer.close(result.handle)))
          return handles.every((result) => result.ok !== false)
        }, file),
      { timeout: 10_000 },
    )
    .toBe(true)
}

/** Heap JS del renderer dopo una raccolta forzata, in MB. */
async function heapAfterGc(cdp) {
  await cdp.send('HeapProfiler.collectGarbage')
  await cdp.send('HeapProfiler.collectGarbage')
  const { usedSize } = await cdp.send('Runtime.getHeapUsage')
  return usedSize / 2 ** 20
}

/** Memoria del renderer della finestra principale, in MB (privata dove Electron la dà, altrimenti working set: Linux). */
const rendererMemory = (app) =>
  app.evaluate(({ app: electronApp, BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows().find((candidate) => !candidate.webContents.getURL().includes('splash'))
    const pid = window.webContents.getOSProcessId()
    const metrics = electronApp.getAppMetrics().find((entry) => entry.pid === pid)
    return (metrics?.memory.privateBytes ?? metrics?.memory.workingSetSize ?? 0) / 1024
  })

test.describe('visualizzatore: documenti grandi (V.11)', () => {
  let dir
  let big

  test.beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'pdfix-viewer-big-'))
    big = await buildTextPdf(dir, { pages: 2000, name: 'grande.pdf' })
  })

  test.afterAll(() => rmSync(dir, { recursive: true, force: true }))

  test('2000 pagine: prima pagina entro 3 s, memoria stabile su 10 aperture, nessun handle orfano', async () => {
    test.setTimeout(240_000)
    const session = await launchApp({ openFiles: [big] })
    try {
      const { app, page } = session
      await addFiles(page)
      const view = page.getByTestId('view-file')
      const cdp = await page.context().newCDPSession(page)

      const timings = []
      const heap = []
      const resident = []
      for (let cycle = 0; cycle < 10; cycle++) {
        const started = Date.now()
        await view.click()
        await waitForFirstPage(page)
        await expect(page.locator('.page[data-page-number="1"][data-loaded]')).toBeAttached({ timeout: 30_000 })
        timings.push(Date.now() - started)
        await expect(page.getByTestId('viewer-page-total')).toHaveText('di 2000')
        // Si scorre un po': pagine disegnate e miniature entrano nelle cache da liberare.
        await page.getByTestId('viewer-page-input').fill('1500')
        await page.keyboard.press('Enter')
        await expect(page.locator('.page[data-page-number="1500"] canvas').first()).toBeAttached({ timeout: 30_000 })
        await page.keyboard.press('Escape')
        await expect(page.getByTestId('viewer-dialog')).toHaveCount(0)
        await expect(view).toBeFocused()
        heap.push(await heapAfterGc(cdp))
        resident.push(await rendererMemory(app))
      }
      test.info().annotations.push(
        { type: 'prima pagina (ms)', description: timings.join(', ') },
        { type: 'heap dopo GC (MB)', description: heap.map((value) => value.toFixed(1)).join(', ') },
        { type: 'memoria renderer (MB)', description: resident.map((value) => value.toFixed(0)).join(', ') },
      )
      console.log(`[V.11] prima pagina ms: ${timings.join(', ')}`)
      console.log(`[V.11] heap MB: ${heap.map((value) => value.toFixed(1)).join(', ')}`)
      console.log(`[V.11] renderer MB: ${resident.map((value) => value.toFixed(0)).join(', ')}`)

      // La prima apertura paga anche il caricamento pigro di pdf.js e del worker.
      expect(timings[0]).toBeLessThan(FIRST_PAGE_MS)
      expect(Math.max(...timings.slice(1))).toBeLessThan(FIRST_PAGE_MS)

      // Un documento da 2000 pagine trattenuto pesa decine di MB (2000 viste
      // di pagina, il documento del worker, i canvas): una perdita a ogni ciclo
      // ne lascerebbe nove copie. Tra il secondo e l'ultimo ciclo si tollera
      // il rumore di JIT e cache di stile, non una copia in più.
      expect(heap.at(-1) - heap[1]).toBeLessThan(8)
      expect(resident.at(-1) - resident[1]).toBeLessThan(120)

      // Nessun canvas di pdf.js rimasto nella pagina.
      expect(await page.locator('.pdfViewer, .page canvas').count()).toBe(0)
      await expectNoOrphanHandles(page, big)
      await cdp.detach()
    } finally {
      await session.close()
    }
  })
})

test.describe('visualizzatore: risultato, confronto, overlay, etichette (V.12–V.14)', () => {
  let dir
  let text

  test.beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'pdfix-viewer-int-'))
    text = await buildTextPdf(dir, { pages: 6 })
  })

  test.afterAll(() => rmSync(dir, { recursive: true, force: true }))

  test('«Apri» dopo un estrazione mostra il risultato; «Mostra nella cartella» passa dal main', async () => {
    const output = path.join(dir, 'estratte.pdf')
    const session = await launchApp({ openFiles: [text], savePath: output })
    try {
      const { app, page } = session
      // Il file manager non si apre davvero: si registra la richiesta.
      await app.evaluate(({ shell }) => {
        globalThis.__revealed = []
        shell.showItemInFolder = (target) => globalThis.__revealed.push(target)
      })
      await addFiles(page)
      await page.getByTestId('action-extract').click()
      await page.getByTestId('param-pages').fill('2-3')
      await page.getByTestId('operation-confirm').click()
      await expect(page.getByTestId('status-success')).toContainText(output)

      const actions = page.getByTestId('status-actions')
      await expect(actions.getByRole('button')).toHaveText(['Apri', 'Confronta', 'Mostra nella cartella'])
      await page.getByTestId('status-open').click()
      await waitForFirstPage(page)
      await expect(page.getByTestId('viewer-title')).toHaveText('estratte.pdf')
      await expect(page.getByTestId('viewer-page-total')).toHaveText('di 2')
      await expect(page.locator('.page[data-page-number="1"] .textLayer')).toContainText('Pagina 2')
      await page.keyboard.press('Escape')
      await expect(page.getByTestId('viewer-dialog')).toHaveCount(0)
      await expect(page.getByTestId('status-open')).toBeFocused()

      await page.getByTestId('status-reveal').click()
      await expect.poll(() => app.evaluate(() => globalThis.__revealed)).toEqual([output])
      await expect(page.getByTestId('status-error')).toHaveCount(0)

      // Un percorso fuori dal registro dei documenti è rifiutato dal main.
      const refused = await page.evaluate(() => window.pdfix.revealFile('/etc/passwd'))
      expect(refused).toMatchObject({ ok: false, code: 'files.notAllowed' })
      expect(await app.evaluate(() => globalThis.__revealed)).toEqual([output])
      await expectNoOrphanHandles(page, output)
    } finally {
      await session.close()
    }
  })

  test('divisione: elenco dei file prodotti apribili, nessun confronto', async () => {
    const outputDir = path.join(dir, 'parti')
    mkdirSync(outputDir, { recursive: true })
    const session = await launchApp({ openFiles: [text], saveDir: outputDir })
    try {
      const { page } = session
      await addFiles(page)
      await page.getByTestId('action-split').click()
      await page.getByTestId('operation-confirm').click()
      await expect(page.getByTestId('status-success')).toContainText(outputDir)

      const items = page.getByTestId('status-open-output')
      await expect(items).toHaveCount(5)
      await expect(page.getByTestId('status-more-outputs')).toHaveText('e altri 1')
      await expect(page.getByTestId('status-compare')).toHaveCount(0)
      await expect(page.getByTestId('status-open')).toHaveCount(0)
      await expect(page.getByTestId('status-reveal')).toBeVisible()

      await items.nth(1).click()
      await waitForFirstPage(page)
      await expect(page.getByTestId('viewer-page-total')).toHaveText('di 1')
      await expect(page.locator('.page[data-page-number="1"] .textLayer')).toContainText('Pagina 2')
      await page.keyboard.press('Escape')
    } finally {
      await session.close()
      rmSync(outputDir, { recursive: true, force: true })
    }
  })

  test('confronto dopo una rotazione: Prima e Dopo affiancati, scorrimento e zoom sincronizzabili', async () => {
    const output = path.join(dir, 'ruotato.pdf')
    const session = await launchApp({ openFiles: [text], savePath: output })
    try {
      const { page } = session
      await addFiles(page)
      await page.getByTestId('action-rotate').click()
      await page.getByTestId('param-pages').fill('1-6')
      await page.getByTestId('param-angle').selectOption('90')
      await page.getByTestId('operation-confirm').click()
      await expect(page.getByTestId('status-success')).toBeVisible()

      await page.getByTestId('status-compare').click()
      const compare = page.getByTestId('viewer-compare')
      await expect(compare).toBeVisible()
      await expect(page.getByTestId('viewer-compare-panes')).toHaveAttribute('data-layout', 'split')
      const before = page.getByTestId('viewer-compare-before')
      const after = page.getByTestId('viewer-compare-after')
      await waitForFirstPage(page, before)
      await waitForFirstPage(page, after)
      await expect(page.getByTestId('viewer-compare-label-before')).toHaveText('Prima')
      await expect(page.getByTestId('viewer-compare-label-after')).toHaveText('Dopo')
      await expect(page.getByTestId('viewer-compare-title')).toHaveText('Prima e dopo: ruotato.pdf')

      // Il documento ruotato ha pagine orizzontali, l'originale verticali.
      const ratio = (pane) =>
        pane.locator('.page[data-page-number="1"]').evaluate((element) => element.offsetWidth / element.offsetHeight)
      expect(await ratio(before)).toBeLessThan(1)
      expect(await ratio(after)).toBeGreaterThan(1)

      // Sincronizzato: zoom e pagina di un lato si ritrovano nell'altro.
      await page.getByTestId('viewer-compare-zoom-in-before').click()
      const zoomBefore = await page.getByTestId('viewer-compare-zoom-before').textContent()
      await expect(page.getByTestId('viewer-compare-zoom-after')).toHaveText(zoomBefore)
      const scroller = (pane) => pane.getByTestId('viewer-document')
      await scroller(before).hover()
      await page.mouse.wheel(0, 4000)
      await expect(page.getByTestId('viewer-compare-page-after')).not.toHaveText(/^Pagina 1 /, { timeout: 10_000 })
      await expect
        .poll(async () => (await page.getByTestId('viewer-compare-page-after').textContent()) === (await page.getByTestId('viewer-compare-page-before').textContent()))
        .toBe(true)

      // Spento: l'altro lato resta dov'è.
      const sync = page.getByTestId('viewer-compare-sync')
      await sync.click()
      await expect(sync).toHaveAttribute('aria-pressed', 'false')
      const afterTop = await scroller(after).evaluate((element) => element.scrollTop)
      await scroller(before).hover()
      await page.mouse.wheel(0, -4000)
      await expect.poll(() => scroller(before).evaluate((element) => element.scrollTop)).toBeLessThan(10)
      await page.waitForTimeout(300)
      expect(await scroller(after).evaluate((element) => element.scrollTop)).toBe(afterTop)
      await page.getByTestId('viewer-compare-zoom-in-after').click()
      await expect(page.getByTestId('viewer-compare-zoom-before')).toHaveText(zoomBefore)

      await page.keyboard.press('Escape')
      await expect(compare).toHaveCount(0)
      await expect(page.getByTestId('status-compare')).toBeFocused()
      await expectNoOrphanHandles(page, output)
    } finally {
      await session.close()
    }
  })

  test('confronto dopo una filigrana a 800×600, in inglese: schede, nessuno scorrimento orizzontale', async () => {
    const output = path.join(dir, 'filigrana.pdf')
    const session = await launchApp({ openFiles: [text], savePath: output })
    try {
      const { app, page } = session
      await page.getByTestId('language-select').selectOption('en')
      await setWindowSize(app, 800, 600)
      await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThanOrEqual(800)
      await addFiles(page)
      await page.getByTestId('action-watermark').click()
      await page.getByTestId('param-text').fill('RISERVATO')
      await page.getByTestId('operation-confirm').click()
      await expect(page.getByTestId('status-success')).toBeVisible()
      await expect(page.getByTestId('status-actions').getByRole('button')).toHaveText(['Open', 'Compare', 'Show in folder'])

      await page.getByTestId('status-compare').click()
      await expect(page.getByTestId('viewer-compare-panes')).toHaveAttribute('data-layout', 'tabs')
      const tabs = page.getByRole('tab')
      await expect(tabs).toHaveText(['Before', 'After'])
      await expect(tabs.first()).toHaveAttribute('aria-selected', 'true')
      await waitForFirstPage(page, page.getByTestId('viewer-compare-before'))
      await expect(page.getByTestId('viewer-compare-after')).toBeHidden()

      await tabs.first().focus()
      await page.keyboard.press('ArrowRight')
      await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')
      await waitForFirstPage(page, page.getByTestId('viewer-compare-after'))
      await expect(page.getByTestId('viewer-compare-before')).toBeHidden()
      await expect(page.locator('[data-testid="viewer-compare-after"] .page[data-page-number="1"] .textLayer')).toContainText('RISERVATO')
      await expect(page.getByTestId('viewer-compare-sync')).toHaveText('Sync')

      const overflow = await page.evaluate(() => ({
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        toolbar: (() => {
          const toolbar = document.querySelector('[data-testid="viewer-compare-toolbar"]')
          return toolbar.scrollWidth - toolbar.clientWidth
        })(),
      }))
      expect(overflow).toEqual({ page: 0, toolbar: 0 })
      await page.keyboard.press('Escape')
      await expect(page.getByTestId('viewer-compare')).toHaveCount(0)
    } finally {
      await session.close()
    }
  })

  test('contratto dell overlay: /Rotate 90 e CropBox spostato, controllato sui pixel di pdf.js', async () => {
    const geometry = await buildGeometryPdf(dir)
    const session = await launchApp({ openFiles: [geometry] })
    try {
      const { page } = session
      await addFiles(page)
      await page.getByTestId('view-file').click()
      await waitForFirstPage(page)

      // Un estensione registra il suo overlay con l'API pubblica del visualizzatore.
      const registered = await page.evaluate(() => {
        const find = (vnode) => {
          if (!vnode || typeof vnode !== 'object') return null
          const exposed = vnode.component?.exposed
          if (exposed?.viewer?.overlays) return exposed.viewer
          const nested = vnode.component ? find(vnode.component.subTree) : null
          if (nested) return nested
          if (vnode.suspense) return find(vnode.suspense.activeBranch)
          if (Array.isArray(vnode.children)) for (const child of vnode.children) {
            const found = find(child)
            if (found) return found
          }
          return null
        }
        const root = document.querySelector('#app')
        const viewer = find(root.__vue_app__._container._vnode)
        if (!viewer) return false
        globalThis.__overlayProps = {}
        viewer.overlays.registerOverlay({
          id: 'prova-contratto',
          component: {
            props: ['pageNumber', 'viewport', 'width', 'height', 'rotation', 'scale', 'toPdf', 'toView'],
            setup(props) {
              return () => {
                globalThis.__overlayProps[props.pageNumber] = { ...props }
                return null
              }
            },
          },
        })
        return true
      })
      expect(registered).toBe(true)

      /** Pixel del canvas di pdf.js nel punto che `toView` dà per un punto PDF. */
      const probe = (pageNumber, points) =>
        page.evaluate(
          ({ number, pdfPoints }) => {
            const props = globalThis.__overlayProps[number]
            const pageDiv = document.querySelector(`.page[data-page-number="${number}"]`)
            const canvas = [...pageDiv.querySelectorAll('.canvasWrapper canvas')].at(-1)
            if (!props || !canvas || !pageDiv.hasAttribute('data-loaded')) return null
            const context = canvas.getContext('2d')
            const ratioX = canvas.width / props.width
            const ratioY = canvas.height / props.height
            return {
              size: [props.width, props.height],
              // Canvas di pdf.js e contenitore dell'overlay, in pixel CSS.
              canvas: [canvas.getBoundingClientRect().width, canvas.getBoundingClientRect().height],
              host: (() => {
                const host = pageDiv.querySelector('.pdfix-overlay').getBoundingClientRect()
                return [host.width, host.height]
              })(),
              rotation: props.rotation,
              points: pdfPoints.map((point) => {
                const [x, y] = props.toView(point)
                const back = props.toPdf([x, y])
                const [r, g, b] = context.getImageData(Math.floor(x * ratioX), Math.floor(y * ratioY), 1, 1).data
                return { dark: r + g + b < 120, back: back.map((value) => Math.round(value * 100) / 100) }
              }),
            }
          },
          { number: pageNumber, pdfPoints: points },
        )

      // Pagina 1, /Rotate 90: orizzontale; centro del quadrato nero, poi fuori.
      await expect.poll(() => probe(1, [[130, 230], [200, 230], [130, 300]]), { timeout: 15_000 }).toMatchObject({
        rotation: 90,
        points: [
          { dark: true, back: [130, 230] },
          { dark: false, back: [200, 230] },
          { dark: false, back: [130, 300] },
        ],
      })
      // Lo strato dell'overlay copre esattamente il foglio disegnato, e il
      // viewport di pdf.js lo misura a meno dell'arrotondamento al pixel.
      const sameBox = ({ size, canvas, host }) => {
        expect(host[0]).toBeCloseTo(canvas[0], 0)
        expect(host[1]).toBeCloseTo(canvas[1], 0)
        expect(Math.abs(canvas[0] - size[0])).toBeLessThanOrEqual(1)
        expect(Math.abs(canvas[1] - size[1])).toBeLessThanOrEqual(1)
      }
      const first = await probe(1, [])
      expect(first.size[0]).toBeGreaterThan(first.size[1])
      sameBox(first)

      // Pagina 2, CropBox [100 150 500 650] in una MediaBox a origine [50 50].
      await page.getByTestId('viewer-page-input').fill('2')
      await page.keyboard.press('Enter')
      await expect.poll(() => probe(2, [[320, 420], [360, 420], [320, 460]]), { timeout: 15_000 }).toMatchObject({
        rotation: 0,
        points: [
          { dark: true, back: [320, 420] },
          { dark: false, back: [360, 420] },
          { dark: false, back: [320, 460] },
        ],
      })
      const second = await probe(2, [])
      expect(second.size[0] / second.size[1]).toBeCloseTo(400 / 500, 2)
      sameBox(second)

      // La rotazione della vista si somma a quella del file e l'overlay la segue.
      await page.getByTestId('viewer-rotate-cw').click()
      await expect.poll(() => probe(2, [[320, 420], [360, 420]]), { timeout: 15_000 }).toMatchObject({
        rotation: 90,
        points: [
          { dark: true, back: [320, 420] },
          { dark: false, back: [360, 420] },
        ],
      })
      await page.keyboard.press('Escape')
    } finally {
      await session.close()
    }
  })

  test('etichette di pagina: «iii (3 di 120)» e salto per etichetta', async () => {
    // i–iv in romano, poi 1–116 in arabo.
    const book = await buildTextPdf(dir, { pages: 120, name: 'libro.pdf', labels: [0, { S: 'r' }, 4, { S: 'D' }] })
    const session = await launchApp({ openFiles: [book] })
    try {
      const { page } = session
      await addFiles(page)
      await page.getByTestId('view-file').click()
      await waitForFirstPage(page)
      const input = page.getByTestId('viewer-page-input')
      await expect(input).toHaveValue('i')
      await expect(page.getByTestId('viewer-page-total')).toHaveText('(1 di 120)')
      await expect(input).toHaveAttribute('aria-label', 'Pagina corrente (etichetta o numero)')

      await input.fill('iii')
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('viewer-page-total')).toHaveText('(3 di 120)')
      await expect(input).toHaveValue('iii')

      // «10» è l'etichetta della quattordicesima pagina.
      await input.fill('10')
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('viewer-page-total')).toHaveText('(14 di 120)')
      await expect(page.getByTestId('viewer-announcer')).toHaveText('Pagina 10 (14 di 120)')
      await expect(page.locator('.page[data-page-number="14"] .textLayer')).toContainText('Pagina 14', { timeout: 15_000 })

      // In inglese.
      await page.keyboard.press('Escape')
      await page.getByTestId('language-select').selectOption('en')
      await page.getByTestId('view-file').click()
      await waitForFirstPage(page)
      await expect(page.getByTestId('viewer-page-total')).toHaveText('(1 of 120)')
      await expect(input).toHaveAttribute('aria-label', 'Current page (label or number)')
      await page.keyboard.press('Escape')
    } finally {
      await session.close()
    }
  })
})
