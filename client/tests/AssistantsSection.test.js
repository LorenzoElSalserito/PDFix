import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import SettingsDialog from '../src/components/SettingsDialog.vue'
import { assistantConfig } from '../src/lib/assistantConfig.js'
import { SETTINGS_SNAPSHOT, installBridge } from './helpers.js'

enableAutoUnmount(afterEach)

const LAUNCH = {
  command: '/opt/PDF fix/pdfix',
  args: ['/home/ada/.config/pdfix/mcp/pdfix-mcp.cjs'],
  env: { ELECTRON_RUN_AS_NODE: '1', PDFIX_DATA_DIR: '/home/ada/.config/pdfix' },
  platform: 'linux',
}

function mountDialog(values = {}, assistants = {}) {
  const api = { launch: vi.fn(async () => LAUNCH), chooseFolder: vi.fn(async () => '/home/ada/Documenti'), ...assistants }
  installBridge({ assistants: api })
  const wrapper = mount(SettingsDialog, {
    attachTo: document.body,
    props: {
      open: true,
      fields: SETTINGS_SNAPSHOT.fields,
      sections: SETTINGS_SNAPSHOT.sections,
      features: SETTINGS_SNAPSHOT.features,
      values: { ...SETTINGS_SNAPSHOT.values, assistantAccess: 'off', assistantFolders: [], ...values },
    },
  })
  const at = (name) => wrapper.find(`[data-testid="assistants-${name}"]`)
  return { wrapper, api, at }
}

describe('Assistenti IA nelle preferenze', () => {
  it('spenti, non preparano nessun server', async () => {
    const { api, at } = mountDialog()
    await flushPromises()
    expect(at('access').element.value).toBe('off')
    expect(at('config').exists()).toBe(false)
    expect(api.launch).not.toHaveBeenCalled()
  })

  it('accesi, chiedono una cartella e danno la configurazione; si salva tutto insieme', async () => {
    const { wrapper, at } = mountDialog()
    await at('access').setValue('write')
    await flushPromises()
    expect(at('no-folder').exists()).toBe(true)
    await at('add-folder').trigger('click')
    await flushPromises()
    await at('add-folder').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('[data-testid="assistants-folder"]').map((item) => item.text())).toEqual(['/home/ada/Documenti'])
    expect(at('config').text()).toContain("-- '/opt/PDF fix/pdfix'")
    await at('format').setValue('codex')
    expect(at('config').text()).toContain('[mcp_servers.pdfix]')
    await wrapper.get('[data-testid="settings-save"]').trigger('click')
    expect(wrapper.emitted('save')[0][0]).toMatchObject({ assistantAccess: 'write', assistantFolders: ['/home/ada/Documenti'] })
  })

  it('tolta una cartella, il fuoco resta nella sezione', async () => {
    const { wrapper, at } = mountDialog({ assistantAccess: 'read', assistantFolders: ['/uno', '/due'] })
    await flushPromises()
    await wrapper.get('[aria-label="Togli /uno"]').trigger('click')
    expect(wrapper.findAll('[data-testid="assistants-folder"]').map((item) => item.text())).toEqual(['/due'])
    expect(document.activeElement).toBe(at('add-folder').element)
  })

  it('dice quando questa versione di PDFix non si può collegare', async () => {
    const { wrapper, at } = mountDialog({ assistantAccess: 'read' }, { launch: async () => null })
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('portabile')
    expect(at('config').exists()).toBe(false)
  })

  it('se la copia del server non riesce lo dice, e riaccendendo riprova', async () => {
    const launch = vi.fn().mockRejectedValueOnce(new Error('ENOSPC')).mockResolvedValue(LAUNCH)
    const { wrapper, at } = mountDialog({ assistantAccess: 'read' }, { launch })
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('spazio libero')
    await at('access').setValue('off')
    await at('access').setValue('read')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(at('config').exists()).toBe(true)
  })
})

describe('configurazioni degli assistenti', () => {
  it('il JSON e il TOML riportano gli stessi valori', () => {
    expect(JSON.parse(assistantConfig('json', LAUNCH)).mcpServers.pdfix).toEqual({ command: LAUNCH.command, args: LAUNCH.args, env: LAUNCH.env })
    expect(assistantConfig('codex', LAUNCH).split('\n')).toEqual([
      '[mcp_servers.pdfix]',
      'command = "/opt/PDF fix/pdfix"',
      'args = ["/home/ada/.config/pdfix/mcp/pdfix-mcp.cjs"]',
      'env = { ELECTRON_RUN_AS_NODE = "1", PDFIX_DATA_DIR = "/home/ada/.config/pdfix" }',
    ])
  })

  it('il comando per PowerShell protegge spazi, dollari e barra finale', () => {
    const config = assistantConfig('claude', { ...LAUNCH, platform: 'win32', command: 'C:\\Program Files\\PDFix\\PDFix.exe', args: ['C:\\Utenti\\a$b\\s.cjs', 'D:\\con spazio\\'] })
    expect(config).toContain('"C:\\Program Files\\PDFix\\PDFix.exe"')
    expect(config).toContain("'C:\\Utenti\\a$b\\s.cjs'")
    expect(config).toContain('"D:\\con spazio\\\\"')
  })
})
