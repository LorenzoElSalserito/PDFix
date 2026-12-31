/**
 * Trasporto stdio dell'MCP: un messaggio JSON per riga, le risposte
 * sull'uscita e nient'altro.
 *
 * Le richieste girano una alla volta, come nell'app. Una richiesta annullata
 * non riceve risposta: se aspettava il suo turno non parte, se era in corso il
 * segnale che riceve la ferma.
 */

import { StringDecoder } from 'node:string_decoder'
import { RPC, errorResponse } from './protocol.js'

/** Una riga più lunga non è una richiesta di questi strumenti: si scarta mentre arriva. */
const MAX_LINE_LENGTH = 32 * 1024 * 1024
/** Tempo concesso al lavoro in corso quando l'ingresso si chiude: i client terminano il processo dopo due secondi. */
const CLOSE_GRACE_MS = 1000

/**
 * Le righe dell'ingresso, `null` per una troppo lunga. Finiscono solo con
 * «\n»: `readline` le chiude anche su U+2028 e U+2029, che un testo JSON può
 * contenere.
 */
function readLines(input, onLine, onEnd) {
  const decoder = new StringDecoder('utf8')
  let line = ''
  const add = (text) => {
    if (line !== null) line = line.length + text.length > MAX_LINE_LENGTH ? null : line + text
  }
  input.on('data', (chunk) => {
    const [rest, ...next] = decoder.write(chunk).split('\n')
    add(rest)
    for (const text of next) {
      onLine(line)
      line = ''
      add(text)
    }
  })
  input.on('end', () => {
    onLine(line)
    onEnd()
  })
}

/**
 * @param {object} options
 * @param {import('node:stream').Readable} options.input
 * @param {import('node:stream').Writable} options.output
 * @param {{handle: (message: unknown, signal: AbortSignal) => Promise<object|null>}} options.server
 * @param {() => Promise<boolean>} options.allowed chiesto prima di ogni messaggio
 * @param {AbortSignal} options.quit il processo deve chiudersi adesso
 * @returns {Promise<'closed'|'refused'>} fine dell'ingresso, o accesso negato
 */
export function serveStdio({ input, output, server, allowed, quit }) {
  return new Promise((resolve) => {
    /** Richieste senza risposta, ciascuna con ciò che la ferma. */
    const waiting = new Map()
    let queue = Promise.resolve()
    let ended = false
    let refused = false

    const send = (response) => output.write(`${JSON.stringify(response)}\n`)
    const stop = () => {
      ended = true
      for (const request of waiting.values()) request.abort()
    }
    const close = () => void queue.then(() => resolve('closed'))

    async function process(message, id, { signal }) {
      if (refused || ended) return
      if (!(await allowed())) {
        refused = true
        resolve('refused')
        return
      }
      const response = signal.aborted ? null : await server.handle(message, signal)
      waiting.delete(id)
      if (response && !signal.aborted) send(response)
    }

    function read(line) {
      if (refused || line?.trim() === '') return
      let message
      try {
        if (line === null) throw new Error('too long')
        message = JSON.parse(line)
      } catch {
        queue = queue.then(async () => {
          if (!refused && !ended && (await allowed())) send(errorResponse(undefined, RPC.parse, 'Parse error'))
        })
        return
      }
      const { id, method, params } = message ?? {}
      if (method === 'notifications/cancelled') {
        // Letta subito, non a turno: la richiesta che nomina può essere ancora in coda.
        waiting.get(params?.requestId)?.abort()
        return
      }
      const request = new AbortController()
      if (typeof id === 'string' || typeof id === 'number') waiting.set(id, request)
      queue = queue.then(() => process(message, id, request))
    }

    readLines(input, read, () => {
      // Chi ha già chiesto riceve la sua risposta, ma un'elaborazione lunga non
      // tiene in vita il server dopo che l'assistente se n'è andato.
      setTimeout(stop, CLOSE_GRACE_MS).unref()
      close()
    })
    quit.addEventListener('abort', () => {
      stop()
      close()
    })
  })
}
