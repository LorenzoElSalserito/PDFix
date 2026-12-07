/**
 * Menu applicativo: costruzione e installazione.
 */

import { app, Menu, shell } from 'electron'
import { applicationMenuTemplate } from './menu-template.js'
import { translator } from './strings.js'

/**
 * @param {object} options
 * @param {() => import('electron').BrowserWindow | null} options.getWindow
 * @param {string} options.homepage
 * @param {{all: () => object}} options.settings fornisce la lingua scelta
 * @param {boolean} [options.viewerOpen] il visualizzatore è aperto: lo zoom va al documento
 */
export function buildApplicationMenu({ getWindow, homepage, settings, viewerOpen = false }) {
  return Menu.buildFromTemplate(
    applicationMenuTemplate({
      isMac: process.platform === 'darwin',
      appName: app.name,
      t: translator(settings.all().language),
      send: (action) => getWindow()?.webContents.send('menu:action', action),
      openHomepage: () => shell.openExternal(homepage),
      viewerOpen,
    }),
  )
}

/**
 * Installa il menu applicativo su ogni piattaforma.
 *
 * Su macOS la barra è di sistema, sempre presente, e senza menu l'applicazione
 * perderebbe anche «Esci» e le scorciatoie standard. Su Windows e Linux il menu
 * serve per le sue scorciatoie (svuota elenco, zoom) e la finestra ne nasconde
 * la barra (`window.js`). Lì le scorciatoie del menu scattano solo se la pagina
 * non ha già gestito il tasto: `Ctrl+Backspace` in un campo di testo cancella
 * una parola, e `Ctrl+O`/`Ctrl+,` restano del renderer, che li intercetta.
 */
export function installApplicationMenu(options) {
  Menu.setApplicationMenu(buildApplicationMenu(options))
}
