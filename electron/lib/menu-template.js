/**
 * Struttura del menu applicativo, senza Electron.
 *
 * Le voci non eseguono logica: inoltrano un'azione al renderer, che possiede
 * lo stato dell'interfaccia. Così la stessa azione è disponibile da menu, da
 * scorciatoia e dai pulsanti della pagina senza duplicare comportamento.
 * Separata da `menu.js` per essere verificabile senza avviare Electron.
 */

/**
 * @param {object} options
 * @param {boolean} options.isMac
 * @param {string} options.appName
 * @param {(key: string) => string} options.t traduttore
 * @param {(action: string) => void} options.send inoltra un'azione al renderer
 * @param {() => void} options.openHomepage
 * @param {boolean} [options.viewerOpen] il visualizzatore è aperto nella finestra
 * @returns {object[]} modello per `Menu.buildFromTemplate`
 */
export function applicationMenuTemplate({ isMac, appName, t, send, openHomepage, viewerOpen = false }) {
  return [
    ...(isMac
      ? [{
          label: appName,
          submenu: [
            { label: t('menu.about'), click: () => send('about') },
            { type: 'separator' },
            { label: t('menu.settings'), accelerator: 'Cmd+,', click: () => send('settings') },
            { type: 'separator' },
            { role: 'services', label: t('menu.services') },
            { type: 'separator' },
            { role: 'hide', label: t('menu.hide') },
            { role: 'hideOthers', label: t('menu.hideOthers') },
            { role: 'unhide', label: t('menu.unhide') },
            { type: 'separator' },
            { role: 'quit', label: t('menu.quit') },
          ],
        }]
      : []),
    {
      label: t('menu.file'),
      submenu: [
        { label: t('menu.addFiles'), accelerator: 'CmdOrCtrl+O', click: () => send('open-files') },
        { label: t('menu.clear'), accelerator: 'CmdOrCtrl+Backspace', click: () => send('clear-files') },
        { type: 'separator' },
        ...(isMac
          ? [{ role: 'close', label: t('menu.closeWindow') }]
          : [
              { label: t('menu.settings'), accelerator: 'Ctrl+,', click: () => send('settings') },
              { type: 'separator' },
              { role: 'quit', label: t('menu.quit') },
            ]),
      ],
    },
    {
      label: t('menu.edit'),
      submenu: [
        { role: 'undo', label: t('menu.undo') },
        { role: 'redo', label: t('menu.redo') },
        { type: 'separator' },
        { role: 'cut', label: t('menu.cut') },
        { role: 'copy', label: t('menu.copy') },
        { role: 'paste', label: t('menu.paste') },
        { role: 'selectAll', label: t('menu.selectAll') },
      ],
    },
    {
      label: t('menu.view'),
      submenu: [
        { role: 'reload', label: t('menu.reload') },
        { role: 'toggleDevTools', label: t('menu.devTools') },
        { type: 'separator' },
        ...zoomItems({ t, send, viewerOpen }),
        { type: 'separator' },
        { role: 'togglefullscreen', label: t('menu.fullscreen') },
      ],
    },
    {
      label: t('menu.help'),
      submenu: [
        { label: t('menu.about'), click: () => send('about') },
        { label: t('menu.website'), click: openHomepage },
      ],
    },
  ]
}

/** Acceleratori dei tre comandi di zoom, uguali a quelli dei ruoli di Electron. */
export const ZOOM_ACCELERATORS = {
  reset: 'CommandOrControl+0',
  in: 'CommandOrControl+Plus',
  inEqual: 'CommandOrControl+=',
  out: 'CommandOrControl+-',
}

/**
 * Voci di zoom del menu *Visualizza*.
 *
 * Senza visualizzatore sono i ruoli di Chromium (zoom dell'interfaccia). Con
 * il visualizzatore aperto gli stessi tasti inoltrano `zoom-in`, `zoom-out` e
 * `zoom-reset` al renderer, che li applica al documento (DESIGN-BRIEF §13.1):
 * un solo percorso su tutte le piattaforme, qualunque sia l'ordine fra menu e
 * pagina nel ricevere il tasto.
 */
function zoomItems({ t, send, viewerOpen }) {
  if (viewerOpen) {
    return [
      { id: 'zoom-reset', label: t('menu.resetZoom'), accelerator: ZOOM_ACCELERATORS.reset, click: () => send('zoom-reset') },
      { id: 'zoom-in', label: t('menu.zoomIn'), accelerator: ZOOM_ACCELERATORS.in, click: () => send('zoom-in') },
      {
        id: 'zoom-in-equal',
        label: t('menu.zoomIn'),
        accelerator: ZOOM_ACCELERATORS.inEqual,
        visible: false,
        click: () => send('zoom-in'),
      },
      { id: 'zoom-out', label: t('menu.zoomOut'), accelerator: ZOOM_ACCELERATORS.out, click: () => send('zoom-out') },
    ]
  }
  return [
    { id: 'zoom-reset', role: 'resetZoom', label: t('menu.resetZoom') },
    { id: 'zoom-in', role: 'zoomIn', label: t('menu.zoomIn') },
    // Il ruolo risponde a Ctrl/Cmd+Più, che sulle tastiere comuni richiede
    // anche Maiusc: questa voce invisibile accetta il tasto «=» da solo.
    { id: 'zoom-in-equal', role: 'zoomIn', label: t('menu.zoomIn'), accelerator: ZOOM_ACCELERATORS.inEqual, visible: false },
    { id: 'zoom-out', role: 'zoomOut', label: t('menu.zoomOut') },
  ]
}
