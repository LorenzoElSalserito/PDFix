/** Dettagli d'uso visti nell'applicazione vera. */

import { expect, test } from '@playwright/test'
import path from 'node:path'
import { addFiles, fixtures, launchApp } from './helpers.js'

test('un campo sbagliato si corregge nella finestra, prima di scegliere dove salvare', async () => {
  const session = await launchApp({ openFiles: [fixtures.first] })
  try {
    const { page } = session
    await addFiles(page)
    // Con un file solo il motivo di «Unisci PDF» è scritto sotto i comandi.
    await expect(page.getByTestId('action-reasons')).toContainText('Unisci PDF. Servono almeno 2 file (ne hai 1).')

    await page.getByTestId('action-extract').click()
    const pages = page.getByTestId('param-pages')
    await pages.fill('')
    await page.getByTestId('operation-confirm').click()
    await expect(page.getByTestId('param-pages-error')).toContainText('obbligatorio')
    await expect(pages).toBeFocused()
    await pages.fill('1')
    await expect(page.getByTestId('param-pages-error')).toHaveCount(0)
    await page.getByTestId('operation-confirm').click()
    await expect(page.getByTestId('status-success')).toBeVisible()
    await expect(page.getByTestId('action-extract')).toBeFocused()
  } finally {
    await session.close()
  }
})

test('il ripristino delle preferenze si annulla, cartelle degli assistenti comprese', async () => {
  const session = await launchApp({ saveDir: path.dirname(fixtures.first) })
  try {
    const { page } = session
    await page.getByTestId('settings-open').click()
    await page.getByTestId('field-theme').selectOption('scuro')
    await page.getByTestId('assistants-access').selectOption('read')
    await page.getByTestId('assistants-add-folder').click()
    await page.getByTestId('settings-save').click()

    await page.getByTestId('settings-open').click()
    await page.getByTestId('settings-reset').click()
    await expect(page.getByTestId('assistants-access')).toHaveValue('off')
    await page.getByTestId('settings-undo-reset').click()
    await expect(page.getByTestId('settings-reset')).toBeFocused()
    await expect(page.getByTestId('field-theme')).toHaveValue('scuro')
    await expect(page.getByTestId('assistants-access')).toHaveValue('read')
    await expect(page.getByTestId('assistants-folder')).toHaveCount(1)
  } finally {
    await session.close()
  }
})

test('nella finestra di partenza l’esito si vede senza scorrere, anche da un comando in alto', async () => {
  const session = await launchApp({ openFiles: [fixtures.first], saveDir: path.dirname(fixtures.first) })
  try {
    const { page } = session
    await addFiles(page)
    await page.evaluate(() => scrollTo(0, 0))
    // Da tastiera: Playwright non sposta la pagina per cliccare.
    await page.getByTestId('action-splitbookmarks').evaluate((button) => button.click())
    await expect(page.getByTestId('status-error')).toBeInViewport({ ratio: 1 })

    await page.evaluate(() => scrollTo(0, 0))
    await page.getByTestId('action-optimize').evaluate((button) => button.click())
    const box = page.getByRole('checkbox', { name: 'Rimuovi i metadati' })
    await expect(box).toHaveAccessibleDescription('Toglie titolo, autore e cronologia di produzione.')
    await page.getByTestId('operation-confirm').click()
    await expect(page.getByTestId('status-success')).toBeInViewport({ ratio: 1 })
    await expect(page.getByTestId('status-reveal')).toBeInViewport({ ratio: 1 })
  } finally {
    await session.close()
  }
})

test('con il visualizzatore aperto c’è una sola barra di scorrimento, e la pagina resta dov’era', async () => {
  const session = await launchApp({ openFiles: [fixtures.first] })
  try {
    const { page } = session
    await addFiles(page)
    await page.evaluate(() => scrollTo(0, 120))
    const before = await page.evaluate(() => scrollY)
    expect(before).toBeGreaterThan(0)
    await page.getByTestId('file-name').first().dispatchEvent('dblclick')
    await expect(page.getByTestId('viewer-close')).toBeVisible()
    // Senza la barra della pagina il visualizzatore occupa tutta la larghezza.
    expect(await page.evaluate(() => document.documentElement.clientWidth === innerWidth)).toBe(true)
    await page.getByTestId('viewer-close').click()
    await expect(page.getByTestId('viewer-close')).toHaveCount(0)
    expect(await page.evaluate(() => scrollY)).toBe(before)
  } finally {
    await session.close()
  }
})
