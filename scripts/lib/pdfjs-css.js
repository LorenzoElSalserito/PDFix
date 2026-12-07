/**
 * `pdf_viewer.css` di pdf.js ridotto alle regole che PDFix usa (C31).
 *
 * Il foglio di pdf.js (≈160 KB) porta con sé l'interfaccia del visualizzatore
 * di Firefox: barre, pannello laterale, dialoghi, editor di annotazioni, firma,
 * testo alternativo, commenti, XFA. PDFix usa solo `PDFViewer` con pagine,
 * canvas, strato di testo e strato delle annotazioni (VIEWER §5.1, §8): il
 * resto è peso morto nel chunk del visualizzatore, con le sue immagini
 * incorporate. Il filtro toglie i selettori che nominano solo parti non
 * usate, poi le variabili CSS e le animazioni rimaste senza utilizzatori. È
 * un elenco di esclusione, non di inclusione: una regola nuova di pdf.js resta
 * finché non la si esclude di proposito, così un aggiornamento non può far
 * sparire in silenzio qualcosa che serve. Lo usa il plugin di
 * `vite.renderer.config.js`; `test/pdfjs-css.test.mjs` controlla cosa resta.
 */

import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import postcss from 'postcss'

/**
 * Classi e id di pdf.js che PDFix non mostra mai. Ogni voce dice perché.
 *
 * Un selettore che ne nomina una si toglie, a meno che nomini anche una parte
 * usata (`ESSENTIAL`): `:is(.textLayer, .annotationEditorLayer)` resta.
 */
export const UNUSED_PARTS = [
  // Editor nativo (strato 4): `annotationEditorMode: DISABLE` (VIEWER §8).
  '.annotationEditorLayer',
  '.editToolbar',
  '.highlighting',
  '.colorPicker',
  '.basicColorPicker',
  '#editorUndoBar',
  '#highlightParamsToolbarContainer',
  '#editorSignatureParamsToolbar',
  // Firma disegnata e testo alternativo dell'editor.
  '#addSignatureDialog',
  '.signatureDialog',
  '#editSignatureDescriptionDialog',
  '.altText',
  '.newAltText',
  '.noAltTextBadge',
  '#altTextDialog',
  '#newAltTextDialog',
  '#altTextSettingsDialog',
  // Commenti dell'editor e loro pannello.
  '#editorCommentsSidebar',
  '.commentPopup',
  '.commentPopupText',
  '#commentManagerDialog',
  // Interfaccia di Firefox: pannello laterale, barre, menu, dialoghi, pulsanti.
  '#viewsManager',
  '#outerContainer',
  '#viewerContainer',
  '.sidebar',
  '.treeView',
  '.toggle-button',
  '.popupMenu',
  '.hasPopupMenu',
  '.messageBar',
  '.dialog',
  '.primaryButton',
  '.secondaryButton',
  '.newBadge',
  '.editDescription',
  '.pdfPresentationMode',
  // XFA: `enableXfa: false` (VIEWER §3.2).
  '.xfaLayer',
]

/** Parti sempre usate: un selettore che le nomina non si toglie mai. */
export const ESSENTIAL_PARTS = ['.pdfViewer', '.page', '.canvasWrapper', '.textLayer', '.annotationLayer']

/**
 * Variabili che pdf.js usa da JavaScript, non dal CSS: stili in linea come
 * `width: round(var(--total-scale-factor) * 612px, var(--scale-round-x))` o
 * `getPropertyValue('--outline-width')`. Nel foglio nessuno le legge, ma
 * toglierle schiaccia le pagine a 0 px: si tengono tutte quelle nominate nei
 * moduli di pdf.js (`pdfjsScriptProperties`), più queste note per sicurezza.
 */
export const SCRIPT_READ_PROPERTIES = ['--outline-width', '--freetext-padding', '--scale-round-x', '--scale-round-y', '--total-scale-factor', '--user-unit']

/** Moduli di pdf.js che scrivono stili in linea con variabili del foglio. */
const PDFJS_SCRIPTS = ['pdfjs-dist/build/pdf.mjs', 'pdfjs-dist/web/pdf_viewer.mjs']

/** Ogni `--nome` citato nei moduli di pdf.js installati. */
export function pdfjsScriptProperties() {
  const require = createRequire(import.meta.url)
  const names = new Set(SCRIPT_READ_PROPERTIES)
  for (const script of PDFJS_SCRIPTS) {
    for (const match of readFileSync(require.resolve(script), 'utf8').matchAll(/--[a-z][\w-]*/gi)) names.add(match[0])
  }
  return names
}

/** Classi `xfa*` generate dal livello XFA (`.xfaText`, `.xfaCheckbox`…). */
const XFA_CLASS = /\.xfa[A-Z][\w-]*/

const partPattern = (part) => new RegExp(`${part.replace(/[.#]/, (mark) => `\\${mark}`)}(?![\\w-])`)
const UNUSED = UNUSED_PARTS.map(partPattern)
const ESSENTIAL = ESSENTIAL_PARTS.map(partPattern)

/** Il selettore riguarda solo parti che PDFix non mostra? */
export function isUnusedSelector(selector) {
  if (ESSENTIAL.some((pattern) => pattern.test(selector))) return false
  return UNUSED.some((pattern) => pattern.test(selector)) || XFA_CLASS.test(selector)
}

/** Toglie gli at-rule rimasti vuoti (media query delle regole tolte). */
function dropEmptyAtRules(root) {
  let changed = true
  while (changed) {
    changed = false
    root.walkAtRules((atRule) => {
      if (atRule.nodes && atRule.nodes.length === 0) {
        atRule.remove()
        changed = true
      }
    })
  }
}

/**
 * Variabili CSS che nessuna regola rimasta legge (anche a catena: una
 * variabile usata solo da una variabile inutilizzata). Le regole che restano
 * senza dichiarazioni spariscono.
 */
function dropUnusedCustomProperties(root, keep) {
  for (let pass = 0; pass < 10; pass++) {
    const used = new Set(keep)
    root.walkDecls((declaration) => {
      for (const match of declaration.value.matchAll(/var\(\s*(--[\w-]+)/g)) used.add(match[1])
    })
    let removed = 0
    root.walkDecls((declaration) => {
      if (declaration.prop.startsWith('--') && !used.has(declaration.prop)) {
        declaration.remove()
        removed++
      }
    })
    root.walkRules((rule) => {
      if (rule.nodes.length === 0) {
        rule.remove()
        removed++
      }
    })
    dropEmptyAtRules(root)
    if (removed === 0) return
  }
}

/** `@keyframes` che nessuna animazione rimasta usa. */
function dropUnusedKeyframes(root) {
  const names = new Set()
  root.walkDecls(/^animation(-name)?$/, (declaration) => {
    for (const word of declaration.value.split(/[\s,]+/)) names.add(word)
  })
  root.walkAtRules(/keyframes$/, (atRule) => {
    if (!names.has(atRule.params)) atRule.remove()
  })
}

/**
 * Riduce `pdf_viewer.css`. Commenti e licenza in testa restano.
 *
 * @param {string} css sorgente di `pdfjs-dist/web/pdf_viewer.css`
 * @param {{keepProperties?: Iterable<string>}} [options] variabili da tenere
 *   anche senza utilizzatori nel foglio; per difetto quelle citate da pdf.js
 * @returns {string}
 */
export function reducePdfViewerCss(css, { keepProperties = pdfjsScriptProperties() } = {}) {
  const root = postcss.parse(css)
  root.walkRules((rule) => {
    if (rule.parent?.type === 'atrule' && /keyframes$/.test(rule.parent.name)) return
    const kept = rule.selectors.filter((selector) => !isUnusedSelector(selector))
    if (kept.length === 0) rule.remove()
    else if (kept.length !== rule.selectors.length) rule.selectors = kept
  })
  dropEmptyAtRules(root)
  dropUnusedCustomProperties(root, keepProperties)
  dropUnusedKeyframes(root)
  return root.toString()
}
