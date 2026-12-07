/**
 * Logica pura della navigazione del visualizzatore (Sprint 9B, V.8–V.10):
 * albero dell'indice e tastiera del pattern ARIA `tree`, geometria della
 * lista virtualizzata delle miniature e coda di rendering con cancellazione e
 * cache, stati e scorciatoie della ricerca, rilevazione dei documenti senza
 * testo. Nessun pdf.js: le pagine sono doppi.
 */

import { describe, expect, it, vi } from 'vitest'
import { documentHasText, findEvent, findShortcut, findStatusOf } from '../src/viewer/find.js'
import {
  MAX_RESOLVED_ITEMS,
  currentOutlineId,
  flattenOutline,
  initiallyExpanded,
  normalizeOutline,
  outlineKey,
  resolveDestination,
  resolveOutlinePages,
  visibleOutline,
} from '../src/viewer/outline.js'
import {
  OVERSCAN,
  THUMB_MAX_HEIGHT,
  THUMB_MIN_HEIGHT,
  createThumbnailQueue,
  scrollToReveal,
  thumbBoxHeight,
  visibleRange,
} from '../src/viewer/thumbnails.js'

/** Indice come lo dà pdf.js: due capitoli, il primo con due sezioni e una sottosezione. */
const RAW_OUTLINE = [
  {
    title: 'Capitolo 1',
    dest: 'cap1',
    count: 2,
    items: [
      { title: 'Sezione 1.1', dest: [{ num: 5, gen: 0 }, { name: 'XYZ' }], items: [{ title: 'Dettaglio', dest: [3], items: [] }] },
      { title: '  Sezione\u0000 1.2 ', dest: [4], items: [] },
    ],
  },
  { title: 'Sito', url: 'https://example.org', items: [] },
  { title: 'Capitolo 2', dest: [7], count: -1, items: [{ title: 'Sezione 2.1', dest: [8], items: [] }] },
]

const key = (name, extra = {}) => ({ key: name, altKey: false, ctrlKey: false, metaKey: false, ...extra })

describe('indice: albero', () => {
  const tree = normalizeOutline(RAW_OUTLINE)
  const flat = flattenOutline(tree)

  it('normalizza: id per percorso, livelli, genitori, titoli puliti', () => {
    expect(flat.map((node) => [node.id, node.level, node.parent, node.title])).toEqual([
      ['0', 1, null, 'Capitolo 1'],
      ['0.0', 2, '0', 'Sezione 1.1'],
      ['0.0.0', 3, '0.0', 'Dettaglio'],
      ['0.1', 2, '0', 'Sezione 1.2'],
      ['1', 1, null, 'Sito'],
      ['2', 1, null, 'Capitolo 2'],
      ['2.0', 2, '2', 'Sezione 2.1'],
    ])
    expect(normalizeOutline(null)).toEqual([])
    expect(normalizeOutline([{ title: '' }])[0].title).toBe('—')
  })

  it('apre in partenza le voci con count positivo; le altre restano chiuse', () => {
    const expanded = initiallyExpanded(tree)
    expect([...expanded]).toEqual(['0'])
    expect(visibleOutline(tree, expanded).map((node) => node.id)).toEqual(['0', '0.0', '0.1', '1', '2'])
  })

  it('tastiera: su/giù fra le visibili, destra apre poi entra, sinistra chiude poi sale, Invio attiva', () => {
    const expanded = initiallyExpanded(tree)
    const visible = visibleOutline(tree, expanded)
    const node = (id) => flat.find((entry) => entry.id === id)
    const press = (name, id) => outlineKey(key(name), { node: node(id), visible, expanded })

    expect(press('ArrowDown', '0')).toEqual({ focus: '0.0' })
    expect(press('ArrowUp', '0.0')).toEqual({ focus: '0' })
    expect(press('ArrowUp', '0')).toEqual({})
    expect(press('ArrowDown', '2')).toEqual({})
    expect(press('Home', '1')).toEqual({ focus: '0' })
    expect(press('End', '0')).toEqual({ focus: '2' })
    expect(press('ArrowRight', '0.0')).toEqual({ expand: '0.0' })
    expect(press('ArrowRight', '0')).toEqual({ focus: '0.0' })
    expect(press('ArrowRight', '1')).toEqual({})
    expect(press('ArrowLeft', '0')).toEqual({ collapse: '0' })
    expect(press('ArrowLeft', '0.1')).toEqual({ focus: '0' })
    expect(press('ArrowLeft', '1')).toEqual({})
    expect(press('Enter', '0.1')).toEqual({ activate: '0.1' })
    expect(press(' ', '0.1')).toEqual({ activate: '0.1' })
    expect(press('a', '0.1')).toBeNull()
    expect(outlineKey(key('ArrowDown', { ctrlKey: true }), { node: node('0'), visible, expanded })).toBeNull()
  })

  it('risolve le pagine: destinazioni con nome, riferimenti e indici; le rotte restano senza pagina', async () => {
    const pdfDocument = {
      getDestination: vi.fn(async (name) => (name === 'cap1' ? [{ num: 1, gen: 0 }] : null)),
      getPageIndex: vi.fn(async (ref) => {
        if (ref.num === 1) return 0
        if (ref.num === 5) return 1
        throw new Error('rotta')
      }),
    }
    const pages = await resolveOutlinePages(pdfDocument, flat)
    expect(Object.fromEntries(pages)).toEqual({ 0: 1, '0.0': 2, '0.0.0': 4, 0.1: 5, 2: 8, '2.0': 9 })
    expect(MAX_RESOLVED_ITEMS).toBeGreaterThanOrEqual(100)
  })

  it('una destinazione dà pagina e, solo se ha un tipo valido, la destinazione esplicita per lo scorrimento', async () => {
    const reference = { num: 5, gen: 0 }
    const xyz = [reference, { name: 'XYZ' }, 0, 700, null]
    const pdfDocument = {
      getDestination: async (name) => ({ cap: xyz, rotto: null })[name],
      getPageIndex: async (ref) => (ref === reference ? 1 : 0),
    }
    expect(await resolveDestination(pdfDocument, 'cap')).toEqual({ pageNumber: 2, explicitDest: xyz })
    expect(await resolveDestination(pdfDocument, [3])).toEqual({ pageNumber: 4, explicitDest: null })
    expect(await resolveDestination(pdfDocument, 'rotto')).toBeNull()
    expect(await resolveDestination(pdfDocument, [-1, { name: 'Fit' }])).toBeNull()
    expect(await resolveDestination(pdfDocument, ['x'])).toBeNull()
  })

  it('voce corrente: l ultima che inizia entro la pagina, o il suo antenato visibile se è in un ramo chiuso', () => {
    const pages = new Map([['0', 1], ['0.0', 2], ['0.0.0', 4], ['0.1', 5], ['2', 8], ['2.0', 9]])
    const expanded = new Set(['0'])
    expect(currentOutlineId(flat, pages, 1, expanded)).toBe('0')
    expect(currentOutlineId(flat, pages, 3, expanded)).toBe('0.0')
    // «Dettaglio» (pagina 4) è dentro «Sezione 1.1», chiusa: si evidenzia la sezione.
    expect(currentOutlineId(flat, pages, 4, expanded)).toBe('0.0')
    expect(currentOutlineId(flat, pages, 4, new Set(['0', '0.0']))).toBe('0.0.0')
    expect(currentOutlineId(flat, pages, 9, expanded)).toBe('2')
    expect(currentOutlineId(flat, new Map(), 3, expanded)).toBeNull()
  })
})

describe('miniature: lista virtualizzata', () => {
  it('casella con il rapporto della pagina, nei limiti', () => {
    expect(thumbBoxHeight(Math.SQRT2)).toBe(170)
    expect(thumbBoxHeight(1 / Math.SQRT2)).toBe(85)
    expect(thumbBoxHeight(10)).toBe(THUMB_MAX_HEIGHT)
    expect(thumbBoxHeight(0.1)).toBe(THUMB_MIN_HEIGHT)
    expect(thumbBoxHeight(Number.NaN)).toBe(170)
  })

  it('monta solo le righe visibili più il margine, anche su 1000 pagine', () => {
    const rowHeight = 206
    expect(visibleRange({ scrollTop: 0, viewportHeight: 600, rowHeight, count: 1000 })).toEqual({ start: 0, end: 3 + OVERSCAN })
    const middle = visibleRange({ scrollTop: 500 * rowHeight, viewportHeight: 600, rowHeight, count: 1000 })
    expect(middle).toEqual({ start: 500 - OVERSCAN, end: 503 + OVERSCAN })
    expect(middle.end - middle.start).toBeLessThan(15)
    expect(visibleRange({ scrollTop: 999 * rowHeight, viewportHeight: 600, rowHeight, count: 1000 }).end).toBe(1000)
    expect(visibleRange({ scrollTop: 0, viewportHeight: 600, rowHeight, count: 0 })).toEqual({ start: 0, end: 0 })
  })

  it('scorrimento minimo per mostrare una riga', () => {
    expect(scrollToReveal({ index: 0, scrollTop: 0, viewportHeight: 500, rowHeight: 100 })).toBeNull()
    expect(scrollToReveal({ index: 9, scrollTop: 0, viewportHeight: 500, rowHeight: 100 })).toBe(500)
    expect(scrollToReveal({ index: 2, scrollTop: 400, viewportHeight: 500, rowHeight: 100 })).toBe(200)
  })
})

describe('miniature: coda di rendering', () => {
  /** Disegno finto: ogni lavoro resta aperto finché il test non lo chiude. */
  function fakeDraw() {
    const jobs = []
    const draw = vi.fn((job) => {
      let settle
      const promise = new Promise((resolve, reject) => {
        settle = { resolve, reject }
      })
      const entry = {
        job,
        cancel: vi.fn(() => settle.reject(new Error('cancelled'))),
        finish: () => settle.resolve({ page: job.pageNumber, isConnected: false, width: 1, height: 1 }),
      }
      jobs.push(entry)
      return { promise, cancel: entry.cancel }
    })
    return { draw, jobs }
  }

  const job = (pageNumber, extra = {}) => ({ pageNumber, rotation: 0, width: 120, height: 170, dpr: 1, ...extra })
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

  it('al massimo due disegni insieme; una richiesta annullata prima di partire non parte', async () => {
    const { draw, jobs } = fakeDraw()
    const queue = createThumbnailQueue({ draw, concurrency: 2 })
    const seen = []
    queue.request(job(1), (canvas) => seen.push(canvas.page))
    queue.request(job(2), (canvas) => seen.push(canvas.page))
    const cancelThird = queue.request(job(3), (canvas) => seen.push(canvas.page))
    queue.request(job(4), (canvas) => seen.push(canvas.page))
    expect(draw).toHaveBeenCalledTimes(2)
    cancelThird()
    jobs[0].finish()
    await settle()
    expect(jobs.map((entry) => entry.job.pageNumber)).toEqual([1, 2, 4])
    expect(seen).toEqual([1])
  })

  it('una miniatura che esce dalla vista interrompe il suo disegno', async () => {
    const { draw, jobs } = fakeDraw()
    const queue = createThumbnailQueue({ draw })
    const onCanvas = vi.fn()
    const cancel = queue.request(job(1), onCanvas)
    cancel()
    expect(jobs[0].cancel).toHaveBeenCalled()
    await settle()
    expect(onCanvas).not.toHaveBeenCalled()
    expect(queue.stats.running).toBe(0)
  })

  it('i canvas finiti restano in cache (LRU) e si riusano; la rotazione è un altro disegno', async () => {
    const { draw, jobs } = fakeDraw()
    const queue = createThumbnailQueue({ draw, cacheSize: 2 })
    for (const page of [1, 2, 3]) {
      queue.request(job(page), () => {})
      jobs.at(-1).finish()
      await settle()
    }
    expect(queue.stats.cached).toBe(2)
    const again = vi.fn()
    queue.request(job(3), again)
    expect(again).toHaveBeenCalledTimes(1)
    expect(draw).toHaveBeenCalledTimes(3)
    // La pagina 1 è uscita dalla cache: si ridisegna.
    queue.request(job(1), () => {})
    expect(draw).toHaveBeenCalledTimes(4)
    queue.request(job(3, { rotation: 90 }), () => {})
    expect(draw).toHaveBeenCalledTimes(5)
  })

  it('reset svuota coda, disegni in corso e cache', async () => {
    const { draw, jobs } = fakeDraw()
    const queue = createThumbnailQueue({ draw, concurrency: 1 })
    queue.request(job(1), () => {})
    queue.request(job(2), () => {})
    queue.reset()
    expect(jobs[0].cancel).toHaveBeenCalled()
    await settle()
    expect(queue.stats).toEqual({ cached: 0, waiting: 0, running: 0 })
    expect(draw).toHaveBeenCalledTimes(1)
  })
})

describe('ricerca', () => {
  it('traduce gli stati di pdf.js, con o senza FindState', () => {
    const FindState = { FOUND: 0, NOT_FOUND: 1, WRAPPED: 2, PENDING: 3 }
    expect([0, 1, 2, 3].map((state) => findStatusOf(state, FindState))).toEqual(['found', 'notFound', 'wrapped', 'pending'])
    expect([0, 1, 2, 3].map((state) => findStatusOf(state))).toEqual(['found', 'notFound', 'wrapped', 'pending'])
  })

  it('costruisce l evento find con le opzioni, senza diacritici', () => {
    expect(findEvent({ query: 'Pagina', type: 'again', previous: true, caseSensitive: true, highlightAll: true })).toEqual({
      source: null,
      type: 'again',
      query: 'Pagina',
      caseSensitive: true,
      entireWord: false,
      highlightAll: true,
      findPrevious: true,
      matchDiacritics: false,
    })
  })

  it('scorciatoie: Ctrl/Cmd+F apre, F3 e Ctrl/Cmd+G vanno avanti, con Maiusc indietro', () => {
    const event = (keyName, extra = {}) => ({ key: keyName, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...extra })
    expect(findShortcut(event('f', { ctrlKey: true }))).toBe('open')
    expect(findShortcut(event('F', { metaKey: true }))).toBe('open')
    expect(findShortcut(event('f', { ctrlKey: true, altKey: true }))).toBeNull()
    expect(findShortcut(event('f'))).toBeNull()
    expect(findShortcut(event('F3'))).toBe('next')
    expect(findShortcut(event('F3', { shiftKey: true }))).toBe('previous')
    expect(findShortcut(event('g', { ctrlKey: true }))).toBe('next')
    expect(findShortcut(event('G', { metaKey: true, shiftKey: true }))).toBe('previous')
    expect(findShortcut(event('Enter'))).toBeNull()
  })

  it('riconosce i documenti senza testo e si ferma alla prima pagina con testo', async () => {
    const pageWith = (strings) => ({ getTextContent: async () => ({ items: strings.map((str) => ({ str })) }) })
    const scan = { numPages: 3, getPage: vi.fn(async () => pageWith(['', '  '])) }
    expect(await documentHasText(scan)).toBe(false)
    expect(scan.getPage).toHaveBeenCalledTimes(3)

    const text = { numPages: 1000, getPage: vi.fn(async (number) => pageWith(number === 2 ? ['ciao'] : [])) }
    expect(await documentHasText(text)).toBe(true)
    expect(text.getPage).toHaveBeenCalledTimes(2)
  })
})
