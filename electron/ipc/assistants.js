/**
 * Canali IPC per gli assistenti IA: il comando che avvia il server MCP e la
 * scelta delle cartelle da aprire loro.
 */

import { app, dialog, ipcMain } from 'electron'
import { assistantLaunch, installAssistantServer } from '../lib/assistant-server.js'
import { fixtureSaveDir } from '../lib/automation.js'
import { assistantServerEntry } from '../lib/paths.js'
import { translator } from '../lib/strings.js'

const server = () => ({ source: assistantServerEntry, dataDir: app.getPath('userData') })

export function registerAssistantHandlers({ getWindow, settings, assistantFolders }) {
  // Dopo un aggiornamento, gli assistenti già collegati trovano il server nuovo.
  if (settings.all().assistantAccess !== 'off') installAssistantServer(server()).catch(() => {})

  ipcMain.handle('assistants:launch', () => assistantLaunch(server()))

  // La cartella scelta qui entra in un registro: `settings:set` accetta solo
  // quelle, e una pagina compromessa non può aprirne altre agli assistenti.
  ipcMain.handle('assistants:choose-folder', async () => {
    const fixture = fixtureSaveDir()
    const folder = fixture ?? (await chooseFolder())
    if (folder) assistantFolders.allow(folder)
    return folder
  })

  async function chooseFolder() {
    const t = translator(settings.all().language)
    const result = await dialog.showOpenDialog(getWindow(), {
      title: t('dialog.assistants.title'),
      properties: ['openDirectory'],
    })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  }
}
