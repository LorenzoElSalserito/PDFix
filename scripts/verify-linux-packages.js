#!/usr/bin/env node
/**
 * Legge .deb, .rpm e AppImage finiti secondo le norme di Debian, Ubuntu, Fedora
 * e Red Hat: ogni libreria dichiarata, scheda dell'app e icone al loro posto,
 * AppArmor e sandbox di Chromium, script che reggono un aggiornamento, impronte
 * che un RPM recente accetta, un'AppImage che non chiede FUSE 2.
 *
 *   npm run verify:linux                                  # pacchetti della versione corrente
 *   node scripts/verify-linux-packages.js release/x.deb   # solo quelli indicati
 *
 * Il resto (control, copyright, permessi, lintian) lo guardano `verify-deb.js`
 * e `verify-rpm.js`.
 */

import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { parseControl } from './deb-finalize.js'
import { LINUX_SIZES } from './generate-icons.js'
import { APP_ID } from './linux-files.js'
import { DEBIAN, older, requirementsOf } from './lib/linux-libraries.js'
import { PKG_NAME, TARGET_SUFFIXES, currentArtifact, currentVersion, isEntrypoint, paths, readJson } from './lib/release-meta.js'
import { sh } from './lib/system.js'

const manifest = readJson(paths.packageJson)
const APP_DIR = path.join('opt', manifest.build.productName)

/** Pacchetti Debian che mancano da `Depends` e glibc dichiarata troppo bassa. */
export function dependsProblems(depends, { libraries, glibc }) {
  const declared = depends.split(/\s*[,|]\s*/).map((item) => item.replace(/\s*\(.*$/, ''))
  const problems = []
  for (const [library, program] of libraries) {
    if (!DEBIAN[library]) problems.push(`${program} chiede ${library}: va inclusa o dichiarata`)
    else for (const name of DEBIAN[library]) if (!declared.includes(name)) problems.push(`Depends: manca ${name} (${library}, per ${program})`)
  }
  const libc = /\blibc6 \(>= ([\d.]+)\)/.exec(depends)?.[1] ?? '0'
  if (older(libc, glibc)) problems.push(`i programmi chiedono glibc ${glibc}, Depends dichiara ${libc}`)
  return problems
}

/** Librerie che mancano da `Requires`. */
export function requiresProblems(requires, { libraries }) {
  const declared = requires.split('\n').map((line) => line.trim())
  return [...libraries]
    // Il caricatore fa parte della glibc.
    .filter(([library]) => !library.startsWith('ld-linux') && !declared.includes(`${library}()(64bit)`))
    .map(([library, program]) => `Requires: manca ${library}()(64bit) (per ${program})`)
}

/** Gli script danno a Chromium la sua sandbox e distinguono un aggiornamento da una rimozione. */
export function hookProblems(scripts) {
  const problems = []
  if (!/chmod 4755 "\$folder\/chrome-sandbox"/.test(scripts)) problems.push('chrome-sandbox resta senza i suoi permessi')
  if (!/apparmor_parser --replace/.test(scripts)) problems.push('il profilo AppArmor non viene caricato')
  if (!/0\|remove\|purge/.test(scripts)) problems.push('la rimozione non distingue un aggiornamento')
  return problems
}

/** Ciò che serve al programma installato da deb e rpm nella sua cartella. */
export function programProblems(app) {
  const problems = []
  if (!existsSync(path.join(app, 'chrome-sandbox'))) problems.push('manca chrome-sandbox: l\'installazione si ferma quando ne imposta i permessi')
  if (!existsSync(path.join(app, 'resources', 'apparmor-profile'))) problems.push('manca il profilo AppArmor: Ubuntu 24.04 e successive fermano l\'app')
  if (existsSync(path.join(app, 'usr'))) problems.push('file dell\'AppImage nella cartella del programma')
  return problems
}

/** Le parti che ogni formato condivide: `root` è il pacchetto aperto, `app` la cartella del programma. */
function common(root, app, desktop, problems) {
  const at = (file) => path.join(root, file)
  const attempt = (work) => {
    try {
      work()
    } catch (error) {
      problems.push(error.message)
    }
  }
  attempt(() => sh('desktop-file-validate', [at(desktop)]))
  if (!readFileSync(at(desktop), 'utf8').includes(`\nIcon=${PKG_NAME}\n`)) problems.push('la voce di menu deve nominare l\'icona, non un file')

  const card = `usr/share/metainfo/${APP_ID}.metainfo.xml`
  if (!existsSync(at(card))) problems.push(`manca ${card}`)
  else {
    attempt(() => sh('appstreamcli', ['validate', '--no-net', at(card)]))
    if (!readFileSync(at(card), 'utf8').includes(`<release version="${currentVersion()}"`)) problems.push(`la scheda dell'app non elenca ${currentVersion()}`)
  }
  for (const size of LINUX_SIZES) {
    const icon = `usr/share/icons/hicolor/${size}x${size}/apps/${PKG_NAME}.png`
    if (!existsSync(at(icon))) problems.push(`manca ${icon}`)
    else if (readFileSync(at(icon)).readUInt32BE(16) !== size) problems.push(`${icon} non è larga ${size} pixel`)
  }
  if (app !== root) problems.push(...programProblems(app))
  return requirementsOf(app)
}

function checkDeb(file, work) {
  const problems = []
  const root = path.join(work, 'deb')
  sh('dpkg-deb', ['-R', file, root])
  const needs = common(root, path.join(root, APP_DIR), `usr/share/applications/${manifest.desktopName}`, problems)
  problems.push(...dependsProblems(parseControl(sh('dpkg-deb', ['-f', file])).get('Depends') ?? '', needs))
  const hooks = ['postinst', 'postrm'].map((name) => readFileSync(path.join(root, 'DEBIAN', name), 'utf8')).join('\n')
  problems.push(...hookProblems(hooks))
  if (!readFileSync(path.join(root, 'usr', 'share', 'doc', PKG_NAME, 'copyright'), 'utf8').includes('END OF TERMS AND CONDITIONS')) {
    problems.push('copyright: manca il testo della licenza')
  }
  return problems
}

function checkRpm(file, work) {
  const problems = []
  const root = path.join(work, 'rpm')
  mkdirSync(root)
  const query = (...args) => sh('rpm', ['--dbpath', path.join(work, 'rpmdb'), '-qp', '--nosignature', ...args, file])
  sh('sh', ['-c', 'rpm2cpio "$1" | cpio -idm --quiet', 'sh', file], { cwd: root })
  const needs = common(root, path.join(root, APP_DIR), `usr/share/applications/${manifest.desktopName}`, problems)
  problems.push(...requiresProblems(query('--requires'), needs))
  const scripts = query('--scripts')
  problems.push(...hookProblems(scripts))
  if (!/^posttrans\b/m.test(scripts)) problems.push('nessuno script a fine transazione: un aggiornamento perde il comando')
  if (query('--queryformat', '%{FILEDIGESTALGO}') !== '8') problems.push('le impronte dei file non sono SHA-256')
  if (!existsSync(path.join(root, 'usr', 'share', 'licenses', PKG_NAME, 'LICENSE'))) problems.push('manca il testo della licenza')
  // RPM toglie solo le cartelle che dichiara sue: le altre resterebbero vuote.
  const owned = query('--queryformat', '[%{FILEMODES:perms} %{FILENAMES}\n]').split('\n').filter((line) => line.startsWith('d'))
  const strays = sh('find', [APP_DIR, path.join('usr', 'share', 'licenses', PKG_NAME), '-type', 'd'], { cwd: root }).trim().split('\n').filter((folder) => !owned.some((line) => line.endsWith(` /${folder}`)))
  if (strays.length) problems.push(`il pacchetto non dichiara sue ${strays.length} cartelle, per esempio /${strays[0]}`)
  return problems
}

function checkAppImage(file, work) {
  const problems = []
  const copy = path.join(work, path.basename(file))
  copyFileSync(file, copy)
  chmodSync(copy, 0o755)
  sh(copy, ['--appimage-extract'], { cwd: work, stdio: ['ignore', 'ignore', 'pipe'] })
  const root = path.join(work, 'squashfs-root')
  common(root, root, manifest.desktopName, problems)
  if (!existsSync(path.join(root, 'usr', 'share', 'licenses', PKG_NAME, 'LICENSE'))) problems.push('manca il testo della licenza')
  // Il lanciatore la aprirebbe prima del programma: chi avvia il server per gli assistenti non può rispondere.
  if (readFileSync(path.join(root, 'AppRun'), 'utf8').includes('eulaAccepted')) problems.push('chiede di accettare la licenza prima di aprirsi')
  if (/NEEDED/.test(sh('objdump', ['-p', file]))) problems.push('per aprirsi chiede librerie del sistema (FUSE 2)')
  return problems
}

const CHECKS = { '.deb': checkDeb, '.rpm': checkRpm, '.AppImage': checkAppImage }

function main(files) {
  let failed = false
  for (const file of files) {
    const work = mkdtempSync(path.join(tmpdir(), 'pdfix-norme-'))
    try {
      const problems = CHECKS[path.extname(file)](file, work)
      console.log(`${problems.length > 0 ? '✗' : '✓'} ${path.basename(file)}`)
      for (const problem of problems) console.error(`  - ${problem}`)
      failed ||= problems.length > 0
    } finally {
      rmSync(work, { recursive: true, force: true })
    }
  }
  if (failed) throw new Error('i pacchetti non seguono le norme delle distribuzioni.')
}

if (isEntrypoint(import.meta.url)) {
  try {
    const files = process.argv.slice(2).map((file) => path.resolve(file))
    main(files.length > 0 ? files : ['deb', 'rpm', 'AppImage'].map((target) => currentArtifact(TARGET_SUFFIXES[target])))
  } catch (error) {
    console.error(`verify-linux-packages: ${error.message}`)
    process.exit(1)
  }
}
