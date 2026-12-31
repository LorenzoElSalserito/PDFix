/** Norme delle distribuzioni Linux: i controlli e ciò che il manifesto dichiara. */

import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { metainfo, transactionEnd } from '../scripts/linux-files.js'
import { DEBIAN, requirementsOf } from '../scripts/lib/linux-libraries.js'
import { paths, readJson } from '../scripts/lib/release-meta.js'
import { hasCommand } from '../scripts/lib/system.js'
import { dependsProblems, hookProblems, programProblems, requiresProblems } from '../scripts/verify-linux-packages.js'
import { assistantProblems } from '../scripts/smoke-packaged.js'

const { build } = readJson(paths.packageJson)
const electron = path.join(paths.root, 'node_modules', 'electron', 'dist')
const template = (name) => readFileSync(path.join(paths.root, 'scripts', 'linux', name), 'utf8')

test('l\'rpm dichiara sue le cartelle, così la rimozione non ne lascia', () => {
  const { fpm } = build.rpm
  assert.equal(fpm[fpm.indexOf('--directories') + 1], '/opt/PDFix')
  assert.equal(fpm[fpm.lastIndexOf('--directories') + 1], '/usr/share/licenses/pdfix')
})

test('deb e rpm dichiarano ogni libreria che Electron cerca nel sistema', { skip: !(process.platform === 'linux' && existsSync(electron) && hasCommand('objdump')) }, () => {
  const needs = requirementsOf(electron)
  assert.ok(needs.libraries.has('libgbm.so.1'))
  assert.deepEqual(dependsProblems(build.deb.depends.join(', '), needs), [])
  assert.deepEqual(requiresProblems(build.rpm.depends.join('\n'), needs), [])
})

test('una libreria non dichiarata o sconosciuta e una glibc troppo vecchia si vedono', () => {
  const needs = { libraries: new Map([['libgbm.so.1', 'pdfix'], ['libnuova.so.3', 'pdfix']]), glibc: '2.35' }
  assert.deepEqual(dependsProblems('libc6 (>= 2.25)', needs), [
    'Depends: manca libgbm1 (libgbm.so.1, per pdfix)',
    'pdfix chiede libnuova.so.3: va inclusa o dichiarata',
    'i programmi chiedono glibc 2.35, Depends dichiara 2.25',
  ])
  assert.deepEqual(requiresProblems('libgbm.so.1()(64bit)', needs), ['Requires: manca libnuova.so.3()(64bit) (per pdfix)'])
  assert.ok(Object.values(DEBIAN).every((names) => names.length > 0))
})

test('una cartella del programma senza sandbox o senza profilo AppArmor non passa', () => {
  const app = mkdtempSync(path.join(tmpdir(), 'pdfix-programma-'))
  try {
    mkdirSync(path.join(app, 'resources'))
    assert.deepEqual(programProblems(app).map((problem) => problem.split(':')[0]), ['manca chrome-sandbox', 'manca il profilo AppArmor'])
    writeFileSync(path.join(app, 'chrome-sandbox'), '')
    writeFileSync(path.join(app, 'resources', 'apparmor-profile'), '')
    assert.deepEqual(programProblems(app), [])
    mkdirSync(path.join(app, 'usr'))
    assert.equal(programProblems(app).length, 1)
  } finally {
    rmSync(app, { recursive: true, force: true })
  }
})

test('gli script danno la sandbox a Chromium e tengono il comando in aggiornamento', () => {
  assert.deepEqual(hookProblems(template('after-install.tpl') + template('after-remove.tpl')), [])
  assert.equal(hookProblems('#!/bin/sh\nexit 0\n').length, 3)
  const last = transactionEnd()
  assert.match(last, /^folder='\/opt\/PDFix'$/m)
  assert.match(last, /^program='pdfix'$/m)
  assert.doesNotMatch(last, /\$\{/)
})

test('la scheda dell’app segue lo storico delle versioni e protegge il testo', () => {
  const card = metainfo({ releases: [{ version: '9.9.9', date: 'Tue, 29 Dec 2026 10:00:00 +0100' }] })
  assert.match(card, /<release version="9\.9\.9" date="2026-12-29"\/>/)
  assert.match(card, /<launchable type="desktop-id">PDFix\.desktop<\/launchable>/)
  assert.match(card, /<summary xml:lang="it">/)
})

test('il server per gli assistenti che non risponde o sbaglia ferma il collaudo', () => {
  assert.deepEqual(assistantProblems({ ok: true }), [])
  assert.deepEqual(assistantProblems(null), ['nessun report: il server per gli assistenti non è partito'])
  assert.match(assistantProblems({ ok: false, error: 'accesso spento' })[0], /accesso spento/)
})
