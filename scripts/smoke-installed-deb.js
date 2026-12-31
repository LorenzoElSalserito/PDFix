#!/usr/bin/env node
/**
 * Installa il .deb finito con apt come farebbe una persona, avvia PDFix con il
 * comando della voce di menu, rimuove il pacchetto e cerca ciò che resta.
 *
 *   xvfb-run -a node scripts/smoke-installed-deb.js              # .deb della versione corrente in release/
 *   xvfb-run -a node scripts/smoke-installed-deb.js <programma>  # un'app già installata o scompattata
 *
 * È fatto per la macchina della CI, che poi si butta: la prima forma usa sudo.
 */

import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import net from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { PKG_NAME, TARGET_SUFFIXES, currentArtifact, isEntrypoint } from './lib/release-meta.js'

const COMMAND = `/usr/bin/${PKG_NAME}`
const LEFTOVERS = [COMMAND, `/etc/apparmor.d/${PKG_NAME}`, '/opt/PDFix']
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function until(what, check, timeout) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    if (await check()) return
    await pause(300)
  }
  throw new Error(`${what}: niente dopo ${timeout / 1000} s`)
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer().once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

/** Una domanda alla pagina attraverso il protocollo di DevTools. */
function evaluate(address, expression) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(address)
    const end = (settle, value) => {
      clearTimeout(timer)
      socket.close()
      settle(value)
    }
    const timer = setTimeout(() => end(reject, new Error('la finestra non risponde')), 10_000)
    socket.onerror = () => end(reject, new Error('nessun collegamento con la finestra'))
    socket.onopen = () =>
      socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }))
    socket.onmessage = ({ data }) => end(resolve, JSON.parse(data).result?.result?.value)
  })
}

async function checkStart(program) {
  const home = mkdtempSync(path.join(tmpdir(), 'pdfix-installato-'))
  const port = await freePort()
  let output = ''
  const app = spawn(program, [`--remote-debugging-port=${port}`], {
    cwd: home,
    detached: true,
    env: { ...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, 'config'), XDG_CACHE_HOME: path.join(home, 'cache') },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  for (const stream of [app.stdout, app.stderr]) stream.on('data', (chunk) => (output = (output + chunk).slice(-4000)))
  let ended
  const stopped = new Promise((resolve) => {
    app.once('error', (error) => resolve(error.message))
    app.once('exit', (code, signal) => resolve(String(code ?? signal)))
  }).then((how) => (ended = how))
  try {
    await until('finestra principale', async () => {
      if (ended !== undefined) throw new Error(`PDFix si è chiuso da solo: ${ended}`)
      const pages = await fetch(`http://127.0.0.1:${port}/json/list`).then((answer) => answer.json(), () => [])
      for (const page of pages.filter((item) => item.type === 'page')) {
        if (await evaluate(page.webSocketDebuggerUrl, "document.querySelector('[data-testid=settings-open]') !== null").catch(() => false)) return true
      }
      return false
    }, 90_000)
  } catch (error) {
    throw new Error(`${error.message}\n${output}`)
  } finally {
    if (ended === undefined) {
      process.kill(-app.pid, 'SIGTERM')
      await Promise.race([stopped, pause(10_000)])
      if (ended === undefined) process.kill(-app.pid, 'SIGKILL')
    }
    await pause(500)
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
  }
}

async function main(program) {
  if (program) return checkStart(path.resolve(program))
  const sudo = (...args) => execFileSync('sudo', args, { stdio: 'inherit' })
  sudo('apt-get', 'install', '-y', currentArtifact(TARGET_SUFFIXES.deb))
  try {
    await checkStart(COMMAND)
  } finally {
    sudo('apt-get', 'purge', '-y', PKG_NAME)
  }
  const left = LEFTOVERS.filter((file) => existsSync(file))
  if (left.length > 0) throw new Error(`la rimozione lascia: ${left.join(', ')}`)
}

if (isEntrypoint(import.meta.url)) {
  // Solo un controllo arrivato in fondo è un successo: Node esce con 0 anche quando una promessa resta in attesa.
  process.exitCode = 1
  main(process.argv[2]).then(
    () => {
      process.exitCode = 0
      console.log('PDFix installato: verificato')
    },
    (error) => console.error(`smoke-installed-deb: ${error.message}`),
  )
}
