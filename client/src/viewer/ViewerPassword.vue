<template>
  <div class="absolute inset-0 flex items-start justify-center overflow-auto p-4 sm:items-center">
    <form
      data-testid="viewer-password"
      :data-reason="request.reason"
      class="w-full max-w-md rounded-panel border border-line bg-surface p-5 text-ink shadow-overlay"
      role="group"
      :aria-labelledby="titleId"
      :aria-describedby="descriptionId"
      novalidate
      @submit.prevent="submit"
    >
      <div class="flex items-start gap-3">
        <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent-ink" aria-hidden="true">
          <svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"
            />
          </svg>
        </div>
        <div class="min-w-0 flex-1">
          <h3 :id="titleId" class="text-sm font-semibold text-ink">{{ t('viewer.password.title') }}</h3>
          <p :id="descriptionId" class="mt-1 break-words text-sm text-ink-muted">
            {{ t('viewer.password.description', { name }) }}
          </p>
        </div>
      </div>

      <div class="mt-4 space-y-1">
        <label :for="inputId" class="text-sm font-medium text-ink">{{ t('viewer.password.label') }}</label>
        <div class="relative">
          <!-- Nessun autocompletamento: la password non resta nel profilo del browser. -->
          <input
            :id="inputId"
            ref="input"
            v-model="password"
            data-testid="viewer-password-input"
            :type="visible ? 'text' : 'password'"
            class="field w-full pr-10"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            :disabled="request.pending"
            :aria-invalid="incorrect ? 'true' : 'false'"
            :aria-describedby="incorrect ? errorId : hintId"
          />
          <button
            data-testid="viewer-password-toggle"
            type="button"
            class="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-control text-ink-muted transition-colors hover:text-ink focus-visible:-outline-offset-2"
            :aria-pressed="visible ? 'true' : 'false'"
            :aria-label="t('viewer.password.show')"
            :aria-controls="inputId"
            :title="t('viewer.password.show')"
            :disabled="request.pending"
            @click="visible = !visible"
          >
            <svg v-if="!visible" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
              <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            <svg v-else class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88" />
            </svg>
          </button>
        </div>
        <p v-if="incorrect" :id="errorId" data-testid="viewer-password-error" class="text-xs text-danger-ink" role="alert">
          {{ t('viewer.password.incorrect') }}
        </p>
        <p v-else :id="hintId" class="text-xs text-ink-muted">{{ t('viewer.password.privacy') }}</p>
      </div>

      <div class="mt-5 flex flex-wrap justify-end gap-3">
        <button data-testid="viewer-password-cancel" type="button" class="btn-secondary btn-sm" @click="$emit('cancel')">
          {{ t('viewer.password.cancel') }}
        </button>
        <button data-testid="viewer-password-submit" type="submit" class="btn-primary btn-sm" :disabled="request.pending || !password">
          {{ request.pending ? t('viewer.password.checking') : t('viewer.password.submit') }}
        </button>
      </div>
    </form>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, useId, watch } from 'vue'
import { useI18n } from '../composables/useI18n.js'

const props = defineProps({
  /** `{reason: 'need'|'incorrect', pending}` da `useViewer().state.password`. */
  request: { type: Object, required: true },
  /** Nome del file, per la descrizione. */
  name: { type: String, default: '' },
})

const emit = defineEmits(['submit', 'cancel'])

const { t } = useI18n()
const titleId = useId()
const descriptionId = useId()
const inputId = useId()
const errorId = useId()
const hintId = useId()
const input = ref(null)
// La password vive solo in questo campo e solo fino all'invio.
const password = ref('')
const visible = ref(false)

const incorrect = computed(() => props.request.reason === 'incorrect' && !props.request.pending)

async function focusField() {
  await nextTick()
  input.value?.focus()
  input.value?.select()
}

function submit() {
  if (props.request.pending || !password.value) return
  const value = password.value
  password.value = ''
  emit('submit', value)
}

onMounted(focusField)

// Nuova richiesta (password errata): il campo torna attivo e pronto.
watch(
  () => [props.request.reason, props.request.pending],
  ([, pending]) => {
    if (!pending) focusField()
  },
)
</script>
