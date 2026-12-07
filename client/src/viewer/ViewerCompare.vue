<template>
  <BaseDialog :open="Boolean(pair)" testid="viewer-compare" :labelledby="titleId" width="full" @close="close">
    <header
      data-testid="viewer-compare-toolbar"
      class="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-surface px-2 shadow-raised sm:gap-3 sm:px-3"
    >
      <div class="flex min-w-0 flex-1 items-center gap-2">
        <div class="hidden h-8 w-8 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent-ink sm:flex" aria-hidden="true">
          <svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75">
            <path stroke-linecap="round" stroke-linejoin="round" d="M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" />
          </svg>
        </div>
        <h2 :id="titleId" data-testid="viewer-compare-title" class="min-w-0 truncate text-sm font-semibold text-ink" :title="title">
          {{ title }}
        </h2>
      </div>

      <!-- Finestra stretta: un pannello alla volta, scelto qui (schede). -->
      <div
        v-if="narrow"
        role="tablist"
        :aria-label="t('viewer.compare.tabs')"
        data-testid="viewer-compare-tabs"
        class="flex shrink-0 items-center gap-1 rounded-full border border-line p-0.5"
        @keydown="onTabKeydown"
      >
        <button
          v-for="side in COMPARE_SIDES"
          :id="tabIds[side]"
          :key="side"
          :ref="(element) => (tabElements[side] = element)"
          type="button"
          role="tab"
          :data-testid="`viewer-compare-tab-${side}`"
          :aria-selected="side === shown ? 'true' : 'false'"
          :aria-controls="paneIds[side]"
          :tabindex="side === shown ? 0 : -1"
          :class="[
            'inline-flex items-center rounded-full px-3 py-1 text-xs font-medium transition-colors',
            side === shown ? 'bg-accent text-on-accent' : 'text-ink-muted hover:bg-surface-hover hover:text-ink active:bg-line',
          ]"
          @click="show(side)"
        >
          {{ t(`viewer.compare.${side}`) }}
        </button>
      </div>

      <button
        data-testid="viewer-compare-sync"
        type="button"
        :aria-pressed="sync.enabled.value ? 'true' : 'false'"
        :title="t('viewer.compare.syncHint')"
        :class="[
          'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
          sync.enabled.value
            ? 'border-accent bg-accent text-on-accent hover:bg-accent-hover'
            : 'border-line-strong text-ink-muted hover:bg-surface-hover hover:text-ink active:bg-line',
        ]"
        @click="sync.toggle()"
      >
        <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            d="M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m13.35-.622l1.757-1.757a4.5 4.5 0 00-6.364-6.364l-4.5 4.5a4.5 4.5 0 001.242 7.244"
          />
        </svg>
        {{ t('viewer.compare.sync') }}
      </button>

      <button
        data-testid="viewer-compare-close"
        type="button"
        class="btn-icon shrink-0"
        :title="t('viewer.closeShortcut')"
        :aria-label="t('viewer.compare.close')"
        aria-keyshortcuts="Escape"
        @click="close"
      >
        <svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
      <p data-testid="viewer-compare-announcer" class="sr-only" role="status" aria-live="polite">{{ announcement }}</p>
    </header>

    <div v-if="pair" data-testid="viewer-compare-panes" :data-layout="narrow ? 'tabs' : 'split'" class="relative flex min-h-0 flex-1">
      <ViewerComparePane
        v-for="side in COMPARE_SIDES"
        :id="paneIds[side]"
        :key="side"
        :side="side"
        :viewer="viewers[side]"
        :document="pair[side]"
        :tabpanel="narrow"
        :tab-id="tabIds[side]"
        :hidden="narrow && side !== shown"
        :class="[
          narrow ? 'absolute inset-0' : 'relative flex-1 basis-0',
          !narrow && side === 'after' ? 'border-l border-line' : '',
        ]"
        @cancel="close"
        @lead="sync.lead($event)"
      />
    </div>
  </BaseDialog>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, ref, useId, watch } from 'vue'
import BaseDialog from '../components/BaseDialog.vue'
import ViewerComparePane from './ViewerComparePane.vue'
import { useBridge } from '../composables/useBridge.js'
import { useI18n } from '../composables/useI18n.js'
import { COMPARE_SIDES, useCompareSync } from './compare.js'
import { useNarrowWindow } from './sidebar.js'
import { useViewer } from './useViewer.js'

const props = defineProps({
  /** `{before: {path, name}, after: {path, name}}`, o `null` a dialogo chiuso. */
  pair: { type: Object, default: null },
})

const emit = defineEmits(['close'])

const bridge = useBridge()
const { t } = useI18n()
const titleId = useId()
const narrow = useNarrowWindow()

/** Due visualizzatori sullo stesso worker di pdf.js (`sharedWorker`): uno per lato. */
const viewers = { before: useViewer({ bridge }), after: useViewer({ bridge }) }
const sync = useCompareSync(viewers)

const paneIds = { before: useId(), after: useId() }
const tabIds = { before: useId(), after: useId() }
const tabElements = reactive({})

const title = computed(() => (props.pair ? t('viewer.compare.title', { name: props.pair.after.name }) : ''))

function close() {
  emit('close')
}

// ------------------------------------------------------- finestra stretta --

/** Pannello mostrato sotto i 960 px; sopra si vedono entrambi. */
const shown = ref('before')
const announcement = ref('')

function show(side, { focus = false } = {}) {
  shown.value = side
  sync.lead(side)
  announcement.value = t('viewer.compare.showing', { side: t(`viewer.compare.${side}`) })
  if (focus) nextTick(() => tabElements[side]?.focus())
}

/** Frecce, Inizio e Fine fra le due schede (pattern ARIA `tablist`). */
function onTabKeydown(event) {
  const index = COMPARE_SIDES.indexOf(shown.value)
  const keys = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: COMPARE_SIDES.length - 1 }
  if (!(event.key in keys)) return
  event.preventDefault()
  const next = (keys[event.key] + COMPARE_SIDES.length) % COMPARE_SIDES.length
  show(COMPARE_SIDES[next], { focus: true })
}

// ------------------------------------------------------------------ menu --

/**
 * Scorciatoie di zoom del menu (`Ctrl/Cmd+=`, `−`, `0`): vanno al pannello
 * che l'utente sta usando; con la sincronizzazione accesa l'altro lo segue.
 */
const MENU_ZOOM = { 'zoom-in': 'zoomIn', 'zoom-out': 'zoomOut', 'zoom-reset': 'resetZoom' }

const unsubscribe = bridge.onMenuAction((action) => {
  if (!props.pair || !MENU_ZOOM[action]) return
  const side = narrow.value ? shown.value : sync.leader.value
  sync.lead(side)
  viewers[side][MENU_ZOOM[action]]()
})

watch(
  () => Boolean(props.pair),
  (open, wasOpen) => {
    if (open !== Boolean(wasOpen)) bridge.viewer.setPresence?.(open)
    if (open && !wasOpen) shown.value = 'before'
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  unsubscribe?.()
  if (props.pair) bridge.viewer.setPresence?.(false)
})

defineExpose({ viewers, sync })
</script>
