import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import Uploader from '../src/components/Uploader.vue'

describe('Uploader', () => {
  it('chiede al processo principale di aprire il dialog', async () => {
    const wrapper = mount(Uploader)
    await wrapper.get('[data-testid="uploader"]').trigger('click')
    expect(wrapper.emitted('choose')).toHaveLength(1)
  })

  it('inoltra i file trascinati come array, non come FileList', async () => {
    const wrapper = mount(Uploader)
    // Un `FileList` vero non attraversa il ponte di contesto di Electron:
    // arriva vuoto al preload. Il componente deve consegnarne una copia array.
    const primo = { name: 'a.pdf' }
    const files = { 0: primo, length: 1, item: (index) => (index === 0 ? primo : null) }
    await wrapper.get('[data-testid="uploader"]').trigger('drop', { dataTransfer: { files } })

    const inoltrati = wrapper.emitted('dropped')[0][0]
    expect(Array.isArray(inoltrati)).toBe(true)
    expect(inoltrati).toEqual([primo])
  })

  it('evidenzia l area durante il trascinamento', async () => {
    const wrapper = mount(Uploader)
    const area = wrapper.get('[data-testid="uploader"]')
    await area.trigger('dragover')
    expect(area.attributes('data-dragging')).toBe('true')
    expect(area.classes()).toContain('border-accent-line')
    await area.trigger('dragleave')
    expect(area.attributes('data-dragging')).toBeUndefined()
  })

  it('non reagisce quando e disabilitato', async () => {
    const wrapper = mount(Uploader, { props: { disabled: true } })
    const area = wrapper.get('[data-testid="uploader"]')
    expect(area.classes()).toContain('pointer-events-none')
    expect(area.element.disabled).toBe(true)
  })

  it('e un pulsante: Tab lo raggiunge, Invio e Spazio lo attivano', () => {
    const area = mount(Uploader).get('[data-testid="uploader"]')
    // Un <button> riceve il focus e trasforma Invio e Spazio in un clic da
    // sé: nessun gestore di tasti da mantenere.
    expect(area.element.tagName).toBe('BUTTON')
    expect(area.attributes('type')).toBe('button')
    expect(area.element.disabled).toBe(false)
    const hint = area.attributes('aria-describedby')
    expect(area.find(`[id="${hint}"]`).text()).toContain('PDF, JPG e PNG')
  })
})
