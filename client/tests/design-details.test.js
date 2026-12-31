/** Dettagli d'uso: errori accanto al campo, ripristino annullabile, motivi dei comandi in grigio, elenco fermo mentre si elabora. */

import { afterEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import ActionBar from '../src/components/ActionBar.vue'
import FileList from '../src/components/FileList.vue'
import OperationDialog from '../src/components/OperationDialog.vue'
import SettingsDialog from '../src/components/SettingsDialog.vue'
import StatusBanner from '../src/components/StatusBanner.vue'
import { useI18n } from '../src/composables/useI18n.js'
import { OPERATIONS as CATALOG } from '../../core/catalog.js'
import { paramProblem } from '../src/lib/params.js'
import { OPERATIONS, SETTINGS_SNAPSHOT } from './helpers.js'

enableAutoUnmount(afterEach)

const operation = (name) => OPERATIONS.find((item) => item.name === name)
const documents = (count) =>
  Array.from({ length: count }, (_, index) => ({ id: `${index}`, name: `f${index}.pdf`, path: `/f${index}.pdf`, size: 10, kind: 'pdf' }))

describe('errori accanto al campo', () => {
  it('un campo obbligatorio vuoto ferma la conferma, prende il focus e dice perché', async () => {
    const wrapper = mount(OperationDialog, { attachTo: document.body, props: { operation: operation('extract') } })
    const field = wrapper.get('[data-testid="param-pages"]')
    await field.setValue(' ')
    expect(wrapper.find('[data-testid="param-pages-error"]').exists()).toBe(false)
    await wrapper.get('[data-testid="operation-confirm"]').trigger('click')

    const error = wrapper.get('[data-testid="param-pages-error"]')
    expect(error.text()).toBe('«Pagine» è obbligatorio.')
    expect(field.attributes('aria-invalid')).toBe('true')
    expect(field.attributes('aria-describedby').split(' ')).toContain(error.attributes('id'))
    expect(document.activeElement).toBe(field.element)
    expect(wrapper.emitted('confirm')).toBeUndefined()

    await field.setValue('2')
    expect(wrapper.find('[data-testid="param-pages-error"]').exists()).toBe(false)
    expect(field.attributes('aria-invalid')).toBeUndefined()
    await wrapper.get('[data-testid="operation-confirm"]').trigger('click')
    expect(wrapper.emitted('confirm')[0][0]).toEqual({ pages: '2' })
  })

  it('un campo nascosto non blocca, un numero vuoto o fuori scala sì', async () => {
    const wrapper = mount(OperationDialog, { props: { operation: operation('images') } })
    await wrapper.get('[data-testid="param-pageSize"]').setValue('a4')
    await wrapper.get('[data-testid="param-marginMm"]').setValue('60')
    await wrapper.get('[data-testid="operation-confirm"]').trigger('click')
    expect(wrapper.get('[data-testid="param-marginMm-error"]').text()).toBe('«Margine» non può superare 50.')
    await wrapper.get('[data-testid="param-marginMm"]').setValue('')
    expect(wrapper.get('[data-testid="param-marginMm-error"]').text()).toBe('«Margine» deve essere un numero.')
    await wrapper.get('[data-testid="param-pageSize"]').setValue('immagine')
    await wrapper.get('[data-testid="operation-confirm"]').trigger('click')
    expect(wrapper.emitted('confirm')).toHaveLength(1)
  })

  it('segue le regole del motore', () => {
    expect(paramProblem({ type: 'number', min: 1 }, 0)).toEqual({ code: 'param.belowMin', params: { min: 1 } })
    expect(paramProblem({ type: 'file', required: true }, '')).toEqual({ code: 'param.fileRequired' })
    expect(paramProblem({ type: 'text' }, '')).toBeNull()
    expect(paramProblem({ type: 'boolean', required: true }, false)).toBeNull()
  })
})

describe('ripristino delle preferenze', () => {
  it('si annulla con lo stesso pulsante, che tiene il focus', async () => {
    const { values, fields, sections, features } = SETTINGS_SNAPSHOT
    const wrapper = mount(SettingsDialog, { attachTo: document.body, props: { open: true, values, fields, sections, features } })
    await flushPromises()
    const button = wrapper.get('[data-testid="settings-reset"]')
    button.element.focus()
    await button.trigger('click')
    await wrapper.setProps({ values: { ...values, theme: 'sistema' } })

    const undo = wrapper.get('[data-testid="settings-undo-reset"]')
    expect(document.activeElement).toBe(undo.element)
    expect(wrapper.text()).toContain('Valori predefiniti ripristinati.')
    await undo.trigger('click')
    expect(wrapper.emitted('restore')).toEqual([[values]])
    expect(wrapper.find('[data-testid="settings-reset"]').exists()).toBe(true)
  })
})

describe('comandi in grigio', () => {
  it('ogni motivo si legge una volta sola, con i comandi a cui si riferisce', async () => {
    const operations = [operation('extract'), operation('images'), operation('merge')]
    const wrapper = mount(ActionBar, { props: { operations, documents: documents(1) } })
    const reasons = () => wrapper.findAll('[data-testid="action-reasons"] li').map((item) => item.text())
    expect(reasons()).toEqual([
      'Immagini in PDF. Questa operazione accetta solo file .jpg, .jpeg, .png.',
      'Unisci PDF. Servono almeno 2 file (ne hai 1).',
    ])
    await wrapper.setProps({ operations: [operation('extract'), operation('merge')], documents: documents(2) })
    expect(reasons()).toEqual(['Estrai pagine. Massimo 1 file per questa operazione (ne hai 2).'])
    const many = Array.from({ length: 4 }, (_, index) => ({ ...operation('extract'), name: `x${index}` }))
    await wrapper.setProps({ operations: many })
    expect(reasons()[0]).toMatch(/^4 comandi in grigio\./)
    await wrapper.setProps({ documents: documents(1) })
    expect(wrapper.find('[data-testid="action-reasons"]').exists()).toBe(false)
  })

  it('finita l’elaborazione il comando riprende il focus, se nessun altro lo ha', async () => {
    const wrapper = mount(ActionBar, { attachTo: document.body, props: { operations: [operation('merge')], documents: documents(2) } })
    await wrapper.setProps({ busy: true, runningOperation: 'merge' })
    document.activeElement.blur()
    await wrapper.setProps({ busy: false, runningOperation: '' })
    await wrapper.vm.$nextTick()
    expect(document.activeElement).toBe(wrapper.get('[data-testid="action-merge"]').element)
  })
})

describe('elenco durante l’elaborazione', () => {
  it('non si riordina, non si svuota e non perde righe', async () => {
    const wrapper = mount(FileList, { props: { documents: documents(2), disabled: true } })
    expect(wrapper.get('[data-testid="clear-files"]').element.disabled).toBe(true)
    expect(wrapper.get('[data-testid="remove-file"]').element.disabled).toBe(true)
    const handle = wrapper.get('.drag-handle')
    expect(handle.attributes('aria-disabled')).toBe('true')
    await handle.trigger('keydown', { key: 'ArrowDown' })
    expect(wrapper.emitted('update:documents')).toBeUndefined()
  })
})

describe('testi delle finestre delle operazioni', () => {
  afterEach(() => useI18n().setLanguage('it'))

  it.each(['it', 'en'])('ogni comando del catalogo dice che cosa fa, senza codici interni (%s)', (language) => {
    useI18n().setLanguage(language)
    for (const descriptor of CATALOG.filter((item) => item.params?.length)) {
      const wrapper = mount(OperationDialog, { props: { operation: descriptor } })
      expect(wrapper.text(), descriptor.name).not.toMatch(/\b(params|operations)\.\w/)
      wrapper.unmount()
    }
  })

  it('una casella mostra il suo nome e, sotto, l’aiuto che la descrive', () => {
    const wrapper = mount(OperationDialog, { props: { operation: CATALOG.find((item) => item.name === 'nup') } })
    const box = wrapper.get('[data-testid="param-cornice"]')
    const help = wrapper.get(`[id="${box.attributes('aria-describedby')}"]`)
    expect(box.element.closest('label').textContent).toContain('Disegna una cornice attorno a ogni pagina')
    expect(help.text()).toBe('Utile per tagliare diritto dopo la stampa.')
  })
})

describe('esito in fondo alla pagina', () => {
  it('entra nella vista quando compare, non quando sparisce', async () => {
    const wrapper = mount(StatusBanner)
    let calls = 0
    wrapper.element.scrollIntoView = () => (calls += 1)
    await wrapper.setProps({ progress: { index: 0, total: 1, pages: 0 } })
    expect(calls).toBe(1)
    await wrapper.setProps({ progress: { index: 0, total: 1, pages: 3 } })
    expect(calls).toBe(1)
    await wrapper.setProps({ progress: null, error: 'Il documento non contiene campi compilabili.' })
    expect(calls).toBe(2)
    await wrapper.setProps({ error: '' })
    expect(calls).toBe(2)
  })
})
