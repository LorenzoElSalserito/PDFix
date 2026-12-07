/**
 * Etichette di pagina (`/PageLabels`): «iii», «A-2», «Copertina»…
 *
 * pdf.js le legge con `getPageLabels()` e, se il visualizzatore le riceve con
 * `setPageLabels`, le mette negli eventi `pagechanging`. Come il
 * visualizzatore di Firefox, si mostrano solo se dicono qualcosa: un elenco
 * «1, 2, 3…» o tutto vuoto equivale a nessuna etichetta (VIEWER RV-2).
 */

/**
 * Le etichette da usare, o `null` se mancano o non aggiungono nulla al numero.
 *
 * @param {unknown} labels risultato di `PDFDocumentProxy.getPageLabels()`
 * @param {number} pageCount pagine del documento
 * @returns {string[] | null}
 */
export function meaningfulPageLabels(labels, pageCount) {
  if (!Array.isArray(labels) || labels.length === 0 || labels.length !== pageCount) return null
  if (!labels.every((label) => typeof label === 'string')) return null
  const standard = labels.every((label, index) => label === String(index + 1))
  const empty = labels.every((label) => label === '')
  return standard || empty ? null : labels
}

/**
 * Pagina indicata da ciò che l'utente scrive nel campo: prima un'etichetta
 * (anche «3» può essere l'etichetta della pagina 7), poi un numero.
 *
 * @param {string} text testo del campo
 * @param {string[] | null} labels etichette in uso
 * @param {number} pageCount
 * @returns {number | null} pagina 1-based, o `null` se non esiste
 */
export function pageFromInput(text, labels, pageCount) {
  const value = String(text ?? '').trim()
  if (!value) return null
  if (labels) {
    const exact = labels.indexOf(value)
    if (exact >= 0) return exact + 1
    // Le etichette romane si scrivono anche in maiuscolo: «IV» trova «iv».
    const folded = value.toLocaleLowerCase()
    const loose = labels.findIndex((label) => label.toLocaleLowerCase() === folded)
    if (loose >= 0) return loose + 1
  }
  if (!/^\d+$/.test(value)) return null
  const page = Number.parseInt(value, 10)
  return page >= 1 && page <= pageCount ? page : null
}
