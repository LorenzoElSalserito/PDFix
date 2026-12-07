#!/usr/bin/env node
/**
 * Certifica il pacchetto RPM già costruito.
 *
 * electron-builder costruisce il `.rpm` con FPM, come il `.deb`. Qui si
 * controlla l'artefatto vero: intestazione coerente con il progetto, payload
 * installato da root con i permessi giusti, voce di menu che punta a un
 * eseguibile che il pacchetto installa davvero, digest integri.
 *
 *   npm run verify:rpm                         # .rpm della versione corrente in release/
 *   node scripts/verify-rpm.js percorso/al/file.rpm
 *
 * `rpmlint`, se installato, viene eseguito a titolo informativo.
 */

import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  PKG_NAME,
  TARGET_SUFFIXES,
  currentArtifact,
  currentVersion,
  isEntrypoint,
  paths,
  readJson,
} from './lib/release-meta.js'
import { hasCommand, sh, systemEnv } from './lib/system.js'

/** Campi dell'intestazione letti con `--queryformat`, uno per riga. */
export const HEADER_FIELDS = ['NAME', 'VERSION', 'RELEASE', 'ARCH', 'LICENSE', 'URL', 'SUMMARY', 'VENDOR']

/** Percorsi che il pacchetto deve installare. */
export const REQUIRED_PATHS = ['/opt/PDFix/pdfix', '/opt/PDFix/resources/app.asar']

const QUERY_FORMAT = HEADER_FIELDS.map((field) => `${field}=%{${field}}\\n`).join('')

/** @returns {Map<string, string>} campi dell'intestazione */
export function parseHeader(output) {
  const fields = new Map()
  for (const line of output.split('\n')) {
    const separator = line.indexOf('=')
    if (separator > 0) fields.set(line.slice(0, separator), line.slice(separator + 1).trim())
  }
  return fields
}

/**
 * @param {Map<string, string>} fields
 * @param {{version: string, license: string, homepage: string}} expected
 * @returns {string[]}
 */
export function headerProblems(fields, { version, license, homepage }) {
  const problems = []
  const expect = (field, wanted) => {
    const value = fields.get(field)
    if (value !== wanted) problems.push(`intestazione: ${field} = "${value ?? ''}", atteso "${wanted}"`)
  }
  expect('NAME', PKG_NAME)
  expect('VERSION', version)
  expect('LICENSE', license)
  expect('URL', homepage)
  for (const field of ['RELEASE', 'ARCH', 'SUMMARY']) {
    const value = fields.get(field)
    if (!value || value === '(none)') problems.push(`intestazione: ${field} assente`)
  }
  return problems
}

/**
 * Righe di `rpm -qlvp`, nella forma di `ls -l`.
 *
 * @returns {{mode: string, user: string, group: string, path: string, target: string|null}[]}
 */
export function parseListing(output) {
  const entries = []
  for (const line of output.split('\n')) {
    const columns = line.trim().split(/\s+/)
    if (columns.length < 9 || !/^[-dlcbps][rwxsStT-]{9}$/.test(columns[0])) continue
    const [name, target = null] = columns.slice(8).join(' ').split(' -> ')
    entries.push({ mode: columns[0], user: columns[2], group: columns[3], path: name, target })
  }
  return entries
}

/** @returns {string[]} problemi del payload */
export function payloadProblems(entries) {
  const problems = []
  for (const entry of entries) {
    if (entry.user !== 'root' || entry.group !== 'root') {
      problems.push(`proprietario diverso da root:root → ${entry.path} (${entry.user}:${entry.group})`)
    }
    if (entry.mode[0] !== 'l' && entry.mode[8] === 'w') problems.push(`scrivibile da chiunque → ${entry.path}`)
  }
  for (const required of REQUIRED_PATHS) {
    if (!entries.some((entry) => entry.path === required)) problems.push(`file mancante nel payload: ${required}`)
  }
  const executable = entries.find((entry) => entry.path === REQUIRED_PATHS[0])
  if (executable && executable.mode[3] !== 'x') problems.push(`${executable.path} non è eseguibile (${executable.mode})`)
  if (!entries.some((entry) => /^\/usr\/share\/applications\/[^/]+\.desktop$/.test(entry.path))) {
    problems.push('voce di menu (.desktop) mancante')
  }
  if (!entries.some((entry) => /^\/usr\/share\/icons\/hicolor\/[^/]+\/apps\/[^/]+\.png$/.test(entry.path))) {
    problems.push('nessuna icona in /usr/share/icons/hicolor')
  }
  return problems
}

/**
 * La voce di menu deve avviare un eseguibile che esiste dopo l'installazione:
 * un percorso assoluto presente nel payload, oppure un nome che lo script di
 * post-installazione collega in `/usr/bin`.
 *
 * @param {string} desktop contenuto del file .desktop
 * @param {{path: string}[]} entries payload
 * @param {string} scripts output di `rpm -qp --scripts`
 */
export function desktopExecProblems(desktop, entries, scripts) {
  const exec = /^Exec=(.*)$/m.exec(desktop)?.[1]?.trim()
  if (!exec) return ['voce di menu senza Exec']
  const command = exec.startsWith('"') ? exec.slice(1, exec.indexOf('"', 1)) : exec.split(/\s+/)[0]
  if (command.startsWith('/')) {
    return entries.some((entry) => entry.path === command) ? [] : [`la voce di menu avvia ${command}, che il pacchetto non installa`]
  }
  return scripts.includes(`/usr/bin/${command}`)
    ? []
    : [`la voce di menu avvia "${command}", ma nessuno script di installazione lo collega in /usr/bin`]
}

function verify(rpmPath) {
  const version = currentVersion()
  const manifest = readJson(paths.packageJson)
  // `--dbpath` su una cartella vuota: la verifica di un file non deve
  // dipendere dal database RPM dell'host, che su Debian spesso non esiste.
  const dbPath = mkdtempSync(path.join(tmpdir(), 'pdfix-rpmdb-'))
  const rpm = (...args) => sh('rpm', ['--dbpath', dbPath, ...args])

  try {
    const problems = []
    problems.push(
      ...headerProblems(parseHeader(rpm('-qp', '--queryformat', QUERY_FORMAT, rpmPath)), {
        version,
        license: manifest.license,
        homepage: manifest.homepage,
      }),
    )

    const entries = parseListing(rpm('-qlvp', rpmPath))
    problems.push(...payloadProblems(entries))

    const desktopEntry = entries.find((entry) => /^\/usr\/share\/applications\/[^/]+\.desktop$/.test(entry.path))
    if (desktopEntry) {
      const desktop = sh('sh', ['-c', 'rpm2cpio "$1" | cpio -i --quiet --to-stdout "$2"', 'sh', rpmPath, `.${desktopEntry.path}`])
      problems.push(...desktopExecProblems(desktop, entries, rpm('-qp', '--scripts', rpmPath)))
    }

    const digests = spawnSync('rpm', ['--dbpath', dbPath, '-K', '--nosignature', rpmPath], { encoding: 'utf8', env: systemEnv() })
    if (digests.status !== 0 || !/digests OK/.test(digests.stdout)) {
      problems.push(`digest non verificati: ${`${digests.stdout}${digests.stderr}`.trim()}`)
    }

    if (hasCommand('rpmlint')) {
      const lint = spawnSync('rpmlint', [rpmPath], { encoding: 'utf8', env: systemEnv() })
      console.log(`rpmlint (informativo):\n${`${lint.stdout}${lint.stderr}`.trim()}`)
    }

    if (problems.length > 0) {
      console.error(`Il pacchetto ${path.basename(rpmPath)} non e' conforme:`)
      for (const problem of problems) console.error(`  - ${problem}`)
      // Niente `process.exit` qui: salterebbe il `finally` e lascerebbe il
      // database temporaneo nella cartella dei temporanei.
      process.exitCode = 1
      return
    }
    console.log(`verify:rpm: ${path.basename(rpmPath)} conforme (versione ${version}, ${entries.length} voci nel payload).`)
  } finally {
    rmSync(dbPath, { recursive: true, force: true })
  }
}

if (isEntrypoint(import.meta.url)) {
  try {
    if (!hasCommand('rpm') || !hasCommand('rpm2cpio') || !hasCommand('cpio')) {
      throw new Error('servono rpm, rpm2cpio e cpio: installa il pacchetto rpm (Debian/Ubuntu: apt install rpm cpio).')
    }
    verify(process.argv[2] ? path.resolve(process.argv[2]) : currentArtifact(TARGET_SUFFIXES.rpm))
  } catch (error) {
    console.error(`verify-rpm: ${error.message}`)
    process.exit(1)
  }
}
