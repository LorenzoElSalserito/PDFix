#!/usr/bin/env node
/**
 * Guardia di coerenza, eseguita prima di `electron-builder`.
 *
 * Serve a rendere la pipeline non silenziosa: qualunque manomissione manuale
 * (versione disallineata nel lock, nome artefatto fissato a mano o comune a
 * installer e portabile Windows, changelog senza la sezione della versione
 * corrente, icone non generate, build assente) ferma la release prima che il
 * pacchetto venga costruito.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import {
  ARTIFACT_NAME,
  MAINTAINER,
  TARGET_ARTIFACT_NAMES,
  findRelease,
  isEntrypoint,
  paths,
  readJson,
  readReleaseHistory,
} from './lib/release-meta.js'
import { missingPdfjsAssets } from './lib/pdfjs-assets.js'

/** @returns {string[]} elenco dei problemi trovati, vuoto se tutto è coerente */
export function collectProblems() {
  const problems = []
  const packageJson = readJson(paths.packageJson)
  const version = packageJson.version

  const lock = readJson(paths.packageLock)
  if (lock.version !== version) {
    problems.push(`package-lock.json: version ${lock.version} ≠ ${version}`)
  }
  if (lock.packages?.['']?.version !== version) {
    problems.push(`package-lock.json: packages[""].version ${lock.packages?.['']?.version} ≠ ${version}`)
  }

  if (packageJson.build?.artifactName !== ARTIFACT_NAME) {
    problems.push(`build.artifactName deve essere la macro letterale ${ARTIFACT_NAME}`)
  }
  for (const [target, name] of Object.entries(TARGET_ARTIFACT_NAMES)) {
    if (packageJson.build?.[target] && packageJson.build[target].artifactName !== name) {
      problems.push(`build.${target}.artifactName deve essere la macro letterale ${name}`)
    }
  }

  const history = readReleaseHistory()
  if (!findRelease(history, version)) {
    problems.push(`release-history.json non ha un record per la versione ${version}`)
  }

  // Il manutentore compare in quattro punti — autore npm, campo Maintainer del
  // .deb, costante della pipeline, storico delle release — e finisce in chiaro
  // dentro il pacchetto: se i quattro divergono, il changelog Debian firma le
  // versioni con un indirizzo e il control ne dichiara un altro.
  const email = MAINTAINER.slice(MAINTAINER.indexOf('<') + 1, MAINTAINER.indexOf('>'))
  if (packageJson.author?.email !== email) {
    problems.push(`package.json: author.email ${packageJson.author?.email} ≠ ${email}`)
  }
  if (packageJson.build?.linux?.maintainer !== MAINTAINER) {
    problems.push(`package.json: build.linux.maintainer deve essere ${MAINTAINER}`)
  }
  for (const release of history.releases ?? []) {
    if (release.maintainer !== MAINTAINER) {
      problems.push(`release-history.json: la versione ${release.version} ha un manutentore diverso`)
    }
  }

  const changelog = readFileSync(paths.changelog, 'utf8')
  if (!changelog.includes(`## [${version}]`)) {
    problems.push(`CHANGELOG.md non ha una sezione per la versione ${version}`)
  }

  for (const [label, filePath] of [
    ['icona PNG', paths.iconPng],
    ['icona Windows', paths.iconIco],
    ['icona macOS', paths.iconIcns],
    ['set icone Linux', path.join(paths.iconsDir, '512x512.png')],
    ['interfaccia compilata', paths.rendererIndex],
    ['motore compilato', paths.engineBundle],
  ]) {
    if (!existsSync(filePath)) problems.push(`${label} mancante: ${path.relative(paths.root, filePath)}`)
  }

  if (existsSync(paths.engineBundle) && !existsSync(paths.assistantServer)) {
    problems.push(`server per gli assistenti mancante: ${path.relative(paths.root, paths.assistantServer)}`)
  }

  // cMaps, font standard e WebAssembly di pdf.js: senza, l'anteprima e il
  // visualizzatore disegnano pagine bianche o glifi sbagliati, in silenzio.
  if (existsSync(paths.rendererIndex)) {
    for (const asset of missingPdfjsAssets(path.dirname(paths.rendererIndex))) {
      problems.push(`asset di pdf.js mancante: dist/renderer/${asset}`)
    }
  }

  // Anteprima e visualizzatore richiedono API e viewer di pdf.js identici: un
  // intervallo di versioni li lascerebbe divergere a un `npm install`.
  const pdfjsRange = packageJson.devDependencies?.['pdfjs-dist']
  if (!/^\d+\.\d+\.\d+$/.test(pdfjsRange ?? '')) {
    problems.push(`pdfjs-dist deve avere una versione esatta in package.json, non ${pdfjsRange}`)
  }

  for (const module of unpackagedMainModules(packageJson.build?.files ?? [])) {
    problems.push(`build.files non include ${module}, importato dal processo principale`)
  }

  return problems
}

/** File `.js`/`.cjs` di una cartella, ricorsivamente. */
function scriptsIn(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) return scriptsIn(full)
    return /\.c?js$/.test(entry.name) ? [full] : []
  })
}

/**
 * Moduli fuori da `electron/` che il processo principale importa, direttamente
 * o a catena, e che `build.files` non elenca. Il main non passa da un bundle:
 * un modulo dimenticato funziona in sviluppo e fa cadere l'app impacchettata.
 *
 * @param {string[]} files voci di `build.files`
 * @returns {string[]} percorsi relativi alla radice
 */
export function unpackagedMainModules(files, root = paths.root) {
  const electronDir = path.join(root, 'electron')
  // Voci esatte o cartelle intere (`dist/**/*`): bastano per i moduli del main.
  const listed = (relative) =>
    files.some((entry) => entry === relative || (entry.endsWith('/**/*') && relative.startsWith(entry.slice(0, -4))))
  const missing = new Set()
  const pending = scriptsIn(electronDir)
  const seen = new Set(pending)
  while (pending.length > 0) {
    const file = pending.pop()
    const source = readFileSync(file, 'utf8')
    for (const [, specifier] of source.matchAll(/(?:from\s+|import\s*\(\s*|require\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const target = path.resolve(path.dirname(file), specifier)
      if (seen.has(target) || !existsSync(target)) continue
      seen.add(target)
      if (target.startsWith(electronDir + path.sep)) continue
      const relative = path.relative(root, target).split(path.sep).join('/')
      if (!listed(relative)) missing.add(relative)
      pending.push(target)
    }
  }
  return [...missing].sort()
}

if (isEntrypoint(import.meta.url)) {
  const problems = collectProblems()
  if (problems.length > 0) {
    console.error('verify:packaging ha trovato incoerenze:')
    for (const problem of problems) console.error(`  - ${problem}`)
    process.exit(1)
  }
  console.log('verify:packaging: versioni, changelog, icone e build coerenti.')
}
