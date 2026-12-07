<template>
  <aside
    :id="id"
    data-testid="viewer-sidebar"
    :data-overlay="overlay ? 'true' : 'false'"
    :aria-label="t('viewer.sidebar.label')"
    :class="[
      'flex w-60 max-w-[85%] shrink-0 flex-col border-r border-line bg-surface',
      overlay ? 'absolute inset-y-0 left-0 z-30 shadow-overlay motion-safe:animate-sidebar-in' : 'relative',
    ]"
    @keydown.esc="onEscape"
  >
    <div
      role="tablist"
      :aria-label="t('viewer.sidebar.tabs')"
      class="flex shrink-0 items-center gap-1 border-b border-line px-2 py-2"
      @keydown="onTabKeydown"
    >
      <button
        v-for="tab in tabs"
        :id="tabId(tab)"
        :key="tab"
        :ref="(element) => (tabElements[tab] = element)"
        type="button"
        role="tab"
        :data-testid="`viewer-tab-${tab}`"
        :aria-selected="tab === activeTab ? 'true' : 'false'"
        :aria-controls="panelId"
        :tabindex="tab === activeTab ? 0 : -1"
        :class="[
          'inline-flex items-center rounded-full px-3 py-1.5 text-xs font-medium transition-colors',
          tab === activeTab ? 'bg-accent text-on-accent' : 'text-ink-muted hover:bg-surface-hover hover:text-ink active:bg-line',
        ]"
        @click="select(tab)"
      >
        {{ t(`viewer.sidebar.${tab}`) }}
      </button>
    </div>

    <div :id="panelId" role="tabpanel" :aria-labelledby="tabId(activeTab)" class="min-h-0 flex-1">
      <template v-if="ready">
        <ViewerOutline v-if="activeTab === 'outline'" :viewer="viewer" @navigate="$emit('navigate')" />
        <ViewerThumbnails v-else ref="thumbnails" :viewer="viewer" @navigate="$emit('navigate')" />
      </template>
      <!-- In apertura: caselle vuote al posto delle miniature, senza salti. Con la password o un errore non c'è ancora nulla da mostrare. -->
      <div v-else class="h-full overflow-hidden bg-desk pt-2" aria-hidden="true">
        <template v-if="viewer.state.status === 'loading'">
          <div v-for="index in 4" :key="index" class="mx-auto mb-9 h-40 w-[120px] rounded-sm border border-line bg-white/70 motion-safe:animate-pulse" />
        </template>
      </div>
    </div>
  </aside>
</template>

<script setup>
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useI18n } from '../composables/useI18n.js'
import { sidebarMemory } from './sidebar.js'
import ViewerOutline from './ViewerOutline.vue'
import ViewerThumbnails from './ViewerThumbnails.vue'

const props = defineProps({
  id: { type: String, required: true },
  /** Istanza di `useViewer()`. */
  viewer: { type: Object, required: true },
  /** Sovrapposto al documento (finestra stretta): Esc lo chiude. */
  overlay: { type: Boolean, default: false },
})

const emit = defineEmits(['close', 'navigate'])

const { t } = useI18n()
const baseId = useId()
const panelId = `${baseId}-panel`
const tabId = (tab) => `${baseId}-tab-${tab}`
const tabElements = {}
const thumbnails = ref(null)

const ready = computed(() => props.viewer.state.status === 'ready')
const hasOutline = computed(() => props.viewer.state.outline.length > 0)
// La scheda «Indice» esiste solo se il documento ha un indice (RV-7).
const tabs = computed(() => (hasOutline.value ? ['thumbnails', 'outline'] : ['thumbnails']))
const chosen = ref(sidebarMemory.tab)
const activeTab = computed(() => (tabs.value.includes(chosen.value) ? chosen.value : 'thumbnails'))

function select(tab) {
  chosen.value = tab
  sidebarMemory.tab = tab
}

// Frecce sinistra/destra, Inizio/Fine fra le schede (pattern ARIA `tabs`).
function onTabKeydown(event) {
  const list = tabs.value
  const index = list.indexOf(activeTab.value)
  const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: list.length - 1 }[event.key]
  if (next === undefined) return
  event.preventDefault()
  const tab = list[(next + list.length) % list.length]
  select(tab)
  nextTick(() => tabElements[tab]?.focus())
}

function onEscape(event) {
  if (!props.overlay) return
  event.preventDefault()
  event.stopPropagation()
  emit('close')
}

watch(hasOutline, (value) => {
  if (!value && chosen.value === 'outline') chosen.value = 'thumbnails'
})

defineExpose({
  /** Porta il focus nel pannello: la lista delle miniature o la scheda attiva. */
  focus() {
    if (activeTab.value === 'thumbnails' && thumbnails.value) thumbnails.value.focus()
    else tabElements[activeTab.value]?.focus()
  },
})
</script>
