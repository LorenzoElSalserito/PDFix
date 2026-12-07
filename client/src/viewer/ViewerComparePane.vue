<template>
  <section
    :id="id"
    :data-testid="`viewer-compare-${side}`"
    :data-side="side"
    :role="tabpanel ? 'tabpanel' : 'region'"
    :aria-labelledby="tabpanel ? tabId : headingId"
    :aria-hidden="hidden ? 'true' : undefined"
    :inert="hidden || undefined"
    :class="['flex min-h-0 min-w-0 flex-col bg-surface', hidden ? 'invisible' : '']"
  >
    <header class="flex h-11 shrink-0 items-center gap-2 border-b border-line px-2 sm:px-3">
      <!-- «Prima» neutro, «Dopo» in accento: si distinguono anche senza leggere. -->
      <span
        :data-testid="`viewer-compare-label-${side}`"
        :class="[
          'inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold',
          side === 'after' ? 'bg-accent-soft text-accent-ink' : 'bg-surface-hover text-ink-muted',
        ]"
      >
        {{ t(`viewer.compare.${side}`) }}
      </span>
      <h3 :id="headingId" class="min-w-0 flex-1 truncate text-sm font-medium text-ink" :title="document.path">
        <span class="sr-only">{{ t(`viewer.compare.${side}`) }}: </span>{{ document.name }}
      </h3>

      <span :data-testid="`viewer-compare-page-${side}`" class="hidden whitespace-nowrap text-xs text-ink-muted tabular-nums sm:inline">
        {{ ready ? t('viewer.pageAnnouncement', { page: state.page, count: state.pageCount }) : '' }}
      </span>

      <div role="group" :aria-label="t('viewer.compare.zoomOf', { side: t(`viewer.compare.${side}`) })" class="flex shrink-0 items-center gap-0.5">
        <button
          :data-testid="`viewer-compare-zoom-out-${side}`"
          type="button"
          class="btn-icon h-8 w-8 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
          :disabled="!ready || percent <= MIN_ZOOM"
          :title="t('viewer.zoomOut')"
          :aria-label="t('viewer.zoomOut')"
          @click="zoom('zoomOut')"
        >
          <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M19.5 12h-15" />
          </svg>
        </button>
        <span :data-testid="`viewer-compare-zoom-${side}`" class="w-12 text-center text-xs text-ink-muted tabular-nums" aria-live="off">
          {{ ready ? t('viewer.percent', { value: percent }) : '–' }}
        </span>
        <button
          :data-testid="`viewer-compare-zoom-in-${side}`"
          type="button"
          class="btn-icon h-8 w-8 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
          :disabled="!ready || percent >= MAX_ZOOM"
          :title="t('viewer.zoomIn')"
          :aria-label="t('viewer.zoomIn')"
          @click="zoom('zoomIn')"
        >
          <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
          </svg>
        </button>
      </div>
    </header>

    <div class="relative min-h-0 flex-1">
      <PdfViewer :viewer="viewer" :path="document.path" :name="document.name" @cancel="$emit('cancel')">
        <template #error-actions>
          <button :data-testid="`viewer-compare-error-close-${side}`" type="button" class="btn-primary btn-sm" @click="$emit('cancel')">
            {{ t('viewer.closeShort') }}
          </button>
        </template>
      </PdfViewer>
    </div>
  </section>
</template>

<script setup>
import { computed, useId } from 'vue'
import { useI18n } from '../composables/useI18n.js'
import PdfViewer from './PdfViewer.vue'
import { MAX_ZOOM, MIN_ZOOM, percentOf } from './zoom.js'

const props = defineProps({
  /** `before` o `after`. */
  side: { type: String, required: true },
  /** Istanza di `useViewer()` del pannello. */
  viewer: { type: Object, required: true },
  /** `{path, name}` del documento. */
  document: { type: Object, required: true },
  id: { type: String, required: true },
  /** Finestra stretta: i pannelli si alternano come schede (`tabpanel`). */
  tabpanel: { type: Boolean, default: false },
  tabId: { type: String, default: undefined },
  /** Pannello non mostrato (finestra stretta): resta disegnato ma fuori dal focus. */
  hidden: { type: Boolean, default: false },
})

const emit = defineEmits(['cancel', 'lead'])

const { t } = useI18n()
const headingId = useId()
const state = computed(() => props.viewer.state)
const ready = computed(() => state.value.status === 'ready')
const percent = computed(() => percentOf(state.value.scale))

/** Lo zoom chiesto da questo pannello guida l'altro, se sono sincronizzati. */
function zoom(command) {
  emit('lead', props.side)
  props.viewer[command]()
}
</script>
