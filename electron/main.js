/**
 * Processo principale di PDFix.
 *
 * Compiti: creare la finestra, installare il menu e la Content-Security-Policy,
 * esporre i canali IPC e tenere in piedi il client del motore PDF. Ogni
 * responsabilità vive in un modulo di `electron/lib`; questo file si limita a
 * comporli.
 */

import { app, BrowserWindow, nativeTheme, session } from 'electron'
import path from 'node:path'
import { engineEntry } from './lib/paths.js'
import { createSettingsStore } from './lib/settings.js'
import { rendererValues, zoomFactorOf } from './lib/settings-schema.js'
import { createEngineClient } from './lib/engine-client.js'
import { createDocumentRegistry } from './lib/document-registry.js'
import { launchedFiles } from './lib/launch-files.js'
import { installContentSecurityPolicy } from './lib/web-security.js'
import { isDarkTheme, windowBackground } from './lib/appearance.js'
import { createMainWindow } from './lib/window.js'
import { startWithSplash } from './lib/splash.js'
import { installApplicationMenu } from './lib/menu.js'
import { isAutomated, overriddenUserDataDir, splashDurationOverride } from './lib/automation.js'
import { registerIpc } from './ipc/index.js'

const HOMEPAGE = 'https://github.com/LorenzoElSalserito/PDFix'

// Il nome vale anche fuori dal pacchetto: senza, in sviluppo il gestore di
// finestre etichetta l'applicazione con il comando che l'ha avviata — sotto
// Linux uno script di shell, con la relativa icona generica.
app.setName('PDFix')

// Sotto test la finestra puo' restare coperta o lo schermo bloccato: Chromium
// smetterebbe di comporre i frame e ogni interazione simulata resterebbe in
// attesa. Questi interruttori valgono solo per l'automazione.
if (isAutomated()) {
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
  app.commandLine.appendSwitch('disable-renderer-backgrounding')
  app.commandLine.appendSwitch('disable-background-timer-throttling')
}

// Deve avvenire prima di `app.whenReady()`: i test end-to-end isolano così le
// preferenze dalla configurazione reale dell'utente.
const userDataOverride = overriddenUserDataDir()
if (userDataOverride) app.setPath('userData', userDataOverride)

// Una sola istanza: la seconda riporta in primo piano quella già aperta.
if (!app.requestSingleInstanceLock()) app.quit()

let mainWindow = null
const getWindow = () => (mainWindow && !mainWindow.isDestroyed() ? mainWindow : null)

const settings = createSettingsStore({ filePath: path.join(app.getPath('userData'), 'settings.json') })

const engine = createEngineClient({
  engineEntry,
  memoryLimitMb: () => settings.memoryLimitMb(),
  timeoutMs: () => settings.all().processTimeoutSec * 1000,
})

const documents = createDocumentRegistry()
/** Cartelle scelte in questa sessione per gli assistenti IA. */
const assistantFolders = createDocumentRegistry()

/** Documenti con cui il sistema ha aperto PDFix, finché l'interfaccia non li ritira. */
const launched = launchedFiles(process.argv, process.cwd())

const devServerUrl = process.env.PDFIX_DEV_SERVER_URL

/** Il tema in vigore è scuro? «sistema» lo chiede al sistema operativo. */
const prefersDark = () => isDarkTheme(settings.all().theme, nativeTheme.shouldUseDarkColors)

function receive(files) {
  launched.push(...files)
  const window = getWindow()
  if (!window) return
  if (files.length > 0) window.webContents.send('files:launched')
  if (window.isMinimized()) window.restore()
  window.focus()
}
app.on('second-instance', (_event, argv, cwd) => receive(launchedFiles(argv, cwd)))
// macOS non passa i documenti come argomenti, nemmeno al primo avvio.
app.on('open-file', (event, file) => {
  event.preventDefault()
  receive(launchedFiles([file], '/'))
})

// La finestra principale è visibile, splash concluso: l'invito mensile aspetta questo.
let markWindowShown
const windowShown = new Promise((resolve) => {
  markWindowShown = resolve
})

app.whenReady().then(() => {
  installContentSecurityPolicy(session.defaultSession, { devServerUrl })

  // Con il visualizzatore aperto le scorciatoie di zoom del menu vanno al
  // documento, non all'interfaccia: il menu si ricostruisce a ogni cambio.
  let viewerOpen = false
  const installMenu = () => installApplicationMenu({ getWindow, homepage: HOMEPAGE, settings, viewerOpen })
  installMenu()

  registerIpc({
    getWindow,
    settings,
    engine,
    documents,
    takeLaunchedFiles: () => launched.splice(0),
    assistantFolders,
    whenWindowShown: () => windowShown,
    onViewerPresence: (open) => {
      viewerOpen = open
      installMenu()
    },
    onChange: () => {
      const values = settings.all()
      // Le voci del menu sono testi del main: seguono la lingua scelta.
      installMenu()
      const window = getWindow()
      if (!window) return
      // Zoom e colore di fondo appartengono alla finestra, non alla pagina.
      window.webContents.setZoomFactor(zoomFactorOf(values))
      window.setBackgroundColor(windowBackground(prefersDark()))
      window.webContents.send('settings:changed', rendererValues(values))
    },
  })

  const windowOptions = (extra = {}) => ({
    devServerUrl,
    zoomFactor: () => zoomFactorOf(settings.all()),
    backgroundColor: windowBackground(prefersDark()),
    ...extra,
  })

  // L'applicazione compare dopo lo splash: tre secondi in cui il processo
  // finisce di inizializzarsi e l'utente vede che qualcosa sta partendo.
  startWithSplash({
    createWindow: (extra) => (mainWindow = createMainWindow(windowOptions(extra))),
    appearance: { dark: prefersDark(), language: settings.all().language },
    ...(splashDurationOverride() === null ? {} : { duration: splashDurationOverride() }),
  }).then(markWindowShown)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) mainWindow = createMainWindow(windowOptions())
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => engine.dispose())
