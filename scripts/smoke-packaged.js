#!/usr/bin/env node
/**
 * Collaudo rapido degli artefatti finali: i runtime inclusi nel pacchetto
 * funzionano dopo la rilocazione, senza il PATH dell'host e — sotto Linux,
 * dove `bwrap` lo permette — in una sandbox senza rete né eseguibili di
 * sistema.
 *
 *   npm run smoke:packaged                                  # formati della piattaforma corrente
 *   node scripts/smoke-packaged.js release/pdfix_v1.3.3_amd64.deb
 *   PDFIX_REQUIRE_BWRAP=1 npm run smoke:packaged            # la sandbox è obbligatoria (CI)
 *
 * Per ogni artefatto della versione corrente:
 *  1. lo apre lontano dal percorso di installazione (`lib/artifacts.js`);
 *  2. sotto Linux, `ldd` sull'eseguibile e sulle librerie incluse: nessuna
 *     dipendenza introvabile;
 *  3. avvia il motore impacchettato con il Node di Electron e gli fa produrre
 *     un PDF/A (`lib/engine-smoke.cjs`), con il PATH disattivato;
 *  4. avvia allo stesso modo il server per gli assistenti IA e gli fa unire due
 *     documenti (`lib/assistant-smoke.cjs`).
 *
 * L'interfaccia la prova la suite e2e (`run-packaged-e2e.js`): questo è il
 * controllo che dice in pochi secondi, e con un messaggio chiaro, se il
 * pacchetto ha perso un runtime.
 */

import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readSync, closeSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { expectedArtifacts } from './verify-release-artifacts.js'
import { chooseSandbox, hostLayout, openArtifact, sandboxArgs, withoutHostPath } from './lib/artifacts.js'
import { currentVersion, isEntrypoint, paths, pickArtifact, readJson } from './lib/release-meta.js'
import { resolveCommand, systemEnv } from './lib/system.js'

const DRIVERS = path.join(paths.root, 'scripts', 'lib')
const FIXTURES = ['sample1.pdf', 'sample2.pdf'].map((name) => path.join(paths.root, 'test', 'fixtures', name))
const ASSISTANT_CLIENT = path.join(paths.root, 'test', 'mcp-client.cjs')
const SHARED_LIBRARY = /\.so(\.\d+)*$/

/**
 * Librerie che `ldd` non trova. L'output va letto con `LC_ALL=C`: in
 * italiano «not found» diventa «non trovato» e il controllo passerebbe sempre.
 *
 * @param {string} output standard output di `ldd`
 * @returns {string[]} nomi delle librerie mancanti
 */
export function missingLibraries(output) {
  return output
    .split('\n')
    .map((line) => /^\s*(\S+)\s+=>\s+not found\s*$/.exec(line)?.[1])
    .filter(Boolean)
}

/**
 * Problemi nell'esito della prova del motore.
 *
 * @param {object|null} report contenuto di `report.json`
 * @param {string} outputHead primi byte del PDF prodotto, vuoto se manca
 */
export function smokeProblems(report, outputHead) {
  if (!report) return ['nessun report: il runtime incluso non è partito']
  const { result } = report
  const problems = []
  if (!report.electron) problems.push('il processo non gira sul Node di Electron')
  if (!result?.ok) return [...problems, `il motore ha risposto con un errore: ${result?.error ?? 'sconosciuto'}`]
  if (result.pages !== 2) problems.push(`attese 2 pagine, prodotte ${result.pages}`)
  if (result.pdfa !== true) problems.push('il risultato non è dichiarato PDF/A')
  if (!outputHead.startsWith('%PDF-1.4')) problems.push('il file prodotto non ha l\'intestazione %PDF-1.4 del PDF/A-1b')
  return problems
}

/** Problemi nell'esito della prova del server per gli assistenti. */
export function assistantProblems(report) {
  if (!report) return ['nessun report: il server per gli assistenti non è partito']
  return report.ok ? [] : [`server per gli assistenti: ${report.error ?? 'errore sconosciuto'}`]
}

/**
 * Artefatti della versione da collaudare, uno per architettura dichiarata.
 *
 * @param {string[]} names contenuto di `release/`
 * @param {string} version
 * @param {{suffix: string, arches: string[]}[]} expected da `expectedArtifacts`
 * @returns {{name: string, arch: string|null}[]}
 */
export function artifactsToSmoke(names, version, expected) {
  const selected = []
  for (const { suffix, arches } of expected) {
    if (arches.length > 1) {
      for (const arch of arches) {
        const name = pickArtifact(names, `_${arch}${suffix}`, version)
        if (name) selected.push({ name, arch })
      }
    } else {
      const name = pickArtifact(names, suffix, version)
      if (name) selected.push({ name, arch: arches[0] ?? null })
    }
  }
  return selected
}

/** Sotto macOS Apple Silicon l'artefatto Intel gira solo se c'è Rosetta. */
function canRun(arch) {
  if (!arch || arch === process.arch || process.platform !== 'darwin') return true
  return arch === 'x64' && spawnSync('arch', ['-x86_64', '/usr/bin/true']).status === 0
}

function lddProblems(executable) {
  const dir = path.dirname(executable)
  const files = [executable, ...readdirSync(dir).filter((name) => SHARED_LIBRARY.test(name)).map((name) => path.join(dir, name))]
  const problems = []
  for (const file of files) {
    const result = spawnSync('ldd', [file], { encoding: 'utf8', env: systemEnv() })
    for (const library of missingLibraries(result.stdout ?? '')) {
      problems.push(`${path.basename(file)}: libreria non trovata ${library}`)
    }
  }
  return problems
}

function readHead(file, bytes = 16) {
  if (!existsSync(file)) return ''
  const buffer = Buffer.alloc(bytes)
  const fd = openSync(file, 'r')
  try {
    return buffer.subarray(0, readSync(fd, buffer, 0, bytes, 0)).toString('latin1')
  } finally {
    closeSync(fd)
  }
}

/**
 * Esegue uno dei programmi di prova con l'eseguibile del pacchetto, in una
 * cartella propria che contiene i documenti e ciò che gli serve.
 */
function runDriver(opened, { sandbox, name, folder, files = [], readOnly = [] }) {
  const workDir = path.join(opened.workDir, folder)
  const emptyDir = path.join(opened.workDir, 'path-vuoto')
  mkdirSync(workDir, { recursive: true })
  mkdirSync(emptyDir, { recursive: true })
  for (const file of [path.join(DRIVERS, name), ...FIXTURES, ...files]) copyFileSync(file, path.join(workDir, path.basename(file)))
  const driver = path.join(workDir, name)

  const options = { encoding: 'utf8', timeout: 180_000 }
  const result = sandbox
    ? spawnSync(
        resolveCommand('bwrap'),
        [
          ...sandboxArgs({
            layout: hostLayout(),
            readOnly: [opened.root, ...readOnly],
            readWrite: [workDir],
            setenv: { PATH: emptyDir, HOME: workDir, ELECTRON_RUN_AS_NODE: '1' },
          }),
          '--',
          opened.executable,
          driver,
          workDir,
        ],
        options,
      )
    : spawnSync(opened.executable, [driver, workDir], {
        ...options,
        env: withoutHostPath({ ...process.env, ELECTRON_RUN_AS_NODE: '1' }, emptyDir),
      })
  if (result.error) throw result.error
  return { workDir, output: `${result.stdout}\n${result.stderr}`.trim() }
}

const readReport = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null)
const withOutput = (problems, output) => (problems.length > 0 && output ? [...problems, `output del processo:\n${output}`] : problems)

function runEngineSmoke(opened, { sandbox }) {
  const { workDir, output } = runDriver(opened, { sandbox, name: 'engine-smoke.cjs', folder: 'prova motore' })
  const report = readReport(path.join(workDir, 'report.json'))
  const problems = smokeProblems(report, readHead(path.join(workDir, 'risultato.pdf')))
  return { problems: withOutput(problems, output), electron: report?.electron }
}

function runAssistantSmoke(opened, { sandbox }) {
  // Il lanciatore dell'AppImage è uno script: gli servono `bash` e i comandi di base.
  const readOnly = existsSync(path.join(path.dirname(opened.executable), 'AppRun')) ? ['/usr/bin'] : []
  const { workDir, output } = runDriver(opened, { sandbox, name: 'assistant-smoke.cjs', folder: 'prova assistente', files: [ASSISTANT_CLIENT], readOnly })
  return withOutput(assistantProblems(readReport(path.join(workDir, 'assistente.json'))), output)
}

function main(argv) {
  const sandbox = chooseSandbox()
  const version = currentVersion()
  const targets =
    argv.length > 0
      ? argv.map((file) => ({ file: path.resolve(file), arch: null }))
      : artifactsToSmoke(
          existsSync(paths.release) ? readdirSync(paths.release) : [],
          version,
          expectedArtifacts(readJson(paths.packageJson)),
        ).map(({ name, arch }) => ({ file: path.join(paths.release, name), arch }))

  if (targets.length === 0) throw new Error(`nessun artefatto della versione ${version} in release/.`)
  if (argv.length === 0) {
    const expected = expectedArtifacts(readJson(paths.packageJson))
    for (const { target, suffix } of expected) {
      if (!targets.some(({ file }) => file.endsWith(suffix))) console.warn(`- ${target}: nessun artefatto della versione ${version}, saltato`)
    }
  }

  let failures = 0
  for (const { file, arch } of targets) {
    const name = path.basename(file)
    if (!canRun(arch)) {
      console.warn(`- ${name}: saltato, questo sistema non esegue binari ${arch}`)
      continue
    }
    const opened = openArtifact(file)
    try {
      const problems = process.platform === 'linux' ? lddProblems(opened.executable) : []
      const engine = runEngineSmoke(opened, { sandbox })
      problems.push(...engine.problems, ...runAssistantSmoke(opened, { sandbox }))
      if (problems.length > 0) {
        failures++
        console.error(`✗ ${name}\n  - ${problems.join('\n  - ')}`)
      } else {
        const isolation = sandbox ? 'bwrap senza rete, PATH disattivato' : 'PATH disattivato'
        console.log(`✓ ${name}: motore su Electron ${engine.electron}, PDF/A prodotto, server per gli assistenti (${isolation})`)
      }
    } finally {
      opened.close()
    }
  }
  if (failures > 0) throw new Error(`${failures} artefatt${failures === 1 ? 'o non supera' : 'i non superano'} il collaudo.`)
}

if (isEntrypoint(import.meta.url)) {
  try {
    main(process.argv.slice(2))
  } catch (error) {
    console.error(`smoke-packaged: ${error.message}`)
    process.exit(1)
  }
}
