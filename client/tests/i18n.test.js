import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { LANGUAGES, createTranslator, dictionaries, resolveLanguage } from '../src/i18n/index.js'
import { OPERATIONS, OPERATION_GROUPS } from '../../core/catalog.js'
import { formatErrorMessage } from '../../core/errors.js'
import { SETTINGS_FIELDS, SETTINGS_SECTIONS } from '../../electron/lib/settings-schema.js'
import { GROUP_ICONS, GROUP_ORDER } from '../src/lib/groups.js'
import { useI18n } from '../src/composables/useI18n.js'
import InfoDialog from '../src/components/InfoDialog.vue'

describe('dizionari', () => {
  it('coprono le stesse chiavi in entrambe le lingue', () => {
    const italiane = Object.keys(dictionaries.it).sort()
    const inglesi = Object.keys(dictionaries.en).sort()
    expect(inglesi).toEqual(italiane)
  })

  it('non lasciano testi vuoti', () => {
    for (const [lingua, dizionario] of Object.entries(dictionaries)) {
      for (const [chiave, testo] of Object.entries(dizionario)) {
        expect(typeof testo, `${lingua}.${chiave}`).toBe('string')
        expect(testo.trim().length, `${lingua}.${chiave}`).toBeGreaterThan(0)
      }
    }
  })

  it('traducono davvero: nessuna voce inglese identica all italiana per errore', () => {
    // Alcune stringhe coincidono legittimamente (nomi propri, sigle): si
    // controlla che la maggioranza schiacciante sia effettivamente tradotta.
    const chiavi = Object.keys(dictionaries.it)
    const identiche = chiavi.filter((chiave) => dictionaries.it[chiave] === dictionaries.en[chiave])
    expect(identiche.length / chiavi.length).toBeLessThan(0.1)
  })

  it('offre un selettore con le lingue disponibili', () => {
    expect(LANGUAGES.map((lingua) => lingua.value)).toEqual(Object.keys(dictionaries))
    expect(LANGUAGES.every((lingua) => lingua.short.length === 2)).toBe(true)
  })
})

describe('traduttore', () => {
  it('usa la lingua richiesta', () => {
    expect(createTranslator('en')('info.reportBug')).toBe('Report a bug')
    expect(createTranslator('it')('info.reportBug')).toBe('Segnala un Bug')
  })

  it('ricade sull italiano e poi sul testo fornito', () => {
    const t = createTranslator('en')
    expect(t('chiave.assente', 'Etichetta dal catalogo')).toBe('Etichetta dal catalogo')
    expect(t('chiave.assente')).toBe('chiave.assente')
  })

  it('sostituisce i segnaposto con i valori forniti', () => {
    const t = createTranslator('it')
    expect(t('files.title', { count: 3 })).toBe('File caricati (3)')
    expect(t('status.progress', { current: 2, total: 5, pages: 7 })).toBe('Elaborazione 2 di 5 — 7 pagine lette')
    // Un segnaposto senza valore resta visibile invece di sparire in silenzio.
    expect(t('files.title')).toBe('File caricati ({count})')
    expect(t('chiave.assente', 'Riserva {n}', { n: 1 })).toBe('Riserva 1')
  })

  it('con una sola pagina usa il singolare, nell interfaccia e nel motore', () => {
    const it_ = createTranslator('it')
    const en = createTranslator('en')
    expect(it_('status.pages', { count: 1 })).toBe('1 pagina')
    expect(en('status.pages', { count: 1 })).toBe('1 page')
    expect(en('status.pages', { count: 2 })).toBe('2 pages')
    expect(en('files.title', { count: 1 })).toBe('Files loaded (1)')
    const parametri = { page: 9, count: 1 }
    expect(formatErrorMessage('pages.outOfRange', parametri)).toBe('Pagina 9 inesistente: il documento ha 1 pagina.')
    expect(it_('errors.pages.outOfRange', parametri)).toBe(formatErrorMessage('pages.outOfRange', parametri))
  })

  it('usa gli stessi segnaposto in entrambe le lingue', () => {
    const segnaposto = (testo) => [...testo.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort()
    for (const chiave of Object.keys(dictionaries.it)) {
      expect(segnaposto(dictionaries.en[chiave]), chiave).toEqual(segnaposto(dictionaries.it[chiave]))
    }
  })

  it('dichiara la lingua scelta sulla radice del documento', () => {
    const { setLanguage } = useI18n()
    setLanguage('en')
    expect(document.documentElement.lang).toBe('en')
    setLanguage('de')
    expect(document.documentElement.lang).toBe('it')
  })

  it('normalizza una lingua sconosciuta', () => {
    expect(resolveLanguage('de')).toBe('it')
    expect(resolveLanguage('en')).toBe('en')
  })
})

describe('InfoDialog', () => {
  const info = { version: '1.0.0', electron: '43.0.0', chrome: '130', node: '20.19.2' }

  it('mostra autore, licenza e versione', () => {
    const { setLanguage } = useI18n()
    setLanguage('it')
    const wrapper = mount(InfoDialog, { props: { open: true, info } })
    expect(wrapper.get('[data-testid="info-author"]').text()).toBe(
      'Sviluppato da Lorenzo De Marco — licenza AGPLv3',
    )
    expect(wrapper.get('[data-testid="info-version"]').text()).toContain('1.0.0')
  })

  it('si traduce con la lingua scelta', async () => {
    const { setLanguage } = useI18n()
    setLanguage('en')
    const wrapper = mount(InfoDialog, { props: { open: true, info } })
    expect(wrapper.get('[data-testid="info-author"]').text()).toBe(
      'Developed by Lorenzo De Marco — AGPLv3 licence',
    )
    expect(wrapper.get('[data-testid="report-bug"]').text()).toBe('Report a bug')
    setLanguage('it')
  })

  it('emette la richiesta di segnalazione e la chiusura', async () => {
    const wrapper = mount(InfoDialog, { props: { open: true, info } })
    await wrapper.get('[data-testid="report-bug"]').trigger('click')
    await wrapper.get('[data-testid="info-close"]').trigger('click')
    expect(wrapper.emitted('report')).toHaveLength(1)
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('emette la richiesta di donazione', async () => {
    const wrapper = mount(InfoDialog, { props: { open: true, info } })
    await wrapper.get('[data-testid="donate"]').trigger('click')
    expect(wrapper.emitted('donate')).toHaveLength(1)
  })

  it('traduce anche il pulsante delle donazioni', () => {
    const { setLanguage } = useI18n()
    setLanguage('en')
    const inglese = mount(InfoDialog, { props: { open: true, info } })
    expect(inglese.get('[data-testid="donate"]').text()).toBe('Donate')

    setLanguage('it')
    const italiano = mount(InfoDialog, { props: { open: true, info } })
    expect(italiano.get('[data-testid="donate"]').text()).toBe('Donazioni')
  })
})

describe('copertura delle etichette', () => {
  const lingue = Object.entries(dictionaries)
  const presente = (chiave) =>
    lingue.filter(([, dizionario]) => !Object.hasOwn(dizionario, chiave)).map(([lingua]) => lingua)

  /** Chiave specifica dell'operazione oppure chiave comune a più operazioni. */
  const presenteConFallback = (specifica, comune) =>
    lingue
      .filter(
        ([, dizionario]) => !Object.hasOwn(dizionario, specifica) && !Object.hasOwn(dizionario, comune),
      )
      .map(([lingua]) => lingua)

  const visibili = OPERATIONS.filter((operazione) => !operazione.hidden)

  it('traduce nome e descrizione di ogni operazione del catalogo', () => {
    for (const operazione of visibili) {
      expect(presente(`operations.${operazione.name}.label`), operazione.name).toEqual([])
      expect(presente(`operations.${operazione.name}.description`), operazione.name).toEqual([])
    }
  })

  it('traduce ogni parametro chiesto all utente', () => {
    for (const operazione of visibili) {
      for (const parametro of operazione.params ?? []) {
        const dove = `${operazione.name}.${parametro.key}`
        expect(
          presenteConFallback(
            `params.${operazione.name}.${parametro.key}.label`,
            `params.${parametro.key}.label`,
          ),
          dove,
        ).toEqual([])
        if (parametro.help) {
          expect(
            presenteConFallback(
              `params.${operazione.name}.${parametro.key}.help`,
              `params.${parametro.key}.help`,
            ),
            `${dove} (aiuto)`,
          ).toEqual([])
        }
      }
    }
  })

  it('traduce ogni voce degli elenchi a discesa', () => {
    for (const operazione of visibili) {
      for (const parametro of operazione.params ?? []) {
        for (const voce of parametro.options ?? []) {
          expect(
            presenteConFallback(
              `params.${operazione.name}.${parametro.key}.options.${voce.value}`,
              `params.${parametro.key}.options.${voce.value}`,
            ),
            `${operazione.name}.${parametro.key}.${voce.value}`,
          ).toEqual([])
        }
      }
    }
  })

  it('traduce i gruppi della pulsantiera', () => {
    expect(presente('groups.all')).toEqual([])
    for (const gruppo of OPERATION_GROUPS) expect(presente(`groups.${gruppo.id}`), gruppo.id).toEqual([])
  })

  it('rispecchia nel renderer l ordine dei gruppi del catalogo', () => {
    expect(GROUP_ORDER).toEqual(OPERATION_GROUPS.map((gruppo) => gruppo.id))
    expect(Object.keys(GROUP_ICONS).sort()).toEqual([...GROUP_ORDER].sort())
    for (const operazione of OPERATIONS.filter((candidata) => !candidata.hidden)) {
      expect(GROUP_ORDER, operazione.name).toContain(operazione.group)
    }
  })

  it('traduce ogni campo e ogni sezione delle impostazioni', () => {
    for (const campo of SETTINGS_FIELDS) {
      expect(presente(`settingsFields.${campo.key}.label`), campo.key).toEqual([])
      if (campo.help) expect(presente(`settingsFields.${campo.key}.help`), campo.key).toEqual([])
    }
    for (const sezione of SETTINGS_SECTIONS) expect(presente(`sections.${sezione.id}`), sezione.id).toEqual([])
  })

  it('traduce le voci del tema, l unico elenco delle impostazioni con testo proprio', () => {
    const tema = SETTINGS_FIELDS.find((campo) => campo.key === 'theme')
    for (const voce of tema.options) expect(presente(`themes.${voce.value}`), String(voce.value)).toEqual([])
  })
})
