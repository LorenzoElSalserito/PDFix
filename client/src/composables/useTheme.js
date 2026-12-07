/**
 * Applicazione del tema chiaro/scuro.
 *
 * Tailwind commuta i colori sulla presenza della classe `dark` nell'elemento
 * radice: qui si decide quando metterla. Con il tema «sistema» la scelta segue
 * `prefers-color-scheme` e cambia da sola se l'utente cambia impostazione al
 * sistema operativo mentre PDFix è aperto.
 */

import { onUnmounted } from 'vue'

export const DARK_CLASS = 'dark'

/** Il tema richiesto si traduce in "scuro sì o no"? */
export function isDarkTheme(theme, prefersDark) {
  if (theme === 'scuro') return true
  if (theme === 'chiaro') return false
  return Boolean(prefersDark)
}

export function useTheme() {
  let current = 'sistema'
  const query = globalThis.matchMedia?.('(prefers-color-scheme: dark)') ?? null

  function paint() {
    const dark = isDarkTheme(current, query?.matches)
    const root = globalThis.document?.documentElement
    if (!root) return
    root.classList.toggle(DARK_CLASS, dark)
    // Fa combaciare i controlli nativi (barre di scorrimento, campi) con il tema.
    root.style.colorScheme = dark ? 'dark' : 'light'
  }

  function apply(theme) {
    current = theme ?? 'sistema'
    paint()
  }

  const onSystemChange = () => {
    if (current === 'sistema') paint()
  }

  query?.addEventListener?.('change', onSystemChange)
  onUnmounted(() => query?.removeEventListener?.('change', onSystemChange))

  return { apply }
}
