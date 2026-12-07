/**
 * Sessione del visualizzatore: apertura e chiusura senza handle orfani nel
 * main, in ogni momento (anche a metà apertura), opzioni di `PDFViewer` e link
 * esterni passati al canale con conferma.
 *
 * pdf.js è sostituito (loader mockato, VIEWER §17.6); il trasporto è quello
 * vero, sopra un canale del main in memoria che conta gli handle aperti.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

class FakeRangeTransport {
  constructor(length, initialData) {
    this.length = length
    this.initialData = initialData
  }

  onDataRange() {}
}

/** Caricamento controllabile dal test: `pending.resolve(doc)` / `pending.reject(error)`. */
let pending = null

const getDocument = vi.fn((options) => {
  let settle
  const promise = new Promise((resolve, reject) => {
    settle = { resolve, reject }
  })
  const task = {
    promise,
    destroyed: false,
    destroy: vi.fn(async () => {
      task.destroyed = true
      options.range.abort()
      settle.reject(Object.assign(new Error('Worker was destroyed'), { name: 'AbortException' }))
    }),
  }
  pending = settle
  return task
})

const pdfjs = {
  PDFDataRangeTransport: FakeRangeTransport,
  getDocument,
  AnnotationMode: { ENABLE: 1, ENABLE_FORMS: 2 },
  AnnotationEditorType: { DISABLE: -1, NONE: 0 },
  PasswordResponses: { NEED_PASSWORD: 1, INCORRECT_PASSWORD: 2 },
}

/** Ultimo caricamento di pdf.js (per chiamarne `onPassword` come farebbe il worker). */
const lastTask = () => getDocument.mock.results.at(-1).value

class EventBus {
  listeners = new Map()

  on(name, listener) {
    if (!this.listeners.has(name)) this.listeners.set(name, [])
    this.listeners.get(name).push(listener)
  }

  dispatch(name, event = {}) {
    for (const listener of this.listeners.get(name) ?? []) listener(event)
  }
}

class PDFLinkService {
  constructor(options) {
    this.options = options
    this.document = undefined
  }

  setViewer(viewer) {
    this.viewer = viewer
  }

  setDocument(document) {
    this.document = document
  }
}

const viewers = []

class PDFViewer {
  constructor(options) {
    this.options = options
    this.pdfDocument = undefined
    this.currentScaleValue = undefined
    viewers.push(this)
  }

  setDocument(document) {
    this.pdfDocument = document
    if (document) this.options.eventBus.dispatch('pagesinit', { source: this })
  }
}

const finders = []

class PDFFindController {
  constructor(options) {
    this.options = options
    this.commands = []
    options.eventBus.on('find', (event) => this.commands.push(['find', event]))
    options.eventBus.on('findbarclose', () => this.commands.push(['close']))
    finders.push(this)
  }
}

const FindState = { FOUND: 0, NOT_FOUND: 1, WRAPPED: 2, PENDING: 3 }

vi.mock('../src/viewer/engine/pdfjs.js', () => ({
  loadPdfjs: vi.fn(async () => pdfjs),
  loadPdfViewer: vi.fn(async () => ({ EventBus, PDFLinkService, PDFViewer, PDFFindController, FindState, LinkTarget: { BLANK: 2 } })),
  documentOptions: vi.fn(async (overrides) => ({ isEvalSupported: false, ...overrides })),
}))

import { SessionClosedError, createViewerSession, externalLinkOf } from '../src/viewer/session.js'

/** Canale del main in memoria: tiene il conto degli handle aperti. */
function fakeBridge() {
  const open = new Set()
  let counter = 0
  const viewer = {
    open: vi.fn(async (filePath) => {
      const handle = `h${++counter}`
      open.add(handle)
      return { handle, size: 1000, name: filePath.split('/').pop() }
    }),
    read: vi.fn(async (_handle, begin, end) => new Uint8Array(end - begin)),
    close: vi.fn(async (handle) => open.delete(handle)),
    openExternal: vi.fn(async (url) => ({ ok: true, opened: true, url })),
  }
  return { bridge: { viewer }, open }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

function surface() {
  const container = document.createElement('div')
  const inner = document.createElement('div')
  container.append(inner)
  document.body.append(container)
  return { container, viewer: inner }
}

const l10n = { translate: vi.fn(async () => {}), release: vi.fn() }
const fakeDocument = { numPages: 4 }

/** Apre una sessione fino a pdf.js e restituisce la promessa di `open`. */
async function startOpening(bridge, events = []) {
  const session = createViewerSession({
    ...surface(),
    l10n,
    bridge,
    onEvent: (name, event) => events.push([name, event]),
  })
  const opening = session.open('/tmp/a.pdf')
  await vi.waitFor(() => expect(getDocument).toHaveBeenCalled())
  return { session, opening }
}

beforeEach(() => {
  getDocument.mockClear()
  viewers.length = 0
  finders.length = 0
  pending = null
  document.body.innerHTML = ''
})

describe('sessione del visualizzatore', () => {
  it('apre il documento in PDFViewer con le opzioni del progetto e lo adatta alla pagina', async () => {
    const { bridge, open } = fakeBridge()
    const events = []
    const { session, opening } = await startOpening(bridge, events)
    pending.resolve(fakeDocument)
    await expect(opening).resolves.toEqual({ name: 'a.pdf', size: 1000, pageCount: 4 })

    const [viewer] = viewers
    expect(viewer.options).toMatchObject({
      textLayerMode: 1,
      enablePermissions: true,
      annotationMode: pdfjs.AnnotationMode.ENABLE,
      annotationEditorMode: pdfjs.AnnotationEditorType.DISABLE,
      maxCanvasPixels: 2 ** 24,
      l10n,
    })
    expect(viewer.options.linkService.options).toMatchObject({ externalLinkRel: 'noopener noreferrer nofollow' })
    expect(viewer.options.linkService.viewer).toBe(viewer)
    expect(viewer.options.linkService.document).toBe(fakeDocument)
    expect(viewer.pdfDocument).toBe(fakeDocument)
    expect(viewer.currentScaleValue).toBe('auto')
    expect(events.map(([name]) => name)).toContain('pagesinit')
    expect(l10n.translate).toHaveBeenCalledWith(viewer.options.container)
    expect(open.size).toBe(1)

    await session.close()
    expect(viewer.pdfDocument).toBeNull()
    // La traduzione smette di seguire il contenitore: altrimenti lo tratterrebbe (V.11).
    expect(l10n.release).toHaveBeenCalledWith(viewer.options.container)
    expect(viewer.options.linkService.document).toBeNull()
    expect(open.size).toBe(0)
    expect(session.viewer).toBeNull()
  })

  it('chiusa durante l apertura, non lascia handle e non segnala errori', async () => {
    const { bridge, open } = fakeBridge()
    const { session, opening } = await startOpening(bridge)
    expect(open.size).toBe(1)

    await session.close()
    await expect(opening).rejects.toBeInstanceOf(SessionClosedError)
    expect(open.size).toBe(0)
    expect(viewers).toHaveLength(0)
  })

  it('chiusa prima che il main risponda, l handle aperto dopo viene chiuso', async () => {
    const { bridge, open } = fakeBridge()
    let answer
    bridge.viewer.open.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => {
            open.add('tardi')
            resolve({ handle: 'tardi', size: 1000, name: 'a.pdf' })
          }
        }),
    )
    const session = createViewerSession({ ...surface(), l10n, bridge })
    const opening = session.open('/tmp/a.pdf')
    await vi.waitFor(() => expect(answer).toBeTypeOf('function'))
    await session.close()
    answer()
    await expect(opening).rejects.toBeInstanceOf(SessionClosedError)
    await tick()
    expect(open.size).toBe(0)
  })

  it('un documento che pdf.js rifiuta chiude l handle e propaga l errore', async () => {
    const { bridge, open } = fakeBridge()
    const { session, opening } = await startOpening(bridge)
    const invalid = Object.assign(new Error('Invalid PDF structure.'), { name: 'InvalidPDFException' })
    pending.reject(invalid)
    await expect(opening).rejects.toBe(invalid)
    expect(open.size).toBe(0)
    await session.close()
    expect(open.size).toBe(0)
  })

  it('un rifiuto del main arriva come errore del canale, senza handle', async () => {
    const { bridge, open } = fakeBridge()
    bridge.viewer.open.mockResolvedValueOnce({ ok: false, code: 'files.notAllowed', params: { path: '/x.pdf' }, error: 'no' })
    const session = createViewerSession({ ...surface(), l10n, bridge })
    await expect(session.open('/x.pdf')).rejects.toMatchObject({ name: 'ViewerChannelError', code: 'files.notAllowed' })
    expect(open.size).toBe(0)
  })

  it('close è idempotente', async () => {
    const { bridge, open } = fakeBridge()
    const { session, opening } = await startOpening(bridge)
    pending.resolve(fakeDocument)
    await opening
    await Promise.all([session.close(), session.close()])
    await session.close()
    expect(bridge.viewer.close).toHaveBeenCalledTimes(1)
    expect(open.size).toBe(0)
    expect(session.closed).toBe(true)
  })

  it('i link esterni passano al canale con conferma; quelli interni restano a pdf.js', async () => {
    const { bridge } = fakeBridge()
    const { session, opening } = await startOpening(bridge)
    pending.resolve(fakeDocument)
    await opening
    const { container } = viewers[0].options
    container.innerHTML = `
      <div class="annotationLayer">
        <section class="linkAnnotation"><a data-x="esterno" href="https://example.org/a" target="_blank"></a></section>
        <section class="linkAnnotation"><a data-x="interno" href="#page=3"></a></section>
      </div>`

    const external = new MouseEvent('click', { bubbles: true, cancelable: true })
    container.querySelector('[data-x="esterno"]').dispatchEvent(external)
    expect(external.defaultPrevented).toBe(true)
    expect(bridge.viewer.openExternal).toHaveBeenCalledWith('https://example.org/a')

    const internal = new MouseEvent('click', { bubbles: true, cancelable: true })
    container.querySelector('[data-x="interno"]').dispatchEvent(internal)
    expect(internal.defaultPrevented).toBe(false)
    expect(bridge.viewer.openExternal).toHaveBeenCalledTimes(1)

    // Dopo la chiusura l'ascoltatore non c'è più.
    await session.close()
    container.querySelector('[data-x="esterno"]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(bridge.viewer.openExternal).toHaveBeenCalledTimes(1)
  })

  it('riconosce solo i link dello strato delle annotazioni', () => {
    const wrapper = document.createElement('div')
    wrapper.innerHTML = '<a href="https://example.org/">fuori</a><div class="annotationLayer"><a href="mailto:a@b.c"><span>x</span></a></div>'
    expect(externalLinkOf(wrapper.querySelector('a'))).toBeNull()
    expect(externalLinkOf(wrapper.querySelector('span'))).toBe('mailto:a@b.c')
    expect(externalLinkOf(null)).toBeNull()
  })

  it('la ricerca passa da PDFFindController, collegato al viewer; gli stati arrivano tradotti', async () => {
    const { bridge } = fakeBridge()
    const events = []
    const { session, opening } = await startOpening(bridge, events)
    pending.resolve(fakeDocument)
    await opening
    const [viewer] = viewers
    const [finder] = finders
    expect(viewer.options.findController).toBe(finder)
    expect(finder.options.linkService).toBe(viewer.options.linkService)

    session.find({ type: '', query: 'ciao' })
    session.closeFind()
    expect(finder.commands).toEqual([['find', { type: '', query: 'ciao' }], ['close']])

    viewer.options.eventBus.dispatch('updatefindcontrolstate', { state: FindState.NOT_FOUND, matchesCount: { current: 0, total: 0 } })
    viewer.options.eventBus.dispatch('updatefindcontrolstate', { state: FindState.WRAPPED, matchesCount: { current: 1, total: 2 } })
    viewer.options.eventBus.dispatch('updatefindmatchescount', { matchesCount: { current: 0, total: 3 } })
    const find = events.filter(([name]) => name.startsWith('updatefind')).map(([name, event]) => [name, event.status])
    expect(find).toEqual([
      ['updatefindcontrolstate', 'notFound'],
      ['updatefindcontrolstate', 'wrapped'],
      ['updatefindmatchescount', 'pending'],
    ])
    await session.close()
  })

  it('documento protetto: chiede la password, la passa solo a pdf.js e dice quando è errata', async () => {
    const { bridge, open } = fakeBridge()
    const asked = []
    let answer
    const session = createViewerSession({
      ...surface(),
      l10n,
      bridge,
      onPassword: (reason) => {
        asked.push(reason)
        return new Promise((resolve) => {
          answer = resolve
        })
      },
    })
    const opening = session.open('/tmp/protetto.pdf')
    await vi.waitFor(() => expect(getDocument).toHaveBeenCalled())
    const task = lastTask()
    const update = vi.fn()

    task.onPassword(update, pdfjs.PasswordResponses.NEED_PASSWORD)
    await vi.waitFor(() => expect(asked).toEqual(['need']))
    answer('sbagliata')
    await vi.waitFor(() => expect(update).toHaveBeenCalledWith('sbagliata'))

    task.onPassword(update, pdfjs.PasswordResponses.INCORRECT_PASSWORD)
    await vi.waitFor(() => expect(asked).toEqual(['need', 'incorrect']))
    answer('segreta')
    await vi.waitFor(() => expect(update).toHaveBeenLastCalledWith('segreta'))

    pending.resolve(fakeDocument)
    await expect(opening).resolves.toMatchObject({ pageCount: 4 })
    // La password non va mai al main: nessun argomento del canale la contiene.
    const sent = Object.values(bridge.viewer).flatMap((fn) => fn.mock.calls.flat())
    expect(JSON.stringify(sent)).not.toMatch(/segreta|sbagliata/)
    await session.close()
    expect(open.size).toBe(0)
  })

  it('rinunciare alla password chiude la sessione in modo pulito', async () => {
    const { bridge, open } = fakeBridge()
    const session = createViewerSession({ ...surface(), l10n, bridge, onPassword: async () => null })
    const opening = session.open('/tmp/protetto.pdf')
    await vi.waitFor(() => expect(getDocument).toHaveBeenCalled())
    lastTask().onPassword(vi.fn(), pdfjs.PasswordResponses.NEED_PASSWORD)
    await expect(opening).rejects.toBeInstanceOf(SessionClosedError)
    expect(session.closed).toBe(true)
    expect(lastTask().destroyed).toBe(true)
    expect(open.size).toBe(0)
  })

  it('senza gestore della password pdf.js resta libero di rifiutare (comportamento di prima)', async () => {
    const { bridge } = fakeBridge()
    const { session, opening } = await startOpening(bridge)
    expect(lastTask().onPassword).toBeUndefined()
    await session.close()
    await expect(opening).rejects.toBeInstanceOf(SessionClosedError)
  })
})
