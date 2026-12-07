<template>
  <div class="pdfix-viewer relative h-full min-h-0 w-full bg-desk" :data-status="viewer.state.status">
    <!-- pdf.js vuole il contenitore in posizione assoluta (VIEWER §6.5). -->
    <div
      ref="container"
      data-testid="viewer-document"
      class="absolute inset-0 overflow-auto focus-visible:-outline-offset-2"
      tabindex="0"
      :aria-label="documentLabel"
      :aria-busy="viewer.state.status === 'loading'"
      data-autofocus
      @keydown="onKeydown"
    >
      <div ref="pages" class="pdfViewer" />
    </div>

    <!-- Apertura: scheletro del foglio, niente spinner al centro (DESIGN-BRIEF §13.1). -->
    <div
      v-if="viewer.state.status === 'loading'"
      data-testid="viewer-loading"
      class="pointer-events-none absolute inset-0 flex justify-center overflow-hidden px-4 py-4"
      role="status"
    >
      <div class="aspect-sheet h-fit w-full max-w-2xl rounded-control border border-line bg-white shadow-raised motion-safe:animate-pulse" />
      <span class="sr-only">{{ t('viewer.loading') }}</span>
    </div>

    <!-- Documento protetto: la richiesta della password sta al posto del foglio (V.7). -->
    <ViewerPassword
      v-else-if="viewer.state.status === 'password' && viewer.state.password"
      :request="viewer.state.password"
      :name="name"
      @submit="viewer.submitPassword($event)"
      @cancel="$emit('cancel')"
    />

    <div
      v-else-if="viewer.state.status === 'error'"
      class="absolute inset-0 flex items-start justify-center overflow-auto p-4 sm:items-center"
    >
      <div
        data-testid="viewer-error"
        :data-error="viewer.state.errorCode"
        class="w-full max-w-md rounded-panel border border-line bg-surface p-5 text-ink shadow-overlay"
      >
        <div class="flex items-start gap-3">
          <svg class="mt-0.5 h-5 w-5 shrink-0 text-danger-ink" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
          </svg>
          <div class="min-w-0 flex-1">
            <h3 class="text-sm font-semibold text-ink">{{ t('viewer.errorTitle') }}</h3>
            <p data-testid="viewer-error-message" class="mt-1 break-words text-sm text-ink-muted" role="alert">
              {{ viewer.state.error }}
            </p>
          </div>
        </div>
        <div class="mt-4 flex flex-wrap justify-end gap-3">
          <button data-testid="viewer-retry" type="button" class="btn-secondary btn-sm" @click="viewer.retry()">
            {{ t('viewer.retry') }}
          </button>
          <slot name="error-actions" />
        </div>
      </div>
    </div>

    <!-- Strato 5: overlay di PDFix dentro ogni pagina disegnata (VIEWER §8). -->
    <template v-for="slot in overlaySlots" :key="slot.key">
      <Teleport :to="slot.host">
        <component :is="slot.component" v-bind="slot.props" />
      </Teleport>
    </template>
    <template v-for="page in failedPages" :key="`error-${page.number}`">
      <Teleport :to="page.host">
        <p
          data-testid="viewer-page-error"
          class="absolute inset-x-4 top-4 rounded-control border border-danger-line bg-danger-bg px-3 py-2 text-xs text-danger-ink"
        >
          {{ t('viewer.pdfjs.renderingError') }}
        </p>
      </Teleport>
    </template>
  </div>
</template>

<script>
// Obbligatorio: senza il CSS di pdf.js le pagine hanno dimensione zero (VIEWER §17.5).
// Arriva con questo componente, che l'app carica solo all'apertura del visualizzatore.
import 'pdfjs-dist/web/pdf_viewer.css'
</script>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from '../composables/useI18n.js'
import { overlayProps } from './overlays.js'
import ViewerPassword from './ViewerPassword.vue'
import { navigationKey, wheelStepper } from './zoom.js'

const props = defineProps({
  /** Istanza di `useViewer()`: stato e comandi condivisi con la barra. */
  viewer: { type: Object, required: true },
  /** Percorso del documento, già autorizzato dal main. */
  path: { type: String, default: '' },
  /** Nome del file, per la richiesta della password (prima che pdf.js lo conosca). */
  name: { type: String, default: '' },
})

defineEmits(['cancel'])

const { t } = useI18n()
const container = ref(null)
const pages = ref(null)

const documentLabel = computed(() =>
  props.viewer.state.name ? t('viewer.documentLabel', { name: props.viewer.state.name }) : t('viewer.title'),
)

// -------------------------------------------------------------- overlay --

/** Un contenitore per pagina, creato una volta: pdf.js lo toglie a ogni ridisegno, lo si rimette. */
const hosts = new Map()

function hostOf(pageNumber) {
  let host = hosts.get(pageNumber)
  if (!host) {
    host = document.createElement('div')
    host.className = 'pdfix-overlay'
    host.dataset.overlayPage = String(pageNumber)
    hosts.set(pageNumber, host)
  }
  return host
}

watch(
  () => [[...props.viewer.pages.entries()], [...props.viewer.overlays.list]],
  ([entries]) => {
    if (entries.length === 0) hosts.clear()
    for (const [pageNumber, page] of entries) {
      const host = hostOf(pageNumber)
      if (host.parentNode !== page.div) page.div.append(host)
      // Un overlay interattivo prende il puntatore: la selezione del testo si sospende.
      host.classList.toggle('is-interactive', props.viewer.overlays.forPage(pageNumber).some((entry) => entry.interactive))
    }
  },
  { flush: 'sync' },
)

const overlaySlots = computed(() => {
  const slots = []
  for (const [pageNumber, page] of props.viewer.pages) {
    for (const overlay of props.viewer.overlays.forPage(pageNumber)) {
      slots.push({
        key: `${overlay.id}-${pageNumber}`,
        host: hostOf(pageNumber),
        component: overlay.component,
        props: overlayProps(pageNumber, page.viewport),
      })
    }
  }
  return slots
})

const failedPages = computed(() =>
  [...props.viewer.pages]
    .filter(([, page]) => page.error)
    .map(([number]) => ({ number, host: hostOf(number) })),
)

// ------------------------------------------------------------- tastiera --

function onKeydown(event) {
  if (event.target !== container.value) return
  const element = container.value
  const action = navigationKey(event, { horizontalOverflow: element.scrollWidth > element.clientWidth + 1 })
  if (!action) return
  event.preventDefault()
  props.viewer[action]()
}

// Ctrl+rotellina: zoom del documento ancorato al puntatore. Senza
// `preventDefault` Chromium cambierebbe lo zoom dell'interfaccia.
const wheelStep = wheelStepper()

function onWheel(event) {
  if (!event.ctrlKey && !event.metaKey) return
  event.preventDefault()
  const step = wheelStep(event)
  if (step > 0) props.viewer.zoomIn({ origin: [event.clientX, event.clientY] })
  else if (step < 0) props.viewer.zoomOut({ origin: [event.clientX, event.clientY] })
}

// Pannello laterale aperto o chiuso, finestra ridimensionata: gli adattamenti
// («Automatico», «Larghezza pagina», «Pagina intera») si ricalcolano.
let resizeObserver = null
let lastWidth = 0
let lastHeight = 0
let refitFrame = 0

function onResize(entries) {
  const { width, height } = entries[0]?.contentRect ?? {}
  if (!width || (Math.abs(width - lastWidth) < 1 && Math.abs(height - lastHeight) < 1)) return
  const first = lastWidth === 0
  lastWidth = width
  lastHeight = height
  if (first) return
  cancelAnimationFrame(refitFrame)
  refitFrame = requestAnimationFrame(() => props.viewer.refit())
}

// --------------------------------------------------------------- ciclo --

onMounted(() => {
  props.viewer.attach({ container: container.value, viewer: pages.value })
  container.value.addEventListener('wheel', onWheel, { passive: false })
  if (typeof ResizeObserver === 'function') {
    resizeObserver = new ResizeObserver(onResize)
    resizeObserver.observe(container.value)
  }
  if (props.path) props.viewer.open(props.path)
})

watch(
  () => props.path,
  (path, previous) => {
    if (path === previous || !container.value) return
    if (path) props.viewer.open(path)
    else props.viewer.close()
  },
)

/**
 * Sparita la scheda della password o dell'errore, il controllo che aveva il
 * focus non esiste più: senza questo il focus cade sul body, fuori dal
 * dialogo, ed Esc non lo chiude più.
 */
watch(
  () => props.viewer.state.status,
  (status, previous) => {
    if (status === previous || !['password', 'error'].includes(previous) || status === 'password' || status === 'error') return
    const active = globalThis.document?.activeElement
    if (!active || active === globalThis.document.body || !active.isConnected) container.value?.focus({ preventScroll: true })
  },
  { flush: 'post' },
)

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  cancelAnimationFrame(refitFrame)
  container.value?.removeEventListener('wheel', onWheel)
  props.viewer.close()
  hosts.clear()
})
</script>

<style>
/*
 * pdf.js sui token di PDFix: il foglio resta bianco in entrambi i temi (è il
 * documento), il tavolo attorno segue il tema (`--desk`).
 */
.pdfix-viewer {
  --page-margin: 16px auto;
  --page-border: 1px solid rgb(var(--line));
}

.pdfix-viewer .pdfViewer {
  padding-block: 1px 16px;
}

/*
 * Il preflight di Tailwind mette tutto in `border-box`; pdf.js misura la
 * pagina in `content-box`. Senza questa riga il bordo ruba 2 px al foglio:
 * canvas e overlay più stretti del viewport, testo selezionabile spostato
 * rispetto al disegno (contratto dell'overlay, V.14).
 */
.pdfix-viewer .pdfViewer .page {
  box-sizing: content-box;
  box-shadow:
    0 1px 2px 0 rgb(var(--shadow-rgb) / var(--shadow-alpha)),
    0 4px 12px -4px rgb(var(--shadow-rgb) / var(--shadow-alpha));
}

.pdfix-viewer .textLayer ::selection {
  background: rgb(var(--accent) / 0.3);
}

.pdfix-viewer .annotationLayer .linkAnnotation:not(.hasBorder) > a:hover {
  opacity: 1;
  background-color: rgb(var(--accent) / 0.15);
}

.pdfix-viewer .annotationLayer .linkAnnotation > a:focus-visible {
  outline: 2px solid rgb(var(--focus));
  outline-offset: 1px;
}

/*
 * Ricerca (V.10): i colori sono token della carta (`--find-*`), uguali nei due
 * temi perché il foglio resta bianco. Tutte le corrispondenze hanno un fondo
 * ambra e una sottolineatura ≥ 3:1 sul bianco; la corrente un contorno pieno
 * (DESIGN-BRIEF §8.5). Il testo, disegnato nel canvas sotto, resta leggibile.
 */
.pdfix-viewer .textLayer .highlight {
  --highlight-bg-color: rgb(var(--find-match) / 0.35);
  --highlight-selected-bg-color: rgb(var(--find-current) / 0.45);
  box-shadow: inset 0 -2px 0 rgb(var(--find-match-line));
}

.pdfix-viewer .textLayer .highlight.selected {
  box-shadow: none;
  outline: 2px solid rgb(var(--find-current-line));
  outline-offset: 0;
}

/* Strato 5: sopra gli strati di pdf.js, trasparente al puntatore finché un overlay non lo chiede. */
.pdfix-viewer .pdfix-overlay {
  position: absolute;
  inset: 0;
  z-index: 10;
  pointer-events: none;
}

.pdfix-viewer .pdfix-overlay.is-interactive {
  pointer-events: auto;
}
</style>
