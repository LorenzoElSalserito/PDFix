# TRD — Technical Requirements Document di PDFix

> Ultimo allineamento al codice: 2026-12-07, versione 1.3.5 (Sprint 9B del
> visualizzatore e invito mensile a donare, `CHANGELOG.md` sezione `[1.3.5]`).

| Voce | Valore |
|---|---|
| Prodotto | PDFix — «Your Swiss Army knife for PDFs» |
| Versione del codice descritta | 1.3.3 (`package.json`) più le modifiche di `[Unreleased]` |
| Data di stesura | 2026-12-06 (revisione generale dello stesso giorno) |
| Licenza | AGPL-3.0-or-later |
| Documenti fratelli | [`README.md`](README.md) (indice di `docs/`), [`PRD.md`](PRD.md), [`WORKFLOW.md`](WORKFLOW.md), [`DESIGN-BRIEF.md`](DESIGN-BRIEF.md), [`BACKEND-SCHEMA.md`](BACKEND-SCHEMA.md), studi in [`studi/VIEWER.md`](studi/VIEWER.md) ed [`studi/EDITING.md`](studi/EDITING.md) |

> Fonti. I requisiti di prodotto sono in [`PRD.md`](PRD.md), fonte ufficiale:
> questo TRD ne traduce le esigenze in requisiti tecnici. I requisiti tecnici
> sono ricavati dal codice in `core/`, `electron/`, `client/src/`, `scripts/`,
> `.github/workflows/`, `test/`, `client/tests/`, `e2e/`, da `package.json`,
> `CHANGELOG.md` e da `PLAN.md` (§0–§6, §13–§18, sprint per sommi capi).
> `PLAN.md` è un documento interno escluso dal versionamento (`.gitignore`):
> questo TRD ne riporta i contenuti che servono. Dove `PLAN.md` e il codice
> divergono vale il codice; le divergenze sono elencate nel §13.

---

## Indice

1. [Scopo e perimetro](#1-scopo-e-perimetro)
2. [Convenzioni del documento](#2-convenzioni-del-documento)
3. [Architettura](#3-architettura)
4. [Requisiti funzionali tecnici](#4-requisiti-funzionali-tecnici)
5. [Requisiti non funzionali](#5-requisiti-non-funzionali)
6. [Stack e versioni](#6-stack-e-versioni)
7. [Packaging e certificazione](#7-packaging-e-certificazione)
8. [Strategia di test](#8-strategia-di-test)
9. [Definition of Done](#9-definition-of-done)
10. [Rischi e limiti noti](#10-rischi-e-limiti-noti)
11. [Requisiti pianificati non ancora realizzati](#11-requisiti-pianificati-non-ancora-realizzati)
12. [Matrice di tracciabilità sintetica](#12-matrice-di-tracciabilità-sintetica)
13. [Divergenze fra PLAN.md e codice](#13-divergenze-fra-planmd-e-codice)
14. [Manutenzione del documento](#14-manutenzione-del-documento)

---

## 1. Scopo e perimetro

### 1.1 Scopo del prodotto (sintesi di `PRD.md`)

PDFix è un'applicazione desktop per il lavoro quotidiano sui PDF — unire,
dividere, estrarre, ruotare, marchiare, numerare, descrivere, ridurre,
proteggere, compilare moduli, convertire in PDF/A — che **lavora interamente
sul computer dell'utente**: nessun file caricato in rete, nessun account,
nessun runtime, interprete o libreria da installare a parte.

### 1.2 Scopo di questo documento

Fissare in forma verificabile, con ID stabili, **cosa il sistema deve garantire
tecnicamente**: architettura, contratti fra processi, requisiti per area
funzionale, vincoli non funzionali, packaging, test e criteri di completamento.
È il riferimento per chi aggiunge una funzionalità o rivede un rilascio.

### 1.3 Perimetro

**Dentro:**

- applicazione Electron (processo principale, preload, renderer Vue);
- motore PDF in processo figlio (`core/`), con le operazioni del catalogo;
- preferenze persistenti, internazionalizzazione it/en, tema chiaro/scuro;
- pipeline di build, packaging, verifica degli artefatti e CI.

**Fuori (oggi):**

- OCR e testo ricercabile (Sprint 8, pianificato: §11.1);
- visualizzatore PDF interno (Sprint 9A/9B) ed editing del contenuto
  (Sprint 10–23): voci future, §11.0, §11.2, §11.3;
- firma digitale PAdES esposta all'utente (il motore c'è ma è nascosto e il
  main la rifiuta: TR-FUN-SEC-03);
- qualunque funzione che richieda rete (marca temporale TSA, aggiornamenti
  automatici, telemetria).

---

## 2. Convenzioni del documento

- **ID dei requisiti**: `TR-<AREA>-<NN>`, con sotto-area dove serve
  (`TR-FUN-PAG-02`). Un ID non si riusa mai: un requisito eliminato resta
  elencato come «ritirato».
- **Aree**: `ARCH` architettura, `IPC` contratti fra processi, `ENG` motore,
  `FUN` funzionali (sotto-aree `DOC`, `PAG`, `IMP`, `CNT`, `MOD`, `SEC`,
  `INF`), `NF` non funzionali (sotto-aree `OFF`, `RUN`, `PERF`, `SECU`, `I18N`,
  `A11Y`, `UI`, `PRIV`), `PKG` packaging, `TEST` test, `DOD`, `FUT` futuri.
- **Stato**: ✅ implementato e verificato sul codice · ⚠️ implementato in parte
  o con scostamenti · ❌ non implementato · 🗓 pianificato.
- **Fonte**: file e simbolo del codice che lo realizzano o lo verificano.

---

## 3. Architettura

### 3.1 Vista d'insieme

```
┌──────────────────────────── Processo principale (Electron, ESM) ────────────────────────────┐
│ electron/main.js — compone i moduli di electron/lib e registra i canali di electron/ipc     │
│   settings.js (JSON atomico)  settings-schema.js  window.js  splash.js  menu.js  strings.js │
│   menu-template.js  appearance.js  web-security.js (CSP, navigazione)                       │
│   document-registry.js  operation-access.js  pdf-files.js (firma dei byte)                  │
│   engine-client.js (fork per richiesta)                                                     │
└───────▲───────────────────────────────────────────────────────────────┬─────────────────────┘
        │ ipcRenderer.invoke  (solo canali dichiarati)                  │ child_process.fork
        │                                                               │ execArgv --max-old-space-size
┌───────┴────────── preload.cjs ──────────┐              ┌──────────────▼─────────────────────┐
│ contextBridge.exposeInMainWorld('pdfix')│              │ Motore: dist/engine/engine.cjs     │
└───────▲─────────────────────────────────┘              │ (bundle di core/child.js)          │
        │ window.pdfix                                   │ core/engine.js → registro,         │
┌───────┴──────── Renderer (Vue 3, sandbox) ──────────┐  │ validazione, run/inspect           │
│ client/src: App.vue, componenti, composables, i18n  │  │ core/operations/*.js, core/pdf/*.js│
│ lib/preview.js (pdf.js, solo anteprima firma)       │  │ core/errors.js (codici d'errore)   │
│ lib/errors.js, lib/focus.js                         │  │ @cantoo/pdf-lib, @signpdf/*        │
└─────────────────────────────────────────────────────┘  └────────────────────────────────────┘
                 core/catalog.js — letto da main, motore e (via IPC) renderer
```

### 3.2 Requisiti architetturali

| ID | Requisito | Stato | Fonte |
|---|---|---|---|
| TR-ARCH-01 | Il catalogo delle operazioni (`core/catalog.js`) è l'**unica fonte di verità** su nome, gruppo, etichetta, vincoli sui file, estensioni, modalità di uscita e parametri. Non importa nulla, così lo leggono main, motore e renderer. | ✅ | `core/catalog.js` |
| TR-ARCH-02 | Il motore **non conosce Electron**: riceve una richiesta serializzabile e restituisce una busta serializzabile `{ok, …}`. È eseguibile identico da processo figlio, test e script Node. | ✅ | `core/engine.js` (`runRequest`, `inspectRequest`) |
| TR-ARCH-03 | Ogni richiesta di elaborazione (e di ispezione) gira in un **processo figlio dedicato**, creato con `fork` e `ELECTRON_RUN_AS_NODE=1`, terminato a fine richiesta. Un errore o un esaurimento di memoria nel figlio non intacca l'interfaccia. | ✅ | `electron/lib/engine-client.js` |
| TR-ARCH-04 | Protocollo del figlio: richiesta `{id, request, kind}` con `kind ∈ {run, inspect}` (predefinito `run`); risposte `{id, progress}` (zero o più) e `{id, result}` (una); all'avvio `{ready: true, pid}`. | ✅ | `core/child.js` |
| TR-ARCH-05 | Il processo principale **non elabora PDF**: filtra le operazioni ammesse, verifica che i file siano stati scelti dall'utente, valida i file, sceglie la destinazione, delega al motore. | ✅ | `electron/ipc/pdf.js`, `electron/lib/operation-access.js` |
| TR-ARCH-06 | Il renderer non ha accesso a Node né al filesystem: l'unica superficie è l'oggetto `window.pdfix` dichiarato nel preload. | ✅ | `electron/preload.cjs`, `electron/lib/window.js` |
| TR-ARCH-07 | Il motore è distribuito come **bundle CommonJS unico** (`dist/engine/engine.cjs`, `ssr.noExternal: true`, target `node20`), caricabile da `fork` anche dentro l'archivio asar. Il pacchetto non contiene `node_modules`. | ✅ | `vite.engine.config.js`, `package.json` → `build.files` |
| TR-ARCH-08 | Il renderer è una pagina statica (`dist/renderer/index.html`, `base: './'`, target `chrome130`) caricata da `file://`; in sviluppo da `http://127.0.0.1:5173` (`PDFIX_DEV_SERVER_URL`). | ✅ | `vite.renderer.config.js`, `electron/lib/window.js` |
| TR-ARCH-09 | Aggiungere un'operazione richiede solo: descrittore nel catalogo, modulo in `core/operations/`, una riga di registrazione in `core/engine.js` (`builtinOperations`), chiavi i18n (anche `errors.<codice>` per i codici d'errore nuovi), test. L'interfaccia (pulsantiera, finestra parametri, preferenze «Funzionalità») si genera dal catalogo. Un meta-test verifica che ogni operazione del catalogo sia eseguita da almeno un test del motore. | ✅ | PLAN §4, `client/src/components/OperationDialog.vue`, `electron/lib/settings-schema.js`, `test/engine.test.mjs` |
| TR-ARCH-10 | Istanza singola: una seconda istanza riporta in primo piano la prima. | ✅ | `electron/main.js` (`requestSingleInstanceLock`) |
| TR-ARCH-11 | Schermata di avvio (splash) visibile per almeno `SPLASH_DURATION_MS = 3000` ms; la finestra principale compare quando è pronta, con ripiego su `did-finish-load` se `ready-to-show` non arriva. Splash e colore di fondo della finestra seguono tema e lingua delle preferenze (`splashPageQuery`, `electron/splash-page.js`, `appearance.js`). | ✅ | `electron/lib/startup.js`, `electron/lib/splash.js`, `electron/lib/window.js`, `electron/lib/appearance.js` |

### 3.3 Flusso di una richiesta di elaborazione

1. **Renderer** — l'utente sceglie i file (`pdfix.chooseFiles()` o trascinamento
   → `pdfix.describeDroppedFiles()`, che passa `{path, name}` per file), apre
   un comando; `OperationDialog.vue` genera i controlli dai `params` del
   descrittore (e, se `inspect: true`, da `pdfix.inspect()`); invoca
   `pdfix.run({operation, files, pdfa, params})`.
2. **Preload** — inoltra su `pdf:run` via `ipcRenderer.invoke`.
3. **Main (`electron/ipc/pdf.js`)** — `requestedOperation` rifiuta operazioni
   sconosciute, nascoste (salvo `diagnostics` sotto automazione) e funzionalità
   disattivate, con `{ok: false, error}`; `unregisteredPath` rifiuta file in
   ingresso e parametri `type: 'file'` che non sono nel registro dei documenti;
   rivalida i file con `describeFiles` (firma dei byte) e le estensioni ammesse
   dall'operazione; apre la finestra di salvataggio (file con filtri da
   `outputExtensions`, o cartella se `outputMode: 'directory'`); su
   annullamento restituisce `{ok: true, canceled: true}`; memorizza l'ultima
   cartella se richiesto.
4. **Engine client** — `fork` del bundle con `--max-old-space-size=<limite>`,
   timer di timeout, invio `{id: 1, request, kind: 'run'}`; inoltra i messaggi
   `progress` al renderer su `pdf:progress`.
5. **Motore (`core/engine.js`)** — `validateRequest`: operazione registrata,
   numero di file, parametri (`resolveParams`), leggibilità dei file e dei
   parametri di tipo `file`, estensioni d'ingresso, destinazione (estensione o
   cartella scrivibile); poi `operation.run(...)` con `pdfa` vero solo se
   `forcesPdfA`, o se `supportsPdfA` e la richiesta lo chiede.
6. **Risposta** — busta `{ok: true, operation, output, pages, bytes, …}` (con
   `outputs` e `parts` per le uscite a cartella) oppure
   `{ok: false, code, params, error}`; il figlio viene terminato (SIGTERM, poi
   SIGKILL dopo 2 s). Timeout ed esaurimento di memoria sono tradotti in
   messaggi leggibili (in italiano, senza codice). Se l'esito è positivo i file
   prodotti entrano nel registro dei documenti.
7. **Renderer** — `engineErrorMessage` (`client/src/lib/errors.js`) traduce
   `code` con la chiave `errors.<code>`; senza codice o senza traduzione mostra
   `error`.

### 3.4 Contratti IPC

| ID | Canale | Tipo | Esposto nel preload come | Fonte |
|---|---|---|---|---|
| TR-IPC-01 | `files:choose` | invoke | `chooseFiles()` — i file scelti entrano nel registro dei documenti | `electron/ipc/files.js` |
| TR-IPC-02 | `files:describe` | invoke | `describeDroppedFiles(files)` — per ogni file `{path, name}`, `path` da `webUtils.getPathForFile`; `name` non diventa mai un percorso (solo sotto automazione, dentro la cartella delle fixture); i file validi entrano nel registro | idem, `electron/lib/pdf-files.js` (`droppedFilePath`) |
| TR-IPC-03 | `files:choose-one` | invoke | `chooseFile(accept)` — file singolo per un parametro `type: 'file'`, registrato | idem |
| TR-IPC-04 | `files:bytes` | invoke | `readFileBytes(path)` — solo file del registro, di tipo supportato, massimo 100 MB, per l'anteprima | idem, `electron/lib/pdf-files.js` (`readPreviewBytes`) |
| TR-IPC-19 | `files:reveal` | invoke | `revealFile(path)` — «Mostra nella cartella»: solo file del registro ed esistenti, poi `shell.showItemInFolder`; altrimenti busta `files.notAllowed` / `files.unreadable` | `electron/ipc/files.js`, `electron/lib/reveal.js`, `test/result-reveal.test.mjs` |
| TR-IPC-05 | `pdf:run` | invoke | `run(request)` — operazioni nascoste rifiutate, file e parametri `file` solo dal registro; i file prodotti vengono registrati | `electron/ipc/pdf.js`, `electron/lib/operation-access.js` |
| TR-IPC-06 | `pdf:inspect` | invoke | `inspect(request)` — stessi filtri di `pdf:run` | idem |
| TR-IPC-07 | `pdf:progress` | main → renderer | `onProgress(listener)` | idem |
| TR-IPC-08 | `engine:diagnostics` | invoke | `diagnostics()` — esegue l'operazione nascosta `diagnostics` nel processo figlio | idem |
| TR-IPC-09 | `catalog:operations` | invoke | `operations()` — operazioni visibili e attive | `electron/ipc/settings-channel.js` |
| TR-IPC-10 | `settings:get` / `settings:set` / `settings:reset` | invoke | `settings.get/set/reset` — restituiscono lo *snapshot* (valori, campi, sezioni, funzionalità, limite effettivo); `settings:set` ignora `lastFolder` (`rendererPatch`), che scrive solo il main | idem, `electron/lib/settings-schema.js` |
| TR-IPC-11 | `settings:changed` | main → renderer | `settings.onChange(listener)` — a ogni `set`/`reset` il main applica anche zoom, colore di fondo della finestra e lingua del menu | `electron/main.js` |
| TR-IPC-12 | `app:info` / `app:report-bug` / `app:donate` / `app:appeal` | invoke | `info()`, `reportBug()`, `donate(amount?)`, `appeal()`. `donate` accetta solo 5, 10, 25, 50 (o nessun importo) e costruisce l'URL PayPal.Me nel main (`…/paypalme/<utente>/10EUR`); altro valore → busta `request.invalidAmount`, nulla si apre. `appeal` risponde a finestra visibile (dopo lo splash) con `{show, processed: {month, total}, upcoming, features}`: decide `donationAppealDecision(lastMonth, now)` e il mese si registra prima della risposta (invito mensile, `studi/DONAZIONI.md`) | `electron/ipc/app.js`, `electron/lib/donation.js`, `electron/lib/donation-appeal.js`, `test/donation-appeal.test.mjs`, `e2e/donation-appeal.spec.js` |
| TR-IPC-13 | `app:about` | — | ritirato il 2026-12-06: la finestra informazioni è `InfoDialog.vue`, il dialog nativo e `showAbout()` sono stati rimossi | — |
| TR-IPC-14 | `menu:action` | main → renderer | `onMenuAction(listener)` — il menu applicativo esiste su tutte le piattaforme | `electron/lib/menu.js`, `electron/lib/menu-template.js` |
| TR-IPC-16 | `viewer:open` / `viewer:read` / `viewer:close` | invoke | `viewer.open(path)` → `{handle, size, name}` solo per PDF del registro; `viewer.read(handle, begin, end)` → `Uint8Array`, intervalli ≤ 4 MB entro il file; `viewer.close(handle)`. Handle opachi, legati alla pagina, chiusi anche alla distruzione o al ricaricamento della pagina; al massimo 16 per pagina. Rifiuti come busta (`files.notAllowed`, `files.unsupported`, `viewer.*`). | `electron/ipc/viewer.js`, `electron/lib/viewer-files.js` |
| TR-IPC-17 | `viewer:open-external` | invoke | `viewer.openExternal(url)` — solo `http(s)`/`mailto:` senza credenziali; apre nel programma di sistema solo dopo la conferma del main con l'URL completo; altrimenti `viewer.linkNotAllowed` | `electron/ipc/viewer.js`, `electron/lib/external-links.js` |
| TR-IPC-18 | `viewer:presence` | invoke | `viewer.setPresence(open)` → `true`. Il main ricorda per pagina se il visualizzatore è aperto (azzerato a navigazione o distruzione) e ricostruisce il menu: con il visualizzatore aperto le voci di zoom inviano `menu:action` `zoom-in`/`zoom-out`/`zoom-reset` al renderer invece di cambiare lo zoom dell'interfaccia. | ✅ (2026-12-06) | `electron/ipc/viewer.js`, `electron/lib/viewer-presence.js`, `electron/lib/menu-template.js`, `test/viewer-channel.test.mjs`, `test/app-shell.test.mjs` |
| TR-IPC-15 | Attraverso il confine IPC viaggiano **solo dati semplici**: strutture reattive di Vue vanno copiate (`[...param.accept]`, oggetti piatti), altrimenti «An object could not be cloned». | ✅ | PLAN §18, CHANGELOG 1.3.0 |

Nota: `catalog:all` (canale inerte, mai esposto dal preload) è stato rimosso il
2026-12-06.

**Conteggio dei canali (criterio unico, condiviso con
[`BACKEND-SCHEMA.md` §4](BACKEND-SCHEMA.md#4-catalogo-dei-canali-ipc)).** Un
canale è un nome IPC distinto che compare nel codice di `electron/`: **24
canali** = 21 `ipcMain.handle` + 0 `ipcMain.on` + 3 eventi main → renderer
(`pdf:progress`, `settings:changed`, `menu:action`). Il preload li espone
tutti e 24. Le righe TR-IPC-01…12, TR-IPC-14 e TR-IPC-16…19 coprono
i 24 canali: TR-IPC-10 e TR-IPC-16 raggruppano tre canali ciascuna,
TR-IPC-12 quattro (`app:appeal` aggiunto il 2026-12-07).

---

## 4. Requisiti funzionali tecnici

### 4.1 Requisiti comuni a tutte le operazioni (motore)

| ID | Requisito | Stato | Fonte |
|---|---|---|---|
| TR-ENG-01 | Ogni operazione è un descrittore con `name`, `label`, `description`, `minFiles`, `maxFiles` (`null` = illimitati), `supportsPdfA` (solo allora il motore inoltra la scelta `pdfa`), `forcesPdfA` (implica `supportsPdfA`), `defaultFileName`, `optional`, `params`; campi facoltativi `group`, `inputExtensions` (predefinito `['.pdf']`), `outputExtensions` (predefinito `['.pdf']`), `outputMode` (`file`/`directory`), `inspect`, `hidden`. | ✅ | `core/catalog.js` (typedef) |
| TR-ENG-02 | Tipi di parametro supportati (8): `text`, `textarea`, `password`, `number` (`min`/`max`/`step`), `choice` (`options`), `boolean`, `file` (`accept`), `placement` (frazioni di pagina); visibilità condizionata con `visibleWhen`. | ✅ | `core/catalog.js`, `core/engine.js` (`resolveParams`) |
| TR-ENG-03 | Il motore **non si fida del renderer**: completa i parametri con i predefiniti, rifiuta numeri fuori scala e scelte fuori elenco, rende booleani i booleani, verifica estensione e leggibilità dei parametri `file`, riporta i `placement` nell'intervallo [0,1] (larghezza ≥ 0,01) e rifiuta pagine non valide. | ✅ | `core/engine.js` |
| TR-ENG-04 | Validazione della destinazione: in modalità `file` l'estensione deve stare in `outputExtensions`; in modalità `directory` la cartella deve essere scrivibile. | ✅ | `core/engine.js` (`validateRequest`) |
| TR-ENG-05 | Gli errori non attraversano il confine di processo come eccezioni: `runRequest` e `inspectRequest` restituiscono sempre `{ok: false, code, params, error}` (`failure` in `core/errors.js`). `code` è stabile, `params` completa i segnaposto, `error` è il messaggio italiano di riserva rivolto all'utente. Un errore senza codice (libreria, difetto) diventa `code: 'internal'` con il testo originale in `error`. | ✅ | `core/engine.js`, `core/errors.js` |
| TR-ENG-06 | Il risultato di `run` valorizza sempre `pages`, `bytes`, `output` e `sources`. Contratto unico per le uscite a cartella (`split`, `splitbookmarks`, `bates`): `output` è la cartella, `outputs` i file prodotti in ordine, `parts` quanti sono (`writeParts` in `core/pdf/document.js`). | ✅ | PLAN §4 passo 2, `core/operations/*.js`, `core/pdf/document.js` |
| TR-ENG-07 | `onProgress` va chiamato a intervalli (non a ogni pagina) per non saturare l'IPC. | ✅ | PLAN §4 |
| TR-ENG-08 | Caricamento e salvataggio passano da `core/pdf/document.js` (`loadDocument(path, {password})`, `createDocument`, `documentFromPages`, `writeParts`, `appendPages`, `saveDocument`, `serializeDocument`, `patchHeaderVersion`); il salvataggio PDF/A da `savePdfA` in `core/pdf/pdfa.js`. Helper condivisi: `core/pdf/images.js` (riconoscimento e incorporamento JPG/PNG), `core/pdf/imposition.js` (pagine ridisegnate in fogli nuovi), `core/pdf/text.js` (etichette con font standard, controllo Latin-1). `saveDocument` salva **senza object stream** salvo richiesta esplicita (`optimize`). | ✅ | `core/pdf/*.js`, `core/operations/optimize.js` |
| TR-ENG-09 | Le operazioni di impaginazione gestiscono le pagine con `/Rotate` (`embedPage` ignora la rotazione) tramite gli helper di `core/pdf/layout.js` (`visualSize`, `quarterTurn`, `placement`). | ✅ | `core/pdf/layout.js`, `test/layout.test.mjs` |
| TR-ENG-10 | Le operazioni con `inspect: true` espongono `inspect({files})` che restituisce parametri con la stessa forma del catalogo; i parametri dinamici sono validati dall'operazione stessa. `inspectRequest` sottopone i file agli stessi controlli di `runRequest` (`checkFileCount`: `minFiles`, `maxFiles`, elenco valido; `checkInputFiles`: estensioni e leggibilità). | ✅ | `core/engine.js` (`inspectRequest`), `core/operations/formfill.js` |
| TR-ENG-11 | Il testo disegnato con i font standard è limitato a Latin-1: caratteri fuori tabella vanno rifiutati con un messaggio comprensibile (`isStandardFontText`, `assertPrintable` della filigrana). | ✅ | `core/pdf/text.js`, `core/operations/watermark.js`, PLAN §5.6 |
| TR-ENG-12 | Ogni errore previsto del motore è un `EngineError` con codice di `ERROR_MESSAGES` (55 codici, `core/errors.js`). I modelli italiani del motore e il dizionario italiano `errors.*` dell'interfaccia restano identici (verificato da test). `{operation}` e `{param}` viaggiano come nome tecnico più etichetta del catalogo, così l'interfaccia li traduce. | ✅ | `core/errors.js`, `client/src/lib/errors.js`, `client/tests/errors.test.js` |
| TR-ENG-13 | `supportsPdfA` è imposto dal motore: la scelta `pdfa` della richiesta arriva all'operazione solo se il descrittore ha `supportsPdfA`; `forcesPdfA` la impone sempre. Oggi `supportsPdfA` è vero solo per `merge`, `convert`, `attach` (`convert` e `attach` hanno `forcesPdfA`). | ✅ | `core/engine.js` (`runRequest`), `core/catalog.js` |
| TR-ENG-14 | Il motore non verifica che `output` sia diverso dai file in ingresso: una destinazione uguale a un sorgente sovrascrive l'originale. | ❌ aperto | `core/engine.js` (`checkDestination`) |

### 4.2 Catalogo: 28 descrittori, 26 comandi visibili

Il catalogo registra **28 descrittori** (`core/catalog.js` → `OPERATIONS`,
tutti registrati in `core/engine.js` → `builtinOperations`): **26 visibili**,
raggruppati in sei gruppi della pulsantiera (`OPERATION_GROUPS`), più **2
nascosti** (`sign`, `diagnostics`; `diagnostics` non ha gruppo). Il main
rifiuta le operazioni nascoste (TR-NF-SECU-08).

| Gruppo (`group`) | Operazioni (`name`) |
|---|---|
| `documento` | `merge`, `convert`, `split`, `images`, `splitbookmarks`, `optimize` |
| `pagine` | `extract`, `remove`, `rotate`, `resize`, `crop` |
| `impaginazione` | `nup`, `booklet` |
| `contenuto` | `watermark`, `stamp`, `signature`, `bates`, `numbering`, `attach`, `bookmarks`, `metadata` |
| `moduli` | `formfields`, `formfill`, `formflatten` |
| `sicurezza` | `protect`, `unprotect`, `sign` (nascosta) |
| — | `diagnostics` (nascosta, non disattivabile) |

### 4.3 Requisiti per area

#### Documento (`DOC`)

| ID | Requisito | Stato | Fonte |
|---|---|---|---|
| TR-FUN-DOC-01 | `merge`: ≥ 2 PDF, ordine scelto dall'utente; supporta uscita PDF/A-1b (`supportsPdfA`), nome predefinito dedicato in modalità PDF/A. | ✅ | `core/operations/merge.js`, `electron/ipc/pdf.js` |
| TR-FUN-DOC-02 | `convert`: un PDF → PDF/A-1b (`forcesPdfA`): intestazione `%PDF-1.4`, `/ID`, OutputIntent con profilo sRGB incorporato, XMP di conformità. Font e immagini non vengono riscritti. | ✅ | `core/operations/convert.js`, `core/pdf/pdfa.js`, `core/pdf/srgb-icc.js`, `core/pdf/metadata.js` |
| TR-FUN-DOC-03 | `split`: un file per pagina o per intervallo, uscita a cartella (`outputMode: 'directory'`). | ✅ | `core/operations/split.js` |
| TR-FUN-DOC-04 | `images`: JPG/PNG (`inputExtensions`) → PDF, una immagine per pagina, dimensione originale o adattata ad A4. | ✅ | `core/operations/images.js` |
| TR-FUN-DOC-05 | `splitbookmarks`: un file per segnalibro di primo livello, nominato dal segnalibro, uscita a cartella. | ✅ | `core/operations/splitbookmarks.js`, `core/pdf/outline.js` |
| TR-FUN-DOC-06 | `optimize`: ricompattazione con object stream, rimozione facoltativa dei metadati. Non è compatibile con PDF/A-1 per costruzione (object stream): come altre 24 operazioni ha `supportsPdfA: false`, e il motore non le inoltra la scelta `pdfa` (TR-ENG-13). | ✅ | `core/operations/optimize.js`, `core/catalog.js`, `core/engine.js` |

#### Pagine (`PAG`)

| ID | Requisito | Stato | Fonte |
|---|---|---|---|
| TR-FUN-PAG-01 | Selezione di pagine con sintassi `1-3,7,10-` (vuoto o `1-` = tutte), condivisa fra operazioni; selezioni impossibili producono un errore spiegato. | ✅ | `core/pdf/pages.js` (`parsePageSelection`, `complementOf`, `splitGroups`) |
| TR-FUN-PAG-02 | `extract` (nell'ordine indicato), `remove` (complemento), `rotate` (90/180/270, sempre relativa alla rotazione attuale della pagina). | ✅ | `core/operations/extract.js`, `remove.js`, `rotate.js` |
| TR-FUN-PAG-03 | `resize`: uniforma a A3/A4/A5/Letter o al formato della prima pagina, scalando e centrando senza deformare. | ✅ | `core/operations/resize.js` |
| TR-FUN-PAG-04 | `crop`: restringe il **CropBox** dentro il MediaBox (sommando l'origine del MediaBox). È un'inquadratura, **non una censura**: la descrizione lo dichiara. | ✅ | `core/operations/crop.js`, README |

#### Impaginazione (`IMP`)

| ID | Requisito | Stato | Fonte |
|---|---|---|---|
| TR-FUN-IMP-01 | `nup`: 2 o 4 pagine per foglio, margine e cornice facoltativa, rispettando la rotazione delle pagine. | ✅ | `core/operations/nup.js`, `core/pdf/layout.js` |
| TR-FUN-IMP-02 | `booklet`: imposizione a sella con facciate bianche aggiunte fino al multiplo di 4 (`bookletOrder`). | ✅ | `core/operations/booklet.js` |

#### Contenuto (`CNT`)

| ID | Requisito | Stato | Fonte |
|---|---|---|---|
| TR-FUN-CNT-01 | `watermark`: testo diagonale con dimensione, opacità e angolo; testo limitato a Latin-1. | ✅ | `core/operations/watermark.js` |
| TR-FUN-CNT-02 | `stamp`: immagine PNG/JPG (parametro `file`) su pagine scelte, con posizione, larghezza e opacità. | ✅ | `core/operations/stamp.js` |
| TR-FUN-CNT-03 | `signature` («Firma su foglio»): immagine della firma collocata su un'**anteprima reale della pagina** (pdf.js nel renderer); posizione in frazioni della pagina con origine in alto a sinistra, così anteprima e documento coincidono su qualunque formato; pagine ruotate gestite. **Non è una firma digitale** e il README lo dichiara. | ✅ | `core/operations/signature.js`, `client/src/components/SignaturePlacer.vue`, `client/src/lib/preview.js`, `e2e/signature.spec.js` |
| TR-FUN-CNT-04 | `numbering`: numeri di pagina in 6 posizioni, formato `n` o `n / tot`. | ✅ | `core/operations/numbering.js`, `core/pdf/pages.js` (`formatPageLabel`) |
| TR-FUN-CNT-05 | `bates`: sequenza continua su più documenti (prefisso, suffisso, cifre fisse), uscita a cartella. | ✅ | `core/operations/bates.js` |
| TR-FUN-CNT-06 | `attach`: incorpora un file qualunque (parametro `file`) con `AFRelationship.Data` e produce **PDF/A-3b** (`forcesPdfA`). `AFRelationship.FormData` non va usato (bug della libreria). | ✅ | `core/operations/attach.js`, PLAN §5.7 |
| TR-FUN-CNT-07 | `bookmarks`: outline costruito da un elenco testuale pagina/titolo. | ✅ | `core/operations/bookmarks.js`, `core/pdf/outline.js` |
| TR-FUN-CNT-08 | `metadata`: titolo, autore, oggetto, parole chiave. | ✅ | `core/operations/metadata.js` |

#### Moduli (`MOD`)

| ID | Requisito | Stato | Fonte |
|---|---|---|---|
| TR-FUN-MOD-01 | `formfields`: elenco dei campi AcroForm in **JSON** (`outputExtensions: ['.json']`); la finestra di salvataggio usa il filtro dati. | ✅ | `core/operations/formfields.js`, `electron/ipc/pdf.js` |
| TR-FUN-MOD-02 | `formfill`: `inspect: true`, un parametro per ogni campo reale del documento (testo, casella, scelta); aggiornamento degli *appearance stream* prima del salvataggio. | ✅ | `core/operations/formfill.js`, `core/pdf/forms.js` |
| TR-FUN-MOD-03 | `formflatten`: appiattimento irreversibile dei campi. | ✅ | `core/operations/formflatten.js` |
| TR-FUN-MOD-04 | Moduli XFA rifiutati con messaggio chiaro invece di produrre un file rotto. | ✅ | `core/pdf/forms.js` (`readForm`), PLAN §5.6 |

#### Sicurezza (`SEC`)

| ID | Requisito | Stato | Fonte |
|---|---|---|---|
| TR-FUN-SEC-01 | `protect`: cifratura **AES-256** con password di apertura e del proprietario (se vuota vale quella di apertura); permessi separati: stampa (alta/bassa/no), copia, modifica, annotazioni, compilazione moduli. I permessi sono dichiarazioni, non barriere crittografiche. | ✅ | `core/operations/protect.js` |
| TR-FUN-SEC-02 | `unprotect`: con la password giusta produce una copia non cifrata; con quella sbagliata un errore comprensibile e nessun file. | ✅ | `core/operations/unprotect.js`, `e2e/operations.spec.js` |
| TR-FUN-SEC-03 | `sign`: firma PAdES con certificato PKCS#12 (`.p12`/`.pfx`), senza marca temporale, via `@signpdf/placeholder-plain` + `@signpdf/signer-p12` + `new SignPdf().sign(...)`. **Nascosta** (`hidden: true`) dalla 1.3.0 e, dal 2026-12-06, rifiutata anche dal main se richiesta via `pdf:run` (`requestedOperation`): si riattiva togliendo il flag. I test del motore verificano la firma ricalcolando l'impronta sul `/ByteRange`. | ⚠️ motore sì, UI no | `core/operations/sign.js`, `test/operations.test.mjs`, CHANGELOG 1.3.0 |
| TR-FUN-SEC-04 | Le password (documento, certificato) non compaiono in messaggi d'errore, log o risultato restituito all'interfaccia. | ✅ | PLAN §10.4, `test/operations.test.mjs` |
| TR-FUN-SEC-05 | Un PDF cifrato non è PDF/A: `protect` non dichiara `supportsPdfA`. | ✅ | `core/catalog.js` |

#### Infrastruttura applicativa (`INF`)

| ID | Requisito | Stato | Fonte |
|---|---|---|---|
| TR-FUN-INF-01 | Ingresso file: dialog multiplo, trascinamento, `Ctrl/Cmd+O`, area di caricamento azionabile da tastiera (`<button>`); duplicati ignorati; riordino per trascinamento dalla sola maniglia, oppure da tastiera (frecce sulla maniglia, Alt+frecce da qualunque controllo della riga) con annuncio della nuova posizione. | ✅ | `client/src/components/Uploader.vue`, `FileList.vue`, `e2e/dragdrop.spec.js`, `e2e/reorder.spec.js` |
| TR-FUN-INF-02 | I file sono validati nel main **per firma dei byte** (`%PDF-`, JPEG `FF D8 FF`, PNG), non solo per estensione. | ✅ | `electron/lib/pdf-files.js` |
| TR-FUN-INF-03 | I comandi non applicabili ai file caricati restano disattivati con il motivo in tooltip, nella lingua dell'interfaccia (`unavailableReason`, chiavi `actions.reason.*`). | ✅ | README, `client/src/components/ActionBar.vue`, `client/src/composables/useOperations.js` |
| TR-FUN-INF-04 | Interruttore PDF/A globale; le operazioni `forcesPdfA` sono contrassegnate nella pulsantiera. | ✅ | `ActionBar.vue`, CHANGELOG 1.2.0 |
| TR-FUN-INF-05 | Preferenze (schema unico in `settings-schema.js`): lingua, tema, zoom, limite di memoria automatico/manuale, timeout, PDF/A predefinito, ricorda l'ultima cartella, funzionalità attive. Normalizzazione di ogni valore in ingresso; scrittura **atomica** (tmp + rename); file corrotto → valori predefiniti. | ✅ | `electron/lib/settings-schema.js`, `electron/lib/settings.js` |
| TR-FUN-INF-06 | Ogni operazione `optional: true` compare da sola nella sezione «Funzionalità»; una funzionalità disattivata sparisce dalla pulsantiera **ed è rifiutata dal main** anche se richiesta. | ✅ | `electron/ipc/pdf.js`, `electron/ipc/settings-channel.js`, `e2e/settings.spec.js` |
| TR-FUN-INF-07 | «Misura il limite reale»: l'operazione `diagnostics` riporta l'heap effettivamente applicato dal processo figlio. | ✅ | `core/operations/diagnostics.js`, `e2e/settings.spec.js` |
| TR-FUN-INF-08 | Finestra informazioni nel renderer (`InfoDialog.vue`, aperta dal pulsante «i» o dalla voce di menu: versione, autore, licenza, versioni runtime), «Segnala un bug» (`mailto:` con oggetto `[BUG PDFIX]` e dettagli), «Donazioni» (pagina PayPal nel browser esterno). | ✅ | `electron/ipc/app.js`, `electron/lib/bug-report.js`, `e2e/shell.spec.js` |
| TR-FUN-INF-09 | Scorciatoie: `Ctrl/Cmd+O` e `Ctrl/Cmd+,` gestite dal renderer su tutte le piattaforme (`App.vue`, `handleKeydown`). Il menu applicativo è installato su tutte le piattaforme (dal 2026-12-06): `CmdOrCtrl+Backspace` «svuota elenco» e le voci di zoom `resetZoom` (`Ctrl/Cmd+0`), `zoomIn` (`Ctrl/Cmd+Più`, più una voce nascosta per `Ctrl/Cmd+=`), `zoomOut` (`Ctrl/Cmd+-`). Su Windows e Linux la barra dei menu è nascosta (`setMenuBarVisibility(false)`) e il menu serve solo per le scorciatoie; il menu viene ricostruito quando cambia la lingua. | ✅ | `electron/lib/menu.js`, `electron/lib/menu-template.js`, `electron/lib/window.js`, `client/src/App.vue`, `test/app-shell.test.mjs` |

---

## 5. Requisiti non funzionali

### 5.1 Offline totale (`OFF`)

| ID | Requisito | Stato | Fonte |
|---|---|---|---|
| TR-NF-OFF-01 | **Nessuna connessione di rete** né a runtime né durante i test. Nessuna telemetria. Unica uscita verso l'esterno: `shell.openExternal` su azione esplicita dell'utente (mail del bug, pagina donazioni, voce di menu del sito), che apre programmi esterni. I link nella pagina non aprono nulla (TR-NF-OFF-04). | ✅ | PLAN §3.2, README «Privacy», `electron/ipc/app.js`, `electron/lib/menu.js` |
| TR-NF-OFF-02 | Una libreria che scarica modelli, font o WebAssembly da CDN va configurata per leggerli da disco o scartata. | ✅ (vincolo) | PLAN §3.2 |
| TR-NF-OFF-03 | pdf.js si carica solo dal loader unico (`client/src/viewer/engine/pdfjs.js`): build moderna, worker incorporato nel bundle e avviato da Blob, un worker condiviso per finestra; opzioni comuni `isEvalSupported: false`, `enableXfa: false`, `useSystemFonts: false`, `maxImageSize: 2²⁸`, `disableAutoFetch`, `disableStream`. Anteprima della firma e visualizzatore lo usano entrambi. | ✅ (2026-12-06) | `client/src/viewer/engine/pdfjs.js`, `client/src/lib/preview.js`, `client/tests/viewer-loader.test.js` |
| TR-NF-OFF-05 | Asset di pdf.js offline: cMaps, font standard e i decodificatori `openjpeg.wasm`, `jbig2.wasm` (anche CCITT) e `qcms_bg.wasm` copiati in `dist/renderer/pdfjs/` dal plugin di `vite.renderer.config.js` e passati a pdf.js come `cMapUrl`, `standardFontDataUrl`, `wasmUrl` relativi alla pagina; letti con XHR `file://` dentro l'asar (spike V.0). Esclusi `quickjs-eval.*` e i ripieghi `*_nowasm_fallback.js`. `verify:packaging` blocca la build se mancano. Limite: `qcms` (profili ICC) resta inerte, perché pdf.js lo carica solo con `useWorkerFetch`, impossibile con il worker da Blob. | ✅ (2026-12-06) | `scripts/lib/pdfjs-assets.js`, `client/src/viewer/engine/assets.js`, `scripts/verify-packaging-assets.js`, `test/pdfjs-assets.test.mjs`, `e2e/viewer-engine.spec.js` |
| TR-NF-OFF-04 | Nessuna navigazione fuori dall'app: `guardNavigation` nega ogni nuova finestra (`setWindowOpenHandler` → `deny`, anche per i link `http(s)`) e blocca `will-navigate` verso un indirizzo diverso da quello corrente. | ✅ | `electron/lib/web-security.js`, `electron/lib/window.js`, `test/main-security.test.mjs` |

### 5.2 Nessun runtime esterno (`RUN`)

| ID | Requisito | Stato | Fonte |
|---|---|---|---|
| TR-NF-RUN-01 | L'applicazione installata non richiede runtime, interpreti o librerie di sistema aggiuntive: il motore gira sul Node incorporato in Electron (`ELECTRON_RUN_AS_NODE`). | ✅ | README, `electron/lib/engine-client.js` |
| TR-NF-RUN-02 | **Niente dipendenze native** (`.node`) nel prodotto: romperebbero la compilazione per le tre piattaforme. `sharp` è solo strumento di build (icone). | ✅ | PLAN §3.2, `scripts/generate-icons.js` |
| TR-NF-RUN-03 | Una dipendenza con file binari (`.wasm`, dati di lingua) va dichiarata in `build.extraResources`, oppure copiata nel bundle del renderer, e verificata dalla guardia di coerenza. Oggi `extraResources` non è usato: gli asset di pdf.js stanno in `dist/renderer/pdfjs/`, dentro l'asar (TR-NF-OFF-05). | ✅ (vincolo) | PLAN §3.2, §12.5 |

### 5.3 Prestazioni, timeout, memoria (`PERF`)

| ID | Requisito | Stato | Fonte |
|---|---|---|---|
| TR-NF-PERF-01 | Limite di heap del motore: automatico = metà della RAM fisica, fra 1 GB e 16 GB, arrotondato a 256 MB; manuale 512–65536 MB a passi di 256 (predefinito 4096). Applicato con `--max-old-space-size` a ogni richiesta, quindi un cambio ha effetto immediato. | ✅ | `electron/lib/settings-schema.js`, `e2e/settings.spec.js` |
| TR-NF-PERF-02 | Timeout di elaborazione: 30–7200 s a passi di 30, predefinito 600 s; allo scadere il figlio viene terminato e l'utente riceve un messaggio. | ✅ | idem, `electron/lib/engine-client.js` |
| TR-NF-PERF-03 | Esaurimento di heap riconosciuto da stderr (`heap out of memory`, `Allocation failed`) e tradotto in «Memoria insufficiente… Aumentalo nelle impostazioni». Lo stdout del figlio è `ignore` (mai letto: in `pipe` un figlio prolisso si bloccherebbe a buffer pieno); lo stderr resta in `pipe`. | ✅ | `electron/lib/engine-client.js` |
| TR-NF-PERF-04 | L'interfaccia resta reattiva durante elaborazioni lunghe: nessun lavoro PDF nel main; `backgroundThrottling: false` sulla finestra. | ✅ | `electron/ipc/pdf.js`, `electron/lib/window.js` |
| TR-NF-PERF-05 | Anteprima limitata a file ≤ 100 MB (i byte attraversano l'IPC per intero). Il visualizzatore non ha questo limite: legge a intervalli (`viewer:read`, blocchi da 256 KB, letture ≤ 4 MB) solo ciò che serve alle pagine mostrate. | ✅ | `electron/lib/pdf-files.js` (`MAX_PREVIEW_MB`), `electron/lib/viewer-files.js` |
| TR-NF-PERF-06 | Crescita del bundle del motore da monitorare: 0,95 MB → 2,02 MB con lo sprint 6/7; oltre il doppio è un segnale da discutere. | ✅ (vincolo) | PLAN §10.3, §18 |

### 5.4 Sicurezza Electron (`SECU`)

| ID | Requisito | Stato | Fonte |
|---|---|---|---|
| TR-NF-SECU-01 | `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` sulla finestra principale. | ✅ | `electron/lib/window.js` |
| TR-NF-SECU-02 | Superficie del preload chiusa ed esplicita (`contextBridge`), senza esporre `ipcRenderer`. | ✅ | `electron/preload.cjs` |
| TR-NF-SECU-03 | Validazione duplicata: il main valida i file (firma dei byte), il motore rivalida tutto (parametri, leggibilità, destinazione). Il renderer non è mai fonte di verità. | ✅ | `electron/lib/pdf-files.js`, `core/engine.js` |
| TR-NF-SECU-04 | Registro dei documenti (`createDocumentRegistry`): vi entrano solo i percorsi scelti dall'utente (`files:choose`, `files:choose-one`), quelli trascinati (`files:describe`) e i file prodotti da un'operazione riuscita; il confronto avviene sulla forma assoluta. `files:bytes` consegna i byte solo di file registrati, che superano la verifica di firma e restano ≤ 100 MB. Il nome di un file trascinato non diventa mai un percorso; sotto test è risolto con `basename` nella cartella dell'automazione. | ✅ (2026-12-06) | `electron/lib/document-registry.js`, `electron/lib/pdf-files.js` (`readPreviewBytes`, `droppedFilePath`), `electron/ipc/files.js`, `test/main-security.test.mjs` |
| TR-NF-SECU-07 | Nessuna navigazione della finestra principale: `guardNavigation` blocca `will-navigate` verso un indirizzo diverso da quello corrente (resta possibile solo ricaricare) e nega ogni nuova finestra. | ✅ (2026-12-06) | `electron/lib/web-security.js`, `electron/lib/window.js`, `test/main-security.test.mjs` |
| TR-NF-SECU-05 | Content Security Policy applicata come intestazione dal main (`session.webRequest.onHeadersReceived`) a tutte le pagine `file://` e, in sviluppo, all'origine del server di Vite; sostituisce ogni altra CSP. Politica: `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`. `wasm-unsafe-eval` abilita WebAssembly (decodificatori di pdf.js), non `eval`. | ✅ (2026-12-06) | `electron/lib/web-security.js`, `electron/main.js`, `test/main-security.test.mjs` |
| TR-NF-SECU-11 | Il visualizzatore riceve i byte solo per handle (`viewer:open` consulta il registro, controlla estensione e firma `%PDF-`); un handle vale solo per la pagina che l'ha aperto e si chiude con lei. Le letture restituiscono un buffer proprio (mai un `Buffer` del pool, che il clone IPC copierebbe per intero). | ✅ (2026-12-06) | `electron/lib/viewer-files.js`, `test/viewer-channel.test.mjs`, `e2e/viewer-engine.spec.js` |
| TR-NF-SECU-12 | Link esterni dei documenti solo tramite `viewer:open-external`: `http(s)`/`mailto:` senza credenziali, conferma nativa con l'URL completo (predefinito «Annulla»), poi `shell.openExternal`; ogni altro schema rifiutato prima di chiedere. Sotto automazione la conferma non compare (`PDFIX_E2E_EXTERNAL_ANSWER`). | ✅ (2026-12-06) | `electron/lib/external-links.js`, `electron/ipc/viewer.js`, `test/viewer-channel.test.mjs`, `e2e/viewer-engine.spec.js` |
| TR-NF-SECU-13 | Nessuna violazione della CSP nell'intera suite e2e: ogni sessione chiusa con `close()` fallisce se la console o l'evento `securitypolicyviolation` segnalano un blocco. | ✅ (2026-12-06) | `e2e/helpers.js` (`watchContentSecurityPolicy`) |
| TR-NF-SECU-06 | I ganci di automazione (`PDFIX_E2E_*`, `PDFIX_USER_DATA`, `PDFIX_SPLASH_MS`) sostituiscono solo i dialog nativi e la durata dello splash e, sotto automazione, rendono raggiungibile `diagnostics` via `pdf:run`; senza variabili il codice di produzione è identico. | ✅ | `electron/lib/automation.js`, `electron/lib/operation-access.js` |
| TR-NF-SECU-08 | Il main decide quali operazioni il renderer può chiedere (`requestedOperation`): un'operazione sconosciuta o `hidden` (salvo `diagnostics` sotto automazione) o una funzionalità disattivata torna come `{ok: false, error}`, mai come eccezione. | ✅ (2026-12-06) | `electron/lib/operation-access.js`, `electron/ipc/pdf.js`, `test/main-security.test.mjs` |
| TR-NF-SECU-09 | `pdf:run` e `pdf:inspect` accettano solo file in ingresso e valori dei parametri `type: 'file'` presenti nel registro dei documenti (`unregisteredPath`): un renderer compromesso non può far leggere al motore un percorso scelto da sé. | ✅ (2026-12-06) | `electron/lib/operation-access.js`, `electron/ipc/pdf.js`, `test/main-security.test.mjs` |
| TR-NF-SECU-10 | Il renderer non può riscrivere lo stato interno `lastFolder` (`rendererPatch` lo scarta da `settings:set`); il main lo aggiorna senza emettere `settings:changed`. | ✅ (2026-12-06) | `electron/lib/settings-schema.js`, `electron/ipc/settings-channel.js`, `electron/ipc/files.js` |

### 5.5 Internazionalizzazione (`I18N`)

| ID | Requisito | Stato | Fonte |
|---|---|---|---|
| TR-NF-I18N-01 | Interfaccia in italiano e inglese (`client/src/i18n/it.js`, `en.js`, dizionari piatti, nessuna libreria). I due dizionari hanno **le stesse chiavi** (oggi 330 chiavi ciascuno, di cui 57 `errors.*`). | ✅ | `client/src/i18n/` |
| TR-NF-I18N-02 | Test di protezione: parità delle chiavi, nessuna stringa vuota, nessuna voce inglese identica all'italiana per errore, copertura di nome/descrizione/parametri/aiuti/opzioni `choice`/gruppi/campi e sezioni delle impostazioni per l'intero catalogo; ogni codice d'errore del motore ha la sua chiave `errors.<codice>` con gli stessi segnaposti nelle due lingue. | ✅ | `client/tests/i18n.test.js`, `client/tests/errors.test.js` |
| TR-NF-I18N-03 | Ricaduta: lingua scelta → italiano → testo fornito dal main → chiave. I testi accettano segnaposti `{nome}` (`t(chiave, {valori})`), così numeri e nomi entrano nella frase senza concatenazioni. | ✅ | `client/src/i18n/index.js` |
| TR-NF-I18N-04 | Anche dialog nativi, menu, splash e messaggi del main sono tradotti (`electron/lib/strings.js`, `LANGUAGES = ['it','en']`); il menu si ricostruisce al cambio lingua, lo splash riceve la lingua dalle preferenze. | ✅ | `electron/lib/strings.js`, `electron/main.js`, `electron/lib/startup.js` |
| TR-NF-I18N-05 | Convenzioni delle chiavi: `operations.<name>.label/description`, `params.<name>.<key>.label/help`, forma corta `params.<key>.label` per parametri condivisi, `errors.<codice>` per gli errori del motore. | ✅ | PLAN §4 passo 4 |
| TR-NF-I18N-06 | I messaggi d'errore del motore sono tradotti nella lingua dell'interfaccia tramite il codice (TR-ENG-12, `engineErrorMessage`). Restano in italiano: gli errori `internal` (testo di una libreria), quelli del main senza codice (operazione non valida, funzionalità disattivata, file non autorizzato, anteprima troppo grande) e quelli del client del motore (timeout, memoria insufficiente, avvio fallito). | ⚠️ in parte (motore ✅ dal 2026-12-06) | `core/errors.js`, `client/src/lib/errors.js`, `electron/ipc/pdf.js`, `electron/lib/engine-client.js` |
| TR-NF-I18N-07 | L'attributo `lang` della radice segue la lingua scelta (lettori di schermo, sillabazione); le voci del selettore di lingua dichiarano la propria. | ✅ (2026-12-06) | `client/src/composables/useI18n.js`, `client/src/App.vue` |

### 5.6 Accessibilità, tema e layout (`A11Y`, `UI`)

| ID | Requisito | Stato | Fonte |
|---|---|---|---|
| TR-NF-UI-01 | Tema chiaro, scuro o «sistema» (`prefers-color-scheme`, aggiornato a caldo); Tailwind `darkMode: 'class'`; `color-scheme` allineato per i controlli nativi. | ✅ | `client/src/composables/useTheme.js`, `tailwind.config.js`, `e2e/interface.spec.js` |
| TR-NF-UI-02 | Finestra utilizzabile da **800×600** (minimo imposto) fino al 4K; dimensione iniziale ≤ area di lavoro. | ✅ | `electron/lib/window.js`, `e2e/interface.spec.js` |
| TR-NF-UI-03 | Zoom dell'interfaccia 10–150% applicato dal main e persistente. | ✅ | `electron/lib/settings-schema.js`, `electron/main.js` |
| TR-NF-A11Y-01 | Navigazione da tastiera: scorciatoie di menu, Esc chiude le finestre senza eseguire, area di caricamento come `<button>`, riordino con frecce/Alt+frecce, firma spostata con le frecce (Maiusc per passi ampi) e ridimensionata con `+`/`−` o Alt+frecce. | ✅ | `electron/lib/menu-template.js`, `client/src/components/Uploader.vue`, `FileList.vue`, `SignaturePlacer.vue`, `e2e/actionbar.spec.js` |
| TR-NF-A11Y-02 | Dialoghi accessibili: `BaseDialog.vue` con `role="dialog"`, `aria-modal`, `aria-labelledby`, focus iniziale nel dialogo, Tab confinato (`trapTab` in `lib/focus.js`), focus restituito al controllo d'origine. Un solo anello `:focus-visible` per tutta l'interfaccia; etichette ARIA sui pulsanti a icona. Esito annunciato: regioni sempre presenti `role="status"` (avanzamento, successo) e `role="alert"` (errore); spostamenti nell'elenco e della firma annunciati con `aria-live`. | ✅ (2026-12-06) | `client/src/components/BaseDialog.vue`, `client/src/lib/focus.js`, `client/src/components/StatusBanner.vue`, `client/src/style.css`, `client/tests/BaseDialog.test.js` |
| TR-NF-A11Y-03 | Rispetto di `prefers-reduced-motion`: durate dei token a 0 e animazioni/transizioni azzerate, animazione del riordino di SortableJS a 0, spinner solo con `motion-safe`, regola dedicata nello splash. | ✅ (2026-12-06) | `client/src/style.css`, `client/src/components/FileList.vue`, `StatusBanner.vue`, `electron/splash.html` |
| TR-NF-A11Y-04 | Contrasto almeno WCAG AA in entrambi i temi, calcolato sui token (rapporti in [`DESIGN-BRIEF.md` §8.5](DESIGN-BRIEF.md#85-contrasto--rapporti-calcolati)). Non verificato da un test automatico. | ✅ calcolato, senza test | `client/src/style.css` |
| TR-NF-UI-04 | Token di design semantici: variabili CSS in `client/src/style.css` (una sola famiglia di neutri, slate, per i due temi; colori, raggi, ombre, durate, curva) esposte da `tailwind.config.js` (`canvas`, `surface`, `ink`, `line`, `accent`, `info`/`success`/`danger`/`warn`/`pdfa`, `rounded-control`/`panel`, `shadow-raised`/`overlay`); ricette condivise `.field`, `.btn-*`, `.checkbox`, `.section-title`. Il riferimento per il design è [`DESIGN-BRIEF.md`](DESIGN-BRIEF.md). | ✅ (2026-12-06) | `client/src/style.css`, `tailwind.config.js` |
| TR-NF-UI-05 | Il tema scuro vale dal primo disegno: il colore di fondo della finestra nativa e lo splash seguono il tema delle preferenze («sistema» chiede a `nativeTheme`), `body` usa il token `canvas`. | ✅ (2026-12-06) | `electron/lib/appearance.js`, `electron/main.js`, `electron/splash-page.js`, `client/index.html` |

### 5.7 Privacy (`PRIV`)

| ID | Requisito | Stato | Fonte |
|---|---|---|---|
| TR-NF-PRIV-01 | L'unico dato persistito dall'app è `settings.json` nella cartella `userData` (preferenze, inclusa l'ultima cartella usata, e lo stato interno dell'invito mensile `donationAppeal`). | ✅ | `electron/main.js`, `electron/lib/settings.js` |
| TR-NF-PRIV-03 | Invito mensile a donare (PRD-118): il contatore delle elaborazioni riuscite (mese in corso, mese precedente, totale) e il mese dell'ultimo invito restano in `settings.json`; non arrivano nemmeno al renderer salvo i due numeri dell'invito, non lasciano il computer, nessun contenuto remoto. PDFix non sa se l'utente ha donato. Nessuna preferenza lo disattiva; sotto automazione non compare salvo `PDFIX_E2E_APPEAL=1`. | ✅ | `electron/lib/donation-appeal.js`, `electron/lib/settings-schema.js` (`rendererValues`, `rendererPatch`), `electron/ipc/pdf.js`, `test/donation-appeal.test.mjs` |
| TR-NF-PRIV-02 | I byte di un documento raggiungono il renderer solo per l'anteprima della firma. | ✅ | `electron/ipc/files.js` |

---

## 6. Stack e versioni

Versioni dichiarate in `package.json` e installate in `node_modules` al
momento della stesura. Tutte le dipendenze sono `devDependencies` (il prodotto
non porta `node_modules`: ciò che serve a runtime è nel bundle).

| Componente | Dichiarato | Installato | Ruolo |
|---|---|---|---|
| Node.js (sviluppo) | `>=20.19.0` (`engines`), npm `>=9` | CI: Node 20 | build, test |
| Electron | `^43.2.0` | 43.2.0 | shell desktop, Node del motore |
| electron-builder | `^26.0.12` | 26.15.3 | packaging |
| Vue | `^3.5.42` | 3.5.42 | renderer |
| vuedraggable | `^4.1.0` | — | riordino file |
| Vite / @vitejs/plugin-vue | `^8.2.0` / `^6.0.0` | 8.2.0 | build renderer e motore |
| Tailwind CSS / PostCSS / autoprefixer | `^3.4.0` / `^8.4.0` / `^10.4.0` | 3.4.19 | stile |
| @cantoo/pdf-lib | `^2.9.1` | 2.9.1 | motore PDF (fork di pdf-lib con cifratura) |
| @signpdf/signpdf, signer-p12, placeholder-plain | `^3.3.0` | — | firma PAdES (motore) |
| node-forge | `^1.4.0` | 1.4.0 | crittografia per la firma |
| pdfjs-dist | `^6.3.289` | 6.3.289 | anteprima pagine nel renderer (variante `legacy`) |
| Vitest / happy-dom / @vue/test-utils | `^4.1.10` / `^20.11.1` / `^2.5.0` | 4.1.10 | test dei componenti |
| @playwright/test | `^1.54.0` | 1.62.1 | test end-to-end su Electron |
| sharp, png-to-ico | `^0.35.4`, `^3.0.2` | — | generazione icone (solo build) |
| js-yaml, concurrently, wait-on | — | — | utilità di build e sviluppo |

| ID | Requisito | Stato |
|---|---|---|
| TR-ARCH-12 | Un'unica libreria PDF nel motore: `@cantoo/pdf-lib`, importata esplicitamente (niente alias Vite), test compresi, così i test provano la stessa libreria distribuita. | ✅ |
| TR-ARCH-13 | `@signpdf/placeholder-pdf-lib` è escluso: farebbe `require('pdf-lib')` e metterebbe in circolo due copie delle classi. | ✅ |

---

## 7. Packaging e certificazione

### 7.1 Artefatti che esistono davvero

Fonte: `package.json` → `build`, nome `pdfix_v${version}_${arch}.${ext}`
(Windows: `_setup.exe` per l'installer, `_portable.exe` per il portabile),
uscita in `release/`, `asar: true`, `publish: null`, sempre `--publish never`.

| Piattaforma | Target dichiarati | Note |
|---|---|---|
| Linux | AppImage, deb, rpm, snap (`core22`, confinement `strict`, plug `home`, `removable-media`) | `.deb` ricostruito conforme alla policy Debian (`deb-finalize.js` via hook `afterAllArtifactBuild`); `.rpm` costruito da electron-builder (FPM) e certificato da `verify-rpm.js`; snap riparato e verificato (`snap-finalize.js`) |
| Windows | installer NSIS `pdfix_vX.Y.Z_x64_setup.exe` (per utente, `oneClick: false`, cartella scelta dall'utente, collegamenti in Start e sul desktop) e portabile `pdfix_vX.Y.Z_x64_portable.exe` (`requestExecutionLevel: user`) | NSIS reintrodotto il 2026-12-06 accanto al portabile |
| macOS | dmg + zip, x64 e arm64 | Non firmato (`identity: null`, `hardenedRuntime: false`) |

Lo schema standard di distribuzione del manutentore (AppImage/deb/rpm, exe,
dmg) è coperto per intero dal 2026-12-06 (TR-PKG-10).

### 7.2 Requisiti di packaging

| ID | Requisito | Stato | Fonte |
|---|---|---|---|
| TR-PKG-01 | `npm run package:prepare` = icone + build + guardia di coerenza (`verify:packaging`): versione allineata in `package.json`, `package-lock.json`, `release-history.json`, `CHANGELOG.md`; nome artefatto; icone; build presente. | ✅ | `scripts/verify-packaging-assets.js` |
| TR-PKG-02 | Nessun bump come effetto collaterale: gli script di packaging (`package:linux`, `certify:linux`, `package:win`, `package:mac`) non toccano la versione; il bump avviene solo con `version:bump` o con gli script espliciti `dist:bump`, `dist:bump:linux`, `dist:bump:win`, `dist:bump:mac`, `dist:bump:all`. In CI `PDFIX_NO_BUMP=1` protegge anche da un `dist:bump*` lanciato per errore. `version-guard.js` fotografa i quattro file della versione prima della build e li confronta alla fine (in `package:linux` e nei job Windows/macOS). | ✅ (2026-12-06) | `package.json` → `scripts`, `scripts/version-guard.js`, `scripts/version-bump.js`, `.github/workflows/*.yml` |
| TR-PKG-03 | Guardie git versionate (`.githooks/pre-commit`, `pre-push`), attivate da `npm install`: la versione deve combaciare **nell'indice** (`verify:version`). | ✅ | `scripts/install-hooks.js`, `scripts/verify-committed-version.js` |
| TR-PKG-04 | `verify:artifacts`: per ogni target dichiarato nel manifesto deve esistere l'artefatto della versione corrente, con tutte le architetture dichiarate. | ✅ | `scripts/verify-release-artifacts.js` |
| TR-PKG-05 | `verify:deb`: certificazione del `.deb` reale (struttura, permessi, changelog, copyright, lintian con soli tag attesi). | ✅ | `scripts/verify-deb.js` |
| TR-PKG-06 | `snap-finalize.js`: ripara l'immagine snap (template estratto) in modo idempotente e ne verifica la coerenza. | ✅ | `scripts/snap-finalize.js` |
| TR-PKG-07 | Suite e2e sugli artefatti finali: `test:e2e:packaged` (cartella unpacked), `test:e2e:deb`, `test:e2e:rpm`, `test:e2e:appimage`, `test:e2e:snap` (payload estratto), `test:e2e:nsis` (applicazione installata in silenzio dall'installer in una cartella temporanea, poi disinstallata), `test:e2e:dmg` (`.app` copiata dal `.dmg`). | ✅ | `scripts/run-packaged-e2e.js` |
| TR-PKG-08 | Strumenti host per il packaging Linux: `fakeroot`, `dpkg-dev`, `rpm`, `cpio`, `squashfs-tools`, `xvfb`, `bubblewrap` (senza, i controlli girano con il solo PATH disattivato), `lintian` facoltativo. `package:linux` controlla in partenza che ci siano e dice quali pacchetti installare. | ✅ | `scripts/package-linux.js` (`REQUIRED_TOOLS`), README, workflow |
| TR-PKG-09 | Certificazione dei runtime inclusi: `smoke:packaged` apre ogni artefatto lontano dal percorso di installazione, controlla con `ldd` (forzato `LC_ALL=C`) le librerie incluse e fa produrre un PDF/A al motore impacchettato con il PATH dell'host disattivato, sotto Linux in sandbox `bwrap` (obbligatoria con `PDFIX_REQUIRE_BWRAP=1`, come in CI). Con `--isolated` anche la suite e2e sugli artefatti gira con PATH disattivato e, sotto Linux, in `bwrap`. | ✅ (2026-12-06) | `scripts/smoke-packaged.js`, `scripts/lib/artifacts.js`, `scripts/lib/engine-smoke.cjs`, `scripts/run-packaged-e2e.js` |
| TR-PKG-10 | Formati dello schema standard: `rpm` per Linux e installer NSIS per Windows, ciascuno con la propria certificazione (`verify:rpm`, `test:e2e:rpm`; `test:e2e:nsis`). | ✅ (2026-12-06) | `package.json` → `build`, `scripts/verify-rpm.js`, `scripts/run-packaged-e2e.js` |

### 7.3 Certificazione

**Linux — in locale (e in CI).** Un solo comando costruisce e certifica, senza
cambiare la versione:

```bash
npm run package:linux        # build + certificazione
npm run certify:linux        # solo certificazione di quanto è già in release/
```

Passi di `scripts/package-linux.js`, nell'ordine (il primo che fallisce ferma
la catena): `package:prepare`; electron-builder per i target Linux del
manifesto (l'hook rende conforme il `.deb` e ripara lo snap);
`verify:artifacts`; certificazione di `.deb`, `.rpm` e snap; `smoke:packaged`;
suite e2e completa sul payload di ogni formato (deb, rpm, AppImage, snap) con
`--isolated` e sotto display virtuale; in ogni caso, anche dopo un
fallimento, `version-guard.js` verifica che i file della versione siano
invariati. I temporanei vanno in `~/.cache/pdfix-build/tmp` (o
`PDFIX_BUILD_TMPDIR`), perché `/tmp` può essere un tmpfs troppo piccolo. Su
una macchina condivisa con altri lavori pesanti si consiglia
`heavy-guard run <etichetta> -- npm run package:linux`; non è obbligatorio e
in CI non esiste.

**Windows e macOS — solo in CI**, fonte di verità per quelle piattaforme
(workflow `Release`, `.github/workflows/build.yml`, job «Pacchetti Windows» /
«Pacchetti macOS»): impronta dei file della versione → `package:win` /
`package:mac` → `verify:artifacts` → `smoke:packaged` (Windows: installer
installato in silenzio e disinstallato, portabile da una copia rilocata;
macOS: `.app` copiata da ogni `.dmg` e `.zip`, l'Intel tramite Rosetta) →
`test:e2e:nsis -- --isolated` / `test:e2e:dmg -- --isolated` → versione
invariata. Una piattaforma non è verde senza l'esito di quei job. Gli
artefatti escono come `pdfix-linux` / `pdfix-windows` / `pdfix-macos`; le
tracce dei fallimenti come `e2e-traces-<artifact>`.

| ID | Requisito | Stato |
|---|---|---|
| TR-PKG-11 | Workflow `CI` (`ci.yml`): su push a `main`/`master`, PR e manuale; matrice ubuntu/windows/macos: `npm ci`, `build`, `test:unit`, `test:core`, `test:e2e` (su Linux `scripts/run-e2e.js` si avvolge da solo in `xvfb-run -a`); job `packaging-guard` con `package:prepare` e `version:show`. | ✅ |
| TR-PKG-12 | Workflow `Release` (`build.yml`): su tag `v*` o manuale; `validate` (suite completa) → `package` (matrice tre sistemi; Linux con `npm run package:linux` e `PDFIX_REQUIRE_BWRAP=1`, Windows e macOS come sopra) → `release` (solo su tag, note estratte dal `CHANGELOG.md`, `softprops/action-gh-release`, artefatti deb, rpm, AppImage, snap, exe, dmg, zip). | ✅ |
| TR-PKG-13 | Un artefatto senza certificazione superata non è pronto per il rilascio. | ✅ (regola) |

---

## 8. Strategia di test

Tre livelli per ogni storia (PLAN §3.2): funzioni pure, motore su file veri,
applicazione vera.

| ID | Livello | Comando | Contenuto | Fonte |
|---|---|---|---|---|
| TR-TEST-01 | Componenti e composable del renderer | `npm run test:unit` (Vitest, `happy-dom`) | `client/tests/*.test.js` (134 test): ActionBar, App, BaseDialog, FileList, OperationDialog, SettingsDialog, SignaturePlacer, Uploader, useOperations, errors, format, i18n | `vitest.config.js` |
| TR-TEST-02 | Motore, pipeline, impostazioni, shell, sicurezza del main | `npm run test:core` (`node --test test/`) | 305 test: `operations`, `engine` (compreso il meta-test «ogni operazione del catalogo è eseguita da almeno un test del motore»), `engine-client`, `layout`, `settings`, `app-shell`, `main-security`, `dev-environment`, `packaging-verification`, `release-packaging` | `test/*.test.mjs` |
| TR-TEST-03 | End-to-end sull'app reale | `npm run test:e2e` (build + `scripts/run-e2e.js` → Playwright `_electron`) | 82 test in `e2e/*.spec.js`: documenti, operazioni, pulsantiera, trascinamento, riordino, firma su foglio, impostazioni, interfaccia, shell | `playwright.config.js`, `scripts/run-e2e.js` |
| TR-TEST-04 | End-to-end sugli artefatti | `test:e2e:packaged`, `:deb`, `:rpm`, `:appimage`, `:snap`, `:nsis`, `:dmg` (con `--isolated`: PATH disattivato, `bwrap` sotto Linux) | stessa suite sui binari impacchettati | `scripts/run-packaged-e2e.js` |

Regole:

| ID | Regola | Stato |
|---|---|---|
| TR-TEST-05 | I test del motore **rileggono il file prodotto** (pagine, dimensioni, struttura, firma); `result.ok === true` da solo non basta. | ✅ |
| TR-TEST-06 | Playwright: un solo worker, nessun parallelismo (le misure di memoria lo richiedono), timeout 90 s, retry 1 solo in CI, `forbidOnly` in CI. | ✅ |
| TR-TEST-07 | I test e2e girano sempre sotto display virtuale su Linux: `scripts/run-e2e.js` si avvolge da solo in `xvfb-run -a` (anche da una run config di IntelliJ o da `npm test`) e si ferma se `xvfb-run` manca; chi ha già avvolto il comando imposta `PDFIX_E2E_VIRTUAL=1`. Le suite sugli artefatti usano lo stesso display virtuale. Su macchine condivise si consiglia `heavy-guard run <etichetta> -- <comando>` (non obbligatorio, assente in CI). | ✅ |
| TR-TEST-08 | I dialog nativi sono sostituiti da variabili `PDFIX_E2E_*`; le preferenze sono isolate con `PDFIX_USER_DATA`; lo splash è azzerato con `PDFIX_SPLASH_MS` tranne nel test che lo misura. | ✅ |
| TR-TEST-09 | Fixture versionate in `test/fixtures/` (`sample1.pdf`, `sample2.pdf`, `sample.jpg`, `sample.png`, `firma-test.p12` autofirmato senza valore legale): nessuna dipendenza da OpenSSL o dalla rete. | ✅ |
| TR-TEST-10 | Un fallimento e2e va classificato esplicitamente come **regressione** o **problema d'ambiente** (display, compositore, risorse). Le tracce stanno in `test-results/`. | ✅ (regola) |
| TR-TEST-11 | Una modifica a funzioni esistenti, o un rilascio, richiede l'esecuzione della suite e2e e il resoconto dell'esito. | ✅ (regola) |

---

## 9. Definition of Done

Allineata a PLAN §13. Una storia è finita quando **tutte** le voci sono vere.

| ID | Criterio |
|---|---|
| TR-DOD-01 | Il descrittore è nel catalogo e l'operazione è registrata in `core/engine.js`. |
| TR-DOD-02 | Le funzioni pure sono esportate e hanno test unitari che non toccano il disco. |
| TR-DOD-03 | Esiste un test di motore che esegue `runRequest` e rilegge il file prodotto. |
| TR-DOD-04 | Esiste un test end-to-end che passa dall'interfaccia vera. |
| TR-DOD-05 | Le chiavi di traduzione esistono in italiano e in inglese (il test di parità lo verifica). |
| TR-DOD-06 | I messaggi d'errore sono rivolti all'utente: dicono cosa è andato storto e cosa fare. Gli errori previsti del motore hanno un codice in `core/errors.js` e la chiave `errors.<codice>` nei due dizionari. |
| TR-DOD-07 | `npm run test:unit`, `npm run test:core` e `npm run test:e2e` (su Linux sotto `xvfb-run -a`, applicato da `scripts/run-e2e.js`) sono verdi. |
| TR-DOD-08 | `README.md` descrive la funzionalità dal punto di vista di chi la usa (in inglese). |
| TR-DOD-09 | `CHANGELOG.md` ha una voce sotto `## [Unreleased]` (in italiano). |
| TR-DOD-10 | Nessuna richiesta di rete è stata introdotta. |
| TR-DOD-11 | Una dipendenza aggiunta è JavaScript puro, oppure i suoi binari sono in `extraResources` e la guardia di coerenza li verifica. |
| TR-DOD-12 | *(aggiunta di questo TRD)* Se la storia tocca packaging, script di build o workflow: `npm run package:linux` eseguito con esito positivo (§7.3), file della versione invariati, job CI Windows/macOS verdi. |
| TR-DOD-13 | *(aggiunta di questo TRD)* Questo documento è aggiornato (§14). |

---

## 10. Rischi e limiti noti

### 10.1 Rischi (da PLAN §15, aggiornati al codice)

| ID | Rischio | Impatto | Mitigazione in essere |
|---|---|---|---|
| TR-RISK-01 | `embedPage` ignora `/Rotate` | alto | helper di `core/pdf/layout.js` + `test/layout.test.mjs` con 0/90/180/270° |
| TR-RISK-02 | Il fork `@cantoo/pdf-lib` diverge da pdf-lib | alto | suite completa dopo ogni aggiornamento; import espliciti |
| TR-RISK-03 | Dati OCR che gonfiano il pacchetto (Sprint 8) | medio | misura prima/dopo, lingua unica o risorsa separata |
| TR-RISK-04 | `tesseract.js` che scarica dalla rete (Sprint 8) | alto | percorsi locali espliciti, `cacheMethod: 'none'`, test a rete staccata |
| TR-RISK-05 | Troppi comandi per la finestra 800×600 | medio | **mitigato**: gruppi e schede nella pulsantiera (1.2.0), funzionalità disattivabili |
| TR-RISK-06 | Ritaglio scambiato per censura | alto | descrizione e README in entrambe le lingue |
| TR-RISK-07 | Assenza di CSP | medio | chiuso il 2026-12-06: CSP via intestazione (TR-NF-SECU-05), guardia di navigazione (TR-NF-SECU-07), oltre a sandbox e contextIsolation |
| TR-RISK-08 | Artefatti non firmati (macOS senza identità, Windows senza certificato) | medio | avvisi del sistema all'apertura; nessuna mitigazione nel codice |

### 10.2 Limiti funzionali dichiarati

- PDF/A: PDFix scrive ciò che lo standard chiede al documento, ma non incorpora
  font mancanti: un originale senza font incorporati non diventa conforme.
- Firma PAdES (nascosta): nessuna marca temporale (richiede TSA, cioè rete),
  nessuna verifica della catena, firma invisibile.
- Firma su foglio: è un'immagine, priva di valore crittografico.
- Permessi di `protect`: dichiarativi, un lettore può ignorarli; password
  dimenticata = documento perso.
- Font standard limitati a Latin-1 per il testo disegnato.
- Moduli XFA non supportati.
- Messaggi d'errore del main e del client del motore (timeout, memoria, file
  non autorizzato) solo in italiano; quelli del motore sono tradotti
  (TR-NF-I18N-06).
- Anteprima della firma senza `cMapUrl`, `standardFontDataUrl` e `wasmUrl`:
  scansioni JBIG2/JPEG 2000 possono comparire bianche e font CJK o standard
  non incorporati non fedeli (`client/src/lib/preview.js`). Il documento
  prodotto non ne risente.
- Una destinazione uguale a un file in ingresso non viene rifiutata
  (TR-ENG-14).
- Anteprima della firma limitata a documenti ≤ 100 MB.

---

## 11. Requisiti pianificati non ancora realizzati

### 11.0 Roadmap unica (comune a tutti i documenti di `docs/`)

Sprint 1–7 completati (PLAN §18), più la revisione generale del 2026-12-06
(sicurezza del main, interfaccia e accessibilità, codici d'errore del motore,
packaging certificato). Quanto segue è **pianificato o proposto**;
i nomi degli sprint sono gli stessi in TRD, WORKFLOW, DESIGN-BRIEF,
BACKEND-SCHEMA, VIEWER ed EDITING.

| Sprint | Contenuto | SP | Riferimento |
|---|---|---|---|
| 8 | OCR e testo ricercabile | PLAN §12 | §11.1, PLAN §12 |
| 9A | Visualizzatore — fondamenta (V.0–V.6) | 30 | [`studi/VIEWER.md` §12.1](studi/VIEWER.md#121-sprint-9a--fondamenta-del-visualizzatore-30-sp) |
| 9B | Visualizzatore — navigazione e integrazione (V.7–V.15) | 30 | [`studi/VIEWER.md` §12.2](studi/VIEWER.md#122-sprint-9b--navigazione-avanzata-e-integrazione-30-sp) |
| 10–14 | Editing, fase 0 (abilitanti, 47 SP) + fase 1 (MVP annotazioni e aggiunte, 86 SP) + V.16 del visualizzatore (5 SP, Sprint 14) | 138 | [`studi/EDITING.md` §7.8](studi/EDITING.md#78-ordine-degli-sprint) |
| 15 | Editing, fase 2 (pagine interattive) | 28 | idem |
| 16–19 | Editing, fase 3 (modifica di testo e immagini) | 115 | idem |
| 20–22 | Editing, fase 4 (redazione) | 58 | idem |
| 22–23 | Editing, fase 5 (OCR modificabile, richiede lo Sprint 8) | 31 | idem |

**Ordine di esecuzione proposto** (VIEWER §12.4): 9A → 9B → 8 → 10 … 23. Il
numero «9» non rinumera lo Sprint 8, già citato in PLAN; l'anticipo del
visualizzatore sull'OCR è una **proposta da confermare** (vedi
[`README.md`](README.md)).

### 11.1 Sprint 8 — OCR e testo ricercabile 🗓

Fonte: PLAN §12. Nessuna parte è nel codice (nessuna dipendenza `tesseract.js`,
nessun `extraResources`).

| ID | Requisito | Stato |
|---|---|---|
| TR-FUT-OCR-01 | OCR di un'immagine JPG/PNG → PDF con testo estraibile (`tesseract.js` nel motore). | 🗓 |
| TR-FUT-OCR-02 | Rasterizzatore di pagine PDF in **finestra Electron nascosta** con `pdfjs-dist` (escluso `canvas` nativo); deve funzionare anche impacchettato. | 🗓 |
| TR-FUT-OCR-03 | OCR di un PDF scansionato: strato di testo invisibile (`opacity: 0`) allineato ai `bbox`, caratteri fuori Latin-1 **filtrati**, non rifiutati. | 🗓 |
| TR-FUT-OCR-04 | Dati di lingua `ita`/`eng` nel pacchetto (`extraResources` → `tesseract/`), percorso risolto in `electron/lib/paths.js` e passato al motore nella richiesta; `workerPath`/`corePath`/`langPath` locali, `cacheMethod: 'none'`. | 🗓 |
| TR-FUT-OCR-05 | `verify-packaging-assets.js` segnala dati di lingua mancanti; test a rete staccata; misura dell'aumento di dimensione del pacchetto. | 🗓 |

Nota: `pdfjs-dist` è già una dipendenza, usata però nel **renderer** per
l'anteprima della firma, non come rasterizzatore per il motore.

### 11.2 Visualizzatore PDF interno — Sprint 9A ✅, 9B in corso (V.7–V.14 ✅)

| ID | Requisito | Stato |
|---|---|---|
| TR-FUT-VIEW-01 | Visualizzatore PDF integrato nell'applicazione (Sprint 9A + 9B, 60 SP). Analisi, vincoli e proposta tecnica in [`docs/studi/VIEWER.md`](studi/VIEWER.md): `PDFViewer` di pdf.js nel renderer, byte a intervalli, cinque strati per pagina con overlay PDFix (`registerOverlay`, `toPdf`/`toView`). | ✅ 9A (2026-12-06, V.0–V.6); ✅ 9B V.7–V.14 (2026-12-07); 🗓 V.15 |
| TR-FUT-VIEW-02 | **V.0 spike** sull'artefatto impacchettato (`linux-unpacked`, 2026-12-06): build moderna + worker Blob, `pdf_viewer.mjs` con `globalThis.pdfjsLib`, cMaps/font/wasm via XHR `file://` dentro l'asar, CSP senza violazioni, JPEG 2000, CCITT e CID visibili. `viewer:asset` non serve. Esito in VIEWER §14.1. | ✅ (2026-12-06) |
| TR-FUT-VIEW-03 | **V.1** loader unico e asset offline: TR-NF-OFF-03, TR-NF-OFF-05; `preview.js` migrato senza cambiare API (chiude C9); `pdfjs-dist` a versione esatta (`verify:packaging`). | ✅ (2026-12-06) |
| TR-FUT-VIEW-04 | **V.2** canale a intervalli: TR-IPC-16, TR-NF-SECU-11, `IpcRangeTransport`/`openRangeDocument` (`client/src/viewer/engine/transport.js`, `client/tests/viewer-transport.test.js`). | ✅ (2026-12-06) |
| TR-FUT-VIEW-05 | **V.3** CSP e navigazione: politica invariata (verificata), TR-IPC-17, TR-NF-SECU-12, TR-NF-SECU-13. | ✅ (2026-12-06) |
| TR-FUT-VIEW-06 | **V.4** sessione e `PdfViewer.vue`: `client/src/viewer/session.js` (apertura/chiusura senza handle orfani, anche a metà apertura), `useViewer.js`, adattatore l10n di pdf.js sui dizionari (`engine/l10n.js`), cinque strati con il quinto montato vuoto (`overlays.js`: `registerOverlay`, `toPdf`/`toView`); scorrimento continuo virtualizzato di `PDFViewer`; pagina corrente/totale; zoom 25–400 % (±, menu con adattamenti, Ctrl+rotellina, Ctrl/Cmd+= − 0 dal menu via TR-IPC-18); rotazione della vista; selezione e copia (permessi del documento rispettati); link interni ed esterni (TR-IPC-17); tema chiaro/scuro con token `desk`. Decisioni in VIEWER §18. | ✅ (2026-12-06) |
| TR-FUT-VIEW-07 | **V.5** apertura dall'elenco: pulsante «Visualizza», doppio clic e Invio sulle righe PDF; `ViewerDialog.vue` a tutta finestra su `BaseDialog` (`width="full"`), Esc chiude e il focus torna alla riga; chunk caricato pigramente; preferenza `features.viewer` (`APP_FEATURES`); 800×600 senza scorrimento orizzontale. | ✅ (2026-12-06) |
| TR-FUT-VIEW-08 | **V.6** errori tradotti (non autorizzato, danneggiato, protetto da password — «non ancora supportato», superato da V.7 —, non leggibile, generico) con Riprova/Chiudi; chiavi `viewer.*` e `features.*` in it/en con parità; README e CHANGELOG. | ✅ (2026-12-06) |
| TR-FUT-VIEW-09 | **V.7** documenti con password (RV-10): `task.onPassword` → `createViewerSession({onPassword})` → `useViewer` (`status = 'password'`, risposta solo in closure) → `ViewerPassword.vue` (campo `autocomplete="off"`, mostra/nascondi, errata con `role="alert"`, Annulla/Esc chiudono senza handle orfani). La password non entra in stato, preferenze, log, console né IPC (verificato in unità ed e2e). Nessun canale nuovo. | ✅ (2026-12-07) |
| TR-FUT-VIEW-10 | **V.8** miniature virtualizzate (RV-3): `thumbnails.js` (caselle ad altezza fissa, intervallo visibile dallo scorrimento, coda a 2 disegni con `RenderTask.cancel()` e cache LRU di 120 canvas), `ViewerThumbnails.vue` (`listbox` con `aria-activedescendant`, `aria-setsize` reale, frecce/PgSu/PgGiù/Inizio/Fine/Invio), pannello laterale `ViewerSidebar.vue` (240 px; accanto da 960 px, sovrapposto sotto; aperto/chiuso ricordato per la sessione). Su 1000 pagine meno di 25 righe montate (e2e). | ✅ (2026-12-07) |
| TR-FUT-VIEW-11 | **V.9** indice (RV-7): `outline.js` (normalizzazione, pattern ARIA `tree`, pagine delle voci, voce corrente), `ViewerOutline.vue` (`tree`/`treeitem`, focus itinerante, `aria-current`); scheda assente senza indice; verificato in e2e su un PDF prodotto da `bookmarks`. | ✅ (2026-12-07) |
| TR-FUT-VIEW-12 | **V.10** ricerca (RV-6): `PDFFindController` di pdf.js nella sessione, `find.js` e `ViewerFind.vue` (Ctrl/Cmd+F, Invio/Maiusc+Invio, F3, Ctrl/Cmd+G, contatore «n di N», maiuscole, parola intera, evidenzia tutte, Esc chiude la barra); messaggio per documenti senza testo che cita l'OCR solo come funzione assente; token `find-*` per l'evidenziazione (contrasti in DESIGN-BRIEF §8.5). Tasti gestiti nel renderer: nessun acceleratore di menu li usa. | ✅ (2026-12-07) |
| TR-FUT-VIEW-13 | **V.11** PDF grandi (RV-11): alla chiusura `releasePageViews` (`session.js`) distrugge le viste di pagina disegnate (`PDFPageView.destroy()`: canvas azzerati e `pdfPage.cleanup()`) prima di `setDocument(null)`; miniature azzerate dalla loro coda. Misurato in e2e su un PDF generato di 2000 pagine: prima pagina entro 3 s (6 s in CI), heap dopo GC e memoria del renderer stabili su 10 aperture/chiusure, nessun handle `viewer:*` orfano. Misure in VIEWER §20.1. | ✅ (2026-12-07) |
| TR-FUT-VIEW-14 | **V.12** apri il risultato: `resultActions` (`client/src/lib/results.js`) decide le azioni dal risultato; `StatusBanner.vue` offre «Apri» (uscita PDF singola), l'elenco dei primi 5 file con «e altri N» (uscite a cartella) e «Mostra nella cartella» (TR-IPC-19; anche per uscite non PDF come il JSON di `formfields`). Il main registrava già le uscite di `pdf:run`. | ✅ (2026-12-07) |
| TR-FUT-VIEW-15 | **V.13** prima/dopo: `ViewerCompare.vue` con due `useViewer` sullo stesso `PDFWorker`; `compare.js` sincronizza scorrimento (pagina + frazione, guidato dal pannello usato per ultimo, senza eco) e zoom (adattamento o scala esatta), con interruttore; sotto 960 px schede «Prima»/«Dopo» (pannello nascosto `inert`, non smontato). Solo per operazioni 1→1 PDF (`comparePair`: `maxFiles` 1, un ingresso e un'uscita PDF, percorsi diversi). | ✅ (2026-12-07) |
| TR-FUT-VIEW-16 | **V.14** contratto dell'overlay (PLAN §12A.1): `registerOverlay`, `overlayProps`, `toPdf`/`toView` verificati sul `PageViewport` vero di pdf.js (`/Rotate 90`, MediaBox a origine non nulla con CropBox spostato, rotazione della vista sommata) e sui pixel disegnati nell'app (e2e). Etichette di pagina (`/PageLabels`) nella barra con salto per etichetta (`labels.js`). | ✅ (2026-12-07) |
| TR-FUT-VIEW-17 | **C31** foglio di stile di pdf.js ridotto in build: plugin `pdfjsViewerCss` di `vite.renderer.config.js` con `reducePdfViewerCss` (`scripts/lib/pdfjs-css.js`, postcss): elenco di esclusione di interfaccia di Firefox, editor, firma, commenti, XFA; poi variabili e `@keyframes` rimasti senza utilizzatori. Misure in VIEWER §20.5. | ✅ (2026-12-07) |

### 11.3 Editing PDF 🗓

| ID | Requisito | Stato |
|---|---|---|
| TR-FUT-EDIT-01 | Modifica dei PDF «tipo Acrobat Pro» in sei fasi (0–5, 365 SP, Sprint 10–23). Analisi e proposta in [`docs/studi/EDITING.md`](studi/EDITING.md): lista di operazioni serializzabili applicata dal motore (`core/edit/`), overlay sullo strato 5 del visualizzatore, canali proposti `editor:open`, `editor:save`, `editor:preview`, `editor:session-open` / `editor:session-close`, `editor:fonts`, `editor:redact-verify`; nuovi `kind` del processo figlio `edit-analyze`, `edit-save`, `edit-preview`. | 🗓 |

I requisiti di dettaglio di §11.2 e §11.3 entrano in questo documento, con ID
propri, quando gli studi diventano storie.

---

## 12. Matrice di tracciabilità sintetica

| Area | Requisiti | Codice principale | Test principali |
|---|---|---|---|
| Architettura / IPC | TR-ARCH-*, TR-IPC-* | `electron/`, `core/child.js`, `core/engine.js` | `test/engine.test.mjs`, `test/engine-client.test.mjs`, `test/app-shell.test.mjs`, `test/main-security.test.mjs`, `e2e/shell.spec.js` |
| Motore | TR-ENG-* | `core/engine.js`, `core/errors.js`, `core/pdf/*` | `test/engine.test.mjs`, `test/layout.test.mjs`, `client/tests/errors.test.js` |
| Operazioni | TR-FUN-DOC/PAG/IMP/CNT/MOD/SEC-* | `core/operations/*.js` | `test/operations.test.mjs`, `e2e/operations.spec.js`, `e2e/documents.spec.js`, `e2e/signature.spec.js` |
| Infrastruttura UI | TR-FUN-INF-* | `client/src/`, `electron/lib/settings*.js` | `client/tests/*`, `e2e/actionbar|dragdrop|reorder|settings|interface.spec.js`, `test/settings.test.mjs` |
| Invito mensile a donare | TR-IPC-12, TR-NF-PRIV-03 (PRD-118) | `electron/lib/donation-appeal.js`, `donation.js`, `automation.js` (`donationAppealAllowed`, `appealNow`), `electron/ipc/app.js`, `pdf.js`, `client/src/components/DonationAppeal.vue`, `client/src/App.vue` | `test/donation-appeal.test.mjs`, `client/tests/DonationAppeal.test.js`, `e2e/donation-appeal.spec.js` |
| Non funzionali | TR-NF-* | `electron/lib/window.js`, `web-security.js`, `document-registry.js`, `operation-access.js`, `settings-schema.js`, `client/src/i18n/`, `client/src/style.css`, `client/src/components/BaseDialog.vue` | `test/main-security.test.mjs`, `client/tests/i18n.test.js`, `client/tests/BaseDialog.test.js`, `e2e/settings.spec.js`, `e2e/interface.spec.js`; violazioni CSP in tutta la suite e2e (`e2e/helpers.js`) |
| Visualizzatore (Sprint 9A, 9B V.7–V.14) | TR-FUT-VIEW-01…17, TR-IPC-16…19, TR-NF-OFF-03/05, TR-NF-SECU-11…13 | `client/src/viewer/` (`engine/`, `session.js`, `useViewer.js`, `zoom.js`, `overlays.js`, `errors.js`, `find.js`, `outline.js`, `thumbnails.js`, `sidebar.js`, `PdfViewer.vue`, `ViewerToolbar.vue`, `ViewerDialog.vue`, `ViewerPassword.vue`, `ViewerSidebar.vue`, `ViewerThumbnails.vue`, `ViewerThumbnail.vue`, `ViewerOutline.vue`, `ViewerFind.vue`, `labels.js`, `compare.js`, `ViewerCompare.vue`, `ViewerComparePane.vue`), `client/src/lib/preview.js`, `client/src/lib/results.js`, `client/src/components/FileList.vue`, `StatusBanner.vue`, `electron/ipc/viewer.js`, `electron/ipc/files.js`, `electron/lib/viewer-files.js`, `reveal.js`, `viewer-presence.js`, `external-links.js`, `menu-template.js`, `settings-schema.js`, `scripts/lib/pdfjs-assets.js`, `scripts/lib/pdfjs-css.js`, `vite.renderer.config.js` | `client/tests/viewer-loader.test.js`, `viewer-integration.test.js`, `viewer-overlay-contract.test.js`, `ViewerCompare.test.js`, `viewer-transport.test.js`, `viewer-session.test.js`, `useViewer.test.js`, `viewer-zoom.test.js`, `viewer-l10n.test.js`, `ViewerDialog.test.js`, `viewer-navigation.test.js`, `ViewerNavigation.test.js`, `preview.test.js`, `test/viewer-channel.test.mjs`, `test/app-shell.test.mjs`, `test/settings.test.mjs`, `test/pdfjs-assets.test.mjs`, `test/pdfjs-css.test.mjs`, `test/result-reveal.test.mjs`, `e2e/viewer-engine.spec.js`, `e2e/viewer.spec.js`, `e2e/viewer-navigation.spec.js`, `e2e/viewer-integration.spec.js` |
| Packaging | TR-PKG-* | `package.json` → `build`, `scripts/` (`package-linux.js`, `smoke-packaged.js`, `verify-*.js`, `version-guard.js`, `run-packaged-e2e.js`), `.github/workflows/` | `test/packaging-verification.test.mjs`, `test/release-packaging.test.mjs`, `npm run package:linux`, job CI |

---

## 13. Divergenze fra PLAN.md e codice

Vale il codice. Il 2026-12-06 `PLAN.md` è stato riallineato al codice
(§1.1, §2, §4, §5, §11, §12, §15, §16, §18) e i workflow non citano più
documenti inesistenti: tutte le divergenze sotto risultano chiuse. La tabella
resta come storico.

| # | PLAN.md diceva | Il codice fa | Dove | Stato |
|---|---|---|---|---|
| D1 | §1.1: «ventisette operazioni (ventisei visibili più la diagnostica)», con `sign` visibile | 28 descrittori: 26 visibili + `sign` e `diagnostics` nascosti; esiste l'operazione `signature` («Firma su foglio», 1.3.0) | `core/catalog.js`, `core/engine.js` | risolto 2026-12-06 |
| D2 | §18: Sprint 7 «completato», firma PAdES disponibile | `sign` è `hidden: true` dalla 1.3.0 e rifiutata dal main; il README dice che la firma PAdES non è disponibile | `core/catalog.js`, `electron/lib/operation-access.js`, README | risolto 2026-12-06 |
| D3 | §1.1 e §18: pacchettizzazione per `.deb`, AppImage, snap, NSIS, DMG | Linux AppImage, deb, rpm, snap; Windows installer NSIS e portabile; macOS dmg e zip | `package.json` → `build` | risolto 2026-12-06 |
| D4 | §5 e §16: libreria `pdf-lib 1.17.1`, esempi con `from 'pdf-lib'` / `require('pdf-lib')` | Il motore usa solo `@cantoo/pdf-lib` 2.9.1 | `core/**`, `package.json` | risolto 2026-12-06 |
| D5 | §4 passo 4: «Le opzioni di un parametro `choice` non sono tradotte» | Sono tradotte dalla 1.2.0 e un test ne verifica la copertura | `client/tests/i18n.test.js` | risolto 2026-12-06 |
| D6 | §4 passo 1: tipi di parametro `text`/`number`/`choice`/`boolean` | 8 tipi: anche `textarea`, `password`, `file`, `placement`; il descrittore ha anche `group` | `core/catalog.js` | risolto 2026-12-06 |
| D7 | §11: dipendenza `@signpdf/placeholder-pdf-lib` e `import signpdf from …` | Usati `@signpdf/placeholder-plain` e `new SignPdf()` | `core/operations/sign.js` | risolto 2026-12-06 |
| D8 | §12/§1.2: `pdfjs-dist` è dipendenza nuova dello Sprint 8 | È già installato e usato nel renderer per l'anteprima della firma | `client/src/lib/preview.js` | risolto 2026-12-06 |
| D9 | §15: rischio «troppi comandi», «valutare un raggruppamento oltre i 20» | Raggruppamento in sei gruppi già realizzato (1.2.0) | `OPERATION_GROUPS` | risolto 2026-12-06 |
| D10 | §2: il test di parità i18n è citato fra i test del motore (`test/`) | Il test è nella suite Vitest `client/tests/i18n.test.js` | `client/tests/` | risolto 2026-12-06 |
| D11 | I workflow citavano «BUILD_DEF §3.5» | I workflow rimandano a `docs/WORKFLOW.md` §2.1, §2.8, §2.10 | `.github/workflows/*.yml` | risolto 2026-12-06 |
| D12 | §5.9: `optimize` «l'unica dichiarata non compatibile con PDF/A» | `supportsPdfA` è imposto dal motore e vale solo per `merge`, `convert`, `attach` (TR-ENG-13) | `core/catalog.js`, `core/engine.js` | risolto 2026-12-06 |

L'elenco consolidato delle divergenze e dei problemi del codice trovati dai
documenti di `docs/`, con lo stato di ciascuno, è in
[`README.md`](README.md#divergenze-e-problemi-del-codice). Problemi del codice
ancora aperti che toccano questo TRD: anteprima della firma senza `cMapUrl`,
`standardFontDataUrl` e `wasmUrl` (§10.2), destinazione uguale a un file in
ingresso non rifiutata (TR-ENG-14), artefatti non firmati (TR-RISK-08),
messaggi del main e del client del motore solo in italiano (TR-NF-I18N-06).

---

## 14. Manutenzione del documento

Questo TRD **va aggiornato a ogni nuova funzionalità** e a ogni modifica che
cambi un requisito, un contratto o un vincolo. In pratica:

1. **Nuova operazione** → riga nella tabella dei gruppi (§4.2), requisito
   `TR-FUN-<AREA>-<NN>` nell'area giusta (§4.3), eventuali chiavi o tipi di
   parametro nuovi (TR-ENG-02), riga nella matrice (§12). Il conteggio dei
   descrittori in §4.2 deve restare uguale a quello di `OPERATIONS`.
2. **Nuovo canale IPC o metodo del preload** → §3.4.
3. **Nuova preferenza o cambio di limiti** (memoria, timeout, zoom) → §5.3 e
   TR-FUN-INF-05, con i valori letti da `electron/lib/settings-schema.js`.
4. **Dipendenza aggiunta o aggiornata in modo rilevante** → §6, con la
   versione installata; se porta binari, TR-NF-RUN-03.
5. **Cambio di target o di pipeline** → §7 (artefatti, comandi di
   certificazione, job CI).
6. **Funzione futura che diventa storia** → spostare il requisito da §11 alla
   sezione funzionale, cambiandone lo stato, senza cambiarne l'ID.
7. **Divergenze**: se `PLAN.md` o il codice cambiano, ricontrollare §13;
   una voce risolta resta in tabella con la data in cui è stata chiusa.
8. **ID**: mai rinumerare né riusare; un requisito eliminato resta con stato
   «ritirato» e la versione in cui è stato ritirato.
9. Aggiornare «Versione del codice descritta», «Data di stesura» e la riga
   «Ultimo allineamento al codice» in testa.
10. **Roadmap**: se cambia l'ordine o il contenuto degli sprint futuri,
    aggiornare §11.0 **insieme** agli altri documenti di `docs/` (vedi
    [`README.md`](README.md)).
11. **Requisito soddisfatto**: cambiarne lo stato e indicare la data
    (`✅ (AAAA-MM-GG)`), senza cancellarlo né rinumerarlo.
12. **Sicurezza del main**: ogni canale nuovo che restituisce byte o fa
    leggere file al motore consulta il registro dei documenti (TR-NF-SECU-04,
    TR-NF-SECU-09); ogni eccezione alla CSP va motivata in
    `electron/lib/web-security.js` e riportata in TR-NF-SECU-05.
13. **Errori**: un codice nuovo in `core/errors.js` richiede la chiave
    `errors.<codice>` nei due dizionari e aggiorna il conteggio in TR-ENG-12.

La voce TR-DOD-13 rende questo aggiornamento parte della Definition of Done.
