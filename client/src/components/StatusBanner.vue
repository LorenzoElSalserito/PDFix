<template>
  <div ref="root" class="scroll-mb-4">
    <!-- Regioni sempre presenti: un lettore di schermo annuncia ciò che vi
         compare dentro, non una regione che nasce già piena. -->
    <div role="status" aria-live="polite">
      <div
        v-if="progress"
        data-testid="status-progress"
        class="mt-4 flex animate-fade-in items-center gap-3 rounded-control border border-info-line bg-info-bg px-4 py-3 text-sm text-info-ink"
      >
        <svg class="h-4 w-4 shrink-0 motion-safe:animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.5" class="opacity-25" />
          <path d="M21 12a9 9 0 00-9-9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
        </svg>
        <span class="tabular-nums">
          {{ t('status.progress', { current: progress.index + 1, total: progress.total, pages: progress.pages, count: progress.pages }) }}
        </span>
      </div>

      <div
        v-if="success"
        data-testid="status-success"
        class="mt-4 flex animate-fade-in gap-3 rounded-control border border-success-line bg-success-bg p-4 text-sm text-success-ink"
      >
        <svg class="mt-0.5 h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <div class="min-w-0 flex-1 break-words">
          <p class="font-medium">
            {{ success.outputs ? t('status.savedIn') : t('status.saved') }} {{ success.output }}
          </p>
          <p class="mt-1 text-xs tabular-nums">
            {{ t('status.pages', { count: success.pages }) }} · {{ formatSize(success.bytes) }}
            <span v-if="success.pdfa"> · PDF/A-1b</span>
          </p>

          <!-- Uscita a cartella: i primi file prodotti, ciascuno apribile (VIEWER §9.1). -->
          <template v-if="actions.folder && actions.open.length > 0">
            <p :id="listId" class="mt-3 text-xs font-medium">{{ t('status.producedFiles') }}</p>
            <ul data-testid="status-outputs" class="mt-1 space-y-0.5" :aria-labelledby="listId">
              <li v-for="entry in actions.open" :key="entry.path" class="min-w-0">
                <button
                  data-testid="status-open-output"
                  type="button"
                  class="-mx-1 inline-flex max-w-full items-center gap-1.5 rounded-control px-1 py-0.5 text-left font-medium underline decoration-success-ink/40 decoration-1 underline-offset-4 transition-colors hover:decoration-success-ink"
                  :title="entry.path"
                  :aria-label="t('status.openFile', { name: entry.name })"
                  @click="$emit('open', entry)"
                >
                  <svg class="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" :d="EYE" />
                    <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  <span class="truncate">{{ entry.name }}</span>
                </button>
              </li>
            </ul>
            <p v-if="actions.more > 0" data-testid="status-more-outputs" class="mt-1 text-xs tabular-nums">
              {{ t('status.moreFiles', { count: actions.more }) }}
            </p>
          </template>

          <div v-if="hasButtons" data-testid="status-actions" class="mt-3 flex flex-wrap gap-2">
            <button
              v-if="!actions.folder && actions.open.length > 0"
              data-testid="status-open"
              type="button"
              class="btn-secondary btn-sm"
              :aria-label="t('status.openFile', { name: actions.open[0].name })"
              @click="$emit('open', actions.open[0])"
            >
              <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" :d="EYE" />
                <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              {{ t('status.open') }}
            </button>
            <button
              v-if="actions.compare"
              data-testid="status-compare"
              type="button"
              class="btn-secondary btn-sm"
              :title="t('status.compareHint')"
              @click="$emit('compare', actions.compare)"
            >
              <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" />
              </svg>
              {{ t('status.compare') }}
            </button>
            <button
              v-if="actions.reveal"
              data-testid="status-reveal"
              type="button"
              class="btn-secondary btn-sm"
              @click="$emit('reveal', actions.reveal)"
            >
              <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  d="M3.75 9.776c.112-.017.227-.026.344-.026h15.812c.117 0 .232.009.344.026m-16.5 0a2.25 2.25 0 00-1.883 2.542l.857 6a2.25 2.25 0 002.227 1.932H19.05a2.25 2.25 0 002.227-1.932l.857-6a2.25 2.25 0 00-1.883-2.542m-16.5 0V6A2.25 2.25 0 016 3.75h3.879a1.5 1.5 0 011.06.44l2.122 2.12a1.5 1.5 0 001.06.44H18A2.25 2.25 0 0120.25 9v.776"
                />
              </svg>
              {{ t('status.reveal') }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <div role="alert">
      <div
        v-if="error"
        data-testid="status-error"
        class="mt-4 flex animate-fade-in gap-3 rounded-control border border-danger-line bg-danger-bg p-4 text-sm text-danger-ink"
      >
        <svg class="mt-0.5 h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
        </svg>
        <p class="min-w-0 break-words">{{ error }}</p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, useId, watch } from 'vue'
import { formatSize } from '../lib/format.js'
import { useI18n } from '../composables/useI18n.js'

const { t } = useI18n()
const listId = useId()

/** Occhio di Heroicons (contorno), come il comando «Visualizza» dell'elenco. */
const EYE =
  'M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z'

const props = defineProps({
  error: { type: String, default: '' },
  success: { type: Object, default: null },
  progress: { type: Object, default: null },
  /** Azioni sul risultato (`resultActions` di `lib/results.js`): aprire, confrontare, mostrare. */
  actions: { type: Object, default: () => ({ open: [], more: 0, folder: false, reveal: null, compare: null }) },
})

defineEmits(['open', 'compare', 'reveal'])

const root = ref(null)

/** L'esito sta in fondo alla pagina: chi ha premuto un comando più in alto deve vederlo comparire. */
watch(
  [() => Boolean(props.progress), () => props.success, () => props.error],
  (state) => {
    if (state.some(Boolean)) root.value?.scrollIntoView({ block: 'nearest' })
  },
  { flush: 'post' },
)

const hasButtons = computed(
  () => (!props.actions.folder && props.actions.open.length > 0) || Boolean(props.actions.compare) || Boolean(props.actions.reveal),
)
</script>
