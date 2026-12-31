<template>
  <section ref="root" class="mt-8" data-testid="action-bar">
    <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <nav class="flex flex-wrap items-center gap-1" data-testid="action-groups" :aria-label="t('actions.title')">
        <button
          v-for="tab in tabs"
          :key="tab.id"
          type="button"
          :data-testid="`action-group-${tab.id}`"
          :aria-pressed="tab.id === active ? 'true' : 'false'"
          :class="[
            'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors',
            tab.id === active
              ? 'bg-accent text-on-accent'
              : 'text-ink-muted hover:bg-surface-hover hover:text-ink active:bg-line',
          ]"
          @click="active = tab.id"
        >
          {{ tab.label }}
          <span class="font-normal tabular-nums">{{ tab.count }}</span>
        </button>
      </nav>

      <label
        v-if="showPdfAToggle"
        data-testid="pdfa-field"
        :title="t('actions.pdfa')"
        :class="[
          'flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
          pdfa
            ? 'border-pdfa-line bg-pdfa-bg text-pdfa-ink'
            : 'border-line-strong text-ink-muted hover:bg-surface-hover hover:text-ink',
        ]"
      >
        <input
          data-testid="pdfa-toggle"
          type="checkbox"
          :checked="pdfa"
          :aria-describedby="pdfaHintId"
          class="checkbox h-3.5 w-3.5 accent-pdfa-line"
          @change="$emit('update:pdfa', $event.target.checked)"
        />
        {{ t('actions.pdfaShort') }}
      </label>
      <span v-if="showPdfAToggle" :id="pdfaHintId" class="sr-only">{{ t('actions.pdfa') }}</span>
    </div>

    <div v-if="visible.length > 0" data-testid="action-grid" class="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      <button
        v-for="operation in visible"
        :key="operation.name"
        type="button"
        :data-testid="`action-${operation.name}`"
        :data-group="groupOf(operation)"
        :disabled="busy || !isRunnable(operation, documents)"
        :title="unavailableReason(operation, documents, t) || describe(operation)"
        :aria-busy="running(operation) ? 'true' : undefined"
        :class="[
          'relative flex min-w-0 items-center gap-3 rounded-panel border bg-surface px-3 py-2.5 text-left transition-colors',
          'enabled:shadow-raised disabled:cursor-not-allowed disabled:opacity-50',
          'enabled:hover:border-accent-line enabled:hover:bg-accent-soft enabled:active:bg-accent-soft',
          running(operation) ? 'border-accent-line bg-accent-soft' : 'border-line',
        ]"
        @click="$emit('run', operation)"
      >
        <span
          :class="[
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-control',
            operation.forcesPdfA ? 'bg-pdfa-bg text-pdfa-ink' : 'bg-accent-soft text-accent-ink',
          ]"
          aria-hidden="true"
        >
          <svg v-if="running(operation)" class="h-4 w-4 motion-safe:animate-spin" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.5" class="opacity-25" />
            <path d="M21 12a9 9 0 00-9-9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
          </svg>
          <svg v-else class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75">
            <path stroke-linecap="round" stroke-linejoin="round" :d="icon(operation)" />
          </svg>
        </span>

        <span class="min-w-0 flex-1 truncate text-sm font-medium text-ink">
          {{ running(operation) ? t('actions.processing') : label(operation) }}
        </span>

        <span
          v-if="operation.forcesPdfA"
          data-testid="pdfa-always"
          class="absolute right-2.5 top-2.5 h-1.5 w-1.5 rounded-full bg-pdfa-line"
          :title="t('actions.pdfaAlways')"
        ></span>
      </button>
    </div>

    <!-- Visibile a tutti: un comando disattivato non riceve né il focus né il tocco. -->
    <ul v-if="unavailable.length > 0" data-testid="action-reasons" class="mt-3 space-y-1 text-xs text-ink-muted">
      <li v-for="item in unavailable" :key="item.reason">
        <span class="font-medium text-ink">{{ item.commands }}.</span> {{ item.reason }}
      </li>
    </ul>

    <p v-if="operations.length === 0" class="mt-4 text-sm text-warn-ink" data-testid="no-operations">
      {{ t('actions.none') }}
    </p>
  </section>
</template>

<script setup>
import { computed, nextTick, ref, useId, watch } from 'vue'
import { isRunnable, unavailableReason } from '../composables/useOperations.js'
import { GROUP_ICONS, groupOf, groupsPresentIn } from '../lib/groups.js'
import { useI18n } from '../composables/useI18n.js'

const props = defineProps({
  operations: { type: Array, required: true },
  documents: { type: Array, required: true },
  pdfa: { type: Boolean, default: false },
  busy: { type: Boolean, default: false },
  runningOperation: { type: String, default: '' },
})

defineEmits(['run', 'update:pdfa'])

const { t, language } = useI18n()
const pdfaHintId = useId()

/** Scheda selezionata: `all` mostra l'intero catalogo attivo. */
const ALL = 'all'
const active = ref(ALL)

// Le etichette arrivano dal catalogo in italiano: la traduzione le sostituisce
// quando esiste, altrimenti resta il testo originale.
const label = (operation) => t(`operations.${operation.name}.label`, operation.label)
const describe = (operation) => t(`operations.${operation.name}.description`, operation.description)
const icon = (operation) => GROUP_ICONS[groupOf(operation)]
const running = (operation) => props.busy && props.runningOperation === operation.name

const groups = computed(() => groupsPresentIn(props.operations))

const tabs = computed(() => [
  { id: ALL, label: t('groups.all'), count: props.operations.length },
  ...groups.value.map((group) => ({
    id: group.id,
    label: t(`groups.${group.id}`, group.id),
    count: group.count,
  })),
])

const visible = computed(() =>
  active.value === ALL
    ? props.operations
    : props.operations.filter((operation) => groupOf(operation) === active.value),
)

/** Oltre questo numero di comandi con lo stesso motivo, si dice quanti sono. */
const MAX_NAMED = 3

/** Motivi dei comandi in grigio, ognuno detto una volta sola. */
const unavailable = computed(() => {
  const byReason = new Map()
  for (const operation of visible.value) {
    const reason = unavailableReason(operation, props.documents, t)
    if (reason) byReason.set(reason, [...(byReason.get(reason) ?? []), label(operation)])
  }
  const list = new Intl.ListFormat(language.value, { type: 'conjunction' })
  return [...byReason].map(([reason, names]) => ({
    reason,
    commands: names.length > MAX_NAMED ? t('actions.greyed', { count: names.length }) : list.format(names),
  }))
})

/** Il comando premuto si disattiva mentre lavora e perde il focus: alla fine lo riprende. */
const root = ref(null)
let pressed = ''
watch(
  () => props.busy,
  async (busy) => {
    if (busy) {
      pressed = props.runningOperation
      return
    }
    await nextTick()
    if (globalThis.document.activeElement !== globalThis.document.body) return
    root.value?.querySelector(`[data-testid="action-${pressed}"]`)?.focus({ preventScroll: true })
  },
)

// Disattivare le funzionalità di un gruppo dalle preferenze può far sparire la
// scheda aperta: senza questo, la pulsantiera resterebbe vuota senza spiegarsi.
watch(groups, (available) => {
  if (active.value !== ALL && !available.some((group) => group.id === active.value)) active.value = ALL
})

// L'interruttore PDF/A ha senso solo se almeno un'operazione disponibile lo
// tratta come opzione, non come comportamento obbligatorio.
const showPdfAToggle = computed(() =>
  props.operations.some((operation) => operation.supportsPdfA && !operation.forcesPdfA),
)
</script>
