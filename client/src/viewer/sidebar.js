/**
 * Pannello laterale del visualizzatore: memoria di sessione e larghezza della
 * finestra.
 *
 * Aperto o chiuso e scheda scelta valgono finché l'app resta aperta (stato di
 * modulo, non preferenze: niente su disco). Sotto i 960 px CSS il pannello si
 * sovrappone al documento e parte chiuso (DESIGN-BRIEF §13.1, VIEWER RV-15).
 */

import { getCurrentScope, onScopeDispose, ref } from 'vue'

/** Sotto questa larghezza il pannello è sovrapposto (`z-30`) e parte chiuso. */
export const SIDEBAR_BREAKPOINT = 960

const memory = { open: true, tab: 'thumbnails' }

/** Scelte dell'utente per questa sessione dell'app. */
export const sidebarMemory = {
  get open() {
    return memory.open
  },
  set open(value) {
    memory.open = Boolean(value)
  },
  get tab() {
    return memory.tab
  },
  set tab(value) {
    memory.tab = value === 'outline' ? 'outline' : 'thumbnails'
  },
  /** Solo per i test. */
  reset() {
    memory.open = true
    memory.tab = 'thumbnails'
  },
}

/** `true` quando la finestra è sotto `SIDEBAR_BREAKPOINT`; segue i ridimensionamenti. */
export function useNarrowWindow() {
  const query = `(max-width: ${SIDEBAR_BREAKPOINT - 0.02}px)`
  const media = globalThis.matchMedia?.(query)
  const narrow = ref(media ? media.matches : (globalThis.innerWidth ?? SIDEBAR_BREAKPOINT) < SIDEBAR_BREAKPOINT)
  const update = (event) => {
    narrow.value = event.matches
  }
  media?.addEventListener?.('change', update)
  if (getCurrentScope()) onScopeDispose(() => media?.removeEventListener?.('change', update))
  return narrow
}
