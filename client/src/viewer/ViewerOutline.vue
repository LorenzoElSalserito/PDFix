<template>
  <div class="relative h-full overflow-y-auto overflow-x-hidden bg-surface px-2 py-2">
    <!--
      Albero piatto: le voci visibili in fila, con livello e posizione dati da
      `aria-level`/`aria-setsize`/`aria-posinset` (pattern ARIA `tree`). Il
      focus è «itinerante»: una sola voce ha tabindex 0.
    -->
    <ul data-testid="viewer-outline" role="tree" :aria-label="t('viewer.outline.label')" :aria-describedby="hintId" class="space-y-px">
      <li
        v-for="node in visible"
        :key="node.id"
        :ref="(element) => remember(node.id, element)"
        role="treeitem"
        data-testid="viewer-outline-item"
        :data-id="node.id"
        :aria-level="node.level"
        :aria-setsize="siblingsOf(node).length"
        :aria-posinset="siblingsOf(node).indexOf(node) + 1"
        :aria-expanded="node.items.length > 0 ? String(expanded.has(node.id)) : undefined"
        :aria-current="node.id === currentId ? 'location' : undefined"
        :tabindex="node.id === focusId ? 0 : -1"
        :title="node.title"
        :class="[
          'flex cursor-pointer items-center gap-1 rounded-control py-1 pr-2 text-sm transition-colors focus-visible:-outline-offset-2',
          node.id === currentId ? 'bg-accent-soft text-accent-ink' : 'text-ink hover:bg-surface-hover',
        ]"
        :style="{ paddingLeft: `${4 + (node.level - 1) * 12}px` }"
        @click="activate(node)"
        @keydown="onKeydown($event, node)"
        @focus="focusId = node.id"
      >
        <span
          v-if="node.items.length > 0"
          data-testid="viewer-outline-toggle"
          class="flex h-5 w-5 shrink-0 items-center justify-center rounded text-ink-subtle hover:text-ink"
          aria-hidden="true"
          @click.stop="toggle(node)"
        >
          <svg
            :class="['h-3.5 w-3.5 transition-transform motion-reduce:transition-none', expanded.has(node.id) ? 'rotate-90' : '']"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            stroke-width="2.25"
          >
            <path stroke-linecap="round" stroke-linejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
          </svg>
        </span>
        <span v-else class="h-5 w-5 shrink-0" aria-hidden="true" />
        <span :class="['min-w-0 flex-1 truncate', node.bold ? 'font-semibold' : '', node.italic ? 'italic' : '']">{{ node.title }}</span>
        <span v-if="pages.has(node.id)" class="shrink-0 text-xs tabular-nums text-ink-subtle" aria-hidden="true">
          {{ pages.get(node.id) }}
        </span>
      </li>
    </ul>
    <p :id="hintId" class="sr-only">{{ t('viewer.outline.hint') }}</p>
  </div>
</template>

<script setup>
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useI18n } from '../composables/useI18n.js'
import { currentOutlineId, flattenOutline, initiallyExpanded, outlineKey, visibleOutline } from './outline.js'

const props = defineProps({
  /** Istanza di `useViewer()` con `state.outline` non vuoto. */
  viewer: { type: Object, required: true },
})

const emit = defineEmits(['navigate'])

const { t } = useI18n()
const hintId = useId()

const tree = computed(() => props.viewer.state.outline)
const flat = computed(() => flattenOutline(tree.value))
const pages = computed(() => props.viewer.state.outlinePages)
const expanded = ref(initiallyExpanded(tree.value))
const visible = computed(() => visibleOutline(tree.value, expanded.value))
const byId = computed(() => new Map(flat.value.map((node) => [node.id, node])))
const currentId = computed(() => currentOutlineId(flat.value, pages.value, props.viewer.state.page, expanded.value))
const focusId = ref(currentId.value ?? tree.value[0]?.id ?? null)

watch(tree, (value) => {
  expanded.value = initiallyExpanded(value)
  focusId.value = value[0]?.id ?? null
})

// Senza focus nell'albero la voce raggiungibile con Tab segue la pagina corrente.
watch(currentId, (id) => {
  if (id && !elements.get(focusId.value)?.contains(globalThis.document?.activeElement)) focusId.value = id
})

const elements = new Map()
function remember(id, element) {
  if (element) elements.set(id, element)
  else elements.delete(id)
}

function siblingsOf(node) {
  return node.parent === null ? tree.value : byId.value.get(node.parent).items
}

async function focusNode(id) {
  focusId.value = id
  await nextTick()
  elements.get(id)?.focus()
}

function setExpanded(id, open) {
  const next = new Set(expanded.value)
  if (open) next.add(id)
  else next.delete(id)
  expanded.value = next
}

function toggle(node) {
  const open = !expanded.value.has(node.id)
  setExpanded(node.id, open)
  focusNode(node.id)
}

async function activate(node) {
  focusId.value = node.id
  if (await props.viewer.openOutlineItem(node)) emit('navigate', node)
}

function onKeydown(event, node) {
  const action = outlineKey(event, { node, visible: visible.value, expanded: expanded.value })
  if (!action) return
  event.preventDefault()
  event.stopPropagation()
  if (action.focus) focusNode(action.focus)
  if (action.expand) setExpanded(action.expand, true)
  if (action.collapse) setExpanded(action.collapse, false)
  if (action.activate) activate(byId.value.get(action.activate))
}
</script>
