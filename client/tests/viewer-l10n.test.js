/**
 * Adattatore di localizzazione di pdf.js: gli id `pdfjs-*` usati dal
 * visualizzatore si risolvono dai dizionari del progetto, nelle due lingue, e
 * seguono gli elementi che pdf.js aggiunge dopo.
 */

import { describe, expect, it } from 'vitest'
import { dictionaries } from '../src/i18n/index.js'
import { createTranslator } from '../src/i18n/index.js'
import { PDFJS_MESSAGES, ViewerL10n } from '../src/viewer/engine/l10n.js'

function adapter(language = 'it') {
  const state = { language }
  const l10n = new ViewerL10n({
    t: (key, vars) => createTranslator(state.language)(key, vars),
    language: () => state.language,
  })
  return { l10n, state }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

function pageDiv(number) {
  const div = document.createElement('div')
  div.className = 'page'
  div.setAttribute('data-l10n-id', 'pdfjs-page-landmark')
  div.setAttribute('data-l10n-args', JSON.stringify({ page: number }))
  return div
}

describe('adattatore l10n di pdf.js', () => {
  it('ogni id tradotto ha la sua chiave in italiano e in inglese', () => {
    for (const [id, entry] of Object.entries(PDFJS_MESSAGES)) {
      if (entry.date) continue
      expect(dictionaries.it[entry.key], `${id} → ${entry.key} (it)`).toBeTruthy()
      expect(dictionaries.en[entry.key], `${id} → ${entry.key} (en)`).toBeTruthy()
    }
  })

  it('risolve gli id con i segnaposti e ricade sul testo di pdf.js per gli altri', async () => {
    const { l10n } = adapter('en')
    expect(await l10n.get('pdfjs-page-landmark', { page: 3 })).toBe('Page 3')
    expect(await l10n.get('pdfjs-editor-ink-editor', null, 'Drawing editor')).toBe('Drawing editor')
    expect(await l10n.get(['pdfjs-rendering-error'])).toEqual(['This page couldn’t be drawn.'])
    expect(l10n.getLanguage()).toBe('en')
    expect(l10n.getDirection()).toBe('ltr')
  })

  it('traduce le pagine presenti e quelle che pdf.js aggiunge dopo', async () => {
    const { l10n } = adapter('it')
    const root = document.createElement('div')
    root.append(pageDiv(1))
    document.body.append(root)

    await l10n.translate(root)
    expect(root.firstElementChild.getAttribute('aria-label')).toBe('Pagina 1')

    const second = pageDiv(2)
    root.append(second)
    await tick()
    expect(second.getAttribute('aria-label')).toBe('Pagina 2')

    // Gli argomenti cambiano quando pdf.js rinumera una pagina.
    second.setAttribute('data-l10n-args', JSON.stringify({ page: 7 }))
    await tick()
    expect(second.getAttribute('aria-label')).toBe('Pagina 7')

    await l10n.destroy()
    root.remove()
  })

  it('in pausa non osserva; alla ripresa recupera e al cambio di lingua ritraduce', async () => {
    const { l10n, state } = adapter('it')
    const root = document.createElement('div')
    document.body.append(root)
    await l10n.translate(root)

    l10n.pause()
    const page = pageDiv(4)
    root.append(page)
    await tick()
    expect(page.hasAttribute('aria-label')).toBe(false)
    l10n.resume()
    expect(page.getAttribute('aria-label')).toBe('Pagina 4')

    state.language = 'en'
    l10n.refresh()
    expect(page.getAttribute('aria-label')).toBe('Page 4')

    await l10n.destroy()
    root.remove()
  })

  it('release lascia andare un contenitore chiuso e continua a seguire gli altri', async () => {
    const { l10n, state } = adapter('it')
    const closed = document.createElement('div')
    const open = document.createElement('div')
    document.body.append(closed, open)
    await l10n.translate(closed)
    await l10n.translate(open)

    l10n.release(closed)
    l10n.release(closed)
    const late = pageDiv(2)
    closed.append(late)
    const page = pageDiv(3)
    open.append(page)
    await tick()
    expect(late.hasAttribute('aria-label')).toBe(false)
    expect(page.getAttribute('aria-label')).toBe('Pagina 3')

    // Né il cambio di lingua né la ripresa lo toccano più: non è trattenuto.
    state.language = 'en'
    l10n.refresh()
    l10n.pause()
    l10n.resume()
    expect(late.hasAttribute('aria-label')).toBe(false)
    expect(page.getAttribute('aria-label')).toBe('Page 3')

    await l10n.destroy()
    closed.remove()
    open.remove()
  })

  it('mette il testo nel contenuto quando l id non ha attributo e lascia stare gli id ignoti', () => {
    const { l10n } = adapter('it')
    const date = document.createElement('time')
    date.setAttribute('data-l10n-id', 'pdfjs-annotation-date-time-string')
    date.setAttribute('data-l10n-args', JSON.stringify({ dateObj: Date.UTC(2026, 0, 2, 3, 4, 5) }))
    expect(l10n.translateElement(date)).toBe(true)
    expect(date.textContent).toMatch(/2026|26/)

    const unknown = document.createElement('div')
    unknown.setAttribute('data-l10n-id', 'pdfjs-editor-stamp-editor')
    unknown.textContent = 'originale'
    expect(l10n.translateElement(unknown)).toBe(false)
    expect(unknown.textContent).toBe('originale')
  })
})
