import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import DonationAppeal from '../src/components/DonationAppeal.vue'
import App from '../src/App.vue'
import { useI18n } from '../src/composables/useI18n.js'
import { dictionaries } from '../src/i18n/index.js'
import { DONATION_AMOUNTS, SUGGESTED_AMOUNT } from '../../electron/lib/donation.js'
import { UPCOMING_FEATURE } from '../../electron/lib/donation-appeal.js'
import { installBridge } from './helpers.js'

const APPEAL = { show: true, processed: { month: 37, total: 412 }, upcoming: 'ocr', features: 26 }

const mounted = []

function attach(props = {}) {
  const wrapper = mount(DonationAppeal, {
    attachTo: document.body,
    props: { open: true, appeal: APPEAL, ...props },
  })
  mounted.push(wrapper)
  return wrapper
}

const dialog = () => document.querySelector('[data-testid="donation-appeal"] [role="dialog"]')
const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`)

beforeEach(() => {
  useI18n().setLanguage('it')
})

afterEach(() => {
  while (mounted.length) mounted.pop().unmount()
  document.body.innerHTML = ''
  delete globalThis.window.pdfix
  useI18n().setLanguage('it')
})

describe('DonationAppeal', () => {
  it('è un dialogo modale con titolo e descrizione collegati', async () => {
    installBridge()
    attach()
    await flushPromises()

    const panel = dialog()
    expect(panel.getAttribute('aria-modal')).toBe('true')
    const title = document.getElementById(panel.getAttribute('aria-labelledby'))
    expect(title.textContent).toContain('PDFix vive grazie a chi lo usa')
    const description = document.getElementById(panel.getAttribute('aria-describedby'))
    expect(description.textContent).toContain('Ciao, sono Lorenzo')
    expect(byTestId('appeal-illustration').getAttribute('aria-hidden')).toBe('true')
    expect(byTestId('appeal-dismiss').getAttribute('aria-label')).toBe('Chiudi')
    const group = panel.querySelector('[role="group"]')
    expect(document.getElementById(group.getAttribute('aria-labelledby')).textContent).toContain('Scegli il tuo contributo')
  })

  it('mostra fatti veri: funzioni, valori, importi con il loro effetto e la firma', async () => {
    installBridge()
    attach()
    await flushPromises()
    const text = dialog().textContent

    expect(text).toContain('26 funzioni per i tuoi PDF, su Windows, macOS e Linux')
    expect(text).toContain('AGPL‑3.0')
    expect(text).toContain('Nessuna pubblicità')
    expect(text).toContain('I tuoi file restano tuoi')
    expect(text).toContain('Aggiornamenti per tutti')
    expect(byTestId('appeal-upcoming').textContent).toContain('riconoscimento del testo nelle scansioni')
    expect(byTestId('appeal-signature').textContent).toBe('— Lorenzo, sviluppatore di PDFix')
    expect(byTestId('appeal-note').textContent).toContain('compare una volta al mese')
    expect(byTestId('appeal-note').textContent).toContain('PDFix funziona allo stesso modo')

    for (const amount of DONATION_AMOUNTS) {
      const button = byTestId(`appeal-amount-${amount}`)
      expect(button.textContent).toContain(`${amount} €`)
      expect(button.textContent).toContain(dictionaries.it[`appeal.effect.${amount}`])
    }
    // «Suggerito» solo sui 10 €: una scelta, non una statistica sugli altri.
    expect(byTestId(`appeal-amount-${SUGGESTED_AMOUNT}`).textContent).toContain('Suggerito')
    expect(document.querySelectorAll('[data-testid="appeal-suggested"]')).toHaveLength(1)
    expect(text).not.toMatch(/più scelto|most popular/i)
  })

  it('usa gli stessi importi che il main accetta', () => {
    const wrapper = attach()
    const shown = wrapper.findAll('[data-testid^="appeal-amount-"]').map((button) => Number(button.attributes('data-testid').split('-').pop()))
    expect(shown).toEqual(DONATION_AMOUNTS)
  })

  it('mette il focus sull importo suggerito e «Non ora» resta raggiungibile', async () => {
    installBridge()
    attach()
    await flushPromises()
    expect(document.activeElement).toBe(byTestId(`appeal-amount-${SUGGESTED_AMOUNT}`))
    const notNow = byTestId('appeal-not-now')
    expect(notNow.disabled).toBe(false)
    expect(notNow.className).toContain('btn-secondary')
    expect(byTestId('appeal-other').className).toContain('btn-secondary')
  })

  it.each([
    ['Esc', (wrapper) => wrapper.get('[role="dialog"]').trigger('keydown', { key: 'Escape' })],
    ['la ✕', (wrapper) => wrapper.get('[data-testid="appeal-dismiss"]').trigger('click')],
    ['«Non ora»', (wrapper) => wrapper.get('[data-testid="appeal-not-now"]').trigger('click')],
  ])('si chiude con %s', async (_label, close) => {
    installBridge()
    const wrapper = attach()
    await flushPromises()
    await close(wrapper)
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('un importo chiama donate con quell importo e mostra il ringraziamento', async () => {
    const { bridge } = installBridge()
    const wrapper = attach()
    await flushPromises()

    await wrapper.get(`[data-testid="appeal-amount-10"]`).trigger('click')
    await flushPromises()

    expect(bridge.donate).toHaveBeenCalledWith(10)
    const thanks = wrapper.get('[data-testid="appeal-thanks"]')
    expect(thanks.text()).toContain('Grazie, davvero.')
    expect(thanks.text()).toContain('Si è aperta la pagina della donazione nel browser')
    expect(thanks.text()).toContain('non sa e non registra se hai donato')
    // Non si chiude da sola: il focus va su «Chiudi».
    expect(wrapper.emitted('close')).toBeUndefined()
    expect(document.activeElement).toBe(byTestId('appeal-thanks-close'))
    await wrapper.get('[data-testid="appeal-thanks-close"]').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('«Altro importo» apre PayPal senza importo', async () => {
    const { bridge } = installBridge()
    const wrapper = attach()
    await flushPromises()
    await wrapper.get('[data-testid="appeal-other"]').trigger('click')
    await flushPromises()
    expect(bridge.donate).toHaveBeenCalledWith(undefined)
    expect(wrapper.find('[data-testid="appeal-thanks"]').exists()).toBe(true)
  })

  it('se il browser non si apre lo dice, senza ringraziare', async () => {
    installBridge({ donate: vi.fn(async () => ({ ok: false, code: 'internal' })) })
    const wrapper = attach()
    await flushPromises()
    await wrapper.get('[data-testid="appeal-amount-25"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="appeal-thanks"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="appeal-error"]').attributes('role')).toBe('alert')
  })

  it('con elaborazioni le ricorda: il mese appena concluso, altrimenti il totale', async () => {
    installBridge()
    const wrapper = attach()
    await flushPromises()
    expect(wrapper.get('[data-testid="appeal-processed"]').text()).toContain(
      'Il mese scorso PDFix ha portato a termine 37 elaborazioni per te.',
    )
    expect(wrapper.get('[data-testid="appeal-processed"]').text()).toContain('solo su questo computer')
    expect(wrapper.find('[data-testid="appeal-generic"]').exists()).toBe(false)

    await wrapper.setProps({ appeal: { ...APPEAL, processed: { month: 0, total: 1 } } })
    expect(wrapper.get('[data-testid="appeal-processed"]').text()).toContain(
      'Finora PDFix ha portato a termine un’elaborazione per te.',
    )

    await wrapper.setProps({ appeal: { ...APPEAL, processed: { month: 1, total: 1 } } })
    expect(wrapper.get('[data-testid="appeal-processed"]').text()).toContain('Il mese scorso PDFix ha portato a termine un’elaborazione per te.')
  })

  it('senza elaborazioni usa una formula generica, senza numeri', async () => {
    installBridge()
    const wrapper = attach({ appeal: { ...APPEAL, processed: { month: 0, total: 0 } } })
    await flushPromises()
    expect(wrapper.find('[data-testid="appeal-processed"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="appeal-generic"]').text()).toContain('Se PDFix ti è stato utile')
    expect(wrapper.get('[data-testid="appeal-message"]').text()).not.toMatch(/elaborazion/)
  })

  it('senza una voce nota nel dizionario la riga «in arrivo» non compare', async () => {
    installBridge()
    const wrapper = attach({ appeal: { ...APPEAL, upcoming: 'inesistente' } })
    await flushPromises()
    expect(wrapper.find('[data-testid="appeal-upcoming"]').exists()).toBe(false)
  })

  it('la voce «in arrivo» indicata dal main esiste in entrambe le lingue', () => {
    expect(dictionaries.it[`appeal.upcoming.${UPCOMING_FEATURE}`]).toBeTruthy()
    expect(dictionaries.en[`appeal.upcoming.${UPCOMING_FEATURE}`]).toBeTruthy()
  })

  it('parla inglese', async () => {
    installBridge()
    useI18n().setLanguage('en')
    const wrapper = attach({ appeal: { ...APPEAL, processed: { month: 1234, total: 5000 } } })
    await flushPromises()
    const text = dialog().textContent
    expect(text).toContain('PDFix lives thanks to the people who use it')
    expect(text).toContain('Hi, I’m Lorenzo')
    expect(wrapper.get('[data-testid="appeal-processed"]').text()).toContain('Last month PDFix completed 1,234 tasks for you.')
    expect(byTestId('appeal-amount-10').textContent).toContain('€10')
    expect(byTestId('appeal-amount-10').textContent).toContain('Suggested')
    expect(byTestId('appeal-not-now').textContent.trim()).toBe('Not now')
    expect(byTestId('appeal-other').textContent.trim()).toBe('Other amount')
    expect(byTestId('appeal-signature').textContent).toBe('— Lorenzo, PDFix developer')
    expect(byTestId('appeal-note').textContent).toContain('works exactly the same whether you donate or not')
  })

  it('ha le stesse chiavi appeal.* nelle due lingue', () => {
    const keys = (language) => Object.keys(dictionaries[language]).filter((key) => key.startsWith('appeal.')).sort()
    expect(keys('en')).toEqual(keys('it'))
    expect(keys('it').length).toBeGreaterThan(20)
  })
})

describe('App e invito mensile', () => {
  afterEach(() => {
    delete globalThis.window.pdfix
  })

  it('chiede una volta all avvio e non mostra nulla se il main dice di no', async () => {
    const { bridge } = installBridge()
    const wrapper = mount(App)
    await flushPromises()
    expect(bridge.appeal).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[data-testid="donation-appeal"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('mostra l invito quando il main lo decide e lo chiude con «Non ora»', async () => {
    installBridge({ appeal: vi.fn(async () => APPEAL) })
    const wrapper = mount(App, { attachTo: document.body })
    await flushPromises()
    expect(wrapper.find('[data-testid="donation-appeal"]').exists()).toBe(true)
    await wrapper.get('[data-testid="appeal-not-now"]').trigger('click')
    expect(wrapper.find('[data-testid="donation-appeal"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('aspetta che un altro dialogo si chiuda prima di comparire', async () => {
    let answer
    installBridge({ appeal: vi.fn(() => new Promise((resolve) => (answer = resolve))) })
    const wrapper = mount(App, { attachTo: document.body })
    await flushPromises()

    await wrapper.get('[data-testid="about-open"]').trigger('click')
    await flushPromises()
    answer(APPEAL)
    await flushPromises()
    expect(wrapper.find('[data-testid="info-dialog"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="donation-appeal"]').exists()).toBe(false)

    await wrapper.get('[data-testid="info-close"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="donation-appeal"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('con l invito aperto le scorciatoie non aprono altri dialoghi', async () => {
    installBridge({ appeal: vi.fn(async () => APPEAL) })
    const wrapper = mount(App, { attachTo: document.body })
    await flushPromises()
    globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: ',', ctrlKey: true }))
    await flushPromises()
    expect(wrapper.find('[data-testid="settings-dialog"]').exists()).toBe(false)
    wrapper.unmount()
  })
})
