/**
 * Seconda metà dello Sprint 9B nei componenti: azioni del banner di successo
 * (V.12), confronto prima/dopo (V.13) ed etichette di pagina nella barra.
 *
 * pdf.js non c'è: la sessione è un doppio (`vi.mock` di `viewer/session.js`),
 * come in `ViewerDialog.test.js`; ogni sessione ricorda il percorso aperto.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { useI18n } from '../src/composables/useI18n.js'
import { installBridge } from './helpers.js'

const sessions = []
/** Etichette di pagina restituite dal prossimo documento (`getPageLabels`). */
let nextLabels = null

vi.mock('../src/viewer/engine/pdfjs.js', () => ({ loadPdfjs: vi.fn(), loadPdfViewer: vi.fn(), documentOptions: vi.fn() }))

vi.mock('../src/viewer/session.js', async (importOriginal) => {
  const original = await importOriginal()
  return {
    ...original,
    createViewerSession: (options) => {
      let settle
      const session = {
        options,
        viewer: null,
        document: null,
        path: null,
        open: vi.fn(
          (path) =>
            new Promise((resolve, reject) => {
              session.path = path
              settle = { resolve, reject }
            }),
        ),
        close: vi.fn(async () => settle?.reject(new original.SessionClosedError())),
        finish(pagesCount = 3) {
          session.viewer = {
            pagesCount,
            currentPageNumber: 1,
            currentScale: 1,
            currentScaleValue: 'auto',
            pagesRotation: 0,
            updateScale: vi.fn(),
            setPageLabels: vi.fn(),
            getPageView: () => null,
          }
          const labels = nextLabels
          session.document = { getPageLabels: vi.fn(async () => labels), getOutline: vi.fn(async () => null) }
          settle.resolve({ name: session.path.split('/').pop(), size: 10, pageCount: pagesCount })
        },
        emit: (name, event) => options.onEvent(name, event),
      }
      sessions.push(session)
      return session
    },
  }
})

import App from '../src/App.vue'
import StatusBanner from '../src/components/StatusBanner.vue'
import ViewerCompare from '../src/viewer/ViewerCompare.vue'
import ViewerDialog from '../src/viewer/ViewerDialog.vue'

const wrappers = []
const byTestId = (wrapper, id) => wrapper.get(`[data-testid="${id}"]`)
const mountTracked = (component, options) => {
  const wrapper = mount(component, { attachTo: globalThis.document.body, ...options })
  wrappers.push(wrapper)
  return wrapper
}

/** Il componente caricato pigramente da `App.vue` compare dopo qualche giro. */
async function settle() {
  for (let index = 0; index < 5; index++) {
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

beforeEach(() => {
  sessions.length = 0
  nextLabels = null
  delete globalThis.window.pdfix
})

afterEach(() => {
  while (wrappers.length) wrappers.pop().unmount()
  document.body.innerHTML = ''
  useI18n().setLanguage('it')
})

describe('StatusBanner: azioni sul risultato', () => {
  const success = { ok: true, output: '/tmp/out/estratte.pdf', pages: 2, bytes: 2048 }

  it('uscita PDF: Apri, Confronta e Mostra nella cartella, con nomi accessibili', async () => {
    const pair = { before: { path: '/tmp/a.pdf', name: 'a.pdf' }, after: { path: '/tmp/out/estratte.pdf', name: 'estratte.pdf' } }
    const actions = { open: [pair.after], more: 0, folder: false, reveal: pair.after.path, compare: pair }
    const wrapper = mountTracked(StatusBanner, { props: { success, actions } })
    expect(byTestId(wrapper, 'status-open').attributes('aria-label')).toBe('Apri estratte.pdf nel visualizzatore')
    expect(byTestId(wrapper, 'status-open').text()).toBe('Apri')
    expect(byTestId(wrapper, 'status-compare').text()).toBe('Confronta')
    expect(byTestId(wrapper, 'status-reveal').text()).toBe('Mostra nella cartella')
    // Le azioni stanno nella regione dell'esito, dopo il testo: si leggono nell'ordine giusto.
    expect(wrapper.get('[role="status"]').find('[data-testid="status-actions"]').exists()).toBe(true)

    await byTestId(wrapper, 'status-open').trigger('click')
    await byTestId(wrapper, 'status-compare').trigger('click')
    await byTestId(wrapper, 'status-reveal').trigger('click')
    expect(wrapper.emitted('open')).toEqual([[pair.after]])
    expect(wrapper.emitted('compare')).toEqual([[pair]])
    expect(wrapper.emitted('reveal')).toEqual([['/tmp/out/estratte.pdf']])
  })

  it('uscita a cartella: elenco breve apribile, «e altri N», mostra nella cartella', async () => {
    const open = ['a', 'b', 'c', 'd', 'e'].map((name) => ({ path: `/tmp/parti/${name}.pdf`, name: `${name}.pdf` }))
    const actions = { open, more: 2, folder: true, reveal: open[0].path, compare: null }
    const wrapper = mountTracked(StatusBanner, {
      props: { success: { ok: true, output: '/tmp/parti', outputs: open.map((entry) => entry.path), pages: 7, bytes: 1 }, actions },
    })
    const list = byTestId(wrapper, 'status-outputs')
    expect(list.element.tagName).toBe('UL')
    expect(list.attributes('aria-labelledby')).toBeTruthy()
    const items = wrapper.findAll('[data-testid="status-open-output"]')
    expect(items.map((item) => item.attributes('aria-label'))).toEqual(open.map((entry) => `Apri ${entry.name} nel visualizzatore`))
    expect(byTestId(wrapper, 'status-more-outputs').text()).toBe('e altri 2')
    expect(wrapper.find('[data-testid="status-open"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="status-compare"]').exists()).toBe(false)
    await items[2].trigger('click')
    expect(wrapper.emitted('open')).toEqual([[open[2]]])
  })

  it('uscita non PDF: solo «Mostra nella cartella»; nessuna azione senza esito', () => {
    const actions = { open: [], more: 0, folder: false, reveal: '/tmp/campi.json', compare: null }
    const wrapper = mountTracked(StatusBanner, { props: { success: { ok: true, output: '/tmp/campi.json', pages: 1, bytes: 9 }, actions } })
    expect(wrapper.findAll('[data-testid="status-actions"] button').map((button) => button.attributes('data-testid'))).toEqual(['status-reveal'])
    const empty = mountTracked(StatusBanner, { props: { success: null } })
    expect(empty.find('[data-testid="status-actions"]').exists()).toBe(false)
  })

  it('in inglese', () => {
    useI18n().setLanguage('en')
    const actions = { open: [{ path: '/r.pdf', name: 'r.pdf' }], more: 0, folder: false, reveal: '/r.pdf', compare: null }
    const wrapper = mountTracked(StatusBanner, { props: { success: { ok: true, output: '/r.pdf', pages: 1, bytes: 1 }, actions } })
    expect(byTestId(wrapper, 'status-open').text()).toBe('Open')
    expect(byTestId(wrapper, 'status-reveal').text()).toBe('Show in folder')
  })
})

describe('App: dal banner al visualizzatore', () => {
  async function runConvert(overrides = {}) {
    const { bridge } = installBridge({
      chooseFiles: vi.fn(async () => [{ path: '/tmp/a.pdf', name: 'a.pdf', size: 1024 }]),
      run: vi.fn(async () => ({ ok: true, output: '/tmp/out/a_pdfa.pdf', pages: 3, bytes: 4096, pdfa: true })),
      ...overrides,
    })
    const wrapper = mountTracked(App)
    await flushPromises()
    await byTestId(wrapper, 'uploader').trigger('click')
    await flushPromises()
    await byTestId(wrapper, 'action-convert').trigger('click')
    await flushPromises()
    return { wrapper, bridge }
  }

  it('«Apri» mostra il risultato nel visualizzatore', async () => {
    const { wrapper } = await runConvert()
    await byTestId(wrapper, 'status-open').trigger('click')
    await settle()
    expect(document.querySelector('[data-testid="viewer-dialog"]')).not.toBeNull()
    expect(sessions.at(-1).open).toHaveBeenCalledWith('/tmp/out/a_pdfa.pdf')
  })

  it('«Confronta» apre originale e risultato affiancati', async () => {
    const { wrapper } = await runConvert()
    await byTestId(wrapper, 'status-compare').trigger('click')
    await settle()
    expect(document.querySelector('[data-testid="viewer-compare"]')).not.toBeNull()
    expect(sessions.map((session) => session.path)).toEqual(['/tmp/a.pdf', '/tmp/out/a_pdfa.pdf'])
  })

  it('«Mostra nella cartella» passa dal main; un rifiuto si legge accanto all esito', async () => {
    const refusal = { ok: false, code: 'files.notAllowed', params: { path: '/tmp/out/a_pdfa.pdf' }, error: 'File non autorizzato' }
    const { wrapper, bridge } = await runConvert({ revealFile: vi.fn(async () => refusal) })
    await byTestId(wrapper, 'status-reveal').trigger('click')
    await flushPromises()
    expect(bridge.revealFile).toHaveBeenCalledWith('/tmp/out/a_pdfa.pdf')
    expect(byTestId(wrapper, 'status-error').text()).toContain('File non autorizzato: /tmp/out/a_pdfa.pdf')
    expect(byTestId(wrapper, 'status-success').exists()).toBe(true)
  })

  it('con più file in ingresso il confronto non c è', async () => {
    installBridge({ run: vi.fn(async () => ({ ok: true, output: '/tmp/unito.pdf', pages: 6, bytes: 1 })) })
    const wrapper = mountTracked(App)
    await flushPromises()
    await byTestId(wrapper, 'uploader').trigger('click')
    await flushPromises()
    await byTestId(wrapper, 'action-merge').trigger('click')
    await flushPromises()
    expect(byTestId(wrapper, 'status-open').exists()).toBe(true)
    expect(wrapper.find('[data-testid="status-compare"]').exists()).toBe(false)
  })
})

describe('ViewerCompare', () => {
  const PAIR = { before: { path: '/tmp/a.pdf', name: 'a.pdf' }, after: { path: '/tmp/out/b.pdf', name: 'b.pdf' } }

  async function mountCompare() {
    const { bridge, listeners } = installBridge()
    const wrapper = mountTracked(ViewerCompare, { props: { pair: PAIR } })
    await flushPromises()
    return { wrapper, bridge, listeners }
  }

  async function finishBoth() {
    for (const session of sessions) session.finish()
    await flushPromises()
    for (const session of sessions) session.emit('scalechanging', { scale: 1, presetValue: 'auto' })
    await flushPromises()
  }

  it('due documenti etichettati «Prima» e «Dopo» in un dialogo a tutta finestra', async () => {
    const { wrapper, bridge } = await mountCompare()
    const dialog = wrapper.get('[role="dialog"]')
    expect(dialog.attributes('aria-labelledby')).toBe(byTestId(wrapper, 'viewer-compare-title').attributes('id'))
    expect(byTestId(wrapper, 'viewer-compare-title').text()).toBe('Prima e dopo: b.pdf')
    expect(byTestId(wrapper, 'viewer-compare-label-before').text()).toBe('Prima')
    expect(byTestId(wrapper, 'viewer-compare-label-after').text()).toBe('Dopo')
    expect(sessions.map((session) => session.path)).toEqual(['/tmp/a.pdf', '/tmp/out/b.pdf'])
    expect(bridge.viewer.setPresence).toHaveBeenCalledWith(true)
    // Il focus entra nel primo documento.
    expect(document.activeElement?.getAttribute('data-testid')).toBe('viewer-document')
    expect(byTestId(wrapper, 'viewer-compare-before').element.contains(document.activeElement)).toBe(true)
  })

  it('l interruttore della sincronizzazione dice il suo stato; lo zoom di un pannello guida l altro', async () => {
    const { wrapper } = await mountCompare()
    await finishBoth()
    const toggle = byTestId(wrapper, 'viewer-compare-sync')
    expect(toggle.attributes('aria-pressed')).toBe('true')
    expect(toggle.attributes('title')).toBe('Scorrimento e zoom insieme nei due documenti')

    await byTestId(wrapper, 'viewer-compare-zoom-in-after').trigger('click')
    const [before, after] = sessions
    expect(after.viewer.currentScale).toBe(1.25)
    after.emit('scalechanging', { scale: 1.25 })
    await flushPromises()
    expect(before.viewer.currentScale).toBe(1.25)
    // pdf.js conferma la nuova scala con il suo evento.
    before.emit('scalechanging', { scale: 1.25 })
    await flushPromises()
    expect(byTestId(wrapper, 'viewer-compare-zoom-before').text()).toBe('125 %')

    await toggle.trigger('click')
    expect(toggle.attributes('aria-pressed')).toBe('false')
    await byTestId(wrapper, 'viewer-compare-zoom-in-before').trigger('click')
    expect(before.viewer.currentScale).toBe(1.5)
    before.emit('scalechanging', { scale: 1.5 })
    await flushPromises()
    expect(after.viewer.currentScale).toBe(1.25)
  })

  it('le scorciatoie di zoom del menu vanno al pannello in uso; Esc chiude', async () => {
    const { wrapper, listeners, bridge } = await mountCompare()
    await finishBoth()
    listeners.menu.forEach((listener) => listener('zoom-reset'))
    expect(sessions[0].viewer.currentScaleValue).toBe('page-actual')
    await wrapper.get('[role="dialog"]').trigger('keydown', { key: 'Escape' })
    expect(wrapper.emitted('close')).toHaveLength(1)
    await wrapper.setProps({ pair: null })
    expect(bridge.viewer.setPresence).toHaveBeenLastCalledWith(false)
  })

  it('finestra stretta: i pannelli si alternano con due schede, senza perdere l altro', async () => {
    const matchMedia = globalThis.matchMedia
    globalThis.matchMedia = (query) => ({ matches: true, media: query, addEventListener() {}, removeEventListener() {} })
    try {
      const { wrapper } = await mountCompare()
      expect(byTestId(wrapper, 'viewer-compare-panes').attributes('data-layout')).toBe('tabs')
      const tabs = wrapper.findAll('[role="tab"]')
      expect(tabs.map((tab) => tab.text())).toEqual(['Prima', 'Dopo'])
      expect(tabs[0].attributes('aria-selected')).toBe('true')
      const after = byTestId(wrapper, 'viewer-compare-after')
      expect(after.attributes('role')).toBe('tabpanel')
      expect(after.attributes('inert')).toBeDefined()
      expect(after.classes()).toContain('invisible')

      await tabs[0].trigger('keydown', { key: 'ArrowRight' })
      expect(tabs[1].attributes('aria-selected')).toBe('true')
      expect(after.attributes('inert')).toBeUndefined()
      expect(byTestId(wrapper, 'viewer-compare-before').attributes('inert')).toBeDefined()
      expect(byTestId(wrapper, 'viewer-compare-announcer').text()).toBe('Mostrato: Dopo')
      // Entrambi i documenti restano aperti: tornare indietro non li ricarica.
      expect(sessions).toHaveLength(2)
    } finally {
      globalThis.matchMedia = matchMedia
    }
  })

  it('in inglese', async () => {
    useI18n().setLanguage('en')
    const { wrapper } = await mountCompare()
    expect(byTestId(wrapper, 'viewer-compare-label-before').text()).toBe('Before')
    expect(byTestId(wrapper, 'viewer-compare-sync').text()).toBe('Sync')
    expect(byTestId(wrapper, 'viewer-compare-close').attributes('aria-label')).toBe('Close the comparison')
  })
})

describe('Etichette di pagina nella barra', () => {
  async function mountWithLabels(labels) {
    nextLabels = labels
    installBridge()
    const wrapper = mountTracked(ViewerDialog, { props: { document: { path: '/tmp/libro.pdf', name: 'libro.pdf' } } })
    await flushPromises()
    sessions.at(-1).finish(labels?.length ?? 3)
    await flushPromises()
    return { wrapper, session: sessions.at(-1) }
  }

  it('mostra «iii (3 di 5)» e salta per etichetta o per numero', async () => {
    const labels = ['i', 'ii', 'iii', '1', '2']
    const { wrapper, session } = await mountWithLabels(labels)
    expect(session.viewer.setPageLabels).toHaveBeenCalledWith(labels)
    const input = byTestId(wrapper, 'viewer-page-input')
    expect(input.element.value).toBe('i')
    expect(input.attributes('aria-label')).toBe('Pagina corrente (etichetta o numero)')
    expect(byTestId(wrapper, 'viewer-page-total').text()).toBe('(1 di 5)')

    session.emit('pagechanging', { pageNumber: 3, pageLabel: 'iii' })
    await flushPromises()
    expect(input.element.value).toBe('iii')
    expect(byTestId(wrapper, 'viewer-page-total').text()).toBe('(3 di 5)')

    await input.setValue('2')
    await input.trigger('keydown', { key: 'Enter' })
    // «2» è l'etichetta della quinta pagina.
    expect(session.viewer.currentPageNumber).toBe(5)
    expect(byTestId(wrapper, 'viewer-announcer').text()).toBe('Pagina 2 (5 di 5)')

    await input.setValue('II')
    await input.trigger('keydown', { key: 'Enter' })
    expect(session.viewer.currentPageNumber).toBe(2)

    await input.setValue('ix')
    await input.trigger('keydown', { key: 'Enter' })
    expect(session.viewer.currentPageNumber).toBe(2)
    expect(input.element.value).toBe('iii')
  })

  it('senza etichette (o con «1, 2, 3») la barra resta «n di N»', async () => {
    const { wrapper, session } = await mountWithLabels(['1', '2', '3'])
    expect(session.viewer.setPageLabels).not.toHaveBeenCalled()
    expect(byTestId(wrapper, 'viewer-page-total').text()).toBe('di 3')
    expect(byTestId(wrapper, 'viewer-page-input').attributes('aria-label')).toBe('Pagina corrente')
  })

  it('in inglese', async () => {
    useI18n().setLanguage('en')
    const { wrapper } = await mountWithLabels(['A', 'B'])
    expect(byTestId(wrapper, 'viewer-page-total').text()).toBe('(1 of 2)')
  })
})
