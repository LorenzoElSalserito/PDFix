/**
 * Client del motore PDF.
 *
 * Ogni richiesta gira in un processo figlio dedicato, creato con il flag V8 che
 * impone il limite di memoria scelto dall'utente. Un processo per richiesta
 * significa che una modifica delle preferenze ha effetto immediato, che una
 * elaborazione fuori controllo non intacca l'interfaccia e che il timeout può
 * essere applicato semplicemente terminando il figlio.
 */

import { fork } from 'node:child_process'
import { engineError, failure } from '../../core/errors.js'

const KILL_GRACE_MS = 2000

/**
 * @param {object} options
 * @param {string} options.engineEntry percorso del bundle del motore
 * @param {() => number} options.memoryLimitMb limite di heap da applicare
 * @param {() => number} options.timeoutMs tempo massimo per una richiesta
 */
export function createEngineClient({ engineEntry, memoryLimitMb, timeoutMs }) {
  const running = new Set()

  function terminate(child) {
    running.delete(child)
    if (child.exitCode !== null || child.signalCode !== null) return
    child.kill('SIGTERM')
    setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    }, KILL_GRACE_MS).unref?.()
  }

  /**
   * Esegue una richiesta sul motore.
   *
   * @param {object} request
   * @param {{onProgress?: (progress: object) => void, kind?: 'run'|'inspect'|'describe'}} [handlers]
   * @returns {Promise<object>} busta `{ok, ...}` prodotta dal motore
   */
  function run(request, { onProgress, kind = 'run' } = {}) {
    return new Promise((resolve) => {
      const limit = memoryLimitMb()
      const child = fork(engineEntry, [], {
        execArgv: [`--max-old-space-size=${limit}`],
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
        // Lo stdout non viene letto: in `pipe`, un figlio che scrivesse molto
        // si bloccherebbe a buffer pieno. Lo stderr serve a riconoscere
        // l'esaurimento della memoria.
        stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      })
      running.add(child)

      let settled = false
      let stderr = ''
      child.stderr?.setEncoding('utf8').on('data', (chunk) => { stderr += chunk })

      const finish = (result) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        terminate(child)
        resolve(result)
      }

      const timer = setTimeout(() => {
        finish(failure(engineError('engine.timeout', { seconds: Math.round(timeoutMs() / 1000) })))
      }, timeoutMs())

      child.on('message', (message) => {
        if (!message || typeof message !== 'object') return
        if (message.progress) onProgress?.(message.progress)
        else if (message.result) finish(message.result)
      })

      child.on('error', () => {
        finish(failure(engineError('engine.startFailed')))
      })

      // `close`, non `exit`: arriva dopo la chiusura dello stderr, quindi il
      // messaggio di memoria esaurita è già stato letto tutto.
      child.on('close', (code, signal) => {
        if (settled) return
        if (/heap out of memory|Allocation failed/i.test(stderr)) {
          finish(failure(engineError('engine.outOfMemory', { limit })))
          return
        }
        // L'eccezione che ha fatto cadere il motore non ha traduzione, ma è più
        // utile del solo codice d'uscita. Si cerca la riga dell'errore: Node
        // chiude lo stderr con la propria versione, che non spiega nulla.
        const cause = stderr
          .split('\n')
          .map((line) => line.trim())
          .findLast((line) => /\b\w*Error\b/.test(line))
        finish(cause ? failure(new Error(cause)) : failure(engineError('engine.crashed', { exit: code ?? signal })))
      })

      child.send({ id: 1, request, kind })
    })
  }

  /**
   * Chiede al motore i parametri che dipendono dal documento scelto.
   *
   * Passa dallo stesso processo figlio di `run`: leggere un PDF sconosciuto è
   * un'operazione che può fallire o consumare memoria come qualunque altra, e
   * non deve poterlo fare dentro il processo principale.
   */
  function inspect(request) {
    return run(request, { kind: 'inspect' })
  }

  /** Termina eventuali elaborazioni ancora attive, alla chiusura dell'app. */
  function dispose() {
    for (const child of [...running]) terminate(child)
  }

  return { run, inspect, dispose, get activeCount() { return running.size } }
}
