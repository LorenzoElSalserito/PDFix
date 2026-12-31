/** Che cosa i programmi chiedono a un sistema Linux, e quali pacchetti Debian rispondono. */

import { spawnSync } from 'node:child_process'
import { closeSync, openSync, readFileSync, readSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { systemEnv } from './system.js'

/** Libreria, poi i pacchetti Debian che la portano (i nomi in t64 sono arrivati con Debian 13 e Ubuntu 24.04). */
export const DEBIAN = {
  'ld-linux-x86-64.so.2': ['libc6'],
  'libX11.so.6': ['libx11-6'],
  'libX11-xcb.so.1': ['libx11-xcb1'],
  'libXcomposite.so.1': ['libxcomposite1'],
  'libXdamage.so.1': ['libxdamage1'],
  'libXext.so.6': ['libxext6'],
  'libXfixes.so.3': ['libxfixes3'],
  'libXi.so.6': ['libxi6'],
  'libXrandr.so.2': ['libxrandr2'],
  'libXrender.so.1': ['libxrender1'],
  'libXtst.so.6': ['libxtst6'],
  'libasound.so.2': ['libasound2t64', 'libasound2'],
  'libatk-1.0.so.0': ['libatk1.0-0t64', 'libatk1.0-0'],
  'libatk-bridge-2.0.so.0': ['libatk-bridge2.0-0t64', 'libatk-bridge2.0-0'],
  'libatspi.so.0': ['libatspi2.0-0t64', 'libatspi2.0-0'],
  'libc.so.6': ['libc6'],
  'libcairo.so.2': ['libcairo2'],
  'libcups.so.2': ['libcups2t64', 'libcups2'],
  'libdbus-1.so.3': ['libdbus-1-3'],
  'libdl.so.2': ['libc6'],
  'libdrm.so.2': ['libdrm2'],
  'libexpat.so.1': ['libexpat1'],
  'libgbm.so.1': ['libgbm1'],
  'libgcc_s.so.1': ['libgcc-s1'],
  'libgio-2.0.so.0': ['libglib2.0-0t64', 'libglib2.0-0'],
  'libglib-2.0.so.0': ['libglib2.0-0t64', 'libglib2.0-0'],
  'libgobject-2.0.so.0': ['libglib2.0-0t64', 'libglib2.0-0'],
  'libgtk-3.so.0': ['libgtk-3-0t64', 'libgtk-3-0'],
  'libm.so.6': ['libc6'],
  'libnspr4.so': ['libnspr4'],
  'libnss3.so': ['libnss3'],
  'libnssutil3.so': ['libnss3'],
  'libpango-1.0.so.0': ['libpango-1.0-0'],
  'libpthread.so.0': ['libc6'],
  'librt.so.1': ['libc6'],
  'libsmime3.so': ['libnss3'],
  'libstdc++.so.6': ['libstdc++6'],
  'libudev.so.1': ['libudev1'],
  'libxcb.so.1': ['libxcb1'],
  'libxkbcommon.so.0': ['libxkbcommon0'],
  'libz.so.1': ['zlib1g'],
}

/** Chromium apre questa libreria per nome e senza si ferma subito: le intestazioni del programma non la elencano. */
export const OPENED_BY_NAME = 'libX11-xcb.so.1'

export const older = (a, b) => a.localeCompare(b, 'en', { numeric: true }) < 0

function isElf(file) {
  const head = Buffer.alloc(4)
  const handle = openSync(file, 'r')
  try {
    readSync(handle, head, 0, 4, 0)
  } finally {
    closeSync(handle)
  }
  return head.equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46]))
}

/**
 * Librerie che i programmi di `folder` cercano fuori da lì, ognuna con un
 * programma che la chiede, e la glibc di cui hanno bisogno.
 *
 * @param {string} folder
 * @returns {{libraries: Map<string, string>, glibc: string}}
 */
export function requirementsOf(folder) {
  const own = new Set()
  const needs = []
  let glibc = '0'
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    own.add(entry.name)
    const file = path.join(entry.parentPath, entry.name)
    if (!entry.isFile() || !isElf(file)) continue
    if (readFileSync(file).includes(OPENED_BY_NAME)) needs.push([OPENED_BY_NAME, path.relative(folder, file)])
    const result = spawnSync('objdump', ['-p', file], { encoding: 'utf8', maxBuffer: 1 << 26, env: systemEnv() })
    if (result.error || result.status !== 0) throw result.error ?? new Error(`objdump ${file}: ${result.stderr}`)
    for (const [, name] of result.stdout.matchAll(/^\s+NEEDED\s+(\S+)$/gm)) needs.push([name, path.relative(folder, file)])
    for (const [, version] of result.stdout.matchAll(/\bGLIBC_(\d[\d.]*)/g)) if (older(glibc, version)) glibc = version
  }
  const libraries = new Map()
  for (const [name, program] of needs) if (!own.has(name) && !libraries.has(name)) libraries.set(name, program)
  return { libraries, glibc }
}
