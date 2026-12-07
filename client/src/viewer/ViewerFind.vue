<template>
  <div
    :id="id"
    data-testid="viewer-find"
    role="search"
    :aria-label="t('viewer.find.region')"
    class="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-surface px-2 py-2 sm:px-3"
    @keydown.esc="onEscape"
  >
    <div class="flex min-w-0 flex-1 basis-64 items-center gap-1">
      <div class="relative min-w-0 flex-1">
        <svg class="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
        </svg>
        <input
          ref="input"
          data-testid="viewer-find-input"
          type="text"
          role="searchbox"
          class="field w-full pl-8"
          :value="query"
          :placeholder="t('viewer.find.placeholder')"
          :aria-label="t('viewer.find.label')"
          :aria-describedby="statusId"
          autocomplete="off"
          spellcheck="false"
          @input="onInput"
          @keydown.enter.prevent="viewer.findAgain({ previous: $event.shiftKey })"
        />
      </div>
      <span
        :id="statusId"
        data-testid="viewer-find-status"
        :data-status="find.status"
        class="min-w-[5.5rem] whitespace-nowrap px-1 text-right text-xs tabular-nums text-ink-muted"
      >
        {{ statusText }}
      </span>
      <button
        data-testid="viewer-find-previous"
        type="button"
        class="btn-icon h-8 w-8 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
        :disabled="!canStep"
        :title="t('viewer.find.previous')"
        :aria-label="t('viewer.find.previous')"
        aria-keyshortcuts="Shift+Enter Shift+F3"
        @click="viewer.findAgain({ previous: true })"
      >
        <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M4.5 15.75l7.5-7.5 7.5 7.5" />
        </svg>
      </button>
      <button
        data-testid="viewer-find-next"
        type="button"
        class="btn-icon h-8 w-8 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
        :disabled="!canStep"
        :title="t('viewer.find.next')"
        :aria-label="t('viewer.find.next')"
        aria-keyshortcuts="Enter F3"
        @click="viewer.findAgain()"
      >
        <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
        </svg>
      </button>
    </div>

    <div role="group" :aria-label="t('viewer.find.options')" class="flex items-center gap-1">
      <button
        v-for="option in OPTIONS"
        :key="option"
        type="button"
        :data-testid="`viewer-find-${option}`"
        :aria-pressed="options[option] ? 'true' : 'false'"
        :class="[
          'inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
          options[option]
            ? 'border-accent bg-accent text-on-accent hover:bg-accent-hover'
            : 'border-line-strong text-ink-muted hover:bg-surface-hover hover:text-ink active:bg-line',
        ]"
        @click="toggle(option)"
      >
        {{ t(`viewer.find.${option}`) }}
      </button>
    </div>

    <button
      data-testid="viewer-find-close"
      type="button"
      class="btn-icon h-8 w-8"
      :title="t('viewer.find.close')"
      :aria-label="t('viewer.find.close')"
      aria-keyshortcuts="Escape"
      @click="$emit('close')"
    >
      <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
      </svg>
    </button>

    <!-- Documento senza testo (scansione): si spiega perché non si trova nulla. -->
    <p
      v-if="find.noText"
      data-testid="viewer-find-notext"
      class="flex basis-full items-start gap-2 text-xs text-ink-muted"
    >
      <svg class="mt-px h-4 w-4 shrink-0 text-info-ink" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
      </svg>
      <span>{{ t('viewer.find.noText') }}</span>
    </p>

    <p data-testid="viewer-find-announcer" class="sr-only" role="status" aria-live="polite">{{ announcement }}</p>
  </div>
</template>

<script setup>
import { computed, nextTick, reactive, ref, useId, watch } from 'vue'
import { useI18n } from '../composables/useI18n.js'

const OPTIONS = ['caseSensitive', 'entireWord', 'highlightAll']

const props = defineProps({
  id: { type: String, required: true },
  /** Istanza di `useViewer()`. */
  viewer: { type: Object, required: true },
})

const emit = defineEmits(['close'])

const { t } = useI18n()
const statusId = useId()
const input = ref(null)
const find = computed(() => props.viewer.state.find)
const query = ref(find.value.query)
const options = reactive(props.viewer.findOptions)

const canStep = computed(() => find.value.total > 0)

const statusText = computed(() => {
  const { status, current, total } = find.value
  if (status === 'pending') return t('viewer.find.searching')
  if (status === 'notFound') return t('viewer.find.notFound')
  if (status === 'found' || status === 'wrapped') {
    return current > 0 ? t('viewer.find.count', { current, total }) : t('viewer.find.total', { total })
  }
  return ''
})

function onInput(event) {
  query.value = event.target.value
  props.viewer.search(query.value)
}

function toggle(option) {
  options[option] = !options[option]
  props.viewer.setFindOption(option, options[option])
}

function onEscape(event) {
  event.preventDefault()
  // Esc chiude la barra, non il visualizzatore.
  event.stopPropagation()
  emit('close')
}

// Annunci per chi non vede l'evidenziazione: risultato raggiunto, giro completo, nessun risultato.
const announcement = ref('')
watch(
  () => [find.value.status, find.value.current, find.value.total, find.value.noText],
  ([status, current, total, noText]) => {
    if (noText) announcement.value = t('viewer.find.noText')
    else if (status === 'notFound') announcement.value = t('viewer.find.notFound')
    else if (status === 'wrapped' && current > 0) {
      const wrapped = find.value.previous ? t('viewer.find.wrappedBottom') : t('viewer.find.wrappedTop')
      announcement.value = `${wrapped}. ${t('viewer.find.countAnnouncement', { current, total })}`
    } else if (status === 'found' && current > 0) announcement.value = t('viewer.find.countAnnouncement', { current, total })
  },
)

defineExpose({
  /** Focus sul campo con il testo selezionato (Ctrl+F con la barra già aperta). */
  async focus() {
    await nextTick()
    input.value?.focus()
    input.value?.select()
  },
})
</script>
