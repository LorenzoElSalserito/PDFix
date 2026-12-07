/**
 * Guscio del visualizzatore: dialogo a tutta finestra su `BaseDialog`, barra
 * con navigazione, zoom, rotazione e chiusura (tastiera e ARIA), superficie
 * di `PdfViewer` con tasti e Ctrl+rotellina, scorciatoie di zoom del menu
 * instradate al documento, stati di caricamento ed errore.
 *
 * pdf.js non c'è: la sessione è un doppio (`vi.mock` di `viewer/session.js`).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { useI18n } from '../src/composables/useI18n.js'
import { installBridge } from './helpers.js'

const sessions = []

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
        open: vi.fn(
          () =>
            new Promise((resolve, reject) => {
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
          }
          settle.resolve({ name: 'a.pdf', size: 10, pageCount: pagesCount })
        },
        fail(error) {
          settle.reject(error)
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

async function mountOpen(document = DOCUMENT) {
  const { bridge, listeners } = installBridge()
  const wrapper = mount(ViewerDialog, { props: { document }, attachTo: globalThis.document.body })
  wrappers.push(wrapper)
  await flushPromises()
  return { wrapper, bridge, listeners, session: sessions.at(-1) }
}

async function mountReady() {
  const mounted = await mountOpen()
  mounted.session.finish()
  await flushPromises()
  mounted.session.emit('scalechanging', { scale: 1 })
  await flushPromises()
  return mounted
}

const byTestId = (wrapper, id) => wrapper.get(`[data-testid="${id}"]`)

beforeEach(() => {
  sessions.length = 0
})

afterEach(() => {
  while (wrappers.length) wrappers.pop().unmount()
  document.body.innerHTML = ''
  useI18n().setLanguage('it')
})

describe('ViewerDialog: guscio', () => {
  it('è un dialogo modale a tutta finestra, intitolato con il nome del file', async () => {
    const { wrapper, bridge, session } = await mountOpen()
    const dialog = wrapper.get('[role="dialog"]')
    expect(dialog.attributes('aria-modal')).toBe('true')
    const title = byTestId(wrapper, 'viewer-title')
    expect(dialog.attributes('aria-labelledby')).toBe(title.attributes('id'))
    expect(title.text()).toBe('a.pdf')
    expect(dialog.classes()).toContain('h-full')
    expect(session.open).toHaveBeenCalledWith('/tmp/a.pdf')
    // Il menu instrada lo zoom al documento finché il visualizzatore è aperto.
    expect(bridge.viewer.setPresence).toHaveBeenCalledWith(true)
  })

  it('mostra lo scheletro durante l apertura, con i comandi disattivati', async () => {
    const { wrapper } = await mountOpen()
    expect(byTestId(wrapper, 'viewer-loading').attributes('role')).toBe('status')
    expect(byTestId(wrapper, 'viewer-document').attributes('aria-busy')).toBe('true')
    for (const id of ['viewer-next', 'viewer-zoom-in', 'viewer-rotate-cw', 'viewer-page-input']) {
      expect(byTestId(wrapper, id).attributes('disabled'), id).toBeDefined()
    }
    expect(byTestId(wrapper, 'viewer-close').attributes('disabled')).toBeUndefined()
  })

  it('il focus entra sul documento; Esc chiude e il menu torna allo zoom dell interfaccia', async () => {
    const { wrapper, bridge } = await mountOpen()
    expect(document.activeElement).toBe(byTestId(wrapper, 'viewer-document').element)
    await wrapper.get('[role="dialog"]').trigger('keydown', { key: 'Escape' })
    expect(wrapper.emitted('close')).toHaveLength(1)
    await wrapper.setProps({ document: null })
    expect(bridge.viewer.setPresence).toHaveBeenLastCalledWith(false)
  })
})

describe('ViewerDialog: barra', () => {
  it('ogni comando ha un nome accessibile; i gruppi sono etichettati', async () => {
    const { wrapper } = await mountReady()
    const labels = Object.fromEntries(
      ['viewer-prev', 'viewer-next', 'viewer-zoom-out', 'viewer-zoom-in', 'viewer-rotate-ccw', 'viewer-rotate-cw', 'viewer-close'].map(
        (id) => [id, byTestId(wrapper, id).attributes('aria-label')],
      ),
    )
    expect(labels).toEqual({
      'viewer-prev': 'Pagina precedente',
      'viewer-next': 'Pagina successiva',
      'viewer-zoom-out': 'Riduci',
      'viewer-zoom-in': 'Ingrandisci',
      'viewer-rotate-ccw': 'Ruota la vista in senso antiorario',
      'viewer-rotate-cw': 'Ruota la vista in senso orario',
      'viewer-close': 'Chiudi il visualizzatore',
    })
    expect(byTestId(wrapper, 'viewer-page-input').attributes('aria-label')).toBe('Pagina corrente')
    expect(byTestId(wrapper, 'viewer-zoom-in').attributes('aria-keyshortcuts')).toBe('Control+=')
    expect(wrapper.findAll('[role="group"]').map((group) => group.attributes('aria-label'))).toEqual([
      'Navigazione fra le pagine',
      'Ingrandimento',
      'Rotazione della vista',
    ])
    expect(byTestId(wrapper, 'viewer-page-total').text()).toBe('di 3')
  })

  it('il campo pagina salta con Invio e torna alla pagina corrente se il numero non esiste', async () => {
    const { wrapper, session } = await mountReady()
    const input = byTestId(wrapper, 'viewer-page-input')
    await input.setValue('3')
    await input.trigger('keydown', { key: 'Enter' })
    expect(session.viewer.currentPageNumber).toBe(3)
    expect(byTestId(wrapper, 'viewer-announcer').text()).toBe('Pagina 3 di 3')

    await input.setValue('9')
    await input.trigger('keydown', { key: 'Enter' })
    expect(session.viewer.currentPageNumber).toBe(3)
    expect(input.element.value).toBe('1')

    session.emit('pagechanging', { pageNumber: 2 })
    await flushPromises()
    expect(input.element.value).toBe('2')
  })

  it('precedente e successiva si disattivano ai bordi del documento', async () => {
    const { wrapper, session } = await mountReady()
    expect(byTestId(wrapper, 'viewer-prev').attributes('disabled')).toBeDefined()
    await byTestId(wrapper, 'viewer-next').trigger('click')
    expect(session.viewer.currentPageNumber).toBe(2)
    session.emit('pagechanging', { pageNumber: 3 })
    await flushPromises()
    expect(byTestId(wrapper, 'viewer-next').attributes('disabled')).toBeDefined()
    expect(byTestId(wrapper, 'viewer-prev').attributes('disabled')).toBeUndefined()
  })

  it('zoom: −/+ a passi, menu con adattamenti e percentuale sempre visibile, limiti disattivati', async () => {
    const { wrapper, session } = await mountReady()
    const select = byTestId(wrapper, 'viewer-zoom-select')
    expect(select.element.options[0].text).toBe('100 %')
    expect([...select.element.options].map((option) => option.value)).toEqual(
      expect.arrayContaining(['auto', 'page-width', 'page-fit', 'page-actual', '25', '400']),
    )

    await byTestId(wrapper, 'viewer-zoom-in').trigger('click')
    expect(session.viewer.currentScale).toBe(1.25)
    await select.setValue('page-fit')
    expect(session.viewer.currentScaleValue).toBe('page-fit')
    expect(select.element.value).toBe('')

    session.emit('scalechanging', { scale: 4 })
    await flushPromises()
    expect(select.element.options[0].text).toBe('400 %')
    expect(byTestId(wrapper, 'viewer-zoom-in').attributes('disabled')).toBeDefined()
    expect(byTestId(wrapper, 'viewer-announcer').text()).toBe('Ingrandimento al 400 %')
  })

  it('ruota la vista e lo annuncia', async () => {
    const { wrapper, session } = await mountReady()
    await byTestId(wrapper, 'viewer-rotate-cw').trigger('click')
    expect(session.viewer.pagesRotation).toBe(90)
    session.emit('rotationchanging', { pagesRotation: 90 })
    await flushPromises()
    expect(byTestId(wrapper, 'viewer-announcer').text()).toBe('Vista ruotata di 90°')
    await byTestId(wrapper, 'viewer-rotate-ccw').trigger('click')
    expect(session.viewer.pagesRotation).toBe(0)
  })

  it('la X chiude', async () => {
    const { wrapper } = await mountReady()
    await byTestId(wrapper, 'viewer-close').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})

describe('ViewerDialog: documento e scorciatoie', () => {
  it('Inizio, Fine e frecce laterali sul documento cambiano pagina', async () => {
    const { wrapper, session } = await mountReady()
    const area = byTestId(wrapper, 'viewer-document')
    await area.trigger('keydown', { key: 'End' })
    expect(session.viewer.currentPageNumber).toBe(3)
    session.emit('pagechanging', { pageNumber: 3 })
    await area.trigger('keydown', { key: 'ArrowLeft' })
    expect(session.viewer.currentPageNumber).toBe(2)
    await area.trigger('keydown', { key: 'Home' })
    expect(session.viewer.currentPageNumber).toBe(1)
  })

  it('Ctrl+rotellina ingrandisce il documento attorno al puntatore e blocca lo zoom dell interfaccia', async () => {
    const { wrapper, session } = await mountReady()
    const area = byTestId(wrapper, 'viewer-document').element
    // happy-dom ignora i modificatori nell'init di WheelEvent: li si fissa a mano.
    const wheel = new WheelEvent('wheel', { deltaY: -120, cancelable: true })
    Object.defineProperties(wheel, { ctrlKey: { value: true }, clientX: { value: 40 }, clientY: { value: 50 } })
    area.dispatchEvent(wheel)
    expect(wheel.defaultPrevented).toBe(true)
    expect(session.viewer.updateScale).toHaveBeenCalledWith({ scaleFactor: 1.25, origin: [40, 50], drawingDelay: 400 })

    const plain = new WheelEvent('wheel', { deltaY: -120, cancelable: true })
    area.dispatchEvent(plain)
    expect(plain.defaultPrevented).toBe(false)
  })

  it('con il visualizzatore aperto le azioni di zoom del menu vanno al documento', async () => {
    const { listeners, session } = await mountReady()
    const menu = (action) => listeners.menu.forEach((listener) => listener(action))
    menu('zoom-in')
    expect(session.viewer.currentScale).toBe(1.25)
    menu('zoom-out')
    expect(session.viewer.currentScale).toBe(0.75)
    menu('zoom-reset')
    expect(session.viewer.currentScaleValue).toBe('page-actual')
  })

  it('un errore di apertura mostra messaggio, Riprova e Chiudi', async () => {
    const { wrapper, session } = await mountOpen()
    session.fail(Object.assign(new Error('x'), { name: 'InvalidPDFException' }))
    await flushPromises()
    const error = byTestId(wrapper, 'viewer-error')
    expect(error.attributes('data-error')).toBe('invalid')
    expect(byTestId(wrapper, 'viewer-error-message').attributes('role')).toBe('alert')
    expect(byTestId(wrapper, 'viewer-error-message').text()).toContain('danneggiato')

    await byTestId(wrapper, 'viewer-retry').trigger('click')
    await flushPromises()
    expect(sessions).toHaveLength(2)
    sessions[1].fail(Object.assign(new Error('x'), { name: 'PasswordException' }))
    await flushPromises()
    expect(byTestId(wrapper, 'viewer-error').attributes('data-error')).toBe('password')
    await byTestId(wrapper, 'viewer-error-close').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('in inglese la barra parla inglese', async () => {
    useI18n().setLanguage('en')
    const { wrapper } = await mountReady()
    expect(byTestId(wrapper, 'viewer-next').attributes('aria-label')).toBe('Next page')
    expect(byTestId(wrapper, 'viewer-page-total').text()).toBe('of 3')
    expect(byTestId(wrapper, 'viewer-zoom-select').element.options[0].text).toBe('100%')
  })

  it('chiudere il dialogo chiude la sessione', async () => {
    const { wrapper, session } = await mountReady()
    await wrapper.setProps({ document: null })
    await flushPromises()
    expect(session.close).toHaveBeenCalled()
  })

  it('monta lo strato 5 e gli overlay registrati sulle pagine disegnate', async () => {
    const { wrapper, session } = await mountReady()
    const page = document.createElement('div')
    page.className = 'page'
    wrapper.get('.pdfViewer').element.append(page)
    const viewport = {
      width: 100,
      height: 200,
      rotation: 0,
      scale: 1,
      convertToPdfPoint: (x, y) => [x, 200 - y],
      convertToViewportPoint: (x, y) => [x, 200 - y],
    }
    session.emit('pagerendered', { pageNumber: 1, source: { viewport, div: page } })
    await flushPromises()
    const host = page.querySelector('.pdfix-overlay')
    expect(host).not.toBeNull()
    expect(host.childElementCount).toBe(0)

    const { viewer } = wrapper.vm
    const seen = []
    viewer.overlays.registerOverlay({
      id: 'prova',
      pages: [1],
      interactive: true,
      component: {
        props: ['pageNumber', 'toPdf'],
        setup(props) {
          seen.push(props.toPdf([10, 20]))
          return () => null
        },
        template: '<i data-overlay="prova" />',
        render() {
          return null
        },
      },
    })
    await flushPromises()
    expect(seen).toEqual([[10, 180]])
    expect(host.classList.contains('is-interactive')).toBe(true)
  })
})
