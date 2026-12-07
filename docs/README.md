# Documentazione tecnica di PDFix

> Ultimo allineamento al codice: 2026-12-07, versione 1.3.5 (Sprint 9B del
> visualizzatore e invito mensile a donare, `CHANGELOG.md` sezione `[1.3.5]`).

Indice dei documenti in `docs/`. I requisiti di prodotto stanno in
[`PRD.md`](PRD.md), che è la fonte ufficiale: è stato scritto a posteriori, sul
prodotto già esistente, ed è allineato al codice come gli altri documenti.
`README.md` descrive il prodotto dal lato dell'utente, `PLAN.md` (interno,
escluso da git) il piano di sviluppo.
Fonte di verità, nell'ordine: il codice (`core/`, `electron/`, `client/src/`,
`scripts/`, `.github/workflows/`, `package.json`), poi `PRD.md`, `PLAN.md`,
`README.md`, `CHANGELOG.md`. Se un documento e il codice divergono, vale il
codice e il documento va corretto.

## Documenti

| Documento | Scopo | Quando aggiornarlo |
|---|---|---|
| [`PRD.md`](PRD.md) | Requisiti di prodotto: visione, utenti, obiettivi, perimetro, requisiti per area, requisiti trasversali, roadmap, rischi, domande aperte. | Ogni funzione nuova o ritirata, ogni cambio di perimetro, piattaforma o roadmap. |
| [`TRD.md`](TRD.md) | Requisiti tecnici con ID stabili: architettura, contratti IPC, requisiti per area, non funzionali, packaging, test, Definition of Done, roadmap unica (§11.0). | Ogni nuova operazione, canale, preferenza, dipendenza, target o cambio di pipeline; ogni funzione futura che diventa storia. |
| [`WORKFLOW.md`](WORKFLOW.md) | Flusso utente (dal file al risultato) e flusso di sviluppo: comandi, test, build Linux certificata senza bump, CI, release, Definition of done. | Ogni cambio al percorso dell'utente, agli script npm, ai workflow o alle regole di lavoro. |
| [`DESIGN-BRIEF.md`](DESIGN-BRIEF.md) | Design system (token semantici in `client/src/style.css` e `tailwind.config.js`), componenti, interazioni, accessibilità con contrasti calcolati, i18n, regole per le schermate nuove, direzione di design di visualizzatore ed editor, debiti di design. | Ogni componente, token, stato, colore, scorciatoia, icona o stringa nuova; ogni debito risolto. |
| [`BACKEND-SCHEMA.md`](BACKEND-SCHEMA.md) | Contratto del backend: API del preload, 17 canali IPC, registro dei documenti, protocollo del processo figlio, schema dei descrittori e dei parametri, operazioni, codici d'errore, preferenze, percorsi, estensioni previste. | Nello stesso cambiamento che tocca catalogo, IPC, motore, errori, preferenze o percorsi. |
| [`studi/VIEWER.md`](studi/VIEWER.md) | Studio del visualizzatore interno: `PDFViewer` di pdf.js nel renderer, canali `viewer:open` / `viewer:read` / `viewer:close` sul registro dei documenti già esistente, CSP già applicata, cinque strati per pagina con overlay `registerOverlay` (`toPdf`/`toView`). Sprint 9A + 9B, 60 SP. Sprint 9A realizzato il 2026-12-06: API dei moduli in §17, decisioni di V.4–V.6 in §18; prima metà dello Sprint 9B (V.7–V.10: password, miniature, indice, ricerca) il 2026-12-07, §19. | Quando una storia V.n viene realizzata, quando cambia `pdfjs-dist` o l'anteprima della firma. |
| [`studi/EDITING.md`](studi/EDITING.md) | Studio dell'editing «tipo Acrobat Pro»: modello a operazioni, `core/edit/`, canali `editor:*`, salvataggio incrementale e firme, PDF/A, redazione. Fasi 0–5, 365 SP, Sprint 10–23. | Quando una storia viene realizzata, quando cambia una libreria citata o l'esito di uno spike. |
| [`studi/DONAZIONI.md`](studi/DONAZIONI.md) | Studio dell'invito mensile a donare (PRD-118): regole di comparsa, funzione pura `donationAppealDecision`, stato interno `donationAppeal` e contatore locale delle elaborazioni, canale `app:appeal`, `app:donate` con importo (URL PayPal.Me costruito nel main), componente `DonationAppeal.vue`, leve di persuasione oneste. 11 SP, realizzato il 2026-12-07. | Quando cambiano il canale di donazione (`electron/lib/donation.js`), le regole di comparsa, i testi o l'aspetto dell'invito, o la costante «in arrivo». |

## Regola di manutenzione

Ogni nuova funzionalità aggiorna, nello stesso cambiamento, `PRD.md` (se cambia
cosa il prodotto fa), `TRD.md`, `WORKFLOW.md`, `DESIGN-BRIEF.md`,
`BACKEND-SCHEMA.md` e gli studi interessati (`studi/VIEWER.md`,
`studi/EDITING.md`, `studi/DONAZIONI.md`), oltre a `README.md` del progetto e `CHANGELOG.md`. È
parte della Definition of done (`TRD.md` TR-DOD-13, `WORKFLOW.md` §2.11). In
ogni documento va aggiornata la riga «Ultimo allineamento al codice» e la
sezione «Manutenzione del documento».

Nomi che devono restare identici in tutti i documenti, e che si cambiano solo
in tutti insieme:

- Conteggi: 28 descrittori nel catalogo (26 visibili + `sign` e
  `diagnostics` nascosti; `diagnostics` senza gruppo), 6 gruppi, 8 tipi di
  parametro (`text`, `textarea`, `password`, `number`, `choice`, `boolean`,
  `file`, `placement`), 330 chiavi i18n per lingua (57 `errors.*`), 55 codici
  d'errore del motore (`core/errors.js`), 17 canali IPC (14 `handle`, 3 eventi
  main → renderer, tutti esposti dal preload; `catalog:all` e `app:about`
  rimossi). `supportsPdfA` vero solo per `merge`, `convert`, `attach` (le
  ultime due con `forcesPdfA`).
- Test: 134 unitari (Vitest, `client/tests/`), 305 del motore e del guscio
  (`node --test test/`), 82 end-to-end (Playwright, `npm run test:e2e` via
  `scripts/run-e2e.js`, che su Linux si avvolge da solo in `xvfb-run -a`).
- Packaging reale: Linux AppImage, deb, rpm, snap; Windows installer NSIS
  (`pdfix_vX.Y.Z_x64_setup.exe`) e portabile (`pdfix_vX.Y.Z_x64_portable.exe`);
  macOS dmg + zip (x64, arm64). Build senza bump: `npm run package:linux`
  (build e certificazione), `npm run certify:linux` (solo certificazione),
  `package:win`, `package:mac`. Il bump avviene solo con `version:bump` o con
  gli script `dist:bump*`. Temporanei su `~/.cache/pdfix-build/tmp`
  (`PDFIX_BUILD_TMPDIR`). Su una macchina condivisa si consiglia
  `heavy-guard run <etichetta> -- <comando>` per build ed e2e (non
  obbligatorio; in CI non esiste).
- Certificazione: Linux in locale e in CI con `package:linux` (verifica degli
  artefatti, di deb, rpm e snap, `smoke:packaged` con runtime rilocati, PATH
  dell'host vuoto e sandbox `bwrap`, suite e2e isolata sul payload di deb, rpm,
  AppImage e snap, guardia sulla versione); Windows e macOS solo in CI
  (`.github/workflows/build.yml`: `smoke:packaged`, `test:e2e:nsis -- --isolated`,
  `test:e2e:dmg -- --isolated`, guardia sulla versione).
- Roadmap unica (`TRD.md` §11.0): Sprint 8 OCR; Sprint 9A/9B
  visualizzatore; Sprint 10–23 editing, fasi 0–5 (fase 0 → 10–11, fase 1 →
  11–14, fase 2 → 15, fase 3 → 16–19, fase 4 → 20–22, fase 5 → 22–23). Ordine
  di esecuzione proposto: 9A → 9B → 8 → 10 … 23.
- Decisione del 2026-12-07: **nello Sprint 8 si elimina il pacchetto snap**.
  Linux resterà con AppImage, deb e rpm. La 1.3.5 esce ancora con lo snap.
  Elenco dei punti da toccare: `PLAN.md` §18, voce «Sprint 8».
- Canali del visualizzatore (esistono, Sprint 9A): `viewer:open`,
  `viewer:read`, `viewer:close`, `viewer:open-external`, `viewer:presence`
  (`viewer:asset` non serve). Canali proposti: `editor:open`, `editor:save`,
  `editor:preview`, `editor:session-open`, `editor:session-close`,
  `editor:fonts`, `editor:redact-verify`; nuovi `kind` del figlio
  `edit-analyze`, `edit-save`, `edit-preview`.
- Strati del visualizzatore: 1 canvas, 2 testo, 3 annotazioni, 4 editor
  nativo di pdf.js (disattivato), 5 overlay PDFix (`registerOverlay`,
  `toPdf`/`toView`), usato dall'editor.
- Scorciatoie di zoom del visualizzatore: `Ctrl/Cmd+=` ingrandisce,
  `Ctrl/Cmd+-` riduce, `Ctrl/Cmd+0` dimensione reale (100 %), 25–400 %.
  Il conflitto con le voci di zoom del menu applicativo è risolto (Sprint 9A,
  VIEWER §18.2): con il visualizzatore aperto le voci inviano `menu:action`
  al documento (`viewer:presence`); chiuso, tornano allo zoom dell'interfaccia.
- Contenitore del visualizzatore: dialogo modale a tutta finestra
  (`ViewerDialog` su `BaseDialog` `width="full"`), aperto dall'elenco.
- Ricerca del visualizzatore (Sprint 9B, V.10): `Ctrl/Cmd+F`, `F3` e
  `Ctrl/Cmd+G` li gestisce il renderer (nessun acceleratore del menu li usa);
  pannello laterale accanto al documento da 960 px CSS, sovrapposto sotto.
- Password dei documenti protetti nel visualizzatore (V.7): solo nel
  renderer, passata a pdf.js; mai su disco, nei log o nell'IPC.

## Divergenze e problemi del codice

Elenco consolidato e deduplicato di quanto segnalato dai sei documenti
nell'analisi del 2026-12-06. La revisione generale dello stesso giorno ne ha
chiusi gran parte: le voci risolte restano in tabella, con il numero, per non
spezzare i rimandi degli altri documenti. I riferimenti «Dove» sono quelli
dell'analisi, prima della revisione. Sigle: TRD, WF (WORKFLOW), DB
(DESIGN-BRIEF), BS (BACKEND-SCHEMA), VW (VIEWER), ED (EDITING).

Resta aperto solo C21 (rinviato per scelta). C9 è chiuso dallo Sprint 9A (V.1); C29 e C30, trovati durante la revisione, sono chiusi; C31, emerso con lo Sprint 9A (V.4), è chiuso dallo Sprint 9B; C32 e C33, trovati dai test della seconda metà dello Sprint 9B, sono chiusi. Il debito di design D18 (nessuna azione nel banner di successo) è chiuso dallo stesso sprint (DESIGN-BRIEF §14.1, V.12).

### Problemi del codice

Ordinati per gravità.

| # | Stato | Gravità | Problema | Dove | Citato in |
|---|---|---|---|---|---|
| C1 | risolto 2026-12-06: `files:bytes` passa da `readPreviewBytes`, che accetta solo percorsi del registro dei documenti (`electron/lib/document-registry.js`) | alta | `files:bytes` verifica tipo e dimensione ma non la provenienza: un renderer compromesso legge qualunque PDF/JPG/PNG ≤ 100 MB del disco | `electron/ipc/files.js:87-96` | VW §2.2, §7.2; BS §13.2; TRD TR-NF-SECU-04 |
| C2 | risolto 2026-12-06: CSP come intestazione da `electron/lib/web-security.js` | alta | Nessuna Content-Security-Policy nel renderer | `client/index.html:3-5` | TRD TR-NF-SECU-05, TR-RISK-07; VW §2.3, §7.3; ED §4.7; BS §13.2 |
| C3 | risolto 2026-12-06: `guardNavigation` blocca `will-navigate` e nega le nuove finestre | alta | Nessuna guardia `will-navigate`: un link senza `target` può far navigare la finestra principale fuori dall'app | `electron/lib/window.js:82` (c'è solo `setWindowOpenHandler`) | VW §2.3, §7.4; BS §13.2; TRD TR-NF-SECU-07 |
| C4 | risolto 2026-12-06: `requestedOperation` (`electron/lib/operation-access.js`) rifiuta le operazioni `hidden`, tranne `diagnostics` sotto automazione | alta | Le operazioni `hidden` non `optional` (`sign`, `diagnostics`) restano eseguibili via `pdf:run`: `hidden` filtra solo `catalog:operations` | `electron/ipc/pdf.js:76-79` | BS §13.2 |
| C5 | risolto 2026-12-06: `BaseDialog.vue` con `role="dialog"`, `aria-modal`, focus iniziale, Tab confinato, ritorno del focus | alta (a11y, livello A del DB) | Dialoghi senza `role="dialog"`, `aria-modal`, gestione del focus | `client/src/components/InfoDialog.vue:5`, `OperationDialog.vue:5`, `SettingsDialog.vue:5` | DB D19, §8.1; TRD TR-NF-A11Y-02 |
| C6 | risolto 2026-12-06: uploader `<button>`, riordino con frecce e Alt+frecce, firma ridimensionabile con + e − o Alt+frecce | alta (a11y) | Uploader non azionabile da tastiera (`div` con `@click`); riordino solo col mouse; ridimensionamento della firma solo col puntatore | `client/src/components/Uploader.vue:14`, `FileList.vue:30`, `SignaturePlacer.vue:76-77` | DB D9, D10, D16 |
| C7 | risolto 2026-12-06: token semantici con contrasti AA (`DESIGN-BRIEF.md` §8.5) | alta (a11y) | Contrasti sotto AA: pulsanti «Segnala un Bug» / «Donazioni», testo a 11px, testo terziario, bordi dei campi | `client/src/components/InfoDialog.vue:26,33-44`; vari | DB D5, D6, D23, D26; TRD TR-NF-A11Y-04 |
| C8 | risolto 2026-12-06: regioni `role="status"` e `role="alert"` sempre presenti in `StatusBanner.vue` | alta (a11y) | Esito non annunciato (`role="status"`/`alert` assenti) | `client/src/components/StatusBanner.vue:3` | DB D17 |
| C9 | risolto 2026-12-06 (Sprint 9A, V.1): `preview.js` usa il loader unico `client/src/viewer/engine/pdfjs.js` con cMaps, font standard e WebAssembly in `dist/renderer/pdfjs/`; verificato sul pacchetto (`e2e/viewer-engine.spec.js`: JPEG 2000, CCITT, CID) | media | Anteprima della firma senza `cMapUrl`, `standardFontDataUrl`, `wasmUrl`: scansioni JBIG2/CCITT/JPEG 2000 bianche, font CJK e standard non fedeli | `client/src/lib/preview.js:44-48` | VW §2.1 |
| C10 | risolto 2026-12-06: `requestedOperation` trasforma l'operazione sconosciuta in `{ok:false}` | media | `pdf:run` e `pdf:inspect` con operazione sconosciuta rifiutano la Promise invece di restituire `{ok:false}` (`operationDescriptor` fuori dal `try`) | `electron/ipc/pdf.js:76`, `:121` | BS §4, §13.2 |
| C11 | risolto 2026-12-06: `inspectRequest` usa gli stessi controlli di `runRequest` (numero, estensioni, leggibilità) | media | `inspectRequest` controlla solo `minFiles` e leggibilità (non `maxFiles` né estensioni); `pdf:inspect` non controlla le estensioni | `core/engine.js:310-320`, `electron/ipc/pdf.js:120-127` | BS §13.1 n. 10 |
| C12 | risolto 2026-12-06: il motore inoltra `pdfa` solo con `forcesPdfA` o `supportsPdfA` | media | `supportsPdfA` non è imposto: il main inoltra `pdfa` per ogni operazione | `electron/ipc/pdf.js:96` | BS §13.2 |
| C13 | risolto 2026-12-06: `prefers-reduced-motion` in `style.css`, riordino senza animazione, spinner `motion-safe`, splash | media | Nessun rispetto di `prefers-reduced-motion` (riordino 200 ms, spinner, splash) | `client/src/components/FileList.vue:22`, `ActionBar.vue:74`, `electron/splash.html` | TRD TR-NF-A11Y-03; DB D8 |
| C14 | risolto 2026-12-06: menu su tutte le piattaforme, barra nascosta su Windows e Linux (`menu-template.js`, `window.js`) | media | Menu applicativo solo su macOS: su Windows/Linux non esistono `Ctrl+Backspace` (svuota elenco) né le scorciatoie di zoom dell'interfaccia | `electron/lib/menu.js:106-108`, `client/src/App.vue:313-326` | TRD TR-FUN-INF-09; DB §6.1, §7.7 |
| C15 | risolto 2026-12-06: codici stabili in `core/errors.js`, tradotti dal renderer (`client/src/lib/errors.js`, chiavi `errors.*`) | media | Messaggi d'errore del motore solo in italiano anche con interfaccia in inglese | `core/engine.js`, `core/operations/*.js`, `core/pdf/*.js` | TRD TR-NF-I18N-06; BS §8.3 |
| C16 | risolto 2026-12-06: `lang` della radice segue la lingua (`useI18n.js`), `unavailableReason` tradotto, splash localizzato | media | Stringhe fuori dai dizionari e `lang` fisso a `it` | `client/src/composables/useOperations.js:40`, `client/index.html:2`, `electron/splash.html` | DB D21 |
| C17 | risolto 2026-12-06: `output.overwritesInput` (`core/paths.js`): `validateRequest` confronta `output` con file e parametri `file`, le operazioni a cartella (`writeParts`, `bates`) i nomi da scrivere prima della prima scrittura; percorsi risolti, senza maiuscole su Windows e macOS | media | Il motore non controlla che `output` sia diverso dai file in ingresso | `core/engine.js` (`validateRequest`) | BS §11 |
| C18 | risolto 2026-12-06: `npm run package:linux` costruisce e certifica senza bump; la configurazione IntelliJ lancia `package:linux` | media (processo) | Nessuno script di packaging senza bump: tutti i `dist*` cominciano con `version:bump`; la configurazione IntelliJ «Build pacchetti Linux» lancia `dist:linux` e quindi bumpa | `package.json` (`scripts.dist*`), `.idea/runConfigurations/Build_Linux.xml:6` | WF §2.3, §2.7, §2.13; TRD TR-PKG-02 |
| C19 | risolto 2026-12-06: `smoke:packaged` e e2e isolata con PATH vuoto e `bwrap`; Windows certificato sull'installer NSIS installato e sul portabile, macOS sulla `.app` copiata da `.dmg` e `.zip` | media (processo) | Smoke test sui pacchetti senza PATH dell'host disabilitato né sandbox `bwrap`; Windows e macOS certificati su `win-unpacked` / `.app`, non su `.exe` portable e `.dmg` | `scripts/run-packaged-e2e.js` | TRD TR-PKG-09; WF §2.13 |
| C20 | risolto 2026-12-06: target `rpm` e `nsis` (più il portabile) | media (processo) | Mancano rpm e un installer Windows rispetto allo schema standard di distribuzione | `package.json` → `build.linux.target`, `build.win.target` | TRD TR-PKG-10; WF §2.13 |
| C21 | rinviato (decisione 2026-12-06: niente firma degli artefatti per ora) | bassa | Artefatti non firmati (macOS `identity: null`, Windows senza certificato) | `package.json` → `build.mac`, `build.win` | TRD TR-RISK-08 |
| C22 | risolto 2026-12-06: token semantici in `style.css` e `tailwind.config.js`, una sola famiglia di neutri (slate), ricette `.field`, `.btn*` | bassa | Nessun token di design (`theme.extend` vuoto), due famiglie di neutri, ricette di classi ripetute | `tailwind.config.js` | TRD TR-NF-UI-04; DB §4, D1, D25 |
| C23 | risolto 2026-12-06: `body` su `bg-canvas`, colore della finestra e splash da tema e lingua delle preferenze (`appearance.js`, `splash-page.js`) | bassa | Tema scuro: `body` e finestra nativa sempre chiari (lampo all'avvio), splash con tema del sistema | `client/index.html:8`, `electron/lib/window.js:45`, `electron/splash.html` | DB D2, D4 |
| C24 | risolto 2026-12-06: canale rimosso | bassa | `catalog:all` registrato ma non esposto dal preload (canale inerte) | `electron/ipc/pdf.js:133` | TRD §3.4; BS §4, §13.2 |
| C25 | risolto 2026-12-06 per scelta: `lastFolder` è stato interno, non emette `settings:changed` e `settings:set` lo ignora (`rendererPatch`) | bassa | Gli aggiornamenti di `lastFolder` non emettono `settings:changed` | `electron/ipc/files.js:50`, `electron/ipc/pdf.js:107` | BS §13.2 |
| C26 | risolto 2026-12-06: `stdout` del figlio in `ignore` | bassa | `stdout` del processo figlio in `pipe` ma mai letto | `electron/lib/engine-client.js:47` | BS §13.2 |
| C27 | risolto 2026-12-06: chiave rimossa | bassa | Chiave `bug.subject` inutilizzata (`bug-report.js` usa `BUG_SUBJECT_PREFIX`) | `electron/lib/strings.js:57`, `:104` | BS §13.2 |
| C28 | risolto 2026-12-06: i workflow citano `docs/WORKFLOW.md` | bassa | I workflow citano «BUILD_DEF §3.5», documento che non esiste nel repository | `.github/workflows/ci.yml:20`, `build.yml:7` | TRD §13 D11 |
| C29 | risolto 2026-12-06: il main risponde con la busta del motore (`core/errors.js`, ora in `build.files`): codici `engine.*`, `files.notAllowed`, `files.unsupported`, `files.droppedUnsupported`, `request.featureDisabled`, `preview.tooLarge`; i canali `files:*` non rifiutano più la Promise e il renderer traduce anche scelta file e anteprima | media | I messaggi d'errore del processo principale non hanno codice e restano in italiano anche con interfaccia in inglese: timeout, memoria esaurita, avvio del motore fallito, «File non autorizzato», funzione disattivata, operazione non valida, file non supportato, anteprima troppo grande | `electron/lib/engine-client.js:66-82`, `electron/lib/operation-access.js:29-32`, `electron/ipc/pdf.js:82,90,130`, `electron/lib/pdf-files.js` | TRD TR-NF-I18N-06 |
| C30 | risolto 2026-12-06: finestra = token `canvas` (`#020617` in scuro), splash = `surface`, `ink`, `ink-subtle`, `line`, `accent`; `test/app-shell.test.mjs` legge i token da `style.css` e li confronta | bassa | In tema scuro il fondo nativo della finestra è slate-900 (`#0f172a`) mentre il token `canvas` della pagina è slate-950 (`#020617`): ai bordi, durante il ridimensionamento, i due colori non coincidono | `electron/lib/appearance.js` (`BACKGROUNDS.window.dark`), `client/src/style.css` (`.dark --canvas`) | DB D28 |
| C31 | risolto 2026-12-07 (Sprint 9B): il plugin `pdfjsViewerCss` di `vite.renderer.config.js` riduce il foglio in build con `scripts/lib/pdfjs-css.js` (elenco di esclusione, poi variabili e `@keyframes` senza utilizzatori; tiene le variabili usate da pdf.js negli stili in linea); CSS del visualizzatore da 173 248 a 24 485 byte (≈38 KB → ≈7,6 KB gzip), senza più immagini di pdf.js tranne `loading-icon.gif`; `test/pdfjs-css.test.mjs` | bassa | `pdf_viewer.css` di pdf.js importato per intero nel chunk pigro del visualizzatore (≈173 KB non compressi, ≈38 KB gzip), anche se buona parte riguarda editor e interfaccia di Firefox non usati | `client/src/viewer/PdfViewer.vue` | VW §18.3, §20.5 |
| C32 | risolto 2026-12-07 (Sprint 9B, V.11): `ViewerL10n.release(container)` chiamato dalla sessione alla chiusura | media | `ViewerL10n` tratteneva in un `Set` il contenitore di ogni documento aperto, e con lui l'albero staccato del dialogo (pagine, miniature): memoria in crescita a ogni apertura | `client/src/viewer/engine/l10n.js`, `session.js` | VW §20.1 |
| C33 | risolto 2026-12-07 (Sprint 9B, V.14): `.page` riportata a `content-box` in `PdfViewer.vue` | bassa | Il preflight di Tailwind (`border-box`) toglieva 2 px al foglio di pdf.js: canvas e overlay più stretti del viewport, strato di testo sfasato di 2 px | `client/src/viewer/PdfViewer.vue` | VW §20.4 |

### Divergenze fra `PLAN.md` e codice

Vale il codice. `PLAN.md` è stato allineato il 2026-12-06: tutte le
divergenze sono chiuse. Ordinate per gravità (quanto era probabile che seguire
il PLAN producesse codice sbagliato).

| # | Stato | Gravità | PLAN dice | Il codice fa | Dove nel PLAN | Citato in |
|---|---|---|---|---|---|---|
| P1 | risolto 2026-12-06: PLAN allineato | alta | Libreria `pdf-lib` 1.17.1, esempi con `from 'pdf-lib'` / `require('pdf-lib')` | Solo `@cantoo/pdf-lib` 2.9.1; `pdf-lib` non è installato, gli snippet non funzionano | `PLAN.md:407`, `:533`, `:572`, `:604`, `:1308`, `:1385`, `:1808` | TRD D4; BS §13.1 n. 7 |
| P2 | risolto 2026-12-06: PLAN allineato | alta | Firma con `@signpdf/placeholder-pdf-lib` | `@signpdf/placeholder-plain` + `new SignPdf()` (§18 lo annota, §11 no) | `PLAN.md:1514`, `:1534` | TRD D7, TR-ARCH-13 |
| P3 | risolto 2026-12-06: PLAN allineato | alta | Sprint 7 completato, firma PAdES disponibile e visibile | `sign` è `hidden: true` dalla 1.3.0 | `PLAN.md:41`, `:1881` | TRD D1, D2; BS §13.1 n. 1 |
| P4 | risolto 2026-12-06: PLAN allineato | media | «Ventisette operazioni (ventisei visibili più la diagnostica)», senza `signature` | 28 descrittori: 26 visibili + `sign` e `diagnostics` nascosti; esiste `signature` («Firma su foglio») | `PLAN.md:41` | TRD D1; BS §13.1 n. 1 |
| P5 | risolto 2026-12-06: PLAN allineato | media | Pacchetti `.deb`, AppImage, snap, **NSIS**, DMG | Windows: solo exe **portable** x64 (NSIS dismesso dalla 1.2.0); macOS: dmg **e** zip | `PLAN.md:79`, `:1859` | TRD D3; BS §13.1 n. 11; WF §2.13 |
| P6 | risolto 2026-12-06: PLAN allineato | media | Tipi di parametro `text`/`number`/`choice`/`boolean`, nessun `group` | 8 tipi (anche `textarea`, `password`, `file`, `placement`) e campo `group` | `PLAN.md:191` | TRD D6; BS §13.1 n. 5; WF §2.5 |
| P7 | risolto 2026-12-06: PLAN allineato al codice, che nel frattempo è cambiato (vedi C11, C12 e il contratto multi-file) | media | `inspectRequest` «valida i file come `validateRequest`» | Solo `minFiles` e leggibilità (vedi C11) | `PLAN.md:722` | BS §13.1 n. 10 |
| P8 | risolto 2026-12-06: PLAN allineato al codice, che nel frattempo è cambiato (vedi C11, C12 e il contratto multi-file) | media | Con più file «restituisci `outputs` invece di `output`»; `split` unica a più risultati | `split`, `bates`, `splitbookmarks` restituiscono `outputs` **e** `output` (la cartella) | `PLAN.md:273` | BS §13.1 n. 6 |
| P9 | risolto 2026-12-06: PLAN allineato al codice, che nel frattempo è cambiato (vedi C11, C12 e il contratto multi-file) | media | `optimize` «l'unica dichiarata non compatibile con PDF/A» | Nessun campo lo dichiara: `supportsPdfA: false` per 25 operazioni su 28 | `PLAN.md:634` | TRD D12, TR-FUN-DOC-06; BS §13.1 n. 8 |
| P10 | risolto 2026-12-06: PLAN allineato | media | `rotate` «assoluta o relativa» | Solo relativa (`normalizeAngle(attuale + angle)`) | `PLAN.md:51` | BS §13.1 n. 2 |
| P11 | risolto 2026-12-06: PLAN allineato | bassa | Le opzioni dei parametri `choice` non sono tradotte | Tradotte dalla 1.2.0, con test di copertura | `PLAN.md:319` | TRD D5 |
| P12 | risolto 2026-12-06: PLAN allineato | bassa | `pdfjs-dist` dipendenza nuova dello Sprint 8 | Già installato e usato nel renderer per l'anteprima della firma | `PLAN.md:91` | TRD D8; BS §13.1 n. 12 |
| P13 | risolto 2026-12-06: PLAN allineato | bassa | Rischio «troppi comandi»: valutare un raggruppamento oltre i 20 | Sei gruppi già realizzati (1.2.0) | `PLAN.md:1771` | TRD D9 |
| P14 | risolto 2026-12-06: PLAN allineato | bassa | Il test di parità i18n è fra i test del motore (`test/`) | È in Vitest, `client/tests/i18n.test.js` | `PLAN.md:115` | TRD D10 |
| P15 | risolto 2026-12-06: PLAN allineato | bassa | Protocollo del figlio `{id, request}` → `{id, result}` | Anche `kind`, `{id, progress}`, `{ready, pid}` all'avvio | `PLAN.md:111` | BS §13.1 n. 3 |
| P16 | risolto 2026-12-06: PLAN allineato | bassa | Mappa di §2 senza `serializeDocument`, `forms.js`, `outline.js`, `layout.js`, `srgb-icc.js` | Esistono tutti | PLAN §2 | BS §13.1 n. 4 |
| P17 | risolto 2026-12-06: PLAN allineato | bassa | Leggibilità dei parametri `file` verificata in `resolveParams` | Verificata in `validateRequest`, dopo `resolveParams` (effetto equivalente) | `PLAN.md:691` | BS §13.1 n. 9 |

## Questioni aperte per Lorenzo

1. Ordine della roadmap: visualizzatore (9A/9B) prima dell'OCR (8), come
   propone VIEWER §12.4? Tutti i documenti usano già questi nomi.

Decise il 2026-12-06: la firma PAdES resta nascosta; i dati di lingua
dell'OCR sono incorporati nel pacchetto e tenuti aggiornati (PLAN §12.5);
niente firma degli artefatti per ora (C21 rinviato);
editing completo (fasi 0–5) come obiettivo, redazione con mupdf.js se lo spike
lo conferma, PDFix resta AGPL‑3.0 senza doppia licenza (PLAN §12B.3).

Chiuse il 2026-12-06 con lo Sprint 9A: lo zoom con il visualizzatore aperto
va al documento tramite `menu:action` (la proposta di DESIGN-BRIEF §13.1,
realizzata); il contenitore è il modale a tutta finestra di VIEWER §10 (un
pannello affiancato all'elenco resta un'idea, non pianificata).

Chiuse il 2026-12-06: schema di distribuzione standard (rpm, installer NSIS,
`package:linux` certificata senza bump, configurazione IntelliJ corretta) e
`sign` raggiungibile via `pdf:run` (ora il main rifiuta ogni operazione
nascosta).
