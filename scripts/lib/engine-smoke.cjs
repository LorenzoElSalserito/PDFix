/**
 * Prova del runtime incluso nel pacchetto, senza interfaccia.
 *
 * Gira dentro l'eseguibile impacchettato avviato con `ELECTRON_RUN_AS_NODE=1`:
 * il Node è quello di Electron, il motore è quello dell'archivio asar del
 * pacchetto. Il motore parte come lo fa partire l'applicazione (`fork` con
 * `ELECTRON_RUN_AS_NODE`) e riceve un'unione in PDF/A, l'operazione che tocca
 * più risorse incluse: due PDF in ingresso, il profilo colore sRGB incorporato,
 * i metadati XMP.
 *
 *   ELECTRON_RUN_AS_NODE=1 <eseguibile> engine-smoke.cjs <cartella di lavoro>
 *
 * La cartella contiene `sample1.pdf` e `sample2.pdf`; l'esito finisce in
 * `report.json`, perché l'eseguibile portabile di Windows non inoltra lo
 * standard output del programma che avvia.
 */

const { fork } = require('node:child_process')
const { writeFileSync } = require('node:fs')
const path = require('node:path')

const TIMEOUT_MS = 120_000

const workDir = process.argv[2]
const engine = path.join(process.resourcesPath ?? '', 'app.asar', 'dist', 'engine', 'engine.cjs')

function finish(result) {
  const report = { electron: process.versions.electron ?? null, engine, result }
  writeFileSync(path.join(workDir, 'report.json'), JSON.stringify(report, null, 2))
  process.stdout.write(`${JSON.stringify(report)}\n`)
  process.exit(result.ok ? 0 : 1)
}

if (!workDir) {
  process.stderr.write('uso: ELECTRON_RUN_AS_NODE=1 <eseguibile> engine-smoke.cjs <cartella di lavoro>\n')
  process.exit(2)
}
if (!process.resourcesPath) finish({ ok: false, error: 'process.resourcesPath assente: non è un eseguibile Electron impacchettato' })

const child = fork(engine, [], {
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
})
const timer = setTimeout(() => finish({ ok: false, error: `nessuna risposta dal motore in ${TIMEOUT_MS / 1000} s` }), TIMEOUT_MS)

child.on('message', (message) => {
  if (!message?.result) return
  clearTimeout(timer)
  child.kill()
  finish(message.result)
})
child.on('error', (error) => finish({ ok: false, error: `avvio del motore fallito: ${error.message}` }))
child.on('exit', (code, signal) => finish({ ok: false, error: `motore terminato prima di rispondere (${code ?? signal})` }))

child.send({
  id: 1,
  kind: 'run',
  request: {
    operation: 'merge',
    files: [path.join(workDir, 'sample1.pdf'), path.join(workDir, 'sample2.pdf')],
    output: path.join(workDir, 'risultato.pdf'),
    pdfa: true,
  },
})
