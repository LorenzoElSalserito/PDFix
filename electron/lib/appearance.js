/**
 * Colori nativi delle finestre, secondo il tema scelto.
 *
 * Il colore di fondo di una `BrowserWindow` è quello che si vede prima del
 * primo disegno della pagina e ai bordi durante un ridimensionamento: deve
 * seguire il tema dell'applicazione, altrimenti in tema scuro ogni avvio
 * comincia con un lampo chiaro. I valori sono i token di `client/src/style.css`
 * (DESIGN-BRIEF §4.1, §4.3): un test li confronta, così non divergono.
 */

const BACKGROUNDS = {
  // Token `canvas`: il fondo di `body` e di `App.vue`.
  window: { light: '#f8fafc', dark: '#020617' },
  // Token `surface`: `--fondo` di `splash.html`.
  splash: { light: '#ffffff', dark: '#0f172a' },
}

/**
 * Il tema scelto si traduce in "scuro sì o no"? È la stessa regola di
 * `useTheme` nel renderer: «sistema» segue il sistema operativo.
 *
 * @param {string} theme `sistema`, `chiaro` o `scuro`
 * @param {boolean} systemDark il sistema operativo preferisce il tema scuro
 */
export function isDarkTheme(theme, systemDark) {
  if (theme === 'scuro') return true
  if (theme === 'chiaro') return false
  return Boolean(systemDark)
}

/** Colore di fondo della finestra principale. */
export function windowBackground(dark) {
  return dark ? BACKGROUNDS.window.dark : BACKGROUNDS.window.light
}

/** Colore di fondo dello splash. */
export function splashBackground(dark) {
  return dark ? BACKGROUNDS.splash.dark : BACKGROUNDS.splash.light
}
