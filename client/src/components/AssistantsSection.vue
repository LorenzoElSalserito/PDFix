<template>
  <section class="space-y-4" :aria-labelledby="`${id}-title`">
    <div class="space-y-1.5">
      <h3 :id="`${id}-title`" class="section-title">{{ t('assistants.title') }}</h3>
      <p class="text-xs text-ink-muted">{{ t('assistants.intro') }}</p>
    </div>

    <div class="space-y-1.5">
      <label :for="`${id}-access`" class="block text-sm font-medium text-ink">{{ t('assistants.access') }}</label>
      <select
        :id="`${id}-access`"
        data-testid="assistants-access"
        class="field w-full sm:w-80"
        :value="access"
        :aria-describedby="`${id}-access-help`"
        @change="$emit('update:access', $event.target.value)"
      >
        <option v-for="value in ['off', 'read', 'write']" :key="value" :value="value">{{ t(`assistants.${value}`) }}</option>
      </select>
      <p :id="`${id}-access-help`" class="text-xs text-ink-muted">{{ t(`assistants.${access}Help`) }}</p>
    </div>

    <template v-if="access !== 'off'">
      <div class="space-y-1.5" role="group" :aria-labelledby="`${id}-folders`">
        <h4 :id="`${id}-folders`" class="text-sm font-medium text-ink">{{ t('assistants.folders') }}</h4>
        <p class="text-xs text-ink-muted">{{ t('assistants.foldersHelp') }}</p>
        <ul v-if="folders.length" class="divide-y divide-line rounded-control border border-line">
          <li v-for="folder in folders" :key="folder" class="flex items-center gap-2 py-1 pl-3 pr-1">
            <span data-testid="assistants-folder" class="min-w-0 flex-1 truncate text-sm text-ink" :title="folder">{{ folder }}</span>
            <button
              type="button"
              class="btn-icon h-8 w-8"
              :title="t('assistants.removeFolder', { folder })"
              :aria-label="t('assistants.removeFolder', { folder })"
              @click="removeFolder(folder)"
            >
              <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </li>
        </ul>
        <p v-else data-testid="assistants-no-folder" class="text-sm text-warn-ink">{{ t('assistants.noFolder') }}</p>
        <button ref="addButton" data-testid="assistants-add-folder" type="button" class="btn-secondary btn-sm" @click="addFolder">
          {{ t('assistants.addFolder') }}
        </button>
      </div>

      <p v-if="launchProblem" role="alert" class="text-sm text-danger-ink">{{ t(launchProblem) }}</p>
      <template v-else-if="launch">
        <div class="space-y-1.5">
          <label :for="`${id}-format`" class="block text-sm font-medium text-ink">{{ t('assistants.app') }}</label>
          <select
            :id="`${id}-format`"
            v-model="format"
            data-testid="assistants-format"
            class="field w-full sm:w-80"
            :aria-describedby="`${id}-format-help`"
          >
            <option v-for="value in ASSISTANT_FORMATS" :key="value" :value="value">{{ t(`assistants.format.${value}`) }}</option>
          </select>
          <p :id="`${id}-format-help`" class="text-xs text-ink-muted">{{ t(`assistants.formatHelp.${format}`) }}</p>
        </div>
        <!-- Raggiungibile da tastiera: una configurazione lunga scorre. -->
        <pre
          data-testid="assistants-config"
          class="max-h-48 overflow-auto rounded-control border border-line bg-surface-sunken p-3 font-mono text-xs text-ink"
          role="region"
          tabindex="0"
          :aria-label="t('assistants.config')"
        >{{ config }}</pre>
        <button data-testid="assistants-copy" type="button" class="btn-secondary btn-sm" @click="copy">
          <span aria-live="polite">{{ copied ? t('assistants.copied') : t('assistants.copy') }}</span>
        </button>
      </template>
      <p class="text-xs text-ink-muted">{{ t('assistants.notice') }}</p>
    </template>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'
import { ASSISTANT_FORMATS, assistantConfig } from '../lib/assistantConfig.js'
import { useBridge } from '../composables/useBridge.js'
import { useI18n } from '../composables/useI18n.js'

const props = defineProps({
  access: { type: String, default: 'off' },
  folders: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:access', 'update:folders'])

const { t } = useI18n()
const bridge = useBridge()
const id = useId()

/** Comando di avvio, finché arriva `null`, o perché non c'è. */
const launch = ref(null)
const launchProblem = ref('')
const format = ref(ASSISTANT_FORMATS[0])
const copied = ref(false)
const addButton = ref(null)
const config = computed(() => (launch.value ? assistantConfig(format.value, launch.value) : ''))

watch(
  () => props.access !== 'off',
  async (on) => {
    if (!on || launch.value) return
    try {
      launch.value = await bridge.assistants.launch()
      launchProblem.value = launch.value ? '' : 'assistants.unavailable'
    } catch {
      launchProblem.value = 'assistants.launchFailed'
    }
  },
  { immediate: true },
)

async function addFolder() {
  const folder = await bridge.assistants.chooseFolder()
  if (folder && !props.folders.includes(folder)) emit('update:folders', [...props.folders, folder])
}

function removeFolder(folder) {
  emit('update:folders', props.folders.filter((item) => item !== folder))
  // Il pulsante premuto sparisce con la sua riga.
  addButton.value?.focus()
}

let timer
async function copy() {
  clearTimeout(timer)
  copied.value = await navigator.clipboard.writeText(config.value).then(() => true, () => false)
  timer = setTimeout(() => (copied.value = false), 2000)
}
watch(format, () => (copied.value = false))
onBeforeUnmount(() => clearTimeout(timer))
</script>
