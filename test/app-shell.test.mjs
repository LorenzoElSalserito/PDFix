/**
 * Test della scocca dell'applicazione: schermata di avvio, colori nativi,
 * menu, testi del processo principale e segnalazione di un problema.
 *
 * Sono le parti che vivono nel main e non passano dal renderer: qui si
 * verificano le regole, mentre l'integrazione con Electron è coperta dai test
 * end-to-end.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

import {
  SPLASH_DURATION_MS,
  SPLASH_SIZE,
  remainingDelay,
  splashPageQuery,
  splashWindowOptions,
} from '../electron/lib/startup.js'
import { isDarkTheme, splashBackground, windowBackground } from '../electron/lib/appearance.js'
import { applicationMenuTemplate } from '../electron/lib/menu-template.js'
import { LANGUAGES, dictionaries, resolveLanguage, translator } from '../electron/lib/strings.js'
import { BUG_SUBJECT_PREFIX, CONTACT_EMAIL, buildBugReportUrl } from '../electron/lib/bug-report.js'
import { DONATION_URL } from '../electron/lib/donation.js'

// --------------------------------------------------------------- splash -----

test('lo splash dura tre secondi', () => {
  assert.equal(SPLASH_DURATION_MS, 3000)
})

test('l attesa residua copre il tempo che manca, mai di più', () => {
  assert.equal(remainingDelay(0), 3000)
  assert.equal(remainingDelay(1200), 1800)
  assert.equal(remainingDelay(3000), 0)
  assert.equal(remainingDelay(9000), 0, 'una finestra lenta non allunga lo splash')
  assert.equal(remainingDelay(500, 1000), 500, 'la durata è configurabile')
})

test('la finestra di avvio nasce centrata sull area utile', () => {
  const options = splashWindowOptions({ workArea: { width: 1920, height: 1080 } })
  assert.equal(options.width, SPLASH_SIZE.width)
  assert.equal(options.x, Math.round((1920 - SPLASH_SIZE.width) / 2))
  assert.equal(options.y, Math.round((1080 - SPLASH_SIZE.height) / 2))
  assert.equal(options.frame, false)
})

test('la finestra di avvio porta l icona e il nome dell applicazione', () => {
  const options = splashWindowOptions({
    workArea: { width: 1280, height: 720 },
    icon: '/opt/pdfix/build/icon.png',
  })
  assert.equal(options.icon, '/opt/pdfix/build/icon.png', 'senza icona il gestore di finestre ne inventa una')
  assert.equal(options.title, 'PDFix')
})

test('senza icona sul disco la chiave non viene inventata', () => {
  const options = splashWindowOptions({ workArea: { width: 1280, height: 720 }, icon: null })
  assert.equal('icon' in options, false)
})

test('lo splash prende il fondo dal tema scelto', () => {
  const workArea = { width: 1280, height: 720 }
  assert.equal(splashWindowOptions({ workArea }).backgroundColor, '#ffffff')
  assert.equal(splashWindowOptions({ workArea, dark: true }).backgroundColor, '#0f172a')
})

test('la pagina dello splash riceve tema, lingua e testo risolti dal main', () => {
  assert.deepEqual(splashPageQuery({ dark: true, language: 'en' }), {
    tema: 'scuro',
    lingua: 'en',
    stato: 'Starting…',
  })
  assert.deepEqual(splashPageQuery({ dark: false, language: 'de' }), {
    tema: 'chiaro',
    lingua: 'it',
    stato: 'Avvio in corso…',
  })
})

/** Esegue lo script dello splash su un documento finto. */
function runSplashScript(search, { systemDark = false } = {}) {
  const root = { dataset: {}, lang: 'it' }
  const status = { textContent: 'Avvio in corso…' }
  const listeners = {}
  const document = {
    documentElement: root,
    getElementById: (id) => (id === 'stato' ? status : null),
    addEventListener: (type, listener) => { listeners[type] = listener },
  }
  const script = readFileSync(fileURLToPath(new URL('../electron/splash-page.js', import.meta.url)), 'utf8')
  vm.runInNewContext(script, {
    URLSearchParams,
    location: { search },
    document,
    matchMedia: () => ({ matches: systemDark }),
  })
  listeners.DOMContentLoaded?.()
  return { tema: root.dataset.tema, lang: root.lang, stato: status.textContent }
}

test('lo splash segue tema e lingua delle preferenze, non del sistema', () => {
  const query = new URLSearchParams(splashPageQuery({ dark: true, language: 'en' }))
  assert.deepEqual(runSplashScript(`?${query}`, { systemDark: false }), {
    tema: 'scuro',
    lang: 'en',
    stato: 'Starting…',
  })
  const chiaro = new URLSearchParams(splashPageQuery({ dark: false, language: 'it' }))
  assert.equal(runSplashScript(`?${chiaro}`, { systemDark: true }).tema, 'chiaro')
})

test('senza parametri lo splash ricade sul tema del sistema, in italiano', () => {
  assert.deepEqual(runSplashScript('', { systemDark: true }), {
    tema: 'scuro',
    lang: 'it',
    stato: 'Avvio in corso…',
  })
})

test('lo splash rispetta la riduzione del movimento', () => {
  const html = readFileSync(fileURLToPath(new URL('../electron/splash.html', import.meta.url)), 'utf8')
  const start = html.indexOf('@media (prefers-reduced-motion: reduce)')
  assert.ok(start >= 0, 'regola prefers-reduced-motion presente')
  assert.match(html.slice(start), /animation: none/)
  assert.doesNotMatch(html, /prefers-color-scheme/, 'il tema lo decide lo script, non il CSS')
  assert.match(html, /<script src="splash-page.js"><\/script>/)
})

// --------------------------------------------------------------- colori -----

test('il tema scelto decide il colore nativo, «sistema» segue il sistema', () => {
  assert.equal(isDarkTheme('scuro', false), true)
  assert.equal(isDarkTheme('chiaro', true), false)
  assert.equal(isDarkTheme('sistema', true), true)
  assert.equal(isDarkTheme('sistema', false), false)
  assert.equal(windowBackground(false), '#f8fafc')
  assert.equal(windowBackground(true), '#020617', 'nessun lampo chiaro in tema scuro')
  assert.equal(splashBackground(true), '#0f172a')
})

/** Token di colore di un blocco di `style.css`, come `#rrggbb`. */
function cssTokens(css, selector) {
  const start = css.indexOf(`${selector} {`)
  assert.ok(start >= 0, `blocco ${selector} presente in style.css`)
  const block = css.slice(start, css.indexOf('}', start))
  const tokens = {}
  for (const [, name, r, g, b] of block.matchAll(/--([\w-]+):\s*(\d+)\s+(\d+)\s+(\d+);/g)) {
    tokens[name] = `#${[r, g, b].map((value) => Number(value).toString(16).padStart(2, '0')).join('')}`
  }
  return tokens
}

/** Variabili `--nome: #rrggbb` di un blocco di `splash.html`. */
function splashColors(html, selector) {
  const start = html.indexOf(`${selector} {`)
  assert.ok(start >= 0, `blocco ${selector} presente in splash.html`)
  const block = html.slice(start, html.indexOf('}', start))
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi)].map(([, name, hex]) => [name, hex.toLowerCase()]))
}

test('i colori nativi coincidono con i token della pagina, in entrambi i temi', () => {
  const css = readFileSync(fileURLToPath(new URL('../client/src/style.css', import.meta.url)), 'utf8')
  const light = cssTokens(css, ':root')
  const dark = { ...light, ...cssTokens(css, '.dark') }

  // Il fondo della finestra si vede ai bordi accanto a `body`, che usa `canvas`.
  assert.equal(windowBackground(false), light.canvas)
  assert.equal(windowBackground(true), dark.canvas)
  assert.equal(splashBackground(false), light.surface)
  assert.equal(splashBackground(true), dark.surface)

  const html = readFileSync(fileURLToPath(new URL('../electron/splash.html', import.meta.url)), 'utf8')
  const splashLight = splashColors(html, ':root')
  const splashDark = { ...splashLight, ...splashColors(html, ':root[data-tema="scuro"]') }
  const mapping = { fondo: 'surface', testo: 'ink', tenue: 'ink-subtle', bordo: 'line', barra: 'accent' }
  for (const [variable, token] of Object.entries(mapping)) {
    assert.equal(splashLight[variable], light[token], `splash chiaro: --${variable} = ${token}`)
    assert.equal(splashDark[variable], dark[token], `splash scuro: --${variable} = ${token}`)
  }
  // Il colore nativo dello splash è il suo `--fondo`: niente bordo di un altro colore.
  assert.equal(splashBackground(false), splashLight.fondo)
  assert.equal(splashBackground(true), splashDark.fondo)
})

// ----------------------------------------------------------------- menu -----

function menuItems(isMac) {
  const sent = []
  const template = applicationMenuTemplate({
    isMac,
    appName: 'PDFix',
    t: (key) => key,
    send: (action) => sent.push(action),
    openHomepage: () => sent.push('homepage'),
  })
  const items = template.flatMap((menu) => menu.submenu)
  return { items, sent }
}

for (const isMac of [false, true]) {
  test(`il menu offre svuota elenco e zoom anche ${isMac ? 'su macOS' : 'su Windows e Linux'}`, () => {
    const { items, sent } = menuItems(isMac)
    const clear = items.find((item) => item.accelerator === 'CmdOrCtrl+Backspace')
    assert.ok(clear, 'Ctrl/Cmd+Backspace presente')
    clear.click()
    assert.deepEqual(sent, ['clear-files'])

    const roles = items.map((item) => item.role)
    for (const role of ['resetZoom', 'zoomIn', 'zoomOut']) assert.ok(roles.includes(role), role)
    const zoomUguale = items.find((item) => item.accelerator === 'CommandOrControl+=')
    assert.equal(zoomUguale?.role, 'zoomIn', 'Ctrl+= ingrandisce senza Maiusc')
    assert.equal(zoomUguale.visible, false)
  })
}

test('con il visualizzatore aperto le scorciatoie di zoom vanno al documento', () => {
  for (const isMac of [false, true]) {
    const sent = []
    const template = applicationMenuTemplate({
      isMac,
      appName: 'PDFix',
      t: (key) => key,
      send: (action) => sent.push(action),
      openHomepage() {},
      viewerOpen: true,
    })
    const items = template.flatMap((menu) => menu.submenu)
    const byAccelerator = (accelerator) => items.find((item) => item.accelerator === accelerator)
    for (const [accelerator, action] of [
      ['CommandOrControl+0', 'zoom-reset'],
      ['CommandOrControl+Plus', 'zoom-in'],
      ['CommandOrControl+=', 'zoom-in'],
      ['CommandOrControl+-', 'zoom-out'],
    ]) {
      const item = byAccelerator(accelerator)
      assert.ok(item, accelerator)
      assert.equal(item.role, undefined, `${accelerator} non tocca lo zoom dell interfaccia`)
      item.click()
      assert.equal(sent.at(-1), action)
    }
    assert.equal(items.some((item) => ['resetZoom', 'zoomIn', 'zoomOut'].includes(item.role)), false)
  }
})

test('il menu di macOS ha la voce dell applicazione, gli altri no', () => {
  const mac = applicationMenuTemplate({ isMac: true, appName: 'PDFix', t: (k) => k, send() {}, openHomepage() {} })
  assert.equal(mac[0].label, 'PDFix')
  const { items } = menuItems(false)
  assert.ok(items.some((item) => item.role === 'quit'), 'Esci resta nel menu File')
  assert.equal(items.some((item) => item.role === 'hide'), false)
})

// ---------------------------------------------------------------- testi -----

test('i dizionari del processo principale hanno le stesse chiavi', () => {
  const italiane = Object.keys(dictionaries.it).sort()
  const inglesi = Object.keys(dictionaries.en).sort()
  assert.deepEqual(inglesi, italiane)
})

test('il traduttore risponde nella lingua richiesta', () => {
  assert.equal(translator('it')('menu.about'), 'Informazioni su PDFix')
  assert.equal(translator('en')('menu.about'), 'About PDFix')
})

test('nei dizionari del main non restano chiavi morte', () => {
  // L'oggetto della segnalazione è `BUG_SUBJECT_PREFIX`, non tradotto; il
  // dialog nativo «Informazioni» non esiste più (lo mostra il renderer).
  for (const key of ['bug.subject', 'about.title', 'about.author']) {
    assert.equal(key in dictionaries.it, false, key)
  }
})

test('una lingua sconosciuta ricade sull italiano', () => {
  assert.deepEqual(LANGUAGES, ['it', 'en'])
  assert.equal(resolveLanguage('de'), 'it')
  assert.equal(translator('de')('dialog.save.title'), 'Salva PDF')
})

test('una chiave inesistente non produce una stringa vuota', () => {
  assert.equal(translator('en')('chiave.inventata'), 'chiave.inventata')
})

// ------------------------------------------------------ segnalazione bug -----

test('la segnalazione apre un mailto con oggetto e destinatario giusti', () => {
  const info = {
    version: '1.0.0',
    electron: '43.2.0',
    chrome: '130.0.0',
    node: '20.19.2',
    platform: 'linux x64 (6.1.0)',
  }
  const url = buildBugReportUrl(info, translator('it'))

  assert.ok(url.startsWith(`mailto:${CONTACT_EMAIL}?`), url)
  const parsed = new URL(url)
  const params = new URLSearchParams(parsed.search)
  assert.equal(params.get('subject').trim(), BUG_SUBJECT_PREFIX)

  const body = params.get('body')
  assert.match(body, /PDFix 1\.0\.0/)
  assert.match(body, /Electron 43\.2\.0/)
  assert.match(body, /linux x64/)
  assert.match(body, /Descrivi il problema/)
})

test('il corpo della segnalazione segue la lingua scelta', () => {
  const info = { version: '1.0.0', electron: '43', chrome: '130', node: '20', platform: 'win32 x64' }
  const body = new URLSearchParams(new URL(buildBugReportUrl(info, translator('en'))).search).get('body')
  assert.match(body, /Describe the problem/)
})

test('l oggetto della segnalazione e sempre riconoscibile', () => {
  assert.equal(BUG_SUBJECT_PREFIX, '[BUG PDFIX]')
  assert.match(CONTACT_EMAIL, /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/)
})

test('il collegamento per le donazioni e una pagina PayPal in HTTPS', () => {
  const url = new URL(DONATION_URL)
  assert.equal(url.protocol, 'https:')
  assert.equal(url.hostname, 'www.paypal.com')
  assert.equal(url.pathname, '/paypalme/lorenzodemarco92')
})

/** Rapporto di contrasto WCAG fra due colori `#rrggbb`. */
function contrastRatio(a, b) {
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

test('le barre di scorrimento usano i token e restano visibili in entrambi i temi', () => {
  const css = readFileSync(fileURLToPath(new URL('../client/src/style.css', import.meta.url)), 'utf8')
  const thumb = /::-webkit-scrollbar-thumb\s*\{[^}]*background-color:\s*rgb\(var\(--([\w-]+)\)\)/.exec(css)
  assert.ok(thumb, 'il cursore della barra prende il colore da un token')
  assert.ok(/::-webkit-scrollbar-thumb:hover\s*\{[^}]*var\(--/.test(css), 'stato hover anch esso da token')

  const light = cssTokens(css, ':root')
  const dark = { ...light, ...cssTokens(css, '.dark') }
  for (const [tema, tokens] of [['chiaro', light], ['scuro', dark]]) {
    for (const fondo of ['surface', 'canvas']) {
      const ratio = contrastRatio(tokens[thumb[1]], tokens[fondo])
      assert.ok(ratio >= 3, `cursore su ${fondo} in tema ${tema}: ${ratio.toFixed(2)}:1 < 3:1`)
    }
  }
})
