# PRD — Product Requirements Document di PDFix

| Voce | Valore |
|---|---|
| Prodotto | PDFix — «Your Swiss Army knife for PDFs» |
| Versione del prodotto descritta | 1.3.5 (`package.json`, rilascio del 2026-12-07: Sprint 9B del visualizzatore e invito mensile a donare, `CHANGELOG.md` sezione `[1.3.5]`) |
| Data di stesura | 2026-12-06; ultimo allineamento al codice 2026-12-07 |
| Natura del documento | Fonte ufficiale dei requisiti di prodotto. Scritto a posteriori: il prodotto esisteva prima di questo documento |
| Licenza del prodotto | AGPL-3.0-or-later |
| Documenti fratelli | [`TRD.md`](TRD.md) (requisiti tecnici), [`WORKFLOW.md`](WORKFLOW.md), [`DESIGN-BRIEF.md`](DESIGN-BRIEF.md), [`BACKEND-SCHEMA.md`](BACKEND-SCHEMA.md), studi in [`studi/VIEWER.md`](studi/VIEWER.md) e [`studi/EDITING.md`](studi/EDITING.md) |

---

## Indice

0. [Fonti](#0-fonti)
1. [Visione e problema](#1-visione-e-problema)
2. [Posizionamento](#2-posizionamento)
3. [Utenti e personas](#3-utenti-e-personas)
4. [Obiettivi e metriche di successo](#4-obiettivi-e-metriche-di-successo)
5. [Perimetro e non-obiettivi](#5-perimetro-e-non-obiettivi)
6. [Convenzioni dei requisiti](#6-convenzioni-dei-requisiti)
7. [Requisiti di prodotto](#7-requisiti-di-prodotto)
8. [Requisiti trasversali](#8-requisiti-trasversali)
9. [Roadmap](#9-roadmap)
10. [Rischi e ipotesi](#10-rischi-e-ipotesi)
11. [Incongruenze fra le fonti](#11-incongruenze-fra-le-fonti)
12. [Domande aperte per il proprietario del prodotto](#12-domande-aperte-per-il-proprietario-del-prodotto)
13. [Manutenzione del documento](#13-manutenzione-del-documento)

---

## 0. Fonti

Questo documento è la fonte ufficiale dei requisiti di prodotto di PDFix.
È stato scritto il 2026-12-06, a prodotto già esistente, raccogliendo in un
unico posto gli obiettivi che prima i documenti di `docs/` ricavavano dal
README; gli altri documenti lo citano come fonte. Descrive la versione 1.3.5
dichiarata in `package.json`.

| Fonte | Cosa fornisce a questo PRD |
|---|---|
| `README.md` | Promessa all'utente, elenco delle funzioni, limiti dichiarati, installazione, preferenze, privacy |
| `CHANGELOG.md` | Storia dei rilasci da 0.9.0 a 1.3.4, decisioni di prodotto (firma PAdES nascosta, gruppi di comandi, installer Windows e `.rpm`) |
| `PLAN.md` §1, §13, §14, §15, §18 | Stato, Definition of done, ordine degli sprint, rischi, avanzamento. Documento interno escluso dal versionamento |
| `core/catalog.js` | Elenco reale delle operazioni: **28 descrittori**, **26 visibili** in sei gruppi, `sign` e `diagnostics` nascosti (verificato caricando il modulo) |
| `docs/TRD.md` | ID dei requisiti tecnici (`TR-…`) per la tracciabilità, roadmap unica (§11.0), limiti noti |
| `docs/WORKFLOW.md` | Flusso utente in sei passi, distribuzione e certificazione |
| `docs/DESIGN-BRIEF.md` | Principi, profili d'utente (§3), token di design, accessibilità, debiti e proposte (§14) |
| `docs/BACKEND-SCHEMA.md` | Preferenze e loro limiti, posizione dei dati su disco |
| `docs/studi/VIEWER.md` | Requisiti `RV-1`…`RV-16` e storie degli Sprint 9A e 9B del visualizzatore |
| `docs/studi/EDITING.md` | Fasi 0–5 dell'editing, stime, limiti rispetto ad Acrobat |

Dove le fonti divergono vale il codice, come nel TRD. Le divergenze trovate
sono elencate in §11.

---

## 1. Visione e problema

**Visione.** Chi lavora con i PDF sul proprio computer ha uno strumento unico
per le operazioni di tutti i giorni (unire, dividere, ruotare, numerare,
marchiare, compilare, proteggere, archiviare) che funziona senza rete, senza
account e senza installare altro.

**Problema.** Per queste operazioni oggi si sceglie fra:

- servizi web gratuiti, che richiedono di caricare il documento su un server
  altrui: inaccettabile per contratti, fatture, documenti sanitari o legali;
- programmi commerciali completi, costosi e spesso legati a un abbonamento e a
  un account;
- strumenti da riga di comando, potenti ma inaccessibili alla maggior parte
  degli utenti, o una costellazione di piccoli programmi diversi per ogni
  operazione.

**Risposta di PDFix.** Un'applicazione desktop con un solo flusso
(carica → ordina → scegli un comando → imposta → salva), che esegue ogni
operazione in locale e dichiara apertamente cosa non fa.

---

## 2. Posizionamento

| Pilastro | Cosa significa per l'utente | Dove è garantito |
|---|---|---|
| **Privacy totale** | Nessun file lascia il computer; nessuna telemetria; l'unico dato salvato sono le preferenze | README «Privacy», TR-NF-OFF-01, TR-NF-PRIV-01 |
| **Offline** | Funziona identico senza connessione; nessuna risorsa scaricata a runtime | TR-NF-OFF-01…04 |
| **Nessun account** | Si installa, si apre, si usa | README |
| **Nessun runtime da installare** | Niente Java, Python, Ghostscript o librerie di sistema | TR-NF-RUN-01…03 |
| **Gratuito** | Tutte le funzioni per tutti; la donazione è facoltativa e non sblocca nulla | README, CHANGELOG 1.0.2 |
| **Software libero** | AGPL-3.0-or-later: il codice è ispezionabile, la promessa di privacy è verificabile | `LICENSE`, `package.json` |
| **Onestà sui limiti** | L'interfaccia non promette ciò che non fa (ritaglio ≠ censura, immagine della firma ≠ firma digitale, password persa = documento perso) | README, DESIGN-BRIEF §2.1 principio 5 |

**Rispetto alle alternative.** PDFix non compete con Acrobat Pro
sull'editing né con le suite documentali sull'integrazione: compete con i
servizi web gratuiti sulla privacy e con gli strumenti da riga di comando
sull'usabilità.

---

## 3. Utenti e personas

Le personas derivano dai profili di [`DESIGN-BRIEF.md` §3](DESIGN-BRIEF.md#3-utenti-e-contesti-duso).
Contesto comune: postazione da scrivania, sessioni brevi e ripetute, file
presi dal gestore file o dalla finestra di apertura, italiano o inglese.

| ID | Persona | Compiti tipici | Cosa si aspetta | Requisiti più rilevanti |
|---|---|---|---|---|
| **P1** | **Utente d'ufficio** (impiegato, professionista, studente) | Unire scansioni, estrarre o ruotare pagine, numerare, ridurre il peso di un file da spedire | Riuscire al primo tentativo senza leggere istruzioni; etichette in linguaggio comune | PRD-01…06, PRD-10, PRD-12, PRD-15, PRD-20…22, PRD-43 |
| **P2** | **Ufficio legale o amministrativo** | Numerazione Bates di un fascicolo, PDF/A per l'archiviazione, fattura con XML allegato, moduli | Precisione, esito con percorso e numero di pagine, formati che gli archivi accettano | PRD-07, PRD-11, PRD-44, PRD-45, PRD-50…53 |
| **P3** | **Chi tratta documenti riservati** (sanità, risorse umane, studi professionali) | Proteggere con password, togliere la protezione, apporre l'immagine della firma | Garanzia che nulla esca dal computer; avvertenze chiare sui rischi | PRD-42, PRD-60, PRD-61, PRD-101, PRD-103, PRD-117 |
| **P4** | **Utente con schermo piccolo o ad alta densità** (portatile da 11", monitor 4K) | Qualunque compito di P1–P3 | Interfaccia usabile da 800×600 al 4K, testo leggibile | PRD-107 |
| **P5** | **Utente da tastiera o con tecnologie assistive** | Qualunque compito di P1–P3 | Completare il flusso senza mouse; stato annunciato dallo screen reader | PRD-108…111 |

P4 e P5 non sono un pubblico separato: sono condizioni d'uso che si
sovrappongono alle prime tre. Per P5 il flusso base è completo da tastiera
dalla revisione del 2026-12-06 (DESIGN-BRIEF §8).

---

## 4. Obiettivi e metriche di successo

PDFix non raccoglie telemetria e non deve farlo (PRD-101). Ogni metrica è
quindi misurabile **senza dati d'uso**: dai test, dalla CI, dai pacchetti
prodotti o da segnali esterni volontari. I valori «obiettivo» marcati
*proposto* sono una proposta di questo documento e vanno confermati
(domanda Q10).

| ID | Obiettivo | Metrica | Oggi (1.3.5) | Obiettivo | Come si misura |
|---|---|---|---|---|---|
| OB-1 | La privacy è garantita, non solo promessa | Richieste di rete in uscita durante l'intera suite e2e | 0 per costruzione, nessun test dedicato | 0, verificato da un test | Intercettazione delle richieste della sessione Playwright (proposta in VIEWER §13.3, voce «offline») |
| OB-2 | Ogni comando visibile funziona davvero | Comandi visibili coperti da un e2e che passa dall'interfaccia | 26/26 (e2e guidati dal catalogo, CHANGELOG 1.2.0) | 26/26 e ogni comando nuovo | `e2e/actionbar.spec.js`, `e2e/operations.spec.js` |
| OB-3 | Nessuna regressione al rilascio | Suite `test:unit`, `test:core`, `test:e2e` verdi su Linux, Windows, macOS prima del tag | Sì (workflow `CI` e `Release`) | Sempre | Esito dei job CI |
| OB-4 | Ogni pacchetto distribuito è certificato | Artefatti dichiarati con certificazione superata / artefatti dichiarati | 100 % dalla revisione del 2026-12-06: Linux AppImage, deb, rpm, snap con `package:linux` (formato, runtime rilocati in `bwrap`, e2e isolata); Windows installer NSIS e portabile, macOS dmg e zip nel workflow Release (WORKFLOW §2.7, §2.8) | 100 %, sull'artefatto finale | `npm run package:linux`, job «Pacchetti Windows» e «Pacchetti macOS» |
| OB-5 | L'app è davvero bilingue | Chiavi dell'interfaccia presenti in it **e** en | 330/330 (parità verificata da test) | 100 % | `client/tests/i18n.test.js` |
| OB-6 | L'app è davvero bilingue anche negli errori | Codici d'errore del motore tradotti in inglese | 55/55 (`core/errors.js`, chiavi `errors.<codice>`); restano nel testo originale solo gli errori senza codice delle librerie (`internal`) | 100 % | `client/tests/errors.test.js` |
| OB-7 | Accessibilità di base | Debiti di design di priorità A aperti (DESIGN-BRIEF §14.1) | 0: D6, D9, D10, D16, D17, D19, D23 chiusi nella revisione del 2026-12-06 | 0 prima del visualizzatore | Revisione del DESIGN-BRIEF; test e2e da tastiera |
| OB-8 | Contrasto leggibile | Coppie testo/sfondo sotto WCAG AA in uno dei due temi | 0 con i token semantici di `client/src/style.css` (DESIGN-BRIEF §8.5) | 0 | Tabella dei rapporti in DESIGN-BRIEF §8.5, da automatizzare |
| OB-9 | Pacchetto contenuto | Dimensione dell'AppImage e del `.deb` | ~123 MB e ~88 MB (VIEWER §11) | Visualizzatore ≤ +2 MB (VIEWER §11); soglia per l'OCR da decidere (Q6) | Misura prima/dopo annotata nel CHANGELOG |
| OB-10 | Flusso base senza istruzioni | Interazioni per unire due PDF: aggiungi file → «Unisci PDF» → salva | 3 passi, nessuna finestra di parametri | Nessun aumento | e2e esistente su `merge` |
| OB-11 | Visualizzatore utilizzabile su documenti grandi | Tempo alla prima pagina su un PDF di 2000 pagine | ≈ 1,1 s alla prima apertura (carica anche pdf.js), ≈ 0,4–0,7 s alle successive (2026-12-07, VIEWER §20.1) | < 3 s (VIEWER V.11) | `e2e/viewer-integration.spec.js`, soglia 3 s (6 s in CI) |
| OB-12 | Editing affidabile su file reali (futuro) | Pagine del corpus su cui il testo estratto coincide con pdf.js | — | ≥ 95 % su ≥ 40 PDF di 8 produttori (EDITING D1b, D1f) | Corpus della fase 3 |
| OB-13 | Redazione senza fughe (futuro) | Termini redatti ritrovabili nel file prodotto | — | 0 sull'intera suite avversaria (EDITING R6) | Verifica automatica post-redazione |
| OB-14 | Adozione (segnale esterno) | Download per rilascio dalla pagina GitHub Releases | Non rilevato | Da decidere (Q10) | Contatori pubblici di GitHub, senza codice nell'app |

---

## 5. Perimetro e non-obiettivi

### 5.1 Dentro il perimetro

- Operazioni puntuali su file PDF e immagini JPG/PNG, eseguite in locale:
  le 26 operazioni visibili del catalogo (§7).
- Preferenze persistenti, interfaccia in italiano e inglese, tema chiaro e
  scuro, zoom.
- Distribuzione per Windows, macOS e Linux con pacchetti certificati (§8.4).
- In roadmap: OCR (Sprint 8), visualizzatore (Sprint 9A e 9B), editing a fasi
  (Sprint 10–23) (§9).

### 5.2 Non-obiettivi espliciti

Ogni voce è una scelta di prodotto, non una dimenticanza. Le prime cinque
vanno dette all'utente nel punto in cui potrebbe sbagliarsi.

| # | Non-obiettivo | Perché | Dove è dichiarato |
|---|---|---|---|
| N1 | **«Ritaglia margini» non è una redazione.** Il contenuto fuori dall'area visibile resta nel file ed è estraibile | Il ritaglio sposta il CropBox, non toglie contenuto. La redazione vera è un'altra funzione (EDITING fase 4) | README, descrizione dell'operazione, TR-FUN-PAG-04 |
| N2 | **La firma su foglio non è una firma digitale.** È l'immagine della firma autografa e non prova nulla crittograficamente | Firma PAdES con certificato esiste nel motore ma è nascosta (PRD-62) | README, TR-FUN-CNT-03 |
| N3 | **Nessun recupero di password.** Un documento protetto con una password dimenticata è perso | AES-256, PDFix non conserva nulla | README |
| N4 | **I permessi di «Proteggi con password» non sono barriere.** Un lettore può ignorarli | Sono dichiarazioni previste dallo standard PDF | TR-FUN-SEC-01 |
| N5 | **La conversione PDF/A non ripara il documento.** Font non incorporati nell'originale restano non incorporati | PDFix scrive ciò che lo standard chiede al documento, non riscrive font e immagini | README «A note on PDF/A» |
| N6 | Nessuna funzione che richieda rete: cloud, sincronizzazione, account, aggiornamenti automatici, marca temporale (TSA), telemetria | Promessa fondante (§2) | TRD §1.3, TR-NF-OFF-01 |
| N7 | Nessuna esecuzione di JavaScript contenuto nei PDF; moduli XFA rifiutati | Sicurezza | TR-FUN-MOD-04, VIEWER §3.2 |
| N8 | Nessuna convalida formale PDF/A (tipo veraPDF) dentro l'app | Fuori perimetro attuale | — |
| N9 | Visualizzatore (quando arriverà): niente stampa, niente verifica delle firme digitali, niente apertura di file fuori dall'elenco, niente visualizzazione di JPG/PNG | VIEWER §3.2 | VIEWER §3.2 |
| N10 | Editing (quando arriverà): niente parità con Acrobat sul testo (reflow fra colonne, scritture complesse, Type3), PDF taggati non ricostruiti, nessuna esportazione verso Office, nessun preflight, nessun confronto di documenti | EDITING §9 | EDITING §9 |
| N11 | Nessuna garanzia legale della redazione: PDFix rimuove e verifica, non certifica | EDITING §9 punto 10 | EDITING §9 |
| N12 | Versioni web o mobile | Nessun documento le prevede; contraddirebbero N6 | — |

---

## 6. Convenzioni dei requisiti

- **ID**: `PRD-NN` per i requisiti funzionali (§7), `PRD-1NN` per i trasversali
  (§8). Gli intervalli seguono i gruppi della pulsantiera. Un ID non si
  rinumera e non si riusa: un requisito eliminato resta con stato «ritirato».
- **Priorità MoSCoW**, riferita all'identità del prodotto, non all'urgenza:
  **M** Must (senza, PDFix non mantiene la sua promessa), **S** Should
  (atteso dalle personas), **C** Could (utile, rinunciabile), **W** Won't
  (escluso in questo orizzonte).
- **Stato**:
  - **fatto** — disponibile nella 1.3.4 (o in una versione successiva, voci
    `[Unreleased]` di `CHANGELOG.md`) e coperto da test;
  - **pianificato** — ha storie e stime in `PLAN.md` o nella roadmap unica
    del TRD (§11.0) ed è parte dell'ordine di esecuzione;
  - **studio** — analizzato o proposto in un documento (studio, brief,
    TRD), senza decisione di esecuzione o con decisione da confermare.
- **Tracciabilità**: colonna «TRD» con gli ID tecnici; per le funzioni future
  anche i codici degli studi (`RV-n`, storie `V.n`, `ED0.n`, `A1`…).

---

## 7. Requisiti di prodotto

### 7.1 Flusso comune

| ID | Requisito (dal punto di vista dell'utente) | MoSCoW | Stato | TRD |
|---|---|---|---|---|
| PRD-01 | Posso aggiungere PDF, JPG e PNG con un clic sull'area di caricamento (anche da tastiera), trascinandoli o con `Ctrl/Cmd+O`. I doppioni vengono ignorati; un file che non è davvero un PDF o un'immagine viene rifiutato con un messaggio, anche se ha l'estensione giusta. | M | fatto | TR-FUN-INF-01, TR-FUN-INF-02, TR-IPC-01, TR-IPC-02 |
| PRD-02 | Posso riordinare i file trascinandoli dalla maniglia o da tastiera (frecce sulla maniglia, `Alt`+frecce dalla riga), toglierne uno o svuotare l'elenco. | M | fatto | TR-FUN-INF-01 |
| PRD-03 | Vedo i comandi divisi in sei gruppi (Documento, Pagine, Impaginazione, Contenuto, Moduli, Sicurezza). I comandi che non si applicano ai file caricati restano visibili ma disattivati, con il motivo. | M | fatto | TR-FUN-INF-03, TR-ARCH-01, TRD §4.2 |
| PRD-04 | Se un comando ha opzioni, me le chiede in una finestra prima di eseguire; `Esc` chiude senza fare nulla. Valori fuori scala vengono rifiutati con una spiegazione. | M | fatto | TR-ENG-02, TR-ENG-03, TR-NF-A11Y-01 |
| PRD-05 | Scelgo dove salvare con la finestra di sistema (una cartella per i comandi che producono più file). Se annullo non viene scritto nulla e non compare alcun errore. | M | fatto | TR-ENG-04, TR-ARCH-05 |
| PRD-06 | A fine lavoro leggo quante pagine ho ottenuto e quanto pesa il file; in caso di errore leggo cosa è successo e cosa posso fare, nella lingua dell'interfaccia. Durante i lavori lunghi vedo l'avanzamento. | M | fatto | TR-ENG-05, TR-ENG-06, TR-ENG-07, TR-IPC-07, TR-DOD-06 |
| PRD-07 | Con un interruttore PDF/A ottengo file d'archivio dalle operazioni che lo supportano (oggi «Unisci PDF»); le altre lo ignorano; i comandi che producono sempre PDF/A sono contrassegnati. | S | fatto | TR-FUN-INF-04 |
| PRD-08 | Un lavoro che fallisce, esaurisce la memoria o supera il tempo massimo non chiude né blocca l'applicazione. | M | fatto | TR-ARCH-03, TR-NF-PERF-02, TR-NF-PERF-03, TR-NF-PERF-04 |
| PRD-09 | Dal messaggio di esito posso aprire il file prodotto o mostrarlo nella cartella. | S | fatto (2026-12-07, Sprint 9B V.12) | TR-FUT-VIEW-14, TR-IPC-19; DESIGN-BRIEF D18 (chiuso), §6.10; VIEWER V.12 |

### 7.2 Documento

| ID | Requisito | MoSCoW | Stato | TRD |
|---|---|---|---|---|
| PRD-10 | **Unisci PDF**: unisco due o più PDF nell'ordine dell'elenco, anche direttamente in PDF/A-1b. | M | fatto | TR-FUN-DOC-01 |
| PRD-11 | **Converti in PDF/A**: ottengo un PDF/A-1b con tutto ciò che lo standard chiede al documento (intestazione, identificativo, profilo colore sRGB, metadati XMP). Limite N5. | M | fatto | TR-FUN-DOC-02 |
| PRD-12 | **Dividi PDF**: un file per pagina o per intervallo, in una cartella a scelta. | M | fatto | TR-FUN-DOC-03 |
| PRD-13 | **Immagini in PDF**: JPG e PNG diventano un documento, una immagine per pagina, a dimensione originale o adattate ad A4. | S | fatto | TR-FUN-DOC-04 |
| PRD-14 | **Dividi per segnalibro**: un file per ogni segnalibro di primo livello, chiamato come il segnalibro. | C | fatto | TR-FUN-DOC-05 |
| PRD-15 | **Ottimizza PDF**: rendo il file più piccolo senza toccare le pagine, togliendo a scelta i metadati. | S | fatto | TR-FUN-DOC-06 |

### 7.3 Pagine

| ID | Requisito | MoSCoW | Stato | TRD |
|---|---|---|---|---|
| PRD-20 | **Estrai pagine**: tengo solo le pagine indicate (`1-3,7`), nell'ordine in cui le scrivo. | M | fatto | TR-FUN-PAG-01, TR-FUN-PAG-02 |
| PRD-21 | **Elimina pagine**: tolgo le pagine indicate e tengo le altre. | M | fatto | TR-FUN-PAG-01, TR-FUN-PAG-02 |
| PRD-22 | **Ruota pagine**: giro le pagine scelte di 90°, 180° o 270° rispetto alla posizione attuale. | M | fatto | TR-FUN-PAG-02 |
| PRD-23 | **Uniforma formato**: porto pagine di misure diverse ad A3, A4, A5, Letter o al formato della prima pagina, senza deformarle. | S | fatto | TR-FUN-PAG-03 |
| PRD-24 | **Ritaglia margini**: restringo l'area visibile delle pagine scelte; l'interfaccia dice che non è una censura (N1). | C | fatto | TR-FUN-PAG-04 |

### 7.4 Impaginazione

| ID | Requisito | MoSCoW | Stato | TRD |
|---|---|---|---|---|
| PRD-30 | **Più pagine per foglio**: due o quattro pagine per foglio, con margine e cornice facoltativa, anche con pagine ruotate. | S | fatto | TR-FUN-IMP-01, TR-ENG-09 |
| PRD-31 | **Libretto**: imposizione a sella da stampare fronte-retro sul lato corto e piegare, con le facciate bianche aggiunte quando servono. | C | fatto | TR-FUN-IMP-02 |

### 7.5 Contenuto

| ID | Requisito | MoSCoW | Stato | TRD |
|---|---|---|---|---|
| PRD-40 | **Filigrana**: testo in diagonale su ogni pagina, con dimensione, opacità e angolo. Caratteri fuori dall'alfabeto latino esteso sono rifiutati con un messaggio. | S | fatto | TR-FUN-CNT-01, TR-ENG-11 |
| PRD-41 | **Filigrana con immagine**: logo o timbro PNG/JPG sulle pagine scelte, con posizione, larghezza e opacità. | S | fatto | TR-FUN-CNT-02 |
| PRD-42 | **Firma su foglio**: colloco l'immagine della mia firma trascinandola sull'anteprima reale della pagina, la ridimensiono (anche con `+`/`−` o `Alt`+frecce), la sposto con le frecce, scelgo la pagina. Quello che vedo è quello che il documento riceve. Anteprima per documenti fino a 100 MB. Limite N2. | S | fatto | TR-FUN-CNT-03, TR-NF-PERF-05 |
| PRD-43 | **Numera pagine**: numeri in sei posizioni, anche nella forma «3 / 12». | S | fatto | TR-FUN-CNT-04 |
| PRD-44 | **Numerazione Bates**: numero un fascicolo di più documenti con una sequenza continua, con prefisso, suffisso e cifre fisse. | S | fatto | TR-FUN-CNT-05 |
| PRD-45 | **Allega un file**: incorporo un file qualunque (per esempio l'XML di una fattura) e ottengo un PDF/A-3b. | S | fatto | TR-FUN-CNT-06 |
| PRD-46 | **Crea segnalibri**: costruisco l'indice navigabile da un elenco di pagine e titoli. | C | fatto | TR-FUN-CNT-07 |
| PRD-47 | **Modifica metadati**: imposto titolo, autore, oggetto e parole chiave. | S | fatto | TR-FUN-CNT-08 |

### 7.6 Moduli

| ID | Requisito | MoSCoW | Stato | TRD |
|---|---|---|---|---|
| PRD-50 | **Leggi i campi del modulo**: salvo l'elenco dei campi compilabili in un file JSON. | C | fatto | TR-FUN-MOD-01 |
| PRD-51 | **Compila il modulo**: la finestra mi chiede un valore per ogni campo che il documento ha davvero. | S | fatto | TR-FUN-MOD-02, TR-ENG-10 |
| PRD-52 | **Blocca il modulo**: i campi compilati diventano contenuto fisso, con lo stesso aspetto. | S | fatto | TR-FUN-MOD-03 |
| PRD-53 | Un modulo XFA viene rifiutato con un messaggio chiaro invece di produrre un file rotto. | M | fatto | TR-FUN-MOD-04 |

### 7.7 Sicurezza

| ID | Requisito | MoSCoW | Stato | TRD |
|---|---|---|---|---|
| PRD-60 | **Proteggi con password**: cifratura AES-256, password di apertura e del proprietario, permessi separati per stampa, copia, modifica, annotazioni, compilazione. Le password non compaiono mai in messaggi o log. Limiti N3, N4. | S | fatto | TR-FUN-SEC-01, TR-FUN-SEC-04, TR-FUN-SEC-05 |
| PRD-61 | **Togli la protezione**: con la password giusta ottengo una copia libera; con quella sbagliata un messaggio e nessun file. | S | fatto | TR-FUN-SEC-02 |
| PRD-62 | **Firma digitalmente**: firma PAdES con il mio certificato PKCS#12, senza marca temporale. Il motore esiste ed è verificato dai test, ma il comando è nascosto dalla 1.3.0 perché l'interfaccia non spiega ancora cosa serve e cosa garantisce; dalla revisione del 2026-12-06 il processo principale rifiuta anche le richieste dirette (`pdf:run`). | C | studio | TR-FUN-SEC-03; decisione in Q2 |

### 7.8 Applicazione

| ID | Requisito | MoSCoW | Stato | TRD |
|---|---|---|---|---|
| PRD-70 | Ritrovo le mie preferenze fra una sessione e l'altra: lingua, tema, zoom, limite di memoria, tempo massimo, PDF/A predefinito, ultima cartella. | M | fatto | TR-FUN-INF-05 |
| PRD-71 | Posso spegnere i comandi che non uso: spariscono dalla pulsantiera. | S | fatto | TR-FUN-INF-06 |
| PRD-72 | Per documenti molto grandi posso alzare il limite di memoria e il tempo massimo, e misurare il limite davvero applicato. | S | fatto | TR-NF-PERF-01, TR-NF-PERF-02, TR-FUN-INF-07 |
| PRD-73 | Dalla finestra informazioni vedo versione, autore e licenza; «Segnala un bug» apre la mia posta con oggetto e dettagli già compilati; «Donazioni» apre la pagina nel browser. | S | fatto | TR-FUN-INF-08 |
| PRD-74 | Tutti i comandi sono nell'interfaccia, con scorciatoie da tastiera uguali su tutti i sistemi (aggiungi file, svuota elenco, preferenze, zoom); su Windows e Linux la barra dei menu resta nascosta. | S | fatto | TR-FUN-INF-09 |
| PRD-75 | All'avvio vedo subito che l'app si sta preparando, nel tema e nella lingua che ho scelto e senza lampi di colore; aprirla una seconda volta riporta in primo piano la finestra esistente. | C | fatto | TR-ARCH-10, TR-ARCH-11 |

### 7.9 OCR e testo ricercabile — Sprint 8

| ID | Requisito | MoSCoW | Stato | TRD |
|---|---|---|---|---|
| PRD-80 | Da un'immagine JPG/PNG con testo stampato ottengo un PDF in cui il testo si può cercare e copiare. | S | pianificato | TR-FUT-OCR-01; PLAN §12 storia 8.1 |
| PRD-81 | Un PDF scansionato diventa ricercabile senza cambiare aspetto. | S | pianificato | TR-FUT-OCR-02, TR-FUT-OCR-03; storie 8.2, 8.3 |
| PRD-82 | L'OCR funziona senza rete, in italiano e inglese, su tutte e tre le piattaforme. | M (se l'OCR esiste) | pianificato | TR-FUT-OCR-04, TR-FUT-OCR-05; storie 8.4, 8.5 |

### 7.10 Visualizzatore — Sprint 9A e 9B

| ID | Requisito | MoSCoW | Stato | TRD / studio |
|---|---|---|---|---|
| PRD-85 | Apro un PDF dell'elenco in un visualizzatore interno (pulsante «Visualizza», doppio clic o `Invio` sulla riga) e lo leggo: scorrimento, salto a pagina, zoom e adattamento (anche `Ctrl`+rotellina e `Ctrl/Cmd+=`/`−`/`0`, che col visualizzatore aperto agiscono sul documento), rotazione solo della vista, selezione e copia del testo, link interni. Tutto offline, anche per scansioni JBIG2 e testi CJK. Un file danneggiato o protetto mostra un messaggio chiaro nella mia lingua; posso spegnere il visualizzatore nelle preferenze. | S | fatto (2026-12-06, Sprint 9A) | TR-FUT-VIEW-01…08, TR-IPC-18; RV-1, RV-2, RV-4, RV-5, RV-8, RV-9, RV-12, RV-13, RV-16; V.0–V.6 (9A) |
| PRD-86 | Nel visualizzatore apro documenti protetti, uso miniature, indice e ricerca, e leggo documenti da centinaia di MB senza bloccare l'app. | C | fatto (2026-12-07, Sprint 9B V.7–V.11: password, miniature, indice, ricerca, documenti di 2000 pagine con prima pagina entro 3 s e memoria stabile; in più le etichette di pagina) | RV-3, RV-6, RV-7, RV-10, RV-11; V.7–V.11 (9B); TR-FUT-VIEW-09…13, TR-FUT-VIEW-16 |
| PRD-87 | Dopo un'operazione apro il risultato nel visualizzatore e lo confronto con l'originale. | S | fatto (2026-12-07, Sprint 9B V.12–V.13: «Apri» e «Confronta» nel banner; confronto affiancato con scorrimento e zoom sincronizzabili, a schede sulle finestre strette, solo per le operazioni da un PDF a un PDF) | TR-FUT-VIEW-14, TR-FUT-VIEW-15; V.12, V.13 |
| PRD-88 | Un link esterno dentro un PDF si apre solo nel browser e solo se è `http(s)` o `mailto`; un documento non può far navigare o eseguire codice nell'app. Le fondamenta (Content-Security-Policy, blocco della navigazione, registro dei documenti) esistono dalla revisione del 2026-12-06; il clic su un link esterno del visualizzatore chiede conferma con l'URL completo (V.3–V.4, verificato in e2e). | M (se il visualizzatore esiste) | fatto (2026-12-06) | TR-NF-SECU-05, TR-NF-SECU-07; RV-8; V.3 |

### 7.11 Editing — fasi 0–5

| ID | Requisito | MoSCoW | Stato | TRD / studio |
|---|---|---|---|---|
| PRD-90 | Annoto e aggiungo contenuti: note, evidenziazioni, disegno, forme, timbri, caselle di testo, testo e immagini nuovi, firma a mano riusabile, campi modulo, link. Ogni modifica si annulla e si ripete; chiudere con modifiche non salvate chiede conferma. | C | studio | TR-FUT-EDIT-01; EDITING fasi 0 e 1 (ED0.1–ED0.7, A1–A7, B1–B6) |
| PRD-91 | Riorganizzo le pagine in modo interattivo dalle miniature: ruoto, elimino, estraggo, duplico, inserisco, ritaglio; segnalibri e link restano coerenti. | C | studio | EDITING fase 2 (C1–C5) |
| PRD-92 | Modifico testo e immagini già presenti; prima di modificare vedo se un blocco è modificabile e con quale font. | C | studio | EDITING fase 3 (D0–D2b) |
| PRD-93 | Redigo davvero: il contenuto marcato viene tolto dal file (testo, immagini, grafica, metadati) e PDFix verifica che non sia più ritrovabile. | C | studio | EDITING fase 4 (R1–R6) |
| PRD-94 | Correggo il testo riconosciuto dall'OCR e, a scelta, rendo modificabile una scansione. | W (in questo orizzonte) | studio | EDITING fase 5 (O1–O4); richiede Sprint 8 |
| PRD-95 | Modificare un documento firmato o PDF/A non ne falsifica lo stato: l'app avvisa prima, rifiuta dove la firma lo vieta, toglie la dichiarazione PDF/A se non più vera. | M (se l'editing esiste) | studio | EDITING §4.6, ED0.5 |

---

## 8. Requisiti trasversali

### 8.1 Privacy e funzionamento locale

| ID | Requisito | MoSCoW | Stato | TRD |
|---|---|---|---|---|
| PRD-101 | Nessuna connessione di rete, nessuna telemetria, nessun account. Si esce verso l'esterno solo su mia azione esplicita (posta per il bug, pagina donazioni, link). | M | fatto | TR-NF-OFF-01…04, TR-DOD-10 |
| PRD-102 | Installata l'app, non devo installare nient'altro. | M | fatto | TR-NF-RUN-01…03 |
| PRD-103 | L'unico dato che l'app conserva sono le mie preferenze, in un file JSON nel profilo utente. | M | fatto | TR-NF-PRIV-01, TR-NF-PRIV-02 |
| PRD-104 | Tutto è gratuito; la donazione non sblocca nulla. | M | fatto | TR-FUN-INF-08 |
| PRD-118 | **Invito mensile a donare, non disattivabile.** Alla prima accensione di ogni mese nuovo (mai al primo avvio dopo l'installazione, al massimo una volta al mese, nulla se l'orologio torna indietro), a finestra pronta dopo lo splash, PDFix mostra un invito in prima persona di Lorenzo: valori del progetto, numero di funzioni e tre sistemi presi dal codice, confronto sobrio con gli abbonamenti degli editor commerciali, riga «in arrivo», elaborazioni riuscite del mese concluso (contatore solo locale), importi 5/10 (suggerito)/25/50 € con il loro effetto e «Altro importo» verso PayPal, ringraziamento dopo il clic. «Non ora», ✕ ed Esc lo chiudono; non copre altri dialoghi, il visualizzatore o un'elaborazione. Nessuna funzione limitata, nessun dato fuori dal computer, nessun contenuto remoto, niente urgenza né senso di colpa. Fatto il 2026-12-07. | S | fatto | TR-IPC-12, TR-NF-PRIV-03; DESIGN-BRIEF §6.14; studi/DONAZIONI.md |

### 8.2 Lingue

| ID | Requisito | MoSCoW | Stato | TRD |
|---|---|---|---|---|
| PRD-105 | Interfaccia, finestre di sistema e menu in italiano e inglese; cambio lingua dalla barra del titolo o dalle preferenze, ricordato fra le sessioni. | M | fatto | TR-NF-I18N-01…05 |
| PRD-106 | Anche i messaggi d'errore delle elaborazioni, i motivi dei comandi disattivati e la schermata d'avvio sono nella lingua scelta. Fatto nella revisione del 2026-12-06: il motore risponde con un codice stabile tradotto dall'interfaccia; restano nel testo originale solo gli errori imprevisti delle librerie. | S | fatto | TR-NF-I18N-06 |

### 8.3 Aspetto e accessibilità

| ID | Requisito | MoSCoW | Stato | TRD |
|---|---|---|---|---|
| PRD-107 | Tema chiaro, scuro o di sistema; finestra usabile da 800×600 al 4K; zoom dell'interfaccia dal 10 % al 150 %. | M | fatto | TR-NF-UI-01…03 |
| PRD-108 | Completo il flusso base da tastiera: caricare, riordinare, scegliere il comando, impostare, collocare la firma, leggere l'esito. Fatto nella revisione del 2026-12-06. | S | fatto | TR-NF-A11Y-01, TR-NF-A11Y-02; DESIGN-BRIEF D9, D10, D16, P3, P8 |
| PRD-109 | Testi e controlli leggibili con contrasto almeno WCAG AA in entrambi i temi. Fatto nella revisione del 2026-12-06 (token semantici, DESIGN-BRIEF §8.5). | S | fatto | TR-NF-A11Y-04; DESIGN-BRIEF D6, D23, D26, P4–P6 |
| PRD-110 | Con «riduci movimento» attivo nel sistema l'app non anima (interfaccia e schermata d'avvio). | S | fatto | TR-NF-A11Y-03; DESIGN-BRIEF D8, P7 |
| PRD-111 | Uno screen reader annuncia finestre di dialogo, avanzamento ed esito; il focus è sempre visibile e resta dentro la finestra di dialogo aperta. | S | fatto | TR-NF-A11Y-02; DESIGN-BRIEF D13, D17, D19, P3, P9 |

### 8.4 Piattaforme e distribuzione

Formati reali (`package.json` → `build`), dalla revisione del 2026-12-06:

| Sistema | Artefatto | Architetture | Note |
|---|---|---|---|
| Windows | Installer NSIS `pdfix_vX.Y.Z_x64_setup.exe` e portabile `pdfix_vX.Y.Z_x64_portable.exe` | x64 | Installer per l'utente corrente, senza privilegi di amministratore, cartella a scelta, collegamenti nel menu Start e sul desktop; il portabile non installa nulla. Non firmati |
| macOS | `.dmg` e `.zip` | x64 e arm64 | Non firmato (`identity: null`) |
| Linux | AppImage, `.deb`, `.rpm`, `.snap` | x64 | Snap installato con `--dangerous`, non pubblicato su store |

| ID | Requisito | MoSCoW | Stato | TRD |
|---|---|---|---|---|
| PRD-112 | PDFix si installa e funziona su Windows x64, macOS (Intel e Apple Silicon) e Linux x64 con i formati della tabella. | M | fatto | TRD §7.1, TR-PKG-04 |
| PRD-113 | Ogni pacchetto pubblicato ha superato la sua certificazione sull'artefatto finale: Linux in locale e in CI (`package:linux`), Windows e macOS nei job CI (installer installato e disinstallato, portabile rilocato, `.app` estratta dal `.dmg`). Costruire i pacchetti non cambia la versione. | M | fatto | TR-PKG-05…07, TR-PKG-11…13 |
| PRD-114 | Su Linux trovo anche un `.rpm`; su Windows anche un installer. Fatto nella revisione del 2026-12-06 (era Q3). | C | fatto | TR-PKG-10; WORKFLOW §2.8 |
| PRD-115 | All'apertura il sistema non mi avvisa che l'app proviene da uno sviluppatore non identificato. | C | studio | TR-RISK-08 |

### 8.5 Onestà sui limiti

| ID | Requisito | MoSCoW | Stato | TRD |
|---|---|---|---|---|
| PRD-117 | Ogni funzione il cui effetto può essere frainteso lo dichiara nel punto d'uso e nel README, nelle due lingue: ritaglio (N1), firma su foglio (N2), password (N3), permessi (N4), PDF/A (N5); per il futuro, «coprire» ≠ «redigere» nell'editor. | M | fatto (per le funzioni esistenti) | TR-FUN-PAG-04, TR-FUN-CNT-03, TR-FUN-SEC-01, TR-RISK-06 |

---

## 9. Roadmap

Nomi e numeri degli sprint sono quelli della roadmap unica di
[`TRD.md` §11.0](TRD.md#110-roadmap-unica-comune-a-tutti-i-documenti-di-docs).
1 SP ≈ 1,5 ore, sprint da 30 SP, un solo sviluppatore (PLAN).

### 9.1 Cosa è stato consegnato

| Versione | Data | Contenuto per l'utente |
|---|---|---|
| 0.9.0 | 2026-08-30 | Unisci, converti in PDF/A-1b, preferenze, pacchetti per tre sistemi |
| 1.0.0 | 2026-08-30 | Sprint 1–2: estrai, elimina, ruota, dividi, immagini in PDF, filigrana, numerazione, metadati, ottimizzazione; tema scuro e zoom |
| 1.0.1 | 2026-08-31 | Schermata d'avvio, finestra informazioni, segnalazione bug, inglese completo |
| 1.0.2 | 2026-08-31 | Donazioni |
| 1.1.0 | 2026-08-31 | Sprint 3–7: impaginazione, filigrana con immagine, Bates, moduli, allegati PDF/A-3b, segnalibri, password, firma PAdES |
| 1.2.0 | 2026-09-08 | Comandi in sei gruppi, Windows portabile |
| 1.3.0 | 2026-09-08 | Firma su foglio; firma PAdES nascosta |
| 1.3.1–1.3.3 | 2026-09-08 / 09-10 | Correzioni di interfaccia, pipeline di rilascio e coerenza delle versioni |
| 1.3.4 | 2026-12-06 | Revisione generale (sicurezza, accessibilità AA, errori tradotti, rpm e installer Windows, build certificata senza bump) e visualizzatore PDF interno (Sprint 9A) |
| 1.3.5 | 2026-12-07 | Visualizzatore completo (password, miniature, indice, ricerca, confronto prima/dopo, «Apri il risultato») e invito mensile a donare |
| non rilasciato | revisione del 2026-12-06 | Accessibilità AA e uso da tastiera (PRD-108…111), errori nella lingua dell'interfaccia (PRD-106), schermata d'avvio e finestra nel tema scelto, scorciatoie su tutti i sistemi (PRD-74), protezioni della finestra (Content-Security-Policy, navigazione bloccata, solo file scelti dall'utente), installer Windows e `.rpm` (PRD-114), certificazione di ogni pacchetto sull'artefatto finale (PRD-113) |

### 9.2 Cosa viene dopo

| Sprint | Contenuto | Requisiti | SP | Stato |
|---|---|---|---|---|
| **9A** | Visualizzatore — fondamenta (V.0–V.6) | PRD-85, PRD-88 | 30 | fatto (2026-12-06) |
| **9B** | Visualizzatore — navigazione e integrazione (V.7–V.15) | PRD-86, PRD-87, PRD-09 | 30 | in corso: V.7–V.14 fatte (2026-12-07), V.15 (misure e certificazione) con il rilascio |
| **8** | OCR e testo ricercabile (storie 8.1–8.5) | PRD-80…82 | 39 (≈ 34 con V.1 già fatta) | pianificato |
| **10–13** | Editing fase 0 (abilitanti, 47 SP) + fase 1 (MVP annotazioni e aggiunte, 86 SP) + V.16 (5 SP) | PRD-90, PRD-95 | 138 | studio |
| **14** | Editing fase 2 — pagine interattive | PRD-91 | 28 | studio |
| **15–18** | Editing fase 3 — modifica di testo e immagini | PRD-92 | 115 | studio |
| **19–21** | Editing fase 4 — redazione (≈ 37 SP con mupdf.js) | PRD-93 | 58 | studio |
| **21–23** | Editing fase 5 — OCR modificabile, dopo lo Sprint 8 | PRD-94 | 31 | studio |

**Ordine di esecuzione proposto** (VIEWER §12.4, ripreso dal TRD):
9A → 9B → 8 → 10 … 23. Il visualizzatore precede l'OCR perché non aggiunge
librerie e pesa ~2 MB, mentre l'OCR aggiunge `tesseract.js` e decine di MB di
dati di lingua; inoltre il loader offline della 9A riduce lo Sprint 8. È una
**proposta da confermare** (Q1): `PLAN.md` §14 indica ancora lo Sprint 8 come
unico passo successivo.

**Se il tempo è poco**: 9A da sola è consegnabile; dell'editing, l'MVP minimo
è di 71 SP (EDITING §7.8).

---

## 10. Rischi e ipotesi

### 10.1 Rischi di prodotto

| # | Rischio | Impatto per l'utente | Mitigazione | Fonte |
|---|---|---|---|---|
| R1 | Il ritaglio viene usato per nascondere informazioni | alto: dati riservati ancora nel file | Avviso nel comando e nel README; redazione vera in fase 4 | PLAN §15, TR-RISK-06 |
| R2 | L'immagine della firma viene creduta una firma con valore legale | alto | Avviso nel README e nella descrizione; PAdES tenuta separata | README |
| R3 | Un file convertito si dichiara PDF/A pur avendo font non incorporati, e un archivio lo rifiuta | medio | Avvertenza nel README; nessun controllo dei font nell'app (N8) | README, `core/pdf/pdfa.js` |
| R4 | L'OCR scarica modelli dalla rete e rompe la promessa di privacy | alto | Percorsi locali espliciti, test a rete staccata | PLAN §15, TR-RISK-04 |
| R5 | I dati di lingua dell'OCR gonfiano il pacchetto | medio | Una lingua predefinita, altre separate; misura prima/dopo | PLAN §15, TR-RISK-03 |
| R6 | Avvisi di sicurezza di Windows e macOS all'apertura scoraggiano l'installazione | medio | Solo istruzioni nel README per macOS (pacchetti non firmati) | TR-RISK-08 |
| R7 | Utenti da tastiera o con screen reader non completano il flusso | medio | mitigato nella revisione del 2026-12-06 (PRD-108…111); i componenti nuovi seguono le regole del DESIGN-BRIEF | DESIGN-BRIEF §8, §12 |
| R8 | Utenti di lingua inglese ricevono errori in italiano | basso | mitigato: codici d'errore tradotti (PRD-106); restano gli errori imprevisti delle librerie | TR-NF-I18N-06 |
| R9 | Un PDF malevolo aperto nel futuro visualizzatore blocca l'app o la fa navigare fuori | medio | CSP e guardia di navigazione già attive (`electron/lib/web-security.js`); limiti di pdf.js (V.3) | VIEWER §14, TR-NF-SECU-05, TR-NF-SECU-07 |
| R10 | La modifica del testo funziona sui file di prova e fallisce su quelli reali | alto | Corpus reale dalla prima storia; diagnosi di modificabilità mostrata prima | EDITING §6 |
| R11 | Una redazione lascia il testo nel file | critico | Riscrittura completa, verifica automatica, test avversari | EDITING §6 |
| R12 | Salvare una modifica invalida una firma senza che l'utente lo sappia | alto | Avvisi e politica di EDITING §4.6 (PRD-95) | EDITING §6 |
| R13 | L'editing a fasi (365 SP, ≈ 14 sprint di calendario) assorbe tutto il tempo di un solo sviluppatore | alto: niente manutenzione né accessibilità nel frattempo | Fasi consegnabili singolarmente; MVP di 71 SP | EDITING §0, §7.8 |
| R14 | Troppi comandi rendono l'interfaccia illeggibile a 800×600 | medio | **mitigato** con i gruppi (1.2.0) e le funzioni disattivabili | PLAN §15, TR-RISK-05 |

### 10.2 Ipotesi non verificate

Nessuna di queste ipotesi è stata misurata: PDFix non raccoglie dati d'uso.

| # | Ipotesi | Come si potrebbe verificare senza telemetria |
|---|---|---|
| H1 | Gli utenti scelgono PDFix per la privacy più che per il numero di funzioni | Motivazioni nelle segnalazioni e nelle issue; confronto dei download con le funzioni rilasciate |
| H2 | Un pacchetto da ~90–125 MB è accettabile per un'app desktop di questo tipo | Abbandoni o lamentele nelle segnalazioni dopo l'aumento dovuto all'OCR |
| H3 | Sei gruppi rendono 26 comandi trovabili senza ricerca | Prova d'uso con persone delle personas P1 e P2 |
| H4 | Gli avvisi su ritaglio e firma su foglio vengono letti e capiti | Prova d'uso mirata; segnalazioni |
| H5 | Il PDF/A-1b prodotto dai metadati è sufficiente per gli archivi degli utenti P2 | Convalida con veraPDF su un campione di documenti reali |
| H6 | Gli utenti vogliono un visualizzatore e un editor dentro PDFix e non solo operazioni puntuali | Richieste nelle segnalazioni; download dopo il rilascio della 9A |
| H7 | Italiano e inglese bastano | Richieste di altre lingue |

---

## 11. Incongruenze fra le fonti

Rilevate durante la stesura; vale il codice. Le voci già elencate in
TRD §13 e BACKEND-SCHEMA §13.1 non sono ripetute per intero.

| # | Fonte | Dice | Realtà | Stato |
|---|---|---|---|---|
| I1 | PLAN §1.1 | «Ventisette operazioni», `sign` visibile, nessuna `signature` | 28 descrittori, 26 visibili, `sign` e `diagnostics` nascosti (TRD §13 D1) | chiusa: PLAN allineato il 2026-12-06 |
| I2 | PLAN §1.1, §18 | Pacchetto Windows NSIS | Dalla revisione del 2026-12-06 installer NSIS e portabile | chiusa |
| I3 | VIEWER §11, storia V.15 | Certificazione Linux «AppImage, deb, rpm» | Dalla revisione del 2026-12-06 esiste il `.rpm`: i formati Linux sono AppImage, deb, rpm, snap | chiusa |
| I4 | EDITING §7.8 | Editing negli Sprint 9–22 | La roadmap unica del TRD li colloca negli Sprint 10–23, dopo 9A e 9B | chiusa: EDITING §7.8 usa già gli Sprint 10–23 |
| I5 | README «Installing», riga del portabile Windows | «Nothing is written outside the app folder and `%TEMP%`» | Le preferenze vanno in `%APPDATA%\PDFix\settings.json` (BACKEND-SCHEMA §10.3); il codice non sposta `userData` accanto all'eseguibile portabile. Da verificare su Windows | aperta |
| I6 | PLAN §15 / VIEWER §11 | AppImage da 128 MB / da 123 MB | Misure di momenti diversi; serve una misura di riferimento per OB-9 | aperta |
| I7 | PLAN §1.1 | Rotazione «assoluta o relativa» | Solo relativa (BACKEND-SCHEMA §13.1 n. 2) | chiusa: PLAN allineato il 2026-12-06 |
| I8 | README, tabella «Installing» | Formati macOS: solo `.dmg` | Viene prodotto anche `.zip` (il README lo cita solo fra i comandi di build) | aperta |

---

## 12. Domande aperte per il proprietario del prodotto

Risolte nella revisione del 2026-12-06 e tolte dalla tabella (gli ID non si
riusano): Q3 `.rpm` e installer Windows con certificazione (→ PRD-113,
PRD-114); Q7 accessibilità AA prima della 9A (→ PRD-108…111); Q8 traduzione
degli errori del motore (→ PRD-106). La raggiungibilità di `sign` via
`pdf:run` è chiusa nel main (PRD-62); resta aperta Q2 sulla sua visibilità.

| # | Domanda | Perché conta | Requisiti |
|---|---|---|---|
| Q1 | Confermi l'ordine 9A → 9B → 8 (visualizzatore prima dell'OCR)? | Cambia cosa arriva prima agli utenti e l'ordine di PLAN §14 | PRD-80…88 |
| Q2 | ~~La firma PAdES torna visibile?~~ **Deciso 2026-12-06: resta nascosta.** Motore e test restano; il main continua a rifiutare le richieste dirette. | Motore e test esistono; codice distribuito ma non raggiungibile | PRD-62 |
| Q4 | ~~Si vuole firmare il codice per Windows e macOS?~~ **Deciso 2026-12-06: no, per ora.** Gli artefatti restano non firmati; si riapre se gli avvisi di sistema diventano un problema per gli utenti. | Avvisi del sistema all'apertura (R6); ha un costo ricorrente | PRD-115 |
| Q5 | Il README va corretto sulla versione portabile Windows, o l'app deve davvero salvare le preferenze accanto all'eseguibile? | Promessa all'utente oggi probabilmente inesatta (I5) | PRD-103 |
| Q6 | ~~Dati di lingua dell'OCR nel pacchetto o separati?~~ **Deciso 2026-12-06: incorporati nel pacchetto (italiano e inglese), mai scaricati a runtime, tenuti sempre aggiornati** (PLAN §12.5). | Bilancia R5 contro la semplicità d'installazione | PRD-82, OB-9 |
| Q9 | ~~Per la redazione si valuta mupdf.js (AGPL)? Doppia licenza commerciale?~~ **Deciso 2026-12-06: sì a mupdf.js se lo spike tecnico lo conferma; PDFix resta AGPL‑3.0, nessuna doppia licenza.** | mupdf riduce la fase 4 da 58 a ~37 SP | PRD-93 |
| Q10 | Confermi le metriche e gli obiettivi marcati *proposto* in §4, e se misurare i download da GitHub Releases? | Senza telemetria sono gli unici indicatori di successo | §4 |
| Q11 | Servono altre lingue oltre a italiano e inglese (interfaccia e OCR)? | Incide su dizionari, test di parità e dati OCR | PRD-105, PRD-82 |
| Q12 | Pubblicare su store (Snap Store, Flathub, winget, Homebrew)? | Oggi lo snap si installa con `--dangerous` e nulla è pubblicato da electron-builder | PRD-112 |
| Q13 | ~~Editing completo o solo MVP?~~ **Deciso 2026-12-06: editing completo (fasi 0–5, 365 SP)**, con l'MVP come primo rilascio; resta pianificazione futura finché Lorenzo non lo avvia. | Determina l'orizzonte del prodotto per oltre un anno di lavoro (R13) | PRD-90…95 |
| Q14 | Visualizzatore in finestra modale a tutta area o pannello affiancato all'elenco? Conferma sempre sui link esterni o solo se il testo differisce dall'URL? | Domande aperte di VIEWER §15 | PRD-85, PRD-88 |

---

## 13. Manutenzione del documento

Questo PRD **va aggiornato a ogni nuova funzionalità** e a ogni decisione che
cambi perimetro, priorità o roadmap, nello stesso cambiamento che la introduce.

1. **Nuova operazione nel catalogo** → requisito `PRD-NN` nel gruppo giusto
   (§7), con MoSCoW, stato e ID TRD; aggiornare il conteggio dei comandi in §0,
   §5.1 e OB-2. Il numero di comandi visibili deve coincidere con i
   descrittori senza `hidden` di `core/catalog.js`.
2. **Funzione futura che diventa storia** → stato da «studio» a «pianificato»;
   **rilasciata** → «fatto», con la versione in §9.1. L'ID non cambia.
3. **Requisito abbandonato** → stato «ritirato», con versione e motivo; mai
   cancellare la riga né riusare l'ID.
4. **Nuovo limite o non-obiettivo** → §5.2 e, se l'utente può fraintenderlo,
   PRD-117 e README nelle due lingue.
5. **Cambio di piattaforma o formato di distribuzione** → §8.4.
6. **Cambio di roadmap** → §9.2, allineato alla roadmap unica del TRD §11.0;
   se un documento di `docs/` diverge, annotarlo in §11.
7. **Domanda aperta risolta** → spostare la decisione nel requisito che
   riguarda e togliere la riga da §12.
8. **Metriche** → aggiornare la colonna «Oggi» di §4 a ogni rilascio.
9. Aggiornare «Versione del prodotto descritta» e la data dell'ultimo
   allineamento in testa.
10. Gli altri documenti di `docs/` citano questo PRD come fonte dei requisiti
    di prodotto: se un requisito cambia, il TRD e gli studi si allineano a
    questo documento, non il contrario.

Questo documento descrive **cosa** deve fare il prodotto e **per chi**; il
**come** sta nel TRD. Ogni requisito `PRD-…` fatto o pianificato deve avere
almeno un `TR-…` corrispondente: se manca, va aggiunto al TRD.
