/**
 * Canali IPC per la selezione dei file.
 *
 * Ogni file che l'utente sceglie o trascina entra nel registro dei documenti:
 * è l'elenco dei percorsi di cui il renderer può poi chiedere i byte.
 *
 * Un rifiuto non diventa una Promise rifiutata: Electron ne passerebbe al
 * renderer solo il testo, italiano e senza codice. Torna invece la busta del
 * motore `{ok: false, code, params, error}`, che l'interfaccia traduce; in
 * caso di successo la risposta resta quella di sempre (elenco, byte, percorso).
 */

import { dialog, ipcMain, shell } from 'electron'
import path from 'node:path'
import { ACCEPTED_EXTENSIONS, describeFiles, droppedFilePath, readPreviewBytes } from '../lib/pdf-files.js'
import { translator } from '../lib/strings.js'
import { revealDocument } from '../lib/reveal.js'
import { engineError, failure } from '../../core/errors.js'
import { fixtureDropDir, fixtureOpenPaths, fixtureParamFile } from '../lib/automation.js'

/** Descrive i file e, solo se tutti validi, li autorizza. */
function admit(documents, filePaths) {
  const files = describeFiles(filePaths)
  documents.allow(files.map((file) => file.path))
  return files
}

export function registerFileHandlers({ getWindow, settings, documents, takeLaunchedFiles }) {
  ipcMain.handle('files:choose', async () => {
    try {
      return await chooseFiles()
    } catch (error) {
      return failure(error)
    }
  })

  ipcMain.handle('files:take-launched', () => {
    try {
      return admit(documents, takeLaunchedFiles())
    } catch (error) {
      return failure(error)
    }
  })

  async function chooseFiles() {
    const fixtures = fixtureOpenPaths()
    if (fixtures) return admit(documents, fixtures)

    const state = settings.all()
    const t = translator(state.language)
    const result = await dialog.showOpenDialog(getWindow(), {
      title: t('dialog.open.title'),
      defaultPath: state.rememberLastFolder && state.lastFolder ? state.lastFolder : undefined,
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: t('dialog.open.documentsAndImages'),
          extensions: ACCEPTED_EXTENSIONS.map((extension) => extension.slice(1)),
        },
        { name: t('dialog.open.documents'), extensions: ['pdf'] },
        { name: t('dialog.open.images'), extensions: ['jpg', 'jpeg', 'png'] },
      ],
    })
    if (result.canceled || result.filePaths.length === 0) return []

    const files = admit(documents, result.filePaths)
    // `lastFolder` è stato interno, non una preferenza mostrata: niente
    // `settings:changed`, che ricaricherebbe catalogo e zoom a ogni scelta.
    if (state.rememberLastFolder) settings.set({ lastFolder: path.dirname(result.filePaths[0]) })
    return files
  }

  /**
   * Sceglie un singolo file per un parametro di operazione — un logo, un
   * allegato — che non fa parte dell'elenco dei documenti da elaborare.
   */
  ipcMain.handle('files:choose-one', async (_event, accept) => {
    const fixture = fixtureParamFile()
    if (fixture) {
      documents.allow(fixture)
      return fixture
    }

    const t = translator(settings.all().language)
    const extensions = (Array.isArray(accept) ? accept : [])
      .map((extension) => String(extension).replace(/^\./, ''))
      .filter(Boolean)

    const result = await dialog.showOpenDialog(getWindow(), {
      title: t('dialog.file.title'),
      properties: ['openFile'],
      ...(extensions.length > 0
        ? { filters: [{ name: t('dialog.file.filter'), extensions }] }
        : {}),
    })
    if (result.canceled || result.filePaths.length === 0) return null
    documents.allow(result.filePaths[0])
    return result.filePaths[0]
  })

  ipcMain.handle('files:bytes', async (_event, filePath) => {
    try {
      return await readPreviewBytes(filePath, documents)
    } catch (error) {
      return failure(error)
    }
  })

  // «Mostra nella cartella» dal banner dell'esito: solo documenti del registro.
  // `shell.showItemInFolder` si legge a ogni chiamata (i test e2e lo sostituiscono).
  ipcMain.handle('files:reveal', (_event, filePath) => {
    try {
      return revealDocument(filePath, { documents, show: (target) => shell.showItemInFolder(target) })
    } catch (error) {
      return failure(error)
    }
  })

  ipcMain.handle('files:describe', (_event, entries) => {
    try {
      if (!Array.isArray(entries)) throw engineError('files.invalidList')
      const dropDir = fixtureDropDir()
      return admit(documents, entries.map((entry) => droppedFilePath(entry, dropDir)))
    } catch (error) {
      // Il trascinamento dice quale file non va, col solo nome: il percorso
      // completo l'utente non l'ha mai visto.
      if (error?.code === 'files.unsupported') {
        return failure(engineError('files.droppedUnsupported', { name: path.basename(error.params.path) }))
      }
      return failure(error)
    }
  })
}
