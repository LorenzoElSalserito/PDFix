/** Gestione del focus condivisa dai dialoghi e dalle liste riordinabili. */

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

/** Elementi raggiungibili con Tab dentro `root`, nell'ordine del documento. */
export function focusableIn(root) {
  return root ? [...root.querySelectorAll(FOCUSABLE)] : []
}

/**
 * Tiene Tab e Maiusc+Tab dentro `root`: dall'ultimo elemento si torna al
 * primo e viceversa. Restituisce `true` se ha gestito il tasto.
 */
export function trapTab(event, root) {
  if (event.key !== 'Tab' || !root) return false
  const items = focusableIn(root)
  const active = root.ownerDocument.activeElement
  if (items.length === 0) {
    event.preventDefault()
    root.focus()
    return true
  }
  const first = items[0]
  const last = items[items.length - 1]
  const outside = !root.contains(active) || active === root
  if (event.shiftKey && (active === first || outside)) {
    event.preventDefault()
    last.focus()
    return true
  }
  if (!event.shiftKey && (active === last || outside)) {
    event.preventDefault()
    first.focus()
    return true
  }
  return false
}
