/**
 * Accesso all'API esposta dal preload.
 *
 * Fuori da Electron (test unitari dei componenti, anteprima nel browser)
 * `window.pdfix` non esiste: viene restituito un sostituto inerte, così i
 * componenti restano montabili senza condizionali sparsi nel codice.
 */

import { translate } from './useI18n.js'

const unavailable = async () => ({ ok: false, error: translate('app.engineUnavailable') })

const inertBridge = {
  chooseFiles: async () => [],
  describeDroppedFiles: async () => [],
  chooseFile: async () => null,
  readFileBytes: async () => null,
  revealFile: unavailable,
  run: unavailable,
  diagnostics: unavailable,
  inspect: unavailable,
  operations: async () => [],
  info: async () => ({ name: 'PDFix', version: '0.0.0', author: 'Lorenzo De Marco', license: 'AGPL-3.0-or-later' }),
  reportBug: async () => ({ ok: false }),
  donate: async () => ({ ok: false }),
  // Fuori da Electron l'invito non compare mai.
  appeal: async () => ({ show: false, processed: { month: 0, total: 0 }, upcoming: null, features: 0 }),
  onProgress: () => () => {},
  settings: {
    get: async () => null,
    set: async () => null,
    reset: async () => null,
    onChange: () => () => {},
  },
  assistants: { launch: async () => null, chooseFolder: async () => null },
  launchedFiles: async () => [],
  onFilesLaunched: () => () => {},
  onMenuAction: () => () => {},
  viewer: {
    open: unavailable,
    read: unavailable,
    close: async () => false,
    openExternal: unavailable,
    setPresence: async () => false,
  },
}

export function useBridge() {
  return globalThis.window?.pdfix ?? inertBridge
}
