/**
 * Asset offline di pdf.js: cosa si copia nel renderer e come la guardia di
 * `verify:packaging` si accorge di quelli mancanti.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  PDFJS_ASSET_DIR,
  REQUIRED_PDFJS_ASSETS,
  missingPdfjsAssets,
  pdfjsAssetFiles,
} from '../scripts/lib/pdfjs-assets.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

test('si copiano cMaps, font standard e i tre decodificatori, con le licenze', () => {
  const targets = pdfjsAssetFiles().map((file) => file.target)
  for (const required of REQUIRED_PDFJS_ASSETS) assert.ok(targets.includes(required), required)
  assert.ok(targets.filter((target) => target.startsWith('cmaps/') && target.endsWith('.bcmap')).length >= 160)
  for (const license of ['cmaps/LICENSE', 'standard_fonts/LICENSE_FOXIT', 'standard_fonts/LICENSE_LIBERATION',
    'wasm/LICENSE_OPENJPEG', 'wasm/LICENSE_JBIG2', 'wasm/LICENSE_QCMS']) {
    assert.ok(targets.includes(license), license)
  }
})

test('niente scripting dei PDF né codice di ripiego nel renderer', () => {
  const targets = pdfjsAssetFiles().map((file) => file.target)
  assert.equal(targets.some((target) => target.includes('quickjs')), false)
  assert.equal(targets.some((target) => target.endsWith('.js') || target.endsWith('.mjs')), false)
})

test('la guardia segnala gli asset mancanti nel renderer compilato', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pdfix-assets-'))
  try {
    assert.equal(missingPdfjsAssets(dir).length, REQUIRED_PDFJS_ASSETS.length)
    for (const file of REQUIRED_PDFJS_ASSETS.slice(1)) {
      const target = path.join(dir, PDFJS_ASSET_DIR, ...file.split('/'))
      mkdirSync(path.dirname(target), { recursive: true })
      writeFileSync(target, '')
    }
    assert.deepEqual(missingPdfjsAssets(dir), [`${PDFJS_ASSET_DIR}/${REQUIRED_PDFJS_ASSETS[0]}`])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('pdfjs-dist ha una versione esatta: API e viewer devono coincidere', () => {
  const packageJson = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
  assert.match(packageJson.devDependencies['pdfjs-dist'], /^\d+\.\d+\.\d+$/)
  const installed = JSON.parse(readFileSync(path.join(root, 'node_modules', 'pdfjs-dist', 'package.json'), 'utf8'))
  assert.equal(installed.version, packageJson.devDependencies['pdfjs-dist'])
})
