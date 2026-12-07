<template>
  <header
    data-testid="viewer-toolbar"
    class="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-surface px-2 shadow-raised sm:gap-4 sm:px-3"
  >
    <div class="flex min-w-0 flex-1 items-center gap-2">
      <button
        ref="sidebarButton"
        data-testid="viewer-sidebar-toggle"
        type="button"
        :class="['btn-icon h-8 w-8', sidebarOpen ? 'bg-accent-soft text-accent-ink hover:bg-accent-soft hover:text-accent-ink' : '']"
        :aria-pressed="sidebarOpen ? 'true' : 'false'"
        :aria-controls="sidebarOpen ? sidebarId : undefined"
        :aria-label="t('viewer.sidebar.label')"
        :title="sidebarOpen ? t('viewer.sidebar.hide') : t('viewer.sidebar.show')"
        @click="$emit('toggle-sidebar')"
      >
        <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
          <rect x="3.75" y="4.5" width="16.5" height="15" rx="2" />
          <path stroke-linecap="round" d="M9.75 4.5v15" />
        </svg>
      </button>
      <div class="hidden h-8 w-8 shrink-0 items-center justify-center rounded-control bg-danger-bg sm:flex" aria-hidden="true">
        <svg class="h-5 w-5 text-danger-ink" fill="currentColor" viewBox="0 0 20 20">
          <path
            fill-rule="evenodd"
            d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z"
            clip-rule="evenodd"
          />
        </svg>
      </div>
      <h2 :id="titleId" data-testid="viewer-title" class="min-w-0 truncate text-sm font-semibold text-ink" :title="name">
        {{ name }}
      </h2>
    </div>

    <div role="group" :aria-label="t('viewer.navigation')" class="flex shrink-0 items-center gap-1">
      <button
        data-testid="viewer-prev"
        type="button"
        class="btn-icon h-8 w-8 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
        :disabled="!ready || state.page <= 1"
        :title="t('viewer.previous')"
        :aria-label="t('viewer.previous')"
        @click="viewer.previous()"
      >
        <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
        </svg>
      </button>
      <input
        data-testid="viewer-page-input"
        type="text"
        inputmode="numeric"
        autocomplete="off"
        :class="['field px-2 text-center tabular-nums', labels ? 'w-16' : 'w-14']"
        :value="pageDraft"
        :disabled="!ready"
        :aria-label="labels ? t('viewer.pageLabel') : t('viewer.page')"
        :aria-describedby="totalId"
        :title="labels ? t('viewer.pageLabelHint') : undefined"
        @input="pageDraft = $event.target.value"
        @keydown.enter.prevent="commitPage"
        @blur="commitPage"
        @focus="$event.target.select()"
      />
      <!-- Con le etichette di pagina il campo mostra «iii» e qui c'è la posizione vera: «(3 di 120)». -->
      <span :id="totalId" data-testid="viewer-page-total" class="whitespace-nowrap px-1 text-sm text-ink-muted tabular-nums">
        {{
          labels
            ? t('viewer.labelPosition', { page: state.page, count: state.pageCount })
            : t('viewer.ofPages', { count: state.pageCount || '–' })
        }}
      </span>
      <button
        data-testid="viewer-next"
        type="button"
        class="btn-icon h-8 w-8 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
        :disabled="!ready || state.page >= state.pageCount"
        :title="t('viewer.next')"
        :aria-label="t('viewer.next')"
        @click="viewer.next()"
      >
        <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
        </svg>
      </button>
    </div>

    <div role="group" :aria-label="t('viewer.zoom')" class="flex shrink-0 items-center gap-1">
      <button
        data-testid="viewer-zoom-out"
        type="button"
        class="btn-icon h-8 w-8 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
        :disabled="!ready || percent <= MIN_ZOOM"
        :title="t('viewer.zoomOutShortcut')"
        :aria-label="t('viewer.zoomOut')"
        aria-keyshortcuts="Control+-"
        @click="viewer.zoomOut()"
      >
        <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M19.5 12h-15" />
        </svg>
      </button>
      <select
        data-testid="viewer-zoom-select"
        class="field w-24 pl-2 pr-7 tabular-nums sm:w-28"
        :disabled="!ready"
        :aria-label="t('viewer.zoomLevel')"
        :title="t('viewer.zoomLevel')"
        value=""
        @change="chooseZoom($event)"
      >
        <!-- Il valore mostrato è sempre la percentuale attuale; l'elenco offre adattamenti e passi. -->
        <option value="" hidden>{{ t('viewer.percent', { value: percent }) }}</option>
        <option v-for="preset in ZOOM_PRESETS" :key="preset" :value="preset">{{ t(`viewer.fit.${preset}`) }}</option>
        <option v-for="level in ZOOM_LEVELS" :key="level" :value="String(level)">{{ t('viewer.percent', { value: level }) }}</option>
      </select>
      <button
        data-testid="viewer-zoom-in"
        type="button"
        class="btn-icon h-8 w-8 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
        :disabled="!ready || percent >= MAX_ZOOM"
        :title="t('viewer.zoomInShortcut')"
        :aria-label="t('viewer.zoomIn')"
        aria-keyshortcuts="Control+="
        @click="viewer.zoomIn()"
      >
        <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
        </svg>
      </button>
    </div>

    <div role="group" :aria-label="t('viewer.rotation')" class="flex shrink-0 items-center gap-1">
      <button
        data-testid="viewer-rotate-ccw"
        type="button"
        class="btn-icon h-8 w-8 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
        :disabled="!ready"
        :title="t('viewer.rotateLeftHint')"
        :aria-label="t('viewer.rotateLeft')"
        @click="viewer.rotate(-90)"
      >
        <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8" />
          <path stroke-linecap="round" stroke-linejoin="round" d="M3 3v5h5" />
        </svg>
      </button>
      <button
        data-testid="viewer-rotate-cw"
        type="button"
        class="btn-icon h-8 w-8 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
        :disabled="!ready"
        :title="t('viewer.rotateRightHint')"
        :aria-label="t('viewer.rotateRight')"
        @click="viewer.rotate(90)"
      >
        <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M21 12a9 9 0 11-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
          <path stroke-linecap="round" stroke-linejoin="round" d="M21 3v5h-5" />
        </svg>
      </button>
    </div>

    <button
      ref="findButton"
      data-testid="viewer-find-toggle"
      type="button"
      :class="[
        'btn-icon h-8 w-8 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent',
        findOpen ? 'bg-accent-soft text-accent-ink hover:bg-accent-soft hover:text-accent-ink' : '',
      ]"
      :disabled="!ready"
      :aria-pressed="findOpen ? 'true' : 'false'"
      :aria-controls="findOpen ? findId : undefined"
      :aria-label="t('viewer.find.toggle')"
      :title="t('viewer.find.toggleShortcut')"
      aria-keyshortcuts="Control+F"
      @click="$emit('toggle-find')"
    >
      <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
      </svg>
    </button>

    <button
      data-testid="viewer-close"
      type="button"
      class="btn-icon shrink-0"
      :title="t('viewer.closeShortcut')"
      :aria-label="t('viewer.close')"
      aria-keyshortcuts="Escape"
      @click="$emit('close')"
    >
      <svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
      </svg>
    </button>

    <p data-testid="viewer-announcer" class="sr-only" role="status" aria-live="polite">{{ announcement }}</p>
  </header>
</template>

<script setup>
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from '../composables/useI18n.js'
import { MAX_ZOOM, MIN_ZOOM, ZOOM_LEVELS, ZOOM_PRESETS, percentOf } from './zoom.js'

const props = defineProps({
  /** Istanza di `useViewer()`. */
  viewer: { type: Object, required: true },
  /** Nome del file, mostrato subito (anche prima che il documento sia aperto). */
  name: { type: String, default: '' },
  /** Id del titolo, per `aria-labelledby` del dialogo. */
  titleId: { type: String, required: true },
  /** Pannello laterale aperto, e il suo id per `aria-controls`. */
  sidebarOpen: { type: Boolean, default: false },
  sidebarId: { type: String, default: undefined },
  /** Barra di ricerca aperta, e il suo id. */
  findOpen: { type: Boolean, default: false },
  findId: { type: String, default: undefined },
})

defineEmits(['close', 'toggle-sidebar', 'toggle-find'])

const { t } = useI18n()
const totalId = useId()
const sidebarButton = ref(null)
const findButton = ref(null)

const state = computed(() => props.viewer.state)
const ready = computed(() => state.value.status === 'ready')
const percent = computed(() => percentOf(state.value.scale))

/** Etichette di pagina del documento (`/PageLabels`), se ne ha di significative. */
const labels = computed(() => state.value.pageLabels)

/** Ciò che il campo mostra: l'etichetta della pagina corrente, o il suo numero. */
const shownPage = () => (labels.value ? (state.value.pageLabel ?? String(state.value.page)) : String(state.value.page))

// Il campo pagina segue la pagina corrente, tranne mentre lo si scrive.
const pageDraft = ref('1')
watch(
  () => [state.value.page, state.value.pageLabel, labels.value],
  () => {
    pageDraft.value = shownPage()
  },
  { immediate: true },
)

function commitPage() {
  if (pageDraft.value === shownPage()) return
  // Un'etichetta («iii») o un numero; una pagina inesistente riporta il campo a quella corrente.
  const page = props.viewer.goToInput(pageDraft.value)
  if (!page) {
    pageDraft.value = shownPage()
    return
  }
  const { pageCount } = state.value
  const label = labels.value?.[page - 1]
  announce(
    label
      ? t('viewer.pageLabelAnnouncement', { label, page, count: pageCount })
      : t('viewer.pageAnnouncement', { page, count: pageCount }),
  )
}

function chooseZoom(event) {
  const { value } = event.target
  // Si torna subito all'opzione che mostra la percentuale.
  event.target.value = ''
  if (!value) return
  props.viewer.setScale(ZOOM_PRESETS.includes(value) ? value : Number(value))
}

// Annunci per chi non vede la pagina cambiare: zoom e rotazione, solo quando cambiano.
const announcement = ref('')
const announce = (text) => {
  announcement.value = text
}

watch(percent, (value, previous) => {
  if (ready.value && previous !== undefined && value !== previous) announce(t('viewer.zoomAnnouncement', { value }))
})

watch(
  () => state.value.rotation,
  (value, previous) => {
    if (ready.value && value !== previous) announce(t('viewer.rotationAnnouncement', { value }))
  },
)

defineExpose({
  focusSidebarToggle: () => sidebarButton.value?.focus(),
  focusFindToggle: () => findButton.value?.focus(),
})
</script>
