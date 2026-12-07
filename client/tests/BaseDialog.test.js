import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { h } from 'vue'
import BaseDialog from '../src/components/BaseDialog.vue'
import OperationDialog from '../src/components/OperationDialog.vue'
import SettingsDialog from '../src/components/SettingsDialog.vue'
import InfoDialog from '../src/components/InfoDialog.vue'
import { OPERATIONS, SETTINGS_SNAPSHOT } from './helpers.js'

const mounted = []
afterEach(() => {
  while (mounted.length) mounted.pop().unmount()
  document.body.innerHTML = ''
})

/** Monta nel documento vero: il focus esiste solo per elementi collegati. */
function attach(component, options) {
  const wrapper = mount(component, { attachTo: document.body, ...options })
  mounted.push(wrapper)
  return wrapper
}

/** Pulsante esterno che apre il dialogo e deve riavere il focus alla chiusura. */
function opener() {
  const button = document.createElement('button')
  button.textContent = 'apri'
  document.body.append(button)
  button.focus()
  return button
}

const tre = () => [
  h('h2', { id: 'titolo' }, 'Titolo'),
  h('div', { 'data-dialog-body': '' }, [h('input', { 'data-testid': 'primo' }), h('input', { 'data-testid': 'secondo' })]),
  h('button', { 'data-testid': 'ultimo' }, 'Fine'),
]

const mountBase = (props = {}) =>
  attach(BaseDialog, {
    props: { open: true, testid: 'prova', labelledby: 'titolo', ...props },
    slots: { default: tre },
  })

describe('BaseDialog', () => {
  it('si presenta come dialogo modale con il suo titolo', () => {
    const panel = mountBase().get('[role="dialog"]')
    expect(panel.attributes('aria-modal')).toBe('true')
    expect(panel.attributes('aria-labelledby')).toBe('titolo')
  })

  it('porta il focus sul primo campo del corpo all apertura', async () => {
    const wrapper = mountBase()
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.get('[data-testid="primo"]').element)
  })

  it('preferisce il controllo segnato con data-autofocus', async () => {
    const wrapper = attach(BaseDialog, {
      props: { open: true, testid: 'prova', labelledby: 'titolo' },
      slots: { default: () => [h('input'), h('button', { 'data-autofocus': '', 'data-testid': 'scelto' }, 'ok')] },
    })
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.get('[data-testid="scelto"]').element)
  })

  it('tiene Tab dentro il dialogo, in entrambe le direzioni', async () => {
    const wrapper = mountBase()
    await flushPromises()
    const panel = wrapper.get('[role="dialog"]')
    const primo = wrapper.get('[data-testid="primo"]').element
    const ultimo = wrapper.get('[data-testid="ultimo"]').element

    ultimo.focus()
    await panel.trigger('keydown', { key: 'Tab' })
    expect(document.activeElement).toBe(primo)

    await panel.trigger('keydown', { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(ultimo)
  })

  it('Esc chiude senza arrivare alle scorciatoie globali', async () => {
    const wrapper = mountBase()
    let globale = 0
    const contaGlobali = () => globale++
    window.addEventListener('keydown', contaGlobali)
    try {
      await wrapper.get('[data-testid="primo"]').trigger('keydown', { key: 'Escape' })
    } finally {
      window.removeEventListener('keydown', contaGlobali)
    }
    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(globale).toBe(0)
  })

  it('restituisce il focus a chi lo aveva aperto', async () => {
    const button = opener()
    const wrapper = attach(BaseDialog, {
      props: { open: false, testid: 'prova', labelledby: 'titolo' },
      slots: { default: tre },
    })
    await wrapper.setProps({ open: true })
    await flushPromises()
    expect(document.activeElement).not.toBe(button)

    await wrapper.setProps({ open: false })
    await flushPromises()
    expect(document.activeElement).toBe(button)
  })

  it('riporta dentro il focus che sfugge al dialogo', async () => {
    const fuori = opener()
    const wrapper = mountBase()
    await flushPromises()
    fuori.focus()
    expect(document.activeElement).toBe(wrapper.get('[data-testid="primo"]').element)
  })
})

describe('dialoghi dell applicazione', () => {
  const extract = OPERATIONS.find((operation) => operation.name === 'extract')
  const formfill = OPERATIONS.find((operation) => operation.name === 'formfill')

  it('OperationDialog: titolo e descrizione collegati, focus sul primo parametro', async () => {
    const wrapper = attach(OperationDialog, { props: { operation: extract } })
    await flushPromises()
    const panel = wrapper.get('[role="dialog"]')
    expect(wrapper.get(`[id="${panel.attributes('aria-labelledby')}"]`).text()).toBe('Estrai pagine')
    expect(wrapper.get(`[id="${panel.attributes('aria-describedby')}"]`).text()).toContain('Crea un nuovo documento')
    expect(document.activeElement).toBe(wrapper.get('[data-testid="param-pages"]').element)
  })

  it('OperationDialog: ogni campo ha la sua etichetta e il suo aiuto', () => {
    const wrapper = attach(OperationDialog, { props: { operation: extract } })
    const field = wrapper.get('[data-testid="param-pages"]')
    expect(wrapper.get(`label[for="${field.attributes('id')}"]`).text()).toBe('Pagine')
    expect(wrapper.get(`[id="${field.attributes('aria-describedby')}"]`).text()).toContain('1-3,7,10-')
  })

  it('OperationDialog: la conferma attende la lettura del documento', async () => {
    let rispondi
    globalThis.window.pdfix = { inspect: () => new Promise((resolve) => (rispondi = resolve)) }
    try {
      const wrapper = attach(OperationDialog, { props: { operation: formfill, files: ['/tmp/m.pdf'] } })
      await flushPromises()
      expect(wrapper.get('[data-testid="operation-confirm"]').element.disabled).toBe(true)

      rispondi({ ok: true, params: [] })
      await flushPromises()
      expect(wrapper.get('[data-testid="operation-confirm"]').element.disabled).toBe(false)
    } finally {
      delete globalThis.window.pdfix
    }
  })

  it('SettingsDialog: i campi numerici e a scelta hanno un etichetta', () => {
    const wrapper = attach(SettingsDialog, {
      props: {
        open: true,
        values: SETTINGS_SNAPSHOT.values,
        fields: SETTINGS_SNAPSHOT.fields,
        sections: SETTINGS_SNAPSHOT.sections,
        features: SETTINGS_SNAPSHOT.features,
      },
    })
    expect(wrapper.get('[role="dialog"]').attributes('aria-modal')).toBe('true')
    for (const key of ['memoryLimitMb', 'theme', 'zoomPercent']) {
      const field = wrapper.get(`[data-testid="field-${key}"]`)
      expect(wrapper.find(`label[for="${field.attributes('id')}"]`).exists(), key).toBe(true)
    }
    const limite = wrapper.get('[data-testid="field-memoryLimitMb"]')
    expect(limite.attributes('aria-describedby')).toContain('-range')
    expect(wrapper.get('[data-testid="settings-close"]').attributes('aria-label')).toBe('Chiudi')
  })

  it('InfoDialog: il focus parte da «Chiudi»', async () => {
    const wrapper = attach(InfoDialog, { props: { open: true, info: { version: '1.0.0' } } })
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.get('[data-testid="info-close"]').element)
    expect(wrapper.get('[role="dialog"]').attributes('aria-labelledby')).toBeTruthy()
  })
})

describe('BaseDialog: larghezza piena', () => {
  it('occupa tutta la finestra senza bordo né raggio', () => {
    const wrapper = mountBase({ width: 'full' })
    const panel = wrapper.get('[role="dialog"]')
    expect(panel.classes()).toEqual(expect.arrayContaining(['h-full', 'max-w-none']))
    expect(panel.classes()).not.toContain('rounded-panel')
  })
})
