<template>
  <div
    :id="optionId"
    role="option"
    :data-page="pageNumber"
    data-testid="viewer-thumbnail"
    :aria-selected="selected ? 'true' : 'false'"
    :aria-posinset="pageNumber"
    :aria-setsize="count"
    :aria-label="t('viewer.thumbnails.page', { page: pageNumber })"
    :class="['group/thumb absolute inset-x-0 flex cursor-pointer flex-col items-center gap-1 pt-2', active ? 'is-active' : '']"
    :style="{ top: `${top}px`, height: `${rowHeight}px` }"
    @click="$emit('choose', pageNumber)"
  >
    <div class="flex items-center justify-center" :style="{ width: `${width}px`, height: `${height}px` }">
      <div
        ref="frame"
        :class="[
          'pdfix-thumb flex items-center justify-center overflow-hidden rounded-sm border bg-white transition-shadow',
          selected ? 'border-accent ring-2 ring-accent ring-offset-2 ring-offset-desk' : 'border-line shadow-raised group-hover/thumb:shadow-raised-hover',
        ]"
        :style="drawn ? null : { width: `${width}px`, height: `${height}px` }"
      />
    </div>
    <span :class="['text-xs tabular-nums', selected ? 'font-semibold text-accent-ink' : 'text-ink-muted']" aria-hidden="true">
      {{ pageNumber }}
    </span>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from '../composables/useI18n.js'

const props = defineProps({
  pageNumber: { type: Number, required: true },
  count: { type: Number, required: true },
  /** Casella in px CSS: la pagina vi si adatta, centrata. */
  width: { type: Number, required: true },
  height: { type: Number, required: true },
  rowHeight: { type: Number, required: true },
  top: { type: Number, required: true },
  rotation: { type: Number, default: 0 },
  selected: { type: Boolean, default: false },
  /** Opzione attiva da tastiera (`aria-activedescendant` della lista). */
  active: { type: Boolean, default: false },
  optionId: { type: String, required: true },
  /** `useViewer().requestThumbnail`. */
  request: { type: Function, required: true },
})

defineEmits(['choose'])

const { t } = useI18n()
const frame = ref(null)
const drawn = ref(false)
let cancel = () => {}

function draw() {
  cancel()
  drawn.value = false
  frame.value?.replaceChildren()
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1)
  cancel = props.request(props.pageNumber, { width: props.width, height: props.height, dpr }, (canvas) => {
    if (!frame.value) return
    canvas.classList.add('block')
    frame.value.replaceChildren(canvas)
    drawn.value = true
  })
}

onMounted(draw)
// Vista ruotata o casella cambiata: la miniatura in cache non va più bene.
watch(() => [props.rotation, props.width, props.height], draw)

onBeforeUnmount(() => {
  // Fuori vista: il disegno in corso si interrompe (RenderTask.cancel di pdf.js).
  cancel()
  // Il canvas resta in cache: lo si stacca perché possa tornare in un'altra casella.
  frame.value?.replaceChildren()
})
</script>
