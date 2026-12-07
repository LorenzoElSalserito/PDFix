/**
 * Visualizzatore, Sprint 9B prima metà (V.7–V.10) sui componenti veri:
 * richiesta della password, pannello laterale con miniature virtualizzate e
 * indice ad albero, barra di ricerca con Ctrl+F, contatore, opzioni e
 * messaggio per i documenti senza testo.
 *
 * pdf.js non c'è: la sessione è un doppio (`vi.mock` di `viewer/session.js`)
 * con un documento finto che sa disegnare pagine e dare l'indice.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { useI18n } from '../src/composables/useI18n.js'
import { sidebarMemory } from '../src/viewer/sidebar.js'
import { installBridge } from './helpers.js'

const sessions = []

vi.mock('../src/viewer/engine/pdfjs.js', () => ({ loadPdfjs: vi.fn(), loadPdfViewer: vi.fn(), documentOptions: vi.fn() }))

/** Documento finto: pagine A4 che si «disegnano» subito, testo e indice a scelta. */
function fakeDocument({ pages = 3, outline = null, text = true } = {}) {
  const rendered = []
  return {
    numPages: pages,
    rendered,
    getOutline: vi.fn(async () => outline),
    getDestination: vi.fn(async () => null),
    getPageIndex: vi.fn(async () => 0),
    getPage: vi.fn(async (pageNumber) => ({
      rotate: 0,
      getViewport: ({ scale, rotation }) => {
        const turned = rotation % 180 !== 0
        return { width: (turned ? 842 : 595) * scale, height: (turned ? 595 : 842) * scale }
      },
      render: vi.fn(() => {
        rendered.push(pageNumber)
        return { promise: Promise.resolve(), cancel: vi.fn() }
      }),
      cleanup: vi.fn(),
      getTextContent: async () => ({ items: text ? [{ str: `Pagina ${pageNumber}` }] : [] }),
    })),
  }
}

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
        linkService: { goToDestination: vi.fn(async () => {}) },
        find: vi.fn(),
        closeFind: vi.fn(),
        open: vi.fn(
          () =>
            new Promise((resolve, reject) => {
              settle = { resolve, reject }
            }),
        ),
        close: vi.fn(async () => settle?.reject(new original.SessionClosedError())),
        finish(document = fakeDocument()) {
          session.document = document
          session.viewer = {
            pagesCount: document.numPages,
            currentPageNumber: 1,
            currentScale: 1,
            currentScaleValue: 'auto',
            pagesRotation: 0,
            updateScale: vi.fn(),
            scrollPageIntoView: vi.fn(),
            getPageView: () => ({ viewport: { width: 595, height: 842, rotation: 0 } }),
          }
          options.onEvent('pagesinit', {})
          settle.resolve({ name: 'a.pdf', size: 10, pageCount: document.numPages })
        },
        emit: (name, event) => options.onEvent(name, event),
      }
      sessions.push(session)
      return session
    },
  }
})

import ViewerDialog from '../src/viewer/ViewerDialog.vue'

const DOCUMENT = { path: '/tmp/a.pdf', name: 'a.pdf' }
const wrappers = []

async function mountOpen() {
  const { bridge } = installBridge()
  const wrapper = mount(ViewerDialog, { props: { document: DOCUMENT }, attachTo: globalThis.document.body })
  wrappers.push(wrapper)
  await flushPromises()
  return { wrapper, bridge, session: sessions.at(-1) }
}

async function mountReady(document) {
  const mounted = await mountOpen()
  mounted.session.finish(document)
  await flushPromises()
  return mounted
}

const byTestId = (wrapper, id) => wrapper.get(`[data-testid="${id}"]`)
const press = (key, extra = {}) =>
  globalThis.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra }))

beforeEach(() => {
  sessions.length = 0
  sidebarMemory.reset()
})

afterEach(() => {
  while (wrappers.length) wrappers.pop().unmount()
  document.body.innerHTML = ''
  useI18n().setLanguage('it')
})

describe('password (V.7)', () => {
  it('chiede la password nel visualizzatore, la passa a pdf.js e non la conserva nello stato', async () => {
    const { wrapper, session } = await mountOpen()
    const answer = session.options.onPassword('need')
    await flushPromises()

    const prompt = byTestId(wrapper, 'viewer-password')
    expect(prompt.attributes('data-reason')).toBe('need')
    const input = byTestId(wrapper, 'viewer-password-input')
    expect(input.attributes('type')).toBe('password')
    expect(input.attributes('autocomplete')).toBe('off')
    expect(document.activeElement).toBe(input.element)
    expect(prompt.text()).toContain('a.pdf')
    expect(byTestId(wrapper, 'viewer-password-submit').attributes('disabled')).toBeDefined()

    // Mostra/nascondi: pulsante a due stati con nome accessibile.
    const toggle = byTestId(wrapper, 'viewer-password-toggle')
    expect(toggle.attributes('aria-label')).toBe('Mostra la password')
    expect(toggle.attributes('aria-pressed')).toBe('false')
    await toggle.trigger('click')
    expect(toggle.attributes('aria-pressed')).toBe('true')
    expect(input.attributes('type')).toBe('text')

    await input.setValue('segreta')
    await prompt.trigger('submit')
    await expect(answer).resolves.toBe('segreta')
    expect(input.element.value).toBe('')
    expect(byTestId(wrapper, 'viewer-password-submit').text()).toBe('Verifica…')
    expect(JSON.stringify(wrapper.vm.viewer.state)).not.toContain('segreta')
  })

  it('password errata: messaggio, campo di nuovo attivo; poi il documento si apre', async () => {
    const { wrapper, session } = await mountOpen()
    session.options.onPassword('need')
    await flushPromises()
    await byTestId(wrapper, 'viewer-password-input').setValue('sbagliata')
    await byTestId(wrapper, 'viewer-password').trigger('submit')

    session.options.onPassword('incorrect')
    await flushPromises()
    const error = byTestId(wrapper, 'viewer-password-error')
    expect(error.attributes('role')).toBe('alert')
    expect(error.text()).toContain('Password errata')
    expect(byTestId(wrapper, 'viewer-password-input').attributes('aria-invalid')).toBe('true')

    session.finish()
    await flushPromises()
    expect(wrapper.find('[data-testid="viewer-password"]').exists()).toBe(false)
    expect(wrapper.vm.viewer.state.status).toBe('ready')
    // Il focus non resta sul pulsante sparito: va al documento, così Esc chiude ancora.
    expect(document.activeElement?.getAttribute('data-testid')).toBe('viewer-document')
  })

  it('Annulla chiude il visualizzatore e risponde null a pdf.js', async () => {
    const { wrapper, session } = await mountOpen()
    const answer = session.options.onPassword('need')
    await flushPromises()
    await byTestId(wrapper, 'viewer-password-cancel').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
    await wrapper.setProps({ document: null })
    await flushPromises()
    await expect(answer).resolves.toBeNull()
    expect(session.close).toHaveBeenCalled()
  })

  it('in inglese la richiesta parla inglese', async () => {
    useI18n().setLanguage('en')
    const { wrapper, session } = await mountOpen()
    session.options.onPassword('need')
    await flushPromises()
    expect(byTestId(wrapper, 'viewer-password').text()).toContain('Protected document')
    expect(byTestId(wrapper, 'viewer-password-toggle').attributes('aria-label')).toBe('Show password')
  })
})

describe('pannello laterale e miniature (V.8)', () => {
  it('si apre e chiude dalla barra; la scelta vale per la sessione dell app', async () => {
    const { wrapper } = await mountReady()
    const toggle = byTestId(wrapper, 'viewer-sidebar-toggle')
    expect(toggle.attributes('aria-pressed')).toBe('true')
    expect(toggle.attributes('aria-controls')).toBe(byTestId(wrapper, 'viewer-sidebar').attributes('id'))
    await toggle.trigger('click')
    expect(wrapper.find('[data-testid="viewer-sidebar"]').exists()).toBe(false)
    expect(toggle.attributes('aria-pressed')).toBe('false')

    const again = await mountReady()
    expect(again.wrapper.find('[data-testid="viewer-sidebar"]').exists()).toBe(false)
  })

  it('su 1000 pagine monta poche miniature, con totale e posizione per le tecnologie assistive', async () => {
    const document = fakeDocument({ pages: 1000 })
    const { wrapper } = await mountReady(document)
    const list = byTestId(wrapper, 'viewer-thumbnails')
    expect(list.attributes('role')).toBe('listbox')
    const options = wrapper.findAll('[data-testid="viewer-thumbnail"]')
    expect(options.length).toBeGreaterThan(0)
    expect(options.length).toBeLessThan(20)
    expect(options[0].attributes('aria-setsize')).toBe('1000')
    expect(options[0].attributes('aria-selected')).toBe('true')
    // Si disegnano solo le miniature montate.
    await flushPromises()
    expect(document.rendered.length).toBe(options.length)
    expect(wrapper.find('.pdfix-thumb canvas').exists()).toBe(true)
  })

  it('clic, frecce, Fine e Invio portano alla pagina; la corrente resta evidenziata', async () => {
    const { wrapper, session } = await mountReady(fakeDocument({ pages: 1000 }))
    await wrapper.findAll('[data-testid="viewer-thumbnail"]')[2].trigger('click')
    expect(session.viewer.currentPageNumber).toBe(3)

    const list = byTestId(wrapper, 'viewer-thumbnails')
    await list.trigger('focus')
    await list.trigger('keydown', { key: 'ArrowDown' })
    await list.trigger('keydown', { key: 'Enter' })
    expect(session.viewer.currentPageNumber).toBe(4)

    await list.trigger('keydown', { key: 'End' })
    await flushPromises()
    const last = wrapper.get('[data-page="1000"]')
    expect(list.attributes('aria-activedescendant')).toBe(last.attributes('id'))
    await list.trigger('keydown', { key: ' ' })
    expect(session.viewer.currentPageNumber).toBe(1000)

    session.emit('pagechanging', { pageNumber: 1000 })
    await flushPromises()
    expect(wrapper.get('[data-page="1000"]').attributes('aria-selected')).toBe('true')
  })

  it('il focus dato da un clic non fa scorrere la lista fra pressione e rilascio', async () => {
    const { wrapper } = await mountReady(fakeDocument({ pages: 1000 }))
    const scroller = byTestId(wrapper, 'viewer-thumbnails-scroller').element
    const list = byTestId(wrapper, 'viewer-thumbnails')
    scroller.scrollTop = 5000
    await list.trigger('pointerdown')
    await list.trigger('focus')
    expect(scroller.scrollTop).toBe(5000)

    // Da tastiera invece la pagina corrente (1) torna in vista.
    await list.trigger('blur')
    await list.trigger('focus')
    expect(scroller.scrollTop).toBe(0)
  })

  it('senza indice c è solo la scheda Miniature', async () => {
    const { wrapper } = await mountReady(fakeDocument({ outline: null }))
    expect(wrapper.findAll('[role="tab"]').map((tab) => tab.text())).toEqual(['Miniature'])
  })

  it('su una finestra stretta parte chiuso, si sovrappone ed Esc lo chiude senza chiudere il visualizzatore', async () => {
    const matchMedia = vi.spyOn(globalThis, 'matchMedia').mockImplementation((query) => ({
      matches: query.includes('max-width'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }))
    try {
      const { wrapper } = await mountReady()
      expect(wrapper.find('[data-testid="viewer-sidebar"]').exists()).toBe(false)
      await byTestId(wrapper, 'viewer-sidebar-toggle').trigger('click')
      await flushPromises()
      const sidebar = byTestId(wrapper, 'viewer-sidebar')
      expect(sidebar.attributes('data-overlay')).toBe('true')
      expect(sidebar.classes()).toContain('z-30')
      await sidebar.trigger('keydown', { key: 'Escape' })
      expect(wrapper.find('[data-testid="viewer-sidebar"]').exists()).toBe(false)
      expect(wrapper.emitted('close')).toBeUndefined()
      // Sulle finestre strette la scelta non diventa la preferenza della sessione.
      expect(sidebarMemory.open).toBe(true)
    } finally {
      matchMedia.mockRestore()
    }
  })
})

describe('indice (V.9)', () => {
  const OUTLINE = [
    { title: 'Introduzione', dest: [0], items: [] },
    { title: 'Capitolo', dest: [1], items: [{ title: 'Sezione', dest: [2], items: [] }] },
  ]

  async function openOutline() {
    const mounted = await mountReady(fakeDocument({ outline: OUTLINE }))
    await flushPromises()
    await byTestId(mounted.wrapper, 'viewer-tab-outline').trigger('click')
    return mounted
  }

  it('la scheda Indice compare con l albero ARIA delle voci', async () => {
    const { wrapper } = await openOutline()
    expect(byTestId(wrapper, 'viewer-tab-outline').attributes('aria-selected')).toBe('true')
    const tree = byTestId(wrapper, 'viewer-outline')
    expect(tree.attributes('role')).toBe('tree')
    const items = wrapper.findAll('[data-testid="viewer-outline-item"]')
    expect(items.map((item) => item.text())).toEqual(['Introduzione1', 'Capitolo2'])
    expect(items[1].attributes()).toMatchObject({ role: 'treeitem', 'aria-level': '1', 'aria-expanded': 'false', 'aria-posinset': '2', 'aria-setsize': '2' })
    expect(items[0].attributes('tabindex')).toBe('0')
    expect(items[0].attributes('aria-current')).toBe('location')
  })

  it('frecce aprono, chiudono e scorrono; Invio e clic vanno alla destinazione', async () => {
    const { wrapper, session } = await openOutline()
    const item = (index) => wrapper.findAll('[data-testid="viewer-outline-item"]')[index]
    await item(0).trigger('keydown', { key: 'ArrowDown' })
    await flushPromises()
    expect(document.activeElement).toBe(item(1).element)
    await item(1).trigger('keydown', { key: 'ArrowRight' })
    expect(item(1).attributes('aria-expanded')).toBe('true')
    expect(item(2).text()).toContain('Sezione')
    expect(item(2).attributes('aria-level')).toBe('2')
    await item(1).trigger('keydown', { key: 'ArrowRight' })
    await flushPromises()
    expect(document.activeElement).toBe(item(2).element)
    await item(2).trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(session.viewer.scrollPageIntoView).toHaveBeenLastCalledWith({ pageNumber: 3, destArray: null })
    await item(2).trigger('keydown', { key: 'ArrowLeft' })
    await flushPromises()
    expect(document.activeElement).toBe(item(1).element)
    await item(1).trigger('keydown', { key: 'ArrowLeft' })
    expect(item(1).attributes('aria-expanded')).toBe('false')
    await item(0).trigger('click')
    await flushPromises()
    expect(session.viewer.scrollPageIntoView).toHaveBeenLastCalledWith({ pageNumber: 1, destArray: null })
  })

  it('la voce attivata da tastiera tiene il focus: il salto non passa dal link service di pdf.js', async () => {
    // PDFLinkService.goToDestination sposta il focus sullo strato di testo della pagina di arrivo.
    const { wrapper, session } = await openOutline()
    const item = (index) => wrapper.findAll('[data-testid="viewer-outline-item"]')[index]
    item(1).element.focus()
    await item(1).trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(session.viewer.scrollPageIntoView).toHaveBeenLastCalledWith({ pageNumber: 2, destArray: null })
    expect(session.linkService.goToDestination).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(item(1).element)
  })

  it('una destinazione con nome si risolve e porta posizione e zoom; una irrisolvibile non sposta nulla', async () => {
    const reference = { num: 7, gen: 0 }
    const explicit = [reference, { name: 'XYZ' }, 0, 400, null]
    const pdf = fakeDocument({
      outline: [
        { title: 'Con nome', dest: 'capitolo', items: [] },
        { title: 'Rotta', dest: 'manca', items: [] },
      ],
    })
    pdf.getDestination.mockImplementation(async (name) => (name === 'capitolo' ? explicit : null))
    pdf.getPageIndex.mockImplementation(async (ref) => (ref === reference ? 2 : 0))
    const { wrapper, session } = await mountReady(pdf)
    await flushPromises()
    await byTestId(wrapper, 'viewer-tab-outline').trigger('click')
    const items = wrapper.findAll('[data-testid="viewer-outline-item"]')
    await items[0].trigger('click')
    await flushPromises()
    expect(session.viewer.scrollPageIntoView).toHaveBeenLastCalledWith({ pageNumber: 3, destArray: explicit })
    session.viewer.scrollPageIntoView.mockClear()
    await items[1].trigger('click')
    await flushPromises()
    expect(session.viewer.scrollPageIntoView).not.toHaveBeenCalled()
  })

  it('in inglese la scheda si chiama Contents', async () => {
    useI18n().setLanguage('en')
    const { wrapper } = await mountReady(fakeDocument({ outline: OUTLINE }))
    await flushPromises()
    expect(wrapper.findAll('[role="tab"]').map((tab) => tab.text())).toEqual(['Thumbnails', 'Contents'])
  })
})

describe('ricerca (V.10)', () => {
  const lastFind = (session) => session.find.mock.calls.at(-1)[0]

  it('Ctrl+F apre la barra e mette il focus nel campo; Esc la chiude senza chiudere il visualizzatore', async () => {
    const { wrapper, session } = await mountReady()
    expect(wrapper.find('[data-testid="viewer-find"]').exists()).toBe(false)
    press('f', { ctrlKey: true })
    await flushPromises()
    const input = byTestId(wrapper, 'viewer-find-input')
    expect(document.activeElement).toBe(input.element)
    expect(byTestId(wrapper, 'viewer-find-toggle').attributes('aria-pressed')).toBe('true')
    expect(byTestId(wrapper, 'viewer-find').attributes('role')).toBe('search')

    await input.trigger('keydown', { key: 'Escape' })
    await flushPromises()
    expect(wrapper.find('[data-testid="viewer-find"]').exists()).toBe(false)
    expect(session.closeFind).toHaveBeenCalled()
    expect(wrapper.emitted('close')).toBeUndefined()
  })

  it('cerca mentre si scrive, conta «n di N», Invio/Maiusc+Invio e F3 navigano', async () => {
    const { wrapper, session } = await mountReady()
    await byTestId(wrapper, 'viewer-find-toggle').trigger('click')
    await flushPromises()
    const input = byTestId(wrapper, 'viewer-find-input')
    await input.setValue('Pagina')
    expect(lastFind(session)).toMatchObject({ type: '', query: 'Pagina', caseSensitive: false, entireWord: false, highlightAll: true })
    expect(byTestId(wrapper, 'viewer-find-status').text()).toBe('Ricerca…')

    session.emit('updatefindcontrolstate', { status: 'found', rawQuery: 'Pagina', matchesCount: { current: 1, total: 3 } })
    await flushPromises()
    expect(byTestId(wrapper, 'viewer-find-status').text()).toBe('1 di 3')
    expect(byTestId(wrapper, 'viewer-find-announcer').text()).toBe('Risultato 1 di 3')

    await input.trigger('keydown', { key: 'Enter' })
    expect(lastFind(session)).toMatchObject({ type: 'again', findPrevious: false })
    await input.trigger('keydown', { key: 'Enter', shiftKey: true })
    expect(lastFind(session)).toMatchObject({ type: 'again', findPrevious: true })
    press('F3')
    expect(lastFind(session)).toMatchObject({ type: 'again', findPrevious: false })
    press('F3', { shiftKey: true })
    expect(lastFind(session)).toMatchObject({ type: 'again', findPrevious: true })
    await byTestId(wrapper, 'viewer-find-next').trigger('click')
    expect(lastFind(session)).toMatchObject({ type: 'again', findPrevious: false })

    // Una risposta per una parola già superata non sporca il contatore.
    session.emit('updatefindcontrolstate', { status: 'notFound', rawQuery: 'Pag', matchesCount: { current: 0, total: 0 } })
    await flushPromises()
    expect(byTestId(wrapper, 'viewer-find-status').text()).toBe('1 di 3')
  })

  it('opzioni: maiuscole, parola intera ed evidenzia tutte sono interruttori che rifanno la ricerca', async () => {
    const { wrapper, session } = await mountReady()
    press('f', { ctrlKey: true })
    await flushPromises()
    await byTestId(wrapper, 'viewer-find-input').setValue('pagina')
    const option = (name) => byTestId(wrapper, `viewer-find-${name}`)
    expect(option('highlightAll').attributes('aria-pressed')).toBe('true')
    await option('caseSensitive').trigger('click')
    expect(option('caseSensitive').attributes('aria-pressed')).toBe('true')
    expect(lastFind(session)).toMatchObject({ type: 'casesensitivitychange', caseSensitive: true, query: 'pagina' })
    await option('entireWord').trigger('click')
    expect(lastFind(session)).toMatchObject({ type: 'entirewordchange', entireWord: true, caseSensitive: true })
    await option('highlightAll').trigger('click')
    expect(lastFind(session)).toMatchObject({ type: 'highlightallchange', highlightAll: false })
  })

  it('nessun risultato in un documento senza testo: lo dice e cita l OCR', async () => {
    const { wrapper, session } = await mountReady(fakeDocument({ text: false }))
    press('f', { ctrlKey: true })
    await flushPromises()
    await byTestId(wrapper, 'viewer-find-input').setValue('contratto')
    session.emit('updatefindcontrolstate', { status: 'notFound', rawQuery: 'contratto', matchesCount: { current: 0, total: 0 } })
    await flushPromises()
    expect(byTestId(wrapper, 'viewer-find-status').text()).toBe('Nessun risultato')
    const message = byTestId(wrapper, 'viewer-find-notext')
    expect(message.text()).toContain('OCR')
    expect(byTestId(wrapper, 'viewer-find-previous').attributes('disabled')).toBeDefined()
  })

  it('in un documento con testo «nessun risultato» resta solo quello', async () => {
    const { wrapper, session } = await mountReady(fakeDocument({ text: true }))
    press('f', { ctrlKey: true })
    await flushPromises()
    await byTestId(wrapper, 'viewer-find-input').setValue('assente')
    session.emit('updatefindcontrolstate', { status: 'notFound', rawQuery: 'assente', matchesCount: { current: 0, total: 0 } })
    await flushPromises()
    expect(byTestId(wrapper, 'viewer-find-status').text()).toBe('Nessun risultato')
    expect(wrapper.find('[data-testid="viewer-find-notext"]').exists()).toBe(false)
  })

  it('Ctrl+F non fa nulla finché il documento si apre; dopo la chiusura non ascolta più', async () => {
    const { wrapper } = await mountOpen()
    press('f', { ctrlKey: true })
    await flushPromises()
    expect(wrapper.find('[data-testid="viewer-find"]').exists()).toBe(false)
    expect(byTestId(wrapper, 'viewer-find-toggle').attributes('disabled')).toBeDefined()
    await wrapper.setProps({ document: null })
    const event = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, cancelable: true })
    globalThis.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })

  it('in inglese la barra parla inglese', async () => {
    useI18n().setLanguage('en')
    const { wrapper, session } = await mountReady()
    press('f', { ctrlKey: true })
    await flushPromises()
    expect(byTestId(wrapper, 'viewer-find-input').attributes('aria-label')).toBe('Text to find')
    await byTestId(wrapper, 'viewer-find-input').setValue('Page')
    session.emit('updatefindcontrolstate', { status: 'found', rawQuery: 'Page', matchesCount: { current: 2, total: 5 } })
    await flushPromises()
    expect(byTestId(wrapper, 'viewer-find-status').text()).toBe('2 of 5')
    expect(byTestId(wrapper, 'viewer-find-caseSensitive').text()).toBe('Match case')
  })
})
