<template>
  <div class="space-y-2" data-testid="signature-placer">
    <p v-if="!imagePath" data-testid="signature-needs-image" class="text-sm text-ink-muted">
      {{ t('placer.chooseImage') }}
    </p>

    <template v-else>
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-1">
          <button
            type="button"
            data-testid="signature-page-previous"
            class="btn-secondary h-8 w-8 p-0"
            :disabled="page <= 1"
            :title="t('placer.previous')"
            :aria-label="t('placer.previous')"
            @click="goToPage(page - 1)"
          >
            <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
            </svg>
          </button>
          <span data-testid="signature-page-label" class="px-1 text-xs text-ink-muted tabular-nums" aria-live="polite">
            {{ t('placer.pageOf', { page, count: pageCount }) }}
          </span>
          <button
            type="button"
            data-testid="signature-page-next"
            class="btn-secondary h-8 w-8 p-0"
            :disabled="page >= pageCount"
            :title="t('placer.next')"
            :aria-label="t('placer.next')"
            @click="goToPage(page + 1)"
          >
            <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
            </svg>
          </button>
        </div>
        <span data-testid="signature-size" class="text-xs text-ink-muted tabular-nums">
          {{ Math.round(modelValue.width * 100) }}%
        </span>
      </div>

      <!-- Il foglio resta bianco in entrambi i temi: è la carta. -->
      <div
        ref="stage"
        data-testid="signature-stage"
        class="relative mx-auto h-sheet w-auto max-w-full select-none overflow-hidden rounded-control border border-line-strong bg-white"
        :style="{ aspectRatio: `${pageAspect}` }"
      >
        <img
          v-if="pageImage"
          data-testid="signature-page-image"
          :src="pageImage"
          alt=""
          class="absolute inset-0 h-full w-full object-contain"
          draggable="false"
        />
        <p
          v-else
          data-testid="signature-page-fallback"
          class="absolute inset-0 flex items-center justify-center px-4 text-center text-xs text-slate-600"
        >
          {{ loading ? t('placer.loading') : previewError }}
        </p>

        <div
          data-testid="signature-overlay"
          tabindex="0"
          role="application"
          :aria-label="t('placer.hint')"
          class="absolute cursor-move rounded border border-accent-line/70 bg-accent-line/5 focus-visible:-outline-offset-2"
          :style="overlayStyle"
          @pointerdown="startDrag"
          @keydown="onKeydown"
        >
          <img :src="signatureUrl" alt="" class="pointer-events-none h-full w-full object-fill" draggable="false" />
          <!-- Area di presa di 24 px attorno a un punto di 12: abbastanza grande
               da prendere, abbastanza piccola da non coprire la firma. -->
          <span
            data-testid="signature-resize"
            class="absolute -bottom-3 -right-3 flex h-6 w-6 cursor-se-resize items-center justify-center"
            aria-hidden="true"
            @pointerdown.stop="startResize"
          >
            <span class="h-3 w-3 rounded-full border-2 border-white bg-accent shadow-raised"></span>
          </span>
        </div>
      </div>

      <p data-testid="signature-announcer" class="sr-only" aria-live="polite">{{ announcement }}</p>
    </template>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useBridge } from '../composables/useBridge.js'
import { useI18n } from '../composables/useI18n.js'
import { imageRatio, openDocument } from '../lib/preview.js'
import { engineErrorMessage, isFailure } from '../lib/errors.js'

const props = defineProps({
  // { page, x, y, width }: frazioni della pagina, origine in alto a sinistra.
  modelValue: { type: Object, required: true },
  documentPath: { type: String, default: '' },
  imagePath: { type: String, default: '' },
})

const emit = defineEmits(['update:modelValue'])

const { t } = useI18n()
const bridge = useBridge()

/** Larghezza minima della firma: sotto, il riquadro non si prende più. */
const MIN_WIDTH = 0.03

const stage = ref(null)
const pageImage = ref('')
const pageAspect = ref(210 / 297)
const pageCount = ref(1)
const loading = ref(false)
const previewError = ref('')
const signatureUrl = ref('')
const signatureRatio = ref(0.4)

let document = null
let objectUrl = null

const page = computed(() => props.modelValue?.page ?? 1)

/**
 * Altezza della firma in frazione dell'altezza della pagina.
 *
 * La larghezza è una frazione della larghezza del foglio; l'altezza in punti
 * discende dal rapporto dell'immagine, e per tornare a essere una frazione va
 * divisa per l'altezza del foglio — cioè moltiplicata per il suo rapporto.
 * Senza questo passaggio la firma comparirebbe stirata in verticale.
 */
const heightFraction = computed(() => heightOf(props.modelValue))

const overlayStyle = computed(() => ({
  left: `${props.modelValue.x * 100}%`,
  top: `${props.modelValue.y * 100}%`,
  width: `${props.modelValue.width * 100}%`,
  height: `${heightFraction.value * 100}%`,
}))

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

/** Altezza in frazione di pagina di un piazzamento qualsiasi. */
const heightOf = (placement) => placement.width * signatureRatio.value * pageAspect.value

/**
 * Applica una modifica al piazzamento, in una sola emissione.
 *
 * Le proprietà arrivano dal padre e si aggiornano al ciclo successivo: due
 * emissioni nello stesso gesto — prima la larghezza, poi la posizione — si
 * calcolerebbero entrambe sul valore vecchio, e la seconda cancellerebbe la
 * prima. Qui si compone il valore completo e lo si riporta dentro il foglio.
 */
function update(patch) {
  const next = { ...props.modelValue, ...patch }
  next.width = clamp(next.width, MIN_WIDTH, 1)
  next.x = clamp(next.x, 0, 1 - next.width)
  next.y = clamp(next.y, 0, Math.max(0, 1 - heightOf(next)))
  emit('update:modelValue', next)
  return next
}

function goToPage(number) {
  const target = clamp(number, 1, pageCount.value)
  update({ page: target })
  renderPage(target)
}

// --------------------------------------------------------- trascinamento ----

function stageRect() {
  return stage.value?.getBoundingClientRect() ?? { width: 1, height: 1, left: 0, top: 0 }
}

function startDrag(event) {
  const rect = stageRect()
  const origin = { x: props.modelValue.x, y: props.modelValue.y, pointerX: event.clientX, pointerY: event.clientY }
  event.currentTarget.focus?.()

  const onMove = (move) => {
    update({
      x: origin.x + (move.clientX - origin.pointerX) / rect.width,
      y: origin.y + (move.clientY - origin.pointerY) / rect.height,
    })
  }
  listenWhileDragging(onMove)
}

function startResize(event) {
  const rect = stageRect()
  const left = rect.left + props.modelValue.x * rect.width

  // Ingrandendo, il riquadro può sbordare: `update` lo riporta dentro insieme
  // alla nuova larghezza, in un colpo solo.
  const onMove = (move) => update({ width: (move.clientX - left) / rect.width })
  listenWhileDragging(onMove)
}

/** Ascolta il puntatore fino al rilascio, ovunque finisca. */
function listenWhileDragging(onMove) {
  const stop = () => {
    globalThis.removeEventListener('pointermove', onMove)
    globalThis.removeEventListener('pointerup', stop)
    globalThis.removeEventListener('pointercancel', stop)
  }
  globalThis.addEventListener('pointermove', onMove)
  globalThis.addEventListener('pointerup', stop)
  globalThis.addEventListener('pointercancel', stop)
}

/** Passi da tastiera, in frazioni della pagina; con Maiusc dieci volte tanto. */
const MOVE_STEP = 0.005
const RESIZE_STEP = 0.01

const DIRECTIONS = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

/** Ridimensionamento: + e − oppure Alt con le frecce (destra e su allargano). */
function resizeDirection(event) {
  if (event.key === '+' || event.key === '=') return 1
  if (event.key === '-' || event.key === '_') return -1
  if (!event.altKey) return 0
  if (event.key === 'ArrowRight' || event.key === 'ArrowUp') return 1
  if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') return -1
  return 0
}

/** Ultimo stato annunciato a chi usa un lettore di schermo. */
const announcement = ref('')

function announce(placement) {
  announcement.value = t('placer.status', {
    x: Math.round(placement.x * 100),
    y: Math.round(placement.y * 100),
    width: Math.round(placement.width * 100),
  })
}

function onKeydown(event) {
  const factor = event.shiftKey ? 10 : 1
  const grow = resizeDirection(event)
  const direction = DIRECTIONS[event.key]
  if (!grow && !direction) return
  event.preventDefault()
  const next = grow
    ? update({ width: props.modelValue.width + grow * RESIZE_STEP * factor })
    : update({
        x: props.modelValue.x + direction[0] * MOVE_STEP * factor,
        y: props.modelValue.y + direction[1] * MOVE_STEP * factor,
      })
  announce(next)
}

// ------------------------------------------------------------- anteprima ----

async function renderPage(number) {
  if (!document) return
  try {
    const rendered = await document.renderPage(number, 900)
    pageAspect.value = rendered.width / rendered.height
    pageImage.value = rendered.url
  } catch {
    pageImage.value = ''
    previewError.value = t('placer.failed')
  }
}

async function loadDocument() {
  pageImage.value = ''
  previewError.value = ''
  if (!props.documentPath) return

  loading.value = true
  try {
    const bytes = await bridge.readFileBytes(props.documentPath)
    // Il main rifiuta con la busta d'errore (file troppo grande, non
    // autorizzato): il motivo, tradotto, è più utile del messaggio generico.
    if (isFailure(bytes)) {
      previewError.value = engineErrorMessage(bytes, t, t('placer.failed'))
      return
    }
    document = await openDocument(bytes)
    pageCount.value = document.pageCount
    if (props.modelValue.page > pageCount.value) update({ page: pageCount.value })
    await renderPage(Math.min(props.modelValue.page, pageCount.value))
  } catch {
    // L'anteprima è un aiuto, non una condizione: senza, il foglio resta un
    // rettangolo in scala e la firma si colloca comunque. Il testo di pdf.js
    // è inglese e tecnico: si mostra il messaggio dell'interfaccia.
    previewError.value = t('placer.failed')
  } finally {
    loading.value = false
  }
}

async function loadSignature() {
  if (objectUrl) URL.revokeObjectURL(objectUrl)
  objectUrl = null
  signatureUrl.value = ''
  if (!props.imagePath) return

  try {
    const bytes = await bridge.readFileBytes(props.imagePath)
    if (!bytes || isFailure(bytes)) return
    objectUrl = URL.createObjectURL(new Blob([bytes]))
    signatureUrl.value = objectUrl
    signatureRatio.value = await imageRatio(objectUrl)
  } catch {
    signatureUrl.value = ''
  }
}

watch(() => props.documentPath, loadDocument, { immediate: true })
watch(() => props.imagePath, loadSignature, { immediate: true })

// Il riquadro predefinito è pensato per una firma larga e bassa: appena si
// conoscono le proporzioni vere dell'immagine e del foglio, la posizione viene
// riportata dentro la pagina, altrimenti una firma quadrata partirebbe con
// mezzo tratto fuori dal bordo.
watch([signatureRatio, pageAspect], () => update({}))

onBeforeUnmount(() => {
  if (objectUrl) URL.revokeObjectURL(objectUrl)
  document?.destroy?.()
})
</script>
