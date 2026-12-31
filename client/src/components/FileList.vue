<template>
  <section class="mt-6" data-testid="file-list" :aria-labelledby="titleId">
    <div class="mb-3 flex items-baseline justify-between gap-3">
      <h2 :id="titleId" class="text-sm font-semibold text-ink">
        {{ t('files.title', { count: documents.length }) }}
      </h2>
      <button v-if="documents.length" data-testid="clear-files" type="button" class="btn-text-danger" :disabled="disabled" @click="$emit('clear')">
        {{ t('files.clear') }}
      </button>
    </div>

    <draggable
      :list="documents"
      item-key="id"
      tag="ol"
      handle=".drag-handle"
      ghost-class="opacity-30"
      :animation="reorderAnimation"
      :disabled="disabled"
      class="space-y-2"
      @update:modelValue="$emit('update:documents', $event)"
    >
      <!-- Una riga PDF si apre nel visualizzatore anche con doppio clic o Invio
           sulla riga: per questo è focalizzabile, e il focus vi torna alla chiusura.
           (Il commento sta fuori dallo slot: vuedraggable vuole un solo nodo radice.) -->
      <template #item="{ element, index }">
        <li
          data-testid="file-item"
          class="flex items-center gap-2 rounded-control border border-line bg-surface px-2 py-2.5 shadow-raised transition-shadow hover:shadow-raised-hover sm:gap-3 sm:px-3"
          :tabindex="canView(element) ? 0 : undefined"
          :aria-describedby="canView(element) ? viewHintId : undefined"
          :data-row-id="element.id"
          @keydown="onRowKeydown($event, element, index)"
          @dblclick="onRowDblclick($event, element)"
        >
          <!-- Non un <button>: Sortable parte dal trascinamento nativo, che non
               nasce dai controlli di modulo. Il ruolo resta quello di un pulsante. -->
          <div
            role="button"
            tabindex="0"
            :class="[
              'drag-handle btn-icon h-8 w-8 text-ink-subtle',
              disabled ? 'cursor-not-allowed opacity-50' : 'cursor-grab active:cursor-grabbing',
            ]"
            :aria-disabled="disabled ? 'true' : undefined"
            :data-handle-id="element.id"
            :title="t('files.drag')"
            :aria-label="t('files.reorder', { name: element.name })"
            :aria-describedby="hintId"
            @keydown="onHandleKeydown($event, element, index)"
          >
            <svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4 8h16M4 16h16" />
            </svg>
          </div>

          <div class="hidden h-8 w-8 shrink-0 items-center justify-center rounded-control bg-danger-bg sm:flex" aria-hidden="true">
            <svg class="h-5 w-5 text-danger-ink" fill="currentColor" viewBox="0 0 20 20">
              <path
                fill-rule="evenodd"
                d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z"
                clip-rule="evenodd"
              />
            </svg>
          </div>

          <div class="min-w-0 flex-1">
            <p data-testid="file-name" class="truncate text-sm font-medium text-ink" :title="element.name">
              {{ index + 1 }}. {{ element.name }}
            </p>
            <p class="text-xs text-ink-subtle tabular-nums">{{ formatSize(element.size) }}</p>
          </div>

          <button
            v-if="canView(element)"
            data-testid="view-file"
            type="button"
            class="btn-icon h-8 w-8 text-ink-subtle hover:bg-accent-soft hover:text-accent-ink"
            :title="t('files.view', { name: element.name })"
            :aria-label="t('files.view', { name: element.name })"
            @click="$emit('view', element)"
          >
            <svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z"
              />
              <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </button>

          <button
            data-testid="remove-file"
            type="button"
            class="btn-icon h-8 w-8 text-ink-subtle hover:bg-danger-bg hover:text-danger-ink"
            :title="t('files.remove', { name: element.name })"
            :aria-label="t('files.remove', { name: element.name })"
            :disabled="disabled"
            @click="$emit('remove', element.id)"
          >
            <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </li>
      </template>
    </draggable>

    <p :id="hintId" class="sr-only">{{ t('files.drag') }}</p>
    <p :id="viewHintId" class="sr-only">{{ t('files.viewHint') }}</p>
    <p data-testid="file-list-announcer" class="sr-only" aria-live="polite">{{ announcement }}</p>
  </section>
</template>

<script setup>
import { nextTick, ref, useId } from 'vue'
import draggable from 'vuedraggable'
import { formatSize } from '../lib/format.js'
import { useI18n } from '../composables/useI18n.js'

const props = defineProps({
  documents: { type: Array, required: true },
  /** Il visualizzatore è attivo nelle preferenze: le righe PDF offrono «Visualizza». */
  viewable: { type: Boolean, default: false },
  /** Il motore lavora sull'elenco già inviato: finché non finisce, l'elenco non cambia. */
  disabled: { type: Boolean, default: false },
})

const emit = defineEmits(['update:documents', 'remove', 'clear', 'view'])

const { t } = useI18n()
const titleId = useId()
const hintId = useId()
const viewHintId = useId()

/** Solo i PDF si aprono nel visualizzatore; le immagini no (VIEWER §3.2). */
const isPdf = (element) => element.kind === 'pdf' || /\.pdf$/i.test(element.name ?? '')
const canView = (element) => props.viewable && isPdf(element)

/** Il doppio clic su maniglia o pulsanti resta a loro. */
function onRowDblclick(event, element) {
  if (!canView(element) || event.target.closest('button, [role="button"]')) return
  // Il focus va sulla riga, così il visualizzatore lo riporta lì alla chiusura.
  event.currentTarget.focus()
  emit('view', element)
}
const announcement = ref('')

// SortableJS anima da sé lo scorrimento delle righe: con il movimento ridotto
// le righe devono cambiare posto senza scivolare.
const reorderAnimation = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 150

/** Sposta una riga di una posizione e lo annuncia; il focus resta sulla sua maniglia. */
async function move(element, from, offset) {
  const to = from + offset
  if (props.disabled || to < 0 || to >= props.documents.length) return
  const next = [...props.documents]
  next.splice(to, 0, ...next.splice(from, 1))
  emit('update:documents', next)
  announcement.value = t('files.moved', { name: element.name, position: to + 1, total: next.length })
  await nextTick()
  globalThis.document?.querySelector(`[data-handle-id="${element.id}"]`)?.focus()
}

const OFFSETS = { ArrowUp: -1, ArrowDown: 1 }

/** Sulla maniglia bastano le frecce. */
function onHandleKeydown(event, element, index) {
  const offset = OFFSETS[event.key]
  if (!offset || event.altKey) return
  event.preventDefault()
  event.stopPropagation()
  move(element, index, offset)
}

/** Da qualunque controllo della riga, Alt+freccia; Invio sulla riga stessa la apre. */
function onRowKeydown(event, element, index) {
  if (event.key === 'Enter' && event.target === event.currentTarget && canView(element)) {
    event.preventDefault()
    emit('view', element)
    return
  }
  const offset = OFFSETS[event.key]
  if (!offset || !event.altKey) return
  event.preventDefault()
  move(element, index, offset)
}
</script>
