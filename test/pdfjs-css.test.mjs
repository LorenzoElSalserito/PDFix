/**
 * `pdf_viewer.css` ridotto (C31): resta ciò che `PDFViewer` usa per pagine,
 * canvas, testo, link e ricerca; spariscono interfaccia di Firefox, editor e
 * XFA, con le loro immagini.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss from 'postcss'

import { ESSENTIAL_PARTS, isUnusedSelector, pdfjsScriptProperties, reducePdfViewerCss } from '../scripts/lib/pdfjs-css.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const source = readFileSync(path.join(root, 'node_modules', 'pdfjs-dist', 'web', 'pdf_viewer.css'), 'utf8')
const reduced = reducePdfViewerCss(source)

/** Selettori completi (con quelli dei genitori, per il CSS annidato). */
function selectorsOf(css) {
  const selectors = []
  postcss.parse(css).walkRules((rule) => {
    const chain = []
    for (let node = rule; node && node.type !== 'root'; node = node.parent) if (node.type === 'rule') chain.unshift(node.selector)
    selectors.push(chain.join(' '))
  })
  return selectors
}

test('il foglio ridotto pesa meno di un quarto dell originale', () => {
  assert.ok(source.length > 120_000, `originale: ${source.length}`)
  assert.ok(reduced.length < source.length / 4, `ridotto: ${reduced.length} su ${source.length}`)
  // Ricostruibile: CSS valido.
  assert.doesNotThrow(() => postcss.parse(reduced))
})

test('restano le regole di pagine, canvas, strato di testo, link ed evidenziazioni', () => {
  const selectors = selectorsOf(reduced).join('\n')
  for (const part of ESSENTIAL_PARTS) assert.ok(selectors.includes(part), part)
  for (const needed of ['.linkAnnotation', '.highlight', '.selected', '.endOfContent', '.loadingIcon', '.popupAnnotation']) {
    assert.ok(selectors.includes(needed), needed)
  }
  // Variabili di cui PdfViewer.vue imposta il valore e che pdf.js deve ancora leggere.
  for (const variable of ['--page-margin', '--page-border', '--highlight-bg-color', '--highlight-selected-bg-color']) {
    assert.match(reduced, new RegExp(`var\\(${variable}`), variable)
  }
})

test('restano le variabili che pdf.js usa dagli stili in linea: senza, le pagine si schiacciano', () => {
  // Misure della pagina: `round(var(--total-scale-factor) * 612px, var(--scale-round-x))`.
  for (const variable of ['--scale-round-x', '--scale-round-y', '--total-scale-factor', '--user-unit', '--scale-factor']) {
    assert.ok(reduced.includes(`${variable}:`), variable)
  }
  // Ogni variabile citata da pdf.js e dichiarata in una regola che resta, resta.
  const fromScripts = pdfjsScriptProperties()
  postcss.parse(source).walkDecls((declaration) => {
    if (!fromScripts.has(declaration.prop) || declaration.parent.type !== 'rule') return
    const chain = []
    for (let node = declaration.parent; node && node.type !== 'root'; node = node.parent) if (node.type === 'rule') chain.unshift(node.selector)
    if (chain.some((selector) => selector.split(',').every((part) => isUnusedSelector(part)))) return
    assert.ok(reduced.includes(`${declaration.prop}:`), declaration.prop)
  })
})

test('spariscono interfaccia di Firefox, editor, XFA e le loro immagini', () => {
  const selectors = selectorsOf(reduced)
  for (const unused of ['#viewsManager', '.annotationEditorLayer', '#editorUndoBar', '.dialog', '#addSignatureDialog', '.xfaLayer', '.messageBar']) {
    assert.ok(!selectors.some((selector) => selector.includes(unused) && !/\.textLayer|\.annotationLayer(?![\w-])/.test(selector)), unused)
  }
  const images = [...reduced.matchAll(/url\((["']?)images\/([^)"']+)\1\)/g)].map((match) => match[2])
  assert.deepEqual(images, ['loading-icon.gif'])
})

test('un selettore che nomina anche una parte usata resta', () => {
  assert.equal(isUnusedSelector('.annotationEditorLayer .freeTextEditor'), true)
  assert.equal(isUnusedSelector(':is(.textLayer, .annotationEditorLayer) span'), false)
  assert.equal(isUnusedSelector('.xfaCheckbox'), true)
  assert.equal(isUnusedSelector('.pdfViewer .page'), false)
  // Nomi che iniziano allo stesso modo non si confondono.
  assert.equal(isUnusedSelector('.dialogue'), false)
})
