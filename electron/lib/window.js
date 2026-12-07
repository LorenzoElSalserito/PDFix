/**
 * Creazione della finestra principale.
 *
 * Il renderer gira isolato: niente Node, contesto separato, sandbox attiva.
 * L'unica superficie esposta è quella dichiarata nel preload.
 */

import { BrowserWindow, screen } from 'electron'
import { existsSync } from 'node:fs'
import { preloadScript, rendererIndex, windowIcon } from './paths.js'
import { guardNavigation } from './web-security.js'

/**
 * Dimensione minima supportata: l'interfaccia deve restare usabile su uno
 * schermo 800×600, che è il fondo scala dichiarato.
 */
export const MIN_WINDOW_SIZE = { width: 800, height: 600 }

/**
 * Dimensione iniziale: comoda sui monitor grandi, ma mai più grande dell'area
 * di lavoro disponibile — su uno schermo 800×600 la finestra si adatta invece
 * di nascere fuori misura.
 */
export function initialWindowSize(workArea) {
  return {
    width: Math.max(MIN_WINDOW_SIZE.width, Math.min(1080, workArea.width)),
    height: Math.max(MIN_WINDOW_SIZE.height, Math.min(780, workArea.height)),
  }
}

/**
 * @param {object} [options]
 * @param {string} [options.devServerUrl]
 * @param {() => number} [options.zoomFactor] fattore di zoom in vigore
 * @param {string} [options.backgroundColor] colore prima del primo disegno
 * @param {boolean} [options.deferShow] la finestra viene mostrata da chi chiama
 *   (lo splash), non appena pronta
 */
export function createMainWindow({ devServerUrl, zoomFactor = () => 1, backgroundColor, deferShow = false } = {}) {
  const { width, height } = initialWindowSize(screen.getPrimaryDisplay().workAreaSize)
  const window = new BrowserWindow({
    width,
    height,
    minWidth: MIN_WINDOW_SIZE.width,
    minHeight: MIN_WINDOW_SIZE.height,
    show: false,
    backgroundColor,
    title: 'PDFix',
    ...(existsSync(windowIcon) ? { icon: windowIcon } : {}),
    webPreferences: {
      preload: preloadScript,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      // Chromium rallenta timer e ridisegni quando la finestra e' coperta o
      // lo schermo e' bloccato: per un'applicazione che l'utente lascia in
      // secondo piano durante un'elaborazione lunga e' un comportamento
      // sbagliato, e rende non deterministici anche i test end-to-end.
      backgroundThrottling: false,
    },
  })

  // Su Windows e Linux il menu applicativo esiste solo per le sue scorciatoie:
  // la barra di Chromium non si mostra, nemmeno con Alt, perché ogni comando
  // è già nell'interfaccia. Su macOS la barra è di sistema e questo non ha effetto.
  window.setMenuBarVisibility(false)

  // La finestra nasce nascosta per evitare il lampo di pagina bianca. Di
  // norma la si mostra al primo disegno utile, ma `ready-to-show` dipende dal
  // compositore: con lo schermo bloccato, o su sessioni grafiche minime, puo'
  // non arrivare mai e l'applicazione resterebbe invisibile. Il caricamento
  // della pagina e' il ripiego che garantisce comunque la comparsa.
  const reveal = () => {
    if (deferShow) return
    if (!window.isDestroyed() && !window.isVisible()) window.show()
  }
  window.once('ready-to-show', reveal)

  window.webContents.on('did-finish-load', () => {
    // Lo zoom va riapplicato a ogni caricamento, con il valore in vigore in
    // quel momento: un reload lo azzererebbe.
    window.webContents.setZoomFactor(zoomFactor())
    reveal()
  })

  guardNavigation(window.webContents)

  if (devServerUrl) window.loadURL(devServerUrl)
  else window.loadFile(rendererIndex)

  return window
}
