/**
 * Canali IPC dell'applicazione in sé: informazioni sulla versione,
 * segnalazione di un problema, pagina delle donazioni e invito mensile.
 */

import { app, ipcMain, shell } from 'electron'
import os from 'node:os'
import { translator } from '../lib/strings.js'
import { CONTACT_EMAIL, buildBugReportUrl } from '../lib/bug-report.js'
import { donationUrl } from '../lib/donation.js'
import { answerAppeal } from '../lib/donation-appeal.js'
import { appealNow, donationAppealAllowed } from '../lib/automation.js'
import { OPERATIONS } from '../../core/catalog.js'
import { engineError, failure } from '../../core/errors.js'

/** Dati che descrivono l'installazione, utili in una segnalazione. */
export function applicationInfo() {
  return {
    name: 'PDFix',
    version: app.getVersion(),
    author: 'Lorenzo De Marco',
    license: 'AGPL-3.0-or-later',
    contact: CONTACT_EMAIL,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: `${process.platform} ${process.arch} (${os.release()})`,
  }
}

/** Funzioni che PDFix offre: le operazioni visibili del catalogo, non un numero scritto a mano. */
const visibleFeatureCount = () => OPERATIONS.filter((operation) => !operation.hidden).length

export function registerAppHandlers({ settings, whenWindowShown }) {
  ipcMain.handle('app:info', () => applicationInfo())

  ipcMain.handle('app:report-bug', async () => {
    const translate = translator(settings.all().language)
    const url = buildBugReportUrl(applicationInfo(), translate)
    await shell.openExternal(url)
    return { ok: true, url }
  })

  // L'importo è facoltativo e solo fra quelli proposti: l'URL nasce qui, mai nel renderer.
  ipcMain.handle('app:donate', async (_event, amount) => {
    const url = donationUrl(amount)
    if (!url) return failure(engineError('request.invalidAmount', { amount: String(amount) }))
    await shell.openExternal(url)
    return { ok: true, url }
  })

  // La risposta arriva a finestra visibile, dopo lo splash: il renderer chiede
  // appena montato, mentre la finestra è ancora nascosta.
  ipcMain.handle('app:appeal', async () => {
    await whenWindowShown?.()
    return answerAppeal({
      settings,
      now: appealNow(),
      allowed: donationAppealAllowed(),
      features: visibleFeatureCount(),
    })
  })
}
