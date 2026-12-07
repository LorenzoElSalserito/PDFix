/**
 * Difese web delle finestre: Content-Security-Policy e navigazione.
 *
 * La Content-Security-Policy è applicata come intestazione dal processo
 * principale (`session.webRequest.onHeadersReceived`) e non come `<meta>` in
 * `client/index.html`: Electron consegna l'intestazione anche alle pagine
 * `file://` (verificato con Electron 43), quindi una sola regola copre la
 * build, il server di sviluppo di Vite e lo splash, senza un plugin che
 * riscriva l'HTML. Permette anche `frame-ancestors`, che un `<meta>` ignora.
 * In sviluppo `'self'` copre già il WebSocket dell'HMR, che ha la stessa
 * origine della pagina.
 */

/** Voce per voce, il motivo di ogni eccezione. */
const DIRECTIVES = {
  'default-src': ["'none'"],
  // `wasm-unsafe-eval` abilita WebAssembly, non `eval`: serve ai decodificatori
  // JPEG 2000/JBIG2 di pdf.js. `eval` resta vietato (`isEvalSupported: false`).
  'script-src': ["'self'", "'wasm-unsafe-eval'"],
  // Il worker di pdf.js parte da un Blob (`client/src/viewer/engine/pdfjs.js`).
  'worker-src': ['blob:'],
  // Vue (`:style`) e pdf.js impostano stili in linea.
  'style-src': ["'self'", "'unsafe-inline'"],
  // Anteprime disegnate in un canvas ed esportate come data URL o Blob.
  'img-src': ["'self'", 'data:', 'blob:'],
  'font-src': ["'self'", 'data:'],
  // XHR di pdf.js verso i propri asset (`dist/renderer/pdfjs/`, dentro l'asar).
  'connect-src': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'none'"],
  'form-action': ["'none'"],
  'frame-ancestors': ["'none'"],
}

export const CONTENT_SECURITY_POLICY = Object.entries(DIRECTIVES)
  .map(([directive, sources]) => `${directive} ${sources.join(' ')}`)
  .join('; ')

/**
 * La risposta è una pagina dell'applicazione? Lo sono i file locali e, in
 * sviluppo, ciò che arriva dal server di Vite; nient'altro viene caricato.
 *
 * @param {string} url
 * @param {string} [devServerUrl]
 */
export function isApplicationUrl(url, devServerUrl) {
  if (url.startsWith('file:')) return true
  if (!devServerUrl) return false
  try {
    return new URL(url).origin === new URL(devServerUrl).origin
  } catch {
    return false
  }
}

/**
 * Intestazioni con la politica dell'applicazione al posto di qualunque altra.
 *
 * @param {Record<string, string[]>} [headers]
 * @returns {Record<string, string[]>}
 */
export function withContentSecurityPolicy(headers = {}) {
  const kept = Object.entries(headers).filter(
    ([name]) => name.toLowerCase() !== 'content-security-policy',
  )
  return { ...Object.fromEntries(kept), 'Content-Security-Policy': [CONTENT_SECURITY_POLICY] }
}

/**
 * @param {import('electron').Session} session
 * @param {{devServerUrl?: string}} [options]
 */
export function installContentSecurityPolicy(session, { devServerUrl } = {}) {
  session.webRequest.onHeadersReceived((details, callback) => {
    callback(
      isApplicationUrl(details.url, devServerUrl)
        ? { responseHeaders: withContentSecurityPolicy(details.responseHeaders) }
        : {},
    )
  })
}

/**
 * Blocca navigazioni e nuove finestre.
 *
 * La finestra può solo ricaricare la pagina in cui si trova: un link senza
 * `target` o uno script non devono poterla portare — con il suo preload — su
 * un'altra pagina. I link esterni passano solo dai canali dedicati
 * (segnalazione, donazioni, `viewer:open-external` con conferma), che li
 * aprono nel browser di sistema.
 *
 * @param {import('electron').WebContents} webContents
 */
export function guardNavigation(webContents) {
  webContents.on('will-navigate', (event) => {
    if (event.url !== webContents.getURL()) event.preventDefault()
  })
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
}
