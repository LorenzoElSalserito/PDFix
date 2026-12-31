/**
 * Gli strumenti offerti a un assistente: tre letture e uno strumento per ogni
 * operazione del catalogo.
 *
 * Schemi e testi non si scrivono qui: vengono dai descrittori di
 * `core/catalog.js` e dal dizionario inglese dell'interfaccia, così una
 * funzionalità nuova arriva anche agli assistenti.
 */

import { randomUUID } from 'node:crypto'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import {
  DEFAULT_INPUT_EXTENSIONS,
  IMAGE_EXTENSIONS,
  OPERATIONS,
  inputExtensionsOf,
  outputExtensionsOf,
  outputModeOf,
} from '../core/catalog.js'
import { FIELD_PREFIX } from '../core/pdf/forms.js'
import { createTranslator } from '../client/src/i18n/index.js'
import { engineErrorMessage } from '../client/src/lib/errors.js'
import { exists } from './folders.js'
import { ToolError } from './protocol.js'

/**
 * Restano alla persona: password e certificati passerebbero in chiaro
 * all'assistente, e una firma la mette chi firma.
 */
const PERSON_ONLY = new Set(['protect', 'unprotect', 'signature'])

const t = createTranslator('en')

const reads = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
const creates = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }

const DOCUMENT = { type: 'string', description: 'Full path of the PDF, as list_documents gives it.' }

const objectSchema = (properties, required = []) => ({
  type: 'object',
  properties,
  ...(required.length > 0 ? { required } : {}),
  additionalProperties: false,
})

/** Operazione che modifica valori già scritti nel documento: quelli non nominati restano com'erano. */
const editsValues = (operation) => operation.inspect === true && operation.name !== 'formfill'

/** Il parametro ha un valore predefinito che dice la cosa giusta anche senza chiederla? «Tutte le pagine» sì, «pagina 1» no. */
const isRequired = (param) => Boolean(param.required) && param.default !== '1-'

function paramSchema(operation, param) {
  const text = (name, fallback) => t(`params.${operation.name}.${param.key}.${name}`, t(`params.${param.key}.${name}`, fallback))
  const meaning = (value, label) =>
    t(`params.${operation.name}.${param.key}.options.${value}`, t(`params.${param.key}.options.${value}`, label))
  const notes = [text('label', param.label), param.help && text('help', param.help)]
  if (param.type === 'choice') notes.push(param.options.map(({ value, label }) => `${value} = ${meaning(value, label)}`).join('; '))
  if (param.type === 'file') notes.push(`Full path${param.accept ? ` of a ${param.accept.join(', ')} file` : ''}, in an allowed folder.`)
  if (param.visibleWhen) notes.push(`Only with ${param.visibleWhen.key} = ${param.visibleWhen.equals}.`)

  if (editsValues(operation)) notes.push('Without it, the document keeps its own.')

  const schema = { description: notes.filter(Boolean).join('. ').replaceAll('..', '.') }
  if (!isRequired(param) && param.type !== 'file' && !editsValues(operation)) schema.default = param.default
  if (param.type === 'number') return { type: 'number', minimum: param.min, maximum: param.max, ...schema }
  if (param.type === 'boolean') return { type: 'boolean', ...schema }
  if (param.type === 'choice') return { enum: param.options.map((option) => option.value), ...schema }
  return { type: 'string', ...schema }
}

function operationSchema(operation) {
  const properties = {}
  const required = []
  const images = inputExtensionsOf(operation).some((extension) => IMAGE_EXTENSIONS.includes(extension))
  if (operation.maxFiles === 1) {
    properties.document = DOCUMENT
    required.push('document')
  } else {
    properties.documents = {
      type: 'array',
      items: { type: 'string' },
      minItems: operation.minFiles,
      description: `Full paths of the ${images ? 'images' : 'PDFs'}, in the order they should have.`,
    }
    required.push('documents')
  }
  for (const param of operation.params ?? []) {
    properties[param.key] = paramSchema(operation, param)
    if (isRequired(param)) required.push(param.key)
  }
  if (operation.name === 'formfill') {
    properties.fields = {
      type: 'object',
      additionalProperties: { type: ['string', 'boolean'] },
      description: 'Value of each field to fill in, by field name, as get_form_fields gives them. The other fields keep theirs.',
    }
    required.push('fields')
  }
  if (operation.supportsPdfA && !operation.forcesPdfA) {
    properties.pdfa = { type: 'boolean', default: false, description: 'Write the new document as PDF/A-1b, for archiving.' }
  }
  if (outputModeOf(operation) === 'directory') {
    properties.output_folder = {
      type: 'string',
      description: 'Full path of the folder to create for the new files. It must not exist. Without it, one is created next to the first document.',
    }
  } else {
    properties.output = {
      type: 'string',
      description: `Full path of the ${outputExtensionsOf(operation).join(', ')} file to create. It must not exist. Without it, the new file goes next to the first document.`,
    }
  }
  return objectSchema(properties, required)
}

const typeOf = (value) => (Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value)

/** Confronta gli argomenti con lo schema: il motore convertirebbe in silenzio un tipo sbagliato («false» diventerebbe vero). */
function checkArguments({ properties, required = [] }, args) {
  for (const key of Object.keys(args)) {
    if (!Object.hasOwn(properties, key)) throw new ToolError(`Unknown argument: ${key}. Known: ${Object.keys(properties).join(', ')}`)
  }
  for (const key of required) {
    if (args[key] === undefined) throw new ToolError(`Missing argument: ${key}`)
  }
  for (const [key, value] of Object.entries(args)) {
    const { type, enum: values, items, minItems = 0, additionalProperties } = properties[key]
    if (values && !values.includes(value)) throw new ToolError(`${key} must be one of: ${values.join(', ')}`)
    if (type && typeOf(value) !== type) throw new ToolError(`${key} must be of type ${type}`)
    if (items && value.length < minItems) throw new ToolError(`${key} must hold at least ${minItems}`)
    if (items && value.some((item) => typeOf(item) !== items.type)) throw new ToolError(`${key} must hold only values of type ${items.type}`)
    if (additionalProperties && Object.values(value).some((item) => !additionalProperties.type.includes(typeOf(item)))) {
      throw new ToolError(`${key} must hold only values of type ${additionalProperties.type.join(' or ')}`)
    }
  }
}

/** L'esito del motore, o il suo errore in inglese. */
function outcome(result) {
  if (result.ok) return result
  throw new ToolError(engineErrorMessage(result, t, 'The document could not be processed.'))
}

/** Il motore per una sola richiesta: annullata, si ferma e non lascia proseguire chi lo aspettava. */
function engineFor(engine, signal) {
  return async (request, kind) => {
    signal.throwIfAborted()
    signal.addEventListener('abort', engine.dispose, { once: true })
    try {
      const result = await engine.run(request, { kind })
      signal.throwIfAborted()
      return outcome(result)
    } finally {
      signal.removeEventListener('abort', engine.dispose)
    }
  }
}

/**
 * Dà al risultato il suo nome, o torna `false` se nel frattempo qualcuno l'ha
 * preso. `rename` da solo sostituirebbe quel file: prima si prenota il nome con
 * un file vuoto, che si crea soltanto se non c'è. Una cartella con qualcosa
 * dentro non si sostituisce in nessun caso.
 */
async function place(temporary, target, isFolder) {
  try {
    if (!isFolder) await writeFile(target, '', { flag: 'wx' })
  } catch (error) {
    if (error.code === 'EEXIST') return false
    throw error
  }
  try {
    await rename(temporary, target)
    return true
  } catch (error) {
    if (!isFolder) await rm(target, { force: true })
    else if (await exists(target)) return false
    throw error
  }
}

/**
 * Esegue l'operazione su un nome provvisorio e lo cambia alla fine: chi guarda
 * la cartella vede il risultato intero o niente, anche se il lavoro si ferma.
 */
async function produce(run, folders, operation, files, args) {
  const toFolder = outputModeOf(operation) === 'directory'
  const [extension] = toFolder ? [''] : outputExtensionsOf(operation)
  const asked = toFolder ? args.output_folder : args.output
  if (asked !== undefined && !toFolder && path.extname(asked).toLowerCase() !== extension) {
    throw new ToolError(`output must end with ${extension}`)
  }
  const near = path.dirname(files[0])
  const base = path.basename(files[0], path.extname(files[0]))
  const chooseName = () => (asked === undefined ? folders.freeName(near, `${base}-${operation.name}`, extension) : folders.fresh(asked))
  let target = await chooseName()
  const temporary = path.join(path.dirname(target), `.pdfix-${randomUUID()}${extension}`)

  const params = {}
  for (const param of operation.params ?? []) {
    if (args[param.key] === undefined) continue
    params[param.key] = param.type === 'file' ? await folders.existing(args[param.key]) : args[param.key]
  }
  for (const [name, value] of Object.entries(args.fields ?? {})) params[`${FIELD_PREFIX}${name}`] = value

  try {
    if (toFolder) await mkdir(temporary)
    const { ok: _ok, operation: _name, output: _output, outputs, ...result } = await run({
      operation: operation.name,
      files,
      params,
      pdfa: args.pdfa === true,
      ...(toFolder ? { outputDir: temporary } : { output: temporary }),
    })
    while (!(await place(temporary, target, toFolder))) target = await chooseName()
    return { output: target, ...(outputs ? { files: outputs.map((file) => path.join(target, path.basename(file))) } : {}), ...result }
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}

/** Rifiuta ciò che il motore ignorerebbe o convertirebbe in silenzio: un campo che non c'è, «no» in una casella. */
async function assertFields(run, file, fields) {
  const known = new Map((await run({ files: [file] }, 'describe')).document.fields.map((field) => [field.name, field.type]))
  for (const [name, value] of Object.entries(fields)) {
    const type = known.get(name)
    if (!type) throw new ToolError(`No such field: ${name}. The document has: ${[...known.keys()].join(', ') || 'none'}`)
    if (type === 'other') throw new ToolError(`${name} is a button or a signature: it cannot be filled in`)
    const wanted = type === 'boolean' ? 'boolean' : 'string'
    if (typeof value !== wanted) throw new ToolError(`${name} must be of type ${wanted}`)
  }
}

function readingTools(engine, folders) {
  const describe = async (document, signal) =>
    (await engineFor(engine, signal)({ files: [await folders.existing(document)] }, 'describe')).document
  return [
    {
      name: 'list_documents',
      title: 'List documents',
      description: 'PDFs and images (JPG, PNG) in the folders the person opened to assistants, subfolders included: path, size and date.',
      inputSchema: objectSchema({
        folder: { type: 'string', description: 'Full path of one folder. Without it, every allowed folder.' },
        name: { type: 'string', description: 'Only files whose name contains this text.' },
      }),
      annotations: reads,
      run: (args) => folders.list({ ...args, extensions: [...DEFAULT_INPUT_EXTENSIONS, ...IMAGE_EXTENSIONS] }),
    },
    {
      name: 'get_document',
      title: 'Describe a PDF',
      description: 'Number of pages, page sizes, title, author, subject, keywords and number of form fields of a PDF. It does not read the text.',
      inputSchema: objectSchema({ document: DOCUMENT }, ['document']),
      annotations: reads,
      run: async ({ document }, signal) => {
        const { fields, ...rest } = await describe(document, signal)
        return { ...rest, form_fields: fields.length }
      },
    },
    {
      name: 'get_form_fields',
      title: 'Read the fields of a form',
      description: 'Name, type, current value and options of each field of a PDF form.',
      inputSchema: objectSchema({ document: DOCUMENT }, ['document']),
      annotations: reads,
      run: async ({ document }, signal) => (await describe(document, signal)).fields,
    },
  ]
}

/** Operazioni che un assistente può ricevere, con le funzionalità spente nelle preferenze tolte. */
const offeredOperations = (settings) =>
  OPERATIONS.filter(({ name, hidden }) => !hidden && !PERSON_ONLY.has(name) && settings.features[name] !== false)

/**
 * @param {object} context
 * @param {object} context.settings preferenze normalizzate
 * @param {Awaited<ReturnType<typeof import('./folders.js').openFolders>>} context.folders
 * @param {{run: Function}} context.engine
 * @returns {import('./protocol.js').McpTool[]}
 */
export function toolsFor({ settings, folders, engine }) {
  const tools = readingTools(engine, folders)
  if (settings.assistantAccess === 'write') {
    for (const operation of offeredOperations(settings)) {
      tools.push({
        name: operation.name,
        title: t(`operations.${operation.name}.label`, operation.label),
        description: `${t(`operations.${operation.name}.description`, operation.description)} The original documents stay as they are.`,
        inputSchema: operationSchema(operation),
        annotations: creates,
        run: async (args, signal) => {
          const run = engineFor(engine, signal)
          const files = []
          for (const document of args.documents ?? [args.document]) files.push(await folders.existing(document))
          if (args.fields) await assertFields(run, files[0], args.fields)
          const kept = editsValues(operation) ? (await run({ operation: operation.name, files }, 'inspect')).params : []
          return produce(run, folders, operation, files, { ...Object.fromEntries(kept.map((param) => [param.key, param.default])), ...args })
        },
      })
    }
  }
  return tools.map((tool) => ({
    ...tool,
    run: async (args, signal) => {
      checkArguments(tool.inputSchema, args)
      return tool.run(args, signal)
    },
  }))
}
