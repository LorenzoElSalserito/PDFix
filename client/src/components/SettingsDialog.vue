<template>
  <BaseDialog
    :open="open"
    testid="settings-dialog"
    :labelledby="titleId"
    width="2xl"
    @close="$emit('close')"
  >
    <header class="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-6 sm:py-4">
      <h2 :id="titleId" class="text-lg font-semibold text-ink">{{ t('settings.title') }}</h2>
      <button
        data-testid="settings-close"
        type="button"
        class="btn-icon -mr-2"
        :title="t('settings.close')"
        :aria-label="t('settings.close')"
        @click="$emit('close')"
      >
        <svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </header>

    <div v-if="draft" data-dialog-body class="min-h-0 flex-1 space-y-8 overflow-y-auto px-4 py-5 sm:px-6">
      <section
        v-for="section in valueSections"
        :key="section.id"
        class="space-y-4"
        :aria-labelledby="`${titleId}-${section.id}`"
      >
        <h3 :id="`${titleId}-${section.id}`" class="section-title">
          {{ t(`sections.${section.id}`, section.label) }}
        </h3>

        <div v-for="field in fieldsOf(section.id)" :key="field.key" :class="['space-y-1.5', isDisabled(field) ? 'opacity-50' : '']">
          <label v-if="field.type === 'boolean'" class="flex cursor-pointer items-start gap-3">
            <input
              :id="fieldId(field)"
              :data-testid="`field-${field.key}`"
              type="checkbox"
              class="checkbox mt-0.5"
              :checked="draft[field.key]"
              :disabled="isDisabled(field)"
              :aria-describedby="field.help ? `${fieldId(field)}-help` : undefined"
              @change="updateField(field, $event.target.checked)"
            />
            <span class="flex-1">
              <span class="block text-sm font-medium text-ink">{{ fieldLabel(field) }}</span>
              <span v-if="field.help" :id="`${fieldId(field)}-help`" class="mt-0.5 block text-xs text-ink-muted">
                {{ fieldHelp(field) }}
              </span>
            </span>
          </label>

          <template v-else>
            <label :for="fieldId(field)" class="block text-sm font-medium text-ink">{{ fieldLabel(field) }}</label>
            <p v-if="field.help" :id="`${fieldId(field)}-help`" class="text-xs text-ink-muted">
              {{ fieldHelp(field) }}
            </p>

            <div v-if="field.type === 'number'" class="flex flex-wrap items-center gap-2 sm:gap-3">
              <input
                :id="fieldId(field)"
                :data-testid="`field-${field.key}`"
                type="number"
                class="field w-36 tabular-nums"
                :min="field.min"
                :max="field.max"
                :step="field.step"
                :disabled="isDisabled(field)"
                :value="draft[field.key]"
                :aria-describedby="describedBy(field)"
                @input="updateField(field, Number($event.target.value))"
              />
              <span :id="`${fieldId(field)}-range`" class="text-xs text-ink-muted tabular-nums">
                {{ t('settings.range', { unit: field.unit ?? '', min: field.min, max: field.max }) }}
              </span>
            </div>

            <select
              v-else-if="field.type === 'choice'"
              :id="fieldId(field)"
              :data-testid="`field-${field.key}`"
              class="field w-full sm:w-56"
              :disabled="isDisabled(field)"
              :value="draft[field.key]"
              :aria-describedby="describedBy(field)"
              @change="updateField(field, parseChoice(field, $event.target.value))"
            >
              <option v-for="option in field.options" :key="String(option.value)" :value="option.value">
                {{ optionLabel(field, option) }}
              </option>
            </select>
          </template>
        </div>
      </section>

      <section class="space-y-3" :aria-labelledby="`${titleId}-features`">
        <h3 :id="`${titleId}-features`" class="section-title">{{ t('settings.features') }}</h3>
        <label v-for="feature in features" :key="feature.name" class="flex cursor-pointer items-start gap-3">
          <input
            :data-testid="`feature-${feature.name}`"
            type="checkbox"
            class="checkbox mt-0.5"
            :checked="draft.features[feature.name] !== false"
            @change="updateFeature(feature, $event.target.checked)"
          />
          <span class="flex-1">
            <span class="block text-sm font-medium text-ink">
              {{ t(`${featureKey(feature)}.label`, feature.label) }}
            </span>
            <span class="mt-0.5 block text-xs text-ink-muted">
              {{ t(`${featureKey(feature)}.description`, feature.description) }}
            </span>
          </span>
        </label>
      </section>

      <AssistantsSection
        v-model:access="draft.assistantAccess"
        v-model:folders="draft.assistantFolders"
      />

      <section
        class="space-y-3 rounded-control border border-line bg-surface-sunken p-4"
        :aria-labelledby="`${titleId}-engine`"
      >
        <h3 :id="`${titleId}-engine`" class="section-title">{{ t('settings.engine') }}</h3>
        <p class="text-sm text-ink-muted">
          {{ t('settings.engineLimit') }}
          <span data-testid="settings-effective-memory" class="font-medium text-ink tabular-nums">
            {{ formatMemory(effectiveMemoryLimitMb) }}
          </span>
        </p>
        <div class="flex flex-wrap items-center gap-3">
          <button data-testid="diagnostics-run" type="button" class="btn-secondary btn-sm" @click="$emit('diagnose')">
            {{ t('settings.measure') }}
          </button>
          <span
            v-if="diagnostics"
            data-testid="diagnostics-heap"
            role="status"
            class="text-sm text-ink tabular-nums"
          >
            {{ t('settings.diagnostics', { heap: diagnostics.heapLimitMb, memory: diagnostics.totalMemoryMb }) }}
          </span>
        </div>
      </section>
    </div>

    <footer class="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 sm:px-6 sm:py-4">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span role="status" class="text-sm text-ink-muted empty:hidden">{{ beforeReset ? t('settings.resetDone') : '' }}</span>
        <!-- Un solo pulsante che cambia compito: il focus resta dov'è. -->
        <button
          :data-testid="beforeReset ? 'settings-undo-reset' : 'settings-reset'"
          type="button"
          :class="beforeReset ? 'btn-text' : 'btn-text-danger'"
          @click="beforeReset ? undoReset() : reset()"
        >
          {{ beforeReset ? t('settings.undoReset') : t('settings.reset') }}
        </button>
      </div>
      <div class="ml-auto flex gap-3">
        <button type="button" class="btn-secondary" @click="$emit('close')">
          {{ t('settings.cancel') }}
        </button>
        <button data-testid="settings-save" type="button" class="btn-primary px-5" @click="$emit('save', serializedDraft())">
          {{ t('settings.save') }}
        </button>
      </div>
    </footer>
  </BaseDialog>
</template>

<script setup>
import { computed, ref, useId, watch } from 'vue'
import AssistantsSection from './AssistantsSection.vue'
import BaseDialog from './BaseDialog.vue'
import { formatMemory } from '../lib/format.js'
import { useI18n } from '../composables/useI18n.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  values: { type: Object, default: null },
  fields: { type: Array, default: () => [] },
  sections: { type: Array, default: () => [] },
  features: { type: Array, default: () => [] },
  effectiveMemoryLimitMb: { type: Number, default: null },
  diagnostics: { type: Object, default: null },
})

const emit = defineEmits(['close', 'save', 'reset', 'restore', 'diagnose'])

const { t } = useI18n()

const titleId = useId()
const fieldId = (field) => `${titleId}-${field.key}`
/** Aiuto e intervallo ammesso descrivono il campo agli strumenti assistivi. */
const describedBy = (field) =>
  [field.help && `${fieldId(field)}-help`, field.type === 'number' && `${fieldId(field)}-range`]
    .filter(Boolean)
    .join(' ') || undefined

// Le etichette dei campi arrivano dal processo principale: la traduzione le
// sostituisce per chiave, con il testo originale come riserva.
const fieldLabel = (field) => t(`settingsFields.${field.key}.label`, field.label)
const fieldHelp = (field) => t(`settingsFields.${field.key}.help`, field.help)
// Le funzionalità dell'app (il visualizzatore) non sono operazioni del catalogo.
const featureKey = (feature) => (feature.kind === 'app' ? `features.${feature.name}` : `operations.${feature.name}`)
const optionLabel = (field, option) =>
  field.key === 'theme' ? t(`themes.${option.value}`, option.label) : option.label

// Si lavora su una copia: annullare deve lasciare le preferenze intatte.
const draft = ref(null)

watch(
  () => [props.open, props.values],
  () => {
    if (props.open && props.values) draft.value = clone(props.values)
  },
  { immediate: true },
)

/** Preferenze di prima del ripristino, finché la finestra resta aperta. */
const beforeReset = ref(null)
watch(() => props.open, () => (beforeReset.value = null))

function reset() {
  beforeReset.value = clone(props.values)
  emit('reset')
}

function undoReset() {
  // Una copia semplice: un oggetto reattivo non passa al processo principale.
  emit('restore', clone(beforeReset.value))
  beforeReset.value = null
}

const fieldsOf = (sectionId) => props.fields.filter((field) => field.section === sectionId)

// Le sezioni senza campi (per esempio "Funzionalità") sono rese a parte.
const valueSections = computed(() => props.sections.filter((section) => fieldsOf(section.id).length > 0))

/**
 * Aggiorna la copia di lavoro. Sostituire l'oggetto rende esplicito il cambio
 * di stato e garantisce il ridisegno dei campi che dipendono da altri campi.
 */
function updateField(field, value) {
  draft.value = { ...draft.value, [field.key]: value }
}

function updateFeature(feature, enabled) {
  draft.value = { ...draft.value, features: { ...draft.value.features, [feature.name]: enabled } }
}

/** Il valore di un `<select>` è sempre testo: qui torna del tipo dichiarato. */
function parseChoice(field, rawValue) {
  const match = field.options.find((option) => String(option.value) === rawValue)
  return match ? match.value : rawValue
}

function isDisabled(field) {
  const rule = field.disabledWhen
  return Boolean(rule && draft.value?.[rule.key] === rule.equals)
}

// Le preferenze sono per definizione serializzabili: la copia via JSON evita
// di inviare oltre il confine IPC il proxy reattivo di Vue.
function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function serializedDraft() {
  return clone(draft.value)
}
</script>
