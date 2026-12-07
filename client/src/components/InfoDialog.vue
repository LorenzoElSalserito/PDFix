<template>
  <BaseDialog :open="open" testid="info-dialog" :labelledby="titleId" width="sm" @close="$emit('close')">
    <div data-dialog-body class="min-h-0 flex-1 overflow-y-auto">
      <div class="flex flex-col items-center gap-3 px-6 pb-5 pt-6 text-center">
        <img :src="icon" alt="" class="h-16 w-16 rounded-control" />
        <div>
          <h2 :id="titleId" class="text-lg font-semibold text-ink">PDFix</h2>
          <p data-testid="info-version" class="mt-0.5 text-xs text-ink-muted tabular-nums">
            {{ t('info.version', { version: info?.version ?? '—' }) }}
          </p>
        </div>

        <p data-testid="info-author" class="text-sm text-ink">{{ t('info.developedBy') }}</p>
        <p class="text-xs text-ink-muted">{{ t('info.privacy') }}</p>

        <p v-if="info" class="text-xs text-ink-subtle tabular-nums">
          Electron {{ info.electron }} · Chromium {{ info.chrome }} · Node {{ info.node }}
        </p>
      </div>

      <div class="space-y-4 px-6 pb-6">
        <div class="space-y-1.5">
          <button
            data-testid="report-bug"
            type="button"
            class="btn-secondary w-full"
            :aria-describedby="`${titleId}-report`"
            @click="$emit('report')"
          >
            {{ t('info.reportBug') }}
          </button>
          <p :id="`${titleId}-report`" class="text-center text-xs text-ink-muted">{{ t('info.reportHint') }}</p>
        </div>

        <div class="space-y-1.5">
          <button
            data-testid="donate"
            type="button"
            class="btn-primary w-full"
            :aria-describedby="`${titleId}-donate`"
            @click="$emit('donate')"
          >
            {{ t('info.donate') }}
          </button>
          <p :id="`${titleId}-donate`" class="text-center text-xs text-ink-muted">{{ t('info.donateHint') }}</p>
        </div>
      </div>
    </div>

    <footer class="flex justify-end border-t border-line px-6 py-3">
      <button data-testid="info-close" type="button" class="btn-secondary" data-autofocus @click="$emit('close')">
        {{ t('info.close') }}
      </button>
    </footer>
  </BaseDialog>
</template>

<script setup>
import { useId } from 'vue'
import BaseDialog from './BaseDialog.vue'
import icon from '../assets/app-icon.png'
import { useI18n } from '../composables/useI18n.js'

defineProps({
  open: { type: Boolean, default: false },
  info: { type: Object, default: null },
})

defineEmits(['close', 'report', 'donate'])

const { t } = useI18n()
const titleId = useId()
</script>
