/**
 * Ponte fra renderer e processo principale.
 *
 * Espone un'API esplicita e chiusa: il renderer non ha accesso a Node, al
 * filesystem né a `ipcRenderer`. Ogni funzione qui corrisponde a un canale
 * registrato in `electron/ipc`.
 */

const { contextBridge, ipcRenderer, webUtils } = require('electron')

/**
 * File trascinato nella finestra, come lo vede il processo principale.
 *
 * `webUtils.getPathForFile` è l'unico modo per risalire dal `File` del renderer
 * al file su disco; per un `File` costruito da uno script restituisce stringa
 * vuota. Il nome viaggia a parte e il main non lo usa mai come percorso: la
 * pagina non può così far passare per trascinato un file scelto da lei.
 */
function droppedFile(file) {
  return { path: webUtils.getPathForFile(file), name: file.name }
}

function subscribe(channel, listener) {
  const handler = (_event, payload) => listener(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

contextBridge.exposeInMainWorld('pdfix', {
  // File
  chooseFiles: () => ipcRenderer.invoke('files:choose'),
  // Documenti con cui il sistema ha aperto PDFix («Apri con», doppio clic).
  launchedFiles: () => ipcRenderer.invoke('files:take-launched'),
  onFilesLaunched: (listener) => subscribe('files:launched', listener),
  describeDroppedFiles: (files) =>
    ipcRenderer.invoke('files:describe', Array.from(files, droppedFile)),
  chooseFile: (accept) => ipcRenderer.invoke('files:choose-one', accept),
  // Byte di un file già scelto o prodotto, per l'anteprima: il renderer non
  // legge dal disco, li riceve dal processo principale che li ha autorizzati.
  // I canali dei file non rifiutano la Promise: un rifiuto arriva come busta
  // `{ok: false, code, params, error}`, che il renderer traduce.
  readFileBytes: (filePath) => ipcRenderer.invoke('files:bytes', filePath),
  // «Mostra nella cartella»: il main apre il file manager solo per i file
  // che conosce (scelti, trascinati o prodotti); stessa busta d'errore.
  revealFile: (filePath) => ipcRenderer.invoke('files:reveal', filePath),

  // Visualizzatore: documenti già autorizzati, letti a intervalli tramite un
  // handle opaco; link esterni aperti solo dopo la conferma del main. Stessa
  // busta d'errore dei canali dei file.
  viewer: {
    open: (filePath) => ipcRenderer.invoke('viewer:open', filePath),
    read: (handle, begin, end) => ipcRenderer.invoke('viewer:read', handle, begin, end),
    close: (handle) => ipcRenderer.invoke('viewer:close', handle),
    openExternal: (url) => ipcRenderer.invoke('viewer:open-external', url),
    // Visualizzatore aperto o chiuso: con il visualizzatore aperto le
    // scorciatoie di zoom del menu arrivano come `menu:action` al documento.
    setPresence: (open) => ipcRenderer.invoke('viewer:presence', open === true),
  },

  // Elaborazione
  run: (request) => ipcRenderer.invoke('pdf:run', request),
  inspect: (request) => ipcRenderer.invoke('pdf:inspect', request),
  diagnostics: () => ipcRenderer.invoke('engine:diagnostics'),
  operations: () => ipcRenderer.invoke('catalog:operations'),
  onProgress: (listener) => subscribe('pdf:progress', listener),

  // Preferenze
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (patch) => ipcRenderer.invoke('settings:set', patch),
    reset: () => ipcRenderer.invoke('settings:reset'),
    onChange: (listener) => subscribe('settings:changed', listener),
  },

  // Assistenti IA: comando che avvia il server MCP (o `null`) e cartelle da aprire loro.
  assistants: {
    launch: () => ipcRenderer.invoke('assistants:launch'),
    chooseFolder: () => ipcRenderer.invoke('assistants:choose-folder'),
  },

  // Applicazione
  info: () => ipcRenderer.invoke('app:info'),
  reportBug: () => ipcRenderer.invoke('app:report-bug'),
  // Importo facoltativo fra 5, 10, 25 e 50 €: l'indirizzo lo costruisce il main.
  donate: (amount) => ipcRenderer.invoke('app:donate', amount),
  // Invito mensile: decide il main, il renderer chiede una volta all'avvio.
  appeal: () => ipcRenderer.invoke('app:appeal'),

  // Menu applicativo
  onMenuAction: (listener) => subscribe('menu:action', listener),
})
