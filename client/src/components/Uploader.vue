<template>
  <!-- Un pulsante vero: Tab lo raggiunge, Invio e Spazio aprono la scelta dei file. -->
  <button
    type="button"
    data-testid="uploader"
    :data-dragging="dragging ? 'true' : undefined"
    :disabled="disabled"
    :aria-describedby="hintId"
    :class="[
      'group block w-full select-none rounded-panel border-2 border-dashed p-6 text-center transition-colors sm:p-10',
      dragging
        ? 'border-accent-line bg-accent-soft'
        : 'border-line-strong bg-surface hover:border-accent-line hover:bg-accent-soft',
      disabled ? 'pointer-events-none cursor-not-allowed opacity-50' : 'cursor-pointer',
    ]"
    @dragover.prevent="setDragging(true)"
    @dragleave.prevent="setDragging(false)"
    @drop.prevent="onDrop"
    @click="emit('choose')"
  >
    <svg
      :class="[
        'mx-auto h-10 w-10 transition-colors sm:h-12 sm:w-12',
        dragging ? 'text-accent-ink' : 'text-ink-subtle group-hover:text-accent-ink',
      ]"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      stroke-width="1.5"
      aria-hidden="true"
    >
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        d="M12 16.5V9.75m0 0l3 3m-3-3l-3 3M6.75 19.5a4.5 4.5 0 01-1.41-8.775 5.25 5.25 0 0110.233-2.33 3 3 0 013.758 3.848A3.752 3.752 0 0118 19.5H6.75z"
      />
    </svg>
    <span class="mt-3 block text-sm text-ink-muted">
      <span class="font-semibold text-accent-ink">{{ t('uploader.action') }}</span>
      {{ t('uploader.or') }}
    </span>
    <span :id="hintId" class="mt-1 block text-xs text-ink-muted">{{ t('uploader.hint') }}</span>
  </button>
</template>

<script setup>
import { ref, useId } from 'vue'
import { useI18n } from '../composables/useI18n.js'

defineProps({
  disabled: { type: Boolean, default: false },
})

const { t } = useI18n()
const emit = defineEmits(['choose', 'dropped'])
const dragging = ref(false)
const hintId = useId()

function setDragging(value) {
  dragging.value = value
}

/**
 * Il `FileList` dell'evento non sopravvive al passaggio verso il preload: il
 * ponte di contesto lo consegna vuoto, e i file trascinati sparivano senza un
 * errore. Si passa un array di `File`, che invece attraversa il confine.
 */
function onDrop(event) {
  setDragging(false)
  const dropped = event.dataTransfer?.files
  if (dropped?.length) emit('dropped', Array.from(dropped))
}
</script>
