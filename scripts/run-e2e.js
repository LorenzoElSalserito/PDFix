#!/usr/bin/env node
/**
 * Avvia la suite end-to-end dai sorgenti.
 *
 * Sotto Linux le finestre di Electron aperte sul display reale possono far
 * cadere la sessione Wayland: la suite gira quindi sempre sotto `xvfb-run -a`,
 * anche se la lancia una run config di IntelliJ o un `npm test` senza prefisso.
 * Chi l'ha già avvolta (la CI, o un `xvfb-run` esplicito) non paga un secondo
 * display: la variabile `PDFIX_E2E_VIRTUAL` dice che l'avvolgimento è fatto.
 *
 * Gli argomenti dopo il nome dello script passano a Playwright invariati.
 */

import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { virtualDisplayEnv } from './lib/artifacts.js'
import { resolveCommand } from './lib/system.js'

/**
 * Comando e ambiente per lanciare Playwright.
 *
 * @param {object} options
 * @param {NodeJS.Platform} options.platform
 * @param {NodeJS.ProcessEnv} options.env
 * @param {string | null} options.xvfbRun percorso di `xvfb-run`, se presente
 * @param {string[]} options.args argomenti per Playwright
 * @returns {{command: string, args: string[], env: NodeJS.ProcessEnv}}
 */
export function e2eCommand({ platform, env, xvfbRun, args }) {
  const playwright = ['playwright', 'test', ...args]
  if (platform !== 'linux') return { command: 'npx', args: playwright, env }

  const virtualEnv = { ...virtualDisplayEnv(env), PDFIX_E2E_VIRTUAL: '1' }
  if (env.PDFIX_E2E_VIRTUAL === '1') return { command: 'npx', args: playwright, env: virtualEnv }
  if (!xvfbRun) {
    throw new Error('xvfb-run non trovato: la suite end-to-end non gira mai sul display reale (installa xvfb).')
  }
  return { command: xvfbRun, args: ['-a', 'npx', ...playwright], env: virtualEnv }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { command, args, env } = e2eCommand({
    platform: process.platform,
    env: process.env,
    xvfbRun: process.platform === 'linux' ? resolveCommand('xvfb-run') : null,
    args: process.argv.slice(2),
  })
  const result = spawnSync(command, args, { stdio: 'inherit', env })
  process.exit(result.status ?? 1)
}
