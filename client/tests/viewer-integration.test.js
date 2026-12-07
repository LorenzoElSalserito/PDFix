/**
 * Seconda metà dello Sprint 9B, logica pura: etichette di pagina, azioni sul
 * risultato (apri, confronta, mostra nella cartella), sincronizzazione del
 * confronto prima/dopo e pulizia delle pagine alla chiusura (V.11–V.13).
 *
 * pdf.js non c'è: loader mockato, pagine e contenitori sono oggetti semplici
 * con le stesse proprietà di layout (`offsetTop`, `scrollTop`…).
 */

import { describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, reactive } from 'vue'

vi.mock('../src/viewer/engine/pdfjs.js', () => ({ loadPdfjs: vi.fn(), loadPdfViewer: vi.fn(), documentOptions: vi.fn() }))

import { meaningfulPageLabels, pageFromInput } from '../src/viewer/labels.js'
import { LISTED_OUTPUTS, comparePair, fileNameOf, isPdfPath, resultActions } from '../src/lib/results.js'
import { followScale, offsetWithin, scrollAnchor, scrollToAnchor, useCompareSync } from '../src/viewer/compare.js'
import { releasePageViews } from '../src/viewer/session.js'

describe('etichette di pagina', () => {
  it('si usano solo se dicono qualcosa in più del numero', () => {
    expect(meaningfulPageLabels(['i', 'ii', 'iii', '1', '2'], 5)).toEqual(['i', 'ii', 'iii', '1', '2'])
    expect(meaningfulPageLabels(['1', '2', '3'], 3)).toBeNull()
    expect(meaningfulPageLabels(['', '', ''], 3)).toBeNull()
    expect(meaningfulPageLabels(null, 3)).toBeNull()
    // Un elenco che non copre tutte le pagine è un documento rotto: pdf.js lo rifiuterebbe.
    expect(meaningfulPageLabels(['i', 'ii'], 3)).toBeNull()
    expect(meaningfulPageLabels(['i', 2, 'iii'], 3)).toBeNull()
  })

  it('il campo accetta un etichetta (anche in maiuscolo) o un numero di pagina', () => {
    const labels = ['i', 'ii', 'iii', '1', '2', 'A-1']
    expect(pageFromInput('iii', labels, 6)).toBe(3)
    expect(pageFromInput(' III ', labels, 6)).toBe(3)
    // «1» è prima di tutto l'etichetta della quarta pagina, come nel visualizzatore di Firefox.
    expect(pageFromInput('1', labels, 6)).toBe(4)
    expect(pageFromInput('A-1', labels, 6)).toBe(6)
    expect(pageFromInput('6', labels, 6)).toBe(6)
    expect(pageFromInput('7', labels, 6)).toBeNull()
    expect(pageFromInput('xyz', labels, 6)).toBeNull()
    expect(pageFromInput('', labels, 6)).toBeNull()
    expect(pageFromInput('3', null, 6)).toBe(3)
    expect(pageFromInput('0', null, 6)).toBeNull()
    expect(pageFromInput('2.5', null, 6)).toBeNull()
  })
})

describe('azioni sul risultato', () => {
  const extract = { name: 'extract', maxFiles: 1 }

  it('un uscita PDF singola si apre, si mostra nella cartella e, se 1→1, si confronta', () => {
    const actions = resultActions({
      result: { ok: true, output: '/tmp/out/estratte.pdf' },
      operation: extract,
      files: ['/tmp/in/sorgente.pdf'],
    })
    expect(actions.open).toEqual([{ path: '/tmp/out/estratte.pdf', name: 'estratte.pdf' }])
    expect(actions.folder).toBe(false)
    expect(actions.reveal).toBe('/tmp/out/estratte.pdf')
    expect(actions.compare).toEqual({
      before: { path: '/tmp/in/sorgente.pdf', name: 'sorgente.pdf' },
      after: { path: '/tmp/out/estratte.pdf', name: 'estratte.pdf' },
    })
  })

  it('un uscita a cartella elenca i primi file e conta gli altri; mostra il primo nella cartella', () => {
    const outputs = Array.from({ length: LISTED_OUTPUTS + 3 }, (_, index) => `/tmp/parti/parte_${index + 1}.pdf`)
    const actions = resultActions({
      result: { ok: true, output: '/tmp/parti', outputs, parts: outputs.length },
      operation: { name: 'split', maxFiles: 1 },
      files: ['/tmp/in/sorgente.pdf'],
    })
    expect(actions.folder).toBe(true)
    expect(actions.open.map((entry) => entry.name)).toEqual(outputs.slice(0, LISTED_OUTPUTS).map(fileNameOf))
    expect(actions.more).toBe(3)
    expect(actions.reveal).toBe(outputs[0])
    // Più file in uscita: niente confronto pagina per pagina.
    expect(actions.compare).toBeNull()
  })

  it('un uscita non PDF (JSON dei campi) si può solo mostrare nella cartella', () => {
    const actions = resultActions({
      result: { ok: true, output: '/tmp/out/campi.json', fields: 2 },
      operation: { name: 'formfields', maxFiles: 1 },
      files: ['/tmp/in/modulo.pdf'],
    })
    expect(actions.open).toEqual([])
    expect(actions.compare).toBeNull()
    expect(actions.reveal).toBe('/tmp/out/campi.json')
  })

  it('il confronto manca per più file in ingresso, per le immagini e se il risultato ha sovrascritto l originale', () => {
    const merged = { ok: true, output: '/tmp/out/unito.pdf' }
    expect(comparePair({ result: merged, operation: { maxFiles: null }, files: ['/a.pdf', '/b.pdf'] })).toBeNull()
    expect(comparePair({ result: merged, operation: { maxFiles: null }, files: ['/a.pdf'] })).toBeNull()
    expect(comparePair({ result: merged, operation: { maxFiles: 1 }, files: ['/foto.jpg'] })).toBeNull()
    expect(comparePair({ result: { ok: true, output: '/a.pdf' }, operation: { maxFiles: 1 }, files: ['/a.pdf'] })).toBeNull()
    expect(comparePair({ result: { ok: true, output: 'C:\\doc\\a.pdf' }, operation: { maxFiles: 1 }, files: ['C:/doc/a.pdf'] })).toBeNull()
  })

  it('con il visualizzatore spento resta solo «Mostra nella cartella»', () => {
    const actions = resultActions({ result: { ok: true, output: '/tmp/r.pdf' }, operation: extract, files: ['/tmp/s.pdf'], viewer: false })
    expect(actions.open).toEqual([])
    expect(actions.compare).toBeNull()
    expect(actions.reveal).toBe('/tmp/r.pdf')
  })

  it('nessuna azione senza un esito riuscito', () => {
    for (const result of [null, { ok: false }, { ok: true, canceled: true }, { ok: true }]) {
      expect(resultActions({ result })).toEqual({ open: [], more: 0, folder: false, reveal: null, compare: null })
    }
    expect(isPdfPath('/x/Y.PDF')).toBe(true)
    expect(fileNameOf('C:\\cartella\\file.pdf')).toBe('file.pdf')
  })
})

/** Colonna di pagine come le dispone pdf.js: margine 16 px, altezze date. */
function column(heights, { gap = 16, width = 600 } = {}) {
  const container = {
    scrollTop: 0,
    scrollLeft: 0,
    clientHeight: 500,
    clientWidth: 800,
    scrollWidth: 800,
  }
  let top = gap
  const pages = heights.map((height) => {
    const page = { offsetTop: top, offsetLeft: 0, offsetHeight: height, offsetWidth: width, offsetParent: container }
    top += height + gap
    return page
  })
  container.scrollHeight = top
  return { container, pages, pageAt: (index) => pages[index] ?? null }
}

describe('sincronizzazione del confronto', () => {
  it('il punto di lettura è la pagina in cima e quanto se ne è scorso', () => {
    const { container, pages, pageAt } = column([1000, 1000, 1000])
    expect(offsetWithin(pages[1], container)).toEqual({ top: 1032, left: 0 })
    container.scrollTop = 1032 + 250
    expect(scrollAnchor(container, 3, pageAt)).toEqual({ page: 1, fraction: 0.25, horizontal: 0 })
    container.scrollTop = 0
    expect(scrollAnchor(container, 3, pageAt)).toMatchObject({ page: 0, fraction: 0 })
  })

  it('l altro pannello va alla stessa pagina e allo stesso punto, anche con pagine di altra misura', () => {
    // Prima: fogli verticali; dopo `rotate`: orizzontali, più bassi.
    const before = column([1000, 1000, 1000])
    const after = column([600, 600, 600])
    before.container.scrollTop = 2048 + 500
    const anchor = scrollAnchor(before.container, 3, before.pageAt)
    expect(anchor).toMatchObject({ page: 2, fraction: 0.5 })
    expect(scrollToAnchor(after.container, 3, after.pageAt, anchor)).toEqual({ top: 1248 + 300, left: 0 })
    // Documento più corto: ci si ferma all'ultima pagina.
    expect(scrollToAnchor(after.container, 2, after.pageAt, anchor).top).toBe(632 + 300)
  })

  it('lo zoom segue l adattamento o la scala esatta, e si ferma quando sono uguali', () => {
    expect(followScale({ scale: 1.2, scaleValue: 'page-width' }, { scale: 0.9, scaleValue: 'auto' })).toBe('page-width')
    expect(followScale({ scale: 1.2, scaleValue: 'page-width' }, { scale: 0.9, scaleValue: 'page-width' })).toBeNull()
    expect(followScale({ scale: 1.5, scaleValue: '1.5' }, { scale: 1, scaleValue: 'auto' })).toBe(150)
    expect(followScale({ scale: 1.5, scaleValue: '1.5' }, { scale: 1.5, scaleValue: '1.5' })).toBeNull()
  })

  /** Un visualizzatore finto con lo stato e i comandi che la sincronizzazione usa. */
  function fakeViewer(heights) {
    const layout = column(heights)
    const state = reactive({ status: 'idle', scale: 1, scaleValue: 'auto', rotation: 0 })
    const listeners = {}
    layout.container.addEventListener = (type, listener) => {
      ;(listeners[type] ??= []).push(listener)
    }
    return {
      state,
      layout,
      surface: { container: layout.container },
      session: { viewer: { pagesCount: heights.length, getPageView: (index) => ({ div: layout.pages[index] }) } },
      setScale: vi.fn((value) => {
        if (typeof value === 'string') Object.assign(state, { scaleValue: value, scale: 0.8 })
        else Object.assign(state, { scale: value / 100, scaleValue: String(value / 100) })
        return true
      }),
      fire(type, extra = {}) {
        for (const listener of listeners[type] ?? []) listener({ currentTarget: layout.container, ...extra })
      },
    }
  }

  it('scorrere il pannello che si usa porta l altro allo stesso punto; il ritorno non rimbalza', async () => {
    const before = fakeViewer([1000, 1000, 1000])
    const after = fakeViewer([600, 600, 600])
    const frames = []
    const scope = effectScope()
    const sync = scope.run(() => useCompareSync({ before, after }, { schedule: (callback) => frames.push(callback) }))
    before.state.status = 'ready'
    after.state.status = 'ready'
    await nextTick()
    frames.splice(0).forEach((callback) => callback())

    before.layout.container.scrollTop = 1032 + 500
    before.fire('pointerdown')
    before.fire('scroll')
    expect(frames).toHaveLength(1)
    frames.splice(0).forEach((callback) => callback())
    expect(after.layout.container.scrollTop).toBe(632 + 300)

    // Lo scorrimento provocato nell'altro pannello non torna indietro.
    after.fire('scroll')
    expect(frames).toHaveLength(0)

    // Zoom: chi guida impone il suo all'altro.
    before.state.scale = 1.5
    before.state.scaleValue = '1.5'
    await nextTick()
    expect(after.setScale).toHaveBeenLastCalledWith(150)

    // Spento: ognuno per conto suo.
    sync.toggle(false)
    before.layout.container.scrollTop = 0
    before.fire('scroll')
    expect(frames).toHaveLength(0)
    before.state.scaleValue = 'page-fit'
    await nextTick()
    expect(after.setScale).toHaveBeenCalledTimes(1)

    // Riacceso: l'altro si riallinea a chi guidava.
    sync.toggle(true)
    await nextTick()
    expect(after.setScale).toHaveBeenLastCalledWith('page-fit')
    frames.splice(0).forEach((callback) => callback())
    expect(after.layout.container.scrollTop).toBe(16)
    scope.stop()
  })

  it('guida il pannello toccato per ultimo, anche dal menu', async () => {
    const before = fakeViewer([800])
    const after = fakeViewer([800])
    const scope = effectScope()
    const sync = scope.run(() => useCompareSync({ before, after }, { schedule: (callback) => callback() }))
    before.state.status = 'ready'
    after.state.status = 'ready'
    await nextTick()
    expect(sync.leader.value).toBe('before')
    after.fire('keydown')
    expect(sync.leader.value).toBe('after')
    sync.lead('before')
    expect(sync.leader.value).toBe('before')
    sync.lead('altro')
    expect(sync.leader.value).toBe('before')
    scope.stop()
  })
})

describe('memoria alla chiusura (V.11)', () => {
  it('si distruggono solo le pagine disegnate: canvas liberati subito, non al passaggio del GC', () => {
    const views = Array.from({ length: 2000 }, (_, index) => ({
      renderingState: index < 3 ? 3 : 0,
      pdfPage: index === 10 ? {} : null,
      destroy: vi.fn(),
    }))
    views[1].destroy.mockImplementation(() => {
      throw new Error('già smontata')
    })
    const released = releasePageViews({ pagesCount: views.length, getPageView: (index) => views[index] })
    expect(released).toBe(3)
    expect(views.filter((view) => view.destroy.mock.calls.length > 0)).toHaveLength(4)
    expect(views[500].destroy).not.toHaveBeenCalled()
    expect(releasePageViews(null)).toBe(0)
  })
})
