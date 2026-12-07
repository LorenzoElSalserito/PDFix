/**
 * Lingua corrente dell'interfaccia.
 *
 * È uno stato di modulo, non di componente: tutti i componenti leggono la
 * stessa lingua e si ridisegnano insieme quando cambia.
 */

import { computed, ref } from 'vue'
import { createTranslator, resolveLanguage } from '../i18n/index.js'

const language = ref('it')
const translator = computed(() => createTranslator(language.value))

/** Traduce con la lingua corrente; utilizzabile anche fuori dai componenti. */
export const translate = (key, fallbackOrVars, vars) => translator.value(key, fallbackOrVars, vars)

export function useI18n() {
  const setLanguage = (value) => {
    language.value = resolveLanguage(value)
    // Lettori di schermo e sillabazione leggono la lingua dalla radice.
    const root = globalThis.document?.documentElement
    if (root) root.lang = language.value
  }

  return { language, t: translate, setLanguage }
}
