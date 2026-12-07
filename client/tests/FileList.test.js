import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import FileList from '../src/components/FileList.vue'

const documents = [
  { id: '1', path: '/a.pdf', name: 'a.pdf', size: 2048 },
  { id: '2', path: '/b.pdf', name: 'b.pdf', size: 1024 * 1024 },
]

describe('FileList', () => {
  it('elenca i documenti numerati con la dimensione', () => {
    const wrapper = mount(FileList, { props: { documents } })
    const names = wrapper.findAll('[data-testid="file-name"]').map((node) => node.text())
    expect(names).toEqual(['1. a.pdf', '2. b.pdf'])
    expect(wrapper.text()).toContain('2.0 KB')
    expect(wrapper.text()).toContain('1.0 MB')
    expect(wrapper.text()).toContain('File caricati (2)')
  })

  it('emette la rimozione con l identificativo del documento', async () => {
    const wrapper = mount(FileList, { props: { documents } })
    await wrapper.findAll('[data-testid="remove-file"]')[1].trigger('click')
    expect(wrapper.emitted('remove')[0]).toEqual(['2'])
  })

  it('emette lo svuotamento dell elenco', async () => {
    const wrapper = mount(FileList, { props: { documents } })
    await wrapper.get('[data-testid="clear-files"]').trigger('click')
    expect(wrapper.emitted('clear')).toHaveLength(1)
  })
})

describe('FileList: riordino da tastiera', () => {
  const tre = [...documents, { id: '3', path: '/c.pdf', name: 'c.pdf', size: 10 }]
  let wrapper

  afterEach(() => wrapper?.unmount())

  /** Monta l'elenco come fa App: l'ordine emesso torna indietro come proprietà. */
  function mountControlled() {
    wrapper = mount(FileList, {
      attachTo: document.body,
      props: {
        documents: tre,
        'onUpdate:documents': (list) => wrapper.setProps({ documents: list }),
      },
    })
    return wrapper
  }

  const names = () => wrapper.findAll('[data-testid="file-name"]').map((node) => node.text())

  it('la maniglia e raggiungibile con Tab e ha un nome', () => {
    mountControlled()
    const handle = wrapper.findAll('.drag-handle')[0]
    expect(handle.attributes('tabindex')).toBe('0')
    expect(handle.attributes('role')).toBe('button')
    expect(handle.attributes('aria-label')).toBe('Sposta a.pdf')
  })

  it('le frecce sulla maniglia spostano la riga e annunciano la posizione', async () => {
    mountControlled()
    await wrapper.findAll('.drag-handle')[0].trigger('keydown', { key: 'ArrowDown' })
    await flushPromises()

    expect(names()).toEqual(['1. b.pdf', '2. a.pdf', '3. c.pdf'])
    expect(wrapper.get('[data-testid="file-list-announcer"]').text()).toBe('a.pdf: posizione 2 di 3')
    // Il focus segue la riga spostata, così si può continuare a premere.
    expect(document.activeElement?.getAttribute('data-handle-id')).toBe('1')
  })

  it('Alt+freccia sposta la riga da qualunque suo controllo', async () => {
    mountControlled()
    await wrapper.findAll('[data-testid="remove-file"]')[2].trigger('keydown', { key: 'ArrowUp', altKey: true })
    await flushPromises()
    expect(names()).toEqual(['1. a.pdf', '2. c.pdf', '3. b.pdf'])
  })

  it('non sposta oltre i bordi dell elenco', async () => {
    mountControlled()
    await wrapper.findAll('.drag-handle')[0].trigger('keydown', { key: 'ArrowUp' })
    await flushPromises()
    expect(wrapper.emitted('update:documents')).toBeUndefined()
    expect(names()).toEqual(['1. a.pdf', '2. b.pdf', '3. c.pdf'])
  })

  it('da un nome ai pulsanti di rimozione', () => {
    mountControlled()
    expect(wrapper.findAll('[data-testid="remove-file"]')[1].attributes('aria-label')).toBe('Rimuovi b.pdf')
  })
})

describe('FileList: comando Visualizza', () => {
  const misti = [
    { id: '1', path: '/a.pdf', name: 'a.pdf', size: 10, kind: 'pdf' },
    { id: '2', path: '/foto.png', name: 'foto.png', size: 10, kind: 'immagine' },
  ]
  let wrapper

  afterEach(() => wrapper?.unmount())

  const mountList = (props = {}) => {
    wrapper = mount(FileList, { attachTo: document.body, props: { documents: misti, viewable: true, ...props } })
    return wrapper
  }

  it('solo le righe PDF hanno il pulsante, con un nome accessibile', () => {
    mountList()
    const buttons = wrapper.findAll('[data-testid="view-file"]')
    expect(buttons).toHaveLength(1)
    expect(buttons[0].attributes('aria-label')).toBe('Visualizza a.pdf')
  })

  it('pulsante, doppio clic e Invio sulla riga emettono la visualizzazione', async () => {
    mountList()
    const row = wrapper.findAll('[data-testid="file-item"]')[0]
    await wrapper.get('[data-testid="view-file"]').trigger('click')
    await row.trigger('dblclick')
    await row.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('view')).toHaveLength(3)
    expect(wrapper.emitted('view')[0][0]).toMatchObject({ id: '1', path: '/a.pdf' })
    // Il doppio clic lascia il focus sulla riga: alla chiusura il dialogo ve lo riporta.
    expect(document.activeElement).toBe(row.element)
  })

  it('la riga PDF si raggiunge con Tab e spiega i comandi; le immagini no', () => {
    mountList()
    const [pdf, image] = wrapper.findAll('[data-testid="file-item"]')
    expect(pdf.attributes('tabindex')).toBe('0')
    const hint = document.getElementById(pdf.attributes('aria-describedby'))
    expect(hint.textContent).toContain('Invio')
    expect(image.attributes('tabindex')).toBeUndefined()
  })

  it('il doppio clic su un pulsante della riga e Invio sui suoi controlli non aprono', async () => {
    mountList()
    await wrapper.findAll('[data-testid="remove-file"]')[0].trigger('dblclick')
    await wrapper.findAll('[data-testid="remove-file"]')[0].trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('view')).toBeUndefined()
  })

  it('con il visualizzatore spento il comando non c è', async () => {
    mountList({ viewable: false })
    expect(wrapper.find('[data-testid="view-file"]').exists()).toBe(false)
    await wrapper.findAll('[data-testid="file-item"]')[0].trigger('dblclick')
    expect(wrapper.emitted('view')).toBeUndefined()
  })
})
