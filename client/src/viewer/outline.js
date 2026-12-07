/**
 * Indice del documento (outline) come albero navigabile, in funzioni pure.
 *
 * `PDFDocumentProxy.getOutline()` restituisce nodi `{title, dest, url, count,
 * items, bold, italic}`. Qui diventano nodi con un id stabile (il percorso,
 * «0.2.1»), il livello e il genitore, così il componente `ViewerOutline` può
 * seguire il pattern ARIA `tree` (docs/studi/VIEWER.md RV-7): frecce su e giù
 * fra le voci visibili, destra e sinistra per aprire, chiudere o salire.
 */

/** Oltre questo numero di voci le pagine non si risolvono: l'albero resta navigabile. */
export const MAX_RESOLVED_ITEMS = 500

/**
 * @typedef {object} OutlineNode
 * @property {string} id percorso degli indici, univoco nell'albero
 * @property {string} title
 * @property {string | any[] | null} dest destinazione (nome o array esplicito)
 * @property {string | null} url collegamento esterno
 * @property {number} level 1 per le voci di primo livello
 * @property {string | null} parent id del genitore
 * @property {boolean} open aperta in partenza (`count > 0` nel PDF)
 * @property {boolean} bold
 * @property {boolean} italic
 * @property {OutlineNode[]} items
 */

/**
 * @param {Array<object> | null | undefined} items nodi di `getOutline()`
 * @returns {OutlineNode[]} albero normalizzato; vuoto se il documento non ha indice
 */
export function normalizeOutline(items, parent = null, level = 1) {
  if (!Array.isArray(items)) return []
  return items.map((item, index) => {
    const id = parent === null ? String(index) : `${parent}.${index}`
    return {
      id,
      title: cleanTitle(item?.title),
      dest: item?.dest ?? null,
      url: item?.url ?? null,
      level,
      parent,
      open: Number(item?.count) > 0,
      bold: Boolean(item?.bold),
      italic: Boolean(item?.italic),
      items: normalizeOutline(item?.items, id, level + 1),
    }
  })
}

/** I titoli dei PDF portano a volte caratteri di controllo e spazi ripetuti. */
function cleanTitle(title) {
  // eslint-disable-next-line no-control-regex
  const text = String(title ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
  return text || '—'
}

/** Tutti i nodi in ordine di lettura (pre-ordine). */
export function flattenOutline(nodes) {
  const out = []
  const walk = (list) => {
    for (const node of list) {
      out.push(node)
      walk(node.items)
    }
  }
  walk(nodes)
  return out
}

/** Id dei nodi aperti in partenza. */
export function initiallyExpanded(nodes) {
  return new Set(flattenOutline(nodes).filter((node) => node.open && node.items.length > 0).map((node) => node.id))
}

/**
 * Voci visibili con l'apertura data, nell'ordine in cui compaiono: è l'ordine
 * delle frecce su e giù.
 *
 * @param {OutlineNode[]} nodes
 * @param {Set<string>} expanded
 */
export function visibleOutline(nodes, expanded) {
  const out = []
  const walk = (list) => {
    for (const node of list) {
      out.push(node)
      if (node.items.length > 0 && expanded.has(node.id)) walk(node.items)
    }
  }
  walk(nodes)
  return out
}

/**
 * Tasto dell'albero → azione, secondo il pattern ARIA `tree`.
 *
 * @param {KeyboardEvent} event
 * @param {object} context
 * @param {OutlineNode} context.node voce con il focus
 * @param {OutlineNode[]} context.visible voci visibili, in ordine
 * @param {Set<string>} context.expanded
 * @returns {{focus?: string, expand?: string, collapse?: string, activate?: string} | null}
 */
export function outlineKey(event, { node, visible, expanded }) {
  if (event.altKey || event.ctrlKey || event.metaKey) return null
  const index = visible.findIndex((entry) => entry.id === node.id)
  const hasChildren = node.items.length > 0
  const isOpen = expanded.has(node.id)
  switch (event.key) {
    case 'ArrowDown':
      return index < visible.length - 1 ? { focus: visible[index + 1].id } : {}
    case 'ArrowUp':
      return index > 0 ? { focus: visible[index - 1].id } : {}
    case 'Home':
      return { focus: visible[0].id }
    case 'End':
      return { focus: visible.at(-1).id }
    case 'ArrowRight':
      if (!hasChildren) return {}
      return isOpen ? { focus: node.items[0].id } : { expand: node.id }
    case 'ArrowLeft':
      if (hasChildren && isOpen) return { collapse: node.id }
      return node.parent !== null ? { focus: node.parent } : {}
    case 'Enter':
    case ' ':
      return { activate: node.id }
    default:
      return null
  }
}

/**
 * Pagina di una destinazione PDF. Le destinazioni con nome si risolvono con
 * `getDestination`, i riferimenti a pagina con `getPageIndex`; un intero è
 * già l'indice. Restituisce anche la destinazione esplicita, che
 * `PDFViewer.scrollPageIntoView` usa per posizione e zoom (`null` se non ha
 * un tipo valido: allora si va solo alla pagina).
 *
 * @param {object} pdfDocument `PDFDocumentProxy`
 * @param {string | Array} dest destinazione con nome o esplicita
 * @returns {Promise<{ pageNumber: number, explicitDest: Array | null } | null>} `null` se irrisolvibile
 */
export async function resolveDestination(pdfDocument, dest) {
  const explicitDest = typeof dest === 'string' ? await pdfDocument.getDestination(dest) : dest
  if (!Array.isArray(explicitDest)) return null
  const target = explicitDest[0]
  let index = null
  if (Number.isInteger(target)) index = target
  else if (target && typeof target === 'object') index = await pdfDocument.getPageIndex(target)
  if (!Number.isInteger(index) || index < 0) return null
  // Senza un tipo valido (`/XYZ`, `/Fit`…) si va solo alla pagina: pdf.js leggerebbe `dest[1].name`.
  return { pageNumber: index + 1, explicitDest: typeof explicitDest[1]?.name === 'string' ? explicitDest : null }
}

/**
 * Pagina (1…N) di ogni voce, per evidenziare quella corrente. Una voce
 * irrisolvibile resta senza pagina.
 *
 * @param {object} pdfDocument `PDFDocumentProxy`
 * @param {OutlineNode[]} flat voci in pre-ordine
 * @returns {Promise<Map<string, number>>} id → numero di pagina
 */
export async function resolveOutlinePages(pdfDocument, flat) {
  const pages = new Map()
  for (const node of flat.slice(0, MAX_RESOLVED_ITEMS)) {
    if (!node.dest) continue
    try {
      const resolved = await resolveDestination(pdfDocument, node.dest)
      if (resolved) pages.set(node.id, resolved.pageNumber)
    } catch {
      // Destinazione rotta: la voce resta senza pagina, quindi non evidenziabile.
    }
  }
  return pages
}

/**
 * Voce che corrisponde alla pagina corrente: l'ultima, in ordine di lettura,
 * che inizia a una pagina ≤ `page`. Se è dentro un ramo chiuso, si sale al
 * primo antenato visibile.
 *
 * @param {OutlineNode[]} flat
 * @param {Map<string, number>} pages
 * @param {number} page
 * @param {Set<string>} expanded
 * @returns {string | null}
 */
export function currentOutlineId(flat, pages, page, expanded) {
  let current = null
  let best = 0
  for (const node of flat) {
    const start = pages.get(node.id)
    if (start !== undefined && start <= page && start >= best) {
      current = node
      best = start
    }
  }
  if (!current) return null
  const byId = new Map(flat.map((node) => [node.id, node]))
  // Il nodo è visibile solo se tutti gli antenati sono aperti.
  let visible = current
  for (let parent = current.parent; parent !== null; parent = byId.get(parent)?.parent ?? null) {
    if (!expanded.has(parent)) visible = byId.get(parent)
  }
  return visible.id
}
