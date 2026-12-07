#!/usr/bin/env node
/**
 * Esegue la suite end-to-end contro l'applicazione impacchettata invece che
 * sui sorgenti.
 *
 * È la verifica che conta prima di pubblicare: prova l'archivio asar reale, il
 * motore impacchettato e i percorsi delle risorse così come li vedrà l'utente.
 *
 *   npm run test:e2e:packaged                  # cartella unpacked della piattaforma
 *   npm run test:e2e:deb                       # payload del .deb (anche :rpm, :appimage, :snap)
 *   npm run test:e2e:nsis                      # installer Windows: installa, collauda, disinstalla
 *   npm run test:e2e:dmg                       # .app copiata dal .dmg dell'architettura corrente
 *   node scripts/run-packaged-e2e.js --deb --isolated
 *   node scripts/run-packaged-e2e.js --from release/pdfix_v2.0.1_x86_64.AppImage
 *   node scripts/run-packaged-e2e.js --rpm -- e2e/operations.spec.js   # argomenti per Playwright
 *   PDFIX_E2E_EXECUTABLE=/percorso/eseguibile npm run test:e2e:packaged
 *
 * `--isolated` toglie il PATH dell'host all'applicazione e, sotto Linux, la
 * avvia in una sandbox `bwrap` (vedi `lib/artifacts.js`); con
 * `PDFIX_REQUIRE_BWRAP=1` una sandbox non disponibile è un errore.
 *
 * Sotto Linux la suite gira sempre sotto `xvfb-run -a`, anche se chi la lancia
 * se ne dimentica: una finestra Electron sul display reale può far cadere la
 * sessione grafica.
 */

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  chooseSandbox,
  hostLayout,
  openArtifact,
  sandboxArgs,
  virtualDisplayEnv,
  withoutHostPath,
  writeSandboxLauncher,
} from './lib/artifacts.js'
import { TARGET_SUFFIXES, currentArtifact, isEntrypoint, paths } from './lib/release-meta.js'
import { resolveCommand } from './lib/system.js'

/** Opzioni che scelgono l'artefatto della versione corrente da collaudare. */
export const FORMAT_FLAGS = {
  '--deb': TARGET_SUFFIXES.deb,
  '--rpm': TARGET_SUFFIXES.rpm,
  '--appimage': TARGET_SUFFIXES.AppImage,
  '--snap': TARGET_SUFFIXES.snap,
  '--nsis': TARGET_SUFFIXES.nsis,
  // Un .dmg per architettura: si collauda quello che questo sistema esegue.
  '--dmg': `_${process.arch}${TARGET_SUFFIXES.dmg}`,
}

/** Eseguibile prodotto da electron-builder per la piattaforma corrente. */
function unpackedExecutable() {
  const candidates = {
    linux: [path.join(paths.release, 'linux-unpacked', 'pdfix')],
    win32: [path.join(paths.release, 'win-unpacked', 'PDFix.exe')],
    darwin: [
      path.join(paths.release, 'mac-arm64', 'PDFix.app', 'Contents', 'MacOS', 'PDFix'),
      path.join(paths.release, 'mac', 'PDFix.app', 'Contents', 'MacOS', 'PDFix'),
    ],
  }
  return (candidates[process.platform] ?? []).find((candidate) => existsSync(candidate)) ?? null
}

/**
 * Riga di comando di Playwright, eseguita con questo stesso Node.
 *
 * Non si passa da `npx`: su Windows è `npx.cmd`, che `spawnSync` non sa
 * avviare senza shell — il processo non partiva e la suite sull'applicazione
 * impacchettata falliva senza dire perché.
 */
export function playwrightCli() {
  return path.join(paths.root, 'node_modules', 'playwright', 'cli.js')
}

export function parseArgs(argv) {
  const options = { from: null, suffix: null, isolated: false, playwrightArgs: [] }
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (arg === '--') {
      options.playwrightArgs = argv.slice(index + 1)
      break
    }
    if (arg === '--from') options.from = argv[++index]
    else if (arg === '--isolated') options.isolated = true
    else if (Object.hasOwn(FORMAT_FLAGS, arg)) options.suffix = FORMAT_FLAGS[arg]
    else throw new Error(`argomento sconosciuto: ${arg}`)
  }
  return options
}

/**
 * Comando che avvia Playwright: sotto Linux dentro `xvfb-run -a`, e con il
 * PATH già tolto quando serve. `xvfb-run` è uno script di shell che cerca
 * `Xvfb` e `xauth` nel PATH: il PATH va tolto dopo, con `env`, non prima.
 *
 * @returns {{command: string, args: string[]}}
 */
export function suiteCommand({
  platform = process.platform,
  xvfbRun,
  emptyPath = null,
  extra = [],
  node = process.execPath,
  cli = playwrightCli(),
}) {
  const playwright = [node, cli, 'test', ...extra]
  if (platform !== 'linux') return { command: node, args: playwright.slice(1) }
  if (!xvfbRun) throw new Error('xvfb-run non trovato: la suite non gira mai sul display reale (installa xvfb).')
  const inner = emptyPath ? ['env', `PATH=${emptyPath}`, ...playwright] : playwright
  return { command: xvfbRun, args: ['-a', ...inner] }
}

function main() {
  const options = parseArgs(process.argv.slice(2))
  const cleanup = []
  let executable = process.env.PDFIX_E2E_EXECUTABLE ?? null

  try {
    if (!executable && (options.from || options.suffix)) {
      const artifact = options.from ? path.resolve(options.from) : currentArtifact(options.suffix)
      const opened = openArtifact(artifact)
      cleanup.push(opened.close)
      executable = opened.executable
    }
    if (!executable) executable = unpackedExecutable()
    if (!executable || !existsSync(executable)) {
      throw new Error('nessuna applicazione impacchettata trovata: costruisci prima i pacchetti (npm run package:linux, package:win o package:mac).')
    }

    let env = process.platform === 'linux' ? virtualDisplayEnv(process.env) : { ...process.env }
    let emptyPath = null
    let isolation = 'nessuno'
    if (options.isolated) {
      const scratch = mkdtempSync(path.join(tmpdir(), 'pdfix-isolated-'))
      cleanup.push(() => rmSync(scratch, { recursive: true, force: true }))
      emptyPath = path.join(scratch, 'path-vuoto')
      const home = path.join(scratch, 'home')
      mkdirSync(emptyPath)
      mkdirSync(home)

      if (chooseSandbox()) {
        // L'applicazione legge le fixture dal repository e scrive nella
        // cartella temporanea della suite: sono le uniche due cose dell'host
        // che vede, oltre a librerie e dati di sistema.
        const args = sandboxArgs({
          layout: hostLayout(),
          readOnly: [paths.root, path.dirname(executable)],
          readWrite: tmpdir() === '/tmp' ? [] : [tmpdir()],
          setenv: { PATH: emptyPath, HOME: home },
          gui: true,
          tmp: tmpdir(),
        })
        executable = writeSandboxLauncher(path.join(scratch, 'avvia-in-sandbox.sh'), executable, args)
        isolation = 'bwrap, PATH disattivato'
      } else {
        isolation = 'PATH disattivato'
      }
      if (process.platform !== 'linux') env = withoutHostPath(env, emptyPath)
    }

    const { command, args } = suiteCommand({
      xvfbRun: resolveCommand('xvfb-run'),
      emptyPath,
      extra: options.playwrightArgs,
    })
    console.log(`Suite E2E sull'applicazione impacchettata: ${executable} (isolamento: ${isolation})`)
    const result = spawnSync(command, args, {
      cwd: paths.root,
      stdio: 'inherit',
      env: { ...env, PDFIX_E2E_EXECUTABLE: executable },
    })
    // Un avvio fallito non ha uno stato d'uscita: senza questo controllo il
    // comando terminava con 1 e nemmeno una riga di spiegazione.
    if (result.error) throw result.error
    process.exitCode = result.status ?? 1
  } finally {
    for (const close of cleanup.reverse()) close()
  }
}

// La guardia non è un dettaglio: senza, importare questo modulo — lo fanno i
// test, per riusarne le funzioni — eseguirebbe l'intera suite, o uscirebbe con
// un errore se non c'è un'applicazione impacchettata. È quello che è successo:
// verde in locale, dove la cartella `release/` esisteva, rosso su ogni runner.
if (isEntrypoint(import.meta.url)) {
  try {
    main()
  } catch (error) {
    console.error(`run-packaged-e2e: ${error.message}`)
    process.exit(1)
  }
}
