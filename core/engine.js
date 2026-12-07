/**
 * Registro delle operazioni ed esecutore del motore PDF.
 *
 * Il motore non conosce Electron: riceve una richiesta serializzabile e
 * restituisce un risultato serializzabile. Questo lo rende utilizzabile in tre
 * contesti — processo figlio dell'app, test unitari, uso da script — senza
 * modifiche.
 *
 * Aggiungere una funzionalità significa aggiungere il descrittore nel catalogo,
 * scrivere il modulo in `core/operations/` e registrarlo qui.
 */

import { access, constants } from 'node:fs/promises'
import path from 'node:path'
import {
  defaultParams,
  inputExtensionsOf,
  isParamVisible,
  maxFilesOf,
  outputExtensionsOf,
  outputModeOf,
} from './catalog.js'
import { engineError, failure, operationParams } from './errors.js'
import { assertNoInputOverwritten } from './paths.js'
import mergeOperation from './operations/merge.js'
import convertOperation from './operations/convert.js'
import extractOperation from './operations/extract.js'
import removeOperation from './operations/remove.js'
import rotateOperation from './operations/rotate.js'
import splitOperation from './operations/split.js'
import nupOperation from './operations/nup.js'
import bookletOperation from './operations/booklet.js'
import resizeOperation from './operations/resize.js'
import cropOperation from './operations/crop.js'
import imagesOperation from './operations/images.js'
import watermarkOperation from './operations/watermark.js'
import stampOperation from './operations/stamp.js'
import batesOperation from './operations/bates.js'
import formFieldsOperation from './operations/formfields.js'
import formFillOperation from './operations/formfill.js'
import formFlattenOperation from './operations/formflatten.js'
import numberingOperation from './operations/numbering.js'
import attachOperation from './operations/attach.js'
import bookmarksOperation from './operations/bookmarks.js'
import splitBookmarksOperation from './operations/splitbookmarks.js'
import metadataOperation from './operations/metadata.js'
import protectOperation from './operations/protect.js'
import unprotectOperation from './operations/unprotect.js'
import signOperation from './operations/sign.js'
import signatureOperation from './operations/signature.js'
import optimizeOperation from './operations/optimize.js'
import diagnosticsOperation from './operations/diagnostics.js'

/** Operazioni distribuite con l'applicazione. */
export const builtinOperations = [
  mergeOperation,
  convertOperation,
  extractOperation,
  removeOperation,
  rotateOperation,
  splitOperation,
  nupOperation,
  bookletOperation,
  resizeOperation,
  cropOperation,
  imagesOperation,
  watermarkOperation,
  stampOperation,
  numberingOperation,
  batesOperation,
  formFieldsOperation,
  formFillOperation,
  formFlattenOperation,
  attachOperation,
  bookmarksOperation,
  splitBookmarksOperation,
  metadataOperation,
  protectOperation,
  unprotectOperation,
  signOperation,
  signatureOperation,
  optimizeOperation,
  diagnosticsOperation,
]

export function createRegistry(operations = builtinOperations) {
  const entries = new Map()

  const registry = {
    register(operation) {
      if (!operation?.name || typeof operation.run !== 'function') {
        throw new Error('Operazione non valida: servono "name" e "run".')
      }
      if (entries.has(operation.name)) {
        throw new Error(`Operazione già registrata: ${operation.name}`)
      }
      entries.set(operation.name, operation)
      return registry
    },

    has(name) {
      return entries.has(name)
    },

    get(name) {
      const operation = entries.get(name)
      if (!operation) throw engineError('request.unknownOperation', { name: String(name) })
      return operation
    },

    /**
     * Descrittori esposti all'interfaccia, senza le funzioni: `inspect` torna
     * il flag del catalogo, perche' il modulo lo sostituisce con la funzione.
     */
    describe() {
      return [...entries.values()]
        .filter((operation) => !operation.hidden)
        .map(({ run, inspect, ...descriptor }) => (inspect ? { ...descriptor, inspect: true } : descriptor))
    },
  }

  for (const operation of operations) registry.register(operation)
  return registry
}

export const registry = createRegistry()

/** Frazione riportata nell'intervallo consentito. */
function clampFraction(value, { min = 0, max = 1, fallback }) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return fallback
  return Math.min(max, Math.max(min, numeric))
}

/** Parametri che identificano un parametro del catalogo in un messaggio. */
function paramParams(descriptor, param) {
  return { ...operationParams(descriptor), param: param.key, paramLabel: param.label }
}

/**
 * Piazzamento di un elemento sulla pagina, in frazioni della pagina stessa.
 *
 * Le frazioni non dipendono dal formato del foglio: la stessa firma finisce
 * nello stesso punto su un A4 e su una lettera, e l'anteprima mostrata
 * all'utente e il documento prodotto restano d'accordo.
 *
 * Un piazzamento arriva dall'anteprima: viene riportato dentro i limiti invece
 * di essere rifiutato, perche' un trascinamento che esce di un capello dal
 * bordo e' un gesto, non un errore. Restano un errore la pagina inesistente e
 * un valore che non e' un piazzamento.
 *
 * @param {{page?: number, x?: number, y?: number, width?: number}} value
 * @param {object} param descrittore del parametro
 * @param {object} [errorParams] parametri dei messaggi d'errore
 */
export function normalizePlacement(value, param, errorParams = { param: param.key, paramLabel: param.label }) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw engineError('param.invalidPlacement', errorParams)
  }
  const fallback = param.default ?? {}

  const page = Math.trunc(Number(value.page ?? fallback.page ?? 1))
  if (!Number.isFinite(page) || page < 1) {
    throw engineError('param.invalidPlacementPage', errorParams)
  }

  return {
    page,
    x: clampFraction(value.x, { fallback: fallback.x ?? 0 }),
    y: clampFraction(value.y, { fallback: fallback.y ?? 0 }),
    width: clampFraction(value.width, { min: 0.01, max: 1, fallback: fallback.width ?? 0.3 }),
  }
}

/** Testo di un parametro, stringa vuota se assente. */
const textValue = (value) => (value === undefined || value === null ? '' : String(value))

/**
 * Completa e verifica i parametri di una operazione.
 *
 * I valori mancanti prendono il valore predefinito del catalogo, quelli fuori
 * scala vengono rifiutati: il motore non deve mai fidarsi di ciò che arriva
 * dall'interfaccia. I parametri non dichiarati (i campi di un modulo letti da
 * `inspect`) passano invariati.
 *
 * @returns {object} parametri normalizzati
 */
export function resolveParams(descriptor, provided = {}) {
  const values = { ...defaultParams(descriptor), ...(provided ?? {}) }

  for (const param of descriptor.params ?? []) {
    if (!isParamVisible(param, values)) continue
    const value = values[param.key]
    const errorParams = paramParams(descriptor, param)

    switch (param.type) {
      case 'number': {
        const numeric = Number(value)
        if (!Number.isFinite(numeric)) throw engineError('param.notNumber', errorParams)
        if (param.min !== undefined && numeric < param.min) {
          throw engineError('param.belowMin', { ...errorParams, min: param.min })
        }
        if (param.max !== undefined && numeric > param.max) {
          throw engineError('param.aboveMax', { ...errorParams, max: param.max })
        }
        values[param.key] = numeric
        break
      }
      case 'choice':
        if (!param.options.some((option) => option.value === value)) {
          throw engineError('param.notAllowed', errorParams)
        }
        break
      case 'boolean':
        values[param.key] = Boolean(value)
        break
      case 'placement':
        values[param.key] = normalizePlacement(value, param, errorParams)
        break
      case 'file': {
        const filePath = textValue(value).trim()
        if (filePath === '' && param.required) throw engineError('param.fileRequired', errorParams)
        const accepted = param.accept ?? []
        if (filePath !== '' && accepted.length > 0 && !accepted.includes(path.extname(filePath).toLowerCase())) {
          throw engineError('param.fileWrongType', { ...errorParams, extensions: accepted })
        }
        values[param.key] = filePath
        break
      }
      default: {
        const text = textValue(value)
        if (param.required && text.trim() === '') throw engineError('param.required', errorParams)
        values[param.key] = text
      }
    }
  }

  return values
}

async function assertReadable(filePath) {
  await access(filePath, constants.R_OK).catch(() => {
    throw engineError('files.unreadable', { path: filePath })
  })
}

/** Elenco dei documenti della richiesta, con il numero ammesso dal descrittore. */
function checkFileCount(operation, files) {
  if (files.some((file) => typeof file !== 'string' || file.trim() === '')) {
    throw engineError('files.invalidList')
  }
  if (files.length < operation.minFiles) {
    throw engineError('files.tooFew', { ...operationParams(operation), min: operation.minFiles })
  }
  if (files.length > maxFilesOf(operation)) {
    throw engineError('files.tooMany', { ...operationParams(operation), max: operation.maxFiles })
  }
}

/** Tipo e leggibilità dei documenti in ingresso. */
async function checkInputFiles(operation, files) {
  const accepted = inputExtensionsOf(operation)
  for (const file of files) {
    if (!accepted.includes(path.extname(file).toLowerCase())) {
      throw engineError('files.wrongType', { ...operationParams(operation), extensions: accepted })
    }
    await assertReadable(file)
  }
}

/** Destinazione coerente con il tipo di output dichiarato. */
async function checkDestination(operation, request) {
  if (outputModeOf(operation) === 'directory') {
    if (typeof request.outputDir !== 'string' || request.outputDir.trim() === '') {
      throw engineError('output.missingDir')
    }
    await access(request.outputDir, constants.W_OK).catch(() => {
      throw engineError('output.dirNotWritable', { path: request.outputDir })
    })
    return
  }
  if (typeof request.output !== 'string' || request.output.trim() === '') {
    throw engineError('output.missingPath')
  }
  const accepted = outputExtensionsOf(operation)
  if (!accepted.includes(path.extname(request.output).toLowerCase())) {
    throw engineError('output.wrongExtension', { extensions: accepted })
  }
}

const filesOf = (request) => (Array.isArray(request?.files) ? request.files : [])

/**
 * Verifica la richiesta prima di eseguirla: numero e tipo di file ammessi dal
 * descrittore, leggibilità dei sorgenti, destinazione coerente con il tipo di
 * output dichiarato e diversa da ogni file in ingresso. Un'operazione senza file in ingresso (`minFiles: 0`) non
 * ha né sorgenti né destinazione da verificare.
 *
 * @returns {Promise<{operation: object, params: object}>}
 */
export async function validateRequest(request, activeRegistry = registry) {
  const operation = activeRegistry.get(request?.operation)
  const files = filesOf(request)
  checkFileCount(operation, files)

  const params = resolveParams(operation, request?.params)

  // I file scelti come parametro (un logo, un allegato) non stanno nell'elenco
  // dei documenti: la leggibilità va verificata lo stesso, e qui, non dentro
  // l'operazione.
  const fileParams = (operation.params ?? [])
    .filter((param) => param.type === 'file' && isParamVisible(param, params) && params[param.key])
    .map((param) => params[param.key])
  for (const filePath of fileParams) await assertReadable(filePath)

  if (operation.minFiles > 0) {
    await checkInputFiles(operation, files)
    await checkDestination(operation, request)
    // Con l'uscita a cartella i nomi li decide l'operazione: il controllo
    // equivalente sta dove vengono scritti (`writeParts`, `bates`).
    if (outputModeOf(operation) === 'file') {
      assertNoInputOverwritten([request.output], [...files, ...fileParams])
    }
  }

  return { operation, params }
}

/**
 * Chiede a un'operazione quali parametri servono per il documento scelto.
 *
 * Alcune operazioni non possono dichiarare i propri parametri nel catalogo:
 * compilare un modulo richiede un campo per ogni casella del PDF, che si sa
 * solo dopo aver aperto quel PDF. La forma restituita è la stessa dei parametri
 * del catalogo, così l'interfaccia li disegna senza sapere da dove vengono.
 * I file passano gli stessi controlli di `runRequest`.
 *
 * @returns {Promise<{ok: true, params: object[]} | {ok: false, code: string, params: object, error: string}>}
 */
export async function inspectRequest(request, { registry: activeRegistry = registry } = {}) {
  try {
    const operation = activeRegistry.get(request?.operation)
    if (typeof operation.inspect !== 'function') {
      throw engineError('request.notInspectable', operationParams(operation))
    }
    const files = filesOf(request)
    checkFileCount(operation, files)
    await checkInputFiles(operation, files)
    return { ok: true, params: await operation.inspect({ files }) }
  } catch (error) {
    return failure(error, 'request.inspectFailed')
  }
}

/**
 * Esegue una richiesta e restituisce sempre una busta `{ok, ...}`: gli errori
 * non attraversano il confine di processo come eccezioni.
 *
 * `pdfa` arriva all'operazione solo se il descrittore lo prevede: vero sempre
 * con `forcesPdfA`, su richiesta con `supportsPdfA`, mai negli altri casi.
 *
 * @param {{operation: string, files?: string[], output?: string, outputDir?: string, pdfa?: boolean, params?: object}} request
 * @param {{registry?: object, onProgress?: Function}} [context]
 */
export async function runRequest(request, { registry: activeRegistry = registry, onProgress } = {}) {
  try {
    const { operation, params } = await validateRequest(request, activeRegistry)
    const result = await operation.run({
      files: filesOf(request),
      output: request.output,
      outputDir: request.outputDir,
      pdfa: Boolean(operation.forcesPdfA || (operation.supportsPdfA && request.pdfa)),
      params,
      onProgress,
    })
    return { ok: true, operation: operation.name, ...result }
  } catch (error) {
    return failure(error)
  }
}
