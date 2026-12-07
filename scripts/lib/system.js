/**
 * Strumenti di sistema richiamati dagli script di packaging.
 *
 * Tutti gli script che leggono l'output di `dpkg-deb`, `rpm`, `ldd`, `tar` e
 * simili passano da qui: su una macchina con la lingua di sistema italiana quei
 * programmi rispondono in italiano, e un'espressione regolare scritta per
 * l'inglese smetterebbe di riconoscere errori e campi senza segnalare nulla.
 */

import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

/** Ambiente con la lingua dei programmi di sistema fissata all'inglese. */
export function systemEnv(env = process.env) {
  return { ...env, LC_ALL: 'C' }
}

/**
 * Esegue un comando e ne restituisce lo standard output; un'uscita diversa da
 * zero diventa un'eccezione che riporta il comando e il suo errore.
 */
export function sh(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options, env: systemEnv(options.env) })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} → exit ${result.status}\n${result.stderr || result.stdout}`)
  }
  return result.stdout
}

/**
 * Percorso assoluto di un comando nel PATH corrente, `null` se manca.
 *
 * Serve quando il comando va richiamato da un processo a cui il PATH
 * dell'host è stato tolto di proposito.
 */
export function resolveCommand(command) {
  const result = spawnSync('sh', ['-c', 'command -v "$1"', 'sh', command], { encoding: 'utf8' })
  const found = result.status === 0 ? result.stdout.trim() : ''
  return found.startsWith('/') ? found : null
}

/** Vero se il comando è raggiungibile dal PATH corrente. */
export function hasCommand(command) {
  return spawnSync('command', ['-v', command], { shell: true, encoding: 'utf8' }).status === 0
}

/**
 * Cartella temporanea su disco per la catena di packaging.
 *
 * `/tmp` può essere un tmpfs di pochi GB: electron-builder, l'estrazione di
 * AppImage, snap, .deb e .rpm e le suite e2e sui pacchetti lo riempiono in
 * fretta. `PDFIX_BUILD_TMPDIR` permette di scegliere un'altra posizione.
 *
 * @returns {string} percorso assoluto, creato se non esiste
 */
export function buildTmpDir(env = process.env) {
  const dir = path.resolve(env.PDFIX_BUILD_TMPDIR || path.join(homedir(), '.cache', 'pdfix-build', 'tmp'))
  mkdirSync(dir, { recursive: true })
  return dir
}
