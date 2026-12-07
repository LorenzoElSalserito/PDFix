/**
 * Errori di apertura del visualizzatore nella lingua dell'interfaccia (RV-13).
 *
 * Due origini: il canale del main (`ViewerChannelError`, con la busta
 * `{code, params}` tradotta come ogni errore del motore) e pdf.js, le cui
 * eccezioni si riconoscono dal nome (`InvalidPDFException`, `PasswordException`,
 * `ResponseException`). Un documento protetto chiede la password
 * (`ViewerPassword.vue`, V.7): `PasswordException` arriva qui solo se la
 * richiesta non è stata possibile.
 */

import { engineErrorMessage } from '../lib/errors.js'

/** Codice stabile di un errore di apertura, anche per i test e l'attributo `data-error`. */
export function viewerErrorCode(error) {
  if (error?.name === 'ViewerChannelError') return error.code
  if (error?.name === 'PasswordException') return 'password'
  if (error?.name === 'InvalidPDFException') return 'invalid'
  if (error?.name === 'ResponseException' || error?.name === 'MissingPDFException') return 'missing'
  return 'generic'
}

/**
 * @param {unknown} error
 * @param {(key: string, fallback?: string | object, vars?: object) => string} t
 * @returns {string}
 */
export function viewerErrorMessage(error, t) {
  const code = viewerErrorCode(error)
  if (error?.name === 'ViewerChannelError') return engineErrorMessage(error.result, t, t('viewer.errors.generic'))
  return t(`viewer.errors.${code}`)
}
