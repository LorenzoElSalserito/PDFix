/**
 * Apertura degli artefatti finali per i collaudi.
 *
 * I collaudi sui pacchetti non devono girare sulla cartella `*-unpacked` che
 * electron-builder lascia in `release/`: quella non è ciò che l'utente scarica.
 * Qui ogni formato viene aperto come lo aprirebbe il sistema di destinazione —
 * estratto (.deb, .rpm, AppImage, snap, zip), montato e copiato (.dmg),
 * installato in silenzio (installer NSIS) — sempre in una cartella diversa da
 * quella in cui il pacchetto si installa, con uno spazio nel nome: un runtime
 * che dipende dal proprio percorso, o una riga di comando senza virgolette, si
 * rompe qui e non sul computer dell'utente.
 *
 * Sotto Linux lo stesso modulo prepara la sandbox `bwrap` in cui i collaudi
 * avviano il pacchetto: solo librerie e dati di sistema, niente `/usr/bin`,
 * niente `/usr/local`, niente home dell'utente, PATH disattivato.
 */

import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readlinkSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { TARGET_SUFFIXES } from './release-meta.js'
import { resolveCommand, sh } from './system.js'

/** Sottocartella con uno spazio nel nome in cui finisce ogni payload. */
export const RELOCATED_DIR = 'percorso rilocato'

/** Eseguibile dell'applicazione dentro il payload aperto, per formato. */
export const PAYLOAD_EXECUTABLES = {
  deb: 'opt/PDFix/pdfix',
  rpm: 'opt/PDFix/pdfix',
  AppImage: 'squashfs-root/pdfix',
  snap: 'pdfix',
  nsis: 'PDFix.exe',
  dmg: 'PDFix.app/Contents/MacOS/PDFix',
  zip: 'PDFix.app/Contents/MacOS/PDFix',
}

/** Il formato (chiave di `TARGET_SUFFIXES`) a cui appartiene un file. */
export function formatOf(fileName) {
  return Object.keys(TARGET_SUFFIXES).find((format) => fileName.endsWith(TARGET_SUFFIXES[format])) ?? null
}

/** Attesa sincrona, per i programmi che tornano prima di aver finito. */
function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

function waitFor(condition, timeoutMs, description) {
  const deadline = Date.now() + timeoutMs
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`tempo scaduto: ${description}`)
    sleep(500)
  }
}

/**
 * Riga di comando dell'installer NSIS per un'installazione silenziosa.
 *
 * `/D=` deve essere l'ultimo argomento e non va racchiuso fra virgolette: è
 * NSIS a leggerlo così, spazi compresi. Per questo l'installer si avvia con
 * gli argomenti testuali, senza la quotatura automatica di Node.
 */
export function nsisInstallArgs(installDir) {
  return ['/S', '/currentuser', `/D=${installDir}`]
}

function installNsis(installer, root) {
  const result = spawnSync(installer, nsisInstallArgs(root), {
    stdio: 'inherit',
    windowsVerbatimArguments: true,
    argv0: `"${installer}"`,
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`installazione silenziosa fallita (exit ${result.status})`)
  const executable = path.join(root, PAYLOAD_EXECUTABLES.nsis)
  waitFor(() => existsSync(executable), 120_000, `l'installer non ha prodotto ${executable}`)
  return executable
}

function uninstallNsis(root) {
  const executable = path.join(root, PAYLOAD_EXECUTABLES.nsis)
  const uninstaller = path.join(root, 'Uninstall PDFix.exe')
  if (!existsSync(uninstaller)) throw new Error(`disinstallatore assente: ${uninstaller}`)
  // Il disinstallatore si copia in una cartella temporanea e si rilancia da
  // lì: il processo avviato torna subito, la rimozione continua dopo.
  const result = spawnSync(uninstaller, ['/S', '/currentuser'], { stdio: 'inherit' })
  if (result.error) throw result.error
  waitFor(() => !existsSync(executable), 120_000, `la disinstallazione silenziosa non ha rimosso ${executable}`)
}

function mountDmg(dmg, root, workDir) {
  const mountPoint = path.join(workDir, 'volume')
  mkdirSync(mountPoint, { recursive: true })
  sh('hdiutil', ['attach', '-nobrowse', '-readonly', '-noverify', '-mountpoint', mountPoint, dmg])
  try {
    mkdirSync(root, { recursive: true })
    sh('ditto', [path.join(mountPoint, 'PDFix.app'), path.join(root, 'PDFix.app')])
  } finally {
    sh('hdiutil', ['detach', mountPoint, '-force'])
  }
}

/**
 * Apre un artefatto in una cartella temporanea nuova.
 *
 * @param {string} artifactPath percorso del file in `release/`
 * @returns {{format: string, root: string, workDir: string, executable: string, close: () => void}}
 *   `close` disinstalla (NSIS) e cancella la cartella di lavoro
 */
export function openArtifact(artifactPath) {
  const format = formatOf(path.basename(artifactPath))
  if (!format) throw new Error(`formato non riconosciuto: ${path.basename(artifactPath)}`)
  if (!existsSync(artifactPath)) throw new Error(`artefatto non trovato: ${artifactPath}`)

  const workDir = mkdtempSync(path.join(tmpdir(), `pdfix-${format}-`))
  const root = path.join(workDir, RELOCATED_DIR)
  let executable = path.join(root, PAYLOAD_EXECUTABLES[format] ?? path.basename(artifactPath))
  let installed = false

  const close = () => {
    try {
      if (installed) uninstallNsis(root)
    } finally {
      removeScratch(workDir)
    }
  }

  try {
    if (format === 'snap') {
      // unsquashfs crea da sé la cartella di destinazione e rifiuta una esistente.
      mkdirSync(path.dirname(root), { recursive: true })
      sh('unsquashfs', ['-q', '-no-progress', '-d', root, artifactPath])
    } else {
      mkdirSync(root, { recursive: true })
      if (format === 'deb') sh('dpkg-deb', ['-x', artifactPath, root])
      else if (format === 'rpm') sh('sh', ['-c', 'rpm2cpio "$1" | cpio -idm --quiet', 'sh', artifactPath], { cwd: root })
      else if (format === 'AppImage') sh(artifactPath, ['--appimage-extract'], { cwd: root })
      else if (format === 'zip') sh('ditto', ['-x', '-k', artifactPath, root])
      else if (format === 'dmg') mountDmg(artifactPath, root, workDir)
      else if (format === 'nsis') {
        executable = installNsis(artifactPath, root)
        installed = true
      } else if (format === 'portable') copyFileSync(artifactPath, executable)
    }
    if (!existsSync(executable)) throw new Error(`eseguibile assente nel payload: ${path.relative(workDir, executable)}`)
  } catch (error) {
    close()
    throw error
  }

  return { format, root, workDir, executable, close }
}

/**
 * Toglie una cartella di lavoro temporanea.
 *
 * Su Windows un processo appena chiuso (l'eseguibile portable si estrae e
 * rilancia un figlio) tiene aperti i suoi file ancora per qualche istante:
 * `rmSync` fallisce con `ENOTEMPTY` o `EBUSY` anche se il collaudo è passato.
 * Si riprova per qualche secondo. Se la cartella resta, è solo spazzatura in
 * una cartella temporanea: lo si segnala, ma non si boccia l'artefatto.
 *
 * @param {string} dir
 * @param {{ remove?: typeof rmSync, warn?: (message: string) => void }} [deps]
 * @returns {boolean} `true` se la cartella è stata tolta
 */
export function removeScratch(dir, { remove = rmSync, warn = console.warn } = {}) {
  try {
    remove(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 })
    return true
  } catch (error) {
    warn(`cartella temporanea non rimossa (${error.code ?? error.message}): ${dir}`)
    return false
  }
}

/**
 * Ambiente senza il PATH dell'host.
 *
 * Il pacchetto deve funzionare con i soli runtime che contiene: un comando
 * trovato per caso nel PATH di chi compila (un `node`, un `python`, un
 * `qpdf`) farebbe passare il collaudo e fallire l'applicazione altrove.
 * Sotto Windows la variabile si chiama `Path`: va tolta in ogni grafia, o il
 * processo figlio riceverebbe due PATH e userebbe quello vecchio.
 *
 * @param {NodeJS.ProcessEnv} env
 * @param {string} emptyDir cartella vuota da usare come unico elemento del PATH
 */
export function withoutHostPath(env, emptyDir) {
  const next = Object.fromEntries(Object.entries(env).filter(([key]) => key.toUpperCase() !== 'PATH'))
  next.PATH = emptyDir
  return next
}

/**
 * Ambiente per una finestra Electron sotto display virtuale.
 *
 * `xvfb-run` imposta `DISPLAY` ma lascia `WAYLAND_DISPLAY`: Electron preferisce
 * Wayland quando lo trova e aprirebbe la finestra sul compositor reale —
 * proprio ciò che il display virtuale deve evitare.
 */
export function virtualDisplayEnv(env) {
  const next = { ...env, ELECTRON_OZONE_PLATFORM_HINT: 'x11', XDG_SESSION_TYPE: 'x11' }
  delete next.WAYLAND_DISPLAY
  return next
}

// ---------------------------------------------------------------- bwrap -----

const TOP_LEVEL_LINKS = ['/bin', '/sbin', '/lib', '/lib64', '/lib32', '/libx32']
/** Cartelle di librerie che esistono solo su alcune distribuzioni. */
const OPTIONAL_LIBRARY_DIRS = ['/usr/lib64', '/usr/lib32', '/usr/libx32']

/**
 * Struttura delle cartelle di sistema dell'host: con `/usr` unificato `/lib`
 * e `/bin` sono collegamenti, altrimenti cartelle vere.
 *
 * @returns {{path: string, link: string|null}[]}
 */
export function hostLayout() {
  const layout = []
  for (const entry of TOP_LEVEL_LINKS) {
    let stats
    try {
      stats = lstatSync(entry)
    } catch {
      continue
    }
    layout.push({ path: entry, link: stats.isSymbolicLink() ? readlinkSync(entry) : null })
  }
  return layout
}

/**
 * Argomenti di `bwrap` per avviare il pacchetto isolato dall'host.
 *
 * Restano visibili le librerie di sistema (`/usr/lib*`), i dati condivisi
 * (`/usr/share`: font, icone, tabelle MIME) e `/etc`: sono le dipendenze che
 * .deb, .rpm e AppImage dichiarano o presuppongono. Non restano gli
 * eseguibili (`/bin`, `/usr/bin`, `/usr/local`), `/opt` e la home.
 *
 * @param {object} options
 * @param {{path: string, link: string|null}[]} options.layout vedi `hostLayout`
 * @param {string[]} [options.readOnly] cartelle esposte in sola lettura (payload, fixture)
 * @param {string[]} [options.readWrite] cartelle esposte in scrittura (temporanei)
 * @param {Record<string, string>} options.setenv variabili imposte dentro la sandbox
 * @param {boolean} [options.gui] serve un display X e la rete locale (Playwright)
 * @param {string} [options.tmp] cartella temporanea dei test, se è `/tmp` viene condivisa
 */
export function sandboxArgs({ layout, readOnly = [], readWrite = [], setenv, gui = false, tmp = null }) {
  const args = ['--die-with-parent']
  args.push(...(gui ? ['--unshare-user', '--unshare-pid', '--unshare-ipc', '--unshare-uts', '--unshare-cgroup-try'] : ['--unshare-all']))
  if (!gui) args.push('--clearenv')

  args.push('--ro-bind', '/usr/lib', '/usr/lib')
  for (const dir of OPTIONAL_LIBRARY_DIRS) args.push('--ro-bind-try', dir, dir)
  args.push('--ro-bind', '/usr/share', '/usr/share', '--ro-bind', '/etc', '/etc')
  for (const { path: entry, link } of layout) {
    if (link) args.push('--symlink', link, entry)
    else if (path.posix.basename(entry).startsWith('lib')) args.push('--ro-bind', entry, entry)
  }

  args.push('--dev', '/dev', '--tmpfs', '/dev/shm', '--proc', '/proc')
  if (gui && tmp === '/tmp') args.push('--bind', '/tmp', '/tmp')
  else args.push('--tmpfs', '/tmp')
  if (gui) args.push('--ro-bind-try', '/sys', '/sys', '--ro-bind-try', '/tmp/.X11-unix', '/tmp/.X11-unix')

  // Prima le cartelle scrivibili, poi quelle in sola lettura: un payload che
  // vive dentro la cartella temporanea resta comunque non modificabile.
  for (const dir of readWrite) args.push('--bind', dir, dir)
  for (const dir of readOnly) args.push('--ro-bind', dir, dir)

  if (gui) args.push('--unsetenv', 'WAYLAND_DISPLAY')
  for (const [key, value] of Object.entries(setenv)) args.push('--setenv', key, value)
  return args
}

/** Vero se `bwrap` è installato e può creare una sandbox su questo sistema. */
export function bwrapUsable() {
  const bwrap = resolveCommand('bwrap')
  if (!bwrap) return false
  const probe = spawnSync(bwrap, ['--ro-bind', '/', '/', '--unshare-user', '--', process.execPath, '-e', '0'], {
    stdio: 'ignore',
  })
  return probe.status === 0
}

/**
 * Isolamento disponibile: `bwrap` sotto Linux se il kernel lo consente,
 * altrimenti solo il PATH disattivato. `PDFIX_REQUIRE_BWRAP=1` trasforma la
 * seconda possibilità in un errore, così in CI la sandbox non sparisce senza
 * che nessuno se ne accorga.
 */
export function chooseSandbox({ platform = process.platform, env = process.env, usable = bwrapUsable } = {}) {
  if (platform !== 'linux') return false
  if (usable()) return true
  if (env.PDFIX_REQUIRE_BWRAP === '1') {
    throw new Error('bwrap non utilizzabile e PDFIX_REQUIRE_BWRAP=1: installa bubblewrap e abilita i namespace utente.')
  }
  console.warn('bwrap non utilizzabile, collaudo con il solo PATH disattivato.')
  return false
}

/** Racchiude un argomento fra apici singoli per `/bin/sh`. */
export function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`
}

/**
 * Scrive uno script che avvia l'eseguibile dentro la sandbox.
 *
 * Playwright avvia l'applicazione da un percorso e le aggiunge i propri
 * argomenti: lo script li passa così come sono, e `exec` lascia che i segnali
 * di chiusura arrivino direttamente a `bwrap`.
 */
export function writeSandboxLauncher(file, executable, bwrapArgs) {
  const bwrap = resolveCommand('bwrap')
  const quoted = [bwrap, ...bwrapArgs, '--', executable].map(shellQuote).join(' ')
  writeFileSync(file, `#!/bin/sh\nexec ${quoted} "$@"\n`, 'utf8')
  chmodSync(file, 0o755)
  return file
}
