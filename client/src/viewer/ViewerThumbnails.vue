<template>
  <div ref="scroller" data-testid="viewer-thumbnails-scroller" class="relative h-full overflow-y-auto overflow-x-hidden bg-desk" @scroll.passive="onScroll">
    <!--
      Lista virtualizzata: solo le righe vicine all'area visibile esistono nel
      DOM; `aria-setsize`/`aria-posinset` dicono il totale. Il focus resta
      sulla lista e l'opzione attiva è `aria-activedescendant`, così non si
      perde quando la riga che lo avrebbe avuto esce dalla vista.
      Lo scorrimento è `relative`: il suggerimento `sr-only` (assoluto) resta
      dentro di lui invece di allungare il dialogo, che un `scrollIntoView`
      della ricerca farebbe poi scorrere.
    -->
    <div
      ref="list"
      data-testid="viewer-thumbnails"
      role="listbox"
      tabindex="0"
      class="relative focus-visible:outline-none"
      :aria-label="t('viewer.thumbnails.label')"
      :aria-describedby="hintId"
      :aria-activedescendant="activeRendered ? optionId(active) : undefined"
      :style="{ height: `${count * rowHeight + 8}px` }"
      @keydown="onKeydown"
      @pointerdown="setPointer(true)"
      @pointerup="setPointer(false)"
      @pointercancel="setPointer(false)"
      @focus="onFocus"
      @blur="focused = false"
    >
      <ViewerThumbnail
        v-for="pageNumber in rendered"
        :key="pageNumber"
        :page-number="pageNumber"
        :count="count"
        :width="THUMB_WIDTH"
        :height="boxHeight"
        :row-height="rowHeight"
        :top="(pageNumber - 1) * rowHeight"
        :rotation="viewer.state.rotation"
        :selected="pageNumber === viewer.state.page"
        :active="focused && pageNumber === active"
        :option-id="optionId(pageNumber)"
        :request="viewer.requestThumbnail"
        @choose="choose"
      />
    </div>
    <p :id="hintId" class="sr-only">{{ t('viewer.thumbnails.hint') }}</p>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useI18n } from '../composables/useI18n.js'
import ViewerThumbnail from './ViewerThumbnail.vue'
import { ROW_EXTRA, THUMB_WIDTH, scrollToReveal, thumbBoxHeight, visibleRange } from './thumbnails.js'

const props = defineProps({
  /** Istanza di `useViewer()`. */
  viewer: { type: Object, required: true },
})

const emit = defineEmits(['navigate'])

const { t } = useI18n()
const baseId = useId()
const hintId = useId()
const scroller = ref(null)
const list = ref(null)
const scrollTop = ref(0)
const viewportHeight = ref(0)
const focused = ref(false)
const active = ref(props.viewer.state.page || 1)

const count = computed(() => props.viewer.state.pageCount)
const boxHeight = computed(() => {
  const ratio = props.viewer.state.pageRatio
  return thumbBoxHeight(props.viewer.state.rotation % 180 === 0 ? ratio : 1 / ratio)
})
const rowHeight = computed(() => boxHeight.value + ROW_EXTRA)

const range = computed(() =>
  visibleRange({ scrollTop: scrollTop.value, viewportHeight: viewportHeight.value, rowHeight: rowHeight.value, count: count.value }),
)
const rendered = computed(() => {
  const pages = []
  for (let index = range.value.start; index < range.value.end; index++) pages.push(index + 1)
  return pages
})
const activeRendered = computed(() => active.value - 1 >= range.value.start && active.value - 1 < range.value.end)

const optionId = (pageNumber) => `${baseId}-page-${pageNumber}`

function measure() {
  if (!scroller.value) return
  scrollTop.value = scroller.value.scrollTop
  viewportHeight.value = scroller.value.clientHeight
}

let frame = 0
function onScroll() {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(measure)
}

/** Porta la riga di `pageNumber` nell'area visibile, con lo scorrimento minimo. */
function reveal(pageNumber) {
  const element = scroller.value
  if (!element || pageNumber < 1) return
  const target = scrollToReveal({
    index: pageNumber - 1,
    scrollTop: element.scrollTop,
    viewportHeight: element.clientHeight,
    rowHeight: rowHeight.value,
  })
  if (target !== null) element.scrollTop = target
  measure()
}

function choose(pageNumber) {
  active.value = pageNumber
  props.viewer.goTo(pageNumber)
  list.value?.focus({ preventScroll: true })
  emit('navigate', pageNumber)
}

let pointerDown = false
const setPointer = (value) => {
  pointerDown = value
}

function onFocus() {
  focused.value = true
  // Focus dato dal clic: niente scorrimento fra pressione e rilascio, o il clic
  // finirebbe fuori dalla miniatura premuta. Ci pensa `choose`.
  const byPointer = pointerDown
  pointerDown = false
  if (byPointer) return
  if (!activeRendered.value) active.value = props.viewer.state.page || range.value.start + 1
  reveal(active.value)
}

function onKeydown(event) {
  if (event.altKey || event.ctrlKey || event.metaKey) return
  const rows = Math.max(1, Math.floor((scroller.value?.clientHeight ?? 0) / rowHeight.value))
  const moves = {
    ArrowDown: active.value + 1,
    ArrowUp: active.value - 1,
    PageDown: active.value + rows,
    PageUp: active.value - rows,
    Home: 1,
    End: count.value,
  }
  if (event.key in moves) {
    event.preventDefault()
    active.value = Math.min(count.value, Math.max(1, moves[event.key]))
    reveal(active.value)
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    choose(active.value)
  }
}

// La pagina corrente resta evidenziata e visibile anche quando cambia dal documento.
watch(
  () => props.viewer.state.page,
  (page) => {
    active.value = page
    nextTick(() => reveal(page))
  },
)

// Righe più alte o più basse (rotazione, prima pagina nota): si resta sulla pagina corrente.
watch(rowHeight, () => nextTick(() => reveal(props.viewer.state.page)))

let resizeObserver = null
onMounted(() => {
  measure()
  reveal(props.viewer.state.page)
  if (typeof ResizeObserver === 'function') {
    resizeObserver = new ResizeObserver(measure)
    resizeObserver.observe(scroller.value)
  }
})

onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  resizeObserver?.disconnect()
})

defineExpose({ focus: () => list.value?.focus() })
</script>

<style>
/* Opzione attiva da tastiera: lo stesso anello di focus del sistema, sulla miniatura. */
[role='listbox']:focus-visible .is-active .pdfix-thumb {
  outline: 2px solid rgb(var(--focus));
  outline-offset: 4px;
}
</style>
