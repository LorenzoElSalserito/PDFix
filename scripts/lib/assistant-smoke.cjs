/**
 * Prova del server per gli assistenti IA dentro il pacchetto, senza interfaccia.
 *
 * Gira nell'eseguibile impacchettato avviato con `ELECTRON_RUN_AS_NODE=1` e fa
 * ciò che fanno l'app e un assistente: copia il server dall'archivio asar in
 * una cartella fissa e lo avvia con lo stesso eseguibile. Il server deve unire
 * due documenti, non vedere quelli fuori dalle cartelle scelte e non partire
 * quando l'accesso è spento. Di un'AppImage si prova il lanciatore, come su un
 * sistema che nega gli spazi dei nomi (Ubuntu 24.04 e successivi).
 *
 *   ELECTRON_RUN_AS_NODE=1 <eseguibile> assistant-smoke.cjs <cartella di lavoro>
 *
 * La cartella contiene `sample1.pdf`, `sample2.pdf` e `mcp-client.cjs`; l'esito
 * finisce in `assistente.json`.
 */

const assert = require('node:assert/strict')
const { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } = require('node:fs')
const path = require('node:path')

const TIMEOUT_MS = 120_000
const workDir = process.argv[2]
const { startAssistantServer } = require(path.join(workDir, 'mcp-client.cjs'))

const dataDir = path.join(workDir, 'preferenze')
const open = path.join(workDir, 'aperta')
const running = []

const launch = {
  command: process.execPath,
  args: [path.join(dataDir, 'pdfix-mcp.cjs')],
  env: { ELECTRON_RUN_AS_NODE: '1', PDFIX_DATA_DIR: dataDir },
}
const appRun = path.join(path.dirname(process.execPath), 'AppRun')
if (existsSync(appRun)) {
  const denied = path.join(workDir, 'negati')
  mkdirSync(denied)
  writeFileSync(path.join(denied, 'unshare'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
  launch.command = appRun
  launch.args.push('--no-sandbox')
  launch.env.PATH = `${denied}:/usr/bin:/bin`
}

function start() {
  const server = startAssistantServer(launch)
  running.push(server)
  return server
}

const allow = (assistantAccess) =>
  writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({ assistantAccess, assistantFolders: [open] }))

async function check() {
  for (const folder of [dataDir, open]) mkdirSync(folder, { recursive: true })
  const documents = ['sample1.pdf', 'sample2.pdf'].map((name) => {
    copyFileSync(path.join(workDir, name), path.join(open, name))
    // Il server dà il percorso vero: la cartella temporanea ha un nome breve su Windows ed è un collegamento su macOS.
    return realpathSync.native(path.join(open, name))
  })
  writeFileSync(path.join(dataDir, 'pdfix-mcp.cjs'), readFileSync(path.join(process.resourcesPath, 'app.asar', 'dist', 'mcp', 'pdfix-mcp.cjs')))

  allow('write')
  const server = start()
  const listed = await server.call('list_documents')
  assert.deepEqual(listed.documents.map((item) => item.path), documents, 'documenti elencati')
  // JSON ammette questo separatore dentro un testo, il `readline` di alcuni Node ci spezza la riga.
  assert.deepEqual((await server.call('list_documents', { name: 'nessuno\u2028' })).documents, [], 'una richiesta con U+2028')
  await assert.rejects(server.call('get_document', { document: path.join(workDir, 'sample1.pdf') }), 'un documento fuori dalle cartelle scelte è leggibile')
  const merged = await server.call('merge', { documents })
  assert.ok(existsSync(merged.output), "l'unione non ha prodotto un file")
  assert.equal(readFileSync(merged.output).subarray(0, 5).toString('latin1'), '%PDF-', 'il file unito non è un PDF')
  assert.equal(await server.close(), 0, 'il server non si è chiuso con il suo assistente')
  assert.deepEqual(server.strangers, [], 'righe estranee al protocollo')

  allow('off')
  assert.equal(await start().exited, 1, "il server parte anche con l'accesso spento")
  return { ok: true }
}

function finish(result) {
  for (const server of running) server.kill()
  writeFileSync(path.join(workDir, 'assistente.json'), JSON.stringify(result, null, 2))
  process.exit(result.ok ? 0 : 1)
}

setTimeout(() => finish({ ok: false, error: `nessuna risposta in ${TIMEOUT_MS / 1000} s` }), TIMEOUT_MS)
check().then(finish, (error) => finish({ ok: false, error: error.message }))
