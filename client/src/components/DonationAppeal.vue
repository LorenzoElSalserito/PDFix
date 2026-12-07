<template>
  <BaseDialog
    :open="open"
    testid="donation-appeal"
    :labelledby="titleId"
    :describedby="thanked ? thanksId : messageId"
    width="xl"
    @close="$emit('close')"
  >
    <div data-dialog-body class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <!-- Illustrazione: il documento di PDFix e un cuore, disegnati con i token. -->
      <div class="relative flex justify-center bg-accent-soft px-6 pb-4 pt-6 short:pb-2 short:pt-3">
        <svg
          data-testid="appeal-illustration"
          class="h-20 w-auto short:h-12"
          viewBox="0 0 112 88"
          fill="none"
          aria-hidden="true"
          focusable="false"
        >
          <path
            class="text-accent-line/40"
            fill="currentColor"
            d="M17 22l1.2 3.3L21.5 26.5l-3.3 1.2L17 31l-1.2-3.3L12.5 26.5l3.3-1.2zM96 12l.9 2.4 2.4.9-2.4.9L96 18.6l-.9-2.4-2.4-.9 2.4-.9z"
          />
          <path class="text-accent" fill="currentColor" d="M32 6h26l16 16v52a6 6 0 01-6 6H32a6 6 0 01-6-6V12a6 6 0 016-6z" />
          <path class="text-accent-hover" fill="currentColor" d="M58 6l16 16H62a4 4 0 01-4-4z" />
          <text
            x="46"
            y="44"
            text-anchor="middle"
            class="fill-on-accent"
            font-size="12"
            font-weight="800"
            letter-spacing="0.5"
          >PDF</text>
          <circle cx="78" cy="64" r="20" class="fill-surface" />
          <circle cx="78" cy="64" r="16.5" class="fill-heart/10 stroke-heart/30" stroke-width="1.5" />
          <g class="origin-center animate-heart-beat [transform-box:fill-box]">
            <path
              class="text-heart"
              fill="currentColor"
              transform="translate(66 52)"
              d="M11.645 20.91l-.007-.003-.022-.012a15.247 15.247 0 01-.383-.218 25.18 25.18 0 01-4.244-3.17C4.688 15.36 2.25 12.174 2.25 8.25 2.25 5.322 4.714 3 7.688 3A5.5 5.5 0 0112 5.052 5.5 5.5 0 0116.313 3c2.973 0 5.437 2.322 5.437 5.25 0 3.925-2.438 7.111-4.739 9.256a25.175 25.175 0 01-4.244 3.17 15.247 15.247 0 01-.383.219l-.022.012-.007.004-.003.001a.752.752 0 01-.704 0l-.003-.001z"
            />
          </g>
        </svg>

        <button
          data-testid="appeal-dismiss"
          type="button"
          class="btn-icon absolute right-2 top-2 hover:bg-surface/70"
          :title="t('appeal.close')"
          :aria-label="t('appeal.close')"
          @click="$emit('close')"
        >
          <svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <!-- Ringraziamento: resta finché l'utente non chiude, PDFix non sa se ha donato. -->
      <div v-if="thanked" data-testid="appeal-thanks" class="max-w-[42rem] space-y-3 px-6 pb-6 pt-5">
        <h2 :id="titleId" class="text-balance text-xl font-semibold tracking-tight text-ink">
          {{ t('appeal.thanks.title') }}
        </h2>
        <p :id="thanksId" class="text-sm leading-6 text-ink">{{ t('appeal.thanks.body') }}</p>
        <p class="text-sm leading-6 text-ink-muted">{{ t('appeal.thanks.private') }}</p>
        <p class="pt-1 text-sm font-medium text-ink">{{ t('appeal.signature') }}</p>
      </div>

      <!--
        Lettera a sinistra, fatti a destra quando il dialogo si allarga (≥ 1280 px):
        la riga di lettura resta sui 65–75 caratteri anche a tutto schermo.
      -->
      <div
        v-else
        class="space-y-5 px-6 pb-5 pt-5 short:space-y-4 short:pt-4 xl:grid xl:grid-cols-[minmax(0,1fr)_14rem] xl:gap-x-8 xl:space-y-0"
      >
        <div class="space-y-3">
          <h2 :id="titleId" class="text-balance text-xl font-semibold tracking-tight text-ink">{{ t('appeal.title') }}</h2>
          <div :id="messageId" data-testid="appeal-message" class="space-y-2.5 text-sm leading-6">
            <p class="text-ink">{{ t('appeal.greeting', { features: featureCount }) }}</p>
            <p class="text-ink-muted">{{ t('appeal.values') }}</p>
            <p class="text-ink-muted">{{ t('appeal.compare') }}</p>
            <p v-if="!reciprocity" data-testid="appeal-generic" class="text-ink-muted">{{ t('appeal.generic') }}</p>
          </div>
          <p class="pt-0.5 text-sm font-medium text-ink" data-testid="appeal-signature">{{ t('appeal.signature') }}</p>
        </div>

        <div class="space-y-5 short:space-y-4 xl:space-y-4 xl:pt-1">
          <div
            v-if="reciprocity"
            data-testid="appeal-processed"
            class="flex items-start gap-3 rounded-control border border-accent-line/40 bg-accent-soft px-4 py-3"
          >
            <svg class="mt-0.5 h-5 w-5 shrink-0 text-accent-ink" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M10.125 2.25h-4.5c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125v-9M10.125 2.25h.375a9 9 0 019 9v.375M10.125 2.25A3.375 3.375 0 0113.5 5.625v1.5c0 .621.504 1.125 1.125 1.125h1.5a3.375 3.375 0 013.375 3.375M9 15l2.25 2.25L15 12"
              />
            </svg>
            <div class="min-w-0">
              <p class="text-sm font-semibold text-ink">{{ reciprocity }}</p>
              <p class="mt-0.5 text-xs text-ink-muted">{{ t('appeal.processed.local') }}</p>
            </div>
          </div>

          <ul class="grid gap-x-4 gap-y-2 sm:grid-cols-3 xl:grid-cols-1 xl:gap-y-2.5" data-testid="appeal-points">
            <li v-for="point in POINTS" :key="point.key" class="flex items-center gap-2 text-sm text-ink">
              <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-ink">
                <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
                  <path stroke-linecap="round" stroke-linejoin="round" :d="point.icon" />
                </svg>
              </span>
              {{ t(point.key) }}
            </li>
          </ul>

          <p v-if="upcoming" data-testid="appeal-upcoming" class="flex items-start gap-2 text-sm text-ink-muted">
            <svg class="mt-0.5 h-4 w-4 shrink-0 text-accent-ink" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" :d="SPARKLES" />
            </svg>
            <span><span class="font-medium text-ink">{{ t('appeal.upcomingLabel') }}</span> {{ upcoming }}</span>
          </p>
        </div>
      </div>
    </div>

    <footer class="space-y-3 border-t border-line bg-surface px-6 pb-4 pt-4 short:space-y-2 short:pb-3 short:pt-3">
      <template v-if="thanked">
        <div class="flex justify-end">
          <button ref="thanksClose" data-testid="appeal-thanks-close" type="button" class="btn-primary min-w-28" @click="$emit('close')">
            {{ t('appeal.thanks.close') }}
          </button>
        </div>
      </template>

      <template v-else>
        <div role="group" :aria-labelledby="amountsId" :aria-describedby="amountsHintId" class="space-y-2">
          <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <p :id="amountsId" class="text-sm font-semibold text-ink">{{ t('appeal.amounts') }}</p>
            <p :id="amountsHintId" class="text-xs text-ink-muted">{{ t('appeal.amountsHint') }}</p>
          </div>
          <div class="grid grid-cols-2 gap-2 xl:grid-cols-4">
            <button
              v-for="amount in DONATION_AMOUNTS"
              :key="amount"
              :data-testid="`appeal-amount-${amount}`"
              type="button"
              :data-autofocus="amount === SUGGESTED_AMOUNT ? '' : undefined"
              :disabled="sending"
              :class="[
                'flex min-h-[4.25rem] flex-col items-start justify-start gap-0.5 rounded-control border px-3 py-2.5 text-left',
                'short:min-h-0 short:py-1.5',
                'transition-[background-color,border-color,box-shadow,transform] duration-fast ease-standard',
                'enabled:active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60',
                amount === SUGGESTED_AMOUNT
                  ? 'border-accent bg-accent-soft shadow-raised enabled:hover:shadow-raised-hover'
                  : 'border-line-strong bg-surface enabled:hover:border-accent-line enabled:hover:bg-surface-hover',
              ]"
              @click="donate(amount)"
            >
              <span class="flex w-full items-center justify-between gap-2">
                <span class="text-lg font-semibold leading-tight tabular-nums text-ink short:text-base">{{ t('appeal.amount', { amount }) }}</span>
                <span
                  v-if="amount === SUGGESTED_AMOUNT"
                  data-testid="appeal-suggested"
                  class="rounded-full bg-accent px-2 py-0.5 text-[0.6875rem] font-semibold leading-4 text-on-accent"
                >
                  {{ t('appeal.suggested') }}
                </span>
              </span>
              <span class="text-xs leading-4 text-ink-muted">{{ t(`appeal.effect.${amount}`) }}</span>
            </button>
          </div>
        </div>

        <p v-if="failed" data-testid="appeal-error" role="alert" class="rounded-control border border-danger-line bg-danger-bg px-3 py-2 text-sm text-danger-ink">
          {{ t('appeal.openFailed') }}
        </p>

        <div class="grid grid-cols-2 gap-2">
          <button data-testid="appeal-other" type="button" class="btn-secondary" :disabled="sending" @click="donate()">
            {{ t('appeal.other') }}
          </button>
          <button data-testid="appeal-not-now" type="button" class="btn-secondary" @click="$emit('close')">
            {{ t('appeal.notNow') }}
          </button>
        </div>

        <p data-testid="appeal-note" class="text-center text-xs leading-5 text-ink-muted">{{ t('appeal.note') }}</p>
      </template>
    </footer>
  </BaseDialog>
</template>

<script setup>
import { computed, nextTick, ref, useId, watch } from 'vue'
import BaseDialog from './BaseDialog.vue'
import { useBridge } from '../composables/useBridge.js'
import { useI18n } from '../composables/useI18n.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  /** Risposta di `app:appeal`: `{processed: {month, total}, upcoming, features}`. */
  appeal: { type: Object, default: null },
})

defineEmits(['close'])

// Gli stessi importi che il main accetta (`electron/lib/donation.js`): un
// importo diverso verrebbe rifiutato, non trasformato in un altro.
const DONATION_AMOUNTS = [5, 10, 25, 50]
const SUGGESTED_AMOUNT = 10

const POINTS = [
  { key: 'appeal.point.noAds', icon: 'M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636' },
  {
    key: 'appeal.point.yourFiles',
    icon: 'M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z',
  },
  {
    key: 'appeal.point.updates',
    icon: 'M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99',
  },
]

const SPARKLES =
  'M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456z'

const bridge = useBridge()
const { language, t } = useI18n()

const titleId = useId()
const messageId = useId()
const thanksId = useId()
const amountsId = useId()
const amountsHintId = useId()

const thanked = ref(false)
const failed = ref(false)
const sending = ref(false)
const thanksClose = ref(null)

const featureCount = computed(() => formatNumber(props.appeal?.features ?? 0))

/** Riga «in arrivo»: solo se il dizionario conosce la voce indicata dal main. */
const upcoming = computed(() => {
  const key = props.appeal?.upcoming ? `appeal.upcoming.${props.appeal.upcoming}` : null
  const text = key ? t(key) : ''
  return text && text !== key ? text : ''
})

/** Reciprocità con numeri veri: il mese appena concluso, altrimenti il totale; con zero, nulla. */
const reciprocity = computed(() => {
  const month = Number(props.appeal?.processed?.month) || 0
  const total = Number(props.appeal?.processed?.total) || 0
  if (month > 0) return t(`appeal.processed.month.${month === 1 ? 'one' : 'other'}`, { count: formatNumber(month) })
  if (total > 0) return t(`appeal.processed.total.${total === 1 ? 'one' : 'other'}`, { count: formatNumber(total) })
  return ''
})

function formatNumber(value) {
  return new Intl.NumberFormat(language.value).format(value)
}

// Ogni apertura riparte dalla richiesta, non dal ringraziamento precedente.
watch(
  () => props.open,
  (open) => {
    if (!open) return
    thanked.value = false
    failed.value = false
    sending.value = false
  },
)

async function donate(amount) {
  if (sending.value) return
  sending.value = true
  failed.value = false
  try {
    const result = await bridge.donate(amount)
    if (result?.ok) {
      thanked.value = true
      // Il pulsante che aveva il focus è sparito: lo riceve «Chiudi».
      await nextTick()
      thanksClose.value?.focus()
    } else failed.value = true
  } catch {
    failed.value = true
  } finally {
    sending.value = false
  }
}
</script>
