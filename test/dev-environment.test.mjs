/**
 * Test dell'ambiente di sviluppo.
 *
 * Coprono i due modi in cui si avvia l'applicazione fuori dal pacchetto: lo
 * script `dev` di npm e i pulsanti di avvio di IntelliJ IDEA. Sono controlli di
 * coerenza fra file diversi, quelli che nessuna suite funzionale intercetta:
 * lo script resta valido, ma punta a un indirizzo o a un comando che non esiste
 * piu' e l'avvio si blocca senza un errore leggibile.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const readText = (...parts) => readFileSync(path.join(repoRoot, ...parts), 'utf8')
const manifest = JSON.parse(readText('package.json'))

const runConfigDir = path.join(repoRoot, '.idea', 'runConfigurations')

/** Estrae il valore di un attributo `value` dall'elemento XML richiesto. */
function xmlValue(xml, element) {
  const match = xml.match(new RegExp(`<${element}\\s+value="([^"]*)"`))
  return match ? match[1] : null
}

/** Legge una proprieta' letterale dal blocco `server` della configurazione di Vite. */
function viteServerOption(source, key) {
  const block = source.match(/server:\s*\{([\s\S]*?)\n\s*\},/)?.[1] ?? ''
  const match = block.match(new RegExp(`${key}:\\s*'?([^,'\\n]+)'?`))
  return match ? match[1].trim() : null
}

test("lo script dev attende il server all'indirizzo su cui Vite ascolta", () => {
  const dev = manifest.scripts.dev
  const url = dev.match(/wait-on (\S+)/)?.[1]
  assert.ok(url, 'lo script dev deve attendere il server di sviluppo')

  const { hostname, port } = new URL(url)
  const viteConfig = readText('vite.renderer.config.js')

  // Il valore predefinito di Vite, `localhost`, si risolve in IPv6 su alcune
  // distribuzioni: se la configurazione non fissa l'indirizzo, `wait-on` resta
  // in attesa per sempre ed Electron non parte mai.
  assert.equal(viteServerOption(viteConfig, 'host'), hostname)
  assert.equal(viteServerOption(viteConfig, 'port'), port)
})

test("lo script dev passa a Electron lo stesso indirizzo che attende", () => {
  const dev = manifest.scripts.dev
  const waited = dev.match(/wait-on (\S+)/)?.[1]
  const passed = dev.match(/PDFIX_DEV_SERVER_URL=(\S+)/)?.[1]
  assert.equal(passed, waited)
})

test('ogni configurazione di avvio di IntelliJ richiama uno script esistente', () => {
  assert.ok(existsSync(runConfigDir), 'le configurazioni di avvio devono essere versionate')

  const files = readdirSync(runConfigDir).filter((name) => name.endsWith('.xml'))
  assert.ok(files.length > 0, 'deve esistere almeno una configurazione di avvio')

  for (const file of files) {
    const xml = readFileSync(path.join(runConfigDir, file), 'utf8')
    const script = xmlValue(xml, 'script')
    assert.ok(script, `${file}: la configurazione deve indicare uno script npm`)
    assert.ok(
      Object.hasOwn(manifest.scripts, script),
      `${file}: lo script "${script}" non esiste in package.json`,
    )
  }
})

test('le configurazioni di avvio puntano al package.json del progetto', () => {
  for (const file of readdirSync(runConfigDir).filter((name) => name.endsWith('.xml'))) {
    const xml = readFileSync(path.join(runConfigDir, file), 'utf8')
    assert.equal(xmlValue(xml, 'package-json'), '$PROJECT_DIR$/package.json', file)
    assert.match(xml, /type="js\.build_tools\.npm"/, file)
  }
})

test("esiste un pulsante di avvio dell'applicazione", () => {
  const scripts = readdirSync(runConfigDir)
    .filter((name) => name.endsWith('.xml'))
    .map((name) => xmlValue(readFileSync(path.join(runConfigDir, name), 'utf8'), 'script'))

  assert.ok(scripts.includes('dev'), 'manca la configurazione di avvio in sviluppo')
  assert.ok(scripts.includes('start'), "manca la configurazione di build e avvio")
})

test('il pulsante di build Linux costruisce e certifica senza bumpare', () => {
  // Costruire i pacchetti non deve mai cambiare la versione: il pulsante usa la
  // catena certificata, non uno degli script `dist:bump*`.
  // Il nome del file segue il nome visibile in IntelliJ e può cambiare: conta lo script.
  const scripts = readdirSync(runConfigDir)
    .filter((name) => name.endsWith('.xml'))
    .map((file) => ({ file, script: xmlValue(readFileSync(path.join(runConfigDir, file), 'utf8'), 'script') }))
  assert.ok(
    scripts.some(({ script }) => script === 'package:linux'),
    'una configurazione IntelliJ lancia la build Linux certificata (package:linux)',
  )
  assert.doesNotMatch(manifest.scripts['package:linux'], /version:bump|dist:bump/)

  for (const { file, script } of scripts) {
    assert.doesNotMatch(script ?? '', /bump/, `${file}: nessun pulsante deve bumpare la versione`)
  }
})

test('la suite e2e dai sorgenti non apre mai finestre sul display reale di Linux', async () => {
  const { e2eCommand } = await import('../scripts/run-e2e.js')
  const env = { DISPLAY: ':0', WAYLAND_DISPLAY: 'wayland-0', PATH: '/usr/bin' }

  const node = '/opt/node/bin/node'
  const cli = '/repo/node_modules/playwright/cli.js'
  const wrapped = e2eCommand({ platform: 'linux', env, xvfbRun: '/usr/bin/xvfb-run', args: ['e2e/shell.spec.js'], node, cli })
  assert.equal(wrapped.command, '/usr/bin/xvfb-run')
  assert.deepEqual(wrapped.args, ['-a', node, cli, 'test', 'e2e/shell.spec.js'])
  assert.equal(wrapped.env.WAYLAND_DISPLAY, undefined)
  assert.equal(wrapped.env.PDFIX_E2E_VIRTUAL, '1')

  // Già sotto display virtuale: niente secondo Xvfb.
  const nested = e2eCommand({ platform: 'linux', env: { ...env, PDFIX_E2E_VIRTUAL: '1' }, xvfbRun: '/usr/bin/xvfb-run', args: [], node, cli })
  assert.equal(nested.command, node)

  assert.throws(() => e2eCommand({ platform: 'linux', env, xvfbRun: null, args: [] }), /xvfb-run non trovato/)

  // Su Windows niente `npx` (è `npx.cmd`, che spawnSync non avvia senza shell): Node e il cli.js di Playwright.
  const windows = e2eCommand({ platform: 'win32', env, xvfbRun: null, args: ['--reporter=line'] })
  assert.equal(windows.command, process.execPath)
  assert.match(windows.args[0], /node_modules[\\/]playwright[\\/]cli\.js$/)
  assert.ok(existsSync(windows.args[0]), 'il cli.js di Playwright esiste davvero')
  assert.deepEqual(windows.args.slice(1), ['test', '--reporter=line'])

  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.match(pkg.scripts['test:e2e'], /node scripts\/run-e2e\.js$/)
})
