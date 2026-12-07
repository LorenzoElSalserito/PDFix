# Studio — Rendere i PDF modificabili «come Acrobat Pro»

> Ultimo allineamento al codice: 2026-12-07, versione 1.3.5 (Sprint 9B del
> visualizzatore e invito mensile a donare, `CHANGELOG.md` sezione `[1.3.5]`).

Studio di ingegnerizzazione, non piano esecutivo. Serve a decidere **se**,
**cosa** e **in che ordine** portare in PDFix le funzioni di «Modifica PDF» di
Adobe Acrobat Pro, con stime nello stesso formato di `PLAN.md` (1 SP ≈ 1,5 h,
sprint da 30 SP, un solo sviluppatore).

Presupposti:

- il **visualizzatore** è quello descritto in [`VIEWER.md`](VIEWER.md)
  (Sprint 9A/9B): `PDFViewer` di pdf.js nel renderer, con **cinque strati** per
  pagina (VIEWER §8: 1 canvas, 2 testo, 3 annotazioni, 4 editor nativo di
  pdf.js — disattivato, 5 overlay PDFix). L'editor usa **solo lo strato 5**,
  tramite `registerOverlay` e le conversioni `toPdf`/`toView`, con il
  contratto scritto in [`PLAN.md` §12A.1 «Estendere il visualizzatore»](../../PLAN.md#12a1-estendere-il-visualizzatore)
  e fissato dai test di V.14. Le stime di
  questo studio **non** includono il visualizzatore;
- l'editing occupa gli **Sprint 10–23** della roadmap unica
  ([`TRD.md` §11.0](../TRD.md#110-roadmap-unica-comune-a-tutti-i-documenti-di-docs)),
  dopo 9A, 9B e 8; aspetto e interazione sono in
  [`DESIGN-BRIEF.md` §13.2](../DESIGN-BRIEF.md#132-modalità-di-editing-tipo-acrobat-pro);
- vincoli del progetto invariati (`PLAN.md` §3.2): niente rete, motore come
  bundle unico nel processo figlio, niente moduli nativi, binari solo in
  `extraResources` con guardia di coerenza, ogni funzione disattivabile, i18n
  it/en con parità di chiavi, tre livelli di test.

---

## 0. In sintesi

| | |
|---|---|
| **Raccomandazione** | Procedere a fasi. Prima un **MVP di annotazioni e aggiunte** scritte dal motore con pdf-lib, su un modello a operazioni annullabili; poi le pagine interattive; poi la modifica del testo e delle immagini esistenti; per ultima la redazione vera. L'OCR modificabile solo dopo lo Sprint 8. |
| **Stima totale** | **365 SP ≈ 12,2 sprint ≈ 550 ore** (fasi 0–5, Sprint 10–23), più l'incertezza della fase 3 (±30%). |
| **MVP minimo utile** | 71 SP (≈ 2,4 sprint): modello e salvataggio, nota, evidenziazione, disegno, testo e immagine aggiunti. |
| **Dipendenze nuove** | Fase 0–2: `fontkit` (MIT) e font Liberation (OFL‑1.1). Fase 4: opzionale `mupdf` (AGPL, compatibile con la licenza di PDFix, vedi §3). Fase 5: quelle dello Sprint 8. |
| **Cosa non si raggiunge** | parità con Acrobat sulla modifica del testo (reflow fra colonne e pagine, glifi assenti dai sottoinsiemi, Type3, scritture complesse), PDF taggati coerenti dopo la modifica, esportazione verso Office, preflight. Elenco completo al §9. |

---

## 1. Cosa c'è già e cosa si riusa

Verificato sul codice e su `node_modules` alla data dello studio.

| Elemento | Dove | Riuso |
|---|---|---|
| Motore in processo figlio, **un processo per richiesta** | `electron/lib/engine-client.js`, `core/child.js` | perfetto per «applica la lista di modifiche e salva»; **non** basta per l'anteprima della modifica del testo (fase 3, §5.6) |
| Posizionamento interattivo con trascinamento, ridimensionamento, frecce (anche ridimensionamento da tastiera con `+`/`−` e `Alt`+frecce, annunci `aria-live`) | `client/src/components/SignaturePlacer.vue` | è il prototipo dell'overlay di modifica: va generalizzato (multi-oggetto, otto maniglie, rotazione) |
| Conversione vista → spazio utente con pagine ruotate | `drawRect` in `core/operations/signature.js` | va estratta in un modulo di geometria condiviso e resa invertibile |
| Anteprima pdf.js nel renderer, worker da Blob, `isEvalSupported: false` | `client/src/lib/preview.js` | sostituita dal visualizzatore, stessa politica di sicurezza |
| Byte di un documento al renderer, limite 100 MB, controllo dell'intestazione e del registro dei documenti | canale `files:bytes` (`readPreviewBytes` in `electron/lib/pdf-files.js`) | **sostituito** per i documenti dai canali a intervalli del visualizzatore (`viewer:open` / `viewer:read`, VIEWER §6.2), che superano il limite dei 100 MB e consultano lo stesso registro |
| Registro dei documenti: solo percorsi scelti dall'utente o prodotti da PDFix | `electron/lib/document-registry.js`, `unregisteredPath` in `electron/lib/operation-access.js` (dal 2026-12-06) | `editor:open` accetta solo percorsi registrati; `editor:save` registra il file salvato (VIEWER §7.2) |
| Content-Security-Policy come intestazione, navigazione e nuove finestre negate | `electron/lib/web-security.js` (dal 2026-12-06) | l'editor non aggiunge voci alla politica (§4.7) |
| Errori con codice stabile `{ok: false, code, params, error}`, tradotti dall'interfaccia | `core/errors.js`, `client/src/lib/errors.js`, chiavi `errors.*` (dal 2026-12-06) | i `kind` `edit-*` rispondono con la stessa busta; i codici nuovi vanno in `ERROR_MESSAGES` e nei dizionari |
| Token di design semantici, `BaseDialog` con gestione del focus | `client/src/style.css`, `tailwind.config.js`, `client/src/components/BaseDialog.vue`, `client/src/lib/focus.js` (dal 2026-12-06) | barra degli strumenti, pannelli e dialoghi dell'editor (DESIGN-BRIEF §13.2) |
| Scelta di un file per un parametro | `files:choose-one` | immagini da inserire, PDF da cui importare pagine |
| Operazioni sulle pagine (ruota, elimina, estrai, ritaglia, uniforma, unisci) | `core/operations/*.js`, `core/pdf/layout.js` | fase 2: le stesse funzioni, guidate da un pannello di miniature |
| Moduli AcroForm, appiattimento | `core/pdf/forms.js`, pdf-lib `createTextField`/`addToPage` | campi creati sulla pagina |
| PDF/A parametrico, XMP, OutputIntent | `core/pdf/pdfa.js`, `core/pdf/metadata.js` | mantenimento della conformità dopo la modifica |
| Firma PAdES e verifica del `/ByteRange` nei test | `core/operations/sign.js`, `test/operations.test.mjs` | test «la firma sopravvive all'annotazione» |

### 1.1 Capacità delle librerie installate (verificate in locale)

**`@cantoo/pdf-lib` 2.9.1 (MIT)**

- `PDFDocument.load(bytes, { forIncrementalUpdate: true })`, `takeSnapshot()`,
  `saveIncremental(snapshot, { useObjectStreams })`, `commit()`: **salvataggio
  incrementale disponibile** (`cjs/api/PDFDocument.d.ts`, righe ~975–1030).
- `registerFontkit(fontkit)` ed `embedFont(bytes, { subset: true })`: font
  TrueType/OpenType incorporati e ridotti a sottoinsieme. Il README del fork
  raccomanda il pacchetto `fontkit` (MIT); oggi `fontkit` 1.9.0 è presente in
  `node_modules` solo come dipendenza transitiva (di `pdfkit` 0.10.0) e va
  aggiunto in modo esplicito.
- **Nessuna API di alto livello per creare annotazioni** (solo
  `PDFAnnotation`/`PDFWidgetAnnotation` per i moduli). Si scrivono a mano con
  gli strumenti del §5.8 di `PLAN.md`: `context.obj`, `context.register`,
  `context.formXObject(operatori, { BBox, Resources })` per l'aspetto,
  `page.node.addAnnot(ref)` / `removeAnnot(ref)`.
- `context.enumerateIndirectObjects()` e `context.delete(ref)`: servono a
  togliere gli oggetti rimasti orfani (vedi §5.8, è un requisito della
  redazione).
- `PDFObjectParser` interno: riusabile per gli operandi del content stream; il
  **lessico degli operatori e il modello grafico vanno scritti** (pdf-lib sa
  scrivere un content stream, non interpretarlo).

**`pdfjs-dist` 6.3.289 (Apache-2.0)**

- Editor completi: `FreeTextEditor`, `HighlightEditor`, `InkEditor`,
  `StampEditor`, `SignatureEditor`, commenti (`AnnotationEditorType`:
  FREETEXT, HIGHLIGHT, STAMP, INK, SIGNATURE, COMMENT, POPUP).
- `PDFDocumentProxy.saveDocument()`: il worker scrive un **aggiornamento
  incrementale** (`incrementalUpdate` in `pdf.worker.mjs`, usa una xref stream
  solo se il file originale ne aveva una).
- `extractPages(...)`: riorganizzazione delle pagine lato pdf.js.
- `getTextContent()`, `getAnnotations()`, `getStructTree()`: funzionano anche
  in Node con la build legacy, senza canvas. Sono il nostro **oracolo nei
  test** (§8).

---

## 2. Mappa delle funzioni di «Modifica PDF» di Acrobat Pro

Per ogni funzione: tecnica, libreria, fattibilità (●●● facile, ●●○ media,
●○○ difficile, ○○○ non realistica), limiti onesti, SP. Le storie sono
numerate come nel piano del §7.

### (A) Annotazioni e commenti — scrittura di oggetti `/Annot`

Principio comune: ogni annotazione nuova ha **sempre** un aspetto (`/AP /N`,
un Form XObject disegnato dal motore) oltre al dizionario. Senza aspetto molti
lettori — e PDF/A — la rifiutano o la disegnano a modo loro. Flag `/F 4`
(Print) sempre, per PDF/A e per la stampa.

| # | Funzione | Tecnica | Libreria | Fatt. | Limiti onesti | SP |
|---|---|---|---|---|---|---|
| A1 | **Nota** (sticky note) | `/Subtype /Text` + `/Popup` collegato, `/Contents`, `/T` autore, `/M` data, `/Name /Comment`; icona disegnata nell'AP | pdf-lib basso livello | ●●● | le icone native dei lettori variano: la nostra AP è quella che si vede | 5 |
| A2 | **Evidenzia / sottolinea / barrato / ondulato** sul testo | selezione nello strato testo di pdf.js → `Range.getClientRects()` → rettangoli in spazio utente → `/QuadPoints` (ordine dei vertici come lo scrive Acrobat); `/Highlight`, `/Underline`, `/StrikeOut`, `/Squiggly`; AP con blend `Multiply` | pdf.js (strato testo), pdf-lib | ●●○ | precisione legata allo strato testo di pdf.js: righe ruotate o testo con spaziatura irregolare danno quadrilateri approssimati. In **PDF/A‑1** trasparenza e blend sono vietati: l'evidenziazione coprirebbe il testo, quindi lì si offrono solo sottolineato, barrato e ondulato, con avviso | 8 |
| A3 | **Disegno a mano libera** | eventi puntatore nell'overlay → polilinea → semplificazione (Ramer–Douglas–Peucker) e lisciatura → `/Ink` con `/InkList`, `/BS /W`, `/C`; AP con curve di Bézier | pdf-lib | ●●● | nessuna pressione della penna nel PDF (Acrobat neppure) | 5 |
| A4 | **Forme**: rettangolo, ellisse, linea con frecce, poligono, polilinea | `/Square`, `/Circle`, `/Line` (`/LE` terminazioni), `/Polygon`, `/PolyLine`; `/IC` riempimento, `/BS` tratteggio | pdf-lib | ●●● | le «nuvole» (`/BE /S /C`) si scrivono ma l'AP va calcolata a mano: rinviata | 8 |
| A5 | **Timbri** | `/Stamp` con `/Name` (Approved, Draft, …) e AP generata con testo localizzato e cornice; timbro da immagine = AP con Image XObject | pdf-lib | ●●● | i timbri dinamici di Acrobat (con JavaScript che inserisce data e utente) non si fanno: la data si scrive al momento | 5 |
| A6 | **Pannello commenti**: elenco, modifica, elimina, risposte, stato | lettura delle `/Annots` esistenti (pdf.js `getAnnotations` per la vista, pdf-lib per la scrittura), `/IRT` per le risposte, `/State`; modifica della geometria delle annotazioni **già presenti** nascondendo l'originale durante l'editing | pdf.js + pdf-lib | ●●○ | rigenerare l'AP di un'annotazione altrui cambia il suo aspetto (font, spessori): si rigenera solo se l'utente ne cambia la geometria o lo stile | 8 |
| A7 | **Casella di testo** (FreeText) | `/FreeText` con `/DA`, `/RC` opzionale, AP con testo a capo nel riquadro, font incorporato (§4.3) | pdf-lib + fontkit | ●●○ | rich text (`/RC`) solo in lettura; scritture complesse (arabo, indiane) fuori ambito: niente shaping | 5 |

**Totale (A): 44 SP.**

*Alternativa considerata e scartata come base:* usare direttamente gli editor
di pdf.js (`AnnotationEditorUIManager` + `saveDocument()`). Costerebbe meno per
FreeText, Ink, Highlight e Stamp, ma: l'API degli editor non è pubblica e cambia
a ogni versione maggiore; l'interfaccia usa Fluent e il proprio stile, non i
dizionari it/en e i token di PDFix; il file verrebbe scritto **nel renderer**,
fuori dal motore e fuori dalla suite `node --test`; mancano forme, note
classiche, sottolineato/barrato, link e tutto ciò che non è un'annotazione; e
la pila di annullamento di pdf.js non conosce le operazioni sulle pagine o sul
contenuto. Si riusa invece di pdf.js tutto ciò che è *lettura*: disegno,
strato testo, geometria dei glifi, annotazioni esistenti.

### (B) Aggiunta di contenuti

| # | Funzione | Tecnica | Libreria | Fatt. | Limiti onesti | SP |
|---|---|---|---|---|---|---|
| B1 | **Testo nuovo** nel contenuto della pagina | content stream **aggiunto** (mai riscritto quello esistente) racchiuso in `q … Q`; `drawText` multilinea con a capo per larghezza, allineamento, colore, interlinea; font incorporato a sottoinsieme | pdf-lib + fontkit + font Liberation | ●●● | come A7 per le scritture complesse; i font standard 14 (Helvetica…) non sono incorporati, quindi **vietati se il documento è PDF/A** | 8 |
| B2 | **Immagine** (PNG, JPG): inserisci, sposta, ridimensiona, ruota, opacità | `embedPng`/`embedJpg` + `drawImage`, esattamente come `signature.js` | pdf-lib | ●●● | opacità < 100% vietata in PDF/A‑1 | 3 |
| B3 | **Firma «a mano»**: disegnata, digitata, da immagine, riusabile | tratto → Ink appiattito nel contenuto o immagine; firme salvate in `userData` con consenso esplicito | pdf-lib | ●●● | non è firma digitale: la PAdES resta l'operazione `sign`, da proporre come **ultimo** passo | 5 |
| B4 | **Moduli**: campo testo, casella, radio, elenco, pulsante, campo firma vuoto | `form.createTextField(nome).addToPage(pagina, { x, y, width, height, font })` e analoghi; nomi univoci, ordine di tabulazione (`/Tabs /S`) | pdf-lib | ●●○ | niente calcoli, formati e validazioni JavaScript (Acrobat li ha, noi non eseguiamo né scriviamo JavaScript per scelta); XFA rifiutato come oggi | 13 |
| B5 | **Link** | `/Link` con `/A /URI` (solo `http`, `https`, `mailto`) o `/Dest` interna `[pagina /XYZ …]`; bordo invisibile di serie | pdf-lib | ●●● | nessuna azione `/Launch` o `/JavaScript`: rifiutate anche in lettura | 5 |
| B6 | Collaudo complessivo di A e B | test e2e, documentazione, apertura dei file prodotti in pdf.js (oracolo) e controllo manuale in almeno un altro lettore | — | — | — | 8 |

**Totale (B): 42 SP.**

### (C) Organizza pagine — interattivo, riusando il catalogo

Le operazioni esistono già come funzioni del motore; manca l'interazione. Nel
modello del §4 sono operazioni `page.*` sulla stessa pila di annullamento.

| # | Funzione | Tecnica | Fatt. | Limiti | SP |
|---|---|---|---|---|---|
| C1 | Pannello miniature con trascinamento, selezione multipla, tastiera | miniature da pdf.js a bassa risoluzione, `vuedraggable` già presente | ●●● | documenti da migliaia di pagine: miniature pigre e virtualizzate | 8 |
| C2 | Ruota, elimina, estrai, duplica dal pannello | funzioni di `rotate`, `remove`, `extract` invocate dal motore al salvataggio | ●●● | — | 5 |
| C3 | Inserisci pagine da altro PDF, da immagine, pagina bianca | `copyPages`, `images.js`, `addPage` | ●●● | un PDF inserito protetto chiede la password | 5 |
| C4 | Ritaglio interattivo e uniforma formato | riquadro sull'anteprima → `setCropBox` (stesse regole di `crop.js`), `resize.js` | ●●● | il ritaglio **non** è una censura: avviso già esistente, rimandare alla redazione (D3) | 5 |
| C5 | Coerenza fra pagine e riferimenti | identificatori di pagina stabili; segnalibri, link interni e `/Dest` verso pagine eliminate rimossi o reindirizzati; campi modulo delle pagine eliminate tolti dall'`/AcroForm` | ●●○ | gli alberi di struttura (PDF taggati) non vengono ricuciti | 5 |

**Totale (C): 28 SP.**

### (D) Modifica del contenuto esistente

È la parte che rende Acrobat «Acrobat», ed è un ordine di grandezza più
difficile delle precedenti: il PDF non contiene paragrafi, contiene glifi
posizionati. Tutto ciò che segue lavora nel **motore**, con un interprete di
content stream scritto in casa (§5.6).

#### D1 — Testo

Catena tecnica, in ordine:

1. **Lessico e parser del content stream** (operatori, operandi, immagini in
   linea `BI … ID … EI`, `BDC/EMC` per il contenuto marcato), con
   ricostruzione byte per byte di ciò che non si tocca. Ricorsione nei Form
   XObject; se un XObject è condiviso fra più pagine si fa *copy‑on‑write*.
2. **Stato grafico e testuale**: CTM, `Tm`/`Tlm`, `Tc`, `Tw`, `Tz`, `TL`, `Ts`,
   `Tf`, array `TJ` con le correzioni di spaziatura. Ogni glifo ottiene un
   riquadro in spazio utente.
3. **Decodifica dei codici**: font semplici (`/Encoding` + `/Differences`,
   tabelle standard), CID con `Identity-H` e CMap incorporate, **`/ToUnicode`**
   (parser di CMap con `bfchar`/`bfrange`). Senza `ToUnicode` e con codifica
   personalizzata il testo **non è decodificabile**: lo si dichiara, non lo si
   indovina.
4. **Raggruppamento** di glifi in parole, righe (stessa linea di base, stessa
   direzione) e paragrafi (interlinea costante, allineamento coerente). È
   euristica: le stesse euristiche di pdf.js e di Acrobat, con gli stessi
   errori su impaginazioni a colonne strette e tabelle.
5. **Diagnosi di modificabilità** per ogni blocco, mostrata all'utente prima
   di cominciare: font incorporato sì/no, sottoinsieme sì/no, Type3 (no),
   `ToUnicode` presente, glifi necessari presenti.
6. **Riscrittura**: gli operatori di testo del blocco vengono rimossi dal
   content stream originale (mantenendo `BDC/EMC` e quindi gli MCID quando il
   blocco sta in un solo contenuto marcato) e il nuovo testo viene scritto
   nello stesso punto del flusso, così l'ordine di disegno (cosa sta sopra a
   cosa) resta quello originale.
7. **Font**, in ordine di preferenza:
   - lo **stesso font incorporato**, se contiene tutti i glifi richiesti: si
     codifica il testo al contrario (Unicode → codice) tramite `ToUnicode` e la
     `cmap` del programma del font letto con fontkit, e si usano le larghezze
     di `/Widths` o `/W`;
   - lo **stesso font installato nel sistema** (nome di `BaseFont` senza il
     prefisso di sottoinsieme `ABCDEF+`), letto con fontkit dalle cartelle
     note — **solo se** il campo `fsType` dell'OS/2 consente l'incorporamento;
   - un **font di ripiego** incorporato con PDFix e metricamente compatibile:
     Liberation Sans/Serif/Mono (compatibili con Arial/Helvetica, Times,
     Courier), scelto da `/FontDescriptor /Flags` (serif, fixed, italic) e dal
     peso (`/FontWeight`, `/StemV`). L'utente vede un avviso «font sostituito».
8. **Reflow per paragrafo**: a capo per larghezza della colonna dedotta,
   interlinea dedotta, allineamento sinistro, destro, centrato, giustificato
   semplice (`Tw`). Se il testo nuovo è più lungo del riquadro, il paragrafo
   **cresce verso il basso sovrapponendosi** a ciò che segue: lo si segnala,
   non si spinge il resto della pagina (nemmeno Acrobat lo fa in modo
   affidabile).

Fattibilità: ●○○ in generale, ●●○ sui PDF «puliti» (Word, LibreOffice, Chrome,
LaTeX con font incorporati completi o quasi). Limiti onesti al §9.

#### D2 — Immagini esistenti

- Individuazione: operatore `Do` su Image XObject, o immagine in linea, con la
  CTM corrente → riquadro e rotazione.
- **Sposta, ridimensiona, ruota**: si sostituisce la `cm` che precede il `Do`
  (o se ne inserisce una nel `q … Q` che lo racchiude). Nessuna ricodifica.
- **Sostituisci**: nuovo XObject con la stessa geometria; il vecchio, se non è
  più referenziato, viene rimosso dal file (§5.8).
- **Elimina** ed **estrai** (in PNG/JPG; JPEG estratto così com'è).
- Limiti: immagini dentro pattern o Form XObject riusati, maschere morbide
  (`/SMask`) e immagini spezzate in strisce (scanner) si gestiscono come
  gruppo, non come singola immagine «logica». Fattibilità ●●○.

#### D3 — Oscuramento (redazione vera)

Coprire con un rettangolo nero **non** è redazione: il testo resta estraibile
(è lo stesso equivoco già segnalato per il ritaglio nel rischio di `PLAN.md`
§15). Redazione vera significa:

1. **Marcatura**: annotazioni `/Redact` (aree disegnate, oppure risultati di
   ricerca testuale e di espressioni regolari predefinite: IBAN, codice
   fiscale, email, telefono). L'utente rivede prima di applicare.
2. **Applicazione sul testo**: i glifi il cui riquadro interseca l'area
   vengono **tolti** dal content stream; gli array `TJ` vengono spezzati e i
   glifi superstiti riposizionati con correzioni di spaziatura, così il resto
   della riga non si sposta. Anche nei Form XObject e nel testo invisibile
   (modo di rendering 3, tipico dell'OCR).
3. **Immagini**: i pixel coperti vengono sostituiti (decodifica, scrittura,
   ricodifica: Flate senza perdita, DCT ricodificato), incluse le maschere.
4. **Grafica vettoriale**: tracciati interamente coperti rimossi; quelli
   parzialmente coperti ritagliati o rimossi secondo un'opzione.
5. **Tutto il resto dell'area**: annotazioni, campi modulo, link.
6. **Sanificazione del documento** (opzionale ma proposta): metadati Info e XMP,
   allegati, JavaScript, miniature `/Thumb`, testo alternativo e `/ActualText`
   nell'albero di struttura, segnalibri che citano il testo rimosso.
7. **Riscrittura completa obbligatoria** con eliminazione degli oggetti orfani:
   un aggiornamento incrementale lascerebbe la revisione precedente — con il
   testo in chiaro — dentro il file.
8. **Verifica**: il motore riapre il file prodotto con pdf.js, estrae il testo
   e controlla che nessun termine redatto compaia; esito mostrato all'utente.

Tecnica in casa: riusa l'interprete di D1, più un decodificatore JPEG in
JavaScript puro. Alternativa: **mupdf.js** (`PDFPage.applyRedactions(blackBoxes,
imageMethod, lineArtMethod, textMethod)`, con rimozione dei pixel, della
grafica coperta e del testo), vedi §3. Fattibilità ●●○ con mupdf, ●○○ in casa.

| # | Storia | SP |
|---|---|---|
| D0 | Sessione di modifica nel motore (processo persistente, anteprima della pagina modificata) — §5.6 | 13 |
| D1a | Lessico, parser e serializzatore del content stream, Form XObject, copy‑on‑write | 13 |
| D1b | Modello del testo: stato grafico, decodifica (encoding, CID, ToUnicode), riquadri dei glifi, righe e paragrafi | 21 |
| D1c | Diagnosi di modificabilità per blocco e sua presentazione | 5 |
| D1d | Modifica di riga/blocco: rimozione e riscrittura, stesso font o sistema o ripiego, avvisi | 21 |
| D1e | Reflow per paragrafo | 13 |
| D2 | Immagini esistenti: seleziona, sposta, ridimensiona, ruota, sostituisci, elimina, estrai | 13 |
| D2b | *(opzionale)* Grafica vettoriale: seleziona per gruppo, sposta, elimina | 8 |
| D1f | Corpus di PDF reali e metriche di successo (§8.3) | 8 |
| R1 | Redazione — marcatura per area e per ricerca, revisione | 8 |
| R2 | Redazione — testo (anche Form XObject e testo invisibile) | 13 |
| R3 | Redazione — immagini (pixel, maschere, immagini in linea) | 13 |
| R4 | Redazione — grafica, annotazioni, campi e link nell'area | 8 |
| R5 | Sanificazione del documento e riscrittura con eliminazione degli orfani | 8 |
| R6 | Verifica automatica post‑redazione e test avversari | 8 |

**Totale (D): 115 SP modifica + 58 SP redazione = 173 SP.** Con mupdf.js,
R2+R3+R4 (34 SP) diventano ~13 SP di integrazione e impacchettamento: la
redazione scende a **37 SP**.

### (E) OCR modificabile — dipende dallo Sprint 8

Lo Sprint 8 produce testo **invisibile** sopra la scansione (ricercabile, non
modificabile). Acrobat fa un passo in più: sostituisce i pixel del testo con
testo vero in un font simile.

| # | Storia | Tecnica | Fatt. | SP |
|---|---|---|---|---|
| O1 | Riconoscimento con struttura (blocchi, righe, parole di tesseract) trasformato in blocchi del modello di D1 | `data.blocks`/`lines`/`words` di tesseract.js | ●●○ | 13 |
| O2 | Correzione interattiva del testo riconosciuto senza cambiare l'aspetto | modifica del solo strato invisibile, riusa D1d con modo di rendering 3 | ●●● | 5 |
| O3 | «Rendi modificabile»: sfondo ripulito nei riquadri delle parole (colore dominante del bordo) e testo visibile con font di ripiego dimensionato al riquadro | richiede la pipeline pixel di R3 | ●○○ | 8 |
| O4 | Test, lingue, misura delle prestazioni | — | — | 5 |

**Totale (E): 31 SP.** O3 dà risultati accettabili su documenti dattiloscritti
puliti, scadenti su carta ingiallita, timbri sovrapposti e grafie: va proposta
come opzione, mai fatta d'ufficio.

---

## 3. Librerie candidate e compatibilità di licenza

PDFix è **AGPL‑3.0‑or‑later** (`LICENSE`, `package.json`). Ne discende:
MIT, BSD, Apache‑2.0 (compatibile con GPLv3/AGPLv3 in un senso solo, che è
il nostro), OFL‑1.1 per i font e AGPL‑3.0 sono accettabili; GPL‑2.0‑only e
SDK proprietari (Nutrient/PSPDFKit, Apryse, Foxit) no — e questi ultimi
richiedono comunque licenze online, contrarie al vincolo «nessuna rete».

| Libreria | Licenza | Ruolo | Esito |
|---|---|---|---|
| `pdfjs-dist` 6.3 (già presente) | Apache‑2.0 | disegno, strato testo, geometria, annotazioni esistenti, oracolo nei test | **sì** |
| `@cantoo/pdf-lib` 2.9 (già presente) | MIT | scrittura di tutto, salvataggio incrementale | **sì** |
| `fontkit` | MIT | lettura dei font incorporati e di sistema, sottoinsiemi | **sì**, nuova dipendenza diretta (JS puro, va nel bundle) |
| Font **Liberation** 2.x | OFL‑1.1 | font di ripiego metricamente compatibili | **sì**, in `extraResources` con il testo della licenza OFL; guardia di coerenza aggiornata |
| `harfbuzzjs` / `hb-subset` (WASM) | MIT (HarfBuzz «Old MIT») | sottoinsiemi più robusti di fontkit, shaping | **riserva**: solo se i sottoinsiemi di fontkit si rivelano difettosi sul corpus; lo shaping per scritture complesse resta fuori ambito |
| `mupdf` (MuPDF.js, WASM) | AGPL‑3.0 o commerciale Artifex | redazione (`applyRedactions` con metodi per immagini, grafica e testo), eventuale disegno lato motore | **compatibile** con la licenza di PDFix. Due condizioni da pesare: (1) il pacchetto pesa diversi MB di `.wasm` (da misurare, come chiede §3.2 di `PLAN.md`), da mettere in `extraResources`; (2) **vincola il progetto all'AGPL**: un'eventuale doppia licenza commerciale futura di PDFix richiederebbe la licenza commerciale di Artifex. Verificare nei sorgenti se le intestazioni dicono «version 3 or later» |
| `@embedpdf/pdfium` (PDFium WASM) | MIT + PDFium Apache‑2.0/BSD | annotazioni e redazione | **no** come base: la redazione dipende da estensioni `EPDF_*` di un fork il cui sorgente non è pubblicato per intero; problema di riproducibilità e di verifica, non di licenza |
| qpdf | Apache‑2.0 | trasformazioni strutturali | **no**: non c'è una build WASM mantenuta ufficialmente, il binario nativo viola §3.2; pdf-lib copre già ciò che servirebbe |
| `tesseract.js` + traineddata | Apache‑2.0 | OCR (Sprint 8) | **sì**, già pianificato |
| `jpeg-js` (o i decodificatori di pdf.js) | BSD‑3‑Clause / Apache‑2.0 | redazione dei pixel JPEG in casa | **sì**, solo se si sceglie la redazione in casa |

---

## 4. Architettura

### 4.1 Vista d'insieme

```
renderer (sandbox, contextIsolation)                 main                         motore (processo figlio)
┌───────────────────────────────────────┐   IPC   ┌──────────────┐   fork    ┌──────────────────────────────┐
│ Visualizzatore pdf.js (VIEWER.md)      │ ◄─────► │ electron/ipc │ ◄───────► │ core/edit/apply.js            │
│  canvas │ testo │ annotazioni │ overlay│         │  editor.js   │           │  annotations/ content/ pages/ │
│ EditOverlay.vue  (strato «overlay»)    │         │ valida,      │           │  redact/ geometry.js          │
│ useEditSession: pila di operazioni     │         │ sceglie dove │           │ pdf-lib + fontkit (+ mupdf)   │
│ undo / redo, stato «modificato»        │         │ scrivere     │           │ scrittura atomica             │
└───────────────────────────────────────┘         └──────────────┘           └──────────────────────────────┘
```

Regola invariata: **il renderer non scrive mai un PDF**. Disegna, raccoglie le
intenzioni dell'utente come operazioni JSON e mostra un'anteprima; il motore
applica e salva.

### 4.2 Modello documento / modifiche

Lo stato di modifica è una **lista ordinata di operazioni serializzabili**
applicata al file originale, mai il PDF modificato in memoria nel renderer.

```js
// Esempi (forma indicativa, da fissare nella storia ED0.1)
{ id: 'op_7', type: 'annot.add', pageId: 'p3', annot: { subtype: 'Ink', rect: [..], inkList: [[..]], color: '#d33', width: 2 } }
{ id: 'op_8', type: 'annot.update', pageId: 'p3', target: { objNum: 41, gen: 0 }, patch: { contents: 'Rivedere' } }
{ id: 'op_9', type: 'content.text', pageId: 'p1', box: [..], text: 'Nuovo', font: 'LiberationSans', size: 11 }
{ id: 'op_10', type: 'page.move', pageId: 'p5', to: 0 }
{ id: 'op_11', type: 'text.replace', pageId: 'p2', block: 'b12', text: '…' }       // fase 3
{ id: 'op_12', type: 'redact.mark', pageId: 'p2', quads: [..] }                     // fase 4
```

Decisioni:

- **Coordinate in spazio utente della pagina non ruotata**, in punti. La
  conversione vista ↔ PDF (rotazione, origine del MediaBox/CropBox diversa da
  zero, `/UserUnit`) vive in un solo modulo, `core/pdf/geometry.js`, puro e
  condiviso da renderer e motore (come `catalog.js`, non importa nulla).
  Generalizza `drawRect` di `signature.js` e ne aggiunge l'inversa. Nel
  renderer l'overlay usa le funzioni `toPdf`/`toView` che il visualizzatore
  passa a ogni overlay (VIEWER §8, avvolgono il `viewport` di pdf.js; contratto
  in PLAN §12A.1). I test di contratto di V.14
  (`client/tests/viewer-overlay-contract.test.js` sul `PageViewport` vero,
  caso «contratto dell'overlay» di `e2e/viewer-integration.spec.js` sui pixel)
  li fissano oggi contro la geometria calcolata a mano (`/Rotate 90`, MediaBox
  a origine non nulla con CropBox spostato, rotazione della vista); quando
  `geometry.js` esisterà (fase 0) gli stessi casi dovranno verificare che
  coincida con loro.
- **Pagine con identificatore stabile** (`p<indice originale>` o `n<k>` per
  le inserite). Le operazioni sul contenuto si riferiscono all'identificatore,
  non all'indice: riordinare non invalida le annotazioni già fatte. Al
  salvataggio il motore applica prima le modifiche ai contenuti, poi compone
  l'ordine delle pagine.
- **Annotazioni esistenti** referenziate per numero di oggetto: è stabile
  finché si lavora sullo stesso file sorgente.
- **Annulla/ripeti**: pila di comandi nel renderer (`useEditSession`), ogni
  comando ha la sua inversa calcolabile sulla lista (`add` ↔ rimozione dalla
  lista; `update` conserva il valore precedente; `delete` di un oggetto
  esistente è un'operazione `annot.delete` che si toglie). Coalescenza dei
  trascinamenti: un gesto = un passo. Limite di profondità configurabile.
- **Stato «modificato»**, conferma alla chiusura della finestra e al cambio
  documento; **giornale** su disco (`userData/sessions/<hash>.json`) per
  recuperare il lavoro dopo un crash — contiene solo la lista, non i byte.
- Dopo un salvataggio la lista si svuota e il documento salvato diventa il
  nuovo originale (la pila di annullamento si azzera: lo si dice nella UI).

### 4.3 Dove si disegna

- **Strato overlay** (`EditOverlay.vue`, registrato con `registerOverlay`
  sullo **strato 5** del visualizzatore secondo PLAN §12A.1, sopra le annotazioni di pdf.js; lo
  strato 4, l'editor nativo di pdf.js, resta disattivato): oggetti in attesa disegnati in SVG/DOM, selezione, otto maniglie,
  rotazione, tastiera (frecce, Maiusc, Canc, Esc, Tab tra oggetti), focus
  visibile, `prefers-reduced-motion`. È `SignaturePlacer` generalizzato.
- **Annotazioni esistenti in modifica**: l'originale va nascosto nel disegno
  di pdf.js mentre l'overlay mostra la versione modificata. Da verificare con
  uno *spike* l'uso di `annotationStorage` per marcare l'annotazione come
  modificata (meccanismo che pdf.js usa per i propri editor); in mancanza, si
  ridisegna la pagina con `annotationMode` disattivato e tutte le annotazioni
  della pagina in overlay durante l'editing.
- **Fase 3**: la modifica del testo non si può simulare nell'overlay in modo
  fedele (font incorporati, spaziature). Il motore restituisce un **PDF di una
  sola pagina** con le modifiche applicate e il visualizzatore ridisegna quella
  pagina (§5.6).

### 4.4 Dove si scrive

Nuova famiglia di moduli nel motore, fuori dal catalogo delle operazioni
batch (che restano come sono):

```
core/edit/
  schema.js        validazione delle operazioni (tipi, limiti, numeri finiti)
  apply.js         applica la lista a un PDFDocument
  annotations/     un file per sottotipo: dizionario + aspetto
  content/         testo e immagini aggiunti (fase 1), interprete (fase 3)
  pages.js         composizione dell'ordine delle pagine, riferimenti orfani
  redact/          fase 4
  save.js          scelta incrementale/riscrittura, eliminazione orfani, scrittura atomica
core/pdf/geometry.js
core/pdf/fonts.js  ripiego, fontkit, fsType
```

`core/child.js`, che oggi smista `kind` fra `run` e `inspect`, riceve tre
nuovi `kind` (`'edit-analyze'`, `'edit-save'`, `'edit-preview'`), con lo stesso
protocollo `{ id, request, kind } → { id, result }`; le funzioni
corrispondenti stanno in `core/engine.js` accanto a `runRequest` e
`inspectRequest`.

### 4.5 Nuovi canali IPC

| Canale | Da → a | Contenuto | Note |
|---|---|---|---|
| `editor:open` | renderer → main | percorso già scelto (presente nel registro dei documenti, VIEWER §7.2) | main verifica il file, chiede al motore l'analisi (`edit-analyze`): pagine, firme, DocMDP, PDF/A, cifratura, XFA, permessi, font; restituisce analisi + gettone `documentId`. I byte per la vista **non** passano da qui: il visualizzatore li legge con `viewer:open` / `viewer:read` |
| `editor:save` | renderer → main | `{ documentId, ops, mode: 'auto'\|'incremental'\|'rewrite', saveAs }` | main sceglie la destinazione (dialogo o sovrascrittura confermata), passa al motore; risposta con esito e avvisi |
| `editor:preview` | renderer → main | `{ documentId, ops, pageId }` | fase 3: byte del PDF di una pagina |
| `editor:session-open` / `editor:session-close` | renderer → main | — | fase 3: ciclo di vita del processo di sessione |
| `editor:fonts` | renderer → main | — | elenco dei font di ripiego e di sistema incorporabili (solo nomi, mai percorsi) |
| `editor:redact-verify` | renderer → main | `{ output, terms }` | fase 4: esito della verifica |

Il `documentId` è un **gettone** rilasciato da `editor:open`: il renderer non
manda più percorsi al motore dopo l'apertura. Lo stesso per le immagini da
inserire: `files:choose-one` restituisce un gettone associato al percorso
scelto nel dialogo, non un percorso libero. Oggi `signature` riceve il
percorso dal renderer, ma dal 2026-12-06 il main lo accetta solo se è nel
registro dei documenti (`unregisteredPath`): accettabile per un parametro, non
per un editor che manda decine di operazioni.

### 4.6 Salvataggio: incrementale o riscrittura

| Situazione | Modo | Perché |
|---|---|---|
| Solo annotazioni/commenti aggiunti o modificati, documento con firme | **incrementale** (`load({ forIncrementalUpdate: true })` + `saveIncremental`) | i byte coperti dal `/ByteRange` restano identici: la firma resta crittograficamente valida |
| Documento **certificato** (`/Perms /DocMDP`) | secondo `/P`: 1 = nessuna modifica ammessa → si **rifiuta** con spiegazione; 2 = solo compilazione moduli e firme; 3 = anche annotazioni | i lettori segnalerebbero la firma come violata anche con salvataggio incrementale |
| Modifiche al contenuto, alle pagine, testo aggiunto su documento firmato | **riscrittura**, previo avviso esplicito: «le firme presenti non saranno più valide» con scelta fra conservarne il campo (apparirà invalida) o rimuoverle | un aggiornamento incrementale terrebbe valida la crittografia, ma i validatori PAdES classificano quei cambiamenti come modifiche non consentite dopo la firma; meglio dirlo che lasciar credere |
| Nessuna firma, nessuna redazione | **riscrittura** con `useObjectStreams: false` (come `saveDocument`) | file compatto, niente revisioni accumulate, coerente con il resto di PDFix |
| **Redazione** | **riscrittura obbligatoria + eliminazione degli oggetti orfani** | altrimenti il contenuto redatto resta nel file (revisione precedente o oggetto non più referenziato) |
| Documento cifrato | aperto con la password; se il bit «modifica» dei permessi è spento serve la **password del proprietario** (si rispetta l'intenzione dell'autore come fa Acrobat); salvataggio in chiaro con avviso, oppure di nuovo protetto con l'operazione `protect` | il salvataggio incrementale cifrato del fork va verificato con uno spike prima di offrirlo |

**PDF/A esistente** (`pdfaid:part` nell'XMP):

- si **mantiene la dichiarazione solo se** le modifiche rispettano il profilo:
  annotazioni con aspetto e flag Print, nessuna annotazione nascosta, nessuna
  trasparenza e nessun blend in PDF/A‑1 (quindi evidenziazioni opache o
  sottolineature), **solo font incorporati** (niente Helvetica standard: si
  usano i Liberation), niente JavaScript, `ModifyDate` aggiornata in XMP e Info
  in modo coerente (`core/pdf/metadata.js`), niente xref stream in PDF/A‑1;
- strumenti non compatibili (opacità, blend) vengono **disattivati con
  spiegazione** nella barra quando il documento è PDF/A;
- se l'utente vuole comunque una modifica non conforme, il salvataggio
  **toglie la dichiarazione** PDF/A e lo dice. Mai dichiarare una conformità
  non verificata. Una validazione vera richiede veraPDF (Java): strumento di
  sviluppo per i controlli manuali, non spedito.

**Scrittura atomica**: file temporaneo nella stessa cartella, `fsync`,
`rename`. La sovrascrittura del file aperto è permessa solo dopo conferma
(la prima volta per documento) e mai sopra un file firmato senza l'avviso
sopra.

### 4.7 Sicurezza

- I PDF in modifica sono **dati ostili**. pdf.js resta con
  `isEvalSupported: false`, nessuno scripting (il sandbox di pdf.js non viene
  caricato), nessuna richiesta di rete.
- Il renderer resta `sandbox: true`, `contextIsolation: true`,
  `nodeIntegration: false` (`electron/lib/window.js`). La
  Content‑Security‑Policy esiste dal 2026-12-06 come intestazione applicata dal
  main (`electron/lib/web-security.js`, VIEWER §7.3): `default-src 'none'`,
  `worker-src blob:` per il worker di pdf.js, niente `unsafe-eval`,
  `'wasm-unsafe-eval'` perché i decoder JPEG 2000/JBIG2 di pdf.js sono WASM e
  girano nel worker del renderer. `guardNavigation` nega navigazioni e nuove
  finestre. L'editing non aggiunge voci: mupdf, se scelto, starebbe nel
  motore.
- Validazione delle operazioni nel motore (`core/edit/schema.js`): tipi
  ammessi, numeri finiti, coordinate entro limiti ragionevoli, stringhe con
  lunghezza massima, numero massimo di operazioni e di punti per Ink. Una
  lista non valida si rifiuta per intero.
- Nessun percorso libero dal renderer dopo `editor:open` (gettoni, §4.5).
- Link: scritti solo `http`, `https`, `mailto` e destinazioni interne; un link
  esistente cliccato nel visualizzatore passa da `shell.openExternal` solo per
  quegli schemi e dopo conferma. Mai `/Launch`, `/JavaScript`, `/SubmitForm`.
- Font di sistema letti dal motore con fontkit dentro il processo figlio
  (limite di memoria e timeout già presenti): un font malformato fa fallire
  la richiesta, non l'applicazione. Rispetto di `fsType`.
- Interprete del content stream con limiti: dimensione del flusso
  decompresso, profondità di ricorsione dei Form XObject (con rilevamento dei
  cicli), numero di operatori. Bombe di decompressione → errore chiaro.
- Firme a mano salvate (B3) in `userData`, cifrate a riposo con
  `safeStorage` di Electron, eliminabili dalle preferenze.
- Redazione: nessun dato redatto nei log, nei messaggi d'errore o nel
  giornale delle sessioni (i termini di ricerca della redazione non si
  scrivono su disco).

---

## 5. Note tecniche per l'implementazione

### 5.1 Aspetto delle annotazioni

```js
// Schema per un'annotazione Ink (indicativo; firme verificate nei .d.ts del fork)
const ap = context.formXObject(operatoriDelTratto, {
  BBox: [x0, y0, x1, y1],
  Resources: {},
})
const annot = context.obj({
  Type: 'Annot', Subtype: 'Ink', Rect: [x0, y0, x1, y1], F: 4,
  InkList: [[/* x, y, … */]], C: [0.8, 0.2, 0.2], BS: { W: 2 },
  M: PDFString.of(dataPdf), T: PDFHexString.fromText(autore),
  AP: { N: context.register(ap) },
  P: page.ref,
})
page.node.addAnnot(context.register(annot))
```

`/Rect` deve contenere tutto il tratto più metà spessore; `/T` e `/Contents`
in UTF‑16 (`PDFHexString.fromText`) per gli accenti.

### 5.2 QuadPoints dall'evidenziazione

Dallo strato testo di pdf.js: `selection.getRangeAt(0).getClientRects()` →
coordinate della pagina vista → `toPdf` dell'overlay (VIEWER §8) → per ogni rettangolo gli
otto numeri nell'ordine *alto‑sinistra, alto‑destra, basso‑sinistra,
basso‑destra* (quello che i lettori si aspettano davvero, diverso dal testo
della norma). Test con pagine ruotate di 90° e con MediaBox a origine non
nulla.

### 5.3 Font

- `fontkit` registrato una volta per documento (`registerFontkit`).
- Ripiego: Liberation Sans/Serif/Mono, Regular/Bold/Italic/BoldItalic (12 file,
  ~4 MB complessivi, da misurare) in `extraResources/fonts`, con percorso
  passato al motore nella richiesta (come previsto per i dati di tesseract in
  `PLAN.md` §12.5).
- Sottoinsiemi: `embedFont(bytes, { subset: true })`. Rischio noto dei
  sottoinsiemi di fontkit su alcuni font OpenType/CFF: il corpus dei test deve
  includerli; `hb-subset` come riserva.

### 5.4 Testo aggiunto vs modificato

Il testo **aggiunto** (B1) va sempre in un content stream nuovo in coda,
racchiuso in `q … Q`, così non eredita uno stato grafico lasciato «sporco» dal
contenuto originale (CTM non ripristinata, colore, clip). Il testo
**modificato** (D1) invece va nel punto originale del flusso.

### 5.5 Operazioni sulle pagine

Le operazioni `page.*` non chiamano le operazioni del catalogo via `runRequest`
(scrivono un file ciascuna): se ne estraggono le funzioni pure dove non lo sono
già, e `core/edit/pages.js` le compone su un solo documento in memoria.

### 5.6 Sessione di modifica nel motore (fase 3)

Il modello «un processo per richiesta» costa la rilettura e il parsing
dell'intero documento a ogni anteprima: accettabile al salvataggio, non a ogni
tasto premuto mentre si modifica un paragrafo. Si aggiunge al client del motore
un secondo tipo di processo, **di sessione**:

- avviato da `editor:session-open`, tiene il `PDFDocument` e la cache del
  content stream analizzato;
- messaggi `analyze-page`, `preview(ops, pageId)`, `save(ops, mode)`,
  `close`; timeout **per messaggio** invece che per processo;
- stesso limite di memoria delle preferenze; terminato alla chiusura del
  documento, alla chiusura della finestra o dopo inattività;
- l'anteprima è un PDF di una pagina (`copyPages` della pagina modificata in
  un documento nuovo): il visualizzatore lo apre come documento a parte e lo
  sostituisce alla pagina visualizzata. Ritardo atteso: decine di millisecondi
  per pagina tipica, da misurare.

### 5.7 Interprete del content stream

Va scritto in casa: pdf.js interpreta ma non conserva il legame con i byte
originali; pdf-lib scrive ma non interpreta. Requisiti:

- *round trip*: parse → serialize su un flusso non toccato deve produrre un
  flusso **semanticamente identico** (stessa lista di operatori/operandi); i
  test lo verificano su tutto il corpus;
- riuso di `PDFObjectParser` del fork per gli operandi quando possibile;
- immagini in linea: la fine di `ID … EI` non è delimitata in modo univoco,
  serve l'euristica di pdf.js (EI seguito da spazio e da un operatore valido);
- oracolo: il testo estratto dal nostro modello deve coincidere con
  `getTextContent()` di pdf.js sul corpus (tolleranza su spazi).

### 5.8 Oggetti orfani

pdf-lib serializza **tutti** gli oggetti registrati nel contesto, anche quelli
non più raggiungibili (da confermare con un test nella storia ED0.4, come
`PLAN.md` chiede per ogni API). Dopo una sostituzione d'immagine, una
cancellazione o una redazione, un passaggio di *garbage collection* parte dal
trailer (`/Root`, `/Info`, `/Encrypt`), marca il raggiungibile e chiama
`context.delete(ref)` sul resto. Per la redazione è un requisito di sicurezza,
non di dimensione.

---

## 6. Rischi

| Rischio | Impatto | Come accorgersene presto | Mitigazione |
|---|---|---|---|
| La modifica del testo funziona sui file di prova e fallisce su quelli reali | **alto**: è la funzione che gli utenti noteranno | corpus di PDF reali dalla prima storia di D1, con metriche (§8.3) | diagnosi di modificabilità mostrata prima; modifica rifiutata con spiegazione invece che risultato sbagliato |
| Una redazione lascia il testo nel file | **critico**: danno reale e legale | test avversari (R6): testo in Form XObject, testo invisibile, `ActualText`, revisioni precedenti, oggetti orfani | riscrittura obbligatoria + GC + verifica automatica dopo ogni redazione; mai «oscura» come rettangolo nero |
| Il salvataggio invalida una firma senza che l'utente lo sappia | alto | test «firma + annotazione» che ricalcola l'impronta del `/ByteRange` | politica del §4.6, avvisi espliciti, DocMDP rispettato |
| Un file PDF/A smette di essere conforme ma lo dichiara ancora | alto | test sui vincoli (font incorporati, niente trasparenza in A‑1, XMP aggiornato); controlli manuali con veraPDF | strumenti non conformi disattivati, dichiarazione tolta se serve |
| API interne di pdf.js (strato testo, `annotationStorage`) cambiano con gli aggiornamenti | medio | test e2e su selezione e nascondimento delle annotazioni | uso limitato alle API documentate di `pdfjs-dist`; versione bloccata e aggiornata di proposito |
| Sottoinsiemi di fontkit difettosi su alcuni font | medio | corpus con font CFF, OpenType variabili, TTC | ripiego su `hb-subset` (MIT) |
| Font di sistema con licenza che vieta l'incorporamento | medio (legale) | test con font a `fsType` restrittivo | controllo di `fsType`, ripiego automatico |
| Pacchetto più grande (font, eventualmente mupdf WASM) | medio | misura dell'AppImage prima e dopo, come in `PLAN.md` §15 | font in `extraResources` misurati; mupdf solo se si sceglie quella strada |
| Interfaccia sovraccarica di strumenti | medio | prova a 800×600 | barra a gruppi (Commenta, Aggiungi, Pagine, Modifica, Oscura), strumenti secondari in menu, ogni gruppo disattivabile nelle preferenze come le operazioni (`optional`) |
| Prestazioni su documenti grandi | medio | documento da 1000 pagine nel corpus | miniature virtualizzate, sessione del motore, analisi per pagina su richiesta |

---

## 7. Piano a storie

Formato di `PLAN.md`: storie con SP e criteri di accettazione; ogni storia
rispetta la *Definition of done* del §13 del piano, più le righe del §7.1.

### 7.1 Aggiunte alla Definition of done per l'editor

- [ ] La modifica è un'operazione della lista, **annullabile e ripetibile**, con test unitario dell'inversa.
- [ ] Il file salvato è stato **riletto con pdf.js** nel test del motore (annotazioni con `getAnnotations`, testo con `getTextContent`).
- [ ] Testata su pagina ruotata a 90° e con MediaBox a origine non nulla.
- [ ] Testata su un documento firmato e su un PDF/A: il comportamento è quello del §4.6.
- [ ] Interfaccia: stati hover/focus/active/disabled, tema chiaro e scuro con contrasto AA, tastiera, `prefers-reduced-motion`, etichette it/en.
- [ ] Se aggiunge risorse (font, WASM): `extraResources`, guardia `verify-packaging-assets`, build Linux certificata locale (`npm run package:linux`, senza bump), esito CI Windows/macOS.

### 7.2 Fase 0 — Abilitanti dell'editor (47 SP)

| # | Storia | SP | Criteri di accettazione |
|---|---|---|---|
| ED0.1 | Modello a operazioni, annulla/ripeti, stato «modificato», giornale di recupero | 8 | Ctrl+Z / Ctrl+Maiusc+Z su ogni tipo di operazione; un trascinamento è un passo; chiudere con modifiche chiede conferma; dopo un crash simulato la sessione si recupera |
| ED0.2 | `core/pdf/geometry.js` condiviso: vista ↔ PDF, rotazioni, origine del riquadro, `/UserUnit` | 5 | test unitari a 0/90/180/270° e con MediaBox `[50 50 …]`; `signature.js` migrato senza cambiare i suoi test |
| ED0.3 | `EditOverlay.vue`: selezione, otto maniglie, rotazione, tastiera, multi‑selezione | 8 | test di componente e e2e: sposta, ridimensiona, ruota con mouse e tastiera; focus visibile; nessuno scatto di layout |
| ED0.4 | Canali `editor:open`/`editor:save`, gettoni, `core/edit/schema.js`, scrittura atomica, Salva e Salva con nome, verifica degli orfani | 8 | operazioni non valide rifiutate per intero; un salvataggio interrotto non tronca il file; test che conferma (o smentisce) il comportamento di pdf-lib sugli oggetti orfani |
| ED0.5 | Analisi all'apertura (firme, DocMDP, PDF/A, cifratura, permessi, XFA) e politica del §4.6 | 8 | test: annotazione su file firmato → firma ancora verificabile; modifica al contenuto → avviso; DocMDP P=1 → rifiuto; PDF/A‑1 → strumenti con trasparenza disattivati |
| ED0.6 | Font: `fontkit`, Liberation in `extraResources`, sottoinsiemi, controllo `fsType` | 5 | testo con «àèéìòù €» incorporato e rileggibile; dimensione del pacchetto annotata prima e dopo |
| ED0.7 | Barra degli strumenti a gruppi, scorciatoie, preferenze per gruppo, i18n | 5 | usabile a 800×600; parità delle chiavi it/en; ogni gruppo disattivabile |

### 7.3 Fase 1 — MVP annotazioni e aggiunte (86 SP)

| # | Storia | SP | Criteri di accettazione |
|---|---|---|---|
| A1 | Nota con popup | 5 | la nota compare in pdf.js e nel pannello commenti con autore e data; testo con accenti integro |
| A2 | Evidenzia, sottolinea, barrato, ondulato | 8 | la selezione di due righe produce due quadrilateri corretti anche su pagina ruotata; in PDF/A‑1 nessun blend |
| A3 | Disegno a mano libera | 5 | tratto lisciato, spessore e colore; `/InkList` e `/AP` presenti; annullabile |
| A4 | Forme | 8 | rettangolo, ellisse, linea con frecce, poligono; riempimento e tratteggio |
| A5 | Timbri predefiniti e da immagine | 5 | etichette nella lingua dell'interfaccia; timbro visibile in pdf.js |
| A6 | Pannello commenti: elenco, modifica, elimina, risposte, anche per annotazioni preesistenti | 8 | eliminare un'annotazione esistente la toglie da `/Annots` e dal file (nessun orfano) |
| A7 | Casella di testo FreeText | 5 | a capo nel riquadro; font incorporato |
| B1 | Testo nuovo nel contenuto | 8 | testo estraibile con pdf.js identico a quello digitato; multilinea e allineamenti |
| B2 | Immagine aggiunta | 3 | PNG con trasparenza e JPG; rotazione; opacità |
| B3 | Firma a mano riusabile | 5 | disegnata, digitata, da immagine; firme salvate cifrate ed eliminabili |
| B4 | Campi modulo | 13 | i campi creati si compilano in pdf.js e con `formfill`; nomi univoci; ordine di tabulazione |
| B5 | Link | 5 | URI solo http/https/mailto; destinazione interna corretta dopo un riordino delle pagine |
| B6 | Collaudo, documentazione, README, CHANGELOG | 8 | e2e: apri → annota → salva → riapri → modifica → salva; suite completa verde sotto `xvfb-run -a` |

### 7.4 Fase 2 — Pagine interattive (28 SP)

| # | Storia | SP | Criteri di accettazione |
|---|---|---|---|
| C1 | Miniature con trascinamento e selezione multipla | 8 | 1000 pagine scorrono senza blocchi; riordino da tastiera |
| C2 | Ruota, elimina, estrai, duplica | 5 | stesse garanzie delle operazioni batch, annullabili |
| C3 | Inserisci da PDF, immagine, pagina bianca | 5 | annotazioni del PDF inserito conservate |
| C4 | Ritaglio interattivo e uniforma | 5 | CropBox dentro il MediaBox; avviso «non è una censura» |
| C5 | Coerenza dei riferimenti | 5 | nessun segnalibro, link o campo che punti a pagine eliminate |

### 7.5 Fase 3 — Modifica di testo e immagini (115 SP)

| # | Storia | SP | Criteri di accettazione |
|---|---|---|---|
| D0 | Sessione del motore e anteprima per pagina | 13 | anteprima di una pagina modificata entro 300 ms su A4 tipica; processo chiuso alla chiusura del documento |
| D1a | Interprete del content stream | 13 | round trip semantico sul 100% del corpus; cicli di Form XObject rilevati |
| D1b | Modello del testo | 21 | testo estratto ≈ `getTextContent` di pdf.js su ≥ 95% delle pagine del corpus |
| D1c | Diagnosi di modificabilità | 5 | ogni blocco ha uno stato fra «modificabile», «modificabile con sostituzione del font», «non modificabile (motivo)» |
| D1d | Modifica di riga e blocco | 21 | correzione di una parola su PDF da Word/LibreOffice/Chrome/LaTeX senza spostare il resto della riga; font sostituito segnalato |
| D1e | Reflow per paragrafo | 13 | aggiungere una frase ricompone le righe del paragrafo con la stessa interlinea; sbordo segnalato |
| D2 | Immagini esistenti | 13 | sposta/ridimensiona senza ricodifica; la sostituita non resta nel file |
| D2b | *(opzionale)* Grafica vettoriale per gruppi | 8 | eliminazione di un logo vettoriale selezionato |
| D1f | Corpus e metriche | 8 | almeno 40 PDF reali di 8 produttori diversi; tabella dei risultati nel README dello sviluppo |

### 7.6 Fase 4 — Redazione (58 SP in casa, ~37 con mupdf.js)

| # | Storia | SP | Criteri di accettazione |
|---|---|---|---|
| R1 | Marcatura per area e per ricerca (testo, espressioni predefinite) | 8 | anteprima delle aree; revisione una per una |
| R2 | Testo | 13 | dopo la redazione `getTextContent` non contiene i termini; il resto della riga non si sposta |
| R3 | Immagini | 13 | pixel coperti azzerati anche in JPEG e immagini in linea; maschere comprese |
| R4 | Grafica, annotazioni, campi, link nell'area | 8 | nessun oggetto dell'area sopravvive |
| R5 | Sanificazione e riscrittura con GC | 8 | nessun oggetto orfano; nessuna revisione precedente; metadati ripuliti su richiesta |
| R6 | Verifica e test avversari | 8 | suite con testo invisibile, `ActualText`, Form XObject condivisi, aggiornamenti incrementali pregressi: tutti ripuliti |

Decisione da prendere **all'inizio della fase 4**, con uno spike di 3 SP
(compreso nel totale di R1): mupdf.js nel motore (peso del WASM, avvio in Node
dentro il bundle, licenza) contro implementazione in casa sull'interprete di D1.

### 7.7 Fase 5 — OCR modificabile (31 SP, dopo lo Sprint 8)

| # | Storia | SP | Criteri di accettazione |
|---|---|---|---|
| O1 | Struttura dell'OCR come blocchi modificabili | 13 | righe e paragrafi riconosciuti diventano blocchi del modello di D1 |
| O2 | Correzione dello strato invisibile | 5 | la parola corretta si trova con la ricerca; aspetto invariato |
| O3 | «Rendi modificabile» con sfondo ripulito | 8 | opzione esplicita; risultato confrontato a vista su 10 scansioni di prova |
| O4 | Test, lingue, prestazioni | 5 | tempo per pagina annotato; nessuna rete |

### 7.8 Ordine degli sprint

Prerequisito: il visualizzatore di `VIEWER.md` (Sprint 9A/9B), non conteggiato
qui. Numerazione della roadmap unica
([`TRD.md` §11.0](../TRD.md#110-roadmap-unica-comune-a-tutti-i-documenti-di-docs)):
l'editing comincia dallo **Sprint 10**, dopo 9A, 9B e 8. Le fasi 0–5 di §7.2–§7.7
corrispondono agli sprint così: fase 0 → 10–11, fase 1 → 11–14, fase 2 → 15,
fase 3 → 16–19, fase 4 → 20–22, fase 5 → 22–23.

| Sprint | Contenuto | SP |
|---|---|---|
| 10 | ED0.1, ED0.2, ED0.3, ED0.4 | 29 |
| 11 | ED0.5, ED0.6, ED0.7, A1, A3 | 28 |
| 12 | A2, A5, A7, B1, B2 | 29 |
| 13 | A4, A6, B3, B5 | 26 |
| 14 | B4, B6, V.16 (VIEWER §12.3) — **fine MVP** | 26 (21 + 5 di V.16) |
| 15 | C1–C5 — **pagine interattive** | 28 |
| 16 | D0, D1a | 26 |
| 17 | D1b, D1c | 26 |
| 18 | D1d, D1f | 29 |
| 19 | D1e, D2 — **fine modifica contenuto** | 26 |
| 20 | D2b (opz.), R1, R2 | 29 |
| 21 | R3, R4, R5 | 29 |
| 22 | R6 — **fine redazione** —, O1, O2 | 26 |
| 23 | O3, O4 | 13 |

**Totale: 365 SP ≈ 12,2 sprint di capacità, 14 sprint di calendario (10–23)**
con i margini; V.16 (5 SP) è una storia del visualizzatore eseguita qui e non
entra nel totale. MVP minimo, se il tempo è poco: ED0.1–ED0.5, ED0.7, A1, A2, A3, B1
(con Helvetica, quindi non su PDF/A), B2 = **71 SP**.

---

## 8. Test richiesti

### 8.1 Per livello

- **Unitari (vitest, `client/tests/`)**: pila di annullamento e inverse;
  `EditOverlay` con mouse e tastiera; conversioni di `geometry.js`;
  calcolo dei QuadPoints; lisciatura del tratto.
- **Motore (`node --test test/`)**: per ogni tipo di operazione, applica →
  salva → **rileggi con pdf.js in Node** (`getAnnotations`, `getTextContent`)
  e con pdf-lib (struttura: `/AP`, `/F`, `/Rect`, nessun orfano). Firma:
  firma col certificato di prova di `test/fixtures/`, annota in incrementale,
  ricalcola l'impronta del `/ByteRange` (riusa il test 7.3). PDF/A: XMP
  presente e coerente, nessun font non incorporato, niente trasparenza in A‑1.
  Interprete: round trip e oracolo pdf.js sul corpus.
- **End‑to‑end (Playwright, sempre `xvfb-run -a npm run test:e2e`)**: apri un
  PDF, disegna un tratto con il mouse, aggiungi una nota e un testo, annulla
  e ripeti, salva con `PDFIX_*` di automazione già usati per i dialoghi,
  riapri e conta le annotazioni; riordino delle pagine con trascinamento;
  confronto visivo di una pagina disegnata (soglia di tolleranza) per
  evidenziazione e testo aggiunto.
- **Pacchetto**: se si aggiungono font o WASM, `npm run package:linux` in
  locale (smoke rilocato ed e2e isolata su AppImage, deb, rpm e snap), e CI
  per Windows e macOS (job dedicati: esito della run, non dichiarazioni).

### 8.2 Casi obbligatori in ogni fase

Pagina ruotata 90/270°, MediaBox con origine non nulla, documento firmato,
documento certificato, PDF/A‑1b e ‑3b, documento cifrato, documento da 500+
pagine, PDF con xref stream e object stream in ingresso (`optimize` di PDFix
ne produce).

### 8.3 Corpus per la fase 3 e 4

Almeno 40 PDF reali: Word (font incorporati in sottoinsieme), LibreOffice,
Chrome «Stampa in PDF», LaTeX (Type1/CFF), InDesign, scanner con OCR di terzi,
moduli della PA, fatture generate da gestionali. Metriche registrate: percentuale
di blocchi modificabili, percentuale di modifiche senza sostituzione di font,
differenza di testo estratto rispetto a pdf.js. Solo file con licenza che ne
permette l'inclusione nei test (o generati da noi).

---

## 9. Cosa NON è realisticamente raggiungibile rispetto ad Acrobat

Da dire nel README e nell'aiuto, in entrambe le lingue.

1. **Reflow vero fra colonne, cornici e pagine.** Il testo si ricompone dentro
   il paragrafo; non scorre nella colonna successiva né sposta il contenuto
   sottostante. Acrobat stesso lo fa solo in parte.
2. **Glifi assenti dai sottoinsiemi.** Se il font incorporato non contiene una
   lettera e quel font non è installato, si usa un font di ripiego: la parola
   modificata **può apparire diversa**. Acrobat ha lo stesso limite, ma
   dispone di una libreria di font commerciali più ampia.
3. **Font Type3, testo convertito in curve, testo dentro immagini** (senza
   OCR): non modificabile come testo.
4. **Testo senza `ToUnicode` con codifiche personalizzate**: non decodificabile
   in modo affidabile, quindi non modificabile.
5. **Scritture complesse e destra‑sinistra** (arabo, ebraico, indiane, thai):
   niente shaping; aggiunta e modifica limitate a scritture latine, greche e
   cirilliche.
6. **PDF taggati / PDF‑UA**: l'albero di struttura non viene ricostruito dopo
   le modifiche al testo; le annotazioni nuove non vengono taggate. Il
   documento resta leggibile ma l'accessibilità può peggiorare.
7. **Grafica vettoriale punto per punto** (modifica di tracciati, gradienti,
   pattern): al massimo selezione, spostamento ed eliminazione per gruppi.
8. **Azioni e JavaScript**: moduli con calcoli e validazioni, timbri dinamici,
   azioni sui pulsanti — esclusi per scelta di sicurezza.
9. **Funzioni Acrobat fuori dall'editing**: confronto di documenti, preflight
   e correzione PDF/X, esportazione in Word/Excel/PowerPoint, Azioni guidate,
   firma con marca temporale (richiede rete), certificazione con politiche,
   moduli XFA, contenuti 3D e multimediali, separazioni di stampa.
10. **Garanzia legale della redazione.** PDFix rimuove e verifica, ma non può
    certificare: lo si dichiara, e si raccomanda il controllo del risultato.
11. **Modifica senza invalidare le firme.** Qualunque modifica al contenuto di
    un documento firmato rende la firma non più valida per i validatori: è
    una proprietà delle firme, non un limite di PDFix.

---

## 10. Fonti

Gli obiettivi di prodotto vengono da [`../PRD.md`](../PRD.md) (fonte
ufficiale; PRD-90…95), poi `README.md` e `PLAN.md` (§3.2 regole, §4, §5.8,
§12, §13, §14, §15); dove PLAN e codice divergono vale il codice. Codice letto:
`core/` (in particolare `engine.js`, `child.js`, `errors.js`,
`operations/signature.js`, `operations/sign.js`, `pdf/*`), `electron/ipc/*`,
`electron/lib/engine-client.js`, `electron/lib/window.js`,
`electron/lib/web-security.js`, `electron/lib/document-registry.js`,
`electron/lib/operation-access.js`,
`client/src/components/SignaturePlacer.vue`, `client/src/lib/preview.js`,
`package.json`, `LICENSE`. Documenti affini: [`VIEWER.md`](VIEWER.md),
[`../DESIGN-BRIEF.md`](../DESIGN-BRIEF.md) §13.2,
[`../TRD.md`](../TRD.md) §11, [`../BACKEND-SCHEMA.md`](../BACKEND-SCHEMA.md)
§14.2, [`../README.md`](../README.md).

Verifiche in locale: `node_modules/@cantoo/pdf-lib/cjs/api/PDFDocument.d.ts`,
`PDFDocumentOptions.d.ts`, `core/structures/PDFPageLeaf.d.ts`,
`core/PDFContext.d.ts`, `README.md` (fontkit);
`node_modules/pdfjs-dist/legacy/build/pdf.mjs` (editor, `saveDocument`,
`extractPages`) e `pdf.worker.mjs` (`incrementalUpdate`).

Web:

- [mupdf su npm](https://www.npmjs.com/package/mupdf) — doppia licenza AGPL/commerciale
- [MuPDF — licenza](https://mupdf.readthedocs.io/en/1.27.0/license.html)
- [MuPDF — PDFPage.applyRedactions](https://mupdf.readthedocs.io/en/1.27.1/reference/javascript/types/PDFPage.html)
- [MuPDF.js — redazioni](https://mupdfjs.readthedocs.io/en/latest/how-to-guide/annotations/redactions/index.html)
- [EmbedPDF PDFium](https://www.embedpdf.com/docs/pdfium/introduction) e [discussione sul fork non pubblicato](https://discuss.privacyguides.net/t/javascript-pdf-viewer-alternative-to-adobe-acrobat-pdf-viewer/30078.md)
- [harfbuzzjs](https://harfbuzz.github.io/harfbuzzjs), [subset-font](https://npmjs.com/package/subset-font)
- [pdf.js issue #14816 — firma persa salvando da pdf.js](https://www.github.com/mozilla/pdf.js/issues/14816)
- [Salvataggi incrementali e firme](https://libpdf.documenso.com/docs/concepts/incremental-saves)

---

## 11. Manutenzione del documento

Questo studio **va aggiornato a ogni nuova funzionalità** che tocca l'editing,
il visualizzatore su cui poggia, il motore (`core/pdf/document.js`, salvataggio,
`kind` del processo figlio) o le librerie citate (`@cantoo/pdf-lib`,
`pdfjs-dist`, `fontkit`):

- **Quando una storia viene realizzata**: segnarla come fatta in §7, spostare
  il contratto reale (canali `editor:*`, `kind`, schema delle operazioni) in
  `BACKEND-SCHEMA.md` e i requisiti in `TRD.md` (da §11.3 alla sezione
  funzionale), l'interfaccia in `DESIGN-BRIEF.md` §13.2.
- **Aggiornamento di una libreria**: ricontrollare le capacità di §1.1 e le
  scelte di §3; l'esito di ogni spike (orfani di pdf-lib, `annotationStorage`,
  salvataggio incrementale cifrato, mupdf) va scritto qui e in PLAN §18.
- **Nomi condivisi**: canali `editor:*`, strati e API dell'overlay
  (`registerOverlay`, `toPdf`/`toView`, contratto in PLAN §12A.1), numerazione degli sprint (10–23) e
  delle fasi (0–5) devono restare identici in `VIEWER.md`, `DESIGN-BRIEF.md`
  §13, `BACKEND-SCHEMA.md` §14 e `TRD.md` §11; un cambiamento si fa in tutti
  insieme.
- **Requisiti di prodotto**: PRD-90…95 di `PRD.md`; se lo studio e il PRD
  divergono, vale il PRD.
- Aggiornare la riga «Ultimo allineamento al codice» in testa.
