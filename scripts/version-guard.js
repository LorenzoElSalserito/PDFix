#!/usr/bin/env node
/**
 * Prova che una build non ha toccato la versione.
 *
 * Costruire i pacchetti non deve mai cambiare la versione: il bump si fa solo
 * su richiesta, con `npm run version:bump`. Questa guardia fotografa i quattro
 * file in cui la versione vive prima della build e li confronta alla fine.
 * Confronta il contenuto, non lo stato di git: in locale quei file possono
 * avere modifiche non ancora committate (una voce nuova nel changelog) senza
 * che la build ne sia responsabile. Del changelog confronta solo le versioni
 * pubblicate (`versionRelevantText`).
 *
 *   node scripts/version-guard.js snapshot <file>   # prima della build
 *   node scripts/version-guard.js check <file>      # dopo: exit 1 se qualcosa è cambiato
 *
 * `scripts/package-linux.js` la usa direttamente; i workflow la chiamano
 * attorno a `package:win` e `package:mac`.
 */

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { isEntrypoint, paths, stringifyJson } from './lib/release-meta.js'
import { VERSION_FILES } from './verify-committed-version.js'

/**
 * Parte del file che un bump riscrive. Del changelog conta solo la storia delle
 * versioni pubblicate: la sezione `[Unreleased]` cambia di continuo durante lo
 * sviluppo (anche mentre gira una build), mentre un bump la consuma e aggiunge
 * l'intestazione della versione nuova, che qui si vede.
 *
 * @param {string} file nome del file della versione
 * @param {string} text contenuto
 */
export function versionRelevantText(file, text) {
  if (file !== 'CHANGELOG.md') return text
  const released = text.search(/^## \[\d/m)
  return released === -1 ? '' : text.slice(released)
}

/**
 * Impronta dei file della versione.
 *
 * @param {string} root radice del repository
 * @returns {Record<string, string|null>} sha256 per file, `null` se il file manca
 */
export function snapshotVersionFiles(root = paths.root) {
  return Object.fromEntries(
    VERSION_FILES.map((file) => {
      const full = path.join(root, file)
      if (!existsSync(full)) return [file, null]
      const text = versionRelevantText(file, readFileSync(full, 'utf8'))
      return [file, createHash('sha256').update(text).digest('hex')]
    }),
  )
}

/** @returns {string[]} file la cui impronta è cambiata fra le due fotografie */
export function changedVersionFiles(before, after) {
  const files = new Set([...Object.keys(before), ...Object.keys(after)])
  return [...files].filter((file) => before[file] !== after[file])
}

/** Messaggio d'errore per una build che ha cambiato la versione, `null` se è tutto a posto. */
export function versionChangeMessage(changed) {
  if (changed.length === 0) return null
  return (
    `la build ha modificato i file della versione: ${changed.join(', ')}. ` +
    'Costruire i pacchetti non deve cambiare la versione: ripristina quei file e usa la catena senza bump ' +
    '(npm run package:linux, package:win, package:mac).'
  )
}

if (isEntrypoint(import.meta.url)) {
  const [command, file] = process.argv.slice(2)
  try {
    if (!file || !['snapshot', 'check'].includes(command)) {
      throw new Error('uso: node scripts/version-guard.js snapshot|check <file>')
    }
    if (command === 'snapshot') {
      writeFileSync(file, stringifyJson(snapshotVersionFiles()), 'utf8')
      console.log(`version-guard: impronta dei file della versione salvata in ${file}.`)
    } else {
      const message = versionChangeMessage(changedVersionFiles(JSON.parse(readFileSync(file, 'utf8')), snapshotVersionFiles()))
      if (message) throw new Error(message)
      console.log('version-guard: i file della versione sono invariati.')
    }
  } catch (error) {
    console.error(`version-guard: ${error.message}`)
    process.exit(1)
  }
}
