/**
 * Le cartelle che la persona ha aperto agli assistenti.
 *
 * Ogni percorso si confronta nella sua forma reale: un collegamento simbolico
 * dentro una cartella consentita non porta fuori.
 */

import { access, constants, lstat, readdir, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { ToolError } from './protocol.js'

/** Documenti elencati al massimo in una risposta. */
const LIST_LIMIT = 500
/** Oltre questa profondità una cartella non si esplora. */
const MAX_DEPTH = 12

const isInside = (folder, target) => {
  const relative = path.relative(folder, target)
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))
}

export const exists = (target) => lstat(target).then(() => true, () => false)

/**
 * @param {string[]} chosen cartelle scelte nelle preferenze
 */
export async function openFolders(chosen) {
  // Una cartella spostata o su un disco staccato non è un errore: non c'è.
  const folders = (await Promise.all(chosen.map((folder) => realpath(folder).catch(() => null)))).filter(Boolean)

  const refuse = (target) => {
    const where = folders.length > 0 ? `Allowed folders: ${folders.join(', ')}` : 'No folder is allowed yet'
    return new ToolError(`${target} is outside the folders PDFix opens to assistants. ${where}. The person can change them in PDFix, Settings.`)
  }

  function assertAllowed(real, asked) {
    if (!folders.some((folder) => isInside(folder, real))) throw refuse(asked)
    return real
  }

  function assertFullPath(target) {
    if (!path.isAbsolute(target)) throw new ToolError(`Use the full path, as list_documents gives it: ${target}`)
  }

  /** Percorso reale di qualcosa che esiste già. */
  async function existing(target) {
    assertFullPath(target)
    const real = await realpath(target).catch(() => null)
    // Fuori dalle cartelle non si dice nemmeno se un file esiste.
    if (real === null) {
      assertAllowed(path.resolve(target), target)
      throw new ToolError(`Not found: ${target}`)
    }
    return assertAllowed(real, target)
  }

  async function assertWritable(folder) {
    await access(folder, constants.W_OK).catch(() => {
      throw new ToolError(`PDFix cannot write in ${folder}. Ask for a result in another allowed folder.`)
    })
  }

  /** Percorso di qualcosa che ancora non esiste, in una cartella che esiste. */
  async function fresh(target) {
    assertFullPath(target)
    const folder = await existing(path.dirname(target))
    await assertWritable(folder)
    const file = path.join(folder, path.basename(target))
    if (await exists(file)) throw new ToolError(`Already exists: ${file}. PDFix never overwrites a file for an assistant: choose another name.`)
    return file
  }

  /** `nome.pdf`, oppure `nome (2).pdf`, … se è già preso. */
  async function freeName(folder, name, extension) {
    await assertWritable(folder)
    for (let index = 1; ; index++) {
      const candidate = path.join(folder, `${name}${index === 1 ? '' : ` (${index})`}${extension}`)
      if (!(await exists(candidate))) return candidate
    }
  }

  /** Documenti con una delle estensioni, in ordine di percorso. I collegamenti simbolici non si seguono. */
  async function list({ folder, name, extensions }) {
    const roots = folder === undefined ? folders : [await existing(folder)]
    const wanted = name?.toLocaleLowerCase()
    const found = []

    async function visit(current, depth) {
      const entries = await readdir(current, { withFileTypes: true }).catch(() => [])
      for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
        if (found.length > LIST_LIMIT) return
        if (entry.name.startsWith('.')) continue
        const file = path.join(current, entry.name)
        if (entry.isDirectory()) {
          if (depth < MAX_DEPTH) await visit(file, depth + 1)
        } else if (entry.isFile() && extensions.includes(path.extname(entry.name).toLowerCase())) {
          if (wanted && !entry.name.toLocaleLowerCase().includes(wanted)) continue
          const { size, mtime } = await stat(file)
          found.push({ path: file, bytes: size, modified: mtime.toISOString() })
        }
      }
    }

    // Una cartella dentro un'altra già elencata darebbe due volte gli stessi file.
    const outer = roots.filter((root, index) => !roots.some((other, at) => at !== index && isInside(other, root) && (other !== root || at < index)))
    for (const root of outer) await visit(root, 0)
    return { folders: roots, documents: found.slice(0, LIST_LIMIT), more: found.length > LIST_LIMIT }
  }

  return { existing, fresh, freeName, list }
}
