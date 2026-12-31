/**
 * Canali IPC per le preferenze e per il catalogo delle funzionalità.
 *
 * Il renderer non conosce lo schema: lo riceve da qui e genera l'interfaccia.
 */

import { ipcMain } from 'electron'
import { OPTIONAL_OPERATIONS, OPERATIONS } from '../../core/catalog.js'
import {
  APP_FEATURES,
  SETTINGS_FIELDS,
  SETTINGS_SECTIONS,
  effectiveMemoryLimitMb,
  rendererPatch,
  rendererValues,
} from '../lib/settings-schema.js'

function snapshot(settings) {
  const values = rendererValues(settings.all())
  return {
    values,
    fields: SETTINGS_FIELDS,
    sections: SETTINGS_SECTIONS,
    features: [
      ...OPTIONAL_OPERATIONS.map(({ name, label, description }) => ({ name, label, description })),
      ...APP_FEATURES.map(({ name, kind, label, description }) => ({ name, kind, label, description })),
    ],
    effectiveMemoryLimitMb: effectiveMemoryLimitMb(values),
  }
}

/** Operazioni visibili, filtrate dalle funzionalità attive nelle preferenze. */
function enabledOperations(settings) {
  return OPERATIONS.filter((operation) => !operation.hidden).filter(
    (operation) => !operation.optional || settings.isFeatureEnabled(operation.name),
  )
}

export function registerSettingsHandlers({ settings, assistantFolders, onChange }) {
  ipcMain.handle('settings:get', () => snapshot(settings))

  ipcMain.handle('settings:set', (_event, patch) => {
    const known = settings.all().assistantFolders
    settings.set(rendererPatch(patch, (folder) => known.includes(folder) || assistantFolders.has(folder)))
    onChange()
    return snapshot(settings)
  })

  ipcMain.handle('settings:reset', () => {
    // Annullare il ripristino rimette anche le cartelle aperte agli assistenti.
    settings.all().assistantFolders.forEach((folder) => assistantFolders.allow(folder))
    settings.reset()
    onChange()
    return snapshot(settings)
  })

  ipcMain.handle('catalog:operations', () => enabledOperations(settings))
}
