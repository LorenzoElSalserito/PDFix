/**
 * Punti di aggancio per l'automazione dei test end-to-end.
 *
 * I test pilotano un'applicazione reale, non un mock: le uniche parti che non
 * possono essere guidate da Playwright sono le finestre di dialogo native del
 * sistema operativo. Quando le variabili d'ambiente qui sotto sono valorizzate,
 * i dialog vengono sostituiti da percorsi fissi; in tutti gli altri casi il
 * codice di produzione è identico.
 */

import path from 'node:path'

/** Percorsi restituiti al posto della finestra "apri file". */
export function fixtureOpenPaths() {
  const value = process.env.PDFIX_E2E_FIXTURES
  return value ? value.split(path.delimiter).filter(Boolean) : null
}

/** Percorso restituito al posto della finestra "salva con nome". */
export function fixtureSavePath() {
  return process.env.PDFIX_E2E_OUTPUT || null
}

/** Percorso restituito al posto della finestra "scegli un file" di un parametro. */
export function fixtureParamFile() {
  return process.env.PDFIX_E2E_PARAM_FILE || null
}

/**
 * Cartella su cui risolvere i file trascinati durante i test.
 *
 * Il trascinamento è l'unica interazione che Playwright non può riprodurre
 * fino in fondo: i `File` che costruisce non vengono dal sistema operativo e
 * non hanno un percorso. Con questa variabile valorizzata, un nome senza
 * cartella viene cercato qui — la validazione del contenuto resta quella di
 * sempre, un nome inventato viene comunque rifiutato.
 */
export function fixtureDropDir() {
  return process.env.PDFIX_E2E_DROP_DIR || null
}

/** Cartella restituita al posto della finestra "scegli cartella". */
export function fixtureSaveDir() {
  return process.env.PDFIX_E2E_OUTPUT_DIR || null
}

/**
 * Risposta alla conferma dei link esterni sotto test: `open` apre, qualunque
 * altro valore (o nessuno) annulla. Sotto automazione la finestra nativa non
 * compare mai: bloccherebbe il test. L'apertura resta `shell.openExternal`,
 * che i test sostituiscono come per la segnalazione di un problema.
 */
export function fixtureExternalAnswer() {
  return process.env.PDFIX_E2E_EXTERNAL_ANSWER || null
}

/**
 * Durata alternativa dello splash, in millisecondi.
 *
 * I test end-to-end non possono permettersi tre secondi per ciascuno dei
 * trentacinque casi: la schermata resta, ma la sua durata viene azzerata. Un
 * test dedicato la verifica invece con il valore reale.
 */
export function splashDurationOverride() {
  const value = Number(process.env.PDFIX_SPLASH_MS)
  return Number.isFinite(value) && value >= 0 ? value : null
}

/** L'applicazione sta girando sotto un test end-to-end? */
export function isAutomated() {
  return Boolean(process.env.PDFIX_E2E_FIXTURES || process.env.PDFIX_E2E_OUTPUT || process.env.PDFIX_USER_DATA)
}

/** Cartella dati alternativa, per isolare le preferenze dei test. */
export function overriddenUserDataDir() {
  return process.env.PDFIX_USER_DATA || null
}

/**
 * L'invito mensile a donare può comparire? Sempre fuori dai test; sotto
 * automazione mai, salvo `PDFIX_E2E_APPEAL=1` (solo i test dell'invito), così
 * la suite esistente non trova una finestra in più. Non è un interruttore per
 * l'utente: fuori dall'automazione la variabile non conta.
 */
export function donationAppealAllowed() {
  return !isAutomated() || process.env.PDFIX_E2E_APPEAL === '1'
}

/**
 * Orologio dell'invito e del contatore delle elaborazioni. Sotto automazione
 * `PDFIX_E2E_NOW` (data ISO) lo sostituisce, per provare il cambio di mese.
 *
 * @returns {Date}
 */
export function appealNow() {
  const forced = isAutomated() ? process.env.PDFIX_E2E_NOW : null
  const date = forced ? new Date(forced) : null
  return date && !Number.isNaN(date.getTime()) ? date : new Date()
}
