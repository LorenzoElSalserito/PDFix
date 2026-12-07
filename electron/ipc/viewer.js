/**
 * Canali IPC del visualizzatore: byte dei documenti a intervalli e link
 * esterni con conferma.
 *
 * Come i canali dei file, un rifiuto non diventa una Promise rifiutata ma la
 * busta `{ok: false, code, params, error}`, che il renderer traduce.
 */

import { dialog, ipcMain, shell } from 'electron'
import { failure } from '../../core/errors.js'
import { createViewerFiles, releaseWithPage } from '../lib/viewer-files.js'
import { openExternalLink } from '../lib/external-links.js'
import { createViewerPresence } from '../lib/viewer-presence.js'
import { translator } from '../lib/strings.js'
import { fixtureExternalAnswer, isAutomated } from '../lib/automation.js'

export function registerViewerHandlers({ getWindow, settings, documents, onViewerPresence = () => {} }) {
  const files = createViewerFiles({ documents })
  const watched = new Set()

  /** Pagina che chiama; alla prima richiesta i suoi handle si legano alla sua vita. */
  function ownerOf(event) {
    const contents = event.sender
    const owner = contents.id
    if (!watched.has(owner)) {
      watched.add(owner)
      releaseWithPage(files, contents)
      contents.once('destroyed', () => watched.delete(owner))
    }
    return owner
  }

  const guarded = (handler) => async (event, ...args) => {
    try {
      return await handler(ownerOf(event), ...args)
    } catch (error) {
      return failure(error)
    }
  }

  ipcMain.handle('viewer:open', guarded((owner, filePath) => files.open(owner, filePath)))
  ipcMain.handle('viewer:read', guarded((owner, handle, begin, end) => files.read(owner, handle, begin, end)))
  ipcMain.handle('viewer:close', guarded((owner, handle) => files.close(owner, handle)))

  // Il renderer dice quando il visualizzatore è aperto: il menu instrada allora
  // lo zoom al documento (`viewer-presence.js`).
  const presence = createViewerPresence({ onChange: onViewerPresence })
  ipcMain.handle('viewer:presence', (event, open) => {
    presence.set(event.sender, open === true)
    return true
  })

  ipcMain.handle('viewer:open-external', async (_event, url) => {
    try {
      return await openExternalLink(url, {
        // Sotto test nessuna finestra nativa: la risposta arriva dall'ambiente.
        confirm: isAutomated() ? async () => fixtureExternalAnswer() === 'open' : confirm,
        open: (href) => shell.openExternal(href),
      })
    } catch (error) {
      return failure(error)
    }
  })

  async function confirm(href) {
    const t = translator(settings.all().language)
    const options = {
      type: 'question',
      title: t('external.title'),
      message: t('external.title'),
      detail: `${t('external.message')}\n\n${href}`,
      buttons: [t(href.startsWith('mailto:') ? 'external.openMail' : 'external.open'), t('external.cancel')],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    }
    const window = getWindow()
    const { response } = window ? await dialog.showMessageBox(window, options) : await dialog.showMessageBox(options)
    return response === 0
  }
}
