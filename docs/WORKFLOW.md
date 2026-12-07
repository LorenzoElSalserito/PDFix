# Flusso di lavoro

> Ultimo allineamento al codice: 2026-12-07, versione 1.3.5 (Sprint 9B del
> visualizzatore e invito mensile a donare, `CHANGELOG.md` sezione `[1.3.5]`).

Questo documento descrive due flussi distinti di PDFix:

1. **Flusso utente** — come chi usa l'applicazione passa da un file a un
   risultato, e che cosa succede dietro ogni passo.
2. **Flusso di sviluppo** — come una storia diventa codice, test, pacchetto e
   release.

Ogni comando citato esiste in `package.json` (sezione `scripts`) o nei workflow
in `.github/workflows/`; ogni passaggio del flusso utente è stato ricostruito
sul codice di `client/src`, `electron/preload.cjs`, `electron/ipc` ed
`electron/lib/engine-client.js`.

> **Fonti.** [`PRD.md`](PRD.md) (requisiti di prodotto, fonte ufficiale),
> `PLAN.md` (§0, §2, §3, §4, §13, §14, §16, §18), `README.md`,
> `CHANGELOG.md`, `package.json`, `scripts/`, `.githooks/`,
> `.github/workflows/ci.yml` e `build.yml`, `release-history.json`,
> `playwright.config.js`, `vitest.config.js`, più il codice citato sopra.
> `PLAN.md` è escluso dal versionamento (`.gitignore`): è un documento
> interno, presente solo nella copia di lavoro dello sviluppatore. Se PLAN e
> codice divergono, vale il codice.
>
> Documenti affini in `docs/` (indice in [`README.md`](README.md)):
> [`PRD.md`](PRD.md) (requisiti di prodotto),
> [`TRD.md`](TRD.md) (requisiti tecnici e architettura),
> [`DESIGN-BRIEF.md`](DESIGN-BRIEF.md) (interfaccia e design system),
> [`BACKEND-SCHEMA.md`](BACKEND-SCHEMA.md) (catalogo, motore, IPC, dati),
> [`studi/VIEWER.md`](studi/VIEWER.md) (visualizzatore, Sprint 9A/9B) e
> [`studi/EDITING.md`](studi/EDITING.md) (editing, Sprint 10–23).

---

## Indice

- [Parte 1 — Flusso utente](#parte-1--flusso-utente)
  - [1.1 Il percorso in sei passi](#11-il-percorso-in-sei-passi)
  - [1.2 Diagramma di flusso](#12-diagramma-di-flusso)
  - [1.3 Sequenza: dal clic al file scritto](#13-sequenza-dal-clic-al-file-scritto)
  - [1.4 Casi particolari](#14-casi-particolari)
  - [1.5 Visualizzare un documento](#15-visualizzare-un-documento)
  - [1.6 Aprire e confrontare il risultato](#16-aprire-e-confrontare-il-risultato)
  - [1.7 Invito mensile a donare](#17-invito-mensile-a-donare)
- [Parte 2 — Flusso di sviluppo](#parte-2--flusso-di-sviluppo)
  - [2.1 Regole che valgono sempre](#21-regole-che-valgono-sempre)
  - [2.2 Dalla storia alla release](#22-dalla-storia-alla-release)
  - [2.3 Setup](#23-setup)
  - [2.4 Comandi quotidiani](#24-comandi-quotidiani)
  - [2.5 Aggiungere un'operazione](#25-aggiungere-unoperazione)
  - [2.6 Test](#26-test)
  - [2.7 Build Linux certificata in locale](#27-build-linux-certificata-in-locale)
  - [2.8 CI: Windows e macOS](#28-ci-windows-e-macos)
  - [2.9 Guardie di git](#29-guardie-di-git)
  - [2.10 Release](#210-release)
  - [2.11 Definition of done](#211-definition-of-done)
  - [2.12 Quando qualcosa non va](#212-quando-qualcosa-non-va)
  - [2.13 Lacune note e proposte](#213-lacune-note-e-proposte)
  - [2.14 Roadmap](#214-roadmap)
  - [2.15 Manutenzione del documento](#215-manutenzione-del-documento)

---

# Parte 1 — Flusso utente

## 1.1 Il percorso in sei passi

All'avvio compare la schermata con il logo (`electron/splash.html`) per almeno
3 s (`SPLASH_DURATION_MS`); poi si apre la finestra principale (alla prima
accensione di un mese nuovo, con sopra l'invito a donare: §1.7). Il motore non ha
bisogno di prepararsi: parte in un processo figlio solo quando serve, uno per
richiesta. Da lì:

| Passo | Cosa fa l'utente | Che cosa succede nel codice |
|---|---|---|
| **1. Carica i file** | Clic sull'area di caricamento (un `<button>`: anche Tab e Invio/Spazio), trascinamento, oppure <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>O</kbd>. | `App.vue` → `chooseFiles()` → `bridge.chooseFiles()` → canale `files:choose` (finestra di sistema, filtri PDF/JPG/PNG). I file trascinati passano da `describeDroppedFiles` → `files:describe`: il preload invia `{path, name}` per file, con `path` da `webUtils.getPathForFile` (vuoto per un `File` costruito da uno script, che il main rifiuta). In entrambi i casi `describeFiles` (in `electron/lib/pdf-files.js`) verifica i file e solo i file validi entrano nel registro dei documenti (`electron/lib/document-registry.js`). |
| **2. Riordina** | Trascina la maniglia della riga; da tastiera, frecce su/giù sulla maniglia o <kbd>Alt</kbd>+frecce da qualunque controllo della riga. Rimuove con ✕ o svuota l'elenco (anche <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>Backspace</kbd> dal menu). | Solo stato del renderer (`useDocuments`, `FileList.vue`); lo spostamento da tastiera è annunciato in una regione `aria-live`. |
| **3. Sceglie l'operazione** | Clic su una scheda della pulsantiera, filtrata per gruppo (Documento, Pagine, Impaginazione, Contenuto, Moduli, Sicurezza). | La pulsantiera è generata dal catalogo: `bridge.operations()` → `catalog:operations`, che restituisce solo le operazioni **attive nelle preferenze**. Una scheda è disabilitata se `isRunnable()` (in `useOperations.js`) fallisce: numero di file fuori da `minFiles`/`maxFiles` o estensione non accettata; il motivo, tradotto nella lingua dell'interfaccia, compare come suggerimento (`unavailableReason`, chiavi `actions.reason.*`). |
| **4. Imposta i parametri** | Compila la finestra dei parametri, se l'operazione ne ha. | `run(operation)` in `App.vue`: se `needsParams()` è vero apre `OperationDialog.vue`, altrimenti esegue subito. Se il descrittore ha `inspect: true`, la finestra chiama prima `bridge.inspect` → `pdf:inspect` per dedurre i campi dal documento (es. «Compila il modulo»). Un parametro `file` usa `files:choose-one`; un parametro `placement` (firma su foglio) mostra l'anteprima della pagina letta con `files:bytes` (solo file del registro dei documenti, massimo 100 MB); la firma si sposta con le frecce e si ridimensiona con <kbd>+</kbd>/<kbd>−</kbd> o <kbd>Alt</kbd>+frecce. |
| **5. Sceglie la destinazione** | Finestra di salvataggio; per le operazioni a più uscite, una cartella. | Nel processo principale, `pdf:run` → `chooseDestination()` in `electron/ipc/pdf.js`: `showSaveDialog` con nome proposto e filtro sulle estensioni d'uscita del descrittore, oppure `showOpenDialog` su cartella se `outputMode: 'directory'`. Prima del dialogo il main rifiuta operazioni nascoste o disattivate e percorsi (file in ingresso o parametri `file`) che l'utente non ha scelto (`electron/lib/operation-access.js`). Se l'utente annulla, la risposta è `{ ok: true, canceled: true }` e l'interfaccia non segnala nulla. |
| **6. Esito** | Legge il riquadro di esito: pagine prodotte e dimensione, oppure l'errore. | Il main delega al motore in un **processo figlio** (`engine-client.js`, `fork` con `--max-old-space-size` dalle preferenze e timeout). L'avanzamento arriva su `pdf:progress`; il risultato `{ ok, output, outputs?, parts?, pages, bytes, … }` o `{ ok: false, code, params, error }` finisce in `StatusBanner.vue` (regioni `role="status"` e `role="alert"`). L'errore è tradotto da `client/src/lib/errors.js` con le chiavi `errors.<code>`; senza traduzione si mostra `error` (italiano). I file prodotti entrano nel registro dei documenti. |

L'interruttore **PDF/A** accanto alle schede vale solo per le operazioni con
`supportsPdfA` (oggi `merge`, `convert`, `attach`): il motore ignora la scelta
per tutte le altre. Quelle con `forcesPdfA` (`convert`, `attach`) producono
sempre PDF/A a prescindere dalla richiesta.

## 1.2 Diagramma di flusso

```mermaid
flowchart TD
    A([Avvio: schermata con il logo]) --> B[Finestra principale]
    B --> C{Come carica i file?}
    C -->|Clic o Ctrl/Cmd+O| D[files:choose<br/>finestra di sistema]
    C -->|Trascinamento| E[files:describe<br/>percorsi dal preload]
    B -.->|mese nuovo, §1.7| Z[Invito a donare<br/>Non ora / Esc]
    Z -.-> C
    D --> F[describeFiles: verifica dei file]
    E --> F
    F -->|file non valido| X1[Errore nel riquadro di stato]
    F --> G[Elenco dei documenti<br/>riordinabile]
    G --> H{Sceglie un'operazione}
    H -->|isRunnable falso| H1[Scheda disabilitata<br/>con il motivo nel suggerimento]
    H -->|eseguibile| I{needsParams?}
    I -->|no| M
    I -->|sì| J{inspect nel descrittore?}
    J -->|sì| K[pdf:inspect<br/>campi dedotti dal documento]
    J -->|no| L[OperationDialog<br/>parametri dal catalogo]
    K --> L
    L -->|Annulla / Esc| G
    L -->|Conferma| M[pdf:run]
    M --> N{Operazione visibile e attiva,<br/>file scelti dall'utente,<br/>estensioni accettate?}
    N -->|no| X2[ok: false con messaggio]
    N -->|sì| O{outputMode}
    O -->|file| P[Finestra di salvataggio<br/>filtro outputExtensions]
    O -->|directory| Q[Scelta della cartella]
    P -->|annulla| G
    Q -->|annulla| G
    P --> R[Motore in processo figlio]
    Q --> R
    R -->|pdf:progress| R
    R -->|ok| S[Esito: pagine, dimensione, percorso]
    R -->|errore o timeout| X3[Errore con codice,<br/>tradotto nell'interfaccia]
    X2 --> G
    X3 --> G
    S --> G
```

## 1.3 Sequenza: dal clic al file scritto

```mermaid
sequenceDiagram
    autonumber
    actor U as Utente
    participant R as Renderer<br/>(App.vue, OperationDialog.vue)
    participant P as Preload<br/>(window.pdfix)
    participant M as Main<br/>(electron/ipc/pdf.js)
    participant E as Motore<br/>(processo figlio, dist/engine/engine.cjs)

    U->>R: clic sulla scheda dell'operazione
    alt l'operazione ha parametri
        opt descrittore con inspect
            R->>P: inspect({operation, files})
            P->>M: invoke pdf:inspect
            M->>E: engine.inspect
            E-->>M: campi del documento
            M-->>R: parametri dedotti
        end
        R->>U: OperationDialog
        U->>R: conferma (valori semplici, non reattivi)
    end
    R->>P: run({operation, files, pdfa, params})
    P->>M: invoke pdf:run
    M->>M: operazione visibile e attiva? file nel registro? estensioni accettate?
    M->>U: finestra di salvataggio o scelta cartella
    U-->>M: percorso (o annulla → {ok: true, canceled: true})
    M->>E: fork con --max-old-space-size, richiesta {operation, files, pdfa, params, output|outputDir}
    loop ogni tanto, non a ogni pagina
        E-->>M: progress
        M-->>R: pdf:progress
    end
    E-->>M: {ok, output, outputs?, pages, bytes} o {ok: false, code, params, error}
    M->>M: file prodotti nel registro dei documenti
    M-->>R: risultato
    R->>U: StatusBanner: esito o errore tradotto (errors.<code>)
```

## 1.4 Casi particolari

- **Funzionalità disattivate.** Ogni operazione con `optional: true` si spegne
  dalle preferenze («Funzionalità»): sparisce dalla pulsantiera e il main
  rifiuta comunque `pdf:run` e `pdf:inspect` con un messaggio esplicito.
- **Operazioni nascoste.** `hidden: true` nel catalogo (oggi `sign`, la firma
  PAdES, e `diagnostics`) le esclude dall'interfaccia e il main le rifiuta su
  `pdf:run` e `pdf:inspect` («Operazione non valida»); fa eccezione
  `diagnostics` sotto automazione (test e2e). Restano nel motore e nei test; la
  diagnostica dell'interfaccia passa dal canale `engine:diagnostics`.
- **File non scelti dall'utente.** `pdf:run`, `pdf:inspect` e `files:bytes`
  accettano solo percorsi del registro dei documenti: file scelti con le
  finestre di sistema, trascinati o prodotti da un'operazione. Un percorso
  diverso dà «File non autorizzato».
- **Uscita non PDF.** «Leggi i campi del modulo» scrive JSON: filtro ed
  estensione aggiunta d'ufficio seguono `outputExtensions` del descrittore.
- **Timeout e memoria.** Il processo figlio riceve il limite di memoria delle
  preferenze; superato il timeout viene terminato (`SIGTERM`, poi `SIGKILL`) e
  l'utente legge «Elaborazione interrotta: superato il timeout…».
  «Misura il limite reale» nelle preferenze usa `engine:diagnostics`.
- **Ultima cartella.** Con «Ricorda l'ultima cartella» attiva, le finestre di
  apertura e salvataggio ripartono da lì. `lastFolder` lo scrive solo il main;
  `settings:set` lo ignora se arriva dal renderer (`rendererPatch`).
- **Menu e scorciatoie.** Il menu applicativo esiste su tutte le piattaforme
  (`electron/lib/menu-template.js`); su Windows e Linux la barra è nascosta e
  il menu serve per le scorciatoie: <kbd>Ctrl</kbd>+<kbd>Backspace</kbd> svuota
  l'elenco, <kbd>Ctrl</kbd>+<kbd>=</kbd>/<kbd>+</kbd>, <kbd>-</kbd>, <kbd>0</kbd>
  regolano lo zoom dell'interfaccia (con il visualizzatore aperto quello del
  documento, §1.5). <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>O</kbd> e
  <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>,</kbd> li gestisce il renderer. Al cambio
  di lingua il menu viene ricostruito.
- **Lingua e tema.** Splash, colore di fondo della finestra, menu e messaggi
  d'errore del motore seguono lingua e tema delle preferenze; l'attributo
  `lang` della pagina segue la lingua scelta.
- **Nessuna rete.** Nessun passo del flusso apre connessioni. I byte dei
  documenti arrivano al renderer solo per l'anteprima della firma
  (`files:bytes`) e per il visualizzatore (`viewer:read`, a intervalli), e
  solo per file del registro.

## 1.5 Visualizzare un documento

Dal 2026-12-06 (Sprint 9A) ogni PDF dell'elenco si apre in un visualizzatore
a tutta finestra, senza uscire dall'app e senza rete. Dal 2026-12-07 (prima
metà dello Sprint 9B) apre anche i documenti protetti e ha miniature, indice
e ricerca; con la seconda metà mostra le etichette di pagina, apre il
risultato di un'operazione dal messaggio di esito e lo confronta con
l'originale (§1.6).

| Passo | Cosa fa l'utente | Che cosa succede nel codice |
|---|---|---|
| **Apre** | Clic sull'occhio della riga, doppio clic sulla riga oppure <kbd>Invio</kbd> sulla riga a fuoco. | `FileList.vue` emette `view`; `App.vue` (`openViewer`) carica pigramente `ViewerDialog.vue` e gli passa `{path, name}`. Il dialogo chiama `viewer.setPresence(true)` → `viewer:presence`: il main ricostruisce il menu con lo zoom rivolto al documento. `useViewer` crea la sessione (`session.js`): `viewer:open` (solo PDF del registro) → handle, poi pdf.js chiede i byte a intervalli con `viewer:read`. Durante l'apertura si vede lo scheletro del foglio. |
| **Legge** | Scorre (rotellina, <kbd>PgSu</kbd>/<kbd>PgGiù</kbd>), salta a una pagina (campo, ‹ ›, <kbd>Inizio</kbd>/<kbd>Fine</kbd>, <kbd>←</kbd>/<kbd>→</kbd>), seleziona e copia il testo, segue i link interni. Se il documento ha etichette di pagina, il campo mostra «iii» con «(3 di 120)» accanto e accetta l'etichetta o il numero. | `PDFViewer` di pdf.js disegna solo le pagine vicine (scorrimento virtualizzato); gli eventi `pagechanging`, `scalechanging`, `rotationchanging` aggiornano la barra. Le etichette arrivano da `getPageLabels()` e si usano solo se diverse da «1, 2, 3…» (`labels.js`); il campo le risolve con `goToInput`. |
| **Ingrandisce** | − / +, menu dello zoom (adattamenti e percentuali 25–400 %), <kbd>Ctrl</kbd>+rotellina, <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>=</kbd>, <kbd>-</kbd>, <kbd>0</kbd> (dimensione reale). | Le scorciatoie arrivano dal menu applicativo come `menu:action` `zoom-in`/`zoom-out`/`zoom-reset`; la rotellina è intercettata sul documento. Lo zoom dell'interfaccia non cambia. |
| **Password** | Se il documento è protetto, scrive la password nella scheda che compare al posto del foglio (occhio per mostrarla) e preme «Apri» o <kbd>Invio</kbd>; «Annulla» o <kbd>Esc</kbd> chiudono. | pdf.js chiama `task.onPassword`; `session.js` passa la richiesta a `useViewer` (`status = 'password'`), `ViewerPassword.vue` la mostra. La password va solo a `update()` di pdf.js: non entra nello stato, nelle preferenze, nei log né nei canali IPC. Errata → pdf.js richiede (`incorrect`) e la scheda lo dice; Annulla → la sessione si chiude e con lei l'handle. |
| **Miniature e indice** | Apre il pannello laterale dalla barra (aperto in partenza sulle finestre larghe), clicca una miniatura o una voce dell'indice, oppure le percorre con le frecce e preme <kbd>Invio</kbd>. | `ViewerSidebar.vue`: schede «Miniature» (`ViewerThumbnails.vue`, lista virtualizzata che disegna solo le miniature visibili, due alla volta, e annulla quelle uscite dalla vista) e «Indice» (`ViewerOutline.vue`, solo se `getOutline()` non è vuoto; `linkService.goToDestination`). Sotto i 960 px il pannello si sovrappone e si chiude dopo la scelta. |
| **Cerca** | <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>F</kbd> o la lente; scrive; <kbd>Invio</kbd>/<kbd>Maiusc</kbd>+<kbd>Invio</kbd> o <kbd>F3</kbd> per successivo/precedente; interruttori maiuscole, parola intera, evidenzia tutte; <kbd>Esc</kbd> chiude la barra. | `ViewerFind.vue` → `useViewer.search`/`findAgain`/`setFindOption` → evento `find` sul bus → `PDFFindController` di pdf.js (evidenzia nello strato di testo, porta la corrispondenza in vista). Contatore da `updatefindcontrolstate`/`updatefindmatchescount`. Nessun risultato e nessun testo nel documento → messaggio che parla di scansioni e OCR. Il tasto arriva al renderer (nessun acceleratore del menu lo usa). |
| **Ruota** | ↺ / ↻ nella barra. | Ruota solo la vista (`pagesRotation`); il file su disco non cambia. Per ruotare davvero si usa l'operazione «Ruota pagine». |
| **Link esterno** | Clic su un link `http(s)` o `mailto:` del documento. | Intercettato in `session.js` → `viewer:open-external`: il main chiede conferma mostrando l'URL completo e solo dopo apre il browser di sistema. La finestra dell'app non naviga mai. |
| **Chiude** | <kbd>Esc</kbd>, ✕ o «Chiudi» nella scheda d'errore. | La sessione distrugge le pagine disegnate (`releasePageViews`: canvas liberati subito), azzera le miniature, chiude documento e handle (`viewer:close`); `setPresence(false)` riporta il menu allo zoom dell'interfaccia; il focus torna alla riga o al pulsante da cui era partito. |

Casi particolari:

- **File danneggiato** o non leggibile: scheda d'errore tradotta con
  «Riprova» e «Chiudi»; nessun handle resta aperto nel main.
- **Documento protetto da password**: chiede la password (vedi sopra); il
  file su disco resta cifrato. Per toglierla davvero c'è «Togli la
  protezione».
- **Documento senza testo** (scansione): la ricerca dice che non c'è testo da
  cercare e che servirebbe il riconoscimento del testo (OCR).
- **File non autorizzato** (non scelto dall'utente): il main rifiuta
  `viewer:open` e il messaggio è quello dell'app («File non autorizzato»).
- **Visualizzatore spento** nelle preferenze («Funzionalità» →
  «Visualizzatore»): l'occhio sparisce e doppio clic e <kbd>Invio</kbd> sulla
  riga non fanno nulla, senza riavvio.
- **Immagini** JPG/PNG dell'elenco: non hanno il comando.

```mermaid
flowchart LR
    R[Riga PDF dell'elenco] -->|occhio, doppio clic, Invio| D[ViewerDialog<br/>viewer:presence true]
    D --> O[viewer:open<br/>registro dei documenti]
    O -->|rifiuto| E[Errore tradotto<br/>Riprova / Chiudi]
    O --> P[pdf.js: viewer:read a intervalli]
    P -->|danneggiato| E
    P -->|protetto| W[Richiesta password<br/>solo nel renderer]
    W -->|errata| W
    W -->|giusta| V
    W -->|Annulla / Esc| C
    P --> V[Lettura: pagine, zoom, rotazione,<br/>testo, link, miniature,<br/>indice, ricerca]
    V -->|Esc / ✕| C[viewer:close<br/>presence false<br/>focus alla riga]
    E -->|Chiudi / Esc| C
```

## 1.6 Aprire e confrontare il risultato

Dal 2026-12-07 (Sprint 9B, V.12–V.13) il messaggio di esito di un'operazione
riuscita porta le azioni sul file prodotto. Le decide `resultActions`
(`client/src/lib/results.js`) da risultato, operazione e file in ingresso,
che `App.vue` ricorda al termine dell'esecuzione (`lastRun`).

| Passo | Cosa fa l'utente | Che cosa succede nel codice |
|---|---|---|
| **Apri** | «Apri» sotto l'esito (uscita PDF singola) o il nome di uno dei file elencati (uscita a cartella: i primi 5, poi «e altri N»). | `StatusBanner.vue` emette `open`; `App.vue` apre `ViewerDialog` come dall'elenco. Il file è già nel registro dei documenti: `pdf:run` registra le uscite riuscite. Esc riporta il focus su «Apri». |
| **Confronta** | «Confronta» (solo se l'operazione ha un PDF in ingresso e un PDF in uscita, con percorsi diversi). | `App.vue` carica pigramente `ViewerCompare.vue` con `{before, after}`: due `useViewer` con le loro sessioni sullo stesso worker di pdf.js. `compare.js` sincronizza: il pannello usato per ultimo (puntatore, rotellina, tastiera, focus) guida; il suo scorrimento diventa «pagina n più frazione» e l'altro va allo stesso punto della stessa pagina, anche se le pagine hanno misure diverse; lo zoom segue l'adattamento o la percentuale. L'interruttore «Sincronizza» lo spegne; riacceso, l'altro si riallinea. Sotto i 960 px due schede «Prima»/«Dopo» alternano i pannelli senza chiuderli. Le scorciatoie di zoom del menu vanno al pannello mostrato o a quello che guida. |
| **Mostra nella cartella** | «Mostra nella cartella». | `bridge.revealFile(path)` → `files:reveal`: il main accetta solo percorsi del registro ancora presenti e chiama `shell.showItemInFolder`; per un'uscita a cartella il percorso è il primo file prodotto. Un rifiuto arriva come busta d'errore tradotta, sotto l'esito che resta. |

Casi particolari:

- **Uscita non PDF** (`formfields`, JSON): solo «Mostra nella cartella».
- **Più file in ingresso** (`merge`) o **più file in uscita** (`split`,
  `splitbookmarks`, `bates`): niente «Confronta».
- **Risultato sopra l'originale**: niente «Confronta» (lo impedisce già il
  motore, ma la regola non si fida).
- **Visualizzatore spento**: niente «Apri» né «Confronta»; «Mostra nella
  cartella» resta.

```mermaid
flowchart LR
    S[Esito riuscito<br/>resultActions] -->|PDF singolo| A[Apri<br/>ViewerDialog]
    S -->|cartella| L[Elenco dei primi 5<br/>e altri N] --> A
    S -->|1→1 PDF| C[Confronta<br/>ViewerCompare<br/>Prima / Dopo]
    S --> R[Mostra nella cartella<br/>files:reveal<br/>registro] --> F[shell.showItemInFolder]
    C -->|Sincronizza| C
```

## 1.7 Invito mensile a donare

Dal 2026-12-07 (PRD-118, studio [`studi/DONAZIONI.md`](studi/DONAZIONI.md)).
Non si può disattivare; PDFix funziona allo stesso modo, che si doni o no.

| Momento | Cosa vede l'utente | Che cosa succede nel codice |
|---|---|---|
| **Primo avvio dopo l'installazione** | Nulla: l'app si prova prima. | `App.vue` chiama `bridge.appeal()` dopo il montaggio; `app:appeal` aspetta `whenWindowShown()` (fine dello splash), poi `answerAppeal` → `donationAppealDecision(null, now)` = `{show:false, record: mese corrente}`: il mese finisce in `settings.json` (`donationAppeal.lastMonth`). |
| **Altri avvii nello stesso mese** | Nulla. | Stesso mese → `{show:false, record:null}`. Anche con l'orologio indietro. |
| **Ogni elaborazione riuscita** | Nulla. | `pdf:run` con `ok` → `countProcessed` aumenta il contatore del mese e il totale, solo in locale (non per la diagnostica). |
| **Prima accensione di un mese nuovo** | Dopo lo splash, a finestra visibile, l'invito: lettera di Lorenzo, elaborazioni del mese concluso, tre punti, «in arrivo», importi 5/10/25/50 €, «Altro importo», «Non ora». | Mese nuovo → `{show:true}`; il mese si registra **prima** della risposta, quindi un crash non lo fa ricomparire. Se è aperto un altro dialogo, il visualizzatore o un'elaborazione, `App.vue` tiene la risposta (`pendingAppeal`) e apre `DonationAppeal.vue` appena tutto è libero. |
| **Sceglie un importo / «Altro importo»** | Si apre PayPal nel browser; nell'invito un ringraziamento con «Chiudi». | `bridge.donate(10)` → `app:donate`: il main accetta solo 5, 10, 25, 50 (o nessun importo) e apre `…/paypalme/<utente>/10EUR` con `shell.openExternal`. PDFix non sa se il pagamento avviene. |
| **«Non ora», ✕, Esc, velo** | L'invito si chiude; si rivede il mese dopo. | Nessuna scrittura: il mese era già registrato. |

```mermaid
flowchart TD
    A([Avvio]) --> B[Splash] --> C[Finestra visibile<br/>whenWindowShown]
    C --> D{donationAppealDecision<br/>lastMonth, now}
    D -->|primo avvio| E[registra il mese<br/>nessun invito]
    D -->|stesso mese o orologio indietro| F[nessun invito]
    D -->|mese nuovo| G[registra il mese] --> H{dialogo, visualizzatore<br/>o elaborazione aperti?}
    H -->|sì| H
    H -->|no| I[DonationAppeal]
    I -->|importo o Altro importo| J[app:donate → PayPal<br/>ringraziamento]
    I -->|Non ora / ✕ / Esc| K[chiuso fino al mese dopo]
```

Sotto test l'invito non compare mai (`isAutomated()`), salvo
`PDFIX_E2E_APPEAL=1`; `PDFIX_E2E_NOW` (data ISO) sposta l'orologio
(`e2e/donation-appeal.spec.js`).

---

# Parte 2 — Flusso di sviluppo

## 2.1 Regole che valgono sempre

1. **Commit, push e tag li fa solo Lorenzo.** Nessun agente, script o
   automazione esegue `git commit`, `git push`, `git tag`, né comandi che creano
   o pubblicano commit (`amend`, `rebase`, `merge`, `cherry-pick`). Chi lavora
   per conto suo (umano o agente) a fine lavoro **elenca i file modificati e
   nuovi** e ricorda `git add -A` se ci sono file non tracciati.
2. **Costruire non cambia la versione.** Un bump avviene solo su richiesta
   esplicita di Lorenzo. Gli script `package:*` e `certify:linux` non bumpano;
   bumpano solo `version:bump` e i `dist:bump*` (§2.7). In CI la versione
   arriva dal commit, mai da un bump (`PDFIX_NO_BUMP: '1'` e `CI` bloccano
   comunque `version-bump.js`).
3. **I test end-to-end non girano mai sul display reale.** Sotto Linux
   `npm run test:e2e` passa da `scripts/run-e2e.js`, che si avvolge da solo in
   `xvfb-run -a` (anche da IntelliJ); `run-packaged-e2e.js` fa lo stesso. Chi
   lancia Playwright direttamente usa `xvfb-run -a <comando>`: sulla macchina
   di sviluppo una finestra Electron sul display reale fa cadere la sessione
   Wayland.
4. **Nessuna rete**, né a runtime né nei test (PLAN §3.2).
5. **Il motore è un bundle unico** (`vite.engine.config.js`, `ssr.noExternal:
   true`): niente `node_modules` nel pacchetto, niente dipendenze native; file
   binari di una dipendenza solo tramite `build.extraResources` (PLAN §3.2).
6. **Ogni funzionalità è disattivabile** (`optional: true`).
7. **Tre livelli di test per ogni storia**: unitario, motore, end-to-end.
8. **Documentazione aggiornata a ogni funzionalità nuova** (vedi §2.11).

## 2.2 Dalla storia alla release

```mermaid
flowchart LR
    S[Storia<br/>PLAN.md §7+] --> C[Catalogo + modulo<br/>+ registrazione + i18n]
    C --> T[Test unit, core, e2e<br/>e2e sotto xvfb-run -a]
    T --> D[Documentazione<br/>docs/ + README + CHANGELOG Unreleased]
    D --> L[npm run package:linux<br/>build certificata senza bump]
    L --> R[Revisione e commit<br/>solo Lorenzo]
    R --> CI[CI su push:<br/>Linux, Windows, macOS]
    CI --> B[Bump su richiesta di Lorenzo<br/>commit + tag vX.Y.Z]
    B --> RL[Workflow Release:<br/>pacchetti, verifiche, GitHub Release]
```

L'ordine degli sprint è in PLAN §14 (rischio crescente: prima ciò che si fa con
quello che c'è, poi librerie nuove, per ultimo ciò che cambia pacchetto e
architettura). Lo stato aggiornato è in PLAN §18: sprint 1–7 completati. Gli
sprint futuri (8 OCR, 9A/9B visualizzatore, 10–23 editing) sono nella roadmap
unica di §2.14.

## 2.3 Setup

Requisiti: **Node.js ≥ 20.19.0** e **npm ≥ 9** (`engines` in `package.json`; la
CI usa Node 20). Per gli e2e sotto Linux serve `xvfb`. Per il packaging Linux
certificato servono `fakeroot`, `dpkg-dev`, `rpm`, `cpio`, `squashfs-tools` e
`xvfb` (`package-linux.js` controlla gli strumenti prima di partire ed elenca i
pacchetti mancanti); `bubblewrap` per la sandbox (senza, i controlli girano con
il solo `PATH` disattivato, salvo `PDFIX_REQUIRE_BWRAP=1`); `lintian` è
facoltativo e, se presente, `verify:deb` lo usa.

```bash
sudo apt install fakeroot dpkg-dev rpm cpio squashfs-tools xvfb bubblewrap lintian
```

```bash
npm install          # lo script "prepare" attiva da solo le guardie di git
npm run hooks:install   # solo se le guardie risultano non attive
```

`prepare` esegue `scripts/install-hooks.js`, che imposta
`git config core.hooksPath .githooks` (saltato in CI e fuori da un repository).

Le configurazioni di avvio di IntelliJ sono versionate in
`.idea/runConfigurations/`. «Build pacchetti Linux (certificata, senza bump)»
esegue `package:linux`.

## 2.4 Comandi quotidiani

Tutti verificati su `package.json`.

| Comando | Cosa fa | Note |
|---|---|---|
| `npm run dev` | Vite su `127.0.0.1:5173` + Electron che carica quell'URL (ricarica a caldo). | Apre una finestra reale: uso interattivo di Lorenzo. Un agente non lo lancia sul display reale. |
| `npm run build` | `clean-dist` + `build:renderer` (→ `dist/renderer`) + `build:engine` (→ `dist/engine/engine.cjs`). | Prerequisito di e2e e packaging. |
| `npm run build:renderer` / `npm run build:engine` | Le due metà della build, separate. | |
| `npm start` | `build` e avvio dell'applicazione. | Finestra reale, come `dev`. |
| `npm run icons` | Rigenera le icone da `build/icon.png` (usa `sharp`, dipendenza di build). | |
| `npm run test:unit` | Vitest sui componenti Vue (`client/tests/**/*.test.js`, ambiente `happy-dom`). | |
| `npm run test:core` | `node --test test/`: motore, operazioni, pipeline di packaging, impostazioni. | Il più usato. |
| `npm run test:e2e` | `build` + `scripts/run-e2e.js` → Playwright sull'applicazione dai sorgenti. | Sotto Linux si avvolge da solo in `xvfb-run -a` (`PDFIX_E2E_VIRTUAL=1` se l'avvolgimento è già fatto); senza `xvfb-run` si ferma. Argomenti dopo `--` passano a Playwright. |
| `npm test` | `test:unit` + `test:core` + `test:e2e` in fila. | L'e2e va sotto display virtuale da solo, come sopra. |
| `npm run version:show` | Mostra versione corrente e versione che una build userebbe; **non scrive nulla** (`--no-bump --dry-run`). | Sicuro. |
| `npm run verify:version` | Coerenza della versione nei quattro file, letti dall'indice di git. | Stesso controllo del pre-commit. |
| `npm run verify:packaging` | Guardia di coerenza prima di electron-builder (versioni, changelog, manutentore, icone, build). | |
| `npm run package:prepare` | `icons` + `build` + `verify:packaging`. Nessun bump. | |
| `npm run package:linux` | Build Linux certificata, senza bump (§2.7). | Lunga: su una macchina condivisa, `heavy-guard run <etichetta> -- npm run package:linux`. |

Esecuzioni mirate:

```bash
node --test test/operations.test.mjs                     # un file di test del motore
npx vitest run --config vitest.config.js client/tests/OperationDialog.test.js
npm run test:e2e -- e2e/operations.spec.js:137                  # un solo e2e (build inclusa)
```

## 2.5 Aggiungere un'operazione

Procedura completa in **PLAN §4** (nove passi, da seguire alla lettera).
Sintesi, con i file reali:

| Passo | File | Cosa |
|---|---|---|
| 1 | `core/catalog.js` | Descrittore nell'array `OPERATIONS` (l'ordine è quello della pulsantiera): `name`, `label`, `description`, `group` (uno degli id di `OPERATION_GROUPS`), `minFiles`, `maxFiles`, `supportsPdfA`, `forcesPdfA`, `defaultFileName`, `optional`, `params`; se serve `inputExtensions`, `outputMode: 'directory'`, `outputExtensions`, `inspect`, `hidden`. |
| 2 | `core/operations/<nome>.js` | `...operationDescriptor('<nome>')` + `run({ files, output, outputDir, pdfa, params, onProgress })`; funzioni pure esportate a parte; errori con `throw engineError('<codice>', params)` di `core/errors.js` (codice stabile, modello italiano in `ERROR_MESSAGES`); `onProgress` solo ogni tanto. `pdfa` arriva vero solo se il descrittore ha `supportsPdfA` o `forcesPdfA`. Un'operazione che riempie una cartella restituisce `output` (la cartella), `outputs` e `parts` (`writeParts` in `core/pdf/document.js`). |
| 3 | `core/engine.js` | Import e voce in `builtinOperations`. Dimenticarlo dà «Operazione non valida». |
| 4 | `client/src/i18n/it.js` **e** `en.js` | `operations.<nome>.label/description`, `params.<nome>.<key>.label/help`, `errors.<codice>` per ogni codice nuovo (il modello italiano identico a `ERROR_MESSAGES`, stessi segnaposti `{nome}` in inglese). Stesse chiavi nelle due lingue (test di parità in `client/tests/i18n.test.js` ed `errors.test.js`). |
| 5 | `core/pdf/` | Helper condivisi solo se servono a più operazioni (`images.js`, `imposition.js`, `text.js`, `layout.js`, `savePdfA` in `pdfa.js`…). |
| 6 | `test/operations.test.mjs` | Test unitari delle funzioni pure. |
| 7 | `test/operations.test.mjs` | Test del motore con `runRequest`, che **rilegge il file prodotto**. Un meta-test in `test/engine.test.mjs` fallisce se un'operazione del catalogo non compare in almeno un test del motore (`operation: '<nome>'`). |
| 8 | `e2e/operations.spec.js` (o uno spec dedicato) | Test end-to-end sull'app vera; i controlli dei parametri hanno `data-testid="param-<key>"`. |
| 9 | Documentazione | Vedi §2.11. |

Tipi di parametro gestiti oggi da `OperationDialog.vue`: `text`, `password`,
`textarea`, `number`, `choice`, `file`, `placement`, `boolean` (PLAN §4 elenca
solo i primi quattro). Un tipo nuovo richiede di toccare `OperationDialog.vue`;
un canale IPC nuovo richiede `electron/ipc/*.js` **e** `electron/preload.cjs`.

Oltre il confine IPC passano solo dati semplici: un array preso da un oggetto
reattivo va copiato (`[...param.accept]`), altrimenti «An object could not be
cloned» (PLAN §18, note degli sprint 3 e 4).

Verifica finale della storia:

```bash
npm run test:core
npm run test:unit
npm run test:e2e        # sotto Linux già in xvfb-run -a
```

## 2.6 Test

| Livello | Comando | Dove | Configurazione |
|---|---|---|---|
| Unitario (interfaccia) | `npm run test:unit` | `client/tests/` (304 test) | `vitest.config.js`: `happy-dom`, `@vue/test-utils` forzato alla build ESM per non caricare due copie di Vue; `vuedraggable` risolto al sorgente ESM come nella build. pdf.js non gira sotto happy-dom: si sostituisce il loader `client/src/viewer/engine/pdfjs.js` con `vi.mock`. |
| Motore e pipeline | `npm run test:core` | `test/*.test.mjs` (346 test) | `node --test`. Copre anche sicurezza del main (`main-security`), packaging (`packaging-verification`, `release-packaging`), ambiente di sviluppo e impostazioni. Alcuni test di packaging si escludono da soli se mancano gli strumenti dell'host. |
| End-to-end (sorgenti) | `npm run test:e2e` | `e2e/*.spec.js` (117 test) | `scripts/run-e2e.js` + `playwright.config.js`: un solo worker, niente parallelismo, timeout 90 s, `retries: 1` solo in CI. Ogni sessione chiusa con `close()` fallisce se la Content-Security-Policy ha bloccato qualcosa (`watchContentSecurityPolicy` in `e2e/helpers.js`). |
| End-to-end (cartella unpacked) | `npm run test:e2e:packaged` | stessa suite | Usa la cartella unpacked della piattaforma (o `PDFIX_E2E_EXECUTABLE`). |
| End-to-end (formato) | `npm run test:e2e:deb`, `:rpm`, `:appimage`, `:snap`, `:nsis`, `:dmg` | stessa suite | Apre l'artefatto della versione corrente lontano dal percorso di installazione: payload estratto per deb/rpm/AppImage/snap, installazione silenziosa in una cartella temporanea e disinstallazione per NSIS, `.app` copiata dal `.dmg` dell'architettura corrente. Con `-- --isolated` toglie il `PATH` dell'host e sotto Linux avvia in sandbox `bwrap` (`PDFIX_REQUIRE_BWRAP=1`: sandbox obbligatoria). |
| Runtime inclusi | `npm run smoke:packaged` | `scripts/smoke-packaged.js` | Per ogni artefatto della versione corrente: apertura rilocata, `ldd` con `LC_ALL=C` sotto Linux, motore impacchettato che produce un PDF/A con `PATH` disattivato, in `bwrap` dove possibile. |

**Regola fissa: ogni comando che avvia Electron gira sotto display virtuale** —
mai sul display reale. `test:e2e` e `run-packaged-e2e.js` lo garantiscono da
soli sotto Linux; per Playwright lanciato a mano serve `xvfb-run -a`. Le tracce
dei fallimenti finiscono in `test-results/`. Su una macchina condivisa con
altri lavori pesanti si può avvolgere build ed e2e in
`heavy-guard run <etichetta> -- <comando>`, se la macchina ce l'ha (non
obbligatorio, non esiste in CI).

Quando un test fallisce, distinguere sempre e dirlo esplicitamente:

- **regressione vera** — il comportamento è cambiato rispetto a quanto il test
  documenta;
- **problema d'ambiente** — display virtuale mancante, strumenti di packaging
  assenti, `/tmp` pieno, `release/` con artefatti di un'altra versione, e così
  via.

Una modifica che tocca funzioni esistenti richiede l'intera suite e2e, non solo
i test della parte toccata.

## 2.7 Build Linux certificata in locale

### Quali script bumpano la versione

| Script | Bump? | Cosa fa |
|---|---|---|
| `npm run package:linux` | No | Build e certificazione Linux in un solo comando (sotto). |
| `npm run certify:linux` | No | Solo la certificazione, su quello che c'è già in `release/`. |
| `npm run package:win` | No | `package:prepare` + `electron-builder --win --publish never`: installer NSIS e portabile x64. Certificazione in CI (§2.8). |
| `npm run package:mac` | No | `package:prepare` + `electron-builder --mac --publish never`: dmg e zip, x64 e arm64 (solo su macOS). Certificazione in CI (§2.8). |
| `npm run package:prepare` | No | Icone, build, guardia di coerenza. |
| `npm run version:show` | No | `--no-bump --dry-run`: non scrive. |
| `npm run version:bump` | Sì (patch) | Riscrive `package.json`, `package-lock.json` e, per una versione nuova, consolida `CHANGELOG.md` (`[Unreleased]` → sezione datata) e aggiunge un record a `release-history.json`. Arma `scripts/.release-pending.json`. `-- --minor`, `-- --major`, `-- --set X.Y.Z` per gli altri casi. |
| `npm run dist:bump` | Sì | `version:bump` + `package:prepare` + electron-builder per la piattaforma corrente. |
| `npm run dist:bump:linux` | Sì | `version:bump` + `package:linux`. |
| `npm run dist:bump:win` / `dist:bump:mac` | Sì | `version:bump` + `package:win` / `package:mac`. |
| `npm run dist:bump:all` | Sì | `version:bump` + `package:prepare` + electron-builder Linux e Windows. |

I `dist:bump*` si usano solo per una release chiesta da Lorenzo (§2.10).
`bumpDisabledByEnvironment()` in `scripts/version-bump.js` blocca comunque il
bump se `PDFIX_NO_BUMP=1` o `CI` è impostata.

### Il comando

```bash
npm run package:linux
# su una macchina condivisa con altri lavori pesanti, se c'è la guardia:
heavy-guard run pdfix-package -- npm run package:linux
```

`scripts/package-linux.js` controlla prima gli strumenti dell'host (§2.3), poi
esegue i passi nell'ordine; il primo che fallisce ferma la catena:

1. `package:prepare`: icone, build, guardia di coerenza.
2. electron-builder per i target Linux del manifesto (`deb`, `rpm`, `AppImage`,
   `snap`); l'hook `afterAllArtifactBuild` rende conforme il .deb (sotto
   `fakeroot`) e ripara lo snap.
3. `verify-release-artifacts.js`: ogni formato dichiarato è stato prodotto.
4. Certificazione di formato: `verify-deb.js` (policy Debian, permessi,
   control, `lintian` se c'è), `verify-rpm.js`, `snap-finalize.js`
   (immagine snap).
5. `smoke-packaged.js`: runtime inclusi su una copia rilocata, `ldd` con
   `LC_ALL=C`, motore impacchettato che produce un PDF/A con `PATH` vuoto,
   in sandbox `bwrap` dove possibile.
6. `run-packaged-e2e.js --<formato> --isolated` per deb, rpm, AppImage e snap:
   la suite e2e completa sul payload estratto, con `PATH` dell'host
   disattivato, in `bwrap` e sotto `xvfb-run -a`.
7. Sempre, anche dopo un fallimento: `version-guard.js` confronta i quattro
   file della versione con l'impronta presa all'inizio. Una differenza fa
   fallire la catena.

Alla fine stampa l'esito di ogni passo con la durata. `npm run certify:linux`
salta i passi 1–2.

I temporanei vanno su disco, in `~/.cache/pdfix-build/tmp` (o
`PDFIX_BUILD_TMPDIR`), passato come `TMPDIR` a ogni passo: `/tmp` è un tmpfs da
circa 7,8 GB e non basta all'estrazione di quattro pacchetti. Gli artefatti
escono in `release/` con nome `pdfix_v<versione>_<arch>.<ext>`; gli script di
verifica scelgono sempre quelli della versione corrente (`pickArtifact`), non
il primo file che trovano.

Esito atteso: tutti i passi verdi, versione invariata. Come controllo in più,
`git diff --exit-code -- package.json package-lock.json CHANGELOG.md
release-history.json` non mostra differenze introdotte dalla build.

Note pratiche:

- **`LC_ALL=C`** quando uno script interpreta l'output di `ldd` o di altri
  strumenti di sistema: su questa macchina rispondono in italiano.
  `smoke-packaged.js` lo fa già.
- Se una build di release precedente ha consumato un numero senza produrre
  artefatti, `scripts/.release-pending.json` fa riusare quel numero al bump
  successivo; l'hook `afterAllArtifactBuild` lo cancella a build riuscita. Il
  file è ignorato da git.
- Quando la modifica tocca packaging, risorse incluse, script di build o
  workflow, `package:linux` va eseguito e il suo esito riportato, senza
  aspettare che venga chiesto.

## 2.8 CI: Windows e macOS

La CI è la **fonte di verità** per Windows e macOS: non si dichiara verde una di
queste piattaforme senza l'esito della run.

| Workflow | Quando parte | Cosa fa |
|---|---|---|
| **CI** (`ci.yml`) | push su `main`/`master`, pull request, manuale | Matrice `ubuntu-latest`, `windows-latest`, `macos-latest`: `npm ci`, `build`, `test:unit`, `test:core`, `test:e2e` (su Linux `run-e2e.js` si avvolge in `xvfb-run`). Job separato «Coerenza del packaging»: `package:prepare` + `version:show`. Nessun pacchetto. |
| **Release** (`build.yml`) | tag `v*`, manuale | Job `validate` (test completi su Linux) → job «Pacchetti Linux/Windows/macOS» (`PDFIX_NO_BUMP: '1'`): su Linux `npm run package:linux` con `PDFIX_REQUIRE_BWRAP=1` (lo stesso comando del locale); su Windows e macOS impronta dei file della versione, `package:win` / `package:mac`, `verify:artifacts`, `smoke:packaged`, e2e isolata (`test:e2e:nsis -- --isolated` / `test:e2e:dmg -- --isolated`), controllo che la versione non sia cambiata → job «Pubblicazione su GitHub» solo sui tag: GitHub Release con note estratte da `CHANGELOG.md`. |

Artefatti per piattaforma, come dichiarati in `package.json`:

| Piattaforma | Artefatti | Certificazione |
|---|---|---|
| Linux | AppImage, `.deb`, `.rpm`, `.snap` (x64) | In locale (§2.7) e in CI, con lo stesso `package:linux` |
| Windows | Installer NSIS `pdfix_v<versione>_x64_setup.exe` (per utente, senza diritti di amministratore, cartella a scelta) e portabile `pdfix_v<versione>_x64_portable.exe` | CI, job «Pacchetti Windows»: `verify:artifacts`; `smoke:packaged` (motore dall'app installata dall'installer e dal portabile rilocato, `PATH` disattivato); e2e sull'app installata in silenzio in una cartella temporanea, poi disinstallata |
| macOS | `.dmg` e `.zip`, x64 e arm64, non firmati | CI, job «Pacchetti macOS»: `verify:artifacts` (pretende entrambe le architetture); `smoke:packaged` sulla `.app` copiata da ogni `.dmg` e `.zip` (l'Intel tramite Rosetta); e2e sulla `.app` estratta dal `.dmg` dell'architettura del runner |

Cosa guardare nella run:

- **CI** → i tre job «Test (windows-latest)», «Test (macos-latest)»,
  «Test (ubuntu-latest)» e «Coerenza del packaging».
- **Release** → «Pacchetti Windows» e «Pacchetti macOS», in particolare i passi
  «Verifica che ogni formato dichiarato sia stato prodotto», «Runtime inclusi
  dopo la rilocazione», «Test end-to-end sull'applicazione installata
  dall'installer NSIS» / «Test end-to-end sulla .app estratta dal .dmg» e «La
  build non ha cambiato la versione». Per Linux, il passo «Build Linux
  certificata». In caso di fallimento le tracce Playwright sono negli
  artefatti `e2e-traces-<piattaforma>` (7 giorni); i pacchetti in
  `pdfix-<piattaforma>` (14 giorni).

## 2.9 Guardie di git

Versionate in `.githooks/`, attivate da `npm install` (`prepare`) o da
`npm run hooks:install`:

| Hook | Comando | Che cosa blocca |
|---|---|---|
| `pre-commit` | `node scripts/verify-committed-version.js --staged` | Un commit in cui `package.json`, `package-lock.json`, `release-history.json` e `CHANGELOG.md` non dichiarano la stessa versione **nell'indice**. |
| `pre-push` | `node scripts/verify-committed-version.js --head` | Lo stesso controllo su `HEAD`, prima del push. |

I quattro file della versione vanno sempre committati insieme. Il messaggio
d'errore cita `--no-verify`: aggirare la guardia sposta il fallimento sul runner
della release, quindi non va fatto.

## 2.10 Release

Ogni passo che crea commit, tag o push è **di Lorenzo**.

1. `CHANGELOG.md` ha le voci della release sotto `## [Unreleased]` (l'unica
   sezione scritta a mano).
   - *Dallo Sprint 8 (OCR):* i dati di lingua incorporati nel pacchetto vanno
     tenuti aggiornati. Prima del bump lanciare `npm run ocr:update-data`
     (con rete, a mano) e, se cambia qualcosa, annotarlo nel CHANGELOG con la
     dimensione del pacchetto prima e dopo; se non si aggiorna, scrivere perché
     (PLAN §12.5).
2. **Solo su richiesta esplicita di Lorenzo**, il bump:
   `npm run version:bump` (patch; `-- --minor`, `-- --major` o
   `-- --set X.Y.Z` per gli altri casi). Consolida il changelog, aggiorna lo
   storico e stampa l'elenco dei file da committare insieme.
   In alternativa `npm run dist:bump:linux` fa bump + `package:linux` in un
   colpo solo (`dist:bump:win`, `dist:bump:mac`, `dist:bump`, `dist:bump:all`
   per le altre combinazioni): bumpa, quindi vale lo stesso vincolo.
3. Build Linux certificata (`npm run package:linux`, §2.7) sulla versione
   appena fissata; non bumpa una seconda volta.
4. Lorenzo committa i quattro file della versione (le guardie lo verificano),
   crea il tag `vX.Y.Z` e fa push di commit e tag.
5. Il tag avvia **Release**: pacchetti delle tre piattaforme, verifiche, GitHub
   Release. Windows e macOS sono pronti solo con quei job verdi.
6. Aggiornare PLAN §18 (stato di avanzamento) se si è chiuso uno sprint.

## 2.11 Definition of done

Una storia è finita quando **tutte** le righe sono vere (PLAN §13, più gli
obblighi documentali e di certificazione di questo progetto).

**Codice**

- [ ] Il descrittore è nel catalogo e l'operazione è registrata in `core/engine.js`.
- [ ] Le funzioni pure sono esportate e hanno test unitari che non toccano il disco.
- [ ] Esiste un test di motore che esegue `runRequest` e **rilegge il file prodotto**.
- [ ] Esiste un test end-to-end che passa dall'interfaccia vera.
- [ ] Le chiavi di traduzione esistono in italiano **e** in inglese, comprese le
      `errors.<codice>` dei codici d'errore nuovi.
- [ ] Gli errori sono `engineError(codice, params)` con il modello italiano in
      `core/errors.js`; il messaggio dice cosa è andato storto e cosa può fare
      l'utente.
- [ ] Ogni controllo nuovo dell'interfaccia usa i token di `client/src/style.css`
      e `tailwind.config.js`, è raggiungibile da tastiera con focus visibile, ha
      un'etichetta e rispetta `prefers-reduced-motion` (`DESIGN-BRIEF.md`).
- [ ] Un percorso di file che arriva dal renderer passa dal registro dei
      documenti; un canale IPC nuovo non legge percorsi arbitrari.
- [ ] Nessuna richiesta di rete introdotta.
- [ ] Una dipendenza nuova è JavaScript puro, oppure i suoi file binari sono in
      `extraResources` e la guardia di coerenza li verifica.

**Test**

- [ ] `npm run test:unit` verde.
- [ ] `npm run test:core` verde.
- [ ] `npm run test:e2e` verde (sotto Linux gira in `xvfb-run -a` da solo; mai sul
      display reale).
- [ ] Se la modifica tocca packaging, risorse incluse, script o workflow:
      `npm run package:linux` verde (versione invariata compresa) e
      indicazione dei job CI da controllare per Windows e macOS (§2.8).

**Documentazione (obbligatoria a ogni funzionalità nuova)**

- [ ] `docs/PRD.md` — se cambia un requisito di prodotto o la roadmap.
- [ ] `docs/TRD.md` — requisiti tecnici e architettura aggiornati.
- [ ] `docs/WORKFLOW.md` — questo documento: flusso utente, comandi, procedure.
- [ ] `docs/DESIGN-BRIEF.md` — interfaccia, componenti, stati, temi.
- [ ] `docs/BACKEND-SCHEMA.md` — catalogo, parametri, canali IPC, formati di uscita.
- [ ] `docs/studi/VIEWER.md`, `docs/studi/EDITING.md` — se la storia tocca il
      visualizzatore o l'editing (o li rende superati in un punto).
- [ ] `docs/README.md` — se cambia l'elenco delle divergenze o dei problemi
      noti, o la roadmap.
- [ ] `README.md` — la funzionalità dal punto di vista di chi la usa, in inglese.
- [ ] `CHANGELOG.md` — voce sotto `## [Unreleased]`, in italiano, su cosa può
      fare l'utente adesso.

**Consegna**

- [ ] Elenco dei file modificati e nuovi consegnato a Lorenzo (con promemoria
      `git add -A` se ci sono file non tracciati). Nessun commit, push o tag
      fatto da altri.

## 2.12 Quando qualcosa non va

Sintesi di PLAN §16.

- **Il motore senza interfaccia.** `runRequest` di `core/engine.js` si chiama da
  uno script Node e mostra l'errore vero, senza IPC.
- **Dentro un PDF.** Salvato senza object stream (come fa `saveDocument`) è in
  gran parte testo: `grep -a "/Outlines"`, `grep -a "pdfaid:part"`,
  `grep -ac "/Type /Page"`.
- **Un e2e fallito.** Tracce in `test-results/`; per rieseguirne uno:
  `npm run test:e2e -- e2e/<file>.spec.js:<riga>`.
- **Un errore mostrato in italiano con l'interfaccia in inglese.** Il codice
  non ha la chiave `errors.<codice>` in `en.js`, oppure l'errore non ha codice
  (`internal`: viene da una libreria, il testo resta quello originale).
- **«File non autorizzato».** Il percorso non è nel registro dei documenti: nei
  test e2e va passato dalle fixture dell'automazione (`fixtureOpenPaths`,
  `fixtureParamFile`, cartella di trascinamento), non scritto a mano.
- **Il comando non compare.** Nell'ordine: registrato in `core/engine.js`?
  `hidden: true`? Disattivato nelle preferenze? Estensioni dei file accettate?
- **Etichetta mostrata come `operations.qualcosa.label`.** Manca la chiave di
  traduzione.
- **Un e2e sul pacchetto collauda la versione sbagliata.** `release/` conserva
  le build precedenti: gli script scelgono per versione corrente, ma se la
  versione corrente non ha artefatti il comando fallisce con «artefatto non
  trovato».
- **Spazio esaurito durante packaging o e2e sui pacchetti.** `/tmp` è un tmpfs:
  `package:linux` usa già `~/.cache/pdfix-build/tmp`; per gli script lanciati a
  mano, `TMPDIR` su disco (§2.7).
- **`bwrap` non crea la sandbox.** Su Ubuntu 24.04 i namespace utente non
  privilegiati sono limitati da AppArmor: la CI li riabilita con
  `sysctl kernel.apparmor_restrict_unprivileged_userns=0`. In locale, senza
  `PDFIX_REQUIRE_BWRAP=1`, i controlli girano con il solo `PATH` disattivato e
  lo dicono.

## 2.13 Lacune note e proposte

Le lacune elencate qui fino alla revisione del 2026-12-06 (nessuno script di
packaging senza bump, configurazione IntelliJ che bumpava, niente `.rpm`,
Windows senza installer, certificazione Windows e macOS sulle cartelle non
impacchettate, smoke test senza `PATH` disattivato né `bwrap`) sono chiuse:
§2.7 e §2.8. Restano:

- **Artefatti non firmati.** macOS (`identity: null`) e Windows non hanno
  certificato: al primo avvio il sistema chiede conferma (README, sezione
  dell'installazione). Proposta da decidere con Lorenzo.
- **e2e su un solo `.dmg` per run.** La suite gira sulla `.app` dell'architettura
  del runner; l'altra architettura ha solo lo smoke test (sotto Rosetta).

## 2.14 Roadmap

Roadmap unica, identica in tutti i documenti di `docs/` (dettaglio e SP in
[`TRD.md` §11.0](TRD.md#110-roadmap-unica-comune-a-tutti-i-documenti-di-docs)):

| Sprint | Contenuto | Studio |
|---|---|---|
| 8 | OCR e testo ricercabile | PLAN §12 |
| 9A, 9B | Visualizzatore PDF interno (60 SP) | [`studi/VIEWER.md` §12](studi/VIEWER.md#12-piano-sprint-9a-e-9b) |
| 10–23 | Editing, fasi 0–5 (365 SP) | [`studi/EDITING.md` §7](studi/EDITING.md#7-piano-a-storie) |

Ordine di esecuzione proposto: 9A → 9B → 8 → 10 … 23 (da confermare con
Lorenzo). Ogni storia di questi sprint segue la Definition of done di §2.11; il
visualizzatore e l'editor non sono operazioni del catalogo, quindi le righe
«descrittore nel catalogo» e «test con `runRequest`» si sostituiscono con le
aggiunte di VIEWER §12 ed EDITING §7.1.

## 2.15 Manutenzione del documento

Questo documento **va aggiornato a ogni nuova funzionalità** che cambia il
percorso dell'utente o il modo di lavorare:

- **Flusso utente** (Parte 1): passo nuovo o diverso, canale IPC nuovo nel
  percorso, nuova schermata (per esempio il visualizzatore) → §1.1–§1.4 e i due
  diagrammi.
- **Script npm o workflow CI** aggiunti, rinominati o cambiati → §2.4, §2.6,
  §2.7, §2.8; ricontrollare ogni comando su `package.json`.
- **Target di packaging** → tabella degli artefatti di §2.8, passi di §2.7 e
  §2.13. I commenti di `.github/workflows/*.yml` citano §2.1, §2.8 e §2.10:
  se i numeri cambiano, vanno aggiornati anche lì.
- **Definition of done** o regole del progetto → §2.1 e §2.11, allineati a
  `TRD.md` §9.
- **Roadmap** → §2.14 insieme a `TRD.md` §11.0 e agli studi.
- Aggiornare la riga «Ultimo allineamento al codice» in testa.
