# PDFix — Schema del backend

> Ultimo allineamento al codice: 2026-12-07, versione 1.3.5 (Sprint 9B del
> visualizzatore e invito mensile a donare, `CHANGELOG.md` sezione `[1.3.5]`).

Questo documento descrive il «backend» di PDFix così com'è nel codice della
versione `1.3.5` (`package.json`), che comprende registro dei documenti,
Content-Security-Policy, codici d'errore del motore e del processo principale,
controllo della destinazione e canali del visualizzatore.
PDFix è un'applicazione Electron interamente
locale: **non esiste un server, non esiste un database, non esiste rete**. Il
backend è composto da due processi:

1. il **processo principale** Electron (`electron/main.js` più `electron/lib/*`
   ed `electron/ipc/*`), che possiede finestre, dialog nativi, preferenze e
   canali IPC;
2. il **processo figlio del motore PDF** (`core/child.js` → `core/engine.js` →
   `core/operations/*` → `core/pdf/*`), creato con `fork()` per ogni richiesta.

Il renderer (Vue, `client/src`) è trattato qui solo come consumatore dell'API
esposta dal preload.

---

## Indice

1. [Fonti](#1-fonti)
2. [Processi e confini di fiducia](#2-processi-e-confini-di-fiducia)
3. [API esposta dal preload (`window.pdfix`)](#3-api-esposta-dal-preload-windowpdfix)
4. [Catalogo dei canali IPC](#4-catalogo-dei-canali-ipc)
5. [Protocollo main ↔ processo figlio](#5-protocollo-main--processo-figlio)
6. [Schema dei descrittori del catalogo](#6-schema-dei-descrittori-del-catalogo)
7. [Operazioni](#7-operazioni)
8. [Request, result ed errori del motore](#8-request-result-ed-errori-del-motore)
9. [Helper `core/pdf/*`](#9-helper-corepdf)
10. [Preferenze persistenti](#10-preferenze-persistenti)
11. [File system e percorsi](#11-file-system-e-percorsi)
12. [Dipendenze runtime](#12-dipendenze-runtime)
13. [Divergenze PLAN ↔ codice e osservazioni](#13-divergenze-plan--codice-e-osservazioni)
14. [Estensioni previste](#14-estensioni-previste)
15. [Manutenzione del documento](#15-manutenzione-del-documento)

---

## 1. Fonti

Tutto il contenuto è stato verificato sui file seguenti:

- `electron/main.js`, `electron/preload.cjs`
- `electron/ipc/index.js`, `app.js`, `files.js`, `pdf.js`, `settings-channel.js`
- `electron/lib/appearance.js`, `automation.js`, `bug-report.js`,
  `document-registry.js`, `donation.js`, `engine-client.js`, `menu.js`,
  `menu-template.js`, `operation-access.js`, `paths.js`, `pdf-files.js`,
  `settings.js`, `settings-schema.js`, `splash.js`, `startup.js`, `strings.js`,
  `web-security.js`, `window.js`
- `core/catalog.js`, `core/engine.js`, `core/errors.js`, `core/paths.js`, `core/child.js`
- `core/operations/*.js` (28 moduli)
- `core/pdf/document.js`, `forms.js`, `images.js`, `imposition.js`,
  `layout.js`, `metadata.js`, `outline.js`, `pages.js`, `pdfa.js`,
  `srgb-icc.js`, `text.js`
- `client/src/composables/useBridge.js`, `client/src/lib/errors.js` (e, per la
  sola dipendenza `pdfjs-dist`, `client/src/lib/preview.js`)
- `vite.engine.config.js` (come viene costruito il bundle del motore)
- `PLAN.md`: §1 (stato), §2 (mappa), §4 (anatomia di un'operazione), §5.8–5.9,
  §6 (abilitanti E1–E3), §18 (stato di avanzamento)
- `package.json`

I requisiti di prodotto sono in [`PRD.md`](PRD.md), fonte ufficiale. Questo
documento descrive il contratto tecnico che li realizza; `PLAN.md` è il piano
interno. Se PRD, PLAN e codice divergono sul comportamento attuale fa fede il
codice, e la divergenza è segnalata nel §13.

---

## 2. Processi e confini di fiducia

```mermaid
flowchart LR
  subgraph R["Renderer (Chromium, sandbox)"]
    UI["Vue app<br/>client/src"]
    BR["useBridge()<br/>window.pdfix o ponte inerte"]
    PV["preview.js<br/>pdfjs-dist (solo anteprima)"]
    UI --> BR
    UI --> PV
  end

  subgraph P["Preload (contextIsolation)"]
    PL["electron/preload.cjs<br/>contextBridge.exposeInMainWorld('pdfix')"]
  end

  subgraph M["Processo principale Electron"]
    IPC["electron/ipc/*<br/>ipcMain.handle"]
    REG["document-registry.js<br/>percorsi scelti o prodotti"]
    ACC["operation-access.js<br/>operazioni ammesse, file registrati"]
    LIB["electron/lib/*<br/>settings, pdf-files, menu, window, splash, web-security"]
    EC["engine-client.js<br/>fork() per richiesta"]
    CAT["core/catalog.js<br/>(solo metadati)"]
    IPC --> REG
    IPC --> ACC
    IPC --> LIB
    IPC --> EC
    IPC --> CAT
  end

  subgraph C["Processo figlio motore (ELECTRON_RUN_AS_NODE=1)"]
    CH["dist/engine/engine.cjs<br/>= core/child.js"]
    EN["core/engine.js<br/>validate + run/inspect<br/>errori: core/errors.js"]
    OP["core/operations/*"]
    PDF["core/pdf/*<br/>@cantoo/pdf-lib, @signpdf/*"]
    CH --> EN --> OP --> PDF
  end

  FS[("File system locale<br/>documenti, settings.json")]
  OS["Dialog nativi / shell.openExternal"]

  BR -- "window.pdfix.*" --> PL
  PL -- "ipcRenderer.invoke" --> IPC
  IPC -- "webContents.send<br/>pdf:progress, settings:changed, menu:action" --> PL
  EC -- "child.send({id, request, kind})" --> CH
  CH -- "process.send({id, progress} | {id, result})" --> EC
  LIB --> FS
  IPC --> OS
  OP --> FS
```

### Confini di fiducia

| Confine | Chi si fida di chi | Garanzie nel codice |
|---|---|---|
| Renderer → preload | Il renderer non è fidato. | `window.js`: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. Il preload espone un'API chiusa (`window.pdfix`), mai `ipcRenderer` (`preload.cjs`). Content-Security-Policy applicata come intestazione dal main (`web-security.js`, sotto). |
| Preload → main | Il main ri-valida tutto ciò che riceve. | `pdf-files.js`: ogni percorso di documento viene verificato leggendo i primi byte (firma `%PDF-`, JPEG, PNG), non solo l'estensione. Registro dei documenti (`document-registry.js`): il renderer ottiene byte (`files:bytes`, `viewer:open`/`viewer:read`), mostra file nella cartella (`files:reveal`) ed esegue operazioni (`pdf:run`, `pdf:inspect`) solo su percorsi scelti dall'utente o prodotti da un'operazione. Il visualizzatore legge per handle opaco, a intervalli limitati (`viewer-files.js`). `operation-access.js`: operazioni `hidden` rifiutate, funzionalità disattivate rifiutate. `settings:set` scarta `lastFolder` (`rendererPatch`). |
| Main → motore | Il motore non si fida della richiesta. | `engine.js` `validateRequest`/`resolveParams`: numero e tipo di file, leggibilità (`access R_OK`), parametri entro `min`/`max`, valori `choice` ammessi, destinazione scrivibile ed estensione coerente. `inspectRequest` applica gli stessi controlli sui file. `pdfa` arriva all'operazione solo se il descrittore lo prevede. |
| Motore → sistema | Il motore gira isolato dal main. | Un processo per richiesta, heap limitato da `--max-old-space-size`, timeout con `SIGTERM` + `SIGKILL` (§5). Un crash del figlio non tocca il main né l'interfaccia. |
| App → esterno | Nessun file esce dalla macchina. | Unici accessi esterni: `shell.openExternal` per `mailto:` (segnalazione bug), PayPal (donazioni), homepage GitHub (menu) e i link dei documenti (`viewer:open-external`: solo `http(s)`/`mailto:`, solo dopo conferma con l'URL completo, `external-links.js`), sempre nel browser o nel client di posta di sistema. La pagina non apre finestre né naviga altrove (`guardNavigation`). |

### Difese web (`electron/lib/web-security.js`)

- Content-Security-Policy installata da `installContentSecurityPolicy(session.defaultSession)`
  in `main.js` con `session.webRequest.onHeadersReceived`, solo per le pagine
  dell'applicazione (`file:` e, in sviluppo, l'origine di `PDFIX_DEV_SERVER_URL`).
  Sostituisce ogni altra intestazione CSP. Valore:
  `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`.
  `wasm-unsafe-eval` serve ai decodificatori WebAssembly di pdf.js; `eval` resta
  vietato. Vale anche per lo splash, che usa la stessa sessione.
- `guardNavigation(webContents)`: `will-navigate` bloccato salvo che verso
  l'indirizzo corrente (ricaricamento); `setWindowOpenHandler` risponde sempre
  `deny`. I link esterni passano solo dai canali dedicati (`app:report-bug`,
  `app:donate`, `viewer:open-external`) e dal menu.
- Verificata con pdf.js 6 nel pacchetto reale (spike V.0 del 2026-12-06,
  `studi/VIEWER.md` §14): build moderna con worker da Blob, cMaps, font
  standard e WebAssembly letti con XHR `file://` dentro l'asar, nessuna
  violazione. Nessuna voce aggiunta. La suite e2e fallisce se compare una
  violazione (`e2e/helpers.js`, `watchContentSecurityPolicy`).

Il processo principale non carica mai pdf-lib: importa `core/catalog.js` e
`core/errors.js`, che per costruzione non importano nulla (commenti
d'intestazione); da `errors.js` prende la busta d'errore del motore (§8.3). Lo splash (`splash.js`/`startup.js`)
è una pagina statica senza preload, con `sandbox: true`; tema, lingua e testo
le arrivano nella query (`splashPageQuery`) e li applica `electron/splash-page.js`.

---

## 3. API esposta dal preload (`window.pdfix`)

Definita in `electron/preload.cjs` con `contextBridge.exposeInMainWorld('pdfix', …)`.
Il renderer vi accede tramite `useBridge()` (`client/src/composables/useBridge.js`),
che fuori da Electron restituisce un **ponte inerte** con la stessa forma.

| Metodo | Firma | Canale | Ponte inerte (`useBridge.js`) |
|---|---|---|---|
| `chooseFiles` | `() => Promise<FileInfo[] \| EngineFailure>` | `files:choose` | `async () => []` |
| `describeDroppedFiles` | `(files: FileList \| File[]) => Promise<FileInfo[] \| EngineFailure>` — il preload invia per ogni `File` un oggetto `{path, name}`, con `path = webUtils.getPathForFile(file)` (stringa vuota per un `File` costruito da uno script) | `files:describe` | `async () => []` |
| `chooseFile` | `(accept?: string[]) => Promise<string \| null>` | `files:choose-one` | `async () => null` |
| `readFileBytes` | `(filePath: string) => Promise<Uint8Array \| EngineFailure>` — solo percorsi registrati | `files:bytes` | `async () => null` |
| `revealFile` | `(filePath: string) => Promise<{ok: true, path: string} \| EngineFailure>` — «Mostra nella cartella», solo percorsi registrati | `files:reveal` | `{ok:false, error: t('app.engineUnavailable')}` |
| `run` | `(request: RunRequest) => Promise<RunEnvelope>` | `pdf:run` | `{ok:false, error: t('app.engineUnavailable')}` |
| `inspect` | `(request: {operation, files}) => Promise<InspectEnvelope>` | `pdf:inspect` | come `run` |
| `diagnostics` | `() => Promise<RunEnvelope>` | `engine:diagnostics` | come `run` |
| `operations` | `() => Promise<OperationDescriptor[]>` | `catalog:operations` | `async () => []` |
| `onProgress` | `(listener: (p: Progress) => void) => () => void` (restituisce la funzione di disiscrizione) | `pdf:progress` (evento) | `() => () => {}` |
| `settings.get` | `() => Promise<SettingsSnapshot>` | `settings:get` | `async () => null` |
| `settings.set` | `(patch: Partial<Settings>) => Promise<SettingsSnapshot>` | `settings:set` | `async () => null` |
| `settings.reset` | `() => Promise<SettingsSnapshot>` | `settings:reset` | `async () => null` |
| `settings.onChange` | `(listener: (values: Settings) => void) => () => void` | `settings:changed` (evento) | `() => () => {}` |
| `info` | `() => Promise<AppInfo>` | `app:info` | oggetto fisso `{name:'PDFix', version:'0.0.0', author, license}` |
| `reportBug` | `() => Promise<{ok: true, url: string}>` | `app:report-bug` | `{ok:false}` |
| `donate` | `(amount?: 5 \| 10 \| 25 \| 50) => Promise<{ok: true, url: string} \| EngineFailure>` — l'URL lo costruisce il main | `app:donate` | `{ok:false}` |
| `appeal` | `() => Promise<AppealAnswer>` — invito mensile a donare, chiesto una volta dopo il montaggio | `app:appeal` | `{show:false, processed:{month:0, total:0}, upcoming:null, features:0}` |
| `onMenuAction` | `(listener: (action: string) => void) => () => void` | `menu:action` (evento) | `() => () => {}` |
| `viewer.open` | `(filePath: string) => Promise<{handle: string, size: number, name: string} \| EngineFailure>` — solo PDF registrati | `viewer:open` | `{ok:false, error: t('app.engineUnavailable')}` |
| `viewer.read` | `(handle: string, begin: number, end: number) => Promise<Uint8Array \| EngineFailure>` — `[begin, end)`, al massimo 4 MB | `viewer:read` | come `viewer.open` |
| `viewer.close` | `(handle: string) => Promise<boolean \| EngineFailure>` — `false` se già chiuso | `viewer:close` | `async () => false` |
| `viewer.openExternal` | `(url: string) => Promise<{ok: true, opened: boolean, url: string} \| EngineFailure>` | `viewer:open-external` | come `viewer.open` |
| `viewer.setPresence` | `(open: boolean) => Promise<boolean>` — il visualizzatore è aperto / chiuso in questa pagina | `viewer:presence` | `async () => false` |

Il messaggio del ponte inerte è la chiave i18n `app.engineUnavailable`
(`useBridge.js` usa `translate` di `useI18n.js`). `showAbout` e il canale
`app:about` non esistono più: la finestra «Informazioni» è il dialogo
`InfoDialog` del renderer, aperto anche dall'azione di menu `about`.

Tipi citati: `FileInfo`, `RunRequest`, `RunEnvelope`, `InspectEnvelope`,
`EngineFailure`, `Progress` nel §8; `Settings`, `SettingsSnapshot` nel §10; `AppInfo` e `AppealAnswer` nel §4.

---

## 4. Catalogo dei canali IPC

Tutti i canali sono registrati da `registerIpc()` (`electron/ipc/index.js`)
dentro `app.whenReady()`. Il contesto passato ai moduli contiene `getWindow`,
`settings`, `engine`, `documents` (registro dei documenti), `onChange` e
`whenWindowShown` (Promise risolta quando lo splash lascia il posto alla
finestra principale visibile; la usa `app:appeal`).
Direzione: R = renderer, M = main.

Conteggio (criterio unico, condiviso con
[`TRD.md` §3.4](TRD.md#34-contratti-ipc)). Un canale è un nome IPC distinto
che compare nel codice di `electron/`. La tabella ha 24 canali: 21
`ipcMain.handle`, 0 `ipcMain.on` e 3 eventi main → renderer (`pdf:progress`,
`settings:changed`, `menu:action`). Il preload li espone tutti e 24 (§3); i
cinque `viewer:*` sono del 2026-12-06 (Sprint 9A: V.2–V.3, più
`viewer:presence` di V.4), `files:reveal` del 2026-12-07 (Sprint 9B, V.12),
`app:appeal` del 2026-12-07 (invito mensile a donare, `studi/DONAZIONI.md`).
`catalog:all` e `app:about` sono stati rimossi il 2026-12-06. Il TRD li
elenca in meno righe perché raggruppa `settings:*` e `app:info` /
`app:report-bug` / `app:donate` / `app:appeal`.

| Canale | Direzione | Tipo | Payload | Risposta | Errori | Sorgente |
|---|---|---|---|---|---|---|
| `files:choose` | R → M | invoke | — | `FileInfo[]`; `[]` se annullato. I percorsi entrano nel registro dei documenti (solo se tutti validi). Con `rememberLastFolder` salva `lastFolder` (senza `settings:changed`). | `EngineFailure` (§8.3): `files.unsupported` (`path`), `files.invalidList`. Mai una Promise rifiutata. | `ipc/files.js` |
| `files:choose-one` | R → M | invoke | `accept?: string[]` (estensioni, con o senza punto) | `string` (percorso, registrato) o `null` | — | `ipc/files.js` |
| `files:bytes` | R → M | invoke | `filePath: string` | `Buffer` (arriva al renderer come `Uint8Array`), via `readPreviewBytes(filePath, documents)` | `EngineFailure`: `files.notAllowed` (`path`, percorso non registrato); `files.unsupported` (`path`); `preview.tooLarge` (`size`, `max` in MB). | `ipc/files.js`, `lib/pdf-files.js` |
| `files:reveal` | R → M | invoke | `filePath: string` | `{ok: true, path}` (percorso assoluto) dopo `shell.showItemInFolder(path)`: il gestore dei file si apre con il file selezionato. Lo usa «Mostra nella cartella» del banner di successo; per un'uscita a cartella il renderer passa il primo file prodotto. | `EngineFailure`: `files.notAllowed` (`path`: non stringa o non nel registro, quindi solo file scelti o prodotti da PDFix); `files.unreadable` (`path`: registrato ma sparito dal disco). | `ipc/files.js`, `lib/reveal.js` |
| `files:describe` | R → M | invoke | `{path: string, name: string}[]` | `FileInfo[]`; i percorsi entrano nel registro | `EngineFailure`: `files.invalidList`; `files.droppedUnsupported` (`name`: solo il nome del file). `droppedFilePath` usa solo `path`; il nome diventa percorso solo sotto test (`PDFIX_E2E_DROP_DIR`, per `basename`). | `ipc/files.js`, `lib/pdf-files.js` |
| `pdf:run` | R → M | invoke | `RunRequest` (§8) | `RunEnvelope`; `{ok:true, canceled:true}` se l'utente annulla il dialog. In caso di successo `outputs` (o `output`) entra nel registro e il contatore locale dell'invito (`donationAppeal`, §10.1) sale di uno, con l'orologio di `appealNow()`; un errore di scrittura del contatore non cambia l'esito. | `EngineFailure` con `code` anche per i rifiuti del main: `request.unknownOperation` (sconosciuta o `hidden`), `request.featureDisabled`, `files.notAllowed` (file in ingresso o parametro `file` non registrato), `files.wrongType`, `files.unsupported` / `files.invalidList` di `describeFiles`; `engine.*` dal client (§5); poi gli errori del motore (§8.3). | `ipc/pdf.js`, `lib/operation-access.js` |
| `pdf:progress` | M → R | send (evento) | `Progress` (§8) | — | — | `ipc/pdf.js` (`event.sender.send`) |
| `pdf:inspect` | R → M | invoke | `{operation: string, files: string[]}` | `InspectEnvelope` | Come `pdf:run` per operazione e file non registrati; poi errori del motore con `code`. | `ipc/pdf.js` |
| `engine:diagnostics` | R → M | invoke | — | `RunEnvelope` dell'operazione `diagnostics` | Busta `{ok:false, ...}` | `ipc/pdf.js` |
| `catalog:operations` | R → M | invoke | — | Descrittori non `hidden`, filtrati dalle funzionalità attive | — | `ipc/settings-channel.js` |
| `settings:get` | R → M | invoke | — | `SettingsSnapshot` | — | `ipc/settings-channel.js` |
| `settings:set` | R → M | invoke | `patch: object` (filtrato da `rendererPatch`: non oggetto → `{}`, `lastFolder` scartato) | `SettingsSnapshot` normalizzato | Valori non validi vengono normalizzati, non rifiutati. Errori di scrittura su disco → Promise rifiutata. | `ipc/settings-channel.js`, `lib/settings-schema.js` |
| `settings:reset` | R → M | invoke | — | `SettingsSnapshot` con valori predefiniti | come sopra | `ipc/settings-channel.js` |
| `settings:changed` | M → R | send (evento) | `Settings` (valori correnti) | — | — | `main.js` (callback `onChange` dopo `settings:set`/`reset`: ricostruisce il menu nella lingua scelta, applica zoom e colore di fondo della finestra, poi invia l'evento) |
| `app:info` | R → M | invoke | — | `AppInfo` | — | `ipc/app.js` |
| `app:report-bug` | R → M | invoke | — | `{ok:true, url}` (`mailto:` precompilato, apre il client di posta) | Rifiutata se `shell.openExternal` fallisce | `ipc/app.js`, `lib/bug-report.js` |
| `app:donate` | R → M | invoke | `amount?: number` (facoltativo) | `{ok:true, url}` dopo `shell.openExternal(url)`. Senza importo `url = DONATION_URL`; con 5, 10, 25 o 50 `url = DONATION_URL + '/' + amount + 'EUR'` (formato PayPal.Me con importo e valuta, `donationUrl()`). Il renderer non passa mai un indirizzo. | `EngineFailure` `request.invalidAmount` (`amount`) per qualunque altro valore (7, `'10'`, un URL…), senza aprire nulla; rifiutata se `shell.openExternal` fallisce | `ipc/app.js`, `lib/donation.js` |
| `app:appeal` | R → M | invoke | — | `AppealAnswer` `{show, processed: {month, total}, upcoming, features}`, dopo `whenWindowShown()`. Il main decide con `donationAppealDecision(lastMonth, now)` e, se serve, **registra il mese prima di rispondere** (`answerAppeal`). `processed.month` = elaborazioni riuscite del mese di calendario appena concluso, `processed.total` = da sempre; `upcoming` = `UPCOMING_FEATURE` (chiave `appeal.upcoming.<chiave>`); `features` = operazioni non `hidden` del catalogo. Sotto automazione `show` è sempre `false` e nulla si registra, salvo `PDFIX_E2E_APPEAL=1`; `PDFIX_E2E_NOW` (ISO) sostituisce l'orologio. | — | `ipc/app.js`, `lib/donation-appeal.js`, `lib/automation.js` |
| `viewer:open` | R → M | invoke | `filePath: string` | `{handle, size, name}`: `handle` è un UUID opaco legato alla pagina che chiama (`webContents.id`); il file resta aperto in lettura nel main. Al massimo 16 handle per pagina. | `EngineFailure`: `files.notAllowed` (`path`, non registrato); `files.unsupported` (`path`: non `.pdf` o primi byte diversi da `%PDF-`); `files.unreadable` (`path`); `viewer.tooManyOpen` (`max`). | `ipc/viewer.js`, `lib/viewer-files.js` |
| `viewer:read` | R → M | invoke | `handle: string, begin: number, end: number` | `Uint8Array` di `end − begin` byte (buffer proprio: il clone IPC non porta altri dati). Interi sicuri, `0 ≤ begin < end ≤ size`, `end − begin ≤ 4 MB` (`MAX_READ_BYTES`). | `viewer.unknownHandle` (handle ignoto, chiuso o di un'altra pagina); `viewer.invalidRange` (`begin`, `end`, `size`); `files.unreadable` (`path`: file accorciato dopo l'apertura). | `ipc/viewer.js`, `lib/viewer-files.js` |
| `viewer:close` | R → M | invoke | `handle: string` | `true`, o `false` se già chiuso / di un'altra pagina. Gli handle si chiudono anche quando la pagina viene distrutta o ricaricata (`releaseWithPage`: `destroyed`, `did-start-navigation` del frame principale fuori dallo stesso documento). | — | `ipc/viewer.js`, `lib/viewer-files.js` |
| `viewer:open-external` | R → M | invoke | `url: string` | `{ok: true, opened, url}`: `url` normalizzato; `opened` falso se l'utente annulla. Conferma con `dialog.showMessageBox` (titolo, avviso e URL completo; predefinito «Annulla»), poi `shell.openExternal`. Sotto automazione nessuna finestra: risponde `PDFIX_E2E_EXTERNAL_ANSWER` (`open`, altrimenti annulla). | `viewer.linkNotAllowed` (`url`, accorciato a 200 caratteri): schema diverso da `http:`/`https:`/`mailto:`, credenziali nell'URL (`https://a@b`), host mancante, oltre 4096 caratteri. Rifiutato prima di chiedere. | `ipc/viewer.js`, `lib/external-links.js` |
| `viewer:presence` | R → M | invoke | `open: boolean` (solo `true` vale aperto) | `true`. Il main tiene lo stato per pagina (`lib/viewer-presence.js`), lo azzera se la pagina naviga o viene distrutta e, a ogni cambiamento, ricostruisce il menu con `viewerOpen` (§4, `menu:action`). | — | `ipc/viewer.js`, `lib/viewer-presence.js`, `main.js` (`onViewerPresence`) |
| `menu:action` | M → R | send (evento) | `'about' \| 'settings' \| 'open-files' \| 'clear-files' \| 'zoom-in' \| 'zoom-out' \| 'zoom-reset'` | — | — | `lib/menu.js` + `lib/menu-template.js`. Menu installato su tutte le piattaforme; su Windows e Linux la barra è nascosta (`setMenuBarVisibility(false)` in `window.js`) e il menu serve per le scorciatoie (`CmdOrCtrl+Backspace`, zoom). Le tre azioni di zoom esistono solo con il visualizzatore aperto (`buildApplicationMenu({…, viewerOpen})`): le voci con id `zoom-reset`, `zoom-in`, `zoom-in-equal` (nascosta) e `zoom-out` passano dai ruoli di Chromium a voci `click` con gli stessi acceleratori (`ZOOM_ACCELERATORS`) e cambiano lo zoom del documento invece di quello dell'interfaccia. |

### Registro dei documenti e accesso alle operazioni

- `createDocumentRegistry()` (`lib/document-registry.js`): insieme di percorsi
  assoluti (`path.resolve`) con `allow(paths)` e `has(path)`. Lo alimentano solo
  il main: `files:choose`, `files:describe`, `files:choose-one` (anche sotto
  automazione) e i risultati riusciti di `pdf:run` (`outputs`, altrimenti
  `output`). Vive per la durata del processo, non è persistito.
- `requestedOperation(name, {isFeatureEnabled, automated})`
  (`lib/operation-access.js`): restituisce `{descriptor}` oppure
  `{failure: EngineFailure}`. Operazione sconosciuta o `hidden` →
  `request.unknownOperation` (`name`), salvo `diagnostics` quando
  `isAutomated()` è vero (test e2e); `optional` disattivata →
  `request.featureDisabled` (`operation`). In produzione la diagnostica passa
  da `engine:diagnostics`.
- `unregisteredPath(descriptor, files, params, documents)`: primo percorso fra
  i file in ingresso e i valori dei parametri `type: 'file'` non presente nel
  registro, o `null`. `pdf:inspect` controlla solo i file in ingresso.

Tipi:

```ts
type FileInfo = { path: string; name: string; size: number; kind: 'pdf' | 'immagine' }

type AppInfo = {
  name: 'PDFix'; version: string; author: string; license: 'AGPL-3.0-or-later';
  contact: string; electron: string; chrome: string; node: string;
  platform: string            // `${process.platform} ${process.arch} (${os.release()})`
}

// Risposta di `app:appeal` (invito mensile a donare, studi/DONAZIONI.md).
type AppealAnswer = {
  show: boolean               // mostrare l'invito adesso (mese nuovo, non primo avvio)
  processed: { month: number; total: number } // elaborazioni riuscite: mese appena concluso, da sempre
  upcoming: string            // chiave `appeal.upcoming.<upcoming>` (UPCOMING_FEATURE, oggi 'ocr')
  features: number            // operazioni non `hidden` del catalogo
}
```

### Sequenza di `pdf:run`

```mermaid
sequenceDiagram
  participant R as Renderer
  participant M as Main (ipc/pdf.js)
  participant D as Dialog nativo
  participant C as Figlio (engine.cjs)
  R->>M: invoke pdf:run {operation, files, pdfa, params}
  M->>M: requestedOperation: sconosciuta, hidden o disattivata → {ok:false}
  M->>M: unregisteredPath: file o parametro file non registrato → {ok:false}
  M->>M: describeFiles(files) + estensioni accettate
  M->>D: showSaveDialog / showOpenDialog(openDirectory)
  D-->>M: percorso o annullamento
  alt annullato
    M-->>R: {ok:true, canceled:true}
  else
    M->>M: settings.set({lastFolder}) se rememberLastFolder
    M->>C: fork + send {id:1, request, kind:'run'}
    loop durante l'elaborazione
      C-->>M: {id, progress}
      M-->>R: send pdf:progress
    end
    C-->>M: {id, result}
    M->>C: SIGTERM (SIGKILL dopo 2 s)
    M->>M: se ok, documents.allow(outputs ?? output)
    M-->>R: result (RunEnvelope)
  end
```

Sotto test e2e i dialog nativi sono sostituiti da variabili d'ambiente
(`lib/automation.js`): `PDFIX_E2E_FIXTURES` (apri file, separati da
`path.delimiter`), `PDFIX_E2E_OUTPUT` (salva con nome), `PDFIX_E2E_OUTPUT_DIR`
(cartella), `PDFIX_E2E_PARAM_FILE` (file di parametro), `PDFIX_E2E_DROP_DIR`
(risoluzione dei file trascinati senza percorso, per `basename`),
`PDFIX_USER_DATA` (cartella dati), `PDFIX_SPLASH_MS` (durata splash). I file
restituiti dalle fixture entrano nel registro come quelli scelti nei dialog.
`isAutomated()` è vero se è impostata almeno una fra `PDFIX_E2E_FIXTURES`,
`PDFIX_E2E_OUTPUT`, `PDFIX_USER_DATA`.

---

## 5. Protocollo main ↔ processo figlio

Client: `electron/lib/engine-client.js`. Figlio: `core/child.js`, costruito in
`dist/engine/engine.cjs` da `vite.engine.config.js` (CommonJS, tutte le
dipendenze incluse, caricabile da dentro l'archivio asar).

### Avvio

```js
fork(engineEntry, [], {
  execArgv: [`--max-old-space-size=${memoryLimitMb()}`],
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
})
```

Lo stdout del figlio è `ignore`: non viene letto, e in `pipe` un figlio che
scrivesse molto si bloccherebbe a buffer pieno. Lo stderr resta in `pipe` per
riconoscere l'esaurimento della memoria.

- **Un processo per richiesta** (`run` e `inspect`). Nessun processo persistente,
  nessun pool: limite di memoria e timeout letti dalle preferenze a ogni
  richiesta hanno effetto immediato.
- `child.js` lancia un errore se non è avviato con `fork()` (`process.send` assente).

### Messaggi

| Direzione | Forma | Note |
|---|---|---|
| figlio → main | `{ ready: true, pid }` | Inviato all'avvio. **Ignorato** dal client (non ha `progress` né `result`). |
| main → figlio | `{ id: 1, request, kind }` | `kind`: `'run'` (predefinito) o `'inspect'`. L'`id` è sempre `1`: ogni figlio serve una sola richiesta. |
| figlio → main | `{ id, progress }` | Solo con `kind: 'run'`; inoltrato come `pdf:progress`. |
| figlio → main | `{ id, result }` | `result` è la busta di `runRequest` o `inspectRequest`. Chiude la richiesta. |

Il client non confronta l'`id` della risposta: distingue i messaggi solo per la
presenza di `progress` o `result`.

### Timeout, memoria, crash

| Evento | Comportamento | Messaggio restituito |
|---|---|---|
| Risultato ricevuto | `finish()`: cancella il timer, `SIGTERM` al figlio, `SIGKILL` dopo `KILL_GRACE_MS = 2000` se ancora vivo. | la busta del motore (con `code`, §8.3) |
| Timeout (`processTimeoutSec × 1000`, default 600 s, 30–7200 s) | stessa terminazione | `engine.timeout` (`seconds`) |
| Chiusura (`close`, dopo lo stderr) con stderr che contiene `heap out of memory` o `Allocation failed` | — | `engine.outOfMemory` (`limit` in MB) |
| Altra uscita anomala prima del risultato | — | `internal` con l'ultima riga di stderr che nomina un `…Error`, oppure `engine.crashed` (`exit`: codice o segnale) |
| `fork` fallisce (evento `error`) | — | `engine.startFailed` |
| Chiusura app (`before-quit`) | `engine.dispose()` termina tutti i figli attivi. | — |

Le buste prodotte dal client hanno la forma del motore,
`{ok:false, code, params, error}` (`failure` di `core/errors.js`): l'interfaccia
le traduce come le altre (§8.3).

**Riavvio**: non esiste un meccanismo di riavvio, perché non esiste un processo
da riavviare: la richiesta successiva crea un figlio nuovo. Una richiesta
fallita non viene ripetuta automaticamente.

**Limite di memoria** (`settings-schema.js`): se `memoryLimitAuto` è vero,
`automaticMemoryLimitMb()` = metà della RAM fisica, limitata fra 1024 e 16384 MB
e arrotondata a multipli di 256 MB (mai sotto 512); altrimenti `memoryLimitMb`
(512–65536 MB). L'operazione `diagnostics` restituisce `heapLimitMb` letto da
V8 nel figlio: è il limite realmente applicato.

---

## 6. Schema dei descrittori del catalogo

Fonte: `core/catalog.js` (typedef `OperationDescriptor`, `OperationParam` e
helper). Il catalogo è **l'unica fonte di verità** sui metadati: ogni modulo in
`core/operations/` fa `...operationDescriptor('<name>')` e aggiunge `run` (e
facoltativamente `inspect`).

### 6.1 Descrittore di operazione

| Campo | Tipo | Obbl. | Default effettivo | Uso |
|---|---|---|---|---|
| `name` | `string` | sì | — | Identificatore nelle richieste e nel registro. |
| `label` | `string` | sì | — | Etichetta italiana di riserva (l'interfaccia usa `operations.<name>.label` dell'i18n). |
| `group` | `string` | no | ultimo gruppo (`sicurezza`) via `groupOf()` | Uno fra `documento`, `pagine`, `impaginazione`, `contenuto`, `moduli`, `sicurezza` (`OPERATION_GROUPS`). |
| `description` | `string` | sì | — | Testo esteso (preferenze). |
| `minFiles` | `number` | sì | — | Minimo di file. Se `0`, `validateRequest` salta i controlli su file e destinazione. |
| `maxFiles` | `number \| null` | sì | — | `null` = illimitato (`maxFilesOf` → `Infinity`). |
| `supportsPdfA` | `boolean` | sì | — | L'operazione può produrre PDF/A: solo allora `runRequest` le inoltra la scelta `pdfa` della richiesta. Vero per `merge`, `convert`, `attach`. Usato anche da `defaultOutputPath` per `merge`. |
| `forcesPdfA` | `boolean` | sì | — | L'uscita è sempre PDF/A (implica `supportsPdfA`); main e motore forzano `pdfa = true`. Vero per `convert`, `attach`. |
| `defaultFileName` | `string` | no | — | Nome proposto nel dialog di salvataggio. |
| `inputExtensions` | `string[]` | no | `['.pdf']` (`DEFAULT_INPUT_EXTENSIONS`) | Estensioni ammesse in ingresso (`inputExtensionsOf`). |
| `outputMode` | `'file' \| 'directory'` | no | `'file'` | `'directory'`: il main chiede una cartella e il motore passa `outputDir` a `run`. |
| `outputExtensions` | `string[]` | no | `['.pdf']` (`DEFAULT_OUTPUT_EXTENSIONS`) | Estensioni ammesse per il file prodotto; guidano filtro del dialog ed estensione aggiunta d'ufficio. |
| `inspect` | `boolean` | no | `false` | I parametri dipendono dal documento: il modulo esporta `inspect({files})`, raggiungibile via `pdf:inspect`. `registry.describe()` restituisce `inspect: true` al posto della funzione. |
| `params` | `OperationParam[]` | no | `[]` | Parametri chiesti prima dell'esecuzione. |
| `hidden` | `boolean` | no | `false` | Escluso da `catalog:operations` e da `registry.describe()`; il main rifiuta l'operazione in `pdf:run`/`pdf:inspect` (eccezione: `diagnostics` sotto automazione). Il motore, usato da script o test, la esegue ancora. |
| `optional` | `boolean` | no | `false` | Disattivabile dalle preferenze; compare in `OPTIONAL_OPERATIONS` e nella chiave `features` delle preferenze. |

### 6.2 Parametro

| Campo | Tipo | Valido per | Semantica (verificata in `resolveParams`) |
|---|---|---|---|
| `key` | `string` | tutti | Chiave in `request.params`. |
| `type` | `'text' \| 'textarea' \| 'password' \| 'number' \| 'choice' \| 'boolean' \| 'file' \| 'placement'` | tutti | Vedi sotto. |
| `label` | `string` | tutti | Etichetta italiana di riserva; nei messaggi d'errore viaggia come `paramLabel` accanto a `param` (= `key`), che l'interfaccia traduce. |
| `help`, `placeholder` | `string` | tutti | Solo interfaccia. |
| `default` | `any` | tutti | Valore iniziale (`defaultParams`). |
| `required` | `boolean` | `text`/`textarea`/`password`, `file` | Testo vuoto (dopo `trim`) → errore. |
| `min`, `max` | `number` | `number` | Fuori intervallo → errore (non viene riportato nei limiti). |
| `step` | `number` | `number` | Solo interfaccia. |
| `options` | `{value, label}[]` | `choice` | Valore non in elenco → errore. |
| `accept` | `string[]` | `file` | Estensione (minuscola) non in elenco → errore. Vuoto/assente = qualunque. |
| `visibleWhen` | `{key, equals}` | tutti | Se la condizione è falsa il parametro **non viene validato** (`isParamVisible`). |

Normalizzazione per tipo:

| `type` | Valore risultante | Codici d'errore (§8.3) |
|---|---|---|
| `number` | `Number(value)` | `param.notNumber` · `param.belowMin` (`min`) · `param.aboveMax` (`max`) |
| `choice` | invariato | `param.notAllowed` |
| `boolean` | `Boolean(value)` | — |
| `placement` | `{page, x, y, width}` via `normalizePlacement`: `page` intero ≥ 1; `x`,`y` in [0,1]; `width` in [0.01,1] (riportati nei limiti, fallback dal `default`) | `param.invalidPlacement` · `param.invalidPlacementPage` |
| `file` | percorso `trim`mato o `''` | `param.fileRequired` · `param.fileWrongType` (`extensions`) · in `validateRequest`: `files.unreadable` (`path`) |
| `text`/`textarea`/`password` (e ogni altro) | `String(value)` (`''` se nullo) | `param.required` |

Ogni errore di parametro porta in `params` `operation`, `operationLabel`,
`param` (la `key`) e `paramLabel`.

I parametri non dichiarati (per esempio quelli `campo:<nome>` prodotti da
`inspect`) **passano invariati**: `resolveParams` parte da
`{...defaultParams(descriptor), ...provided}` e valida solo le chiavi del
descrittore.

### 6.3 Forma JSON-schema-like

```json
{
  "$id": "OperationDescriptor",
  "type": "object",
  "required": ["name", "label", "description", "minFiles", "maxFiles", "supportsPdfA", "forcesPdfA"],
  "properties": {
    "name":             { "type": "string" },
    "label":            { "type": "string" },
    "group":            { "enum": ["documento", "pagine", "impaginazione", "contenuto", "moduli", "sicurezza"] },
    "description":      { "type": "string" },
    "minFiles":         { "type": "integer", "minimum": 0 },
    "maxFiles":         { "type": ["integer", "null"], "minimum": 0 },
    "supportsPdfA":     { "type": "boolean" },
    "forcesPdfA":       { "type": "boolean" },
    "defaultFileName":  { "type": "string" },
    "inputExtensions":  { "type": "array", "items": { "type": "string", "pattern": "^\\.[a-z0-9]+$" }, "default": [".pdf"] },
    "outputMode":       { "enum": ["file", "directory"], "default": "file" },
    "outputExtensions": { "type": "array", "items": { "type": "string", "pattern": "^\\.[a-z0-9]+$" }, "default": [".pdf"] },
    "inspect":          { "type": "boolean", "default": false },
    "hidden":           { "type": "boolean", "default": false },
    "optional":         { "type": "boolean", "default": false },
    "params":           { "type": "array", "items": { "$ref": "OperationParam" }, "default": [] }
  }
}
```

```json
{
  "$id": "OperationParam",
  "type": "object",
  "required": ["key", "type", "label", "default"],
  "properties": {
    "key":         { "type": "string" },
    "type":        { "enum": ["text", "textarea", "password", "number", "choice", "boolean", "file", "placement"] },
    "label":       { "type": "string" },
    "help":        { "type": "string" },
    "placeholder": { "type": "string" },
    "default":     {},
    "required":    { "type": "boolean" },
    "min":         { "type": "number" },
    "max":         { "type": "number" },
    "step":        { "type": "number" },
    "options":     { "type": "array", "items": { "type": "object", "required": ["value", "label"],
                     "properties": { "value": {}, "label": { "type": "string" } } } },
    "accept":      { "type": "array", "items": { "type": "string" } },
    "visibleWhen": { "type": "object", "required": ["key", "equals"],
                     "properties": { "key": { "type": "string" }, "equals": {} } }
  },
  "allOf": [
    { "if": { "properties": { "type": { "const": "choice" } } }, "then": { "required": ["options"] } },
    { "if": { "properties": { "type": { "const": "placement" } } },
      "then": { "properties": { "default": { "type": "object",
        "properties": { "page": { "type": "integer", "minimum": 1 },
                        "x": { "type": "number", "minimum": 0, "maximum": 1 },
                        "y": { "type": "number", "minimum": 0, "maximum": 1 },
                        "width": { "type": "number", "minimum": 0.01, "maximum": 1 } } } } } }
  ]
}
```

Helper esportati da `catalog.js`: `operationDescriptor(name)` (lancia un
`Error` semplice `Operazione non valida: <name>`, senza codice: il catalogo non
importa `core/errors.js`), `maxFilesOf`, `inputExtensionsOf`,
`outputExtensionsOf`, `outputModeOf`, `defaultParams`, `isParamVisible`,
`groupOf`; costanti `OPERATIONS`, `OPTIONAL_OPERATIONS`, `OPERATION_GROUPS`,
`IMAGE_EXTENSIONS = ['.jpg','.jpeg','.png']`, `DEFAULT_INPUT_EXTENSIONS`,
`DEFAULT_OUTPUT_EXTENSIONS`.

---

## 7. Operazioni

Il catalogo contiene **28 descrittori**: 26 visibili, più `sign` (`hidden: true`,
non `optional`) e `diagnostics` (`hidden: true`, `optional: false`). Tutte le
26 visibili sono `optional: true`. Sul conteggio «27» di `PLAN.md` vedi §13.

Legenda colonne: **In** = estensioni e numero di file; **Out** = modo e
estensione; **Modulo** = `core/operations/<file>`; **Dipendenze** = helper
`core/pdf/*` e librerie importate dal modulo. «Pagine» indica il parametro
comune `pagesParam` (`text`, `required`, sintassi `1-3,7,10-`).

### 7.1 Tabella riassuntiva

| # | `name` | Gruppo | In | Out | PDF/A | Modulo | Dipendenze |
|---|---|---|---|---|---|---|---|
| 1 | `merge` | documento | `.pdf` × 2…∞ | file `.pdf` | supporta | `merge.js` | `document` (`appendPages`, `createDocument`, `saveDocument`), `pdfa` (`savePdfA`) |
| 2 | `convert` | documento | `.pdf` × 1 | file `.pdf` | forza (1b) | `convert.js` | `document` (`appendPages`, `createDocument`), `pdfa` (`savePdfA`) |
| 3 | `extract` | pagine | `.pdf` × 1 | file `.pdf` | no | `extract.js` | `document` (`documentFromPages`), `pages` |
| 4 | `remove` | pagine | `.pdf` × 1 | file `.pdf` | no | `remove.js` | `document` (`documentFromPages`), `pages` (`complementOf`) |
| 5 | `rotate` | pagine | `.pdf` × 1 | file `.pdf` | no | `rotate.js` | `document`, `pages`, `layout` (`quarterTurn`), pdf-lib `degrees` |
| 6 | `split` | documento | `.pdf` × 1 | cartella | no | `split.js` | `document` (`writeParts`), `pages` (`splitGroups`) |
| 7 | `nup` | impaginazione | `.pdf` × 1 | file `.pdf` | no | `nup.js` | `document`, `imposition` (`imposePages`), `layout` (`PT_PER_MM`) |
| 8 | `booklet` | impaginazione | `.pdf` × 1 | file `.pdf` | no | `booklet.js` | `document`, `imposition` (`imposePages`), `layout` (`bookletOrder`, `PT_PER_MM`) |
| 9 | `resize` | pagine | `.pdf` × 1 | file `.pdf` | no | `resize.js` | `document`, `imposition` (`drawInCell`), `layout` (`PAGE_SIZES`, `visualSize`, `insetCell`), pdf-lib `PDFDocument` |
| 10 | `crop` | pagine | `.pdf` × 1 | file `.pdf` | no | `crop.js` | `document`, `layout` (`PT_PER_MM`), `pages` |
| 11 | `images` | documento | `.jpg .jpeg .png` × 1…∞ | file `.pdf` | no | `images.js` | `document` (`createDocument`), `core/pdf/images.js` (`detectImageFormat`, `embedImage`, `fitInside`), `layout` (`PAGE_SIZES`, `PT_PER_MM`) |
| 12 | `watermark` | contenuto | `.pdf` × 1 | file `.pdf` | no | `watermark.js` | `document`, `text` (`isStandardFontText`), pdf-lib (`StandardFonts.HelveticaBold`) |
| 13 | `stamp` | contenuto | `.pdf` × 1 | file `.pdf` | no | `stamp.js` | `document`, `pages`, `core/pdf/images.js` (`readImageFile`, `embedImage`), `layout` (`edgePosition`) |
| 14 | `signature` | contenuto | `.pdf` × 1 | file `.pdf` | no | `signature.js` | `document`, `core/pdf/images.js` (`readImageFile`, `embedImage`), `layout` (`quarterTurn`), pdf-lib `degrees` |
| 15 | `bates` | contenuto | `.pdf` × 1…∞ | cartella | no | `bates.js` | `document`, `text` (`drawEdgeLabel`, `isStandardFontText`), pdf-lib `StandardFonts` |
| 16 | `formfields` | moduli | `.pdf` × 1 | file **`.json`** | no | `formfields.js` | `document` (`loadDocument`), `forms` |
| 17 | `formfill` | moduli | `.pdf` × 1 | file `.pdf` | no | `formfill.js` (**`inspect`**) | `document`, `forms` |
| 18 | `formflatten` | moduli | `.pdf` × 1 | file `.pdf` | no | `formflatten.js` | `document`, `forms` |
| 19 | `numbering` | contenuto | `.pdf` × 1 | file `.pdf` | no | `numbering.js` | `document`, `pages` (`formatPageLabel`), `text` (`drawEdgeLabel`), pdf-lib `StandardFonts` |
| 20 | `attach` | contenuto | `.pdf` × 1 | file `.pdf` | forza (3b) | `attach.js` | `document`, `pdfa` (`savePdfA`), pdf-lib `AFRelationship` |
| 21 | `bookmarks` | contenuto | `.pdf` × 1 | file `.pdf` | no | `bookmarks.js` | `document`, `outline` |
| 22 | `splitbookmarks` | documento | `.pdf` × 1 | cartella | no | `splitbookmarks.js` | `document` (`writeParts`), `outline` |
| 23 | `metadata` | contenuto | `.pdf` × 1 | file `.pdf` | no | `metadata.js` | `document` |
| 24 | `protect` | sicurezza | `.pdf` × 1 | file `.pdf` | no | `protect.js` | `document` (`PDFDocument.encrypt` di `@cantoo/pdf-lib`) |
| 25 | `unprotect` | sicurezza | `.pdf` × 1 | file `.pdf` | no | `unprotect.js` | `document` (`loadDocument(…, {password})`) |
| 26 | `sign` *(hidden)* | sicurezza | `.pdf` × 1 | file `.pdf` | no | `sign.js` | `document` (`serializeDocument`), `@signpdf/placeholder-plain`, `@signpdf/signer-p12`, `@signpdf/signpdf` |
| 27 | `optimize` | documento | `.pdf` × 1 | file `.pdf` | no | `optimize.js` | `document` (`saveDocument(…, {objectStreams:true})`) |
| 28 | `diagnostics` *(hidden)* | — (`groupOf` → `sicurezza`) | nessun file (0…0) | nessun file | no | `diagnostics.js` | `node:v8`, `node:os` |

### 7.2 Parametri

Formato: `key` · tipo · default · vincoli. Le operazioni senza riga non hanno
parametri (`merge`, `convert`, `formfields`, `formflatten`, `splitbookmarks`,
`diagnostics`).

| `name` | Parametri |
|---|---|
| `extract` | `pages` · text · `'1'` · required |
| `remove` | `pages` · text · `'1'` · required (etichetta «Pagine da eliminare») |
| `rotate` | `pages` · text · `'1-'` · required — `angle` · choice · `90` · {90, 180, 270} |
| `split` | `mode` · choice · `'pagina'` · {pagina, intervalli} — `ranges` · text · `''` · visibile se `mode = intervalli` |
| `nup` | `perFoglio` · choice · `2` · {2, 4} — `marginMm` · number · `5` · 0–30 — `cornice` · boolean · `false` |
| `booklet` | `marginMm` · number · `5` · 0–30 |
| `resize` | `formato` · choice · `'a4'` · {a4, a4-orizzontale, a5, a3, letter, prima} — `marginMm` · number · `0` · 0–30 — `ingrandisci` · boolean · `true` |
| `crop` | `pages` · text · `'1-'` · required — `topMm`, `rightMm`, `bottomMm`, `leftMm` · number · `0` · 0–100 |
| `images` | `pageSize` · choice · `'immagine'` · {immagine, a4, a4-orizzontale} — `marginMm` · number · `0` · 0–50, visibile se `pageSize = a4` |
| `watermark` | `text` · text · `'RISERVATO'` · required, solo Latin-1 — `size` · number · `48` · 8–200 — `opacity` · number · `20` · 5–100 — `angle` · number · `45` · −90–90 |
| `stamp` | `image` · file · `''` · required, accept `.png .jpg .jpeg` — `pages` · text · `'1-'` · required — `posizione` · choice · `'centro'` · {centro, basso-sinistra, basso-destra, alto-sinistra, alto-destra} — `scala` · number · `30` · 5–100 — `opacity` · number · `30` · 5–100 |
| `signature` | `image` · file · `''` · required, accept `.png .jpg .jpeg` — `placement` · placement · `{page:1, x:0.55, y:0.78, width:0.3}` · frazioni della pagina vista, origine in alto a sinistra — `opacity` · number · `100` · 10–100 |
| `bates` | `prefix` · text · `''` · solo Latin-1 — `suffix` · text · `''` · solo Latin-1 — `start` · number · `1` · 0–1 000 000 — `digits` · number · `6` · 1–12 — `position` · choice · `'basso-destra'` · {basso,alto}×{sinistra,centro,destra} — `size` · number · `9` · 6–48 |
| `formfill` | `appiattisci` · boolean · `false` — più i parametri dinamici `campo:<nomeCampo>` restituiti da `inspect` (text / boolean / choice con opzione vuota `''`) |
| `numbering` | `position` · choice · `'basso-centro'` · {basso,alto}×{sinistra,centro,destra} — `format` · choice · `'n'` · {n, n-di-tot} — `start` · number · `1` · 0–10 000 — `size` · number · `10` · 6–48 |
| `attach` | `file` · file · `''` · required, qualunque estensione — `relazione` · choice · `'Data'` · {Data, Source, Supplement, Alternative} — `descrizione` · text · `''` |
| `bookmarks` | `voci` · textarea · `''` · required, una riga `N: Titolo` per voce — `apri` · boolean · `true` |
| `metadata` | `title`, `author`, `subject`, `keywords` · text · `''` (keywords separate da virgola) |
| `protect` | `userPassword` · password · `''` · required — `ownerPassword` · password · `''` (vuota = userPassword) — `stampa` · choice · `'highResolution'` · {highResolution, lowResolution, no} — `copia`, `modifica`, `annotazioni` · boolean · `false` — `moduli` · boolean · `true` |
| `unprotect` | `password` · password · `''` · required |
| `sign` | `certificato` · file · `''` · required, accept `.p12 .pfx` — `passphrase` · password · `''` — `nome`, `motivo`, `luogo`, `contatto` · text · `''` |
| `optimize` | `stripMetadata` · boolean · `false` |

### 7.3 Campi specifici del risultato

Tutte le operazioni che scrivono restituiscono `output`, `pages`, `bytes`,
`pdfa`, `sources` (§8). Campi aggiuntivi, per modulo:

| `name` | Campi extra |
|---|---|
| `remove` | `removed` |
| `rotate` | `angle` (normalizzato 0/90/180/270); `pages` = pagine ruotate |
| `split`, `splitbookmarks` | `outputs: string[]`, `parts`; `output` = cartella (forma comune prodotta da `writeParts`) |
| `bates` | `outputs: string[]` (`<nome>_bates.pdf`), `parts`, `lastNumber`; `output` = cartella |

Contratto delle operazioni a cartella (`outputMode: 'directory'`), uguale per
`split`, `splitbookmarks` e `bates`: `output` è la cartella, `outputs` i file
prodotti in ordine, `parts` quanti sono.
| `nup`, `booklet` | `sourcePages`; `pages` = fogli prodotti |
| `crop` | `cropped` |
| `stamp` | `stamped` |
| `signature` | `signedPage` |
| `formfields` | `fields` (numero di campi); file JSON `{documento, pagine, campi:[{name,type,value,options?}]}` |
| `formfill` | `filled`, `flattened` |
| `formflatten` | `flattened` (numero di campi) |
| `attach` | `attachment`, `attachmentBytes`, `pdfaPart: 3` |
| `bookmarks` | `bookmarks` (voci scritte) |
| `protect` | `encrypted: true` |
| `unprotect` | `encrypted: false` |
| `sign` | `signed: true` |
| `optimize` | `originalBytes`, `savedBytes` |
| `diagnostics` | **solo** `heapLimitMb`, `heapUsedMb`, `totalMemoryMb`, `freeMemoryMb`, `execArgv`, `versions: {node, v8}` |

---

## 8. Request, result ed errori del motore

### 8.1 Tipi

```ts
// renderer → main (pdf:run)
type RunRequest = {
  operation: string
  files: string[]
  pdfa?: boolean            // forzato a true con forcesPdfA, ignorato senza supportsPdfA
  params?: Record<string, unknown>
}

type EngineFailure = {
  ok: false
  code: string              // chiave di ERROR_MESSAGES (§8.3); 'internal' se l'errore non ha codice
  params: Record<string, unknown>
  error: string             // messaggio italiano di riserva
}

// main → motore (aggiunti da ipc/pdf.js dopo il dialog)
type EngineRunRequest = RunRequest & { output?: string; outputDir?: string }

type Progress = { index: number; total: number; file: string; pages: number }

type RunEnvelope =
  | { ok: true; canceled: true }                                    // solo da ipc/pdf.js
  | { ok: true; operation: string; output?: string; outputs?: string[]; parts?: number;
      pages?: number; bytes?: number; pdfa?: boolean; sources?: number; [extra: string]: unknown }
  | EngineFailure                                                   // anche i rifiuti del main

type InspectEnvelope = { ok: true; params: OperationParam[] } | EngineFailure
```

Contratto di `run` di un modulo (`engine.js` → `operation.run`):
`({ files, output, outputDir, pdfa, params, onProgress }) => Promise<object>`.
Contratto di `inspect`: `({ files }) => Promise<OperationParam[]>`.

### 8.2 Pipeline del motore (`core/engine.js`)

1. `registry.get(operation)` → `request.unknownOperation`.
2. `validateRequest`: `checkFileCount` (elenco valido, `minFiles`/`maxFiles`),
   `resolveParams` (§6.2), leggibilità dei parametri `file` visibili, poi, se
   `minFiles > 0`, `checkInputFiles` (estensioni e leggibilità dei file in
   ingresso) e `checkDestination` (cartella scrivibile o estensione d'uscita
   ammessa); con uscita a file, `output` non deve coincidere con un file in
   ingresso né con un parametro `file` (`output.overwritesInput`).
3. `operation.run(...)`; `pdfa` = `forcesPdfA || (supportsPdfA && request.pdfa)`.
4. Successo → `{ok: true, operation, ...result}`; qualunque eccezione →
   `failure(error)` (`core/errors.js`): un `EngineError` diventa
   `{ok:false, code, params, error}`; un errore senza codice (libreria, difetto)
   diventa `code: 'internal'` con il suo testo in `error`. Gli errori non
   attraversano mai il confine di processo come eccezioni.

`inspectRequest` applica gli stessi controlli di `runRequest` sui file
(`checkFileCount` e `checkInputFiles`: numero, estensioni, leggibilità), dopo
aver verificato che l'operazione esista e abbia `inspect`
(`request.notInspectable`). Gli errori passano da
`failure(error, 'request.inspectFailed')`: il codice di riserva vale solo per un
errore senza testo.

Il registro (`createRegistry`) rifiuta operazioni senza `name`/`run`
(`Operazione non valida: servono "name" e "run".`) o duplicate
(`Operazione già registrata: <name>`): sono errori di programmazione, lanciati
come `Error` semplici al caricamento del modulo.

Un test del motore (`test/engine.test.mjs`, «ogni operazione del catalogo è
eseguita da almeno un test del motore») fallisce se un'operazione del catalogo
non compare in nessun test.

### 8.3 Errori

Il motore risponde con codici stabili (`core/errors.js`). Un errore lanciato di
proposito è un `EngineError(code, params)`; il suo messaggio italiano è
composto da `formatErrorMessage(code, params)` sul modello di
`ERROR_MESSAGES[code]`. La busta che attraversa il confine di processo è
`{ok:false, code, params, error}` (`failure`, tipo `EngineFailure` del §8.1). Il file non importa nulla, e `catalog.js` non dipende da lui.

Il processo principale usa la stessa busta per i propri rifiuti (§4, §5):
importa `core/errors.js`, che per questo è in `build.files` accanto a
`core/catalog.js`; `verify:packaging` (`unpackagedMainModules`) segnala ogni
modulo fuori da `electron/` importato dal main e non elencato.

Segnaposto: `{nome}` è sostituito da `params.nome`; un elenco diventa una lista
separata da virgole. `{operation}` e `{param}` sono speciali: nei parametri
viaggiano il nome tecnico (`operation`, `param`) e l'etichetta italiana del
catalogo (`operationLabel`, `paramLabel`), usata dal motore e come riserva.

Traduzione nel renderer: `engineErrorMessage(result, t, fallback)`
(`client/src/lib/errors.js`) cerca la chiave `errors.<code>` nel dizionario
della lingua corrente e ne riempie i segnaposto; `{operation}` diventa
`operations.<name>.label`, `{param}` diventa `params.<operation>.<param>.label`
o `params.<param>.label`, con l'etichetta del catalogo come riserva. Senza
`code`, con `code: 'internal'` o senza traduzione, mostra `error` così com'è;
senza nemmeno `error`, il testo di riserva (`errors.generic`,
`errors.diagnostics`, `errors.chosen`, `errors.dropped`, `placer.failed`).
I canali dei file rispondono l'elenco, i byte o la busta: `isFailure(result)`
(`result.ok === false`) li distingue. I modelli italiani di `ERROR_MESSAGES` e le voci
`errors.*` del dizionario italiano devono coincidere, e quelli inglesi avere
gli stessi segnaposto: lo verifica `client/tests/errors.test.js`.

Conteggi: 69 codici in `ERROR_MESSAGES` (compreso `internal`); 72 chiavi
`errors.*` per lingua (i 68 codici diversi da `internal`, più
`errors.generic`, `errors.diagnostics`, `errors.chosen`, `errors.dropped`
dell'interfaccia).

#### Codici del motore e del processo principale

| Prefisso | Codici (parametri) | Sorgente |
|---|---|---|
| — | `internal` (errore senza codice: il testo originale resta in `error`) | `core/errors.js` (`failure`) |
| `request` | `unknownOperation` (`name`) · `notInspectable` (`operation`) · `inspectFailed` · `featureDisabled` (`operation`; main) · `invalidAmount` (`amount`; main, `app:donate`) | `core/engine.js`, `electron/lib/operation-access.js` |
| `files` | `invalidList` · `tooFew` (`operation`, `min`) · `tooMany` (`operation`, `max`) · `wrongType` (`operation`, `extensions`) · `unreadable` (`path`) · `unsupported` (`path`; main) · `droppedUnsupported` (`name`; main) · `notAllowed` (`path`; main) | `core/engine.js`, `core/pdf/document.js`, `electron/lib/pdf-files.js`, `electron/ipc/*.js` |
| `output` | `missingDir` · `dirNotWritable` (`path`) · `missingPath` · `wrongExtension` (`extensions`) · `overwritesInput` (`path`) | `core/engine.js`, `core/paths.js` |
| `param` | `notNumber` · `belowMin` (`min`) · `aboveMax` (`max`) · `notAllowed` · `required` · `fileRequired` · `fileWrongType` (`extensions`) · `invalidPlacement` · `invalidPlacementPage` (tutti con `operation`, `param`) · `notLatin` (`param`; prefisso e suffisso di `bates`) | `core/engine.js`, `core/operations/bates.js` |
| `pdf` | `wrongPassword` · `encrypted` (`path`) · `corrupted` (`path`) · `loadFailed` (`path`, `detail`) · `badHeader` | `core/pdf/document.js` |
| `pages` | `empty` · `outOfRange` (`page`, `count`) · `invalid` (`part`) · `reversed` (`part`) · `none` · `rangesMissing` · `removeAll` | `core/pdf/pages.js`, `core/pdf/outline.js`, `core/operations/signature.js`, `core/operations/remove.js` |
| `layout` | `marginTooLarge` · `noPages` · `unknownFormat` (`format`) | `core/pdf/layout.js`, `core/operations/resize.js` |
| `crop` | `noMargins` · `nothingLeft` (`page`) | `core/operations/crop.js` |
| `image` | `unrecognized` (`file`) · `notPngOrJpg` | `core/operations/images.js`, `core/pdf/images.js` |
| `watermark` | `notLatin` | `core/operations/watermark.js` |
| `form` | `xfa` · `noFields` · `onlyUnfillable` · `valueNotAllowed` (`field`, `value`) | `core/pdf/forms.js`, `core/operations/formfill.js` |
| `bookmarks` | `invalidLine` (`line`) · `missingTitle` (`page`) · `empty` · `none` | `core/pdf/outline.js`, `core/operations/splitbookmarks.js` |
| `sign` | `wrongPassword` · `invalidCertificate` · `tooLarge` · `failed` (`detail`) | `core/operations/sign.js` |
| `engine` | `timeout` (`seconds`) · `outOfMemory` (`limit`) · `startFailed` · `crashed` (`exit`) — main | `electron/lib/engine-client.js` |
| `preview` | `tooLarge` (`size`, `max`) — main | `electron/lib/pdf-files.js` |
| `viewer` | `unknownHandle` · `invalidRange` (`begin`, `end`, `size`) · `tooManyOpen` (`max`) · `linkNotAllowed` (`url`) — main | `electron/lib/viewer-files.js`, `electron/lib/external-links.js` |

Le password non compaiono mai nei parametri né nei messaggi
(`pdf.wrongPassword`, `sign.wrongPassword` sono senza parametri).

#### Messaggi senza codice

Dal 2026-12-06 (C29) nessun rifiuto previsto resta senza codice. Restano in
`error`, così come sono, solo gli errori `internal`: eccezioni di librerie o
difetti del motore, e l'eccezione con cui un figlio cade (§5). Il ponte inerte
usa la chiave i18n `app.engineUnavailable` (tradotta).

---

## 9. Helper `core/pdf/*`

| Modulo | Responsabilità | Esporta | Dipendenze |
|---|---|---|---|
| `document.js` | Unico punto di contatto con pdf-lib per caricare, creare e salvare; traduce gli errori di caricamento in codici (`pdf.*`, `files.unreadable`). Salva sempre con `useObjectStreams: false` (compatibilità PDF/A-1) salvo `objectStreams: true`. | `PRODUCER = 'PDFix'`, `describeLoadError(path, error)`, `loadDocument(path, {password?})`, `createDocument({title, date?})` (producer e creator `PDFix`), `documentFromPages(source, indices, {title})`, `writeParts(source, parts, {outputDir, onProgress?}) → {output, outputs, parts, pages, bytes}`, `appendPages(target, paths, onProgress?)`, `patchHeaderVersion(bytes, version)`, `saveDocument(doc, path, {headerVersion?, objectStreams?}) → bytes`, `serializeDocument(doc, opts) → Uint8Array` | `@cantoo/pdf-lib`, `node:fs/promises`, `node:path`, `errors.js` |
| `pages.js` | Sintassi unica delle selezioni di pagine (`1-3,7,10-`), indici base zero, ordine dell'utente, duplicati rimossi. | `parsePageSelection`, `complementOf`, `splitGroups`, `formatPageLabel` | `errors.js` |
| `layout.js` | Geometria pura (nessun import di pdf-lib): unità, formati, rotazione, inscrizione, griglie, ordine del libretto, posizione ai bordi. | `PT_PER_MM`, `PAGE_SIZES` (a3, a4, a5, letter), `quarterTurn`, `EDGE_MARGIN`, `edgePosition`, `visualSize`, `fitCentered`, `cellAt`, `insetCell`, `placement`, `sheetGrid`, `bookletOrder` | `errors.js` |
| `images.js` | Immagini raster incorporate senza ricodifica; tipo riconosciuto dai byte iniziali. | `detectImageFormat(bytes) → 'jpg' \| 'png' \| null`, `fitInside(image, page, margin)`, `readImageFile(path) → {bytes, format}` (`image.notPngOrJpg`), `embedImage(doc, {bytes, format})` | `node:fs/promises`, `layout.js`, `errors.js` |
| `imposition.js` | Pagine sorgente ridisegnate in fogli nuovi con `embedPages` (annotazioni e campi non sopravvivono). Usato da `nup`, `booklet`, `resize`. | `drawInCell(canvas, embedded, page, cell, options)`, `imposePages(source, {order, perSheet, margin, frame?, onSheet?})` | `@cantoo/pdf-lib`, `layout.js` |
| `text.js` | Testo con i font standard del PDF (solo Latin-1, non incorporati). Usato da `watermark`, `numbering`, `bates`. | `isStandardFontText(text)`, `labelPosition(position, {width, height, textWidth, size})`, `drawEdgeLabel(page, label, {font, size, position})` | `@cantoo/pdf-lib`, `layout.js` |
| `forms.js` | AcroForm: lettura (rifiuto XFA), descrizione indipendente da pdf-lib, generazione di parametri `campo:<nome>`, scrittura dei valori, rigenerazione degli aspetti. | `FIELD_PREFIX = 'campo:'`, `readForm`, `describeField`, `fieldParam`, `applyValue`, `refreshAppearances` | `@cantoo/pdf-lib`, `errors.js` |
| `outline.js` | Segnalibri scritti a basso livello (lista doppiamente concatenata sul catalogo), lettura dei segnalibri di primo livello, nomi di file sicuri. | `parseOutlineSpec`, `writeOutline`, `outlineTargets`, `safeFileName`, `bookmarkGroups` | `@cantoo/pdf-lib` (oggetti di basso livello), `errors.js` |
| `pdfa.js` | Profilo PDF/A parametrico nella parte (1 o 3): OutputIntent sRGB con ICC incorporato, XMP, `/ID` nel trailer. | `applyPdfA(doc, {title, producer, creator, date?, part?, conformance?})`, `headerVersionFor(part)`, `savePdfA(doc, path, {title, date?, part = 1}) → bytes` (conformità B, `PDFix` come producer e creator, header della parte) | `@cantoo/pdf-lib`, `node:crypto`, `document.js`, `metadata.js`, `srgb-icc.js` |
| `metadata.js` | Pacchetto XMP come testo (in chiaro, come richiede PDF/A). | `escapeXml`, `xmpDate`, `buildXmpMetadata` | nessuna |
| `srgb-icc.js` | Profilo ICC sRGB v2 generato in memoria, deterministico, calcolato una volta per processo (niente binari ICC di terze parti). | `srgbIccProfile()`, `SRGB_PROFILE_NAME` | nessuna |

Gli helper che prima vivevano in `core/operations/` (`images.js` per
`detectImageFormat`/`fitInside`, `numbering.js` per `labelPosition`) sono in
`core/pdf/images.js` e `core/pdf/text.js`; i moduli di `core/operations/`
esportano ora solo il descrittore con `run` (e qualche funzione pura usata dai
test). `PDFA1_HEADER_VERSION` e `applyPdfA1b` non sono più esportati.

---

## 10. Preferenze persistenti

Schema: `electron/lib/settings-schema.js`. Persistenza: `electron/lib/settings.js`.

### 10.1 Chiavi

| Chiave | Tipo | Default | Vincoli / normalizzazione | Sezione |
|---|---|---|---|---|
| `language` | choice | `'it'` (`LANGUAGES[0]`) | {it, en}; fuori elenco → default | aspetto |
| `theme` | choice | `'sistema'` | {sistema, chiaro, scuro} | aspetto |
| `zoomPercent` | choice | `100` | {10, 25, 50, 75, 100, 125, 150}; applicato con `webContents.setZoomFactor` | aspetto |
| `memoryLimitAuto` | boolean | `true` | — | memoria |
| `memoryLimitMb` | number | `4096` | 512–65536, `Math.round`, step 256 (solo UI); ignorato se `memoryLimitAuto` | memoria |
| `processTimeoutSec` | number | `600` | 30–7200, step 30 (solo UI) | memoria |
| `defaultPdfA` | boolean | `false` | — | documenti |
| `rememberLastFolder` | boolean | `true` | — | documenti |
| `features` | `Record<name, boolean>` | `true` per ogni operazione `optional` (26 chiavi) e per ogni funzione dell'app di `APP_FEATURES` (oggi `viewer`): 27 chiavi (`TOGGLEABLE_FEATURES`) | chiavi sconosciute scartate; `isFeatureEnabled(name)` = `features[name] !== false`. `features.viewer` spento nasconde il comando «Visualizza» nel renderer; il main non chiude i canali `viewer:*` (restano limitati ai PDF del registro), semplicemente nessuno li chiama | funzionalità |
| `lastFolder` | `string \| null` | `null` | accettato solo se stringa non vuota; scritto solo dal main (`files:choose`, `pdf:run`), scartato se arriva da `settings:set` (`rendererPatch`); non produce `settings:changed` | — (interna) |
| `donationAppeal` | `{lastMonth, processedMonth, processedMonthCount, previousMonth, previousMonthCount, processedTotal}` | mesi `null`, contatori `0` (`defaultDonationAppeal()`) | mesi solo `YYYY-MM` validi, contatori interi sicuri ≥ 0, altrimenti `null`/`0` (`normalizeDonationAppeal`). Scritta solo dal main (`app:appeal` registra `lastMonth`; `pdf:run` riuscito incrementa i contatori con `countProcessed`). Scartata da `rendererPatch`, **tolta** dai valori inviati al renderer (`rendererValues`: snapshot e `settings:changed`), **conservata** da `settings:reset`. Non lascia mai il computer. | — (interna) |

Sezioni (`SETTINGS_SECTIONS`): `aspetto`, `memoria`, `documenti`, `funzionalita`.
Numeri non finiti tornano al default; numeri fuori scala vengono **riportati
nell'intervallo** (diversamente dai parametri delle operazioni, che vengono
rifiutati).

Effetti di una modifica (`onChange` in `main.js`, dopo `settings:set` e
`settings:reset`): il menu applicativo viene ricostruito nella lingua scelta,
la finestra riceve il nuovo fattore di zoom e il colore di fondo del tema in
vigore (`appearance.js`: `isDarkTheme(theme, nativeTheme.shouldUseDarkColors)`,
`windowBackground`), poi parte `settings:changed`. All'avvio gli stessi valori
decidono colore di fondo della finestra e tema e lingua dello splash.

### 10.2 Snapshot inviato al renderer

```ts
type SettingsSnapshot = {
  values: Settings                       // tabella sopra, senza `donationAppeal`
  fields: typeof SETTINGS_FIELDS         // il renderer genera la UI dallo schema
  sections: typeof SETTINGS_SECTIONS
  features: { name: string; kind?: 'app'; label: string; description: string }[]
  // operazioni `optional` del catalogo, poi APP_FEATURES (kind 'app':
  // il renderer usa le chiavi i18n features.<name>.* invece di operations.<name>.*)
  effectiveMemoryLimitMb: number
}
```

### 10.3 Su disco

- File: `path.join(app.getPath('userData'), 'settings.json')` (`main.js`).
  Con `PDFIX_USER_DATA` la cartella `userData` è sostituita prima di
  `app.whenReady()`.
- Posizione di `userData` secondo la convenzione di Electron per un'app di nome
  `PDFix` (`app.setName('PDFix')`, `productName: PDFix`): Linux
  `~/.config/PDFix/`, Windows `%APPDATA%\PDFix\`, macOS
  `~/Library/Application Support/PDFix/`. Sotto snap la home è quella confinata
  dello snap.
- Formato: JSON indentato a 2 spazi con newline finale.
- Scrittura **atomica**: `settings.json.tmp` + `renameSync`.
- Lettura: file assente, illeggibile o corrotto → valori predefiniti, senza
  errore.

---

## 11. File system e percorsi

`electron/lib/paths.js` (risolti una volta, uguali in sviluppo e nel pacchetto
asar):

| Costante | Percorso | Uso |
|---|---|---|
| `appRoot` | `electron/lib/../..` | radice del progetto o dell'asar |
| `rendererIndex` | `dist/renderer/index.html` | pagina caricata se `PDFIX_DEV_SERVER_URL` è assente |
| `engineEntry` | `dist/engine/engine.cjs` | bundle CJS del motore, passato a `fork()` |
| `preloadScript` | `electron/preload.cjs` | preload della finestra principale |
| `windowIcon` | `build/icon.png` | icona di finestra e splash (se esiste) |

Altri percorsi: `electron/splash.html` con lo script `electron/splash-page.js`
(splash, `splash.js`); `settings.json` in `userData` (§10.3).

Accessi al file system per processo:

| Processo | Legge | Scrive |
|---|---|---|
| Main | primi byte e `stat` dei file scelti (`pdf-files.js`); file intero solo per `files:bytes` (percorso registrato, ≤ 100 MB); intervalli ≤ 4 MB dei PDF aperti con `viewer:open` (percorso registrato, nessun limite di dimensione del file); `settings.json` | `settings.json` (+ `.tmp`) |
| Figlio | documenti in ingresso, file dei parametri `file` (immagini, allegati, certificati); dal renderer arrivano solo percorsi registrati | solo `output` o file dentro `outputDir`, scelti dall'utente nel dialog |

Il motore non sovrascrive mai un file in ingresso (`core/paths.js`,
`output.overwritesInput`): `validateRequest` confronta `output` con i file e i
parametri `file`; le operazioni a cartella confrontano i nomi che stanno per
scrivere prima di scrivere la prima parte (`writeParts` per `split` e
`splitbookmarks`, `bates`). Il confronto è sui percorsi risolti
(`path.resolve`) e, su Windows e macOS, senza distinguere le maiuscole (su
macOS nemmeno la forma Unicode, NFC/NFD). `split` non può collidere (`<base>-<NN>.pdf` ≠ `<base>.pdf`), ma
passa comunque gli ingressi. Collegamenti simbolici e hard link non sono
risolti.

Nomi dei file prodotti nelle operazioni a cartella: `split` →
`<base>-<NN>.pdf` (zeri iniziali secondo il totale); `bates` →
`<base>_bates.pdf`; `splitbookmarks` → `<titolo sicuro>.pdf`, con
`-<indice>` in caso di collisione. Nelle operazioni a file, se l'utente omette
l'estensione il main aggiunge la prima di `outputExtensions`.

---

## 12. Dipendenze runtime

In `package.json` **tutte** le dipendenze sono in `devDependencies`: il
pacchetto non contiene `node_modules` (`build.files` lo esclude) e le librerie
arrivano dentro i bundle Vite.

| Dipendenza | Dove finisce | Ruolo |
|---|---|---|
| `electron` (^43.2.0) | runtime | Processo main, renderer e — con `ELECTRON_RUN_AS_NODE=1` — esecuzione Node del figlio. |
| `@cantoo/pdf-lib` (^2.9.1) | bundle motore | Lettura, scrittura, cifratura AES-256, moduli, allegati, oggetti di basso livello. Fork di pdf-lib adottato nello sprint 6. |
| `@signpdf/placeholder-plain`, `@signpdf/signer-p12`, `@signpdf/signpdf` (^3.3.0) | bundle motore | Firma PAdES dell'operazione `sign` (spazio riservato, firma CMS da PKCS#12). |
| `node-forge` (^1.4.0) | bundle motore (tramite `@signpdf/signer-p12`) | Crittografia PKCS#12/CMS; non importato direttamente da `core/`. Secondo PLAN §18 è la parte principale del bundle da 2,02 MB. |
| `vue` (^3.5.42), `vuedraggable` (^4.1.0) | bundle renderer | Interfaccia; riordino dei file. `vuedraggable` si risolve al sorgente ESM (`src/vuedraggable.js`, alias in `vite.renderer.config.js`): la build UMD porta core-js, che all'avvio tenta `Function('return this')` (violazione CSP), e una seconda copia di Vue con il compilatore. |
| `pdfjs-dist` (6.3.289, versione esatta) | bundle renderer + `dist/renderer/pdfjs/` | Caricato solo dal loader unico `client/src/viewer/engine/pdfjs.js` (build moderna, worker da Blob, worker condiviso), usato dall'anteprima (`client/src/lib/preview.js`, byte di `files:bytes`) e dal visualizzatore (byte a intervalli di `viewer:*`, `viewer/engine/transport.js`). cMaps, font standard e i decodificatori `openjpeg.wasm`/`jbig2.wasm`/`qcms_bg.wasm` sono copiati in `dist/renderer/pdfjs/` dal plugin di `vite.renderer.config.js` (elenco in `scripts/lib/pdfjs-assets.js`; `verify:packaging` ne controlla la presenza e la versione esatta). Non usato dal motore. |
| Moduli integrati Node | main e figlio | `child_process`, `fs`, `path`, `os`, `v8`, `crypto`, `url`, `process`. |

Solo build/test (non a runtime): `vite`, `@vitejs/plugin-vue`, `tailwindcss`,
`postcss`, `autoprefixer`, `electron-builder`, `vitest`, `@vue/test-utils`,
`happy-dom`, `@playwright/test`, `concurrently`, `wait-on`, `sharp`,
`png-to-ico`, `js-yaml`.

Il processo main importa solo `electron`, moduli integrati Node,
`core/catalog.js` e `core/errors.js` (inclusi esplicitamente in `build.files`;
`verify:packaging` lo controlla).

---

## 13. Divergenze PLAN ↔ codice e osservazioni

### 13.1 Divergenze con `PLAN.md`

Le dodici divergenze rilevate il 2026-12-06 sono state chiuse lo stesso giorno
allineando `PLAN.md` al codice (revisione generale, `PLAN.md` §18). Le righe
restano con il loro numero per riferimento; la colonna «Codice» descrive il
comportamento attuale. Corrispondenza con l'elenco consolidato di
[`README.md`](README.md#divergenze-e-problemi-del-codice): 1 → P4/P3, 2 → P10,
3 → P15, 4 → P16, 5 → P6, 6 → P8, 7 → P1, 8 → P9, 9 → P17, 10 → P7,
11 → P5, 12 → P12.

| # | PLAN (prima) | Codice | Stato |
|---|---|---|---|
| 1 | §1.1: «ventisette operazioni (ventisei visibili più la diagnostica)», tabella con `sign` visibile e senza `signature`. | 28 descrittori: aggiunta `signature` («Firma su foglio»); `sign` è `hidden: true`. Visibili: 26. | risolto 2026-12-06 |
| 2 | §1.1: `rotate` «assoluta o relativa». | Solo relativa: `quarterTurn(attuale + angle)`. | risolto 2026-12-06 |
| 3 | §2: protocollo del figlio `{id, request}` → `{id, result}`. | In più: `kind`, messaggi `{id, progress}` e `{ready, pid}` all'avvio (ignorato). | risolto 2026-12-06 |
| 4 | §2: elenco di `document.js` senza `serializeDocument`; mancano `forms.js`, `outline.js`, `layout.js`, `srgb-icc.js`. | Esistono tutti, più `images.js`, `imposition.js`, `text.js` e `core/errors.js` (§9, §8.3). | risolto 2026-12-06 |
| 5 | §4 Passo 1: tipi di parametro `'text' \| 'number' \| 'choice' \| 'boolean'`; nessun `group`. | 8 tipi: anche `textarea`, `password`, `file`, `placement`; campo `group`. | risolto 2026-12-06 |
| 6 | §4 Passo 2: con più file «restituisci `outputs` invece di `output`»; `split` indicato come l'unica operazione a più risultati. | `split`, `bates`, `splitbookmarks` restituiscono `output` (la cartella), `outputs` e `parts` (§7.3). | risolto 2026-12-06 |
| 7 | §5.8: esempio con `import … from 'pdf-lib'`. | Il codice importa `@cantoo/pdf-lib` (sprint 6). | risolto 2026-12-06 |
| 8 | §5.9: `optimize` «l'unica dichiarata non compatibile con PDF/A». | `supportsPdfA: true` solo per `merge`, `convert`, `attach` (25 operazioni su 28 a `false`), e il motore lo impone (§8.2). | risolto 2026-12-06 |
| 9 | §6 E2 punto 2: verifica di leggibilità del file in `resolveParams`. | Fatta in `validateRequest`, dopo `resolveParams`. Effetto equivalente. | risolto 2026-12-06 |
| 10 | §6 E3 punto 3: `inspectRequest` «valida i file come `validateRequest`». | Ora vero: `checkFileCount` e `checkInputFiles` in entrambi (§8.2). | risolto 2026-12-06 (anche nel codice) |
| 11 | §1.1 e §18: pacchettizzazione con NSIS. | `build.win.target`: `nsis` (`_x64_setup.exe`) e `portable` (`_x64_portable.exe`), x64. Linux: `deb`, `rpm`, `AppImage`, `snap`; macOS: `dmg` e `zip`. | risolto 2026-12-06 |
| 12 | §1.2: `pdfjs-dist` come dipendenza nuova dello sprint 8. | Già presente e usato dal renderer per l'anteprima. | risolto 2026-12-06 |

### 13.2 Osservazioni sul codice

Sigle fra parentesi: numero nell'elenco consolidato di
[`README.md`](README.md#divergenze-e-problemi-del-codice).

| Osservazione | Stato |
|---|---|
| `catalog:all` registrato in `ipc/pdf.js` ma non esposto dal preload (C24). | risolto 2026-12-06: canale rimosso. |
| `pdf:run` e `pdf:inspect` con un nome di operazione sconosciuto rifiutavano la Promise invece di restituire `{ok:false}` (C10). | risolto 2026-12-06: `requestedOperation` restituisce `{failure}`, il canale risponde con la busta. |
| Le operazioni `hidden` non `optional` (`sign`, `diagnostics`) restavano eseguibili via `pdf:run` (C4). | risolto 2026-12-06: rifiutate dal main, salvo `diagnostics` sotto automazione. |
| `supportsPdfA` non imposto: il main inoltrava `pdfa` per qualunque operazione (C12). | risolto 2026-12-06: lo impone `runRequest`; il main inoltra ancora la scelta, che il motore ignora se l'operazione non la prevede. |
| Gli aggiornamenti di `lastFolder` fatti da `files:choose` e `pdf:run` non producono `settings:changed` (C25). | risolto 2026-12-06 per scelta: `lastFolder` è stato interno, il renderer non può più riscriverlo (`rendererPatch`), quindi la sua copia vecchia è innocua. |
| `stdout` del figlio in `pipe` ma non letto (C26). | risolto 2026-12-06: `stdio` `ignore`. |
| Nessuna guardia `will-navigate` (C3). | risolto 2026-12-06: `guardNavigation`. |
| `files:bytes` non verificava la provenienza del percorso: un renderer compromesso poteva leggere qualunque PDF/JPG/PNG ≤ 100 MB (C1). | risolto 2026-12-06: registro dei documenti; la stessa regola vale per i file e i parametri `file` di `pdf:run`/`pdf:inspect`. |
| Nessuna Content-Security-Policy nel renderer (C2). | risolto 2026-12-06: intestazione dal main (§2). |
| In `strings.js` la chiave `bug.subject` non è usata (C27). | risolto 2026-12-06: chiave rimossa. |
| Errori del motore solo in italiano (C15). | risolto 2026-12-06: codici stabili tradotti nel renderer (§8.3). |
| `inspectRequest` senza controllo di `maxFiles` ed estensioni (C11). | risolto 2026-12-06. |
| Il codice non controlla che `output` sia diverso dai file in ingresso (C17). | risolto 2026-12-06: `output.overwritesInput` (§11). |
| L'anteprima della firma (`client/src/lib/preview.js`) non passa a pdf.js `cMapUrl`, `standardFontDataUrl`, `wasmUrl` (C9). | aperto |
| Artefatti non firmati (C21; packaging, fuori da questo documento). | aperto |
| I rifiuti del main e del client del motore restano in italiano anche con l'interfaccia in inglese (C29). | risolto 2026-12-06: stessa busta del motore, codici `engine.*`, `files.*`, `request.featureDisabled`, `preview.tooLarge` (§8.3); i canali `files:*` non rifiutano più la Promise. |

---

## 14. Estensioni previste

Questa sezione indica **dove** si innesterebbero due funzioni non ancora
presenti. Non descrive codice esistente: i nomi di canale qui sotto sono
**proposte**, con gli stessi nomi usati negli studi
[`studi/VIEWER.md`](studi/VIEWER.md) e [`studi/EDITING.md`](studi/EDITING.md),
che contengono le scelte di progetto, e in [`TRD.md` §11](TRD.md#11-requisiti-pianificati-non-ancora-realizzati).
Roadmap: visualizzatore negli Sprint 9A/9B, editing negli Sprint 10–23
(`TRD.md` §11.0).

### 14.1 Viewer interno → `docs/studi/VIEWER.md`

Fondamenta realizzate il 2026-12-06 (Sprint 9A, storie V.0–V.3): loader unico
di pdf.js con asset offline, canali `viewer:open`/`viewer:read`/`viewer:close`
e `viewer:open-external` (§3, §4), CSP verificata. Interfaccia realizzata con
V.4–V.6 (stesso giorno): `viewer:presence` per instradare lo zoom del menu,
preferenza `features.viewer`. La prima metà di 9B (2026-12-07: password,
miniature, indice, ricerca) è tutta nel renderer e **non** tocca main,
preload né canali: la password dei documenti protetti va solo a pdf.js
(`task.onPassword`) e non attraversa mai l'IPC; Ctrl/Cmd+F e F3 non sono
acceleratori del menu. La seconda metà (2026-12-07, V.11–V.14) aggiunge un
solo canale, `files:reveal` («Mostra nella cartella», limitato al registro);
«Apri il risultato» e il confronto prima/dopo usano i canali `viewer:*` che
esistono, perché `pdf:run` registra già le uscite.

| Livello | Dove si innesta |
|---|---|
| Canali IPC | Esistono (§4): `electron/ipc/viewer.js`, logica in `electron/lib/viewer-files.js` ed `external-links.js`. `viewer:asset` **non** serve: lo spike V.0 ha mostrato che XHR `file://` dentro l'asar funziona con sandbox e CSP. Ogni metodo nuovo va aggiunto a `preload.cjs` **e** al ponte inerte di `useBridge.js`. Il motore non è coinvolto. |
| Registro dei documenti | `electron/lib/document-registry.js` (VIEWER §7.2), alimentato da `files:choose`, `files:describe`, `files:choose-one` e dalle uscite di `pdf:run`; lo consultano `files:bytes`, `files:reveal`, `viewer:open`, `pdf:run` e `pdf:inspect`. Da aggiungere: l'autorizzazione dei file salvati dall'editor. |
| Rendering | Nel renderer: loader `client/src/viewer/engine/pdfjs.js` (`loadPdfjs`, `loadPdfViewer`, `sharedWorker`, `documentOptions`), trasporto `viewer/engine/transport.js` (`openRangeDocument`, `IpcRangeTransport`). `PDFViewer` di `web/pdf_viewer.mjs` (V.4) si carica con `loadPdfViewer`. Firme esatte in VIEWER §17. |
| Fiducia | Il main valida i percorsi con `isSupportedFile` e con il registro; il renderer chiede per handle, non legge mai dal disco. CSP e guardia `will-navigate` (`web-security.js`, VIEWER §7.3–§7.4) invariate. |
| Preferenze | Voce «Visualizzatore» fra le funzionalità: **esiste** (`APP_FEATURES` in `settings-schema.js`, chiave `features.viewer`, V.5). Eventuali chiavi future (zoom predefinito, «non chiedere più» per i link esterni) solo in `SETTINGS_FIELDS`. |
| Menu | `menu-template.js` riceve `viewerOpen`; con il visualizzatore aperto lo zoom del menu va al documento (§4, VIEWER §18.2). |

### 14.2 Editing PDF → `docs/studi/EDITING.md`

| Livello | Dove si innesta |
|---|---|
| Operazioni | Scelta dello studio (EDITING §4.2, §4.4): l'editing **non** passa dal catalogo. Le modifiche sono una lista di operazioni serializzabili (`annot.add`, `content.text`, `page.move`, `text.replace`, `redact.mark`, …) validata da `core/edit/schema.js` e applicata da `core/edit/apply.js`; le operazioni batch del catalogo restano come sono. Coordinate in punti PDF della pagina non ruotata; la conversione vista ↔ PDF vive in `core/pdf/geometry.js` (generalizza `drawRect` di `signature.js`) e, nel renderer, nelle funzioni `toPdf`/`toView` dell'overlay del visualizzatore. |
| Canali | Proposti (EDITING §4.5): `editor:open` (analisi + gettone `documentId`; i byte per la vista passano da `viewer:open`/`viewer:read`), `editor:save`, `editor:fonts`; fase 3: `editor:preview`, `editor:session-open` / `editor:session-close`; fase 4: `editor:redact-verify`. Preload: `window.pdfix.editor.*`. |
| Protocollo del figlio | Nuovi `kind` accanto a `run` e `inspect` in `core/child.js`: `edit-analyze`, `edit-save`, `edit-preview`. Dalla fase 3 un secondo tipo di processo **di sessione** (EDITING §5.6), persistente, con timeout per messaggio: il modello «un processo per richiesta» di `engine-client.js` resta per tutto il resto. Un figlio persistente richiede `id` di richiesta davvero univoci (oggi sempre `1`). |
| Salvataggio incrementale | Oggi ogni salvataggio è una **riscrittura completa** (`saveDocument` → `pdfDoc.save({useObjectStreams:false})`). L'unico caso di revisione incrementale è `sign.js`, dove `@signpdf/placeholder-plain` aggiunge una revisione al buffer serializzato. Un salvataggio incrementale generale andrebbe in `core/pdf/document.js`, accanto a `serializeDocument`, ed è indispensabile per non invalidare firme digitali esistenti. |
| PDF/A e cifratura | Ricordare i vincoli già presenti: PDF/A-1 senza object stream (§9), cifratura incompatibile con PDF/A (`protect.js`). |

---

## 15. Manutenzione del documento

Questo file descrive un contratto: va aggiornato **nello stesso cambiamento**
che modifica il codice.

- **Nuova operazione** (o operazione modificata): aggiornare §7.1, §7.2, §7.3;
  aggiungere almeno un test del motore che la esegua (lo pretende
  `test/engine.test.mjs`). Se aggiunge un campo al descrittore o un tipo di
  parametro, aggiornare §6 (tabelle e JSON-schema-like).
- **Nuovo errore del motore**: un codice in `ERROR_MESSAGES` (`core/errors.js`),
  la stessa voce `errors.<codice>` in `client/src/i18n/it.js` (identica) e in
  `en.js` (stessi segnaposto), una riga nella tabella dei codici del §8.3. Mai
  `throw new Error(...)` per un errore rivolto all'utente, nemmeno nel main:
  anche i suoi rifiuti usano `engineError` e `failure`.
- **Nuovo canale IPC** o metodo del preload: aggiornare §3 e §4 (incluso il
  ponte inerte di `useBridge.js` e il conteggio dei canali). Un canale che
  riceve percorsi dal renderer li verifica con il registro dei documenti; un
  canale che produce file li registra.
- **Nuova preferenza**: aggiornare §10.1 (chiave, tipo, default, vincoli).
- **Cambi al protocollo del figlio**, timeout o limiti di memoria: §5.
- **Nuovo helper in `core/pdf/`** o nuova dipendenza runtime: §9 e §12.
- **Nuovi percorsi** in `paths.js` o file su disco: §11.
- Ogni divergenza nuova o risolta fra `PLAN.md` e codice: §13.
- **Funzioni pianificate** (visualizzatore, editing): quando un canale o un
  `kind` proposto in §14 diventa codice, spostarlo in §3–§5 e togliere la
  proposta; i nomi devono restare quelli di `studi/VIEWER.md` e
  `studi/EDITING.md`.
- Requisiti di prodotto nuovi o cambiati: la fonte è [`PRD.md`](PRD.md);
  questo documento ne descrive solo il contratto tecnico.
- Aggiornare la versione citata in testa al documento e la riga «Ultimo
  allineamento al codice»; registrare divergenze e problemi nuovi, e quelli
  risolti con la data, anche in
  [`README.md`](README.md#divergenze-e-problemi-del-codice).

Ultima revisione: 2026-12-06, allineamento alla revisione generale (sicurezza
Electron, codici d'errore del motore, contratto multi-file, nuovi helper
`core/pdf/*`) e al visualizzatore (Sprint 9A completo: V.0–V.3 canali
`viewer:*`, loader unico di pdf.js, asset offline; V.4–V.6
`viewer:presence`, menu con `viewerOpen`, `features.viewer`). Riletto il
2026-12-07 per la prima metà dello Sprint 9B: nessun contratto cambiato.
