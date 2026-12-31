/**
 * Traduzione dell'interfaccia.
 *
 * Nessuna libreria: due dizionari piatti e una funzione. Le chiavi assenti
 * ricadono sull'italiano e, se manca anche quello, sul testo che il processo
 * principale ha già fornito (etichette del catalogo, campi delle impostazioni):
 * una voce nuova nel catalogo compare tradotta se la chiave esiste, altrimenti
 * nella lingua originale — mai vuota.
 */

import it from './it.js'
import en from './en.js'

export const dictionaries = { it, en }

/** Lingue offerte dal selettore. */
export const LANGUAGES = [
  { value: 'it', label: 'Italiano', short: 'IT' },
  { value: 'en', label: 'English', short: 'EN' },
]

export function resolveLanguage(language) {
  return language in dictionaries ? language : 'it'
}

/** Sostituisce i segnaposto `{nome}` con i valori forniti. */
function interpolate(text, vars) {
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match))
}

/**
 * Il secondo argomento è il testo di riserva oppure, se è un oggetto, i valori
 * dei segnaposto: `t('files.moved', { name, position, total })`. I numeri
 * entrano nella frase invece di esservi concatenati, così l'ordine delle
 * parole resta libero in ogni lingua. Con `count` uguale a 1 vale la voce
 * `<chiave>.one`, se c'è: «1 pagina», non «1 pagine».
 *
 * @param {string} language
 * @returns {(key: string, fallbackOrVars?: string | object, vars?: object) => string}
 */
export function createTranslator(language) {
  const dictionary = dictionaries[resolveLanguage(language)]
  return (key, fallbackOrVars, vars) => {
    const fallback = typeof fallbackOrVars === 'string' ? fallbackOrVars : undefined
    const values = typeof fallbackOrVars === 'object' ? fallbackOrVars : vars
    const singular = values?.count === 1 ? (dictionary[`${key}.one`] ?? it[`${key}.one`]) : undefined
    return interpolate(singular ?? dictionary[key] ?? it[key] ?? fallback ?? key, values)
  }
}
