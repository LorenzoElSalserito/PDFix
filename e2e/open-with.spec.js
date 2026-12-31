/** «Apri con PDFix»: il documento passato dal sistema è già nell'elenco. */

import { expect, test } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { fixtures, launchApp } from './helpers.js'

test('i documenti dell’avvio e quelli di un secondo avvio entrano nell’elenco', async () => {
  const session = await launchApp({ args: [fixtures.first] })
  try {
    const { app, page } = session
    await expect(page.getByTestId('file-name')).toHaveText(['1. sample1.pdf'])

    // Come lo manda un gestore dei file con PDFix già aperto.
    await app.evaluate(({ app: electronApp }, url) => electronApp.emit('second-instance', {}, ['pdfix', url], '/'), pathToFileURL(fixtures.second).href)
    await expect(page.getByTestId('file-name')).toHaveText(['1. sample1.pdf', '2. sample2.pdf'])
    await page.getByTestId('action-merge').click()
    await expect(page.getByTestId('status-success')).toBeVisible()
  } finally {
    await session.close()
  }
})

test('un file che non è davvero un PDF viene rifiutato con il motivo', async () => {
  const session = await launchApp({ args: ['non-esiste.pdf'] })
  try {
    await expect(session.page.getByTestId('status-error')).toContainText('non-esiste.pdf')
    await expect(session.page.getByTestId('file-item')).toHaveCount(0)
  } finally {
    await session.close()
  }
})
