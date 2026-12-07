/**
 * Test delle verifiche sui pacchetti costruiti.
 *
 * Coprono i controlli che decidono se una build puo' diventare una release:
 * conformita' di `.deb` e `.rpm`, integrita' dell'immagine snap, collaudo dei
 * runtime inclusi, apertura isolata degli artefatti, catena Linux senza bump.
 *
 * I test che richiedono squashfs-tools si escludono da soli dove gli strumenti
 * non ci sono.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { PKG_NAME, SECTION, currentVersion } from '../scripts/lib/release-meta.js'
import { parseControl } from '../scripts/deb-finalize.js'
import {
  EXPECTED_LINTIAN_TAGS,
  controlProblems,
  payloadProblems,
  unexpectedLintianTags,
  pickPackage,
} from '../scripts/verify-deb.js'
import { findTemplateArchive, inspectSnapTree, pickSnap, scriptsReferencedByCommand } from '../scripts/snap-finalize.js'
import {
  desktopExecProblems,
  headerProblems,
  parseHeader,
  parseListing,
  payloadProblems as rpmPayloadProblems,
} from '../scripts/verify-rpm.js'
import { artifactsToSmoke, missingLibraries, smokeProblems } from '../scripts/smoke-packaged.js'
import {
  PAYLOAD_EXECUTABLES,
  chooseSandbox,
  formatOf,
  nsisInstallArgs,
  sandboxArgs,
  shellQuote,
  virtualDisplayEnv,
  withoutHostPath,
  removeScratch,
} from '../scripts/lib/artifacts.js'
import { buildTmpDir, systemEnv } from '../scripts/lib/system.js'
import { parseArgs as parseE2eArgs, suiteCommand } from '../scripts/run-packaged-e2e.js'
import { changedVersionFiles, snapshotVersionFiles, versionChangeMessage, versionRelevantText } from '../scripts/version-guard.js'
import { VERSION_FILES } from '../scripts/verify-committed-version.js'
import { E2E_FLAGS, certificationSteps, missingTools } from '../scripts/package-linux.js'

const hasTool = (command) => spawnSync('command', ['-v', command], { shell: true }).status === 0
const canSquash = hasTool('mksquashfs') && hasTool('unsquashfs')

function workspace(prefix) {
  const dir = mkdtempSync(path.join(tmpdir(), prefix))
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

function goodControl(version) {
  return parseControl(
    [
      `Package: ${PKG_NAME}`,
      `Version: ${version}`,
      `Section: ${SECTION}`,
      'Priority: optional',
      'Architecture: amd64',
      'Maintainer: Lorenzo De Marco <lorenzo@example.com>',
      'Description: Unione di PDF e conversione in PDF/A, offline',
      ' Descrizione estesa su una riga sola.',
      '',
    ].join('\n'),
  )
}

// ------------------------------------------------------------------ deb -----

test('un control conforme non produce segnalazioni', () => {
  assert.deepEqual(controlProblems(goodControl('2.0.1'), '2.0.1'), [])
})

test('la versione del control deve coincidere con quella del progetto', () => {
  const problems = controlProblems(goodControl('1.0.0'), '2.0.1')
  assert.equal(problems.length, 1)
  assert.match(problems[0], /Version = "1\.0\.0", atteso "2\.0\.1"/)
})

test('i campi FPM e le sezioni invalide vengono segnalati', () => {
  const fields = goodControl('2.0.1')
  fields.set('License', 'AGPL-3.0')
  fields.set('Vendor', 'Chiunque')
  fields.set('Section', 'default')
  const problems = controlProblems(fields, '2.0.1')
  assert.ok(problems.some((problem) => /campo non Debian presente \(License\)/.test(problem)))
  assert.ok(problems.some((problem) => /campo non Debian presente \(Vendor\)/.test(problem)))
  assert.ok(problems.some((problem) => /Section = "default"/.test(problem)))
})

test('una descrizione malformata viene segnalata', () => {
  const fields = goodControl('2.0.1')
  fields.set('Description', `${'x'.repeat(90)}\n riga valida\nriga non indentata`)
  const problems = controlProblems(fields, '2.0.1')
  assert.ok(problems.some((problem) => /synopsis di 90 caratteri/.test(problem)))
  assert.ok(problems.some((problem) => /non indentata/.test(problem)))
})

test('un maintainer senza indirizzo email viene segnalato', () => {
  const fields = goodControl('2.0.1')
  fields.set('Maintainer', 'Lorenzo De Marco')
  assert.ok(controlProblems(fields, '2.0.1').some((problem) => /Maintainer non nel formato/.test(problem)))
})

test('il payload deve essere root:root con permessi standard', () => {
  const listing = [
    'drwxr-xr-x root/root         0 2026-08-30 18:00 ./opt/PDFix/',
    '-rw-r--r-- root/root      1024 2026-08-30 18:00 ./opt/PDFix/resources.pak',
    '-rwxr-xr-x root/root      2048 2026-08-30 18:00 ./opt/PDFix/pdfix',
  ].join('\n')
  assert.deepEqual(payloadProblems(listing), [])
})

test('proprietario, permessi e librerie eseguibili vengono intercettati', () => {
  const listing = [
    'drwxrwxr-x root/root         0 2026-08-30 18:00 ./opt/PDFix/',
    '-r--r--r-- lorenzo/lorenzo 1024 2026-08-30 18:00 ./opt/PDFix/dati.pak',
    '-rwxr-xr-x root/root      2048 2026-08-30 18:00 ./opt/PDFix/libEGL.so',
  ].join('\n')
  const problems = payloadProblems(listing)
  assert.ok(problems.some((problem) => /permessi non standard \(drwxrwxr-x\)/.test(problem)))
  assert.ok(problems.some((problem) => /proprietario diverso da root:root/.test(problem)))
  assert.ok(problems.some((problem) => /libreria condivisa eseguibile/.test(problem)))
})

test('i tag lintian attesi non fanno fallire la verifica', () => {
  const output = [
    'E: pdfix: dir-or-file-in-opt [opt/PDFix/pdfix]',
    'E: pdfix: embedded-library freetype [opt/PDFix/pdfix]',
    'W: pdfix: maintainer-script-ignores-errors [postinst]',
  ].join('\n')
  assert.deepEqual(unexpectedLintianTags(output), [])
})

test('un tag lintian eliminabile fa fallire la verifica', () => {
  const output = [
    'E: pdfix: dir-or-file-in-opt [opt/PDFix/pdfix]',
    'E: pdfix: unknown-section default',
    'W: pdfix: synopsis-too-long',
    'E: pdfix: unknown-section default',
  ].join('\n')
  const unexpected = unexpectedLintianTags(output)
  assert.deepEqual(unexpected.sort(), ['E: unknown-section', 'W: synopsis-too-long'])
})

test('l elenco dei tag attesi non contiene tag eliminabili', () => {
  for (const eliminabile of [
    'unknown-section',
    'synopsis-too-long',
    'extended-description-line-too-long',
    'wrong-name-for-changelog-of-native-package',
    'non-standard-dir-perm',
    'non-standard-file-perm',
    'shared-library-is-executable',
    'odd-permissions-on-shared-library',
  ]) {
    assert.equal(EXPECTED_LINTIAN_TAGS.has(eliminabile), false, `${eliminabile} non deve essere tollerato`)
  }
})

// ----------------------------------------------------------------- snap -----

function buildSnapTree({ withTemplate, withGui = true } = {}) {
  const { dir, cleanup } = workspace('pdfix-snaptree-')
  const root = path.join(dir, 'image')
  mkdirSync(path.join(root, 'meta', 'gui'), { recursive: true })

  writeFileSync(
    path.join(root, 'meta', 'snap.yaml'),
    [
      'name: pdfix',
      `version: ${currentVersion()}`,
      'base: core22',
      'confinement: strict',
      'grade: stable',
      'summary: Unione di PDF e conversione in PDF/A',
      'description: PDFix unisce documenti PDF.',
      'apps:',
      '  pdfix:',
      '    command: command.sh',
      '',
    ].join('\n'),
    'utf8',
  )
  writeFileSync(
    path.join(root, 'command.sh'),
    '#!/bin/bash -e\nexec "$SNAP/desktop-init.sh" "$SNAP/desktop-common.sh" "$SNAP/pdfix" "$@"\n',
    'utf8',
  )
  chmodSync(path.join(root, 'command.sh'), 0o755)
  writeFileSync(path.join(root, 'pdfix'), 'binario finto\n', 'utf8')

  if (withGui) {
    writeFileSync(path.join(root, 'meta', 'gui', 'PDFix.desktop'), '[Desktop Entry]\nName=PDFix\n', 'utf8')
    writeFileSync(path.join(root, 'meta', 'gui', 'icon.png'), 'png finto\n', 'utf8')
  }

  // Riproduce il difetto di electron-builder: il template resta un archivio.
  const templateDir = path.join(dir, 'template')
  mkdirSync(templateDir, { recursive: true })
  for (const script of ['desktop-init.sh', 'desktop-common.sh']) {
    writeFileSync(path.join(templateDir, script), '#!/bin/sh\nexec "$@"\n', 'utf8')
    chmodSync(path.join(templateDir, script), 0o755)
  }
  if (withTemplate) {
    spawnSync('tar', ['-cf', path.join(root, 'snap-template-electron-4.0-2-amd64.tar'), '-C', templateDir, '.'])
  }

  return { dir, root, cleanup }
}

test('il template non estratto viene riconosciuto', () => {
  const tree = buildSnapTree({ withTemplate: true })
  try {
    assert.match(path.basename(findTemplateArchive(tree.root)), /^snap-template-.*\.tar$/)
    const problems = inspectSnapTree(tree.root, { version: currentVersion() })
    assert.ok(problems.some((problem) => /script di avvio mancante: desktop-init\.sh/.test(problem)))
    assert.ok(problems.some((problem) => /template del runtime/.test(problem)))
  } finally {
    tree.cleanup()
  }
})

// Il filesystem di Windows non ha i bit di esecuzione: `chmod 0755` non li
// scrive, quindi l'immagine sintetica risulterebbe sempre con il comando non
// eseguibile. Il controllo resta valido dove lo snap si costruisce davvero.
test('un immagine completa non produce segnalazioni', { skip: process.platform === 'win32' }, () => {
  const tree = buildSnapTree({ withTemplate: false })
  try {
    for (const script of ['desktop-init.sh', 'desktop-common.sh']) {
      writeFileSync(path.join(tree.root, script), '#!/bin/sh\nexec "$@"\n', 'utf8')
    }
    assert.deepEqual(inspectSnapTree(tree.root, { version: currentVersion() }), [])
    assert.equal(findTemplateArchive(tree.root), null)
  } finally {
    tree.cleanup()
  }
})

test('versione incoerente, devmode e gui mancante vengono segnalati', () => {
  const tree = buildSnapTree({ withTemplate: false, withGui: false })
  try {
    for (const script of ['desktop-init.sh', 'desktop-common.sh']) {
      writeFileSync(path.join(tree.root, script), '#!/bin/sh\n', 'utf8')
    }
    const problems = inspectSnapTree(tree.root, { version: '9.9.9' })
    assert.ok(problems.some((problem) => /versione .*, attesa 9\.9\.9/.test(problem)))
    assert.ok(problems.some((problem) => /nessun file \.desktop/.test(problem)))
    assert.ok(problems.some((problem) => /nessuna icona/.test(problem)))
  } finally {
    tree.cleanup()
  }
})

test('gli script richiamati da command.sh vengono estratti dal testo', () => {
  const scripts = scriptsReferencedByCommand(
    '#!/bin/bash -e\nexec "$SNAP/desktop-init.sh" "$SNAP/desktop-common.sh" "$SNAP/desktop-gnome-specific.sh" "$SNAP/pdfix" "$@"',
  )
  assert.deepEqual(scripts, ['desktop-init.sh', 'desktop-common.sh', 'desktop-gnome-specific.sh'])
})

test('snap-finalize ripara e ricompatta un immagine reale', { skip: !canSquash }, () => {
  const tree = buildSnapTree({ withTemplate: true })
  try {
    const snapPath = path.join(tree.dir, 'pdfix-test.snap')
    const packed = spawnSync('mksquashfs', [tree.root, snapPath, '-noappend', '-quiet', '-no-progress', '-all-root'], {
      encoding: 'utf8',
    })
    assert.equal(packed.status, 0, packed.stderr)

    const finalize = spawnSync(process.execPath, ['scripts/snap-finalize.js', snapPath], { encoding: 'utf8' })
    assert.equal(finalize.status, 0, finalize.stdout + finalize.stderr)
    assert.match(finalize.stdout, /Template del runtime estratto/)

    const extracted = path.join(tree.dir, 'verifica')
    const unpacked = spawnSync('unsquashfs', ['-q', '-no-progress', '-d', extracted, snapPath], { encoding: 'utf8' })
    assert.equal(unpacked.status, 0, unpacked.stderr)

    assert.ok(existsSync(path.join(extracted, 'desktop-init.sh')), 'gli script del template sono nell immagine')
    assert.equal(findTemplateArchive(extracted), null, 'l archivio del template e stato rimosso')
    assert.deepEqual(inspectSnapTree(extracted, { version: currentVersion() }), [])

    // Idempotenza: una seconda esecuzione non trova piu' nulla da riparare.
    const again = spawnSync(process.execPath, ['scripts/snap-finalize.js', snapPath], { encoding: 'utf8' })
    assert.equal(again.status, 0, again.stdout + again.stderr)
    assert.equal(/Template del runtime estratto/.test(again.stdout), false)

    const reextracted = path.join(tree.dir, 'verifica2')
    spawnSync('unsquashfs', ['-q', '-no-progress', '-d', reextracted, snapPath])
    assert.deepEqual(readdirSync(reextracted).sort(), readdirSync(extracted).sort())
  } finally {
    tree.cleanup()
  }
})

// ------------------------------------------- scelta dell'artefatto da verificare -----

test('viene verificato il pacchetto della versione in corso, non il primo in elenco', () => {
  const presenti = [
    'pdfix_v1.0.0_amd64.deb',
    'pdfix_v1.0.1_amd64.deb',
    'pdfix_v1.0.1_x86_64.AppImage',
    'builder-debug.yml',
  ]
  assert.equal(pickPackage(presenti, '1.0.1'), 'pdfix_v1.0.1_amd64.deb')
  assert.equal(pickPackage(presenti, '1.0.0'), 'pdfix_v1.0.0_amd64.deb')
})

test('senza il pacchetto della versione attesa non se ne verifica un altro', () => {
  assert.equal(pickPackage(['pdfix_v1.0.0_amd64.deb'], '2.0.0'), null)
  assert.equal(pickPackage([], '1.0.1'), null)
})

test('la stessa regola vale per lo snap', () => {
  const presenti = ['pdfix_v1.0.0_amd64.snap', 'pdfix_v1.0.1_amd64.snap', 'pdfix_v1.0.1_amd64.deb']
  assert.equal(pickSnap(presenti, '1.0.1'), 'pdfix_v1.0.1_amd64.snap')
  assert.equal(pickSnap(presenti, '9.9.9'), null)
})

// ------------------------------------------------------------------ rpm -----

const RPM_LISTING = [
  'drwxr-xr-x    2 root     root                        0 Sep 10 10:32 /opt/PDFix',
  '-rwxr-xr-x    1 root     root                219917560 Sep 10 10:32 /opt/PDFix/pdfix',
  '-rw-r--r--    1 root     root                  4525320 Sep 10 10:32 /opt/PDFix/resources/app.asar',
  '-rw-r--r--    1 root     root                      369 Sep 10 10:32 /usr/share/applications/PDFix.desktop',
  '-rw-r--r--    1 root     root                     7483 Sep 10 10:31 /usr/share/icons/hicolor/128x128/apps/pdfix.png',
  'lrwxrwxrwx    1 root     root                       16 Sep 10 10:32 /usr/share/doc/pdfix/nome con spazi -> /opt/PDFix/pdfix',
].join('\n')

const rpmAtteso = { version: '2.0.1', license: 'AGPL-3.0-or-later', homepage: 'https://example.org/pdfix' }

test('un intestazione RPM coerente non produce segnalazioni', () => {
  const fields = parseHeader(
    [
      `NAME=${PKG_NAME}`,
      'VERSION=2.0.1',
      'RELEASE=1',
      'ARCH=x86_64',
      'LICENSE=AGPL-3.0-or-later',
      'URL=https://example.org/pdfix',
      'SUMMARY=Il coltellino svizzero dei PDF',
      'VENDOR=Lorenzo',
    ].join('\n'),
  )
  assert.deepEqual(headerProblems(fields, rpmAtteso), [])
})

test('versione, licenza e URL di un RPM convertito vengono segnalati', () => {
  // È l'intestazione che produce `alien` partendo dal .deb: funziona, ma non
  // dichiara licenza e progetto.
  const fields = parseHeader('NAME=pdfix\nVERSION=1.0.0\nRELEASE=2\nARCH=x86_64\nLICENSE=see /usr/share/doc/pdfix/copyright\nURL=(none)\nSUMMARY=x\n')
  const problems = headerProblems(fields, rpmAtteso)
  assert.ok(problems.some((problem) => /VERSION = "1\.0\.0", atteso "2\.0\.1"/.test(problem)))
  assert.ok(problems.some((problem) => /LICENSE/.test(problem)))
  assert.ok(problems.some((problem) => /URL = "\(none\)"/.test(problem)))
})

test('l elenco del payload RPM viene letto, collegamenti e spazi compresi', () => {
  const entries = parseListing(RPM_LISTING)
  assert.equal(entries.length, 6)
  assert.deepEqual(entries.at(-1), {
    mode: 'lrwxrwxrwx',
    user: 'root',
    group: 'root',
    path: '/usr/share/doc/pdfix/nome con spazi',
    target: '/opt/PDFix/pdfix',
  })
  assert.deepEqual(rpmPayloadProblems(entries), [])
})

test('un payload RPM senza eseguibile, voce di menu o proprietario root viene segnalato', () => {
  const entries = parseListing(
    [
      '-rw-rw-rw-    1 lorenzo  lorenzo   10 Sep 10 10:32 /opt/PDFix/resources/app.asar',
      '-rw-r--r--    1 root     root      10 Sep 10 10:32 /opt/PDFix/pdfix',
    ].join('\n'),
  )
  const problems = rpmPayloadProblems(entries)
  assert.ok(problems.some((problem) => /proprietario diverso da root:root/.test(problem)))
  assert.ok(problems.some((problem) => /scrivibile da chiunque/.test(problem)))
  assert.ok(problems.some((problem) => /non è eseguibile/.test(problem)))
  assert.ok(problems.some((problem) => /voce di menu/.test(problem)))
  assert.ok(problems.some((problem) => /icona/.test(problem)))
})

test('la voce di menu RPM deve avviare qualcosa che il pacchetto installa', () => {
  const entries = parseListing(RPM_LISTING)
  const postinst = "ln -sf '/opt/PDFix/pdfix' '/usr/bin/pdfix'"
  assert.deepEqual(desktopExecProblems('[Desktop Entry]\nExec=/opt/PDFix/pdfix %U\n', entries, ''), [])
  assert.deepEqual(desktopExecProblems('[Desktop Entry]\nExec=pdfix %U\n', entries, postinst), [])
  assert.equal(desktopExecProblems('[Desktop Entry]\nExec=pdfix %U\n', entries, '').length, 1)
  assert.equal(desktopExecProblems('[Desktop Entry]\nExec="/opt/Altro/pdfix" %U\n', entries, postinst).length, 1)
  assert.deepEqual(desktopExecProblems('[Desktop Entry]\nName=PDFix\n', entries, postinst), ['voce di menu senza Exec'])
})

// ------------------------------------------- runtime inclusi (smoke) -----

test('ldd: le librerie mancanti si riconoscono solo con LC_ALL=C', () => {
  const output = [
    '\tlinux-vdso.so.1 (0x00007ffc)',
    '\tlibffmpeg.so => /opt/PDFix/libffmpeg.so (0x00007f)',
    '\tlibgtk-3.so.0 => not found',
    '\tlibnss3.so => not found',
  ].join('\n')
  assert.deepEqual(missingLibraries(output), ['libgtk-3.so.0', 'libnss3.so'])
  // In italiano lo stesso output passerebbe: per questo lo script forza LC_ALL=C.
  assert.deepEqual(missingLibraries('\tlibgtk-3.so.0 => non trovato'), [])
  assert.equal(systemEnv({ LANG: 'it_IT.UTF-8' }).LC_ALL, 'C')
})

test('l esito della prova del motore viene giudicato per intero', () => {
  const buono = { electron: '43.2.0', result: { ok: true, pages: 2, pdfa: true } }
  assert.deepEqual(smokeProblems(buono, '%PDF-1.4\n%'), [])
  assert.deepEqual(smokeProblems(null, ''), ['nessun report: il runtime incluso non è partito'])
  assert.match(smokeProblems({ electron: '43.2.0', result: { ok: false, error: 'Operazione non valida' } }, '')[0], /Operazione non valida/)
  const parziale = smokeProblems({ electron: null, result: { ok: true, pages: 1, pdfa: false } }, '%PDF-1.7')
  assert.equal(parziale.length, 4, parziale.join('\n'))
})

test('si collauda un artefatto per architettura, della versione corrente', () => {
  const nomi = ['pdfix_v1.0.0_arm64.dmg', 'pdfix_v1.0.1_arm64.dmg', 'pdfix_v1.0.1_x64.dmg', 'pdfix_v1.0.1_arm64.zip']
  const attesi = [
    { target: 'dmg', suffix: '.dmg', arches: ['x64', 'arm64'] },
    { target: 'zip', suffix: '.zip', arches: ['x64', 'arm64'] },
  ]
  assert.deepEqual(artifactsToSmoke(nomi, '1.0.1', attesi), [
    { name: 'pdfix_v1.0.1_x64.dmg', arch: 'x64' },
    { name: 'pdfix_v1.0.1_arm64.dmg', arch: 'arm64' },
    { name: 'pdfix_v1.0.1_arm64.zip', arch: 'arm64' },
  ])
  assert.deepEqual(artifactsToSmoke(['pdfix_v1.0.1_amd64.deb'], '1.0.1', [{ target: 'deb', suffix: '.deb', arches: [] }]), [
    { name: 'pdfix_v1.0.1_amd64.deb', arch: null },
  ])
})

test('il formato di un artefatto si riconosce dal nome', () => {
  assert.equal(formatOf('pdfix_v1.0.1_amd64.deb'), 'deb')
  assert.equal(formatOf('pdfix_v1.0.1_x86_64.rpm'), 'rpm')
  assert.equal(formatOf('pdfix_v1.0.1_x86_64.AppImage'), 'AppImage')
  assert.equal(formatOf('pdfix_v1.0.1_x64_setup.exe'), 'nsis')
  assert.equal(formatOf('pdfix_v1.0.1_x64_portable.exe'), 'portable')
  assert.equal(formatOf('pdfix_v1.0.1_x64.exe'), null)
  for (const format of ['deb', 'rpm', 'AppImage', 'snap', 'nsis', 'dmg', 'zip']) {
    assert.ok(PAYLOAD_EXECUTABLES[format], `manca l eseguibile del payload ${format}`)
  }
})

test('il PATH dell host viene tolto in ogni grafia', () => {
  const env = withoutHostPath({ Path: 'C:\\Windows', PATH: '/usr/bin', HOME: '/home/x' }, '/vuoto')
  assert.deepEqual(env, { HOME: '/home/x', PATH: '/vuoto' })
})

test('sotto display virtuale Electron non raggiunge il compositor Wayland reale', () => {
  const env = virtualDisplayEnv({ DISPLAY: ':99', WAYLAND_DISPLAY: 'wayland-0' })
  assert.equal(env.WAYLAND_DISPLAY, undefined)
  assert.equal(env.ELECTRON_OZONE_PLATFORM_HINT, 'x11')
  assert.equal(env.DISPLAY, ':99')
})

test('la sandbox espone librerie e dati di sistema, non gli eseguibili dell host', () => {
  const layout = [
    { path: '/bin', link: 'usr/bin' },
    { path: '/lib', link: 'usr/lib' },
    { path: '/lib64', link: null },
    { path: '/sbin', link: null },
  ]
  const args = sandboxArgs({
    layout,
    readOnly: ['/payload'],
    readWrite: ['/tmp/lavoro'],
    setenv: { PATH: '/vuoto', HOME: '/tmp/lavoro/home' },
  })
  const joined = args.join(' ')
  assert.match(joined, /--ro-bind \/usr\/lib \/usr\/lib/)
  assert.match(joined, /--ro-bind \/usr\/share \/usr\/share/)
  assert.match(joined, /--symlink usr\/bin \/bin/, 'un collegamento che non porta da nessuna parte')
  assert.match(joined, /--ro-bind \/lib64 \/lib64/)
  assert.doesNotMatch(joined, /\/usr\/bin \/usr\/bin|\/usr\/local|--ro-bind \/sbin|--bind \/ \//)
  assert.match(joined, /--unshare-all/, 'la prova del motore gira senza rete')
  assert.match(joined, /--clearenv/)
  assert.match(joined, /--setenv PATH \/vuoto/)
  assert.ok(args.indexOf('/tmp/lavoro') < args.indexOf('/payload'), 'il payload resta in sola lettura anche dentro i temporanei')

  const gui = sandboxArgs({ layout, setenv: {}, gui: true, tmp: '/tmp' }).join(' ')
  assert.doesNotMatch(gui, /--unshare-all|--unshare-net|--clearenv/, 'Playwright deve raggiungere il processo e il display')
  assert.match(gui, /--bind \/tmp \/tmp/)
  assert.match(gui, /--unsetenv WAYLAND_DISPLAY/)
})

test('lo script di avvio in sandbox cita ogni argomento', () => {
  assert.equal(shellQuote("percorso con l'apice"), `'percorso con l'\\''apice'`)
  assert.equal(shellQuote('semplice'), "'semplice'")
})

test('senza bwrap la sandbox manca solo se non e obbligatoria', () => {
  assert.equal(chooseSandbox({ platform: 'linux', env: {}, usable: () => true }), true)
  assert.equal(chooseSandbox({ platform: 'win32', env: { PDFIX_REQUIRE_BWRAP: '1' }, usable: () => true }), false)
  assert.throws(() => chooseSandbox({ platform: 'linux', env: { PDFIX_REQUIRE_BWRAP: '1' }, usable: () => false }), /PDFIX_REQUIRE_BWRAP/)
})

test('l installazione silenziosa NSIS mette /D= per ultimo e senza virgolette', () => {
  const args = nsisInstallArgs('C:\\Temp\\percorso rilocato')
  assert.equal(args.at(-1), '/D=C:\\Temp\\percorso rilocato')
  assert.ok(args.includes('/S'))
  assert.ok(args.includes('/currentuser'))
})

// ------------------------------------------------ e2e sui pacchetti -----

test('le opzioni della suite sui pacchetti scelgono formato, isolamento e argomenti di Playwright', () => {
  assert.deepEqual(parseE2eArgs(['--rpm', '--isolated', '--', 'e2e/operations.spec.js']), {
    from: null,
    suffix: '.rpm',
    isolated: true,
    playwrightArgs: ['e2e/operations.spec.js'],
  })
  assert.equal(parseE2eArgs(['--nsis']).suffix, '_setup.exe')
  assert.match(parseE2eArgs(['--dmg']).suffix, /_(arm64|x64|ia32)\.dmg$/)
  assert.throws(() => parseE2eArgs(['--boh']), /argomento sconosciuto/)
})

test('sotto Linux la suite sui pacchetti gira sempre sotto xvfb-run', () => {
  const base = { node: '/n/node', cli: '/r/cli.js' }
  assert.deepEqual(suiteCommand({ ...base, platform: 'linux', xvfbRun: '/usr/bin/xvfb-run' }), {
    command: '/usr/bin/xvfb-run',
    args: ['-a', '/n/node', '/r/cli.js', 'test'],
  })
  // Il PATH si toglie dentro xvfb-run, che ne ha bisogno per trovare Xvfb.
  assert.deepEqual(suiteCommand({ ...base, platform: 'linux', xvfbRun: '/usr/bin/xvfb-run', emptyPath: '/vuoto', extra: ['x.spec.js'] }), {
    command: '/usr/bin/xvfb-run',
    args: ['-a', 'env', 'PATH=/vuoto', '/n/node', '/r/cli.js', 'test', 'x.spec.js'],
  })
  assert.throws(() => suiteCommand({ ...base, platform: 'linux', xvfbRun: null }), /display reale/)
  assert.deepEqual(suiteCommand({ ...base, platform: 'win32', xvfbRun: null }), { command: '/n/node', args: ['/r/cli.js', 'test'] })
})

// --------------------------------------------------- versione invariata -----

test('la guardia della versione si accorge di un file cambiato dalla build', () => {
  const { dir, cleanup } = workspace('pdfix-version-guard-')
  try {
    for (const file of VERSION_FILES) writeFileSync(path.join(dir, file), `contenuto di ${file}\n`, 'utf8')
    const prima = snapshotVersionFiles(dir)
    assert.deepEqual(changedVersionFiles(prima, snapshotVersionFiles(dir)), [])
    assert.equal(versionChangeMessage([]), null)

    writeFileSync(path.join(dir, 'package.json'), '{"version":"9.9.9"}\n', 'utf8')
    rmSync(path.join(dir, 'CHANGELOG.md'))
    const cambiati = changedVersionFiles(prima, snapshotVersionFiles(dir))
    assert.deepEqual(cambiati.sort(), ['CHANGELOG.md', 'package.json'])
    assert.match(versionChangeMessage(cambiati), /senza bump/)
  } finally {
    cleanup()
  }
})

test('una voce nuova in [Unreleased] durante la build non conta come bump, una versione nuova sì', () => {
  const { dir, cleanup } = workspace('pdfix-version-guard-')
  const changelog = path.join(dir, 'CHANGELOG.md')
  const storia = '## [1.3.3] - 2026-09-10\n\n### Fixed\n\n- voce\n'
  try {
    for (const file of VERSION_FILES) writeFileSync(path.join(dir, file), `contenuto di ${file}\n`, 'utf8')
    writeFileSync(changelog, `# Changelog\n\n## [Unreleased]\n\n${storia}`, 'utf8')
    const prima = snapshotVersionFiles(dir)

    writeFileSync(changelog, `# Changelog\n\n## [Unreleased]\n\n### Added\n\n- novità\n\n${storia}`, 'utf8')
    assert.deepEqual(changedVersionFiles(prima, snapshotVersionFiles(dir)), [])

    writeFileSync(changelog, `# Changelog\n\n## [Unreleased]\n\n## [1.3.4] - 2026-12-06\n\n- novità\n\n${storia}`, 'utf8')
    assert.deepEqual(changedVersionFiles(prima, snapshotVersionFiles(dir)), ['CHANGELOG.md'])
  } finally {
    cleanup()
  }
  assert.equal(versionRelevantText('package.json', 'x'), 'x')
  assert.equal(versionRelevantText('CHANGELOG.md', '## [Unreleased]\n'), '')
})

// ------------------------------------------------ catena Linux -----

test('la catena Linux certifica ogni formato dichiarato, isolata', () => {
  const targets = ['deb', 'rpm', 'AppImage', 'snap']
  const steps = certificationSteps({ build: true, linuxTargets: targets })
  const comandi = steps.map(({ args }) => args.join(' '))

  assert.match(comandi[0], /run package:prepare$/)
  assert.ok(comandi.some((comando) => /verify-release-artifacts\.js/.test(comando)))
  for (const script of ['verify-deb.js', 'verify-rpm.js', 'snap-finalize.js', 'smoke-packaged.js']) {
    assert.ok(comandi.some((comando) => comando.includes(script)), `manca ${script}`)
  }
  for (const target of targets) {
    assert.ok(comandi.includes(`${path.join('scripts', 'run-packaged-e2e.js')} ${E2E_FLAGS[target]} --isolated`), `manca la e2e su ${target}`)
  }

  const soloCertificazione = certificationSteps({ build: false, linuxTargets: targets })
  assert.equal(soloCertificazione.some(({ args }) => args.join(' ').includes('electron-builder')), false)
  assert.equal(soloCertificazione.length, steps.length - 2)
})

test('la catena Linux elenca i pacchetti da installare per gli strumenti mancanti', () => {
  assert.deepEqual(missingTools({ build: true }, () => true), [])
  const mancanti = missingTools({ build: true }, (tool) => !['rpmbuild', 'rpm2cpio', 'xvfb-run'].includes(tool))
  assert.deepEqual(mancanti.sort(), ['rpm', 'xvfb'])
  assert.deepEqual(missingTools({ build: false }, (tool) => tool !== 'rpmbuild'), [])
})

test('i temporanei della catena vanno su disco, non nel tmpfs di /tmp', () => {
  const { dir, cleanup } = workspace('pdfix-buildtmp-')
  try {
    const scelta = path.join(dir, 'scelta')
    assert.equal(buildTmpDir({ PDFIX_BUILD_TMPDIR: scelta }), scelta)
    assert.ok(existsSync(scelta))
    assert.match(buildTmpDir({}), /\.cache[\\/]pdfix-build[\\/]tmp$/)
  } finally {
    cleanup()
  }
})

test('la cartella temporanea si toglie con più tentativi, e se resta non boccia il collaudo', () => {
  // Caso dei runner Windows: il portable appena chiuso tiene ancora aperti i suoi file.
  const calls = []
  assert.equal(removeScratch('C:/tmp/pdfix-portable-x', { remove: (dir, options) => calls.push({ dir, options }) }), true)
  assert.equal(calls[0].options.recursive, true)
  assert.ok(calls[0].options.maxRetries >= 10, 'riprova per qualche secondo')

  const warnings = []
  const busy = Object.assign(new Error('directory not empty'), { code: 'ENOTEMPTY' })
  const removed = removeScratch('C:/tmp/pdfix-portable-y', {
    remove: () => {
      throw busy
    },
    warn: (message) => warnings.push(message),
  })
  assert.equal(removed, false)
  assert.match(warnings[0], /ENOTEMPTY.*pdfix-portable-y/)
})
