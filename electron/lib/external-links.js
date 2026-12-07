/**
 * Collegamenti esterni dei documenti: aperti nel browser di sistema solo dopo
 * una conferma che mostra l'indirizzo completo.
 *
 * Il testo visibile di un link in un PDF può dire una cosa e puntare a
 * un'altra: la conferma mostra l'URL vero. Sono ammessi solo `http(s)` e
 * `mailto:`; `file:`, `javascript:` e ogni altro schema sono rifiutati prima
 * di chiedere (docs/studi/VIEWER.md §7.4, RV-8). Il modulo non importa
 * Electron: finestra di conferma e apertura sono iniettate.
 */

import { engineError } from '../../core/errors.js'

/** Schemi che possono lasciare l'applicazione. */
export const EXTERNAL_SCHEMES = ['http:', 'https:', 'mailto:']

/** Oltre questa lunghezza un URL non si mostra né si apre: è quasi certamente un abuso. */
export const MAX_EXTERNAL_URL = 4096

/**
 * Forma normalizzata di un URL apribile, o `null`.
 *
 * Rifiuta anche le credenziali nell'indirizzo (`https://banca.it@altro.example`):
 * servono solo a far sembrare l'host un altro.
 *
 * @param {unknown} value
 * @returns {string | null}
 */
export function externalUrl(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_EXTERNAL_URL) return null
  let url
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (!EXTERNAL_SCHEMES.includes(url.protocol)) return null
  if (url.protocol !== 'mailto:' && (!url.hostname || url.username || url.password)) return null
  return url.href
}

/** Versione accorciata per il messaggio d'errore: l'URL rifiutato può essere enorme. */
const shown = (value) => {
  const text = typeof value === 'string' ? value : String(value)
  return text.length > 200 ? `${text.slice(0, 200)}…` : text
}

/**
 * @param {unknown} value URL chiesto dal renderer
 * @param {object} actions
 * @param {(href: string) => Promise<boolean>} actions.confirm chiede all'utente
 * @param {(href: string) => Promise<void>} actions.open apre nel browser di sistema
 * @returns {Promise<{ok: true, opened: boolean, url: string}>}
 * @throws {import('../../core/errors.js').EngineError} `viewer.linkNotAllowed`
 */
export async function openExternalLink(value, { confirm, open }) {
  const href = externalUrl(value)
  if (!href) throw engineError('viewer.linkNotAllowed', { url: shown(value) })
  if (!(await confirm(href))) return { ok: true, opened: false, url: href }
  await open(href)
  return { ok: true, opened: true, url: href }
}
