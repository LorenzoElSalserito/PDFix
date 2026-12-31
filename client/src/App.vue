<template>
  <div class="min-h-screen bg-canvas text-ink">
    <header class="border-b border-line bg-surface shadow-raised">
      <div class="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div class="flex min-w-0 items-center gap-3">
          <img
            :src="appIcon"
            alt="PDFix"
            data-testid="app-icon"
            class="h-11 w-11 shrink-0 rounded-control sm:h-12 sm:w-12"
          />
          <div class="min-w-0">
            <h1 class="text-xl font-bold leading-tight tracking-tight text-ink sm:text-2xl">PDFix</h1>
            <p class="truncate text-xs text-ink-muted sm:text-sm">{{ t('app.subtitle') }}</p>
          </div>
        </div>

        <div class="flex shrink-0 items-center gap-1">
          <select
            data-testid="language-select"
            class="field mr-1 pl-2 pr-7"
            :title="t('header.language')"
            :aria-label="t('header.language')"
            :value="language"
            @change="changeLanguage($event.target.value)"
          >
            <option v-for="option in LANGUAGES" :key="option.value" :value="option.value" :lang="option.value">
              {{ option.short }}
            </option>
          </select>
          <button
            data-testid="about-open"
            type="button"
            class="btn-icon"
            :title="t('header.info')"
            :aria-label="t('header.info')"
            @click="openInfo"
          >
            <svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z"
              />
            </svg>
          </button>
          <button
            data-testid="settings-open"
            type="button"
            class="btn-icon"
            :title="t('header.settings')"
            :aria-label="t('header.settings')"
            aria-keyshortcuts="Control+,"
            @click="openSettings"
          >
            <svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M10.343 3.94c.09-.542.56-.94 1.11-.94h1.093c.55 0 1.02.398 1.11.94l.149.894c.07.424.384.764.78.93.398.164.855.142 1.205-.108l.737-.527a1.125 1.125 0 011.45.12l.773.774c.39.389.44 1.002.12 1.45l-.527.737c-.25.35-.272.806-.107 1.204.165.397.505.71.93.78l.893.15c.543.09.94.559.94 1.109v1.094c0 .55-.397 1.02-.94 1.11l-.893.149c-.425.07-.765.383-.93.78-.165.398-.143.854.107 1.204l.527.738c.32.447.269 1.06-.12 1.45l-.774.773a1.125 1.125 0 01-1.449.12l-.738-.527c-.35-.25-.806-.272-1.203-.107-.397.165-.71.505-.781.929l-.149.894c-.09.542-.56.94-1.11.94h-1.094c-.55 0-1.019-.398-1.11-.94l-.148-.894c-.071-.424-.384-.764-.781-.93-.398-.164-.854-.142-1.204.108l-.738.527c-.447.32-1.06.269-1.45-.12l-.773-.774a1.125 1.125 0 01-.12-1.45l.527-.737c.25-.35.273-.806.108-1.204-.165-.397-.505-.71-.93-.78l-.894-.15c-.542-.09-.94-.559-.94-1.109v-1.094c0-.55.398-1.02.94-1.11l.894-.149c.424-.07.765-.383.93-.78.165-.398.143-.854-.107-1.204l-.527-.738a1.125 1.125 0 01.12-1.45l.773-.773a1.125 1.125 0 011.45-.12l.737.527c.35.25.807.272 1.204.107.397-.165.71-.505.78-.929l.15-.894z"
              />
              <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </button>
        </div>
      </div>
    </header>

    <main class="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
      <Uploader :disabled="busy" @choose="chooseFiles" @dropped="addDroppedFiles" />

      <FileList
        v-if="documents.length > 0"
        :documents="documents"
        :viewable="viewerEnabled"
        :disabled="busy"
        @update:documents="replace"
        @remove="remove"
        @clear="clear"
        @view="openViewer"
      />

      <ActionBar
        v-if="documents.length > 0"
        :operations="operations"
        :documents="documents"
        :pdfa="pdfa"
        :busy="busy"
        :running-operation="runningOperation"
        @update:pdfa="pdfa = $event"
        @run="run"
      />

      <StatusBanner
        :error="error"
        :success="success"
        :progress="progress"
        :actions="successActions"
        @open="openViewer"
        @compare="openCompare"
        @reveal="revealResult"
      />
    </main>

    <footer class="mx-auto max-w-4xl px-4 pb-8 sm:px-6">
      <p class="border-t border-line pt-6 text-center text-xs text-ink-subtle">{{ t('app.footer') }}</p>
    </footer>

    <InfoDialog
      :open="infoOpen"
      :info="appInfo"
      @close="infoOpen = false"
      @report="reportBug"
      @donate="donate"
    />

    <OperationDialog
      :operation="pendingOperation"
      :files="paths"
      @close="pendingOperation = null"
      @confirm="confirmOperation"
    />

    <SettingsDialog
      :open="settingsOpen"
      :values="settingsValues"
      :fields="settingsFields"
      :sections="settingsSections"
      :features="settingsFeatures"
      :effective-memory-limit-mb="effectiveMemoryLimitMb"
      :diagnostics="diagnostics"
      @close="settingsOpen = false"
      @save="saveSettings"
      @reset="resetSettings"
      @restore="restoreSettings"
      @diagnose="runDiagnostics"
    />

    <!-- Invito mensile: lo decide il main, compare a finestra libera (DONAZIONI §3). -->
    <DonationAppeal :open="appealOpen" :appeal="appeal" @close="appealOpen = false" />

    <!-- Caricato alla prima apertura: chi non usa il visualizzatore non paga pdf.js. -->
    <ViewerDialog v-if="viewerLoaded" :document="viewing" @close="viewing = null" />
    <!-- Prima e dopo un'operazione 1→1, aperto dal banner dell'esito (VIEWER V.13). -->
    <ViewerCompare v-if="compareLoaded" :pair="comparing" @close="comparing = null" />
  </div>
</template>

<script setup>
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import Uploader from './components/Uploader.vue'
import FileList from './components/FileList.vue'
import ActionBar from './components/ActionBar.vue'
import StatusBanner from './components/StatusBanner.vue'
import SettingsDialog from './components/SettingsDialog.vue'
import OperationDialog from './components/OperationDialog.vue'
import InfoDialog from './components/InfoDialog.vue'
import DonationAppeal from './components/DonationAppeal.vue'
import appIcon from './assets/app-icon.png'

const ViewerDialog = defineAsyncComponent(() => import('./viewer/ViewerDialog.vue'))
const ViewerCompare = defineAsyncComponent(() => import('./viewer/ViewerCompare.vue'))
import { useBridge } from './composables/useBridge.js'
import { useDocuments } from './composables/useDocuments.js'
import { needsParams, useOperations } from './composables/useOperations.js'
import { useSettings } from './composables/useSettings.js'
import { useTheme } from './composables/useTheme.js'
import { useI18n } from './composables/useI18n.js'
import { LANGUAGES } from './i18n/index.js'
import { engineErrorMessage, isFailure } from './lib/errors.js'
import { resultActions } from './lib/results.js'

const bridge = useBridge()
const { documents, add, remove, clear, replace, paths } = useDocuments()
const { operations, refresh: refreshOperations } = useOperations()
const {
  values: settingsValues,
  fields: settingsFields,
  sections: settingsSections,
  features: settingsFeatures,
  effectiveMemoryLimitMb,
  load: loadSettings,
  save: storeSettings,
  reset: restoreDefaultSettings,
} = useSettings()
const theme = useTheme()
const { language, t, setLanguage } = useI18n()

const pdfa = ref(false)
const busy = ref(false)
const runningOperation = ref('')
const error = ref('')
const success = ref(null)
const progress = ref(null)
const settingsOpen = ref(false)
const diagnostics = ref(null)
const pendingOperation = ref(null)
const infoOpen = ref(false)
const appInfo = ref(null)
const viewing = ref(null)
const viewerLoaded = ref(false)
const comparing = ref(null)
const compareLoaded = ref(false)
/** Operazione e file dell'ultimo esito riuscito: servono al confronto prima/dopo. */
const lastRun = ref(null)

/** Il visualizzatore è una funzionalità che le preferenze possono spegnere (RV-16). */
const viewerEnabled = computed(() => settingsValues.value?.features?.viewer !== false)

/** Cosa offre il banner di successo: aprire, confrontare, mostrare nella cartella (D18). */
const successActions = computed(() =>
  resultActions({
    result: success.value,
    operation: lastRun.value?.operation,
    files: lastRun.value?.files,
    viewer: viewerEnabled.value,
  }),
)

/** Un visualizzatore (singolo o confronto) è aperto: l'elenco tace. */
const viewerOpen = computed(() => Boolean(viewing.value || comparing.value))

/** Invito mensile: risposta del main in attesa di una finestra libera, e invito aperto. */
const pendingAppeal = ref(null)
const appeal = ref(null)
const appealOpen = ref(false)

/** L'invito non copre il visualizzatore, un'elaborazione o un altro dialogo: aspetta. */
const appealBlocked = computed(
  () => viewerOpen.value || busy.value || Boolean(pendingOperation.value) || infoOpen.value || settingsOpen.value,
)

watch([pendingAppeal, appealBlocked], ([waiting, blocked]) => {
  if (!waiting || blocked) return
  appeal.value = waiting
  pendingAppeal.value = null
  appealOpen.value = true
})

/** Chiede al main, una volta per avvio, se è il momento dell'invito. */
async function requestAppeal() {
  try {
    const answer = await bridge.appeal?.()
    if (answer?.show) pendingAppeal.value = answer
  } catch {
    // Un invito mancato non deve disturbare l'avvio.
  }
}

const unsubscribe = []

function resetStatus() {
  error.value = ''
  success.value = null
  progress.value = null
  lastRun.value = null
}

/** Riflette nell'interfaccia le preferenze appena lette o salvate. */
function applyPreferences() {
  theme.apply(settingsValues.value?.theme)
  setLanguage(settingsValues.value?.language)
  pdfa.value = Boolean(settingsValues.value?.defaultPdfA)
}

/**
 * Il selettore in intestazione scrive nelle preferenze: la lingua è una
 * impostazione a tutti gli effetti, e vale anche per i dialog di sistema.
 */
async function changeLanguage(value) {
  setLanguage(value)
  // Si invia solo la modifica, non l'intero stato: oltre il confine IPC può
  // viaggiare un oggetto semplice, non il proxy reattivo di Vue.
  await storeSettings({ language: value })
  applyPreferences()
  await refreshOperations()
}

async function openInfo() {
  appInfo.value = await bridge.info()
  infoOpen.value = true
}

function reportBug() {
  return bridge.reportBug()
}

function donate() {
  return bridge.donate()
}

/** Aggiunge i file descritti dal main, o mostra il suo rifiuto tradotto. */
async function admitFiles(request, fallbackKey) {
  resetStatus()
  try {
    const result = await request()
    if (isFailure(result)) error.value = engineErrorMessage(result, t, t(fallbackKey))
    else add(result)
  } catch {
    error.value = t(fallbackKey)
  }
}

function chooseFiles() {
  // Dalla tastiera e dal menu si arriva qui anche durante un'elaborazione.
  if (busy.value) return undefined
  return admitFiles(() => bridge.chooseFiles(), 'errors.chosen')
}

function addDroppedFiles(fileList) {
  return admitFiles(() => bridge.describeDroppedFiles(fileList), 'errors.dropped')
}

/** Ci sono documenti con cui il sistema ha aperto PDFix: entrano nell'elenco quando nessun comando ci sta lavorando. */
const launchedWaiting = ref(false)
watch([launchedWaiting, busy, pendingOperation], ([waiting, working, configuring]) => {
  if (!waiting || working || configuring) return
  launchedWaiting.value = false
  admitFiles(async () => bridge.launchedFiles(), 'errors.chosen')
})

/**
 * Un'operazione con parametri passa prima dalla sua finestra di configurazione;
 * le altre partono subito.
 */
function run(operation) {
  resetStatus()
  if (needsParams(operation)) {
    pendingOperation.value = operation
    return Promise.resolve()
  }
  return execute(operation, {})
}

function confirmOperation(params) {
  const operation = pendingOperation.value
  pendingOperation.value = null
  return execute(operation, params)
}

async function execute(operation, params) {
  resetStatus()
  busy.value = true
  runningOperation.value = operation.name
  // Copia dei percorsi: l'elenco può cambiare mentre il banner resta.
  const files = [...paths.value]
  try {
    const result = await bridge.run({
      operation: operation.name,
      files,
      pdfa: pdfa.value,
      params,
    })
    if (result?.canceled) return
    if (result?.ok) {
      lastRun.value = { operation: { name: operation.name, maxFiles: operation.maxFiles }, files }
      success.value = result
    }
    else error.value = engineErrorMessage(result, t, t('errors.generic'))
  } catch (cause) {
    error.value = cause.message || t('errors.generic')
  } finally {
    busy.value = false
    runningOperation.value = ''
    progress.value = null
  }
}

async function openSettings() {
  await loadSettings()
  applyPreferences()
  diagnostics.value = null
  settingsOpen.value = true
}

async function restoreSettings(values) {
  await storeSettings(values)
  applyPreferences()
  await refreshOperations()
}

async function saveSettings(values) {
  await restoreSettings(values)
  settingsOpen.value = false
}

async function resetSettings() {
  await restoreDefaultSettings()
  applyPreferences()
  await refreshOperations()
}

async function runDiagnostics() {
  const result = await bridge.diagnostics()
  diagnostics.value = result?.ok ? result : null
  if (!result?.ok) error.value = engineErrorMessage(result, t, t('errors.diagnostics'))
}

/** Apre un PDF (dell'elenco o appena prodotto) nel visualizzatore a tutta finestra. */
function openViewer(entry) {
  if (!viewerEnabled.value) return
  viewerLoaded.value = true
  viewing.value = { path: entry.path, name: entry.name }
}

/** Prima e dopo affiancati: l'originale e il risultato di un'operazione 1→1. */
function openCompare(pair) {
  if (!viewerEnabled.value || !pair) return
  compareLoaded.value = true
  comparing.value = { before: { ...pair.before }, after: { ...pair.after } }
}

/** «Mostra nella cartella»: il main apre il file manager, solo per file che conosce. */
async function revealResult(filePath) {
  try {
    const result = await bridge.revealFile(filePath)
    // L'esito resta: l'errore compare accanto, non al suo posto.
    error.value = isFailure(result) ? engineErrorMessage(result, t, t('errors.reveal')) : ''
  } catch {
    error.value = t('errors.reveal')
  }
}

function handleMenuAction(action) {
  // Con il visualizzatore aperto le azioni dell'elenco aspettano la chiusura;
  // lo zoom lo gestisce il visualizzatore stesso. Lo stesso con l'invito aperto.
  if (viewerOpen.value || appealOpen.value) return
  if (action === 'open-files') chooseFiles()
  else if (action === 'clear-files' && !busy.value) clear()
  else if (action === 'settings') openSettings()
  else if (action === 'about') openInfo()
}

/**
 * Scorciatoie da tastiera.
 *
 * Su Windows e Linux la barra dei menu non c'è: senza queste, "apri" e
 * "impostazioni" sarebbero raggiungibili solo col mouse.
 */
function handleKeydown(event) {
  if (viewerOpen.value || appealOpen.value) return
  const modifier = event.ctrlKey || event.metaKey
  if (modifier && event.key === 'o') {
    event.preventDefault()
    chooseFiles()
  } else if (modifier && event.key === ',') {
    event.preventDefault()
    openSettings()
  } else if (event.key === 'Escape') {
    if (pendingOperation.value) pendingOperation.value = null
    else if (infoOpen.value) infoOpen.value = false
    else if (settingsOpen.value) settingsOpen.value = false
  }
}

onMounted(async () => {
  await refreshOperations()
  await loadSettings()
  applyPreferences()
  unsubscribe.push(bridge.onProgress((value) => { progress.value = value }))
  unsubscribe.push(bridge.onMenuAction(handleMenuAction))
  unsubscribe.push(bridge.onFilesLaunched(() => { launchedWaiting.value = true }))
  launchedWaiting.value = true
  unsubscribe.push(
    bridge.settings.onChange(async (values) => {
      if (values) settingsValues.value = values
      if (values?.theme) theme.apply(values.theme)
      if (values?.language) setLanguage(values.language)
      await refreshOperations()
    }),
  )
  globalThis.addEventListener?.('keydown', handleKeydown)
  // Senza attendere: il main risponde solo a finestra visibile, dopo lo splash.
  requestAppeal()
})

onUnmounted(() => {
  for (const dispose of unsubscribe) dispose?.()
  globalThis.removeEventListener?.('keydown', handleKeydown)
})
</script>
