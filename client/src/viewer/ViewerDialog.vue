<template>
  <BaseDialog :open="Boolean(document)" testid="viewer-dialog" :labelledby="titleId" width="full" @close="close">
    <ViewerToolbar
      ref="toolbar"
      :viewer="viewer"
      :name="document?.name ?? ''"
      :title-id="titleId"
      :sidebar-open="sidebarOpen"
      :sidebar-id="sidebarId"
      :find-open="findOpen"
      :find-id="findId"
      @toggle-sidebar="toggleSidebar"
      @toggle-find="toggleFind"
      @close="close"
    />
    <ViewerFind v-if="findOpen && ready" :id="findId" ref="findBar" :viewer="viewer" @close="closeFindBar" />
    <div class="relative flex min-h-0 flex-1">
      <template v-if="sidebarOpen && document">
        <!-- Finestra stretta: il pannello sta sopra il documento; il velo lo chiude. -->
        <div
          v-if="narrow"
          data-testid="viewer-sidebar-scrim"
          class="absolute inset-0 z-20 animate-fade-in bg-scrim"
          aria-hidden="true"
          @click="closeSidebar()"
        />
        <ViewerSidebar
          :id="sidebarId"
          ref="sidebar"
          :viewer="viewer"
          :overlay="narrow"
          @close="closeSidebar({ restoreFocus: true })"
          @navigate="onSidebarNavigate"
        />
      </template>
      <div class="relative min-h-0 min-w-0 flex-1">
        <PdfViewer v-if="document" ref="surface" :viewer="viewer" :path="document.path" :name="document.name" @cancel="close">
          <template #error-actions>
            <button data-testid="viewer-error-close" type="button" class="btn-primary btn-sm" @click="close">
              {{ t('viewer.closeShort') }}
            </button>
          </template>
        </PdfViewer>
      </div>
    </div>
  </BaseDialog>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import BaseDialog from '../components/BaseDialog.vue'
import PdfViewer from './PdfViewer.vue'
import ViewerFind from './ViewerFind.vue'
import ViewerSidebar from './ViewerSidebar.vue'
import ViewerToolbar from './ViewerToolbar.vue'
import { useBridge } from '../composables/useBridge.js'
import { useI18n } from '../composables/useI18n.js'
import { findShortcut } from './find.js'
import { sidebarMemory, useNarrowWindow } from './sidebar.js'
import { useViewer } from './useViewer.js'

const props = defineProps({
  /** Documento dell'elenco da mostrare (`{path, name}`), o `null` a dialogo chiuso. */
  document: { type: Object, default: null },
})

const emit = defineEmits(['close'])

const bridge = useBridge()
const { t } = useI18n()
const titleId = useId()
const sidebarId = useId()
const findId = useId()
const viewer = useViewer({ bridge })
const narrow = useNarrowWindow()

const toolbar = ref(null)
const sidebar = ref(null)
const findBar = ref(null)
const ready = computed(() => viewer.state.status === 'ready')

function close() {
  emit('close')
}

// ------------------------------------------------------ pannello laterale --

/** Sulle finestre larghe vale la scelta della sessione; su quelle strette parte chiuso (RV-15). */
const sidebarOpen = ref(!narrow.value && sidebarMemory.open)

function toggleSidebar() {
  sidebarOpen.value = !sidebarOpen.value
  // La scelta si ricorda solo dove il pannello non copre il documento.
  if (!narrow.value) sidebarMemory.open = sidebarOpen.value
  if (sidebarOpen.value && narrow.value) nextTick(() => sidebar.value?.focus())
}

function closeSidebar({ restoreFocus = false } = {}) {
  sidebarOpen.value = false
  if (restoreFocus) nextTick(() => toolbar.value?.focusSidebarToggle())
}

/** Sovrapposto, il pannello si chiude dopo aver portato a una pagina (DESIGN-BRIEF §13.1). */
function onSidebarNavigate() {
  if (narrow.value) closeSidebar()
}

watch(narrow, (value) => {
  if (value) sidebarOpen.value = false
  else sidebarOpen.value = sidebarMemory.open
})

// --------------------------------------------------------------- ricerca --

const findOpen = ref(false)

async function openFind() {
  if (!ready.value) return
  if (!findOpen.value) {
    findOpen.value = true
    // Riaperta: la parola di prima torna evidenziata.
    if (viewer.state.find.query) viewer.search(viewer.state.find.query)
  }
  await nextTick()
  findBar.value?.focus()
}

function closeFindBar() {
  findOpen.value = false
  viewer.closeFind()
  nextTick(() => globalThis.document?.querySelector('[data-testid="viewer-document"]')?.focus({ preventScroll: true }))
}

function toggleFind() {
  if (findOpen.value) closeFindBar()
  else openFind()
}

/**
 * Ctrl/Cmd+F, F3 e Ctrl/Cmd+G con il visualizzatore aperto. Nessuna voce del
 * menu usa questi acceleratori: il tasto arriva qui su tutte le piattaforme
 * (in cattura, prima dei campi), quindi non serve il giro del menu come per lo
 * zoom (VIEWER §18.2).
 */
function onWindowKeydown(event) {
  if (!props.document) return
  const action = findShortcut(event)
  if (!action || !ready.value) return
  event.preventDefault()
  event.stopPropagation()
  if (action === 'open' || !findOpen.value || !viewer.state.find.query) openFind()
  else viewer.findAgain({ previous: action === 'previous' })
}

// ------------------------------------------------------------------ menu --

/**
 * Con il visualizzatore aperto il menu inoltra le scorciatoie di zoom
 * (`Ctrl/Cmd+=`, `−`, `0`) come azioni: qui vanno al documento, non
 * all'interfaccia (DESIGN-BRIEF §13.1).
 */
const MENU_ZOOM = {
  'zoom-in': () => viewer.zoomIn(),
  'zoom-out': () => viewer.zoomOut(),
  'zoom-reset': () => viewer.resetZoom(),
}

const unsubscribe = bridge.onMenuAction((action) => {
  if (props.document) MENU_ZOOM[action]?.()
})

watch(
  () => Boolean(props.document),
  (open, wasOpen) => {
    if (open !== Boolean(wasOpen)) bridge.viewer.setPresence?.(open)
    if (open && !wasOpen) {
      globalThis.addEventListener?.('keydown', onWindowKeydown, true)
      sidebarOpen.value = !narrow.value && sidebarMemory.open
    } else if (!open && wasOpen) {
      globalThis.removeEventListener?.('keydown', onWindowKeydown, true)
      findOpen.value = false
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  unsubscribe?.()
  globalThis.removeEventListener?.('keydown', onWindowKeydown, true)
  if (props.document) bridge.viewer.setPresence?.(false)
})

defineExpose({ viewer })
</script>
