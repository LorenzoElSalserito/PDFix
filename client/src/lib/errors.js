/**
 * Messaggi d'errore del motore e del processo principale nella lingua
 * dell'interfaccia.
 *
 * Entrambi rispondono `{ok: false, code, params, error}`: `code` è stabile e si
 * traduce con la chiave `errors.<code>` dei dizionari, `params` riempie i
 * segnaposto `{nome}`, `error` è il messaggio italiano di riserva. Un codice
 * senza traduzione — o una risposta senza codice — mostra `error` così com'è.
 *
 * `{operation}` e `{param}` sono nomi tecnici: diventano le etichette tradotte
 * dell'operazione e del parametro, con l'etichetta del catalogo come riserva.
 */

/** Testo di un valore inserito nel messaggio. */
function textOf(value) {
  return Array.isArray(value) ? value.join(', ') : String(value)
}

function placeholderValue(name, params, t) {
  if (name === 'operation' && params.operation !== undefined) {
    return t(`operations.${params.operation}.label`, params.operationLabel ?? params.operation)
  }
  if (name === 'param' && params.param !== undefined) {
    const fallback = params.paramLabel ?? params.param
    return t(`params.${params.operation}.${params.param}.label`, t(`params.${params.param}.label`, fallback))
  }
  return params[name]
}

/**
 * @param {{code?: string, params?: object, error?: string} | null | undefined} result
 * @param {(key: string, fallback?: string) => string} t traduttore dell'interfaccia
 * @param {string} fallback testo se la risposta non dice nulla
 */
export function engineErrorMessage(result, t, fallback) {
  const template = result?.code ? t(`errors.${result.code}`, '') : ''
  if (!template) return result?.error || fallback

  const params = result.params ?? {}
  return template.replace(/\{(\w+)\}/g, (placeholder, name) => {
    const value = placeholderValue(name, params, t)
    return value === undefined || value === null ? placeholder : textOf(value)
  })
}

/**
 * La risposta di un canale è un rifiuto? I canali dei file restituiscono un
 * elenco, dei byte o un percorso quando riescono, la busta d'errore quando no.
 *
 * @param {unknown} result
 * @returns {boolean}
 */
export function isFailure(result) {
  return Boolean(result) && typeof result === 'object' && result.ok === false
}
