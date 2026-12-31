/**
 * Assistenti IA: ciò che la persona sceglie nelle preferenze è ciò che un
 * assistente può fare. Il server parte dalla configurazione copiata dalla
 * finestra, con l'eseguibile vero dell'applicazione.
 */

import { expect, test } from '@playwright/test'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fixtures, launchApp, pageCountOf } from './helpers.js'

const { startAssistantServer } = createRequire(import.meta.url)('../test/mcp-client.cjs')

test('acceso nelle preferenze, un assistente unisce due PDF della cartella aperta; spento, non entra', async () => {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'pdfix-assistenti-')))
  const folder = path.join(root, 'Da unire')
  mkdirSync(folder)
  copyFileSync(fixtures.first, path.join(folder, 'uno.pdf'))
  copyFileSync(fixtures.second, path.join(folder, 'due.pdf'))
  const session = await launchApp({ saveDir: folder })
  let server
  try {
    const { app, page } = session
    const access = page.getByTestId('assistants-access')
    await page.getByTestId('settings-open').click()
    await expect(access).toHaveValue('off')
    await access.selectOption('write')
    await page.getByTestId('assistants-add-folder').click()
    await expect(page.getByTestId('assistants-folder')).toHaveText(folder)
    await page.getByTestId('assistants-format').selectOption('json')
    await page.getByTestId('assistants-copy').click()
    await expect(page.getByTestId('assistants-copy')).toHaveText('Copiata')
    const config = await app.evaluate(({ clipboard }) => clipboard.readText())
    // Gli appunti di Windows scrivono gli a capo come CR LF.
    expect(config.replaceAll('\r\n', '\n')).toBe(await page.getByTestId('assistants-config').textContent())
    await page.getByTestId('settings-save').click()
    await expect(page.getByTestId('settings-dialog')).toHaveCount(0)

    server = startAssistantServer(JSON.parse(config).mcpServers.pdfix)
    const { documents } = await server.call('list_documents')
    expect(documents.map((item) => path.basename(item.path))).toEqual(['due.pdf', 'uno.pdf'])
    const { output } = await server.call('merge', { documents: [path.join(folder, 'uno.pdf'), path.join(folder, 'due.pdf')] })
    expect(await pageCountOf(output)).toBe((await pageCountOf(fixtures.first)) + (await pageCountOf(fixtures.second)))
    await expect(server.call('get_document', { document: fixtures.first })).rejects.toThrow('outside the folders')

    // Riaperte, le preferenze sono quelle salvate; spegnere vale per chi è già collegato.
    await page.getByTestId('settings-open').click()
    await expect(page.getByTestId('assistants-folder')).toHaveText(folder)
    await access.selectOption('off')
    await page.getByTestId('settings-save').click()
    await expect(page.getByTestId('settings-dialog')).toHaveCount(0)
    await expect(server.call('list_documents')).rejects.toThrow('ended (1)')
    expect(existsSync(output)).toBe(true)
  } finally {
    server?.kill()
    await session.close()
    rmSync(root, { recursive: true, force: true })
  }
})

test('la sezione si usa da tastiera e ogni comando ha un nome', async () => {
  const folder = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'pdfix-assistenti-')))
  const session = await launchApp({ saveDir: folder })
  try {
    const { page } = session
    await page.getByTestId('settings-open').click()
    const access = page.getByTestId('assistants-access')
    await access.selectOption('read')
    await page.getByTestId('assistants-add-folder').click()
    await expect(page.getByTestId('assistants-config')).toBeVisible()

    await expect(access).toHaveAccessibleDescription('Elenco dei file, numero e formato delle pagine, metadati e campi dei moduli.')
    await access.focus()
    for (const name of [`Togli ${folder}`, 'Aggiungi una cartella…', 'Assistente da collegare', 'Configurazione da copiare', 'Copia']) {
      await page.keyboard.press('Tab')
      const focused = page.locator(':focus')
      await expect(focused).toHaveAccessibleName(name)
      // Il fuoco si vede: un anello, disegnato con un contorno o con un'ombra.
      expect(await focused.evaluate((element) => {
        const { outlineStyle, boxShadow } = getComputedStyle(element)
        return outlineStyle !== 'none' || boxShadow !== 'none'
      })).toBe(true)
    }
  } finally {
    await session.close()
    rmSync(folder, { recursive: true, force: true })
  }
})

test('una pagina non può aprire agli assistenti una cartella che nessuno ha scelto', async () => {
  const session = await launchApp()
  try {
    const values = await session.page.evaluate(async () => {
      const { values: current } = await window.pdfix.settings.get()
      return (await window.pdfix.settings.set({ ...current, assistantAccess: 'read', assistantFolders: ['/'] })).values
    })
    expect(values.assistantAccess).toBe('read')
    expect(values.assistantFolders).toEqual([])
  } finally {
    await session.close()
  }
})
