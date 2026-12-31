/**
 * Regole sui parametri delle operazioni, condivise fra i componenti.
 *
 * Sono le stesse del catalogo nel processo principale, ma il renderer non può
 * importarlo: qui vive la copia che serve alla sola interfaccia.
 */

/** Un parametro è pertinente solo se la condizione dichiarata è soddisfatta. */
export function isParamVisible(param, values) {
  const rule = param?.visibleWhen
  return !rule || values?.[rule.key] === rule.equals
}

/**
 * Perché un valore non va, con i codici del motore, o `null`: chi sbaglia lo
 * legge accanto al campo, prima di scegliere dove salvare.
 *
 * @returns {{code: string, params?: object} | null}
 */
export function paramProblem(param, value) {
  const missing = String(value ?? '').trim() === ''
  if (param.type === 'number') {
    if (missing || !Number.isFinite(Number(value))) return { code: 'param.notNumber' }
    if (value < param.min) return { code: 'param.belowMin', params: { min: param.min } }
    if (value > param.max) return { code: 'param.aboveMax', params: { max: param.max } }
    return null
  }
  if (!missing || !param.required) return null
  return { code: param.type === 'file' ? 'param.fileRequired' : 'param.required' }
}

/** Valori iniziali dichiarati da un elenco di parametri. */
export function defaultsOf(params) {
  return Object.fromEntries((params ?? []).map((param) => [param.key, param.default]))
}
