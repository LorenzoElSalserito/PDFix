/** Il comando con cui un assistente avvia il server, e la copia fuori dall'app. */

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { assistantLaunch } from '../electron/lib/assistant-server.js'

function setUp(t) {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'pdfix-assistente-'))
  t.after(() => rmSync(dataDir, { recursive: true, force: true }))
  const source = path.join(dataDir, 'nuovo.cjs')
  writeFileSync(source, 'uno')
  const installed = path.join(dataDir, 'mcp', 'pdfix-mcp.cjs')
  return { dataDir, source, installed, launch: (options) => assistantLaunch({ source, dataDir, execPath: '/opt/PDFix/pdfix', env: {}, platform: 'linux', ...options }) }
}

test('il server si copia fuori dall’app, e di nuovo solo quando cambia', async (t) => {
  const { dataDir, source, installed, launch } = setUp(t)
  assert.deepEqual(await launch(), {
    command: '/opt/PDFix/pdfix',
    args: [installed],
    env: { ELECTRON_RUN_AS_NODE: '1', PDFIX_DATA_DIR: dataDir },
    platform: 'linux',
  })
  const { mtimeMs } = statSync(installed)
  await launch()
  assert.equal(statSync(installed).mtimeMs, mtimeMs)
  writeFileSync(source, 'due')
  await launch()
  assert.equal(readFileSync(installed, 'utf8'), 'due')
  assert.deepEqual(readdirSync(path.dirname(installed)), ['pdfix-mcp.cjs'])
})

test('un’AppImage si avvia dal suo file; la versione portabile non ha un comando', async (t) => {
  const { installed, launch } = setUp(t)
  const env = { APPDIR: '/tmp/.mount_ab', APPIMAGE: '/home/ada/PDFix.AppImage' }
  const { command, args } = await launch({ env, execPath: '/tmp/.mount_ab/pdfix' })
  // L'opzione in coda: altrimenti il lanciatore dell'AppImage la mette in testa, e la modalità Node non parte.
  assert.deepEqual([command, ...args], ['/home/ada/PDFix.AppImage', installed, '--no-sandbox'])
  // PDFix installato e aperto da un'altra app in AppImage: il comando resta il suo.
  assert.equal((await launch({ env })).command, '/opt/PDFix/pdfix')
  assert.equal(await launch({ env: { PORTABLE_EXECUTABLE_FILE: 'C:\\PDFix.exe', PORTABLE_EXECUTABLE_APP_FILENAME: 'pdfix' } }), null)
  assert.equal((await launch({ env: { PORTABLE_EXECUTABLE_FILE: 'C:\\Altro.exe', PORTABLE_EXECUTABLE_APP_FILENAME: 'altro' } })).command, '/opt/PDFix/pdfix')
})

test('un’AppImage si riconosce anche se la cartella temporanea è un collegamento', { skip: process.platform === 'win32' }, async (t) => {
  const { dataDir, launch } = setUp(t)
  const folder = realpathSync(dataDir)
  mkdirSync(path.join(folder, 'montata'))
  symlinkSync(path.join(folder, 'montata'), path.join(folder, 'collegamento'))
  const env = { APPDIR: path.join(folder, 'collegamento'), APPIMAGE: '/home/ada/PDFix.AppImage' }
  assert.equal((await launch({ env, execPath: path.join(folder, 'montata', 'pdfix') })).command, '/home/ada/PDFix.AppImage')
})
