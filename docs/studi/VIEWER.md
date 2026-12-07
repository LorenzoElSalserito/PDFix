# Studio — Visualizzatore PDF interno

> Ultimo allineamento al codice: 2026-12-07, versione 1.3.5 (Sprint 9B del
> visualizzatore e invito mensile a donare, `CHANGELOG.md` sezione `[1.3.5]`).

Studio di ingegnerizzazione per un visualizzatore che permetta di **vedere e
navigare** i documenti caricati in PDFix, senza uscire dall'applicazione e senza
rete. È un documento di progetto: nessuna riga di codice è stata modificata per
scriverlo (dal 2026-12-06 le storie V.0–V.6 sono codice: §12.1, §14.1, §17, §18;
dal 2026-12-07 anche V.7–V.10: §12.2, §19). Le API citate sono state verificate sui tipi e sui sorgenti di
`pdfjs-dist` **6.3.289** effettivamente presente in `node_modules`, come chiede
`PLAN.md` §0.

> **Fonti.** Gli obiettivi di prodotto vengono da [`../PRD.md`](../PRD.md)
> (fonte ufficiale; PRD-85…88), poi `README.md` e `PLAN.md`; dove PLAN e
> codice divergono vale il codice.
> `PLAN.md` (§1–§4, §12, §13, §14, §15, §18), `README.md`,
> `package.json`, `client/src/**` (in particolare `lib/preview.js` e
> `components/SignaturePlacer.vue`), `electron/ipc/*.js`,
> `electron/preload.cjs`, `electron/lib/window.js`, `electron/lib/paths.js`,
> `electron/lib/web-security.js`, `electron/lib/document-registry.js`,
> `electron/lib/operation-access.js`, `electron/lib/pdf-files.js`,
> `vite.renderer.config.js`, `client/index.html`; in `node_modules/pdfjs-dist`:
> `types/src/display/api.d.ts`, `types/web/pdf_viewer.d.ts`,
> `types/web/pdf_viewer.component.d.ts`, `types/web/l10n.d.ts`,
> `build/pdf.mjs`, `build/pdf.worker.mjs`, `web/pdf_viewer.mjs`.
>
> **Documenti affini.** [`../DESIGN-BRIEF.md`](../DESIGN-BRIEF.md) (interfaccia
> e design system: questo studio non decide l'aspetto, solo i vincoli; §13.1
> è la parte sul visualizzatore), [`EDITING.md`](EDITING.md) (editing PDF, che
> costruisce **sopra** questo visualizzatore usando l'overlay di §8),
> [`../TRD.md`](../TRD.md) (requisito TR-FUT-VIEW-01, roadmap unica §11.0),
> [`../BACKEND-SCHEMA.md`](../BACKEND-SCHEMA.md) §14.1 (dove si innestano i
> canali), [`../README.md`](../README.md) (indice di `docs/`).

---

## Indice

1. [Sintesi e raccomandazione](#1-sintesi-e-raccomandazione)
2. [Stato attuale: cosa c'è già](#2-stato-attuale-cosa-cè-già)
3. [Obiettivi e non-obiettivi](#3-obiettivi-e-non-obiettivi)
4. [Requisiti](#4-requisiti)
5. [Confronto delle opzioni](#5-confronto-delle-opzioni)
6. [Architettura](#6-architettura)
7. [Sicurezza e CSP](#7-sicurezza-e-csp)
8. [Strati della pagina e punti di estensione per l'editing](#8-strati-della-pagina-e-punti-di-estensione-per-lediting)
9. [Integrazione con le operazioni esistenti](#9-integrazione-con-le-operazioni-esistenti)
10. [Interfaccia](#10-interfaccia)
11. [Packaging e dimensioni](#11-packaging-e-dimensioni)
12. [Piano: Sprint 9A e 9B](#12-piano-sprint-9a-e-9b)
13. [Test richiesti](#13-test-richiesti)
14. [Rischi](#14-rischi)
15. [Domande aperte](#15-domande-aperte)
16. [Manutenzione del documento](#16-manutenzione-del-documento)
17. [API per V.4](#17-api-per-v4)
18. [Realizzazione dello Sprint 9A (V.4–V.6)](#18-realizzazione-dello-sprint-9a-v4v6)
19. [Realizzazione dello Sprint 9B, prima metà (V.7–V.10)](#19-realizzazione-dello-sprint-9b-prima-metà-v7v10)
20. [Realizzazione dello Sprint 9B, seconda metà (V.11–V.14)](#20-realizzazione-dello-sprint-9b-seconda-metà-v11v14)

---

## 1. Sintesi e raccomandazione

**Raccomandazione: visualizzatore nel renderer, costruito sul componente
`PDFViewer` di `pdfjs-dist/web/pdf_viewer.mjs` avvolto in un componente Vue
sottile, con l'interfaccia (barra, miniature, indice, ricerca, password) scritta
in Vue sopra l'API pubblica di pdf.js. I byte arrivano dal processo principale
con un canale IPC nuovo a intervalli (`PDFDataRangeTransport`), mai da un
percorso scelto dal renderer. Worker, cMaps, font standard e WebAssembly sono
asset locali impacchettati da Vite.**

Le ragioni, in breve:

- `pdfjs-dist` è **già installato** (6.3.289) e **già nel bundle** del renderer
  per l'anteprima della firma (`client/src/lib/preview.js`). Il visualizzatore
  non aggiunge dipendenze: la scelta di PLAN §12 si riusa e si consolida.
- `PDFViewer` dà gratis le parti più costose e più facili da sbagliare:
  virtualizzazione delle pagine, strato di testo selezionabile, strato delle
  annotazioni con i link, ricerca con evidenziazione (`PDFFindController`),
  zoom «larghezza/pagina intera», rotazione, gestione dei canvas enormi
  (`maxCanvasPixels`, canvas di dettaglio). Riscriverle sarebbe uno sprint in
  più e un debito di manutenzione permanente.
- Il rendering **non può** stare nel processo figlio del motore: Node non ha
  `canvas`, e l'unica alternativa (`@napi-rs/canvas`, opzionale di pdfjs-dist e
  presente in `node_modules`) è nativa, vietata da PLAN §3.2 regola 3.
- Lo strato più alto di ogni pagina resta **nostro** (overlay Vue posizionato in
  coordinate PDF): è il punto in cui `EDITING.md` può innestarsi senza toccare
  il visualizzatore.

Costo stimato: **60 SP in due sprint (9A e 9B)**, da eseguire — è una proposta,
vedi la roadmap unica in [`TRD.md` §11.0](../TRD.md#110-roadmap-unica-comune-a-tutti-i-documenti-di-docs) —
**dopo lo Sprint 7 e prima dello Sprint 8**: il loader comune e gli asset offline prodotti in 9A
sono esattamente ciò che serve al rasterizzatore della storia 8.2 (§12.4).

---

## 2. Stato attuale: cosa c'è già

Prima di progettare, cosa esiste e va riusato — o corretto.

### 2.1 L'anteprima della firma

> **Superato il 2026-12-06 (V.1).** `preview.js` usa il loader unico
> `client/src/viewer/engine/pdfjs.js` (build moderna, worker condiviso, asset
> offline); la sua API (`openDocument`, `renderPage`, `destroy`) non è
> cambiata. C9 è chiuso. Quanto segue descrive lo stato precedente, che ha
> motivato la storia.

`client/src/lib/preview.js` caricava pdf.js **pigramente** e solo nella variante
`legacy`:

```js
import('pdfjs-dist/legacy/build/pdf.min.mjs')
import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?raw')   // il worker come testo
pdfjs.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([worker.default], …))
```

Il worker parte da un **Blob** perché la finestra vive su `file://` e Chromium
rifiuta uno script di worker con origine opaca. È una soluzione corretta e va
mantenuta.

`getDocument` è chiamato con `isEvalSupported: false`, `disableAutoFetch: true`,
`disableStream: true`. **Mancano** `cMapUrl`, `standardFontDataUrl` e
`wasmUrl` (ancora così al 2026-12-06: problema C9 di
[`../README.md`](../README.md), da chiudere con la storia V.1). Conseguenze
verificate sui sorgenti di pdf.js 6:

| Opzione mancante | Effetto oggi |
|---|---|
| `cMapUrl` | I PDF con font CID non incorporati (cinese, giapponese, coreano) mostrano glifi sbagliati o vuoti. |
| `standardFontDataUrl` | I 14 font standard non incorporati (Helvetica, Times…) ripiegano sui font di sistema: aspetto diverso da macchina a macchina. |
| `wasmUrl` | **JPEG 2000, JBIG2 e CCITT non si decodificano** (lo spike V.0 ha mostrato che in pdf.js 6 anche CCITT passa da `jbig2.wasm`): in pdf.js 6 i decoder sono `openjpeg.wasm` e `jbig2.wasm` (o i fallback JS caricati con `import()` dallo stesso URL). Le scansioni compresse JBIG2 — molto comuni — risultano bianche. Anche il supporto ICC (`qcms_bg.wasm`) è disattivo (`build/pdf.worker.mjs`, riga ~2796: «No ICC color space support due to missing `wasmUrl`»). |

L'anteprima rende ogni pagina in un PNG (`canvas.toDataURL`) a 900 px: va bene
per piazzare una firma, non per leggere un documento (niente testo
selezionabile, niente link, memoria alta per data URL).

### 2.2 Il trasporto dei byte

`files:bytes` (`electron/ipc/files.js` → `readPreviewBytes` in
`electron/lib/pdf-files.js`) restituisce l'intero file al renderer, con un
tetto di 100 MB. Dalla revisione del 2026-12-06 il percorso deve essere nel
registro dei documenti (`electron/lib/document-registry.js`, §7.2): file scelti
con `files:choose` o `files:choose-one`, trascinati (`files:describe`) o
prodotti da `pdf:run`. Poi `isSupportedFile(path)`: estensione più firma dei
primi byte. Un percorso non registrato dà «File non autorizzato». Il
visualizzatore riusa lo stesso registro.

### 2.3 Finestra e sicurezza

`electron/lib/window.js`: `contextIsolation: true`, `nodeIntegration: false`,
`sandbox: true`. Dalla revisione del 2026-12-06 `guardNavigation`
(`electron/lib/web-security.js`) nega ogni `will-navigate` verso un URL diverso
dalla pagina corrente e ogni nuova finestra (`setWindowOpenHandler` →
`deny`, senza più aprire `http(s)` nel browser: i link esterni passano solo dai
canali dedicati). La Content-Security-Policy esiste ed è applicata come
intestazione dal main (§7.3). Il visualizzatore deve aggiungere un percorso
esplicito per i link esterni dei PDF (§7.4).

### 2.4 Asset e bundle oggi

`dist/renderer/assets` (build del 10 settembre): `pdf.min-*.js` 485 KB,
`pdf.worker.min-*.js` 1,32 MB, `index-*.js` 380 KB. Il renderer intero pesa
2,2 MB. Nessun cMap, font standard o `.wasm` viene copiato.

---

## 3. Obiettivi e non-obiettivi

### 3.1 Obiettivi

1. Aprire **qualunque PDF dell'elenco** in un visualizzatore interno, con un
   gesto (pulsante, doppio clic, Invio).
2. Leggere comodamente: scorrimento continuo, salto a pagina, miniature, zoom e
   adattamento, rotazione della vista, ricerca, indice, link interni, selezione
   e copia del testo.
3. Aprire documenti **protetti da password** e **grandi** (centinaia di MB,
   migliaia di pagine) senza bloccare la finestra.
4. **Tutto offline**: nessuna richiesta di rete, a runtime come nei test.
5. Essere la **base estendibile** per editing e anteprime: strati separati
   (canvas, testo, annotazioni, overlay) e un'API di coordinate stabile.
6. Integrarsi con le operazioni: aprire il risultato, confrontare prima/dopo.
7. Rispettare i vincoli del progetto: i18n it/en su ogni stringa, tema chiaro e
   scuro, 800×600 come fondo scala, accessibilità da tastiera.

### 3.2 Non-obiettivi (in questo studio)

- **Modificare** il documento: annotare, compilare e salvare moduli, spostare
  pagine. È oggetto di `EDITING.md`. Qui si predispone solo l'innesto.
- **JavaScript dei PDF** (`enableScripting`, `pdf.sandbox.mjs`, QuickJS):
  escluso per principio. Nessun codice del documento viene eseguito.
- **Moduli XFA**: il motore li rifiuta (PLAN §17); il visualizzatore non li
  rende (`enableXfa: false`), mostra il contenuto statico se c'è.
- **Stampa** dal visualizzatore: possibile in seguito, non richiesta.
- **Verifica delle firme digitali**: pdf.js 6 ha stringhe per una UI di firma,
  ma la verifica crittografica resta fuori: PDFix non deve suggerire una
  validità che non ha controllato.
- **Visualizzazione delle immagini** JPG/PNG dell'elenco: fuori ambito (basta un
  `<img>`; eventuale storia separata).
- Aprire file **non** presenti nell'elenco o tra i risultati (niente «Apri…»
  autonomo nel visualizzatore: il punto d'ingresso resta l'elenco).

---

## 4. Requisiti

Codici `RV-n` per riferirli dalle storie (§12).

| # | Requisito | Criterio verificabile |
|---|---|---|
| RV-1 | **Apertura dal FileList** | Ogni voce PDF ha un comando «Visualizza» (pulsante con etichetta, doppio clic, Invio sulla voce). Si apre sulla pagina 1, titolo = nome file. Esc o il pulsante chiude e riporta il focus alla voce. |
| RV-2 | **Navigazione pagina** | Campo numero pagina con «di N», precedente/successiva, prima/ultima; tasti PgSu/PgGiù, Home/Fine, frecce; la pagina corrente si aggiorna scorrendo. Etichette di pagina (`getPageLabels`) mostrate se presenti (es. «iv (4 di 120)»). |
| RV-3 | **Miniature** | Pannello laterale con miniature virtualizzate; la corrente è evidenziata e resa visibile; clic o Invio portano alla pagina. Su 1000 pagine il pannello resta fluido (si rendono solo le miniature visibili). |
| RV-4 | **Zoom e adattamento** | Zoom ±, valore in %, «larghezza pagina», «pagina intera», «dimensione reale»; Ctrl+rotellina, `Ctrl/Cmd+=` (o `+`) ingrandisce, `Ctrl/Cmd+-` riduce, `Ctrl/Cmd+0` torna alla dimensione reale (100 %). Intervallo 25–400 %. Le tre scorciatoie sono anche ruoli di zoom del menu *Visualizza*, che dalla revisione del 2026-12-06 esiste su tutte le piattaforme (`electron/lib/menu-template.js`; su Windows e Linux con la barra nascosta): va applicata la soluzione di [`DESIGN-BRIEF.md` §13.1](../DESIGN-BRIEF.md#131-visualizzatore-pdf-interno). Testo nitido su schermi HiDPI. |
| RV-5 | **Rotazione della vista** | ±90°, solo visiva: **non** modifica il file (per quello c'è l'operazione `rotate`). Si azzera alla chiusura. |
| RV-6 | **Ricerca testo** | Ctrl+F apre la barra; Invio/Maiusc+Invio successivo/precedente; contatore «x di y»; opzioni maiuscole e parola intera; evidenzia tutte. Su documenti senza testo (scansioni) un messaggio dice perché non trova nulla e rimanda all'OCR (Sprint 8). |
| RV-7 | **Indice / segnalibri** | Albero dell'`/Outlines` (`getOutline`), espandibile, navigabile da tastiera (`role="tree"`); clic porta alla destinazione. Se l'indice manca, la scheda non compare. |
| RV-8 | **Link interni ed esterni** | I link interni (`/Dest`, `/GoTo`) navigano nel documento. Quelli esterni `http(s)`/`mailto` si aprono **solo** nel browser di sistema; `file:`, `javascript:` e schemi ignoti sono ignorati. |
| RV-9 | **Selezione e copia** | Il testo si seleziona col mouse e si copia con Ctrl+C; la selezione segue lo zoom. Se il documento vieta la copia (permessi), si rispetta il flag (`TextLayerMode.ENABLE_PERMISSIONS`) e lo si dice. |
| RV-10 | **Documenti con password** | Alla richiesta di pdf.js compare una finestra password; password errata → messaggio e nuovo tentativo; Annulla chiude senza errori. La password resta nel renderer, non viene salvata né registrata. |
| RV-11 | **PDF grandi** | Un PDF da 500 MB / 2000 pagine mostra la prima pagina in pochi secondi, senza copiare l'intero file nel renderer; scorrere non fa crescere la memoria senza limite; chiudere libera worker e canvas. |
| RV-12 | **Offline** | Nessuna richiesta di rete; cMaps, font standard e decoder WebAssembly inclusi. Un PDF giapponese con font CID non incorporato, uno con Helvetica non incorporata e una scansione JBIG2 si vedono correttamente. |
| RV-13 | **Errori comprensibili** | File corrotto, non PDF, troppo grande, sparito dal disco: messaggio rivolto all'utente, nelle due lingue (PLAN §13). |
| RV-14 | **i18n, temi, accessibilità** | Tutte le stringhe in `it.js`/`en.js` (test di parità). Tema chiaro e scuro con contrasto AA sui controlli; la pagina resta bianca anche in tema scuro (è il documento). Focus visibile, tutto raggiungibile da tastiera, `prefers-reduced-motion` rispettato. |
| RV-15 | **800×600** | A 800×600 il pannello laterale si chiude da solo e la barra si compatta, senza scorrimento orizzontale della finestra. |
| RV-16 | **Disattivabile** | Come ogni funzione (PLAN §3.2 regola 4): voce «Visualizzatore» tra le funzionalità delle preferenze. |

---

## 5. Confronto delle opzioni

### 5.1 Componente: `PDFViewer` completo o componente custom

| Criterio | A. `PDFViewer` (`pdf_viewer.mjs`) avvolto in Vue | B. Custom su `getDocument`/`render` + `TextLayer`/`AnnotationLayer` |
|---|---|---|
| Virtualizzazione | inclusa (rendering della sola area visibile, coda di priorità, `RenderingStates`) | da scrivere: `IntersectionObserver`, segnaposto con altezza corretta, cancellazione dei `RenderTask` |
| Strato di testo | `TextLayerBuilder`, selezione già allineata | `TextLayer` pubblico, ma vanno gestiti scala, rotazione e ricalcolo allo zoom |
| Link e annotazioni | `AnnotationLayerBuilder` + `PDFLinkService` | `AnnotationLayer` richiede `linkService`, `downloadManager`, gestione delle destinazioni: in pratica si reimplementa `PDFLinkService` |
| Ricerca | `PDFFindController`: normalizzazione Unicode, diacritici, parola intera, evidenziazione nello strato di testo | la parte più costosa: evidenziare corrispondenze che attraversano più `span` è difficile da fare bene |
| Zoom/fit/rotazione | `currentScaleValue = 'page-width' \| 'page-fit' \| 'auto' \| '1.5'`, `pagesRotation` | da scrivere, banale da fare male (scroll che salta) |
| Canvas enormi / HiDPI | `maxCanvasPixels` (2²⁵ di default), canvas di dettaglio, `OutputScale` | da scrivere |
| Editing futuro | `annotationEditorMode` (testo, disegno, evidenziazione, immagine, firma) e `pdfDocument.saveDocument()` disponibili se `EDITING.md` li vuole | nessuno |
| Controllo dell'aspetto | CSS di pdf.js (164 KB) da tematizzare con variabili; DOM imperativo | totale, Vue nativo |
| Stabilità dell'API | `web/` **non** è API pubblica semver: rotture tra major; controllo di versione rigido (`The API version … does not match the Viewer version …`) | solo API `display/` pubblica, più stabile |
| Peso aggiunto | `pdf_viewer.mjs` 320 KB (≈ 72 KB gzip) + CSS + immagini | qualche decina di KB |
| Stima | ≈ 60 SP per l'intero visualizzatore (§12) | ≈ 90 SP per la stessa copertura, con ricerca e link più deboli |

**Scelta: A**, con tre accorgimenti che ne limitano i difetti:

1. **Adattatore unico.** Solo `client/src/viewer/engine/` importa `pdf_viewer.mjs`;
   il resto dell'app vede un'interfaccia nostra (`useViewer`, §6.5). Un
   aggiornamento di pdf.js che rompe `web/` si ripara in un posto.
2. **Versione bloccata.** `pdfjs-dist` passa da `^6.3.289` a `6.3.289` esatto:
   API e viewer devono coincidere al byte, e il controllo di versione lo impone
   comunque. Aggiornamenti come storia esplicita, con la suite e2e.
3. **Chrome in Vue.** Di `pdf_viewer.mjs` si usano solo `PDFViewer`,
   `EventBus`, `PDFLinkService`, `PDFFindController` (più `ScrollMode`,
   `SpreadMode`, `TextLayerMode` se servono). Barra, miniature, indice, ricerca e
   password sono componenti Vue con Tailwind e i18n del progetto. Le miniature
   sono nostre anche perché `PDFThumbnailViewer` **non** è esportato dal
   componente (`types/web/pdf_viewer.component.d.ts`).

### 5.2 Dove si rende: renderer, processo figlio o finestra nascosta

| Opzione | Pro | Contro | Esito |
|---|---|---|---|
| **Renderer + Web Worker di pdf.js** | Parsing nel worker (fuori dal thread UI); canvas e DOM per testo/link; latenza minima; è come funziona già l'anteprima della firma | I byte devono arrivare al renderer (§6.2) | **scelta** |
| Processo figlio del motore (Node) | Isolamento | Nessun `canvas` in Node; `@napi-rs/canvas` è nativo → vietato (PLAN §3.2.3); niente testo selezionabile né link: solo immagini | **escluso** |
| Finestra nascosta che rasterizza (PLAN §12.1) | Va bene per lavoro batch senza utente (OCR) | Ogni pagina viaggia come immagine via IPC: lenta, pesante, niente testo né link | **escluso per il viewer**, resta la soluzione dello Sprint 8, che riusa il loader di questo sprint |

### 5.3 Come arrivano i byte: IPC intero, IPC a intervalli, protocollo custom

| Opzione | Come | Pro | Contro |
|---|---|---|---|
| T1. IPC intero (`files:bytes` di oggi) | `readFile` nel main, `Uint8Array` clonato nel renderer | semplice, già esiste | copia completa in memoria nel main **e** nel renderer; tetto 100 MB; prima pagina solo a file letto |
| **T2. IPC a intervalli** | `PDFDataRangeTransport` lato renderer; il main legge `[begin, end)` da un descrittore aperto | prima pagina subito anche su 500 MB; memoria proporzionale a ciò che si guarda; nessuna CSP o schema nuovo; stesso modello di permessi degli altri canali | ~150 righe fra main e renderer; i chunk passano per il clone strutturato (costo trascurabile a 64–256 KB) |
| T3. Protocollo `pdfix-doc://<token>` | `protocol.handle` con supporto `Range`; `getDocument({ url })` | streaming nativo di pdf.js | `isValidFetchUrl` di pdf.js accetta solo `http(s)` (`build/pdf.mjs` r. 1409): con uno schema custom pdf.js ripiega su XHR, il cui supporto alle richieste `Range` su schemi custom va dimostrato; serve `registerSchemesAsPrivileged`, una voce CSP `connect-src` nuova, e un URL che, se trapelato, apre un file |

**Scelta: T2.** È l'unica che soddisfa RV-11 senza allargare la superficie
d'attacco. T1 resta per le immagini della firma (piccole) finché `SignaturePlacer`
non migra (§9.3).

---

## 6. Architettura

### 6.1 Vista d'insieme

```
┌──────────────────────── processo main ────────────────────────┐
│ electron/ipc/viewer.js                                        │
│   viewer:open(path) → { handle, size, name }   (solo percorsi │
│   viewer:read(handle, begin, end) → Uint8Array   registrati)  │
│   viewer:close(handle)                                        │
│ electron/lib/document-registry.js   (esiste) percorsi ammessi:│
│   + files:choose / files:describe / files:choose-one          │
│   + pdf:run → output / outputs      (prodotti da PDFix)       │
│ electron/lib/web-security.js (esiste) CSP e guardNavigation   │
└───────────────▲───────────────────────────────────────────────┘
                │ IPC (preload: window.pdfix.viewer.*)
┌───────────────┴──────────── renderer (sandbox) ───────────────┐
│ client/src/viewer/                                            │
│   engine/pdfjs.js      loader unico: pdf.min.mjs + worker Blob│
│   engine/assets.js     BinaryDataFactory: cMaps, font, wasm   │
│   engine/transport.js  IpcRangeTransport (PDFDataRange…)      │
│   engine/l10n.js       adattatore L10n → i18n del progetto    │
│   engine/session.js    PDFViewer + EventBus + LinkService +   │
│                        FindController; eventi → stato Vue     │
│   useViewer.js         API per componenti ed editing          │
│   PdfViewer.vue        contenitore + overlay per pagina       │
│   ViewerToolbar.vue  ViewerSidebar.vue (miniature/indice)     │
│   ViewerFind.vue     PasswordPrompt.vue    ViewerDialog.vue   │
│        │                                                      │
│        └── Web Worker pdf.js (Blob) ── parsing, decodifica    │
└───────────────────────────────────────────────────────────────┘
```

Il motore (`core/`) **non** è coinvolto: legge e scrive PDF, non li disegna.

### 6.2 Canale dei byte (T2)

**Main — `electron/ipc/viewer.js`** (nuovo, registrato in `electron/ipc/index.js`):

```js
// viewer:open — solo percorsi registrati, mai un percorso arbitrario
ipcMain.handle('viewer:open', async (_e, filePath) => {
  if (!registry.has(filePath) || !isPdfFile(filePath)) throw userError('viewer.errors.notAllowed')
  const handle = await fs.open(filePath, 'r')
  const { size } = await handle.stat()
  const id = randomUUID()
  open.set(id, { handle, size })            // chiuso da viewer:close o alla distruzione della finestra
  return { handle: id, size, name: path.basename(filePath) }
})

// viewer:read — limiti stretti: niente letture enormi in un colpo
ipcMain.handle('viewer:read', async (_e, id, begin, end) => {
  const entry = open.get(id)
  if (!entry || !Number.isInteger(begin) || !Number.isInteger(end)
      || begin < 0 || end > entry.size || end <= begin || end - begin > MAX_CHUNK) throw …
  const buffer = Buffer.allocUnsafe(end - begin)
  await entry.handle.read(buffer, 0, buffer.length, begin)
  return buffer
})
```

`MAX_CHUNK` = 4 MB (pdf.js chiede blocchi di `rangeChunkSize`, default 64 KB;
si alza a 256 KB, ma tiene uniti blocchi contigui). Gli handle si chiudono anche
su `webContents` `destroyed` / `did-start-navigation` (ricarica della pagina).

**Renderer — `engine/transport.js`**:

```js
class IpcRangeTransport extends pdfjs.PDFDataRangeTransport {
  constructor(bridge, handle, size, initial) { super(size, initial); … }
  requestDataRange(begin, end) {
    bridge.viewer.read(this.handle, begin, end)
      .then((chunk) => this.onDataRange(begin, new Uint8Array(chunk)))
      .catch((error) => this.fail(error))
  }
}
// apertura: si legge il primo blocco (header + spesso l'xref linearizzato)
const initial = await bridge.viewer.read(handle, 0, Math.min(size, 256 * 1024))
pdfjs.getDocument({ range: new IpcRangeTransport(…), length: size, rangeChunkSize: 262144,
                    disableAutoFetch: true, disableStream: true, … })
```

Firme verificate in `types/src/display/api.d.ts`: `range?: PDFDataRangeTransport`,
`rangeChunkSize?: number`, `disableAutoFetch?`, `PDFDataRangeTransport(length,
initialData, progressiveDone?, contentDispositionFilename?)`,
`requestDataRange(begin, end)`, `onDataRange(begin, chunk)`.

Con `disableAutoFetch: true` pdf.js scarica solo ciò che serve alle pagine
visibili: è il comportamento giusto per RV-11. Il file **non** viene mai copiato
intero nel renderer.

**Preload** (`electron/preload.cjs`), sezione nuova e chiusa:

```js
viewer: {
  open: (filePath) => ipcRenderer.invoke('viewer:open', filePath),
  read: (handle, begin, end) => ipcRenderer.invoke('viewer:read', handle, begin, end),
  close: (handle) => ipcRenderer.invoke('viewer:close', handle),
},
```

> Nota PLAN §18 («oltre il confine IPC viaggiano solo oggetti semplici»): gli
> argomenti sono stringhe e interi; i chunk tornano come `Buffer` → `Uint8Array`.

### 6.3 Il worker

Si conserva la tecnica di `preview.js` (worker da Blob, l'unica che funziona da
`file://`), ma si passa alla build **moderna** (`build/pdf.min.mjs` +
`build/pdf.worker.min.mjs?raw`): Electron 43 la supporta, e `web/pdf_viewer.mjs`
moderno richiede la build moderna della stessa versione. La build `legacy` era
stata scelta perché i test dei componenti montano `client/` sotto Node; la
soluzione è **mockare il loader** nei test (`vi.mock('../viewer/engine/pdfjs.js')`),
non spedire due build. Così `preview.js` e il visualizzatore condividono **un
solo** pdf.js nel bundle.

`pdf_viewer.mjs` legge la libreria da `globalThis.pdfjsLib` (verificato: «`} =
globalThis.pdfjsLib;`» in testa al file). Il loader quindi fa, nell'ordine:

```js
const pdfjs = await import('pdfjs-dist/build/pdf.min.mjs')
globalThis.pdfjsLib = pdfjs                       // prima di importare il viewer
pdfjs.GlobalWorkerOptions.workerSrc = blobUrl     // worker?raw → Blob
const viewer = await import('pdfjs-dist/web/pdf_viewer.mjs')
```

Un solo `PDFWorker` condiviso per finestra (`new pdfjs.PDFWorker()` passato come
`worker` a `getDocument`) evita di riavviare 1,3 MB di worker a ogni apertura e
permette a due documenti (prima/dopo, §9.2) di convivere.

### 6.4 cMaps, font standard e WebAssembly offline

**Copia degli asset.** Un plugin Vite **inline** in `vite.renderer.config.js`
(nessuna dipendenza nuova: niente `vite-plugin-static-copy`) copia in
`dist/renderer/pdfjs/`:

| Sorgente in `node_modules/pdfjs-dist/` | Destinazione | Peso | Note |
|---|---|---|---|
| `cmaps/*.bcmap` (169 file) | `pdfjs/cmaps/` | 1,2 MB | CJK e codifiche predefinite |
| `standard_fonts/*` | `pdfjs/standard_fonts/` | 0,8 MB | Foxit + Liberation, con licenze |
| `wasm/openjpeg.wasm`, `jbig2.wasm`, `qcms_bg.wasm` + `LICENSE_*` | `pdfjs/wasm/` | 0,45 MB | **esclusi** `quickjs-eval.*` (scripting, escluso) e i `*_nowasm_fallback.js` (0,6 MB, utili solo se il wasm fallisce) |

In sviluppo lo stesso plugin serve quei percorsi dal dev server
(`configureServer`). `scripts/verify-packaging-assets.js` aggiunge le tre
cartelle alla guardia (PLAN §3.2 regola 2: «la guardia di coerenza deve
segnalare i dati mancanti prima della build»).

Gli asset stanno **dentro `dist/renderer`**, quindi nell'`asar`, accanto
all'`index.html`: non servono `extraResources`.

**Consegna a pdf.js.** Con il worker su Blob, `useWorkerFetch` vale `false`
(pdf.js lo attiva solo per URL `http(s)`, `build/pdf.mjs` r. 15464): il worker
chiede cMaps, font e wasm al thread principale con il messaggio
`FetchBinaryData`, che li carica tramite `BinaryDataFactory`. Il caricamento di
default (`fetchData`) usa `fetch` per `http(s)` e **XHR** per gli altri schemi,
accettando lo stato 0 dei `file://`. Due strade, decise dallo spike V.0:

1. **Nessun codice** — **scelta dallo spike V.0** (§14.1), realizzata in
   `client/src/viewer/engine/assets.js`: `cMapUrl`, `standardFontDataUrl`, `wasmUrl` = URL relativi
   a `document.baseURI` (`new URL('./pdfjs/cmaps/', document.baseURI).href`).
   In sviluppo diventano `http://127.0.0.1:5173/pdfjs/…` (fetch), impacchettato
   `file:///…/app.asar/dist/renderer/pdfjs/…` (XHR). Va dimostrato che XHR su
   `file://` dentro l'`asar` funzioni sotto `sandbox: true` e con la CSP di §7.
2. **Ripiego deterministico** (non necessario, non realizzato): una sottoclasse di `DOMBinaryDataFactory` che
   sovrascrive `_fetch(url, kind)` e chiede i byte al main su un canale
   `viewer:asset(kind, filename)` con lista bianca (`/^[\w.-]+\.(bcmap|pfb|ttf|wasm)$/`,
   `kind ∈ {cMapUrl, standardFontDataUrl, wasmUrl}`), letti da
   `dist/renderer/pdfjs/`. Firma verificata in
   `types/src/display/binary_data_factory.d.ts`; si passa come opzione
   `BinaryDataFactory` di `getDocument`.

**ICC**: `qcms` richiede `useWorkerFetch: true` (il worker deve fare `fetch`
diretto, r. 2775). Con il worker su Blob non è disponibile: i profili ICC
ripiegano sullo spazio colore alternativo. Limite accettato e dichiarato: colori
leggermente diversi solo su PDF con profili ICC particolari. `qcms_bg.wasm`
(97 KB) viene comunque copiato, inerte, perché un passaggio futuro a
`useWorkerFetch` (protocollo dedicato) non richieda di toccare il packaging.

**Realizzazione (V.1).** L'elenco dei file sta in `scripts/lib/pdfjs-assets.js`
(169 cMaps + licenza, 14 font + 2 licenze, 3 wasm + 6 licenze), condiviso da
plugin Vite (`generateBundle` con `emitFile`; `configureServer` per lo
sviluppo, solo nomi dell'elenco) e `verify:packaging`
(`missingPdfjsAssets`). Il renderer passa da 2,2 a 5,0 MB.

**Opzioni di `getDocument` complete:**

```js
{
  range, length, rangeChunkSize: 262144,
  disableAutoFetch: true, disableStream: true,
  isEvalSupported: false,        // nessuna valutazione di codice (già oggi)
  enableXfa: false,
  cMapUrl, cMapPacked: true, standardFontDataUrl, wasmUrl, useWasm: true,
  useSystemFonts: false,         // resa identica su tutte le macchine
  isOffscreenCanvasSupported: true,
  maxImageSize: 2 ** 28,         // un'immagine maligna non esaurisce la memoria
  worker: sharedWorker,
}
```

### 6.5 Sessione Vue e `PDFViewer`

`engine/session.js` crea, per ogni documento aperto:

```js
const eventBus = new EventBus()
const linkService = new PDFLinkService({ eventBus, externalLinkTarget: LinkTarget.BLANK,
                                         externalLinkRel: 'noopener noreferrer nofollow' })
const findController = new PDFFindController({ eventBus, linkService })
const viewer = new PDFViewer({
  container, viewer: inner, eventBus, linkService, findController,
  textLayerMode: TextLayerMode.ENABLE_PERMISSIONS,
  annotationMode: AnnotationMode.ENABLE,        // link e aspetto; i moduli restano di sola lettura
  annotationEditorMode: AnnotationEditorType.DISABLE,  // EDITING.md lo può attivare
  removePageBorders: false, maxCanvasPixels: 2 ** 24, l10n,
})
linkService.setViewer(viewer)
viewer.setDocument(pdfDocument); linkService.setDocument(pdfDocument)
```

Vincolo verificato (`web/pdf_viewer.mjs` r. 8020): **il `container` deve essere
posizionato in modo assoluto**, altrimenti il costruttore lancia un errore.
`PdfViewer.vue` lo garantisce con un contenitore `relative` e un figlio
`absolute inset-0 overflow-auto`.

Gli eventi del bus diventano stato reattivo in `useViewer()`:

| Evento `EventBus` | Stato esposto |
|---|---|
| `pagesinit`, `pagesloaded` | `ready`, `pageCount` |
| `pagechanging` | `page`, `pageLabel` |
| `scalechanging` | `scale`, `scaleValue` |
| `rotationchanging` | `rotation` |
| `updatefindmatchescount`, `updatefindcontrolstate` | `find.current`, `find.total`, `find.state` |
| `pagerendered`, `pagesdestroy` | notifica agli overlay (§8) |

Comandi: `goTo(page)`, `zoomIn/zoomOut`, `setScale('page-width'|'page-fit'|'page-actual'|number)`,
`rotate(±90)` (`viewer.pagesRotation`), `find(query, opts)` (via
`eventBus.dispatch('find', …)`), `goToDestination(dest)`, `close()`.

`goToDestination(dest)` **non** chiama `PDFLinkService.goToDestination`: quello,
quando la pagina di arrivo ha disegnato lo strato di testo, gli dà il focus
(scelta del lettore di Firefox per i lettori di schermo). Nell'indice di PDFix
romperebbe il pattern ARIA `tree`, perché il focus deve restare sulla voce. E se
lo strato era già pronto, il focus salterebbe al ridisegno successivo, per
esempio dopo uno zoom. PDFix risolve la pagina con `resolveDestination`
(`client/src/viewer/outline.js`) e chiama `PDFViewer.scrollPageIntoView`.
Trovato nel 2026-12 da un e2e instabile che falliva circa una volta su due. I
link dentro la pagina (strato delle annotazioni) usano ancora il link service:
lì il focus è già nel documento.

**Localizzazione di pdf.js.** Senza `l10n`, `PDFViewer` crea un `GenericL10n`
che, in assenza di `<link type="application/l10n">`, usa le stringhe inglesi
incorporate (nessuna rete: verificato in `#createBundleFallback`). Per avere
l'italiano si passa un adattatore che implementa l'interfaccia di
`types/web/l10n.d.ts` (`getLanguage`, `getDirection`, `get`, `translate`,
`translateOnce`, `destroy`, `pause`, `resume`) e risolve gli id `pdfjs-*` dai
dizionari del progetto sotto `viewer.pdfjs.*`. Servono una decina di chiavi
(etichette ARIA delle pagine, errori di rendering, `pdfjs-text-annotation-type`);
quelle dell'editor arriveranno con `EDITING.md`.

**Tema.** Il CSS di `pdf_viewer.css` si importa solo dentro il componente
(caricato pigramente) e si adatta con le sue variabili CSS (`--page-border`,
colori di evidenziazione della ricerca, selezione) mappate sui token del
`DESIGN-BRIEF`. La pagina resta bianca in tema scuro; lo sfondo attorno segue
il tema.

### 6.6 Miniature

> **Realizzato il 2026-12-07 (V.8)** con due scostamenti motivati in §19.2:
> caselle di altezza fissa (rapporto della pagina 1, le pagine diverse si
> adattano dentro la casella) e calcolo dell'intervallo visibile dallo
> scorrimento invece di `IntersectionObserver`. Il resto è come qui sotto.

Componente Vue nostro (`ViewerThumbnails.vue`): lista virtualizzata (altezza
stimata dal rapporto della pagina 1, corretta quando ogni pagina è nota),
`IntersectionObserver` sul contenitore del pannello, rendering a ~120 px con
`page.render` in un `<canvas>` (non data URL), `RenderTask.cancel()` quando la
miniatura esce dalla vista, cache LRU di ~150 canvas, `page.cleanup()` dopo il
disegno. Le miniature usano lo stesso `PDFDocumentProxy` della vista principale.

### 6.7 Password

> **Realizzato il 2026-12-07 (V.7)** come descritto; dettagli in §19.1.

`loadingTask.onPassword = (update, reason) => …` (verificato in `api.d.ts`
r. 842). `reason` vale `PasswordResponses.NEED_PASSWORD` o
`INCORRECT_PASSWORD`. Si mostra `PasswordPrompt.vue`; alla conferma
`update(password)`, all'annullamento `loadingTask.destroy()` e chiusura pulita.
La password vive solo nella closure della sessione e sparisce con essa.

Il visualizzatore **non** decifra il file su disco e non passa la password ad
altre operazioni: per togliere la protezione c'è `unprotect`.

### 6.8 PDF grandi

- Byte a intervalli (§6.2), `disableAutoFetch`.
- `maxCanvasPixels: 2**24` (16 Mpx, metà del default) con canvas di dettaglio
  attivo: zoom alti restano nitidi nella zona visibile senza allocare canvas
  giganti.
- Cache delle pagine di `PDFViewer` (default ragionevole) più `cleanup()` delle
  miniature.
- Chiusura: `viewer.setDocument(null)`, `linkService.setDocument(null)`,
  `pdfDocument.destroy()`, `viewer:close(handle)`. Il worker condiviso resta.
- Progresso di apertura (`loadingTask.onProgress`) mostrato solo oltre ~500 ms.

---

## 7. Sicurezza e CSP

### 7.1 Principi

1. Il documento è **dato non fidato**. Niente scripting (`enableScripting`
   assente, nessun `PDFScriptingManager`), niente `eval` (`isEvalSupported:
   false`), niente XFA.
2. Il renderer **non sceglie i file**: chiede per handle, il main decide.
3. Nessuna navigazione della finestra principale, nessuna rete.

### 7.2 Registro dei documenti (esiste dal 2026-12-06)

`electron/lib/document-registry.js`: un `Set` di percorsi assoluti
(`path.resolve`), alimentato solo dal main (`allow`, `has`):

- `files:choose` e `files:describe` → i file accettati dall'utente (solo se
  `describeFiles` li ha validati);
- `files:choose-one` → il file scelto per un parametro `file` (immagine della
  firma o della filigrana, certificato, allegato);
- `pdf:run` → `outputs` per le uscite a cartella, altrimenti `output`;
- (editing, Sprint 10 in poi) i file aperti con `editor:open` e salvati con
  `editor:save` (EDITING §4.5).

Oggi lo consultano `files:bytes` (`readPreviewBytes`) e, tramite
`unregisteredPath` di `electron/lib/operation-access.js`, `pdf:run` e
`pdf:inspect` per i file in ingresso e i parametri `file`. `viewer:open` lo
consulterà allo stesso modo; la storia V.2 non deve più crearlo, solo usarlo.
La stretta è coperta da `test/main-security.test.mjs` e da
`e2e/signature.spec.js`.

### 7.3 Content-Security-Policy

> **Verificata dallo spike V.0 e dalla storia V.3 (2026-12-06): invariata.**
> Worker moderno da Blob, XHR `file://` di cMaps/font/wasm, istanziazione
> WebAssembly nel worker, `FontFace` dei font standard, `PDFViewer` con il
> CSS iniettato: nessuna violazione, né nel pacchetto né dai sorgenti. Non
> servono `font-src blob:` (pdf.js carica i font con l'API `FontFace` da
> `ArrayBuffer`, fuori dalla CSP) né altre voci. Lo stringimento a
> `style-src-elem 'self'` **non** è stato fatto: il server di Vite inietta
> `<style>` in sviluppo e la politica è unica per build e sviluppo; il
> guadagno non vale una seconda politica. La suite e2e ora fallisce a ogni
> violazione (`watchContentSecurityPolicy` in `e2e/helpers.js`): così è
> emersa l'unica violazione esistente, `Function('return this')` del core-js
> incluso nella build UMD di `vuedraggable`, eliminata risolvendo il pacchetto
> al suo sorgente ESM (alias in `vite.renderer.config.js`).

Esiste dalla revisione del 2026-12-06. Non è un `<meta>` in
`client/index.html`: il main la applica come intestazione con
`session.webRequest.onHeadersReceived` (`installContentSecurityPolicy` in
`electron/lib/web-security.js`) a ogni risposta che è una pagina
dell'applicazione (`file:` e, in sviluppo, l'origine del server di Vite).
Electron consegna l'intestazione anche alle pagine `file://`, quindi una sola
regola copre build, sviluppo e splash, senza plugin Vite; in sviluppo `'self'`
copre il WebSocket dell'HMR.

```
default-src 'none';
script-src 'self' 'wasm-unsafe-eval';
worker-src blob:;
style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:;
font-src 'self' data:;
connect-src 'self';
object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
```

Motivazioni voce per voce (le stesse del commento in `web-security.js`):

| Voce | Perché |
|---|---|
| `'wasm-unsafe-eval'` | il worker (Blob, eredita la CSP del documento) istanzia `openjpeg.wasm`/`jbig2.wasm`. Non abilita `eval` di JavaScript (`isEvalSupported: false`). |
| `worker-src blob:` | il worker di pdf.js parte da un Blob (§6.3) |
| `style-src 'unsafe-inline'` | pdf.js imposta stili inline sui `span` dello strato di testo e Vue usa `:style`. Lo spike V.0 verifica se si può stringere a `style-src-attr 'unsafe-inline'` lasciando `style-src-elem 'self'`. |
| `img-src data: blob:` | data URL dell'anteprima attuale, Blob delle immagini della firma, icone del CSS di pdf.js |
| `font-src 'self' data:` | i percorsi di ripiego di pdf.js usano `@font-face` con `data:`; se il visualizzatore carica font da Blob, la voce va estesa a `blob:` nella storia V.3 |
| `connect-src 'self'` | XHR verso i propri asset `file://`; nessun host esterno |
| `frame-ancestors 'none'` | possibile solo come intestazione, ignorata in un `<meta>` |

`test/main-security.test.mjs` verifica la politica e a quali risposte si
applica. Resta da fare per il visualizzatore (V.3): un test e2e che raccolga gli
eventi `securitypolicyviolation` e fallisca se ce ne sono durante l'apertura di
un documento campione, e la verifica che cMaps, font standard e wasm
(`cMapUrl`, `standardFontDataUrl`, `wasmUrl`) si carichino con questa politica.

### 7.4 Navigazione e link

- `guardNavigation` (`electron/lib/web-security.js`, applicata da `window.js`)
  nega già ogni `will-navigate` verso un URL diverso dalla pagina corrente.
- I link esterni del PDF hanno `target="_blank"`: `setWindowOpenHandler`
  li nega tutti, senza aprirli. **Realizzato (V.3):** il canale
  `viewer:open-external` (`electron/ipc/viewer.js`, regole in
  `electron/lib/external-links.js`) ammette solo `http(s)` e `mailto:`, rifiuta
  le credenziali nell'URL (`https://banca@altro`) e **chiede conferma** con una
  finestra nativa che mostra l'URL completo (predefinito «Annulla»), poi
  `shell.openExternal`. La preferenza «non chiedere più» resta da decidere
  (§15.4). `mailto:` della segnalazione di un problema non passa di qui:
  `app:report-bug` costruisce l'indirizzo nel main e lo apre direttamente
  (verificato, invariato). `guardNavigation` resta com'è: il visualizzatore
  intercetta i clic sui link esterni e chiama il canale (§17.4).
- `PDFLinkService` con `externalLinkEnabled: true` e `ignoreDestinationZoom`
  falso; i link `Launch`/`GoToR` (altri file) sono ignorati.

---

## 8. Strati della pagina e punti di estensione per l'editing

Ogni pagina che `PDFViewer` crea (`div.page`) contiene, dal basso verso l'alto:

| # | Strato | Proprietario | Nel viewer | Per l'editing |
|---|---|---|---|---|
| 1 | `canvasWrapper` (canvas + canvas di dettaglio) | pdf.js | sì | ridisegno dopo una modifica (`pdfPage` ricaricato) |
| 2 | `textLayer` | pdf.js | sì (selezione, ricerca) | aggancio per evidenziazioni e redazioni basate sul testo |
| 3 | `annotationLayer` | pdf.js | sì (link; moduli in sola lettura) | `AnnotationMode.ENABLE_FORMS` per compilare moduli in pagina |
| 4 | `annotationEditorLayer` | pdf.js | **disattivato** | `annotationEditorMode` se `EDITING.md` sceglie l'editor nativo |
| 5 | `pdfix-overlay` | **PDFix (Vue)** | vuoto, già montato | firma, timbri, riquadri di ritaglio, selezione di aree, maniglie |

**Contratto dell'overlay** (`useViewer().overlays`):

```js
registerOverlay({
  id: 'signature',                     // univoco
  pages: 'all' | number[],             // dove montarlo
  component: SignatureOverlay,         // riceve le props sotto
})
// props passate a ogni istanza:
// { pageNumber, viewport, width, height, rotation, scale,
//   toPdf([x, y]) → [xPt, yPt], toView([xPt, yPt]) → [xPx, yPx] }
```

- Il montaggio usa `<Teleport>` nel `div.page` alla ricezione di `pagerendered`
  (e lo smonta su `pagesdestroy` o quando la pagina esce dalla cache): l'overlay
  scorre e scala con la pagina senza calcoli di posizione.
- `toPdf` / `toView` avvolgono `viewport.convertToPdfPoint` e
  `convertToViewportPoint`: tengono conto di `/Rotate`, rotazione della vista,
  scala e CropBox. **Tutte** le coordinate scambiate con il motore sono in punti
  PDF (origine in basso a sinistra, PLAN §17), mai in pixel o frazioni.
- Gli strati 1–4 hanno `pointer-events` gestiti da pdf.js; l'overlay attivo
  dichiara se cattura il puntatore (`interactive: true`) e in quel caso la
  selezione del testo si sospende.

Così `EDITING.md` può scegliere fra editor nativo di pdf.js (strato 4) e overlay
proprio (strato 5) senza modificare il visualizzatore.

Il contratto definitivo, con le regole per chi estende il visualizzatore, è in
[`PLAN.md` §12A.1 «Estendere il visualizzatore»](../../PLAN.md#12a1-estendere-il-visualizzatore);
i test che lo fissano sono descritti in §20.4 (V.14).

---

## 9. Integrazione con le operazioni esistenti

### 9.1 Aprire il risultato

`StatusBanner` mostra già `success.output` (o `outputs` per le uscite a cartella).
Si aggiunge «Apri» accanto al percorso quando l'uscita è un PDF
(`outputExtensionsOf(descriptor)` include `.pdf`); per le uscite a cartella, un
elenco dei file prodotti con «Apri» su ciascuno (primi 10, poi «e altri N»).
Il main registra le uscite (§7.2) prima di restituire il risultato.

### 9.2 Prima e dopo

`ViewerCompare.vue`: due `PdfViewer` affiancati (impilati sotto i 960 px CSS di
larghezza, la soglia di DESIGN-BRIEF §13.1) sullo stesso `PDFWorker`, con «scorrimento sincronizzato»
attivabile: la pagina e la scala dell'uno guidano l'altro. Si apre dal banner di
successo quando l'operazione ha **un** ingresso PDF e **un'**uscita PDF
(ruota, ritaglia, filigrana, numera, firma, ottimizza…). Per `merge`, `split`,
`nup` il confronto per pagina non ha senso e il comando non compare.

### 9.3 Riuso nel SignaturePlacer

Due passi, per non rompere una funzione già consegnata:

1. **Sprint 9A**: `preview.js` passa al loader comune (build moderna, asset
   offline, trasporto a intervalli). L'interfaccia di `openDocument` non cambia:
   `SignaturePlacer.vue` e `e2e/signature.spec.js` restano invariati e devono
   restare verdi. Beneficio immediato: le scansioni JBIG2 e i font non
   incorporati si vedono anche nell'anteprima della firma.
2. **Sprint 14, editing** (storia V.16, 5 SP, §12.3): il foglio del
   `SignaturePlacer` diventa un `PdfViewer` in modalità pagina singola con la
   firma come overlay (strato 5). Il modello del piazzamento (frazioni della
   pagina) si converte in punti con `toPdf`. Lo si fa insieme a `EDITING.md`,
   perché è il primo vero cliente dell'overlay.

### 9.4 Altre anteprime future

Le operazioni con parametri geometrici (ritaglia margini, filigrana con
immagine, numerazione) potranno mostrare l'effetto sull'overlay prima di
eseguire. Non rientrano in questo studio; l'API di §8 è pensata per loro.

---

## 10. Interfaccia

L'aspetto (colori, tipografia, spaziature, raggi, icone) è materia di
`docs/DESIGN-BRIEF.md`; questo studio fissa solo struttura e vincoli
funzionali:

- **Contenitore**: finestra modale a tutta area (`role="dialog"`,
  `aria-modal`, trappola del focus, Esc chiude, focus restituito alla voce
  dell'elenco). Sotto resta lo stato dell'app; nessun router nuovo.
- **Barra**: nome file; pannello laterale on/off; pagina «n di N» modificabile;
  zoom − / % / +; menu adattamento; rotazione ↺ ↻; ricerca; chiudi. Sotto i
  960 px CSS i comandi secondari vanno in un menu «Altro».
- **Pannello laterale**: schede Miniature / Indice (l'indice solo se esiste).
  Chiuso di default, e sovrapposto quando aperto, sotto i 960 px CSS
  (DESIGN-BRIEF §13.1).
- **Stati**: caricamento (scheletro della pagina, niente salti di layout),
  password, errore (con «Riprova» e «Chiudi»), documento vuoto.
- **Tastiera**: tabella delle scorciatoie nella finestra informazioni o in un
  aiuto `?`. Nessuna scorciatoia senza modificatore mentre il focus è in un
  campo.
- **Movimento**: transizioni brevi su apertura e pannelli, nessuna animazione
  di scroll se `prefers-reduced-motion`.
- **Icone**: SVG inline come nel resto dell'app (nessun font di icone, nessuna
  CDN). Le immagini di `pdf_viewer.css` (`web/images`, 336 KB) servono solo alla
  UI nativa di pdf.js che non usiamo: si importa un CSS ridotto (§11).
- **i18n**: chiavi sotto `viewer.*` in `it.js` ed `en.js`; anche i messaggi di
  errore del main (`electron/lib/strings.js`).

---

## 11. Packaging e dimensioni

| Voce | Oggi | Dopo | Delta |
|---|---|---|---|
| `pdf.min` (legacy → moderna) | 485 KB | ~459 KB | −26 KB |
| `pdf.worker.min` (legacy → moderna) | 1,32 MB | ~1,27 MB | −50 KB |
| `pdf_viewer.mjs` (componente) | — | ~320 KB (≈72 KB gzip) | +320 KB |
| CSS del viewer (ridotto: senza toolbar, sidebar, editor) | — | 20–40 KB | +40 KB |
| cMaps | — | 1,2 MB | +1,2 MB |
| Font standard | — | 0,8 MB | +0,8 MB |
| WASM (openjpeg, jbig2, qcms) | — | 0,45 MB | +0,45 MB |
| Componenti Vue del viewer | — | ~40 KB | +40 KB |
| **Renderer** | **2,2 MB** | **≈ 5,0 MB** | **≈ +2,8 MB** |

Misurato con `tar | gzip` sugli asset: cMaps + font + wasm compressi = 1,68 MB.
Sui pacchetti (AppImage 123 MB, deb 88 MB) l'aumento atteso è **≈ +1,5–2 MB**
(+1–2 %), molto sotto la soglia di rischio dei dati OCR (PLAN §15). Va
**misurato** in V.14 come chiede PLAN §12.5 per lo Sprint 8.

Cosa **non** cambia: nessuna dipendenza nativa, nessun `extraResources`
(tutto dentro `dist/renderer` nell'asar), nessun binario fuori dal bundle,
`files` di `package.json` invariato (copre già `dist/**/*`; le mappe `*.map`
restano escluse). Il caricamento resta pigro: chi non apre il visualizzatore non
paga né memoria né tempo d'avvio.

**Certificazione** (preferenze del progetto): il task tocca la build del
renderer, quindi a fine sprint la build Linux certificata (AppImage, deb, rpm,
snap, i target reali di `package.json`) va rilanciata senza bump con
`npm run package:linux` ([`WORKFLOW.md` §2.7](../WORKFLOW.md#27-build-linux-certificata-in-locale))
e gli smoke test devono aprire un PDF nel
visualizzatore dall'artefatto finale; Windows e macOS si certificano nei job CI
dedicati. La guardia `verify:packaging` controlla la presenza di
`dist/renderer/pdfjs/{cmaps,standard_fonts,wasm}`.

---

## 12. Piano: Sprint 9A e 9B

Stima con le regole di PLAN: 1 SP ≈ 1,5 h, sprint da 30 SP. Ogni storia segue la
Definition of Done di PLAN §13, adattata: il visualizzatore non è
un'operazione del catalogo, quindi le righe «descrittore nel catalogo» e «test
di motore con `runRequest`» si sostituiscono con «test del main su file veri»
(`node --test`) dove la storia tocca `electron/`.

### 12.1 Sprint 9A — Fondamenta del visualizzatore (30 SP)

**Obiettivo di sprint:** dall'elenco si apre un PDF e lo si legge: scorrimento,
pagina, zoom, rotazione, testo selezionabile, link; offline e sicuro.

| # | Storia | SP | Criteri di accettazione |
|---|---|---|---|
| V.0 ✅ | **Spike tecnico sull'artefatto impacchettato** (fatto 2026-12-06, §14.1) | 3 | Su AppImage e `linux-unpacked`: build moderna + worker Blob funziona; `pdf_viewer.mjs` con `globalThis.pdfjsLib`; XHR `file://` dentro l'asar per cMaps/font/wasm (o deciso il ripiego `viewer:asset`); CSP di §7.3 senza violazioni; JBIG2 e CID visibili. Esito scritto in PLAN §18. |
| V.1 ✅ | **Loader pdf.js unico e asset offline** (fatto 2026-12-06) | 5 | `client/src/viewer/engine/{pdfjs,assets}.js`; plugin Vite inline che copia cMaps, font standard e i tre wasm; `preview.js` migrato senza cambiare API; `verify:packaging` controlla gli asset; versione di `pdfjs-dist` bloccata. Test della firma verdi. |
| V.2 ✅ | **Registro documenti e canale a intervalli** (fatto 2026-12-06) | 5 | `document-registry.js` esiste già e `files:bytes` lo consulta (revisione del 2026-12-06): la storia lo usa per `viewer:open/read/close`, preload; handle chiusi alla chiusura/ricarica; `IpcRangeTransport`. Percorso non registrato → errore tradotto. |
| V.3 ✅ | **CSP e navigazione** (fatto 2026-12-06) | 3 | CSP via intestazione e `will-navigate` negato esistono già (`electron/lib/web-security.js`): la storia verifica la politica con gli asset di pdf.js (estendendola solo dove serve, con motivo), apre i link esterni `http(s)` e `mailto:` con conferma, e aggiunge il listener `securitypolicyviolation` all'intera suite e2e senza violazioni. |
| V.4 ✅ | **Sessione e `PdfViewer.vue`** (fatto 2026-12-06, §18) | 8 | `session.js`, `useViewer.js`, adattatore l10n, overlay montato vuoto (§8); scorrimento continuo virtualizzato; pagina corrente; zoom (±, %, larghezza, pagina, reale, Ctrl+rotellina/±/0); rotazione vista; selezione e copia; link interni. Tema chiaro/scuro. |
| V.5 ✅ | **Apertura dal FileList e guscio modale** (fatto 2026-12-06, §18) | 4 | Comando «Visualizza» su ogni PDF (pulsante, doppio clic, Invio); `ViewerDialog.vue` con barra, chiusura Esc, focus restituito; voce disattivabile nelle preferenze; 800×600 senza scroll orizzontale. |
| V.6 ✅ | **Errori, i18n e README della parte 9A** (fatto 2026-12-06, §18) | 2 | Errori RV-13 tradotti; chiavi it/en con parità; README («Visualizzare un documento») e CHANGELOG. |

### 12.2 Sprint 9B — Navigazione avanzata e integrazione (30 SP)

**Obiettivo di sprint:** il visualizzatore diventa uno strumento di lavoro:
password, miniature, indice, ricerca, documenti enormi, risultati e confronto.

| # | Storia | SP | Criteri di accettazione |
|---|---|---|---|
| V.7 ✅ | **Documenti con password** (fatto 2026-12-07, §19.1) | 3 | RV-10: richiesta, errata, annulla; nessuna traccia della password in log, preferenze o IPC. |
| V.8 ✅ | **Miniature virtualizzate** (fatto 2026-12-07, §19.2) | 5 | RV-3: corrente evidenziata e visibile; tastiera; 1000 pagine fluide; cancellazione dei render fuori vista. |
| V.9 ✅ | **Indice (outline)** (fatto 2026-12-07, §19.3) | 3 | RV-7: albero ARIA, espandi/comprimi, navigazione; scheda assente senza indice. Verificato su un PDF prodotto da `bookmarks`. |
| V.10 ✅ | **Ricerca** (fatto 2026-12-07, §19.4) | 5 | RV-6: barra Ctrl+F, contatore, opzioni, evidenzia tutte, messaggio per documenti senza testo. |
| V.11 ✅ | **PDF grandi e pulizia memoria** (fatto 2026-12-07, §20.1) | 3 | RV-11 con un PDF generato di 2000 pagine; memoria del renderer stabile dopo 10 aperture/chiusure; prima pagina sotto i 3 s sul PDF grande. |
| V.12 ✅ | **Apri il risultato** (fatto 2026-12-07, §20.2) | 2 | «Apri» nel banner per uscite PDF singole e a cartella; il percorso è registrato dal main. |
| V.13 ✅ | **Confronto prima/dopo** (fatto 2026-12-07, §20.3) | 4 | `ViewerCompare.vue` con worker condiviso e sincronizzazione attivabile; presente solo per operazioni 1→1. |
| V.14 ✅ | **API overlay documentata e test di contratto** (fatto 2026-12-07, §20.4) | 3 | `registerOverlay`, `toPdf`/`toView` testati con pagine `/Rotate 90` e CropBox spostato; sezione «Estendere il visualizzatore» in PLAN, letta da `EDITING.md`. |
| V.15 | **Chiusura: misure, documentazione, certificazione** | 2 | Misura AppImage/deb/rpm/snap prima e dopo in CHANGELOG; README completo; `npm run package:linux` verde (senza bump); job CI Windows/macOS verdi. |

### 12.3 Storia rimandata all'editing (Sprint 14)

| # | Storia | SP | Criteri |
|---|---|---|---|
| V.16 | `SignaturePlacer` sul visualizzatore (overlay) | 5 | La firma è un overlay di strato 5; coordinate da `toPdf`; `e2e/signature.spec.js` invariato e verde (stesso confronto delle coordinate scritte nel file). |

### 12.4 Posizione nell'ordine di PLAN §14 e dipendenze con lo Sprint 8

```
… ──► Sprint 7 ──► Sprint 9A ──► Sprint 9B ──► Sprint 8 ──► Sprint 10 … 23
       firma       viewer:       viewer:       OCR          editing, fasi 0–5
       (fatto)     fondamenta    navigazione   (tesseract   (EDITING.md §7.8)
                                               + risorse)
```

È la roadmap unica di [`TRD.md` §11.0](../TRD.md#110-roadmap-unica-comune-a-tutti-i-documenti-di-docs),
condivisa da tutti i documenti di `docs/`.

- **Numerazione**: «9» per non rinumerare lo Sprint 8, già citato in molte
  sezioni di PLAN; l'ordine di esecuzione però lo precede.
- **Perché prima dell'OCR**: il criterio di PLAN §14 è il rischio crescente. Il
  visualizzatore **non aggiunge librerie** (pdfjs-dist è già nel bundle) e
  aumenta il pacchetto di ~2 MB; l'OCR aggiunge `tesseract.js` e decine di MB di
  dati di lingua. Il rischio del viewer è minore.
- **Dipendenze verso lo Sprint 8**:
  - 8.2 «Rasterizzatore in finestra nascosta» (13 SP) **dipende da V.0 e V.1**:
    la finestra nascosta carica lo stesso loader, con gli stessi asset offline
    (senza cMaps e wasm le scansioni JBIG2 e i testi CJK verrebbero rasterizzati
    vuoti, e l'OCR non troverebbe nulla). Con V.1 fatto, 8.2 scende a
    **≈ 8 SP**: restano la finestra, l'IPC dei pixel e i test.
  - 8.3/8.5: il visualizzatore diventa il modo naturale di **verificare** l'OCR
    (la ricerca di V.10 trova il testo riconosciuto) anche nei test e2e.
  - Nessuna dipendenza inversa: il visualizzatore non richiede nulla dallo
    Sprint 8. Il messaggio di V.10 per i documenti senza testo cita l'OCR solo
    se la funzione è installata.
- **Verso gli Sprint 10–23 (editing)**: V.4 (overlay montato) e V.14
  (contratto) sono prerequisiti della fase 0; V.16 si esegue nello Sprint 14
  (EDITING §7.8).
- **Se il tempo è poco**: 9A da solo è consegnabile (apertura, lettura, zoom,
  link). Nell'ordine di valore di 9B: V.12 apri il risultato, V.10 ricerca, V.7
  password.

---

## 13. Test richiesti

Tre livelli come PLAN §3.2 regola 5. Gli e2e **sempre** sotto `xvfb-run -a`
(mai sul display reale).

### 13.1 Unitari (vitest, `npm run test:unit`)

pdf.js non gira in happy-dom con canvas: il loader è **mockato** e si testano
la logica e i componenti.

- `transport`: richieste di intervallo, errori propagati, nessuna richiesta
  oltre `length`.
- `assets`: costruzione degli URL; nel ripiego, lista bianca dei nomi.
- `l10n`: ogni id `pdfjs-*` usato ha una chiave in it ed en; ripiego all'inglese
  di pdf.js per gli altri.
- `useViewer`: eventi del bus → stato; comandi → chiamate corrette
  (`currentScaleValue`, `pagesRotation`, `dispatch('find')`).
- `toPdf`/`toView`: andata e ritorno con rotazioni 0/90/180/270 e CropBox
  spostato (funzioni pure sul `viewport` di pdf.js, istanziabile senza canvas).
- Componenti: `ViewerToolbar` (limiti di pagina e zoom, stati disabilitati),
  `PasswordPrompt`, `ViewerThumbnails` (virtualizzazione: numero di elementi
  montati limitato), `ViewerOutline` (albero e tastiera).
- Parità delle chiavi it/en (test esistente).

### 13.2 Main su file veri (`node --test`)

- `document-registry`: solo percorsi registrati; normalizzazione; risalite
  (`..`) e link simbolici rifiutati.
- `viewer:read`: limiti (negativi, oltre la fine, chunk eccessivo, handle
  ignoto o chiuso); i byte letti coincidono con il file.
- `verify-packaging-assets`: segnala cMaps/font/wasm mancanti.

### 13.3 End-to-end (Playwright, `xvfb-run -a npm run test:e2e`)

Nuovo `e2e/viewer.spec.js`; documenti costruiti col motore come in
`e2e/helpers.js` (niente nuovi PDF binari nel repository, salvo i tre campioni
di resa sotto).

| Test | Verifica |
|---|---|
| apertura dall'elenco | doppio clic → dialogo, «1 di 4», Esc chiude e il focus torna alla voce |
| navigazione | campo pagina, PgGiù, Fine → «4 di 4» |
| zoom e adattamento | «larghezza pagina» cambia la scala; Ctrl+0 torna al 100 % |
| rotazione vista | dopo ↻ la pagina è orizzontale; il file su disco è identico (hash) |
| selezione e copia | si seleziona il testo di `sample1.pdf`, Ctrl+C, il contenuto degli appunti coincide |
| link interni | un PDF con link a pagina 3 (costruito con pdf-lib) porta a «3 di N» |
| link esterni | nessuna navigazione della finestra; il gestore riceve l'URL (stub di `shell.openExternal` nell'automazione) |
| password | documento protetto con l'operazione `protect`; password errata → messaggio; giusta → pagina visibile |
| outline | documento da `bookmarks` → albero con le voci, clic naviga |
| ricerca | parola presente → «1 di N», evidenziazione; assente → «non trovato» |
| miniature | clic sulla 3 → «3 di N» |
| apri il risultato | dopo `rotate`, «Apri» mostra il risultato |
| prima/dopo | dopo `watermark`, due viste affiancate |
| offline | intercettazione delle richieste della sessione: nessuna `http(s)` durante l'intera spec |
| CSP | nessun `securitypolicyviolation` durante apertura e navigazione |
| percorso non autorizzato | `window.pdfix.viewer.open('/etc/…pdf')` da console → errore |
| resa offline | tre campioni piccoli (CJK con font non incorporato, Helvetica non incorporata, JBIG2): pixel non bianchi nell'area del testo |
| 800×600 | nessuno scroll orizzontale, pannello chiuso |
| firma (regressione) | `e2e/signature.spec.js` invariato e verde |

Il test sul PDF grande (V.11) gira su un file generato al volo di 2000 pagine
ed è marcato `@slow`, escluso dalla corsa rapida ma incluso in CI e prima del
rilascio. Il test sull'artefatto impacchettato (`test:e2e:packaged`,
`--appimage`) aggiunge l'apertura di un PDF nel visualizzatore: è il controllo
che gli asset siano davvero nell'asar.

Se un test fallisce: distinguere regressione da ambiente (GPU assente sotto
Xvfb → pdf.js usa il canvas software, più lento ma corretto; tempi da tarare,
non da ignorare).

---

## 14. Rischi

| Rischio | Impatto | Come accorgersene presto | Mitigazione |
|---|---|---|---|
| XHR `file://` dentro l'asar non funziona con `sandbox` e CSP | **chiuso dallo spike V.0** (§14.1): funziona | `e2e/viewer-engine.spec.js` gira anche sui pacchetti nella build certificata | se una versione futura di Electron lo rompesse: ripiego `BinaryDataFactory` su IPC `viewer:asset` (§6.4) |
| `web/pdf_viewer.mjs` cambia API tra versioni | medio: aggiornamenti dolorosi | il controllo di versione di pdf.js lancia subito un errore | versione bloccata; un solo modulo adattatore; aggiornamento come storia con e2e |
| CSP rompe parti esistenti o gli asset del visualizzatore (cMaps, font, wasm) | medio; per le parti esistenti la CSP è attiva dal 2026-12-06 con la suite e2e verde | suite e2e completa con il listener `securitypolicyviolation` | storia V.3 isolata, prima di V.4; voci motivate e minime |
| Stretta di `files:bytes` sul registro rompe la firma | chiuso: stretta fatta il 2026-12-06, `files:choose-one` registra il file | `e2e/signature.spec.js`, `test/main-security.test.mjs` | — |
| PDF malevolo (bomba di decompressione, immagini enormi) | medio: renderer bloccato o fuori memoria | PDF di prova con immagine 30000×30000 | `maxImageSize`, `maxCanvasPixels`, worker separato; il crash del worker chiude il documento con errore, non l'app |
| Memoria con documenti enormi | medio | V.11 con misura dopo 10 aperture | intervalli, `disableAutoFetch`, `cleanup()`, chiusura esplicita degli handle |
| CSS di pdf.js in conflitto con Tailwind/tema scuro | basso | revisione visiva nei due temi | CSS importato solo nel componente, variabili mappate sui token; CSS ridotto |
| Link che ingannano (testo ≠ destinazione) | medio: phishing | — | conferma con URL completo; solo `http(s)`/`mailto` |
| Duplicazione legacy + moderna nel bundle | chiuso (V.1): solo la build moderna, un solo loader | dimensione di `dist/renderer/assets` in V.15 | un solo loader; mock nei test |
| Lentezza sotto Xvfb rende instabili gli e2e | basso | flakiness in CI | attese su eventi (`pagerendered`), mai su tempi fissi |
| Il viewer viene percepito come editor | basso | — | barra senza comandi di modifica; rotazione dichiarata «solo vista» |

### 14.1 Esito dello spike V.0 (2026-12-06)

**Dove.** `release/linux-unpacked` costruito con `npx electron-builder --linux
dir` (stesso asar dei pacchetti: `dist/renderer` con `pdfjs/` dentro
`app.asar`), Electron 43.2.0, finestra con `sandbox: true` e la CSP di §7.3,
sotto `xvfb-run -a`, pilotato con Playwright. Per lo spike, e solo per lo
spike, la build esponeva il loader e il trasporto su `window`; il gancio è
stato tolto e le verifiche permanenti sono in `e2e/viewer-engine.spec.js`,
che la build certificata esegue sui payload di AppImage, deb, rpm e snap.

**Esito: strada 1 (§6.4), nessun canale `viewer:asset`.**

| Verifica | Risultato |
|---|---|
| Build moderna `pdf.min.mjs` + worker `pdf.worker.min.mjs?raw` da Blob | parte (`blob:file://…`, worker modulo), versione 6.3.289 |
| XHR `file://…/app.asar/dist/renderer/pdfjs/wasm/openjpeg.wasm` | stato 200, 252 032 byte (anche `fetch` `file://` risponde 200, ma pdf.js usa XHR fuori da `http(s)`) |
| JPEG 2000 (`openjpeg.wasm`), pagina 400×400 px | senza asset 0 px scuri (decoder non inizializzato); con il loader 25 600 px (il quadrato atteso) |
| CCITT G3 (`jbig2.wasm`) | senza asset 0; con il loader 25 600 |
| Testo giapponese, font CID non incorporato (`UniJIS-UCS2-H`) | senza cMaps pagina bianca e testo vuoto; con il loader 3 956 px e testo «日本語» |
| Helvetica non incorporata | uguale (3 145 / 3 147 px): ora dai font Liberation inclusi, non da quelli di sistema |
| `qcms_bg.wasm` | mai richiesto: serve `useWorkerFetch`, impossibile con il worker da Blob (§6.4) |
| Trasporto a intervalli, PDF da 6,29 MB (3 pagine, immagini da 2 MB) | pagina 1 resa con 6 letture, ≈ 3,0 MB: primo blocco, coda (xref), tre blocchi da 256 KB e un gruppo contiguo da 1,8 MB; dopo `destroy` l'handle è chiuso (`viewer.unknownHandle`) |
| `web/pdf_viewer.mjs` dopo `globalThis.pdfjsLib` | importato senza errore di versione; `PDFViewer` + `EventBus` + `PDFLinkService` rendono la pagina CID (canvas 1040×1040, strato di testo «日本語») **solo con `pdf_viewer.css` caricato**: senza, le pagine hanno dimensione zero e non si disegnano |
| CSP | nessuna violazione nel pacchetto (evento `securitypolicyviolation` e console). Dai sorgenti una sola, preesistente: core-js di `vuedraggable` (§7.3), eliminata |

Avvisi in console solo nei confronti volutamente «senza asset» (`Ensure that
the wasmUrl/cMapUrl API parameter is provided`). Tempi: 30–160 ms per
campione, apertura compresa.

---

## 15. Domande aperte

1. **Contenitore**: modale a tutta area (proposto) o pannello affiancato
   all'elenco su finestre larghe? Decide il `DESIGN-BRIEF`.
2. ~~**Editor nativo di pdf.js** (strato 4) o overlay proprio (strato 5)?~~
   **Deciso da `EDITING.md`** (§2 (A), §4.3): overlay proprio sullo strato 5
   (`EditOverlay.vue` registrato con `registerOverlay`); lo strato 4 resta
   disattivato. Il visualizzatore continua a supportare entrambi.
3. **Moduli AcroForm**: mostrarli compilabili (`AnnotationMode.ENABLE_FORMS`) già
   nel viewer, con salvataggio via motore (`formfill`)? Proposto di no in 9A/9B:
   è editing.
4. **Conferma sui link esterni**: sempre, o solo se il testo del link differisce
   dall'URL?
5. **Ricordare posizione e zoom** per documento (preferenze)? Utile, fuori
   stima: +2 SP.

---

## 16. Manutenzione del documento

Questo studio **va aggiornato a ogni nuova funzionalità** che tocca il
visualizzatore, l'anteprima pdf.js (`client/src/lib/preview.js`), i canali
`viewer:*` o `files:bytes`, la CSP o la navigazione della finestra:

- **Quando una storia V.n viene realizzata**: segnarla come fatta in §12, e
  spostare il contratto reale (canali, preload, opzioni di pdf.js) in
  `BACKEND-SCHEMA.md` §3–§4 e in `TRD.md` (da §11.2 alla sezione funzionale).
  Le parti di §4–§8 che descrivono una proposta diventano descrizione
  dell'esistente o si tolgono.
- **Aggiornamento di `pdfjs-dist`**: ricontrollare le API citate (righe dei
  sorgenti, firme dei `.d.ts`) e le dimensioni di §11.
- **Nomi condivisi**: canali `viewer:*`, strati di §8, API `registerOverlay` /
  `toPdf` / `toView`, scorciatoie di RV-4 e numerazione degli sprint devono
  restare identici in `EDITING.md`, `DESIGN-BRIEF.md` §13, `BACKEND-SCHEMA.md`
  §14 e `TRD.md` §11; un cambiamento si fa in tutti insieme.
- **Sicurezza della finestra**: una modifica a `electron/lib/web-security.js`
  (CSP, `guardNavigation`) o a `electron/lib/document-registry.js` si riporta
  in §2.2, §2.3, §7.2–§7.4.
- **Requisiti di prodotto**: PRD-85…88 di `PRD.md`; se uno studio e il PRD
  divergono, vale il PRD.
- **API realizzate** (§17): una modifica a loader, trasporto o preload si
  riporta lì nello stesso cambiamento, con `BACKEND-SCHEMA.md` §3–§4.
- Aggiornare la riga «Ultimo allineamento al codice» in testa.

---

## 17. API per V.4

Contratto realizzato con le storie V.0–V.3 (2026-12-06), da usare così com'è
per `session.js`, `useViewer.js`, `PdfViewer.vue` e il dialogo (V.4–V.6). Le
firme sono quelle del codice; i moduli sono in `client/src/viewer/engine/`.
Nessun altro file dell'app deve importare `pdfjs-dist`.

### 17.1 Loader — `engine/pdfjs.js`

```js
loadPdfjs(): Promise<typeof import('pdfjs-dist')>
// Singleton. Build moderna `pdfjs-dist/build/pdf.min.mjs`; imposta
// GlobalWorkerOptions.workerSrc (Blob dal testo di pdf.worker.min.mjs?raw) e
// globalThis.pdfjsLib. Se il caricamento fallisce si può richiamare.

loadPdfViewer(): Promise<typeof import('pdfjs-dist/web/pdf_viewer.mjs')>
// Dopo loadPdfjs(): PDFViewer, EventBus, PDFLinkService, PDFFindController,
// LinkTarget, ScrollMode, SpreadMode, TextLayerMode… della stessa versione.
// Oggi nessuno la chiama: il chunk (≈170 KB) compare nel bundle quando V.4 la usa.

sharedWorker(): Promise<PDFWorker>
// Un worker per finestra; ricreato solo se distrutto. Non distruggerlo alla
// chiusura di un documento.

documentOptions(overrides?: object): Promise<object>
// { isEvalSupported: false, enableXfa: false, cMapUrl, standardFontDataUrl,
//   wasmUrl, cMapPacked: true, useWasm: true, useSystemFonts: false,
//   isOffscreenCanvasSupported: true, maxImageSize: 2 ** 28,
//   disableAutoFetch: true, disableStream: true, worker: <condiviso>,
//   ...overrides }
```

### 17.2 Asset — `engine/assets.js`

```js
ASSET_ROOT = 'pdfjs/'
assetUrls(baseURI = document.baseURI): { cMapUrl, standardFontDataUrl, wasmUrl }
// URL assoluti che terminano con '/', relativi all'index.html
// (file://…/app.asar/dist/renderer/pdfjs/… nel pacchetto,
//  http://127.0.0.1:5173/pdfjs/… in sviluppo).
```

### 17.3 Trasporto — `engine/transport.js`

```js
RANGE_CHUNK_SIZE = 262144     // blocco di pdf.js e prima lettura
MAX_READ_BYTES  = 4194304     // limite per chiamata del main; multiplo del blocco

class ViewerChannelError extends Error {
  code: string                // codice della busta, da tradurre con errors.<code>
  params: object
  result: EngineFailure       // la busta originale {ok:false, code, params, error}
}

openRangeDocument(filePath: string, options?: {
  viewer?: typeof window.pdfix.viewer,   // predefinito: useBridge().viewer
  onError?: (error: Error) => void,      // lettura fallita a documento aperto
  ...getDocumentOptions                  // es. password; range/length/rangeChunkSize sono fissati
}): Promise<{
  task: PDFDocumentLoadingTask,          // per task.onPassword, task.onProgress
  promise: Promise<PDFDocumentProxy>,    // rifiuta con l'errore del canale se è lui la causa
  name: string, size: number, handle: string,
  transport: IpcRangeTransport,
  destroy(): Promise<void>,              // distrugge il documento e chiude l'handle
}>
// Rifiuta con ViewerChannelError se il main nega l'apertura
// (files.notAllowed, files.unsupported, files.unreadable, viewer.tooManyOpen).

rangeTransportClass(pdfjs) → class IpcRangeTransport extends PDFDataRangeTransport
  constructor({ viewer, handle, size, initialData, onError })
  get handle(): string
  get closed(): boolean
  requestDataRange(begin, end)   // chiamato da pdf.js; spezza in letture ≤ 4 MB
  abort()                        // chiamato da pdf.js alla distruzione → close()
  close(): Promise<void>         // rilascia l'handle; idempotente
```

Sequenza attesa in `session.js`:

```js
const { PDFViewer, EventBus, PDFLinkService, PDFFindController } = await loadPdfViewer()
const opened = await openRangeDocument(path, { onError: (error) => fail(error) })
opened.task.onPassword = (update, reason) => askPassword(update, reason)   // V.7
const pdfDocument = await opened.promise
// … PDFViewer come in §6.5, poi viewer.setDocument(pdfDocument)
// chiusura (§6.8): viewer.setDocument(null); linkService.setDocument(null); await opened.destroy()
```

Messaggi d'errore: `engineErrorMessage(error.result, t, fallback)` di
`client/src/lib/errors.js` per `ViewerChannelError`; le eccezioni di pdf.js
(`InvalidPDFException`, `PasswordException`, `ResponseException`) vanno
mappate da V.6 su chiavi `viewer.errors.*`.

### 17.4 Preload — `window.pdfix.viewer`

```js
open(filePath: string): Promise<{ handle: string, size: number, name: string } | EngineFailure>
read(handle: string, begin: number, end: number): Promise<Uint8Array | EngineFailure>
close(handle: string): Promise<boolean | EngineFailure>
openExternal(url: string): Promise<{ ok: true, opened: boolean, url: string } | EngineFailure>
```

Regole del main (`electron/lib/viewer-files.js`, `external-links.js`;
contratto completo in `BACKEND-SCHEMA.md` §3–§4): solo PDF del registro;
handle legati alla pagina, al massimo 16, chiusi anche alla chiusura o al
ricaricamento della pagina; letture intere `0 ≤ begin < end ≤ size`, al
massimo 4 MB; link solo `http(s)`/`mailto:` senza credenziali, aperti dopo
una conferma nativa. Il ponte inerte di `useBridge.js` e il doppio dei test
(`client/tests/helpers.js`, `installBridge`) hanno la stessa sezione.

**Link esterni nel visualizzatore.** `guardNavigation` nega `window.open` e
ogni navigazione: un clic su un link esterno dello strato delle annotazioni,
lasciato a sé, non fa nulla. V.4 intercetta il clic in cattura sul
contenitore e lo passa al canale:

```js
container.addEventListener('click', (event) => {
  const link = event.target.closest?.('.annotationLayer a[href]')
  if (!link || link.getAttribute('href').startsWith('#')) return   // interni: PDFLinkService
  event.preventDefault()
  bridge.viewer.openExternal(link.href)   // il main rifiuta gli schemi non ammessi
}, true)
```

### 17.5 Vincoli verificati dallo spike che V.4 deve rispettare

- **`pdf_viewer.css` è obbligatorio**: senza, `PDFViewer` crea le pagine ma
  non le disegna (dimensione zero). Va importato nel componente caricato
  pigramente; la CSP lo ammette già (file `'self'`, stili in linea).
- Il `container` di `PDFViewer` deve essere posizionato in modo assoluto (§6.5).
- Lo spike imposta `currentScaleValue = 'page-width'` su `pagesinit`, come
  gli esempi di pdf.js: è la configurazione provata (che serva davvero non è
  stato isolato).
- Nessuna nuova voce CSP serve per worker, asset, font, transport o
  `PDFViewer`. Se V.4 ne aggiunge una, la suite e2e fallirà finché il motivo
  non è scritto in `web-security.js` e §7.3.

### 17.6 Strumenti di test pronti

- **Unità**: mock del loader con `vi.mock('../src/viewer/engine/pdfjs.js', …)`
  (esempi in `client/tests/viewer-transport.test.js` e `preview.test.js`); il
  loader vero è provato con i moduli di `pdfjs-dist` sostituiti
  (`client/tests/viewer-loader.test.js`).
- **Main**: `test/viewer-channel.test.mjs` (file veri, `webContents` finto).
- **E2E**: `launchApp({ env })` per variabili in più; `PDFIX_E2E_EXTERNAL_ANSWER=open`
  conferma i link esterni (altrimenti si annulla) e `shell.openExternal` si
  sostituisce con `app.evaluate` come in `e2e/shell.spec.js`;
  `e2e/render-samples.js` costruisce al volo i campioni JPEG 2000, CCITT, CID
  e Helvetica (`writeRenderSamples(dir)`, `SAMPLE_TEXT`); ogni `close()` di
  sessione fallisce se la CSP ha bloccato qualcosa (`cspViolations()` per
  leggerle prima).

---

## 18. Realizzazione dello Sprint 9A (V.4–V.6)

Fatto il 2026-12-06. Questa sezione registra **cosa è stato costruito e
perché**, dove il codice si discosta dal piano o lo precisa. Le API di base
restano quelle di §17.

### 18.1 Moduli

| File | Ruolo |
|---|---|
| `client/src/viewer/session.js` | `createViewerSession({container, viewer, l10n, bridge, onEvent, onError})` → `{open(path), close(), viewer, linkService, eventBus, document, closed}`. Apre con `openRangeDocument`, crea `EventBus`, `PDFLinkService` e `PDFViewer`; `close()` è idempotente: annulla gli ascoltatori (`AbortController`), `setDocument(null)` su viewer e link service, `opened.destroy()` (documento + handle del main). Dopo ogni `await` controlla se è stata chiusa: una chiusura a metà apertura distrugge ciò che arriva dopo e rifiuta con `SessionClosedError` (non è un errore da mostrare). |
| `client/src/viewer/useViewer.js` | Stato reattivo in sola lettura (`status` idle/loading/ready/error, `page`, `pageCount`, `pageLabel`, `scale`, `scaleValue`, `rotation`, `name`, `size`, `error`, `errorCode`), mappa delle pagine disegnate per gli overlay, registro degli overlay e comandi (`goTo`, `next`, `previous`, `first`, `last`, `setScale`, `zoomIn`, `zoomOut`, `resetZoom`, `rotate`, `retry`). Un contatore di generazione scarta gli eventi di sessioni già sostituite. La sessione si chiude con lo scope (`onScopeDispose`). La sessione è iniettabile (`createSession`) per i test. |
| `client/src/viewer/zoom.js` | Funzioni pure: limiti 25–400 %, passi `[25,33,50,67,75,100,125,150,200,250,300,400]`, adattamenti, `wheelStepper` (una tacca = un passo; touchpad: un passo ogni 40 px accumulati), `navigationKey`. |
| `client/src/viewer/engine/l10n.js` | `ViewerL10n`: adattatore `IL10n` sui dizionari del progetto (§18.4). |
| `client/src/viewer/overlays.js` | Strato 5: `pageCoordinates(viewport)` → `{toPdf, toView}`, `overlayProps`, `createOverlayRegistry()` → `registerOverlay({id, pages, component, interactive})` che restituisce la funzione di rimozione. |
| `client/src/viewer/errors.js` | `viewerErrorCode(error)` / `viewerErrorMessage(error, t)` (§18.5). |
| `client/src/viewer/PdfViewer.vue` | Superficie: contenitore assoluto con `.pdfViewer`, scheletro di caricamento, scheda d'errore, host dello strato 5 per pagina, tasti e Ctrl+rotellina. Importa `pdf_viewer.css`. |
| `client/src/viewer/ViewerToolbar.vue` | Barra: titolo, navigazione, zoom, rotazione, chiusura; regione `aria-live` per gli annunci. |
| `client/src/viewer/ViewerDialog.vue` | Guscio su `BaseDialog` con `width="full"`; caricato pigramente da `App.vue` (`defineAsyncComponent`): pdf.js e il suo CSS non pesano sull'avvio. |
| `electron/lib/viewer-presence.js` | Presenza del visualizzatore per pagina, azzerata a navigazione o distruzione (§18.2). |

### 18.2 Scorciatoie e conflitto con lo zoom dell'interfaccia (DESIGN-BRIEF §13.1)

Ctrl/Cmd+= − 0 sono acceleratori del menu applicativo (ruoli `zoomIn`,
`zoomOut`, `resetZoom` di Chromium): il menu li intercetta **prima** del
renderer, quindi un `keydown` nel documento non basta. Soluzione a un solo
percorso:

1. All'apertura `ViewerDialog` chiama `window.pdfix.viewer.setPresence(true)`
   (`ipcRenderer.invoke('viewer:presence', open)`); alla chiusura e allo
   smontaggio `false`.
2. Il main (`viewer-presence.js`) tiene lo stato per `webContents` e lo azzera
   se la pagina naviga o viene distrutta; a ogni cambiamento ricostruisce il
   menu con `viewerOpen`.
3. Con `viewerOpen` le voci di zoom (`id` `zoom-in`, `zoom-in-equal` nascosta,
   `zoom-out`, `zoom-reset`) diventano voci `click` con gli stessi acceleratori
   che inviano `menu:action` (`zoom-in`/`zoom-out`/`zoom-reset`) al renderer;
   `ViewerDialog` le applica al documento. A visualizzatore chiuso tornano i
   ruoli di Chromium.
4. Il renderer **non** gestisce questi tasti da sé: un solo percorso, niente
   doppio scatto.

Ctrl+0 porta il documento a **dimensione reale** (`page-actual`, 100 %).
Ctrl+rotellina è un ascoltatore non passivo sul contenitore con
`preventDefault` (altrimenti Chromium cambierebbe lo zoom dell'interfaccia):
zoom ancorato al puntatore con `updateScale({scaleFactor, origin})`.
Altri tasti sul documento: Inizio/Fine prima/ultima pagina; ←/→ pagina
precedente/successiva solo se non c'è nulla da scorrere in orizzontale;
PgSu/PgGiù e ↑/↓ restano allo scorrimento nativo; Esc chiude (da `BaseDialog`).
Con il visualizzatore aperto `App.vue` ignora le proprie scorciatoie e le
azioni di menu dell'elenco.

Nota di test: Playwright non fa arrivare la pressione sintetica di Ctrl+0 agli
acceleratori nativi del menu; l'e2e prova il percorso facendo `click()` sulle
voci del menu applicativo (`Menu.getApplicationMenu().getMenuItemById`) e
verifica che lo zoom dell'interfaccia resti 1. Lo stesso vale per Ctrl+C
(ruolo `copy`): l'e2e chiama `webContents.copy()`.

### 18.3 Opzioni di `PDFViewer` e scelte di resa

- `textLayerMode: 1` (`ENABLE`) con `enablePermissions: true`: pdf.js passa da
  sé a `ENABLE_PERMISSIONS` (copia vietata) solo se il documento non concede
  il permesso di copia (RV-9). Impostare direttamente `ENABLE_PERMISSIONS`
  bloccherebbe la copia di **ogni** documento: scoperto dall'e2e.
- `annotationMode: ENABLE` (link e annotazioni visibili, moduli non
  compilabili: la compilazione è l'operazione `formfill`);
  `annotationEditorMode: DISABLE`.
- `maxCanvasPixels: 2 ** 24`; `externalLinkTarget: BLANK`,
  `externalLinkRel: 'noopener noreferrer nofollow'`.
- Scala iniziale `auto` (larghezza pagina, ma al massimo 125 %), impostata su
  `pagesinit`; subito dopo `scrollTop = 0`, perché pdf.js porta il bordo
  della pagina 1 in cima e ne nasconderebbe margine e ombra. Uno `scalechanging`
  fuori 25–400 % (adattamento su finestre estreme) viene riportato nei limiti.
- Tema: il foglio resta bianco in entrambi i temi (è il documento); attorno c'è
  il **tavolo**, token `--desk` (`226 232 240` slate-200 in chiaro — più scuro
  del slate-100 proposto dal brief, perché il foglio bianco si stacchi — e
  `2 6 23` slate-950 in scuro). Bordo della pagina `--line`, ombra dai token
  d'ombra, selezione del testo e hover dei link in `--accent`, focus dei link
  con `--focus`.
- `pdf_viewer.css` è importato **intero** (≈170 KB non compressi nel chunk
  pigro `ViewerDialog-*.css`): ridurlo alle sole regole usate è rimandato a
  V.15 (misure).

### 18.4 Localizzazione di pdf.js

Con un `l10n` proprio `PDFViewer` **non** chiama `l10n.translate(container)`:
lo fa la sessione. `ViewerL10n` traduce gli elementi con `data-l10n-id` già
presenti e, con un `MutationObserver`, quelli che pdf.js aggiunge o rinumera
dopo; al cambio di lingua `refresh()` ritraduce tutto. Id coperti
(`PDFJS_MESSAGES`): `pdfjs-page-landmark` (`aria-label` di ogni pagina),
`pdfjs-text-annotation-type` (`alt`), `pdfjs-show-comment-button` (`title`),
`pdfjs-annotation-date-time-string` (data con `Intl` nella lingua corrente),
`pdfjs-rendering-error` e gli errori di caricamento. Gli id non coperti
ricadono sul testo inglese di pdf.js (oggi nessuno è visibile con le opzioni
di §18.3). Chiavi: `viewer.pdfjs.*`.

### 18.5 Errori (RV-13)

| Causa | Codice (`data-error`) | Messaggio |
|---|---|---|
| Rifiuto del main (`ViewerChannelError`: non autorizzato, non leggibile, troppi handle…) | il codice della busta (es. `files.notAllowed`) | `engineErrorMessage` — le stesse chiavi `errors.*` del resto dell'app |
| `InvalidPDFException` | `invalid` | `viewer.errors.invalid` |
| `PasswordException` | `password` | `viewer.errors.password`. Dal 2026-12-07 (V.7) un documento protetto chiede la password (§19.1): questo errore resta solo come riserva, se pdf.js rifiutasse senza poter chiedere. |
| `ResponseException`, `MissingPDFException` | `missing` | `viewer.errors.missing` |
| altro | `generic` | `viewer.errors.generic` |

La scheda d'errore ha `role="alert"`, «Riprova» (nuova sessione sullo stesso
percorso) e «Chiudi». Una pagina che non si disegna mostra
`viewer.pdfjs.renderingError` nel suo strato 5, senza fermare le altre.

### 18.6 Strato 5 (overlay)

`PDFPageView.reset()` rimuove dal `div.page` i figli che non conosce: l'host
`.pdfix-overlay` (`data-overlay-page`) è creato una volta per pagina e
**riattaccato** a ogni `pagerendered`, così il `<Teleport>` di Vue resta
stabile. È sopra gli strati di pdf.js (`z-index: 10`), con
`pointer-events: none` finché un overlay registrato con `interactive: true`
non lo richiede (classe `is-interactive`). Ogni overlay riceve `pageNumber`,
`width`, `height`, `rotation`, `scale`, `toPdf`, `toView`. In 9A nessun
overlay è registrato: lo strato è montato vuoto (verificato in e2e). Il test
di contratto con `/Rotate 90` e CropBox spostato sul PDF vero resta V.14.

### 18.7 Apertura dall'elenco e preferenza

- `FileList` riceve `viewable`; le righe PDF (`kind === 'pdf'` o nome
  `.pdf`) hanno il pulsante `view-file` (occhio, `aria-label` «Visualizza
  <nome>»), sono raggiungibili con Tab (`tabindex="0"`, `aria-describedby` con
  il suggerimento «Invio o doppio clic…») e si aprono con doppio clic (non sui
  pulsanti della riga) e con Invio sulla riga stessa. Il doppio clic porta
  prima il focus sulla riga, così alla chiusura `BaseDialog` lo restituisce lì.
- Preferenza: `features.viewer` (predefinita attiva), dichiarata in
  `APP_FEATURES` di `electron/lib/settings-schema.js` con `kind: 'app'` e
  mostrata fra le «Funzionalità» con le chiavi `features.viewer.*`. Spenta,
  il comando sparisce subito (senza riavvio).
- `BaseDialog` ha la larghezza `full`: niente margini, raggio, bordo né ombra.
- Barra a 800×600: entra senza scorrimento orizzontale (verificato in e2e);
  il menu «Altro» sotto i 960 px di §10 non è servito ed è rimandato a 9B, se
  le nuove voci (ricerca, pannello) lo richiederanno.

### 18.8 Test

- Unità (vitest, loader mockato): `viewer-session.test.js` (opzioni,
  apertura/chiusura, chiusura a metà apertura e prima della risposta del
  main, nessun handle orfano, link esterni), `useViewer.test.js` (eventi →
  stato, comandi, errori tradotti, generazioni), `viewer-zoom.test.js` (zoom,
  rotellina, tasti, `toPdf`/`toView` con rotazioni e CropBox, registro),
  `viewer-l10n.test.js`, `ViewerDialog.test.js` (ARIA, tastiera, menu,
  errori, strato 5), più casi in `FileList`, `SettingsDialog`, `BaseDialog`,
  `App`.
- Main (`node --test`): presenza del visualizzatore
  (`viewer-channel.test.mjs`), voci di zoom del menu (`app-shell.test.mjs`),
  `features.viewer` (`settings.test.mjs`).
- E2E: `e2e/viewer.spec.js`, 11 test (apertura con pulsante, doppio clic e
  Invio; pagina e totale; navigazione; zoom con pulsanti, adattamenti,
  Ctrl+rotellina e voci di menu; rotazione con hash invariato; testo e copia;
  link interno; link esterno con conferma simulata; file danneggiato e
  protetto; inglese; 800×600; preferenza spenta). La CSP è controllata alla
  chiusura di ogni sessione.

### 18.9 Cosa resta per lo Sprint 9B

> Aggiornamento 2026-12-07: V.7–V.10 sono fatte (§19); resta quanto elencato
> in §19.7.

V.7 password (prompt con `task.onPassword`), V.8 miniature, V.9 outline,
V.10 ricerca (Ctrl+F), V.11 PDF grandi e memoria, V.12 «Apri il risultato»,
V.13 prima/dopo, V.14 contratto degli overlay sul PDF vero, V.15 misure,
CSS ridotto e certificazione. Inoltre: etichette di pagina (`pageLabel` è già
nello stato, non ancora mostrato), menu «Altro» della barra se serve,
`e2e` sull'artefatto impacchettato (`test:e2e:packaged`) con l'apertura nel
visualizzatore.

---

## 19. Realizzazione dello Sprint 9B, prima metà (V.7–V.10)

Fatto il 2026-12-07. Come §18, registra **cosa è stato costruito e perché**
dove il codice precisa il piano. Nessun canale nuovo, nessuna modifica a main
o preload: tutto è nel renderer, dentro `client/src/viewer/`.

### 19.1 Password (V.7, RV-10)

- `createViewerSession({…, onPassword})`: se presente, la sessione imposta
  `task.onPassword` subito dopo `openRangeDocument` (prima che arrivi il
  messaggio `PasswordRequest` del worker) e chiama `onPassword('need' |
  'incorrect')` (`PasswordResponses.INCORRECT_PASSWORD`). Una stringa va a
  `update(password)`; `null` (o un errore) chiude la sessione: `open` rifiuta
  con `SessionClosedError`, che non è un errore da mostrare. Senza
  `onPassword` resta il comportamento di 9A (`PasswordException` → scheda
  d'errore, oggi solo riserva).
- `useViewer`: stato `status = 'password'` e `password = {reason, pending}`;
  la risposta in sospeso vive **solo** in una closure (`passwordRequest`).
  `submitPassword(stringa)` la consegna e mette `pending` (il campo si
  svuota, il pulsante dice «Verifica…»); `cancelPassword()` risponde `null`;
  `close()` annulla sempre una richiesta in sospeso.
- `ViewerPassword.vue` (al posto del foglio, in `PdfViewer`): scheda come
  quella d'errore, icona del lucchetto, descrizione con il nome del file,
  campo `type="password"` con `autocomplete="off"`, `autocapitalize="off"`,
  `spellcheck="false"`, pulsante mostra/nascondi (`aria-pressed`,
  `aria-controls`, nome «Mostra la password»), errore `role="alert"` con
  `aria-invalid` sul campo, nota sulla riservatezza, «Annulla» e «Apri».
  Annulla ed Esc chiudono il visualizzatore (il focus torna alla riga).
  Sbloccato il documento, il focus passa al documento (`PdfViewer` lo sposta
  quando la scheda sparisce): restare sul pulsante smontato lo lascerebbe sul
  `body`, fuori dal dialogo, ed Esc non chiuderebbe più.
- Dove la password **non** va: stato reattivo, preferenze, log, console,
  canali IPC (verificato: `viewer-session.test.js` controlla gli argomenti
  di ogni metodo del canale, `ViewerNavigation.test.js` lo stato serializzato,
  l'e2e cerca la password in ogni file della cartella dei dati e nella
  console). Il file su disco resta cifrato: per toglierla c'è `unprotect`.

### 19.2 Miniature (V.8, RV-3)

- `thumbnails.js` (funzioni pure): casella larga 120 px, alta quanto il
  rapporto della pagina 1 (`pageRatio`, letto su `pagesinit`) nei limiti
  60–200 px; riga = casella + 36 px. **Altezza fissa** per tutte le righe: la
  posizione di una miniatura è un prodotto, la lista non salta mentre pdf.js
  scopre le pagine (con `disableAutoFetch` le dimensioni arrivano tardi) e su
  1000 pagine non serve una tabella di somme. Una pagina con proporzioni
  diverse si disegna centrata dentro la casella.
- **Virtualizzazione dallo scorrimento** (`visibleRange`), non con
  `IntersectionObserver`: con righe di altezza fissa l'intervallo visibile è
  aritmetica, si prova senza browser e non dipende da osservatori sotto
  happy-dom. Si montano le righe visibili più 3 sopra e 3 sotto (in e2e,
  1000 pagine: meno di 25 righe e canvas nel DOM).
- `createThumbnailQueue`: due disegni in parallelo, nell'ordine delle
  richieste; una richiesta annullata prima di partire non parte, una partita
  chiama `RenderTask.cancel()` (la riga uscita dalla vista lo fa allo
  smontaggio); cache LRU di 120 canvas (chiave pagina, rotazione, casella,
  dpr), che libera la memoria del canvas scartato se non è a schermo;
  `reset()` alla chiusura del documento. Il disegno (`useViewer.drawThumbnail`)
  usa lo stesso `PDFDocumentProxy`, `page.render({canvas, viewport})` a
  dpr ≤ 2 e poi `page.cleanup()`.
- `ViewerThumbnails.vue`: `role="listbox"` focalizzabile con
  `aria-activedescendant` (non focus itinerante: l'opzione con il focus
  potrebbe essere smontata dallo scorrimento), opzioni con
  `aria-selected` (pagina corrente), `aria-posinset`/`aria-setsize` (totale
  reale). Tasti: ↑/↓, PgSu/PgGiù (una schermata), Inizio/Fine spostano
  l'opzione attiva e la rendono visibile; Invio o Spazio vanno alla pagina;
  clic idem. La pagina corrente segue il documento e resta visibile
  (scorrimento minimo, `scrollToReveal`). Con la rotazione della vista le
  caselle si girano e le miniature si ridisegnano.
- Il focus dato alla lista **da un clic** non la fa scorrere: altrimenti la
  riga premuta si sposterebbe fra pressione e rilascio e il clic cadrebbe
  fuori dall'opzione (trovato dall'e2e a 800×600). Da tastiera, invece, il
  focus porta in vista la pagina corrente.
- I contenitori che scorrono (miniature, indice) sono `relative`: un
  suggerimento `sr-only` (assoluto) dentro un contenitore non posizionato
  sfuggiva al ritaglio e allungava il dialogo; lo `scrollIntoView` del
  risultato di ricerca faceva poi scorrere il dialogo intero, barra compresa
  (visto negli screenshot a 1920×1080). L'e2e della ricerca ora controlla che
  il dialogo non scorra.

### 19.3 Indice (V.9, RV-7)

- `outline.js` (funzioni pure): `normalizeOutline` (id per percorso, livello,
  genitore, titoli ripuliti), apertura iniziale da `count > 0`,
  `visibleOutline`, `outlineKey` (pattern ARIA `tree`: ↑/↓ fra le visibili,
  → apre poi entra, ← chiude poi sale, Inizio/Fine, Invio/Spazio attivano),
  `resolveOutlinePages` (pagina di ogni voce con `getDestination` e
  `getPageIndex`, al massimo 500 voci) e `currentOutlineId` (l'ultima voce che
  inizia entro la pagina corrente; se è in un ramo chiuso, il primo antenato
  visibile).
- `useViewer` legge l'indice dopo l'apertura (`state.outline`,
  `state.outlinePages`, oggetti `markRaw`); un indice illeggibile non blocca
  il documento. `openOutlineItem` usa `linkService.goToDestination`; una voce
  con URL passa da `viewer:open-external` (conferma del main).
- `ViewerOutline.vue`: albero piatto (`role="tree"`, voci `treeitem` con
  `aria-level`, `aria-setsize`, `aria-posinset`, `aria-expanded` solo se hanno
  figli, `aria-current="location"` sulla corrente), focus itinerante, freccia
  di apertura decorativa (clic apre/chiude). La scheda «Indice» esiste solo se
  l'indice non è vuoto. Verificato in e2e su un PDF prodotto da `bookmarks`.

### 19.4 Ricerca (V.10, RV-6)

- Motore: `PDFFindController` di `pdf_viewer.mjs`, creato dalla sessione e
  passato a `PDFViewer` (`findController`); la sessione inoltra
  `updatefindcontrolstate` e `updatefindmatchescount` con lo stato tradotto
  (`find.js`: `found`, `notFound`, `wrapped`, `pending`, da `FindState`).
- `useViewer`: `search(query)` (evento `find` con `type: ''`: pdf.js aspetta
  250 ms che si smetta di scrivere), `findAgain({previous})` (`again`),
  `setFindOption(caseSensitive | entireWord | highlightAll)` (eventi
  `…change`), `closeFind()` (`findbarclose`, toglie le evidenziazioni). Le
  risposte per una parola già superata (`rawQuery` diverso) si scartano.
- **Documenti senza testo**: al primo `notFound` si controlla una volta sola
  se il documento ha testo (`documentHasText`: `getTextContent` pagina per
  pagina, si ferma alla prima con testo). Se non ne ha, la barra spiega che è
  probabilmente una scansione e che servirebbe l'OCR, «che PDFix oggi non
  offre» (nessuna promessa).
- **Scorciatoie e instradamento**: Ctrl/Cmd+F apre la barra (o rimette il
  focus nel campo selezionandone il testo), Invio/Maiusc+Invio, F3/Maiusc+F3 e
  Ctrl/Cmd+G/Maiusc+G vanno al successivo/precedente, Esc chiude la barra (non
  il visualizzatore). Nessuna voce del menu applicativo usa questi
  acceleratori, quindi il tasto arriva al renderer su tutte le piattaforme:
  un ascoltatore `keydown` in cattura sulla finestra, attivo solo a
  visualizzatore aperto e documento pronto, basta. Il giro del menu di §18.2
  serve solo dove un acceleratore nativo intercetta il tasto (lo zoom).
  `App.vue` tace già le proprie scorciatoie col visualizzatore aperto.
- Evidenziazione: token della carta `--find-match` (amber-300 al 35 % con
  sottolineatura `--find-match-line` amber-700) e `--find-current`
  (amber-400 al 45 % con contorno `--find-current-line` orange-700), uguali
  nei due temi perché il foglio resta bianco; contrasti in DESIGN-BRIEF §8.5.
- `ViewerFind.vue`: barra in linea sotto la barra superiore (`role="search"`),
  campo con lente, stato «Ricerca…» / «n di N» / «N risultati» / «Nessun
  risultato», ‹ › disattivati senza risultati, interruttori a pillola con
  `aria-pressed` (Maiuscole/minuscole, Parola intera, Evidenzia tutte: attiva
  in partenza), ✕. Regione viva per «Risultato n di N», il giro completo e
  «nessun risultato». Va a capo invece di scorrere a 800×600. Riaprendola
  torna la parola di prima, rievidenziata.

### 19.5 Pannello laterale e barra

- `ViewerSidebar.vue`: `aside` largo 240 px (`w-60`, al massimo 85 % della
  finestra), schede a pillola (`role="tablist"`, frecce ←/→ e Inizio/Fine),
  pannello `tabpanel`; in apertura caselle vuote al posto delle miniature,
  così niente salti quando il documento è pronto.
- Da 960 px CSS in su il pannello sta accanto al documento ed è **aperto** in
  partenza; aperto/chiuso e scheda si ricordano **per la sessione dell'app**
  (`sidebar.js`, stato di modulo: niente su disco). Sotto i 960 px parte
  chiuso, si sovrappone (`z-30`, ombra, velo `z-20` che lo chiude al clic,
  `animate-sidebar-in` solo con `motion-safe`), si chiude con Esc e dopo aver
  scelto una pagina; lì la scelta non diventa la preferenza della sessione.
- Il documento si **riadatta** quando la superficie cambia misura (pannello,
  finestra): `PdfViewer` osserva il contenitore con `ResizeObserver` e
  `useViewer.refit()` riapplica l'adattamento corrente («Automatico»,
  «Larghezza pagina», «Pagina intera»), come fa il visualizzatore di pdf.js.
- Barra: pulsante del pannello a sinistra del titolo, pulsante della ricerca
  prima di ✕, entrambi con `aria-pressed` e `aria-controls`. Il menu «Altro»
  sotto i 960 px non è servito: a 800×600 barra e barra di ricerca entrano
  senza scorrimento orizzontale (verificato in e2e).

### 19.6 Test

- Unità: `viewer-navigation.test.js` (16: albero e tastiera dell'indice,
  pagine e voce corrente, geometria della lista, coda con concorrenza,
  annullamento, LRU e reset, stati, eventi e scorciatoie della ricerca,
  documenti senza testo), `ViewerNavigation.test.js` (20: password con
  errata/annulla/inglese e focus al documento dopo lo sblocco, pannello e memoria di sessione, 1000 pagine con
  poche righe montate, tastiera delle miniature, finestra stretta, schede e
  albero dell'indice, barra di ricerca con Ctrl+F, contatore, F3, opzioni,
  nessun testo, inglese), `viewer-session.test.js` (+4: controller della
  ricerca, password passata solo a pdf.js, rinuncia pulita).
- E2E: `e2e/viewer-navigation.spec.js` (9 test sull'app vera: password
  errata e giusta con ricerca della password su disco e in console, Annulla ed
  Esc senza handle orfani, miniature con clic e tastiera, 1000 pagine, indice
  da `bookmarks`, ricerca con opzioni ed evidenziazione, PDF di sole
  immagini, inglese, 800×600). In `e2e/viewer.spec.js` il caso del documento
  protetto ora si aspetta la richiesta della password invece dell'errore.

### 19.7 Cosa resta per la seconda metà dello Sprint 9B

V.11 PDF grandi e memoria (2000 pagine, 10 aperture/chiusure, prima pagina
< 3 s), V.12 «Apri il risultato», V.13 prima/dopo, V.14 contratto degli
overlay sul PDF vero, V.15 misure, CSS di pdf.js ridotto (C31) e
certificazione. Fatte il 2026-12-07 tranne V.15: vedi §20. Ancora fuori:
selezione multipla delle miniature (base delle operazioni sulle pagine,
DESIGN-BRIEF §13.1), pannello ridimensionabile, apertura del pannello sulla
scheda «Indice» quando il documento chiede `PageMode /UseOutlines`.

---

## 20. Realizzazione dello Sprint 9B, seconda metà (V.11–V.14)

Fatto il 2026-12-07, insieme alle etichette di pagina e alla riduzione del
CSS di pdf.js (C31). V.15 (misure dei pacchetti e certificazione) si fa con il
rilascio. Un solo canale nuovo (`files:reveal`); il resto è nel renderer.

### 20.1 PDF grandi e memoria (V.11, RV-11)

- **Pagine distrutte alla chiusura.** `setDocument(null)` di pdf.js scarta le
  viste di pagina senza distruggerle: i canvas restano finché passa il GC, che
  non ne conosce il peso. `releasePageViews` (`session.js`) chiama `destroy()`
  sulle viste disegnate (canvas azzerati, `pdfPage.cleanup()`) prima di
  `setDocument(null)`; le miniature si azzerano dalla loro coda (`reset()`).
- **Perdita trovata dalla misura.** Il primo giro di 25 aperture mostrava
  ~45 `div` e 4–5 canvas trattenuti a ogni ciclo. Lo snapshot dell'heap ha
  indicato il colpevole: `ViewerL10n` (che vive quanto il visualizzatore)
  teneva in un `Set` ogni contenitore tradotto, e con lui l'intero albero
  staccato del dialogo, miniature comprese. Ora la sessione chiama
  `l10n.release(container)` alla chiusura (l'osservatore si ricollega ai soli
  contenitori ancora aperti). Dopo la correzione i nodi trattenuti non
  crescono più con i cicli.
- **Misure** (e2e, `e2e/viewer-integration.spec.js`, PDF di 2000 pagine
  generato nel test, Xvfb, macchina di sviluppo): prima pagina 1,08 s alla prima apertura (che carica anche pdf.js e il worker), 0,42–0,74 s alle nove successive (due esecuzioni della suite);
  heap JS dopo GC forzato 5,8 → 6,7 MB fra il secondo e il decimo ciclo (prima della correzione di C32 il doppio, e senza fermarsi); working set del renderer 204 → 256 MB e 205 → 281 MB nello stesso intervallo (due esecuzioni). Su 40 cicli (prova a parte) l'heap si ferma intorno ai 7 MB e il working set intorno ai 280–300 MB dal dodicesimo ciclo: è la cache di Skia e delle immagini di Chromium che si riempie fino al suo limite, non documenti trattenuti.
- **Soglie del test.** Prima pagina < 3 s (6 s con `CI`, macchine condivise),
  sia alla prima apertura (che carica pdf.js e il worker) sia alle successive.
  Fra il secondo e il decimo ciclo l'heap può crescere meno di 8 MB e la
  memoria del renderer meno di 120 MB: un documento da 2000 pagine trattenuto
  vale decine di MB di heap (2000 viste di pagina) più i canvas, quindi una
  perdita per ciclo supererebbe le soglie già al terzo o quarto giro, mentre
  JIT, cache di stile e frammentazione restano sotto. Il primo ciclo si esclude
  perché paga il caricamento pigro dei moduli.
- **Handle.** Dopo i cicli, 16 `viewer:open` di fila riescono: il main ne
  concede 16 per pagina, quindi nessuno dei precedenti è rimasto aperto.

### 20.2 Apri il risultato (V.12)

- `resultActions` (`client/src/lib/results.js`) decide dal risultato: uscita
  PDF singola → «Apri»; uscita a cartella → elenco dei primi **5** file (non
  10 come in §9.1: il banner resta compatto anche a 800×600) e «e altri N»;
  sempre «Mostra nella cartella». Uscita non PDF (JSON di `formfields`) →
  solo «Mostra nella cartella» (chiude D18 del DESIGN-BRIEF).
- `files:reveal` (`electron/lib/reveal.js`): solo percorsi del registro dei
  documenti ed esistenti, poi `shell.showItemInFolder` letto a ogni chiamata
  (l'e2e lo sostituisce nel main); rifiuti come busta `files.notAllowed` /
  `files.unreadable`, tradotti sotto l'esito. Per una cartella si mostra il
  primo file prodotto, così il gestore dei file apre la cartella giusta con
  una selezione visibile.
- Nessun canale per «Apri»: `pdf:run` registrava già le uscite, `viewer:open`
  le accetta.

### 20.3 Confronto prima/dopo (V.13)

- **Quando.** Regola generica in `comparePair`: `maxFiles` 1, un solo file in
  ingresso, ingresso e uscita PDF, percorsi diversi. Rispetto a §9.2 entrano
  anche `nup` e `booklet` (da un PDF a un PDF: il confronto mostra comunque
  com'è cambiato il documento); restano fuori `merge` (più ingressi), `split`,
  `splitbookmarks`, `bates` (più uscite), `images` (ingresso non PDF),
  `formfields` (uscita JSON).
- **Componenti.** `ViewerCompare.vue` (dialogo, barra, schede, interruttore) e
  `ViewerComparePane.vue` (testata con etichetta, pagina, zoom; `PdfViewer`).
  Due `useViewer`, due sessioni, un solo `PDFWorker` (`sharedWorker()` di
  `documentOptions`).
- **Sincronizzazione** (`compare.js`). Guida il pannello toccato per ultimo
  (puntatore, rotellina, tastiera, focus): solo il suo scorrimento si propaga,
  così l'eco dello scorrimento indotto non rimbalza. La posizione passa come
  «pagina n più frazione della pagina» (ricerca binaria sugli `offsetTop`
  delle pagine), quindi regge pagine di misure diverse (una rotazione rende
  orizzontali le pagine del «dopo»). Lo zoom segue l'adattamento («Larghezza
  pagina»…) o la scala esatta. La rotazione della vista **non** si sincronizza:
  serve proprio a raddrizzare uno dei due documenti. Riacceso l'interruttore,
  l'altro pannello si riallinea a chi guida.
- **Finestre strette** (< 960 px, come il pannello laterale): schede
  «Prima»/«Dopo»; il pannello nascosto è `invisible` + `inert`, non
  `display: none`, perché pdf.js deve poter misurare il contenitore e
  tornare indietro non deve ricaricare il documento.
- Scorciatoie di zoom del menu: al pannello mostrato (schede) o a quello che
  guida; `viewer:presence` come nel visualizzatore singolo.

### 20.4 Contratto dell'overlay (V.14)

- Contratto scritto in [`PLAN.md` §12A.1](../../PLAN.md#12a1-estendere-il-visualizzatore),
  citato da `EDITING.md` (§0, §4.2, §4.3, §11).
- `client/tests/viewer-overlay-contract.test.js`: `PageViewport` **vero** di
  pdf.js (build `legacy` in Node) su una pagina `/Rotate 90` e su una con
  MediaBox `[50 50 662 842]` e CropBox `[100 150 500 650]`; attese calcolate a
  mano, inverse anche con la rotazione della vista sommata, `overlayProps` e
  `registerOverlay`.
- E2E: uno strato registrato nell'app con l'API pubblica legge i pixel del
  canvas di pdf.js nel punto che `toView` dà per il centro di un quadrato nero
  disegnato in coordinate PDF note (nero dentro, bianco fuori), anche dopo una
  rotazione della vista.
- **Difetto trovato dal test.** Il preflight di Tailwind mette ogni elemento
  in `border-box`, pdf.js misura la pagina in `content-box`: il bordo di 1 px
  rubava 2 px al foglio, con canvas e overlay più stretti del viewport e lo
  strato di testo sfasato di 2 px rispetto al disegno (presente dallo Sprint
  9A). `PdfViewer.vue` riporta `.page` a `content-box`; il test controlla che
  contenitore dell'overlay, canvas e viewport coincidano a meno di 1 px.

### 20.5 Etichette di pagina e CSS di pdf.js

- **Etichette** (`labels.js`): si usano solo se dicono qualcosa in più del
  numero (non «1, 2, 3…», non vuote, una per pagina). La barra mostra
  l'etichetta nel campo e «(3 di 120)» accanto; il campo accetta prima
  l'etichetta esatta, poi senza distinzione di maiuscole, poi il numero
  (come Firefox: «1» è l'etichetta della pagina che la porta, se c'è).
  `PDFViewer.setPageLabels` tiene allineati gli eventi di pdf.js.
- **C31.** Il plugin `pdfjsViewerCss` di `vite.renderer.config.js` riduce
  `pdf_viewer.css` con `reducePdfViewerCss` (`scripts/lib/pdfjs-css.js`,
  postcss, già fra le dipendenze di sviluppo): elenco di **esclusione**
  (interfaccia di Firefox, editor, firma, commenti, XFA), così una regola
  nuova di pdf.js resta finché non la si toglie di proposito; poi variabili e
  `@keyframes` senza utilizzatori. Le variabili che pdf.js usa da
  JavaScript (`--total-scale-factor`, `--scale-round-x`… negli stili in linea
  delle pagine) si tengono leggendo i moduli installati di pdf.js: toglierle
  schiacciava le pagine a 2 px, e il primo e2e l'ha mostrato.
  `test/pdfjs-css.test.mjs` controlla cosa resta e cosa sparisce. Misure:
  CSS del visualizzatore da 173 248 a 24 485 byte (≈38 KB → ≈7,6 KB gzip), senza più immagini di pdf.js tranne `loading-icon.gif`.

### 20.6 Test

- Unità: `viewer-integration.test.js` (etichette, azioni sul risultato,
  sincronizzazione del confronto, pulizia delle pagine),
  `viewer-overlay-contract.test.js` (pdf.js vero), `ViewerCompare.test.js`
  (banner, App, confronto, etichette nella barra), più casi in
  `viewer-l10n.test.js` (`release`) e `viewer-session.test.js`.
- Main: `test/result-reveal.test.mjs`, `test/pdfjs-css.test.mjs`.
- E2E: `e2e/viewer-integration.spec.js` (2000 pagine con tempi, memoria e
  handle; «Apri» dopo un'estrazione; «Mostra nella cartella» con
  `shell.showItemInFolder` sostituito; confronto dopo rotazione e dopo
  filigrana a 800×600 in inglese; niente confronto per la divisione;
  contratto dell'overlay sui pixel; etichette di pagina, anche in inglese).

### 20.7 Cosa resta

V.15 (misure dei pacchetti prima/dopo, certificazione Linux in locale,
Windows e macOS in CI). Ancora fuori: selezione multipla delle miniature,
pannello ridimensionabile, apertura sulla scheda «Indice» con
`PageMode /UseOutlines`, sincronizzazione della rotazione nel confronto (se
mai servisse).
