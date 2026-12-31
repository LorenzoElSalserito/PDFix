#!/usr/bin/env node
/**
 * Ciò che i pacchetti Linux portano oltre all'app: la scheda per i centri
 * software (AppStream) e lo script che l'rpm esegue a fine transazione.
 *
 * Finiscono in `build/linux-files/`, che non è versionata: `package:prepare`
 * li riscrive a ogni build.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { isEntrypoint, isoDate, paths, readJson, readReleaseHistory } from './lib/release-meta.js'

export const APP_ID = 'io.github.lorenzoelsalserito.PDFix'
const OUTPUT = path.join(paths.root, 'build', 'linux-files')
const SOURCES = path.join(paths.root, 'scripts', 'linux')
const RELEASES = 10

const xml = (text) =>
  String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const lang = (code) => (code === 'en' ? '' : ` xml:lang="${code}"`)

export function metainfo(history = readReleaseHistory()) {
  const manifest = readJson(paths.packageJson)
  const texts = Object.entries(readJson(path.join(SOURCES, 'appstream-texts.json')))
  const releases = history.releases
    .slice(0, RELEASES)
    .map(({ version, date }) => `    <release version="${version}" date="${isoDate(new Date(date))}"/>`)
  return `<?xml version="1.0" encoding="UTF-8"?>
<component type="desktop-application">
  <id>${APP_ID}</id>
  <metadata_license>CC0-1.0</metadata_license>
  <project_license>${manifest.license}</project_license>
  <name>PDFix</name>
${texts.map(([code, { summary }]) => `  <summary${lang(code)}>${xml(summary)}</summary>`).join('\n')}
  <developer id="io.github.lorenzoelsalserito">
    <name>${xml(manifest.author.name)}</name>
  </developer>
  <description>
${texts.map(([code, { description }]) => `    <p${lang(code)}>${xml(description)}</p>`).join('\n')}
  </description>
  <launchable type="desktop-id">${manifest.desktopName}</launchable>
  <icon type="stock">pdfix</icon>
  <categories>
    <category>Office</category>
    <category>Utility</category>
  </categories>
  <provides>
    <mediatype>application/pdf</mediatype>
  </provides>
  <url type="homepage">${manifest.homepage}</url>
  <url type="bugtracker">${manifest.homepage}/issues</url>
  <content_rating type="oars-1.1"/>
  <releases>
${releases.join('\n')}
  </releases>
</component>
`
}

/** electron-builder riempie questi nomi nei propri script; quello di fine transazione dell'rpm si riempie qui. */
export function transactionEnd() {
  const { build } = readJson(paths.packageJson)
  const names = { sanitizedProductName: build.productName, executable: build.linux.executableName }
  return readFileSync(path.join(SOURCES, 'after-install.tpl'), 'utf8').replace(
    /\$\{([a-zA-Z]+)\}/g,
    (match, name) => names[name] ?? match,
  )
}

if (isEntrypoint(import.meta.url)) {
  mkdirSync(OUTPUT, { recursive: true })
  writeFileSync(path.join(OUTPUT, `${APP_ID}.metainfo.xml`), metainfo())
  writeFileSync(path.join(OUTPUT, 'posttrans.sh'), transactionEnd())
  console.log(`linux-files: ${path.relative(paths.root, OUTPUT)}`)
}
