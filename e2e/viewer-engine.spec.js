/**
 * Fondamenta del visualizzatore (Sprint 9A, storie V.1–V.3), sull'applicazione
 * vera — e, nella build certificata, sul pacchetto: asar, `file://`, sandbox e
 * CSP come li vede l'utente.
 *
 * - Asset offline: l'anteprima della firma usa il loader comune e disegna
 *   JPEG 2000, scansioni CCITT e testo CJK con font non incorporato, che prima
 *   restavano bianchi (problema C9).
 * - Canale a intervalli `viewer:*`: solo documenti autorizzati, limiti, handle
 *   chiusi al ricaricamento.
 * - Link esterni: solo `http(s)`/`mailto`, solo dopo conferma.
 *
 * Ogni sessione chiusa con `close()` verifica anche che la CSP non abbia
 * bloccato nulla (`e2e/helpers.js`).
 */

import { expect, test } from '@playwright/test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { addFiles, fixtures, launchApp } from './helpers.js'
import { writeRenderSamples } from './render-samples.js'

/** Quota di pixel scuri nell'immagine della pagina mostrata dall'anteprima. */
async function darkShare(page) {
  return page.getByTestId('signature-page-image').evaluate(async (image) => {
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
    let dark = 0
    for (let i = 0; i < data.length; i += 4) if (data[i] < 100 && data[i + 3] > 200) dark++
    return dark / (canvas.width * canvas.height)
  })
}

/** Apre la firma sul solo documento caricato: l'anteprima è la pagina disegnata da pdf.js. */
async function anteprimaDi(sample) {
  const session = await launchApp({ openFiles: [sample], paramFile: fixtures.png })
  const { page } = session
  await addFiles(page)
  await page.getByTestId('action-signature').click()
  await page.getByTestId('param-image').click()
  await expect(page.getByTestId('signature-page-image')).toBeVisible()
  await expect(page.getByTestId('signature-page-fallback')).toHaveCount(0)
  return session
}

test.describe('asset offline di pdf.js nell anteprima', () => {
  let dir
  let samples

  test.beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'pdfix-resa-'))
    samples = writeRenderSamples(dir)
  })

  test.afterAll(() => rmSync(dir, { recursive: true, force: true }))

  // Il quadrato nero occupa il 16 % della pagina; senza decodificatore la
  // pagina resta bianca.
  for (const [name, label] of [
    ['jpx', 'un immagine JPEG 2000 (openjpeg.wasm)'],
    ['ccitt', 'una scansione CCITT (jbig2.wasm)'],
  ]) {
    test(`si vede ${label}`, async () => {
      const session = await anteprimaDi(samples[name])
      try {
        expect(await darkShare(session.page)).toBeGreaterThan(0.1)
      } finally {
        await session.close()
      }
    })
  }

  test('si vede il testo giapponese con font CID non incorporato (cMaps)', async () => {
    const session = await anteprimaDi(samples.cid)
    try {
      // Senza cMap pdf.js scarta il font e la pagina resta bianca.
      expect(await darkShare(session.page)).toBeGreaterThan(0.005)
    } finally {
      await session.close()
    }
  })
})

test('il canale a intervalli consegna solo documenti autorizzati', async () => {
  const session = await launchApp({ openFiles: [fixtures.first, fixtures.png] })
  try {
    const { page } = session
    await addFiles(page)
    const expected = [...readFileSync(fixtures.first)]

    const result = await page.evaluate(
      async ({ pdf, png }) => {
        const { viewer } = window.pdfix
        const opened = await viewer.open(pdf)
        const whole = await viewer.read(opened.handle, 0, opened.size)
        const tail = await viewer.read(opened.handle, opened.size - 5, opened.size)
        return {
          opened,
          whole: Array.from(whole),
          tail: Array.from(tail),
          beyondEnd: await viewer.read(opened.handle, 0, opened.size + 1),
          tooLarge: await viewer.read(opened.handle, 0, 4 * 1024 * 1024 + 1),
          notRegistered: await viewer.open('/etc/passwd'),
          notPdf: await viewer.open(png),
          closed: await viewer.close(opened.handle),
          afterClose: await viewer.read(opened.handle, 0, 10),
        }
      },
      { pdf: fixtures.first, png: fixtures.png },
    )

    expect(result.opened).toMatchObject({ size: expected.length, name: 'sample1.pdf' })
    expect(result.whole).toEqual(expected)
    expect(result.tail).toEqual(expected.slice(-5))
    expect(result.beyondEnd).toMatchObject({ ok: false, code: 'viewer.invalidRange' })
    expect(result.tooLarge).toMatchObject({ ok: false, code: 'viewer.invalidRange' })
    expect(result.notRegistered).toMatchObject({ ok: false, code: 'files.notAllowed', params: { path: '/etc/passwd' } })
    expect(result.notPdf).toMatchObject({ ok: false, code: 'files.unsupported' })
    expect(result.closed).toBe(true)
    expect(result.afterClose).toMatchObject({ ok: false, code: 'viewer.unknownHandle' })
  } finally {
    await session.close()
  }
})

test('ricaricare la pagina chiude gli handle rimasti aperti', async () => {
  const session = await launchApp({ openFiles: [fixtures.first] })
  try {
    const { page } = session
    await addFiles(page)
    const { handle } = await page.evaluate((pdf) => window.pdfix.viewer.open(pdf), fixtures.first)

    await page.reload()
    await page.waitForLoadState('domcontentloaded')

    const read = await page.evaluate((id) => window.pdfix.viewer.read(id, 0, 10), handle)
    expect(read).toMatchObject({ ok: false, code: 'viewer.unknownHandle' })
  } finally {
    await session.close()
  }
})

/** Sostituisce `shell.openExternal` per vedere cosa verrebbe aperto (come in shell.spec). */
async function interceptExternal(app) {
  await app.evaluate(({ shell }) => {
    globalThis.__aperti = []
    shell.openExternal = async (url) => {
      globalThis.__aperti.push(url)
    }
  })
  return () => app.evaluate(() => globalThis.__aperti)
}

test('un link esterno confermato si apre nel browser; gli schemi pericolosi mai', async () => {
  const session = await launchApp({ env: { PDFIX_E2E_EXTERNAL_ANSWER: 'open' } })
  try {
    const { app, page } = session
    const opened = await interceptExternal(app)

    const results = await page.evaluate(async () => {
      const { viewer } = window.pdfix
      return {
        https: await viewer.openExternal('https://example.org/guida?p=1'),
        mail: await viewer.openExternal('mailto:qualcuno@example.org'),
        javascript: await viewer.openExternal('javascript:alert(1)'),
        file: await viewer.openExternal('file:///etc/passwd'),
        credentials: await viewer.openExternal('https://banca.example@altro.example/'),
      }
    })

    expect(results.https).toEqual({ ok: true, opened: true, url: 'https://example.org/guida?p=1' })
    expect(results.mail).toMatchObject({ ok: true, opened: true })
    for (const rejected of [results.javascript, results.file, results.credentials]) {
      expect(rejected).toMatchObject({ ok: false, code: 'viewer.linkNotAllowed' })
    }
    expect(await opened()).toEqual(['https://example.org/guida?p=1', 'mailto:qualcuno@example.org'])
  } finally {
    await session.close()
  }
})

test('senza conferma un link esterno non si apre', async () => {
  // Sotto test, senza risposta impostata, la conferma vale «Annulla».
  const session = await launchApp()
  try {
    const { app, page } = session
    const opened = await interceptExternal(app)
    const result = await page.evaluate(() => window.pdfix.viewer.openExternal('https://example.org/'))
    expect(result).toEqual({ ok: true, opened: false, url: 'https://example.org/' })
    expect(await opened()).toEqual([])
  } finally {
    await session.close()
  }
})

test('la guardia della CSP fa fallire il test se la politica blocca qualcosa', async () => {
  // Prova della prova: senza, un ascoltatore rotto lascerebbe passare tutto.
  const session = await launchApp()
  let closed = false
  try {
    // Un'immagine da un host esterno: `img-src` non lo ammette, quindi nessuna
    // richiesta parte e il documento segnala la violazione.
    await session.page.evaluate(() => {
      const image = document.createElement('img')
      image.src = 'https://example.invalid/pixel.png'
      document.body.append(image)
    })
    await expect.poll(() => session.cspViolations().length).toBeGreaterThan(0)
    closed = true
    await expect(session.close()).rejects.toThrow(/Content-Security-Policy/)
  } finally {
    if (!closed) await session.close().catch(() => {})
  }
})
