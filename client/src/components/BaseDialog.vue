<template>
  <div
    v-if="open"
    :data-testid="testid"
    :data-full-window="full ? '' : undefined"
    :class="[
      'fixed inset-0 z-50 flex animate-fade-in justify-center bg-scrim',
      full ? 'items-stretch' : 'items-start overflow-y-auto p-2 sm:items-center sm:p-4',
    ]"
    @mousedown="armBackdrop"
    @click.self="closeFromBackdrop"
  >
    <div
      ref="panel"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="labelledby"
      :aria-describedby="describedby"
      tabindex="-1"
      :class="[
        'flex w-full animate-dialog-in flex-col overflow-hidden bg-surface text-ink focus:outline-none',
        full ? 'h-full' : 'max-h-dialog rounded-panel border border-line shadow-overlay sm:max-h-dialog-sm',
        widthClass,
      ]"
      @keydown="onKeydown"
    >
      <slot />
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { focusableIn, trapTab } from '../lib/focus.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  testid: { type: String, required: true },
  labelledby: { type: String, required: true },
  describedby: { type: String, default: undefined },
  width: { type: String, default: 'lg' },
})

const emit = defineEmits(['close'])

// `full`: tutta la finestra, senza margini né raggi (il visualizzatore).
// `xl`: si allarga sugli schermi grandi (l'invito a donare mette gli importi in fila).
const WIDTHS = { sm: 'max-w-sm', lg: 'max-w-lg', xl: 'max-w-xl xl:max-w-3xl', '2xl': 'max-w-2xl', full: 'max-w-none' }
const widthClass = computed(() => WIDTHS[props.width] ?? WIDTHS.lg)
const full = computed(() => props.width === 'full')

const panel = ref(null)
let returnTo = null

/**
 * Il focus entra nel dialogo: sul controllo segnato con `data-autofocus`,
 * altrimenti sul primo campo del corpo, altrimenti sul pannello stesso.
 */
function focusInitial() {
  const root = panel.value
  if (!root) return
  const body = root.querySelector('[data-dialog-body]')
  const target =
    root.querySelector('[data-autofocus]') ?? focusableIn(body)[0] ?? focusableIn(root)[0] ?? root
  target.focus()
}

/** Il focus torna al controllo che aveva aperto il dialogo, se esiste ancora. */
function restoreFocus() {
  const target = returnTo
  returnTo = null
  if (target?.isConnected && typeof target.focus === 'function') target.focus()
}

// Un clic fuori dal pannello non porta via il focus, ma un programma esterno
// (o un elemento che sparisce) sì: in quel caso lo si riporta dentro.
function keepFocusInside(event) {
  const root = panel.value
  if (root && !root.contains(event.target)) focusInitial()
}

watch(
  () => props.open,
  async (open, wasOpen) => {
    if (open && !wasOpen) {
      returnTo = globalThis.document?.activeElement ?? null
      await nextTick()
      focusInitial()
      globalThis.document?.addEventListener('focusin', keepFocusInside)
    } else if (!open && wasOpen) {
      globalThis.document?.removeEventListener('focusin', keepFocusInside)
      restoreFocus()
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  globalThis.document?.removeEventListener('focusin', keepFocusInside)
  if (props.open) restoreFocus()
})

function onKeydown(event) {
  if (event.key === 'Escape') {
    // Gestito qui: la scorciatoia globale di App non deve chiudere un secondo
    // dialogo con lo stesso tasto.
    event.preventDefault()
    event.stopPropagation()
    emit('close')
    return
  }
  trapTab(event, panel.value)
}

/**
 * Lo sfondo chiude il dialogo solo se il gesto è cominciato sullo sfondo:
 * trascinando la firma, o selezionando del testo, il puntatore può essere
 * rilasciato fuori dal pannello, e chiudere butterebbe via il lavoro fatto.
 */
let startedOnBackdrop = false

function armBackdrop(event) {
  startedOnBackdrop = event.target === event.currentTarget
}

function closeFromBackdrop() {
  if (startedOnBackdrop) emit('close')
}
</script>
