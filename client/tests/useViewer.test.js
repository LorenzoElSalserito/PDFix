/**
 * `useViewer`: gli eventi del bus di pdf.js diventano stato, i comandi
 * scrivono le proprietà di `PDFViewer`, gli errori si traducono e una
 * chiusura a metà apertura non lascia stato né errori.
 *
 * La sessione è un doppio iniettato (`createSession`): pdf.js non serve.
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'
import { useI18n } from '../src/composables/useI18n.js'
import { ViewerChannelError } from '../src/viewer/engine/transport.js'
import { SessionClosedError } from '../src/viewer/session.js'
import { useViewer } from '../src/viewer/useViewer.js'

vi.mock('../src/viewer/engine/pdfjs.js', () => ({
  loadPdfjs: vi.fn(),
  loadPdfViewer: vi.fn(),
  documentOptions: vi.fn(),
}))

/** `PDFViewer` finto: registra ciò che i comandi scrivono. */
function fakePdfViewer(pagesCount = 5) {
  return {
    pagesCount,
    currentPageNumber: 1,
    currentScale: 1,
    currentScaleValue: 'auto',
    pagesRotation: 0,
    updateScale: vi.fn(),
  }
}

/** Fabbrica di sessioni finte; `last` è l'ultima creata. */
function sessions({ fail = null, pagesCount = 5 } = {}) {
  const made = []
  const createSession = vi.fn((options) => {
    let settle
    const session = {
      options,
      viewer: null,
      closed: false,
      open: vi.fn(
        () =>
          new Promise((resolve, reject) => {
            settle = { resolve, reject }
          }),
      ),
      close: vi.fn(async () => {
        session.closed = true
        settle?.reject(new SessionClosedError())
      }),
      /** Completa l'apertura come farebbe pdf.js. */
      finish() {
        if (fail) return settle.reject(fail)
        session.viewer = fakePdfViewer(pagesCount)
        options.onEvent('pagesinit', {})
        settle.resolve({ name: 'a.pdf', size: 1234, pageCount: pagesCount })
      },
      emit(name, event) {
        options.onEvent(name, event)
      },
    }
    made.push(session)
    return session
  })
  return { createSession, made, get last() { return made.at(-1) } }
}

const scopes = []
afterEach(() => {
  while (scopes.length) scopes.pop().stop()
  useI18n().setLanguage('it')
})

function setup(options) {
  const factory = sessions(options)
  const scope = effectScope()
  scopes.push(scope)
  const viewer = scope.run(() => useViewer({ bridge: { viewer: {} }, createSession: factory.createSession }))
  viewer.attach({ container: document.createElement('div'), viewer: document.createElement('div') })
  return { viewer, factory }
}

async function openReady(options) {
  const { viewer, factory } = setup(options)
  const opening = viewer.open('/tmp/a.pdf')
  await vi.waitFor(() => expect(factory.last).toBeTruthy())
  factory.last.finish()
  await opening
  return { viewer, factory, session: factory.last }
}

describe('useViewer: stato', () => {
  it('passa da caricamento a pronto con nome, dimensione e pagine', async () => {
    const { viewer, factory } = setup()
    const opening = viewer.open('/tmp/a.pdf')
    await vi.waitFor(() => expect(factory.last).toBeTruthy())
    expect(viewer.state.status).toBe('loading')
    expect(viewer.state.path).toBe('/tmp/a.pdf')
    expect(factory.last.options).toMatchObject({ container: expect.any(HTMLElement), viewer: expect.any(HTMLElement) })
    factory.last.finish()
    await opening
    expect(viewer.state).toMatchObject({ status: 'ready', name: 'a.pdf', size: 1234, pageCount: 5, page: 1 })
  })

  it('riflette pagina, scala, adattamento e rotazione dagli eventi del bus', async () => {
    const { viewer, session } = await openReady()
    session.emit('pagechanging', { pageNumber: 3, pageLabel: 'iii' })
    session.emit('scalechanging', { scale: 1.5, presetValue: undefined })
    expect(viewer.state).toMatchObject({ page: 3, pageLabel: 'iii', scale: 1.5, scaleValue: '1.5' })
    session.emit('scalechanging', { scale: 0.92, presetValue: 'page-width' })
    expect(viewer.state.scaleValue).toBe('page-width')
    session.emit('rotationchanging', { pagesRotation: 90 })
    expect(viewer.state.rotation).toBe(90)
  })

  it('riporta in 25–400 % un adattamento che ne esce', async () => {
    const { session } = await openReady()
    session.emit('scalechanging', { scale: 6.2, presetValue: 'page-width' })
    expect(session.viewer.currentScale).toBe(4)
    session.emit('scalechanging', { scale: 0.1, presetValue: 'page-fit' })
    expect(session.viewer.currentScale).toBe(0.25)
  })

  it('tiene le pagine disegnate per gli overlay e le dimentica alla distruzione', async () => {
    const { viewer, session } = await openReady()
    const div = document.createElement('div')
    const viewport = { width: 100, height: 200 }
    session.emit('pagerendered', { pageNumber: 2, source: { viewport, div }, error: null })
    session.emit('pagerendered', { pageNumber: 3, source: { viewport, div }, isDetailView: true })
    expect([...viewer.pages.keys()]).toEqual([2])
    expect(viewer.pages.get(2)).toMatchObject({ viewport, div, error: false })
    session.emit('pagesdestroy', {})
    expect(viewer.pages.size).toBe(0)
  })
})

describe('useViewer: comandi', () => {
  it('naviga entro i limiti del documento', async () => {
    const { viewer, session } = await openReady()
    expect(viewer.goTo(4)).toBe(true)
    expect(session.viewer.currentPageNumber).toBe(4)
    expect(viewer.goTo(0)).toBe(false)
    expect(viewer.goTo(6)).toBe(false)
    expect(viewer.goTo('abc')).toBe(false)
    session.emit('pagechanging', { pageNumber: 4 })
    viewer.next()
    expect(session.viewer.currentPageNumber).toBe(5)
    viewer.first()
    expect(session.viewer.currentPageNumber).toBe(1)
    viewer.last()
    expect(session.viewer.currentPageNumber).toBe(5)
  })

  it('zoom: passi, adattamenti, percentuali limitate e ancoraggio al puntatore', async () => {
    const { viewer, session } = await openReady()
    session.emit('scalechanging', { scale: 1 })
    viewer.zoomIn()
    expect(session.viewer.currentScale).toBe(1.25)
    viewer.zoomOut()
    expect(session.viewer.currentScale).toBe(0.75)

    viewer.setScale('page-width')
    expect(session.viewer.currentScaleValue).toBe('page-width')
    viewer.resetZoom()
    expect(session.viewer.currentScaleValue).toBe('page-actual')

    viewer.setScale(1000)
    expect(session.viewer.currentScale).toBe(4)

    session.viewer.currentScale = 1
    viewer.zoomIn({ origin: [10, 20] })
    expect(session.viewer.updateScale).toHaveBeenCalledWith({ scaleFactor: 1.25, origin: [10, 20], drawingDelay: 400 })
  })

  it('ruota la vista di ±90° restando fra 0 e 270', async () => {
    const { viewer, session } = await openReady()
    viewer.rotate(-90)
    expect(session.viewer.pagesRotation).toBe(270)
    session.emit('rotationchanging', { pagesRotation: 270 })
    viewer.rotate(90)
    expect(session.viewer.pagesRotation).toBe(0)
    expect(viewer.rotate(45)).toBe(false)
  })

  it('senza documento pronto i comandi non fanno nulla', () => {
    const { viewer } = setup()
    expect(viewer.goTo(2)).toBe(false)
    expect(viewer.zoomIn()).toBe(false)
    expect(viewer.rotate(90)).toBe(false)
    expect(viewer.setScale('page-fit')).toBe(false)
  })
})

describe('useViewer: errori e chiusura', () => {
  it('traduce un documento danneggiato e uno protetto, nella lingua corrente', async () => {
    const invalid = Object.assign(new Error('Invalid PDF structure.'), { name: 'InvalidPDFException' })
    const { viewer } = await openReady({ fail: invalid })
    expect(viewer.state).toMatchObject({ status: 'error', errorCode: 'invalid' })
    expect(viewer.state.error).toContain('danneggiato')

    useI18n().setLanguage('en')
    const locked = Object.assign(new Error('No password given'), { name: 'PasswordException' })
    const { viewer: english } = await openReady({ fail: locked })
    expect(english.state.errorCode).toBe('password')
    expect(english.state.error).toContain('password-protected')
  })

  it('un rifiuto del main mostra il suo messaggio tradotto', async () => {
    const refused = new ViewerChannelError({ ok: false, code: 'files.notAllowed', params: { path: '/x.pdf' }, error: 'File non autorizzato: /x.pdf' })
    const { viewer, factory } = await openReady({ fail: refused })
    expect(viewer.state.error).toBe('File non autorizzato: /x.pdf')
    expect(viewer.state.errorCode).toBe('files.notAllowed')
    expect(factory.last.close).toHaveBeenCalled()
  })

  it('una lettura che fallisce a documento aperto porta allo stato d errore', async () => {
    const { viewer, session } = await openReady()
    session.options.onError(new ViewerChannelError({ ok: false, code: 'files.unreadable', params: { path: 'a.pdf' }, error: 'x' }))
    expect(viewer.state.status).toBe('error')
    expect(viewer.state.error).toBe('File non leggibile: a.pdf')
  })

  it('Riprova riapre lo stesso documento con una sessione nuova', async () => {
    const invalid = Object.assign(new Error('x'), { name: 'InvalidPDFException' })
    const { viewer, factory } = await openReady({ fail: invalid })
    viewer.retry()
    await vi.waitFor(() => expect(factory.made).toHaveLength(2))
    expect(factory.made[1].open).toHaveBeenCalledWith('/tmp/a.pdf')
  })

  it('chiudere a metà apertura non lascia errori; aprire un altro documento chiude il primo', async () => {
    const { viewer, factory } = setup()
    const opening = viewer.open('/tmp/a.pdf')
    await vi.waitFor(() => expect(factory.last).toBeTruthy())
    await viewer.close()
    await opening
    expect(factory.made[0].close).toHaveBeenCalled()
    expect(viewer.state.status).toBe('idle')
    expect(viewer.state.error).toBe('')

    const second = viewer.open('/tmp/b.pdf')
    await vi.waitFor(() => expect(factory.made).toHaveLength(2))
    factory.made[1].finish()
    await second
    const third = viewer.open('/tmp/c.pdf')
    await vi.waitFor(() => expect(factory.made).toHaveLength(3))
    expect(factory.made[1].close).toHaveBeenCalled()
    factory.made[2].finish()
    await third
    expect(viewer.state.path).toBe('/tmp/c.pdf')
  })

  it('gli eventi di una sessione già sostituita sono ignorati', async () => {
    const { viewer, factory } = await openReady()
    const old = factory.last
    const reopening = viewer.open('/tmp/b.pdf')
    await vi.waitFor(() => expect(factory.made).toHaveLength(2))
    old.emit('pagechanging', { pageNumber: 4 })
    expect(viewer.state.page).toBe(1)
    factory.last.finish()
    await reopening
  })

  it('alla fine dello scope chiude la sessione', async () => {
    const { session } = await openReady()
    scopes.pop().stop()
    await nextTick()
    expect(session.close).toHaveBeenCalled()
  })
})
