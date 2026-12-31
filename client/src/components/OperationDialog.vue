<template>
  <BaseDialog
    :open="Boolean(operation)"
    testid="operation-dialog"
    :labelledby="titleId"
    :describedby="descriptionId"
    :width="hasPlacement ? '2xl' : 'lg'"
    @close="$emit('close')"
  >
    <header class="border-b border-line px-4 py-3 sm:px-6 sm:py-4">
      <h2 :id="titleId" class="text-lg font-semibold text-ink">{{ operationLabel }}</h2>
      <p :id="descriptionId" class="mt-1 text-sm text-ink-muted">{{ operationDescription }}</p>
    </header>

    <div data-dialog-body class="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
      <p v-if="inspecting" data-testid="operation-inspecting" role="status" class="text-sm text-ink-muted">
        {{ t('operation.inspecting') }}
      </p>
      <p
        v-else-if="inspectError"
        data-testid="operation-inspect-error"
        role="alert"
        class="text-sm text-danger-ink"
      >
        {{ inspectError }}
      </p>

      <div v-for="param in visibleParams" :key="param.key" class="space-y-1">
        <label
          v-if="param.type !== 'boolean'"
          class="block text-sm font-medium text-ink"
          :for="fieldId(param)"
        >
          {{ paramLabel(param) }}
        </label>

        <input
          v-if="param.type === 'text' || param.type === 'password'"
          :id="fieldId(param)"
          :data-testid="`param-${param.key}`"
          :type="param.type"
          :autocomplete="param.type === 'password' ? 'new-password' : undefined"
          :class="['field', param.type === 'password' ? 'w-full sm:w-80' : 'w-full']"
          :placeholder="param.placeholder"
          :value="values[param.key]"
          :aria-describedby="describedBy(param)"
          :aria-invalid="problems[param.key] ? 'true' : undefined"
          @input="update(param, $event.target.value)"
        />

        <textarea
          v-else-if="param.type === 'textarea'"
          :id="fieldId(param)"
          :data-testid="`param-${param.key}`"
          rows="5"
          class="field w-full font-mono"
          :placeholder="param.placeholder"
          :value="values[param.key]"
          :aria-describedby="describedBy(param)"
          :aria-invalid="problems[param.key] ? 'true' : undefined"
          @input="update(param, $event.target.value)"
        ></textarea>

        <input
          v-else-if="param.type === 'number'"
          :id="fieldId(param)"
          :data-testid="`param-${param.key}`"
          type="number"
          class="field w-40 tabular-nums"
          :min="param.min"
          :max="param.max"
          :step="param.step"
          :value="values[param.key]"
          :aria-describedby="describedBy(param)"
          :aria-invalid="problems[param.key] ? 'true' : undefined"
          @input="update(param, $event.target.value === '' ? '' : Number($event.target.value))"
        />

        <select
          v-else-if="param.type === 'choice'"
          :id="fieldId(param)"
          :data-testid="`param-${param.key}`"
          class="field w-full sm:w-64"
          :value="values[param.key]"
          :aria-describedby="describedBy(param)"
          :aria-invalid="problems[param.key] ? 'true' : undefined"
          @change="update(param, parseChoice(param, $event.target.value))"
        >
          <option v-for="option in param.options" :key="String(option.value)" :value="option.value">
            {{ optionLabel(param, option) }}
          </option>
        </select>

        <div v-else-if="param.type === 'file'" class="flex min-w-0 items-center gap-3">
          <button
            :id="fieldId(param)"
            :data-testid="`param-${param.key}`"
            type="button"
            class="btn-secondary btn-sm"
            :aria-describedby="`${fieldId(param)}-value ${describedBy(param) ?? ''}`.trim()"
            @click="pickFile(param)"
          >
            {{ t('operation.browse') }}
          </button>
          <span
            :id="`${fieldId(param)}-value`"
            :data-testid="`param-${param.key}-value`"
            class="min-w-0 truncate text-sm text-ink-muted"
          >
            {{ fileName(values[param.key]) || t('operation.noFile') }}
          </span>
        </div>

        <SignaturePlacer
          v-else-if="param.type === 'placement'"
          :id="fieldId(param)"
          :data-testid="`param-${param.key}`"
          :model-value="values[param.key]"
          :document-path="files[0] ?? ''"
          :image-path="values.image ?? ''"
          @update:model-value="update(param, $event)"
        />

        <label v-else-if="param.type === 'boolean'" class="flex cursor-pointer items-start gap-3 py-0.5">
          <input
            :id="fieldId(param)"
            :data-testid="`param-${param.key}`"
            type="checkbox"
            class="checkbox mt-0.5"
            :checked="values[param.key]"
            :aria-describedby="describedBy(param)"
            @change="update(param, $event.target.checked)"
          />
          <span class="flex-1">
            <span class="block text-sm font-medium text-ink">{{ paramLabel(param) }}</span>
            <span v-if="param.help" :id="helpIdOf(param)" class="mt-0.5 block text-xs text-ink-muted">
              {{ paramHelp(param) }}
            </span>
          </span>
        </label>

        <p v-if="param.help && param.type !== 'boolean'" :id="helpIdOf(param)" class="text-xs text-ink-muted">
          {{ paramHelp(param) }}
        </p>
        <p
          v-if="problems[param.key]"
          :id="`${fieldId(param)}-error`"
          :data-testid="`param-${param.key}-error`"
          class="text-xs text-danger-ink"
        >
          {{ problems[param.key] }}
        </p>
      </div>
    </div>

    <footer class="flex flex-wrap justify-end gap-3 border-t border-line px-4 py-3 sm:px-6 sm:py-4">
      <button data-testid="operation-cancel" type="button" class="btn-secondary" @click="$emit('close')">
        {{ t('operation.cancel') }}
      </button>
      <button
        data-testid="operation-confirm"
        type="button"
        class="btn-primary px-5"
        :disabled="inspecting || Boolean(inspectError)"
        @click="confirm"
      >
        {{ operationLabel }}
      </button>
    </footer>
  </BaseDialog>
</template>

<script setup>
import { computed, nextTick, ref, toRaw, useId, watch } from 'vue'
import BaseDialog from './BaseDialog.vue'
import SignaturePlacer from './SignaturePlacer.vue'
import { defaultsOf, isParamVisible, paramProblem } from '../lib/params.js'
import { engineErrorMessage } from '../lib/errors.js'
import { useBridge } from '../composables/useBridge.js'
import { useI18n } from '../composables/useI18n.js'

const props = defineProps({
  operation: { type: Object, default: null },
  // Servono alle operazioni i cui parametri dipendono dal documento scelto.
  files: { type: Array, default: () => [] },
})

const emit = defineEmits(['close', 'confirm'])

const { t } = useI18n()
const bridge = useBridge()

const titleId = useId()
const descriptionId = useId()
// Le chiavi dei campi letti dal documento contengono caratteri come «:»:
// l'identificativo usa la posizione, non la chiave.
const fieldId = (param) => `${titleId}-param-${allParams.value.indexOf(param)}`
/** Il testo d'aiuto, se c'è, descrive il campo. */
const helpIdOf = (param) => (param.help ? `${fieldId(param)}-help` : undefined)

/** Aiuto ed errore descrivono il campo agli strumenti assistivi. */
const describedBy = (param) =>
  [helpIdOf(param), problems.value[param.key] && `${fieldId(param)}-error`].filter(Boolean).join(' ') || undefined

const operationLabel = computed(() =>
  props.operation ? t(`operations.${props.operation.name}.label`, props.operation.label) : '',
)
const operationDescription = computed(() =>
  props.operation ? t(`operations.${props.operation.name}.description`, props.operation.description) : '',
)

/**
 * I parametri condivisi fra più operazioni (la selezione di pagine) hanno una
 * chiave generica; quelli specifici una chiave con il nome dell'operazione.
 */
const paramLabel = (param) =>
  t(`params.${props.operation?.name}.${param.key}.label`, t(`params.${param.key}.label`, param.label))
const paramHelp = (param) =>
  t(`params.${props.operation?.name}.${param.key}.help`, t(`params.${param.key}.help`, param.help))

/** Anche le voci di un elenco a discesa sono testo dell'interfaccia: si traducono. */
const optionLabel = (param, option) =>
  t(
    `params.${props.operation?.name}.${param.key}.options.${option.value}`,
    t(`params.${param.key}.options.${option.value}`, option.label),
  )

const values = ref({})

/** Parametri che non stanno nel catalogo perché dipendono dal documento. */
const dynamicParams = ref([])
const inspecting = ref(false)
const inspectError = ref('')
/** I campi già cambiati dalla persona: ciò che si legge dal documento non li tocca. */
let edited = new Set()
/** Gli errori compaiono alla prima conferma, poi seguono la correzione. */
const checked = ref(false)

// Ogni apertura riparte dai valori predefiniti dichiarati nel catalogo: un
// intervallo di pagine scritto per un altro documento non deve sopravvivere.
// Se l'operazione lo dichiara, ai parametri fissi si aggiungono quelli letti
// dal documento — i campi di un modulo, per esempio — o li sostituiscono, quando
// il documento ha già un valore.
watch(
  () => props.operation,
  async (operation, _previous, onCleanup) => {
    // Una lettura cominciata in un'apertura precedente non parla di questo documento.
    let current = true
    onCleanup(() => { current = false })
    inspecting.value = false
    values.value = defaultsOf(operation?.params)
    dynamicParams.value = []
    inspectError.value = ''
    checked.value = false
    edited = new Set()
    if (!operation?.inspect) return

    inspecting.value = true
    try {
      const result = await bridge.inspect({ operation: operation.name, files: [...props.files] })
      if (!current) return
      if (result?.ok) {
        dynamicParams.value = result.params ?? []
        values.value = { ...values.value, ...defaultsOf(dynamicParams.value.filter((param) => !edited.has(param.key))) }
      } else {
        inspectError.value = engineErrorMessage(result, t, t('operation.inspectFailed'))
      }
    } catch {
      if (current) inspectError.value = t('operation.inspectFailed')
    } finally {
      if (current) inspecting.value = false
    }
  },
  { immediate: true },
)

const allParams = computed(() => {
  const read = new Set(dynamicParams.value.map((param) => param.key))
  return [...(props.operation?.params ?? []).filter((param) => !read.has(param.key)), ...dynamicParams.value]
})

/** L'anteprima di una pagina vuole più larghezza del resto dei parametri. */
const hasPlacement = computed(() => allParams.value.some((param) => param.type === 'placement'))

const visibleParams = computed(() =>
  allParams.value.filter((param) => isParamVisible(param, values.value)),
)

/** Messaggio d'errore di ogni campo che non va, per chiave. */
const problems = computed(() => {
  if (!checked.value) return {}
  const found = visibleParams.value.map((param) => [param, paramProblem(param, values.value[param.key])])
  return Object.fromEntries(
    found
      .filter(([, problem]) => problem)
      .map(([param, { code, params }]) => {
        const names = { operation: props.operation.name, param: param.key, paramLabel: param.label }
        return [param.key, engineErrorMessage({ code, params: { ...names, ...params } }, t)]
      }),
  )
})

async function confirm() {
  checked.value = true
  const wrong = visibleParams.value.find((param) => problems.value[param.key])
  if (!wrong) {
    emit('confirm', plainValues())
    return
  }
  await nextTick()
  globalThis.document.getElementById(fieldId(wrong))?.focus()
}

/** Solo il nome del file scelto: il percorso intero non entra nella finestra. */
const fileName = (filePath) => (filePath ? String(filePath).split(/[\\/]/).pop() : '')

async function pickFile(param) {
  // L'elenco delle estensioni arriva da un descrittore reattivo: oltre il
  // confine IPC può viaggiare solo un array semplice, non il proxy di Vue.
  const chosen = await bridge.chooseFile([...(param.accept ?? [])])
  if (chosen) update(param, chosen)
}

function update(param, value) {
  edited.add(param.key)
  values.value = { ...values.value, [param.key]: value }
}

/**
 * Valori pronti per il confine IPC.
 *
 * Oltre quel confine passa solo un oggetto semplice, e la reattività di Vue
 * avvolge anche gli oggetti annidati: il piazzamento della firma arriverebbe
 * come proxy e la chiamata fallirebbe con «An object could not be cloned».
 * `toRaw` scopre un solo livello, quindi la copia è profonda.
 */
function plainValues() {
  return JSON.parse(JSON.stringify(toRaw(values.value)))
}

/** Il valore di un `<select>` è sempre testo: qui torna del tipo dichiarato. */
function parseChoice(param, rawValue) {
  const match = param.options.find((option) => String(option.value) === rawValue)
  return match ? match.value : rawValue
}
</script>
