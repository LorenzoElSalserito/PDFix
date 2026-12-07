#!/usr/bin/env node
/**
 * Build Linux certificata, senza bump di versione.
 *
 * Un solo comando costruisce i pacchetti Linux e li certifica: un artefatto
 * che non supera la certificazione non è pronto.
 *
 *   npm run package:linux                               # build + certificazione
 *   npm run certify:linux                               # solo certificazione di release/
 *   heavy-guard run pdfix-package -- npm run package:linux   # su una macchina condivisa
 *
 * Passi, nell'ordine (il primo che fallisce ferma la catena):
 *  1. icone, build e guardia di coerenza (`package:prepare`);
 *  2. electron-builder per i target Linux del manifesto; l'hook
 *     `afterAllArtifactBuild` rende conforme il .deb e ripara lo snap;
 *  3. ogni formato dichiarato è stato prodotto (`verify:artifacts`);
 *  4. certificazione di .deb, .rpm e snap;
 *  5. runtime inclusi: rilocazione, PATH disattivato, sandbox bwrap
 *     (`smoke:packaged`);
 *  6. suite e2e completa sul payload di ogni formato, isolata allo stesso modo
 *     e sotto display virtuale (`run-packaged-e2e.js --isolated`);
 *  7. in ogni caso, anche dopo un fallimento: i file della versione non sono
 *     cambiati (`version-guard.js`).
 *
 * I temporanei vanno su disco (`~/.cache/pdfix-build/tmp`, o
 * `PDFIX_BUILD_TMPDIR`): `/tmp` può essere un tmpfs troppo piccolo per
 * electron-builder e per l'estrazione di quattro pacchetti.
 */

import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import path from 'node:path'
import { expectedArtifacts } from './verify-release-artifacts.js'
import { changedVersionFiles, snapshotVersionFiles, versionChangeMessage } from './version-guard.js'
import { isEntrypoint, paths, readJson } from './lib/release-meta.js'
import { buildTmpDir, hasCommand } from './lib/system.js'

/** Opzione di `run-packaged-e2e.js` per ciascun target Linux. */
export const E2E_FLAGS = { deb: '--deb', rpm: '--rpm', AppImage: '--appimage', snap: '--snap' }

/** Strumenti dell'host, con il pacchetto Debian/Ubuntu che li fornisce. */
export const REQUIRED_TOOLS = {
  build: { fakeroot: 'fakeroot', rpmbuild: 'rpm', mksquashfs: 'squashfs-tools' },
  certify: {
    'dpkg-deb': 'dpkg-dev',
    rpm: 'rpm',
    rpm2cpio: 'rpm',
    cpio: 'cpio',
    unsquashfs: 'squashfs-tools',
    'xvfb-run': 'xvfb',
  },
}

/** @returns {string[]} pacchetti da installare perché la catena possa girare */
export function missingTools({ build }, has = hasCommand) {
  const wanted = { ...REQUIRED_TOOLS.certify, ...(build ? REQUIRED_TOOLS.build : {}) }
  return [...new Set(Object.entries(wanted).filter(([tool]) => !has(tool)).map(([, pkg]) => pkg))]
}

/** `npm run <script>` con lo stesso npm che ha avviato questa catena. */
function npmRun(script, env = process.env) {
  const npm = env.npm_execpath
  return npm && /\.[cm]?js$/.test(npm)
    ? { command: process.execPath, args: [npm, 'run', script] }
    : { command: 'npm', args: ['run', script] }
}

const node = (script, ...args) => ({ command: process.execPath, args: [path.join('scripts', script), ...args] })

/**
 * Passi della catena.
 *
 * @param {{build: boolean, linuxTargets: string[]}} options
 * @returns {{label: string, command: string, args: string[]}[]}
 */
export function certificationSteps({ build, linuxTargets }) {
  const steps = []
  if (build) {
    steps.push({ label: 'Icone, build e guardia di coerenza', ...npmRun('package:prepare') })
    steps.push({
      label: `electron-builder (${linuxTargets.join(', ')})`,
      command: process.execPath,
      args: [path.join('node_modules', 'electron-builder', 'cli.js'), '--linux', '--publish', 'never'],
    })
  }
  steps.push({ label: 'Ogni formato dichiarato è stato prodotto', ...node('verify-release-artifacts.js') })
  if (linuxTargets.includes('deb')) steps.push({ label: 'Certificazione del .deb', ...node('verify-deb.js') })
  if (linuxTargets.includes('rpm')) steps.push({ label: 'Certificazione del .rpm', ...node('verify-rpm.js') })
  if (linuxTargets.includes('snap')) steps.push({ label: "Verifica dell'immagine snap", ...node('snap-finalize.js') })
  steps.push({ label: 'Runtime inclusi: rilocazione, PATH disattivato, bwrap', ...node('smoke-packaged.js') })
  for (const target of linuxTargets) {
    if (E2E_FLAGS[target]) {
      steps.push({ label: `E2E isolata sul payload ${target}`, ...node('run-packaged-e2e.js', E2E_FLAGS[target], '--isolated') })
    }
  }
  return steps
}

function formatDuration(ms) {
  const seconds = Math.round(ms / 1000)
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m${String(seconds % 60).padStart(2, '0')}s`
}

function main(argv) {
  const build = !argv.includes('--certify-only')
  if (process.platform !== 'linux') throw new Error('la build Linux certificata gira solo su Linux.')

  const missing = missingTools({ build })
  if (missing.length > 0) throw new Error(`strumenti mancanti, installa: sudo apt install ${missing.join(' ')}`)

  const linuxTargets = expectedArtifacts(readJson(paths.packageJson), 'linux').map(({ target }) => target)
  const steps = certificationSteps({ build, linuxTargets })
  const tmp = mkdtempSync(path.join(buildTmpDir(), 'run-'))
  const env = { ...process.env, TMPDIR: tmp }
  const before = snapshotVersionFiles()
  const results = []

  console.log(`package-linux: ${build ? 'build e certificazione' : 'certificazione'} senza bump, temporanei in ${tmp}`)
  try {
    for (const step of steps) {
      console.log(`\n=== ${step.label}`)
      const started = Date.now()
      const result = spawnSync(step.command, step.args, { cwd: paths.root, stdio: 'inherit', env })
      const ok = !result.error && result.status === 0
      results.push({ label: step.label, ok, duration: Date.now() - started })
      if (!ok) {
        if (result.error) console.error(result.error.message)
        break
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }

  const versionMessage = versionChangeMessage(changedVersionFiles(before, snapshotVersionFiles()))
  results.push({ label: 'Versione invariata', ok: !versionMessage, duration: 0 })

  console.log('\n=== Esito')
  for (const { label, ok, duration } of results) {
    console.log(`${ok ? '✓' : '✗'} ${label}${duration ? ` (${formatDuration(duration)})` : ''}`)
  }
  for (const step of steps.slice(results.length - 1)) console.log(`- ${step.label} (non eseguito)`)
  if (versionMessage) console.error(`\n${versionMessage}`)

  if (results.some(({ ok }) => !ok)) throw new Error('certificazione Linux NON superata: gli artefatti non sono pronti.')
  console.log('\nCertificazione Linux superata: artefatti pronti in release/.')
}

if (isEntrypoint(import.meta.url)) {
  try {
    main(process.argv.slice(2))
  } catch (error) {
    console.error(`package-linux: ${error.message}`)
    process.exit(1)
  }
}
