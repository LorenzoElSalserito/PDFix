/**
 * Quali operazioni il renderer può chiedere.
 *
 * Le operazioni `hidden` non compaiono nell'interfaccia, ma il catalogo le
 * conosce e il motore saprebbe eseguirle: senza questo filtro un renderer
 * compromesso potrebbe chiedere via `pdf:run` una funzione ritirata (la firma
 * digitale). Per il main una operazione nascosta non esiste. Fa eccezione la
 * diagnostica sotto automazione, che i test end-to-end possono chiedere; nel
 * prodotto l'interfaccia la ottiene dal canale dedicato `engine:diagnostics`.
 */

import { OPERATIONS } from '../../core/catalog.js'
import { engineError, failure, operationParams } from '../../core/errors.js'

/**
 * @param {unknown} name operazione richiesta
 * @param {object} options
 * @param {(name: string) => boolean} options.isFeatureEnabled
 * @param {boolean} [options.automated] l'applicazione gira sotto test
 * @returns {{descriptor: object} | {failure: {ok: false, code: string, params: object, error: string}}}
 */
export function requestedOperation(name, { isFeatureEnabled, automated = false }) {
  const descriptor = OPERATIONS.find((operation) => operation.name === name)
  if (!descriptor || (descriptor.hidden && !(automated && descriptor.name === 'diagnostics'))) {
    return { failure: failure(engineError('request.unknownOperation', { name: String(name) })) }
  }
  if (descriptor.optional && !isFeatureEnabled(descriptor.name)) {
    return { failure: failure(engineError('request.featureDisabled', operationParams(descriptor))) }
  }
  return { descriptor }
}

/**
 * Primo percorso della richiesta che l'utente non ha messo in mano
 * all'applicazione, o `null`. Vale per i file in ingresso e per i parametri di
 * tipo `file` (immagine della filigrana, firma, certificato, allegato): il
 * motore li legge dal disco, quindi un renderer compromesso non deve poterli
 * scegliere da sé.
 *
 * @param {object} descriptor descrittore dell'operazione
 * @param {unknown[]} files percorsi in ingresso
 * @param {Record<string, unknown>} params valori dei parametri
 * @param {{has: (filePath: unknown) => boolean}} documents registro dei documenti
 * @returns {string | null}
 */
export function unregisteredPath(descriptor, files, params, documents) {
  const fileParams = (descriptor.params ?? [])
    .filter((param) => param.type === 'file')
    .map((param) => params?.[param.key])
    .filter((value) => typeof value === 'string' && value !== '')
  return [...files, ...fileParams].find((filePath) => !documents.has(filePath)) ?? null
}
