# PDFix — Brief di design dell'interfaccia

> Ultimo allineamento al codice: 2026-12-07, versione 1.3.5 (Sprint 9B del
> visualizzatore e invito mensile a donare, `CHANGELOG.md` sezione `[1.3.5]`).

Riferimento unico per l'aspetto e il comportamento dell'interfaccia di PDFix.
Descrive l'interfaccia com'è oggi, con valori presi dal codice, e fissa le
regole che ogni schermata nuova deve rispettare. Dove l'interfaccia attuale si
discosta da queste regole, lo scostamento è registrato come debito (§14), non
nascosto.

Chi aggiunge una schermata legge §2–§12; chi progetta il visualizzatore o
l'editor legge anche §13.

---

## Indice

1. [Fonti](#1-fonti)
2. [Principi e tono del prodotto](#2-principi-e-tono-del-prodotto)
3. [Utenti e contesti d'uso](#3-utenti-e-contesti-duso)
4. [Design token](#4-design-token)
5. [Layout, griglia, breakpoint e zoom](#5-layout-griglia-breakpoint-e-zoom)
6. [Inventario dei componenti](#6-inventario-dei-componenti)
7. [Pattern di interazione](#7-pattern-di-interazione)
8. [Accessibilità](#8-accessibilità)
9. [Internazionalizzazione](#9-internazionalizzazione)
10. [Iconografia](#10-iconografia)
11. [Testi e tono della microcopia](#11-testi-e-tono-della-microcopia)
12. [Regole per le nuove schermate](#12-regole-per-le-nuove-schermate)
13. [Superfici future: visualizzatore ed editing](#13-superfici-future-visualizzatore-ed-editing)
14. [Debiti di design rilevati e proposte](#14-debiti-di-design-rilevati-e-proposte)
15. [Manutenzione del documento](#15-manutenzione-del-documento)

---

## 1. Fonti

Gli obiettivi di prodotto vengono da [`PRD.md`](PRD.md), fonte ufficiale dei
requisiti di prodotto, e da `README.md` (promessa all'utente); le regole di
lavoro da `PLAN.md` (§3.2 Regole non negoziabili, §4 Passo 4 Traduzioni, §13
Definition of done). Ogni valore di design di questo documento è letto dal
codice.

| Fonte | Cosa fornisce |
|---|---|
| `client/src/style.css` | Design token: variabili CSS in `@layer base` per `:root` (tema chiaro) e `.dark` (tema scuro), anello di focus unico, regole `prefers-reduced-motion`; ricette di classi in `@layer components` (`.field`, `.btn`, `.btn-primary`, `.btn-secondary`, `.btn-sm`, `.btn-text`, `.btn-text-danger`, `.btn-icon`, `.checkbox`, `.section-title`). |
| `tailwind.config.js` | Tailwind 3.4.19, `darkMode: 'class'`; `theme.extend` espone i token come classi (colori semantici, raggi `control`/`panel`, ombre `raised`/`raised-hover`/`overlay`, durate, curva, animazioni `fade-in`/`dialog-in`, `max-h-dialog`, `h-sheet`). |
| `postcss.config.js` | Solo `tailwindcss` e `autoprefixer`; nessun plugin. |
| `client/index.html` | `<html lang="it">` iniziale (poi aggiornato da `useI18n`), `<body class="bg-canvas min-h-screen">`. |
| `client/src/App.vue` | Guscio: intestazione, colonna centrale, piè di pagina, montaggio dei dialoghi, scorciatoie da tastiera, azioni del menu. |
| `client/src/components/*.vue` | `BaseDialog` (base comune dei dialoghi), `ActionBar`, `FileList`, `Uploader`, `OperationDialog`, `SettingsDialog`, `InfoDialog`, `SignaturePlacer`, `StatusBanner`. |
| `client/src/composables/*` | `useTheme` (classe `dark` e `color-scheme`), `useI18n` (lingua, `translate`, `lang` della radice), `useOperations` (eseguibilità e motivi tradotti), `useDocuments`, `useSettings`, `useBridge`. |
| `client/src/lib/*` | `groups.js` (ordine e icone dei gruppi), `params.js` (visibilità condizionale), `format.js` (dimensioni), `preview.js` (pdf.js in locale), `focus.js` (elementi focalizzabili, trappola di `Tab`), `errors.js` (errori del motore tradotti). |
| `client/src/i18n/{it,en,index}.js` | 330 chiavi per lingua, stessa lista nei due file; segnaposti `{nome}`. |
| `electron/lib/window.js` | Minimo 800×600, iniziale fino a 1080×780, colore di fondo passato dal main secondo il tema, barra dei menu nascosta, zoom riapplicato a ogni caricamento. |
| `electron/lib/appearance.js` | Colori di fondo nativi della finestra principale e dello splash per tema (`isDarkTheme`, `windowBackground`, `splashBackground`). |
| `electron/lib/settings-schema.js` | Temi `sistema/chiaro/scuro`, zoom `10, 25, 50, 75, 100, 125, 150` %. |
| `electron/lib/startup.js`, `electron/splash.html`, `electron/splash-page.js` | Splash 420×260, senza cornice, 3 s; tema, lingua e testo passati nell'indirizzo (`splashPageQuery`). |
| `electron/lib/menu-template.js`, `electron/lib/menu.js` | Menu applicativo su tutte le piattaforme, con voci tradotte e ricostruito al cambio di lingua; acceleratori `CmdOrCtrl+O`, `CmdOrCtrl+Backspace`, `Ctrl/Cmd+,`, ruoli di modifica e di zoom. |
| `README.md` | Elenco funzioni e promesse rivolte all'utente (privacy, onestà sui limiti). |
| Skill `impeccable` e `ui-ux-pro-max` | Metodo di audit e controlli UX/accessibilità; i vincoli del progetto hanno sempre la precedenza. |

[`studi/VIEWER.md`](studi/VIEWER.md) e [`studi/EDITING.md`](studi/EDITING.md)
contengono i dettagli tecnici delle due superfici future (Sprint 9A/9B e
Sprint 10–23 della roadmap unica, [`TRD.md` §11.0](TRD.md#110-roadmap-unica-comune-a-tutti-i-documenti-di-docs)):
§13 ne dà solo la direzione di design. Gli altri documenti di `docs/` sono
elencati in [`README.md`](README.md).

---

## 2. Principi e tono del prodotto

PDFix è «il coltellino svizzero per i PDF»: un'applicazione desktop locale,
gratuita (AGPLv3), che fa operazioni puntuali su documenti. È una superficie
Operate: l'utente arriva con un compito, lo esegue e se ne va. Il design serve
il compito, non si mette in mostra.

### 2.1 Principi

1. **Locale e senza rete, e lo dice.** Nessun file lascia il computer: lo
   ripetono l'uploader («l'elaborazione resta sul tuo computer»), il piè di
   pagina e la finestra informazioni. Nessuna risorsa remota, nessun font o
   icona da CDN (PLAN §3.2, regola 1); la Content-Security-Policy del main lo
   impone (`default-src 'none'`). Ogni risorsa visiva è nel bundle.
2. **Il catalogo genera l'interfaccia.** Pulsanti, gruppi, dialoghi dei
   parametri e voci delle preferenze nascono dai descrittori di
   `core/catalog.js`. Una funzione nuova non richiede un componente nuovo, solo
   un descrittore e le traduzioni. Le schermate nuove devono preservare questa
   proprietà.
3. **Un flusso, tre passi.** Carica → (riordina) → scegli un comando →
   (parametri) → salva. Tutto in una colonna, senza navigazione fra pagine.
4. **Mostrare solo ciò che si può fare, e spiegare il resto.** I comandi non
   eseguibili con i file caricati restano visibili ma disattivati, con il motivo
   nel tooltip. Le funzioni spente dalle preferenze spariscono del tutto.
5. **Onestà sui limiti.** L'interfaccia non promette ciò che non fa: «Ritaglia
   margini» non è una censura, la firma sull'immagine non è una firma digitale,
   la password persa non si recupera (README). Lo stesso registro vale per ogni
   schermata nuova.
6. **Sobrietà funzionale.** Un solo colore d'accento (blu), una sola famiglia
   di neutri (slate), un secondo colore semantico (smeraldo) solo per PDF/A.
   Niente decorazione che non comunichi uno stato.
7. **Usabile da 800×600 al 4K**, con zoom dell'interfaccia dal 10 % al 150 %.

### 2.2 Tono

- **Voce**: diretta, pratica, in seconda persona («trascina qui i tuoi file»),
  senza gergo tecnico superfluo. Spiega il perché quando serve («Usa metà della
  memoria fisica disponibile, fra 1 GB e 16 GB»).
- **Errori**: dicono cosa è successo e cosa fare (PLAN §13: «I messaggi di
  errore sono rivolti all'utente»), nella lingua dell'interfaccia (§9).
- **Personalità visiva**: strumento affidabile e tranquillo. Familiare prima che
  originale: chi usa programmi d'ufficio deve sentirsi a casa al primo sguardo.

---

## 3. Utenti e contesti d'uso

| Profilo | Bisogno tipico | Implicazioni di design |
|---|---|---|
| Impiegato, professionista, studente | unire, dividere, ruotare, numerare | il flusso base deve riuscire senza leggere nulla; etichette in linguaggio comune |
| Ufficio legale e amministrativo | numerazione Bates, PDF/A, allegati (fatture XML), moduli | precisione: anteprima dei parametri, conferma esplicita, esito con percorso e numero di pagine |
| Chi tratta documenti riservati | password, permessi, firma sull'immagine | la promessa «nessun dato lascia il computer» va mantenuta visibile; avvertenze esplicite sui rischi |
| Utente con schermo piccolo o vecchio | 800×600, portatili da 11" | layout a colonna singola, dialoghi scorrevoli, zoom ridotto |
| Utente con monitor 4K o ad alta densità | testo piccolo | zoom fino al 150 %, valori in `rem` |
| Utente da tastiera o con tecnologie assistive | completare il flusso senza mouse | possibile dal caricamento all'esito (§8); restano i debiti di §14 |

Contesti: postazione da scrivania, sessioni brevi e ripetute, file presi dal
gestore file (trascinamento) o dalla finestra di apertura (`Ctrl/Cmd+O`).
Elaborazioni lunghe lasciate in secondo piano (per questo
`backgroundThrottling: false`). Lingue: italiano (predefinito) e inglese.
Piattaforme: Windows, macOS, Linux. Il menu applicativo esiste su tutte e
tre: su macOS nella barra di sistema, su Windows e Linux con la barra nascosta
(`setMenuBarVisibility(false)` in `window.js`), presente solo per le sue
scorciatoie. Ogni comando deve comunque stare nell'interfaccia: il menu non è
visibile ovunque.

---

## 4. Design token

I token vivono in `client/src/style.css` come variabili CSS e sono esposti a
Tailwind da `tailwind.config.js` (`theme.extend`). I colori sono canali RGB
separati da spazi (`--ink: 15 23 42`), così Tailwind applica l'opacità
(`bg-accent-line/5`). `:root` porta i valori del tema chiaro, `.dark` quelli
del tema scuro; i componenti usano solo le classi semantiche e non scrivono
varianti `dark:`. Una sola famiglia di neutri, `slate`, per entrambi i temi.
Le eccezioni rimaste sono in §4.11.

### 4.1 Colori — neutri

| Token (classe) | Chiaro | Scuro | Uso |
|---|---|---|---|
| `canvas` (`bg-canvas`) | `#f8fafc` slate-50 | `#020617` slate-950 | sfondo della pagina e del `body` |
| `surface` (`bg-surface`) | `#ffffff` | `#0f172a` slate-900 | intestazione, uploader, righe file, card, pannelli dei dialoghi |
| `surface-sunken` | `#f8fafc` slate-50 | `#020617` slate-950 | riquadro «Verifica del motore» |
| `surface-hover` | `#f1f5f9` slate-100 | `#1e293b` slate-800 | hover di pulsanti icona, secondari, tab, interruttore PDF/A; fondo dei campi disattivati |
| `field` (`bg-field`) | `#ffffff` | `#020617` slate-950 | fondo di input e select |
| `line` (`border-line`) | `#e2e8f0` slate-200 | `#334155` slate-700 | bordi di struttura: intestazione, separatori dei dialoghi, card, righe file, piè di pagina |
| `line-strong` | `#7c8aa0` (fuori scala) | `#64748b` slate-500 | bordi dei controlli: campi, pulsanti secondari, uploader, interruttore PDF/A spento, foglio d'anteprima |
| `ink` (`text-ink`) | `#0f172a` slate-900 | `#f1f5f9` slate-100 | testo primario: titoli, nomi file, etichette, testo dei campi |
| `ink-muted` | `#475569` slate-600 | `#cbd5e1` slate-300 | testo secondario: sottotitolo, aiuti, intestazioni di sezione, uploader, tab inattive |
| `ink-subtle` | `#64748b` slate-500 | `#94a3b8` slate-400 | terziario: dimensioni file, piè di pagina, versioni dei componenti, segnaposto, icone a riposo |
| `scrim` (`bg-scrim`) | slate-900 al 40 % | slate-950 al 70 % | velo dei dialoghi |
| `desk` (`bg-desk`) | `#e2e8f0` slate-200 | `#020617` slate-950 | «tavolo» del visualizzatore attorno alle pagine (§6.13). In chiaro slate-200 invece dello slate-100 proposto in §13.0: il foglio bianco deve staccarsi |
| foglio d'anteprima | `bg-white` | `bg-white` (voluto: è la carta) | `SignaturePlacer`, pagine del visualizzatore (le disegna pdf.js) |

`--line-strong` chiaro è l'unico valore fuori dalla scala slate: slate-400 non
arriva a 3:1 sul bianco, slate-500 è più scuro del necessario (§8.5).

### 4.2 Colori — accento e semantici

| Token | Chiaro | Scuro | Uso |
|---|---|---|---|
| `accent` | `#2563eb` blue-600 | identico | pulsante primario, tab attiva, maniglia della firma |
| `accent-hover` | `#1d4ed8` blue-700 | identico | hover e pressione del primario |
| `accent-ink` | `#1d4ed8` blue-700 | `#60a5fa` blue-400 | accento come testo o icona: «Clicca per caricare», icone delle card |
| `accent-soft` | `#eff6ff` blue-50 | `#172554` blue-950 | hover delle card e dell'uploader, uploader in trascinamento, card in esecuzione, contenitore delle icone |
| `accent-line` | `#3b82f6` blue-500 | identico | bordi d'accento: card in hover o in esecuzione, uploader in hover o trascinamento, riquadro della firma |
| `on-accent` | `#ffffff` | identico | testo su `accent` |
| `focus` | `#2563eb` blue-600 | `#60a5fa` blue-400 | anello di focus unico (§8.2) |
| `info-bg` / `-line` / `-ink` | `#eff6ff` / `#bfdbfe` / `#1e40af` | `#172554` / `#1e3a8a` / `#bfdbfe` | banner di avanzamento |
| `success-bg` / `-line` / `-ink` | `#f0fdf4` / `#bbf7d0` / `#166534` | `#052e16` / `#14532d` / `#bbf7d0` | banner di esito |
| `danger-bg` / `-line` / `-ink` | `#fef2f2` / `#fecaca` / `#b91c1c` | `#450a0a` / `#7f1d1d` / `#fca5a5` | banner d'errore, errore di lettura nel dialogo, hover distruttivi, icona del documento |
| `warn-ink` | `#b45309` amber-700 | `#fbbf24` amber-400 | «Nessuna funzionalità attiva» |
| `pdfa-bg` / `-line` / `-ink` | `#ecfdf5` / `#059669` / `#047857` | `#022c22` / `#10b981` / `#6ee7b7` | interruttore PDF/A acceso, punto e icona delle operazioni che producono sempre PDF/A |
| `find-match` / `find-match-line` | `#fcd34d` amber-300 / `#b45309` amber-700 | identici (stanno sulla carta) | corrispondenze della ricerca nel visualizzatore: fondo al 35 %, sottolineatura di 2 px |
| `find-current` / `find-current-line` | `#fbbf24` amber-400 / `#c2410c` orange-700 | identici | corrispondenza corrente: fondo al 45 %, contorno di 2 px |
| `heart` | `#e11d48` rose-600 | `#fb7185` rose-400 | solo il cuore dell'illustrazione dell'invito a donare (§6.14): grafica decorativa, mai testo né stato |

L'icona del documento nella riga di `FileList` è `text-danger-ink` su
`bg-danger-bg`: rosso = PDF, convenzione di settore, non errore. I pulsanti di
`InfoDialog` usano le ricette di sistema (`btn-secondary` per «Segnala un
Bug», `btn-primary` per «Donazioni»).

Regola d'uso: blu = azione o selezione corrente; smeraldo = PDF/A e
nient'altro; rosso = errore o distruzione (e l'icona del file PDF); verde =
esito riuscito; rosa (`heart`) = il cuore dell'invito a donare e nient'altro; ambra = avviso, e sul foglio del visualizzatore le
corrispondenze della ricerca (i token `find-*`, definiti solo in `:root`
perché la carta è bianca in entrambi i temi). Un colore nuovo entra solo con un token e un
ruolo nuovi, documentati qui e con i contrasti in §8.5.

### 4.3 Splash

`electron/splash.html` è statico e non usa Tailwind: ha variabili CSS proprie.
Il tema non viene più dal sistema: `splash-page.js` legge `tema`, `lingua` e
`stato` dall'indirizzo, che il main compone dalle preferenze
(`splashPageQuery` in `startup.js`), e imposta `data-tema` sulla radice prima
del disegno. Senza parametri la pagina segue `prefers-color-scheme` e parla
italiano. Il colore della finestra nativa dello splash viene da
`splashBackground` (`appearance.js`).

| Variabile | Chiaro | Scuro | Token di `style.css` |
|---|---|---|---|
| `--fondo` | `#ffffff` | `#0f172a` | `surface` |
| `--testo` | `#0f172a` | `#f1f5f9` | `ink` |
| `--tenue` | `#64748b` | `#94a3b8` | `ink-subtle` |
| `--bordo` | `#e2e8f0` | `#334155` | `line` |
| `--barra` | `#2563eb` | `#2563eb` | `accent` |

Le variabili ripetono i token a mano (lo splash non passa da Tailwind):
`test/app-shell.test.mjs` li legge da `style.css` e li confronta.

Misure: icona 96×96, titolo 26px/700/`-0.02em`, stato 12px (`role="status"`,
testo da `strings.js`, chiave `splash.loading`), barra 200×4 px raggio 999px,
gap 14px, raggio finestra 14px, durata 3 s lineare.

### 4.4 Tipografia

Famiglia: nessuna personalizzata. `font-sans` di Tailwind 3.4 =
`ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji",
"Segoe UI Symbol", "Noto Color Emoji"`, quindi Segoe UI su Windows, San
Francisco su macOS, il font di sistema (spesso Cantarell, Ubuntu o Noto Sans)
su Linux. È coerente con un'app Operate e con il divieto di risorse remote: un
font incorporato è possibile (va nel bundle) ma non necessario. Monospazio
(`font-mono`, solo nel `textarea` dei parametri): `ui-monospace,
SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New",
monospace`.

Scala in uso (rem → px a zoom 100 %):

| Ruolo | Classi | Dimensione / interlinea | Peso | Dove |
|---|---|---|---|---|
| Titolo app | `text-xl sm:text-2xl tracking-tight leading-tight` | 20px → 24px, interlinea 1.25 | 700 | `h1` «PDFix» |
| Titolo dialogo | `text-lg` | 18px / 28px | 600 | `h2` dei dialoghi |
| Titolo sezione lista | `text-sm` | 14px / 20px | 600 | «File caricati (n)» |
| Intestazione di sezione | `.section-title` (`text-xs uppercase tracking-wide text-ink-muted`) | 12px / 16px, `0.025em` | 600 | sezioni delle preferenze |
| Corpo / controlli | `text-sm` | 14px / 20px | 400–500 | testo, input, pulsanti, card |
| Etichetta di campo | `text-sm font-medium` | 14px / 20px | 500 | `label` |
| Secondario / aiuto | `text-xs` | 12px / 16px | 400 | sottotitolo, aiuti, dimensioni, tab, PDF/A, versioni |
| Splash | valori in px | 26px / 12px | 700 / 400 | `splash.html` |

Nessun testo sotto i 12px. Rapporto fra i passi: ≈1,14–1,29 (12→14→18→20→24),
adatto a un'app densa. Cifre tabulari (`tabular-nums`) in ogni numero che
cambia: contatori delle tab, dimensioni dei file, campi numerici,
avanzamento, esito, paginazione e percentuale della firma, versione e
diagnostica. `truncate` per nomi file (con il nome intero nel `title`) e
sottotitolo; gli errori usano `break-words`: un percorso lungo deve leggersi
intero.

### 4.5 Spaziature

Base Tailwind: 1 unità = 0,25 rem = 4 px. Passi in uso: `0.5` (2px), `1` (4),
`1.5` (6), `2` (8), `2.5` (10), `3` (12), `4` (16), `5` (20), `6` (24), `8` (32),
`10` (40). Nessun valore fuori scala in spaziatura.

| Contesto | Valore |
|---|---|
| Margine orizzontale pagina | `px-4` (16) → `sm:px-6` (24) |
| Margine verticale del contenuto | `py-6` (24) → `sm:py-8` (32) |
| Intestazione app | `py-3` (12), gap `gap-3`, pulsanti `gap-1` |
| Ritmo verticale fra blocchi | Uploader → FileList `mt-6` (24) → ActionBar `mt-8` (32) → ogni banner `mt-4` (16) → piè di pagina `pt-6` sopra il bordo, `pb-8` |
| Card di comando | `px-3 py-2.5` (12/10), gap interno `gap-3`, griglia `gap-2` (8) |
| Riga file | `px-2 sm:px-3 py-2.5`, gap `gap-2 sm:gap-3`, `space-y-2` fra righe |
| Uploader | `p-6 sm:p-10` (24 → 40) |
| Dialogo: header/footer | `px-4 sm:px-6 py-3 sm:py-4` (`InfoDialog`: `px-6`) |
| Dialogo: corpo | `px-4 sm:px-6 py-4` (Settings: `py-5`), campi `space-y-4`, sezioni Settings `space-y-8` |
| Etichetta → campo → aiuto | `space-y-1` (4), preferenze `space-y-1.5` |
| Velo dialogo (margine dal bordo finestra) | `p-2 sm:p-4` per tutti i dialoghi (`BaseDialog`) |
| Banner | `px-4 py-3` (avanzamento) / `p-4` (errore, successo), icona con `gap-3` |
| Pulsante (`.btn`) / primario nei piè dei dialoghi | `px-4 py-2` / `px-5 py-2` |
| Pulsante compatto (`.btn-sm`: Sfoglia, Misura) | `px-3 py-1.5` |
| Campo (`.field`) | `px-3 py-1.5` |
| Pulsante icona (`.btn-icon`) | 36×36 (`h-9 w-9`); 32×32 nelle righe file e nelle frecce della firma |

### 4.6 Raggi

| Token / classe | Valore | Uso |
|---|---|---|
| `rounded-control` | `--radius-control` 0,5rem (8px) | controlli e piccoli contenitori: pulsanti, campi, righe file, banner, icona app, contenitore icona delle card, riquadro motore, foglio d'anteprima |
| `rounded-panel` | `--radius-panel` 0,75rem (12px) | contenitori grandi: uploader, card di comando, pannelli dei dialoghi |
| `rounded-full` | 9999px | tab dei gruppi, interruttore PDF/A, punto PDF/A, maniglia di ridimensionamento |
| `rounded` | 4px | solo il riquadro della firma (§4.11) |
| splash | 14px finestra, 999px barra | `splash.html` |

Regola: `control` per i controlli, `panel` per i contenitori, pillola per
filtri e interruttori.

### 4.7 Ombre ed elevazione

Il sistema è quasi piatto: la profondità viene da bordi e superfici, l'ombra
segnala solo «si può toccare» o «sta sopra». Colore e intensità dell'ombra sono
token: `--shadow-rgb` (slate-900 in chiaro, nero in scuro) e `--shadow-alpha`
(0,08 in chiaro, 0,4 in scuro), così l'ombra resta visibile anche in tema
scuro.

| Livello | Classe | Valore | Uso |
|---|---|---|---|
| 0 | nessuna | — | pagina, superfici disattivate |
| 1 | `shadow-raised` | `0 1px 2px 0` al 100 % dell'alfa | intestazione, righe file, card di comando attive (`enabled:shadow-raised`), maniglia della firma |
| 1-hover | `shadow-raised-hover` | `0 2px 6px -1px` all'alfa × 1,5 + livello 1 | hover riga file |
| 3 | `shadow-overlay` | `0 20px 40px -12px` all'alfa × 3 + `0 4px 12px -4px` | pannelli dei dialoghi |

Ogni pannello sovrapposto ha anche `border-line` in entrambi i temi.

### 4.8 Livelli (z-index)

| Valore | Uso |
|---|---|
| `z-50` | velo e pannello di ogni dialogo (`BaseDialog`) |
| `z-30` / `z-20` | dentro il visualizzatore: pannello laterale sovrapposto (sotto i 960 px) e il suo velo (`bg-scrim`) |
| `z-10` | strato 5 (overlay) sopra gli strati di pdf.js in ogni pagina |

I dialoghi non hanno più intestazioni *sticky*: intestazione e piè stanno fuori
dall'area che scorre. L'ordine fra dialoghi dipende dal DOM (`InfoDialog`,
`OperationDialog`, `SettingsDialog`). Non esistono menu a comparsa, tooltip
personalizzati o toast. Scala per le superfici future in §13.3.

### 4.9 Movimento

Token: `--duration-fast` 120 ms (durata predefinita di ogni `transition-*`),
`--duration-base` 180 ms, `--ease-standard` `cubic-bezier(0.2, 0, 0, 1)`
(curva predefinita).

| Elemento | Proprietà | Durata / curva |
|---|---|---|
| Hover/stati di pulsanti, card, tab, bordi, campi | `transition-colors` | 120 ms, `ease-standard` |
| Hover riga file | `transition-shadow` | 120 ms |
| Velo dei dialoghi, banner | `animate-fade-in` (opacità) | 180 ms |
| Pannello dei dialoghi | `animate-dialog-in` (opacità, `translateY(4px) scale(0.98)` → nessuna trasformazione) | 180 ms |
| Riordino righe | `vuedraggable :animation` | 150 ms; 0 con movimento ridotto |
| Indicatore di esecuzione | `motion-safe:animate-spin` | 1 s lineare, infinito; fermo con movimento ridotto |
| Pannello laterale sovrapposto del visualizzatore | `motion-safe:animate-sidebar-in` (opacità, `translateX(-8px)` → nessuna trasformazione) | 180 ms, `ease-standard`; nessuna con movimento ridotto |
| Freccia di apertura delle voci dell'indice | `transition-transform` (rotazione 90°) | 120 ms; `motion-reduce:transition-none` |
| Barra dello splash | `transform: scaleX` | 3 s lineare; nascosta con movimento ridotto |
| Cuore dell'invito a donare | `animate-heart-beat` (opacità, `scale(0.6)` → `1.14` → `1`), una volta all'apertura | 560 ms, `cubic-bezier(0.16, 1, 0.3, 1)`, 140 ms di ritardo; ridotto a 0,01 ms con movimento ridotto (regola globale) |

`prefers-reduced-motion: reduce` è rispettato in tre punti: `style.css` porta
a 0 le due durate e riduce a 0,01 ms ogni animazione e transizione (con
`scroll-behavior: auto`); `FileList` legge la media query e passa
`animation = 0` a SortableJS; lo splash nasconde la barra lasciandone lo
spazio, e parla solo il testo di stato. Regola per il nuovo: ogni movimento
usa le durate dei token e, se sposta o scala elementi, `motion-safe:`.

### 4.10 Opacità di stato

| Valore | Significato |
|---|---|
| `opacity-50` | stato disattivato, ovunque: `.btn`, card di comando, uploader durante l'elaborazione, campo dipendente nelle preferenze |
| `opacity-30` | «fantasma» della riga trascinata |
| `opacity-25` | cerchio di fondo dello spinner (decorativo) |
| `accent` al 25 % | selezione del testo (`::selection`) |

### 4.10.1 Barre di scorrimento

Definite una volta in `client/src/style.css` (`@layer base`), valgono per
tutta l'app: elenco, dialoghi, visualizzatore, miniature, confronto.

| Parte | Valore |
|---|---|
| Spessore | 12 px, con 3 px di bordo trasparente attorno al cursore (cursore visibile da 6 px) |
| Binario e angolo | trasparenti: si vede la superficie sotto |
| Cursore | `line-strong`, arrotondato (`9999px`), lunghezza minima 32 px |
| Hover / premuto | `ink-subtle` / `ink-muted` |
| Contrasto | cursore ≥ 3:1 su `surface` e `canvas` in entrambi i temi, verificato da `test/app-shell.test.mjs` |

Solo pseudo-elementi `::-webkit-scrollbar`: Electron è sempre Chromium, e
`scrollbar-color` li disattiverebbe togliendo hover e angoli arrotondati.

### 4.11 Valori fuori dai token

| Valore | Dove | Nota |
|---|---|---|
| `bg-white`, `border-white`, `text-slate-600` | `SignaturePlacer` | foglio, bordo della maniglia, messaggio di riserva sul foglio: il foglio è carta, bianco in entrambi i temi (slate-600 su bianco 7,58:1) |
| `rounded` (4px) | riquadro della firma in `SignaturePlacer` | fuori dai due raggi del sistema |
| `aspectRatio` inline | `SignaturePlacer` | rapporto reale della pagina, calcolato |
| larghezze di campo `w-36`, `w-40`, `sm:w-56`, `sm:w-64`, `sm:w-80` | dialoghi | nessuna regola condivisa per «campo corto/medio» |
| cinque variabili e misure in px | `splash.html` | ripetono a mano i token (lo splash non passa da Tailwind); un test le confronta con `style.css` |
| `#f8fafc` / `#020617`, `#ffffff` / `#0f172a` | `electron/lib/appearance.js` | fondi nativi di finestra (`canvas`) e splash (`surface`), ripetuti a mano; un test li confronta con `style.css` |
| `MIN_WIDTH = 0.03`, `MOVE_STEP = 0.005`, `RESIZE_STEP = 0.01` | `SignaturePlacer` | costanti d'interazione, corrette ma locali |

L'altezza massima dei dialoghi (`max-h-dialog`: `100dvh − 1rem`, da `sm`
`100dvh − 2rem`), l'altezza del foglio d'anteprima (`h-sheet`: 46vh) e il
rapporto A4 dello scheletro di caricamento del visualizzatore (`aspect-sheet`:
`1 / 1.414`) sono nominati in `tailwind.config.js`. Le regole del
visualizzatore sopra `pdf_viewer.css` (`PdfViewer.vue`, `<style>` globale)
usano solo variabili dei token (`--line`, `--accent`, `--focus`, ombre); i
16px di margine fra le pagine (`--page-margin`) sono la spaziatura `4` del
sistema scritta in px perché è una variabile di pdf.js.

---

## 5. Layout, griglia, breakpoint e zoom

### 5.1 Struttura

```
┌──────────────────────────────────────────────────────────┐
│ header  surface, shadow-raised, bordo inferiore line      │
│  [icona 44/48] PDFix / sottotitolo      [IT▾] (i) (⚙)     │
├──────────────────────────────────────────────────────────┤
│            colonna centrale  max-w-4xl (896px)            │
│  ┌────────────── Uploader (tratteggiato) ──────────────┐  │
│  └─────────────────────────────────────────────────────┘  │
│  File caricati (n)                       Svuota elenco    │
│  [≡][PDF] 1. nome.pdf  12,3 MB                    [✕]     │
│  [Tutte 26][Documento 5][Pagine 7]…        (PDF/A-1b)     │
│  [card][card][card]   griglia 1 / 2 / 3 colonne           │
│  banner avanzamento · successo · errore                   │
│  ─────────────── piè di pagina centrato ───────────────   │
└──────────────────────────────────────────────────────────┘
```

- Colonna unica centrata, `max-w-4xl mx-auto`, in intestazione, contenuto e
  piè di pagina: i bordi sinistri sono allineati.
- La pagina scorre per intero (nessun pannello fisso, nessuno scroll interno
  tranne nei dialoghi).
- FileList e ActionBar compaiono solo quando c'è almeno un file: lo stato
  vuoto è l'uploader da solo.

### 5.2 Griglia

| Blocco | Regola |
|---|---|
| Card di comando | `grid gap-2`: 1 colonna, `sm:grid-cols-2` (≥640), `lg:grid-cols-3` (≥1024) |
| Tab e interruttore PDF/A | `flex flex-wrap justify-between gap-x-4 gap-y-3`: vanno a capo invece di scorrere |
| Riga file | `flex` con nome `flex-1 min-w-0 truncate` |
| Footer dei dialoghi | `flex flex-wrap justify-end gap-3`; Settings `justify-between` con «Ripristina» a sinistra |

### 5.3 Breakpoint

Scala predefinita Tailwind (in px CSS): `sm` 640, `md` 768, `lg` 1024, `xl`
1280, `2xl` 1536. In uso solo `sm` e `lg`. Cosa cambia a `sm`: margini 16→24,
intestazione più grande (icona 44→48, titolo 20→24, sottotitolo 12→14), icona
PDF nella riga visibile, uploader più arioso, dialoghi centrati verticalmente
(sotto `sm` sono allineati in alto), griglia a 2 colonne.

### 5.4 Finestra e zoom

- Minimo `800×600` (`MIN_WINDOW_SIZE`), iniziale `min(1080, area) × min(780, area)`.
- Zoom dell'interfaccia: `10, 25, 50, 75, 100, 125, 150` %, applicato con
  `webContents.setZoomFactor` e riapplicato a ogni caricamento con il valore in
  vigore in quel momento. I breakpoint reagiscono alla larghezza in px CSS =
  larghezza finestra / zoom.

| Finestra | Zoom | Larghezza CSS | Layout risultante |
|---|---|---|---|
| 800×600 | 150 % | 533 | sotto `sm`: 1 colonna, margini stretti, dialoghi in alto |
| 800×600 | 125 % | 640 | `sm`: 2 colonne |
| 800×600 | 100 % | 800 | `sm`: 2 colonne |
| 1080×780 | 100 % | 1080 | `lg`: 3 colonne |
| 3840×2160 | 100 % | 3840 | 3 colonne, colonna di 896px al centro di molto vuoto |
| 3840×2160 | 150 % | 2560 | 3 colonne, testo leggibile su 4K |

Il vincolo verticale è il più stretto: a 600px di altezza l'intestazione
occupa ~72px e i dialoghi usano `max-h-dialog` con il solo corpo che scorre,
mentre intestazione e piè del dialogo restano sempre visibili. Regola per il
nuovo: verificare ogni schermata a 800×600 con zoom 100 % e 125 %, e a
1920×1080 con zoom 100 %, in entrambi i temi.

Sui monitor larghi la colonna di 896px lascia molto spazio inutilizzato:
accettabile per il flusso attuale, ma il visualizzatore (§13) dovrà usare tutta
la larghezza.

---

## 6. Inventario dei componenti

Per ogni componente: anatomia, stati, comportamento. «—» indica uno stato che
non esiste (e se dovrebbe esistere è in §14). Il focus, dove non indicato
altrimenti, è l'anello unico di §8.2.

### 6.1 Guscio dell'app (`App.vue`)

Anatomia: intestazione (icona dell'app 44/48px `rounded-control` con
`alt="PDFix"`, `h1`, sottotitolo troncato), a destra selettore lingua
(`select.field` con etichette brevi `IT`/`EN`, `aria-label` `header.language`,
ogni opzione con il proprio `lang`), pulsante informazioni e pulsante
impostazioni (`.btn-icon`, icone 20px, `aria-label` e `title` tradotti; il
secondo con `aria-keyshortcuts="Control+,"`); `main` con i blocchi; piè di
pagina testuale fuori dal `main`, sopra un bordo `line`.

Pulsanti icona dell'intestazione (`.btn-icon`)

| Stato | Aspetto |
|---|---|
| default | 36×36, `rounded-control`, `text-ink-muted` |
| hover | `bg-surface-hover text-ink` |
| active | `bg-line` |
| focus | anello unico (§8.2) |
| disabled, loading | — |

Scorciatoie gestite in `App.vue`: `Ctrl/Cmd+O` apri file; `Ctrl/Cmd+,`
impostazioni; `Esc` come riserva (chiude Operazione → Informazioni →
Impostazioni), ma di norma lo gestisce `BaseDialog`. Le azioni del menu
(`open-files`, `clear-files`, `settings`, `about`) arrivano su `menu:action`
e chiamano le stesse funzioni dei pulsanti (§7.7).

### 6.2 `BaseDialog`

Base comune di `OperationDialog`, `SettingsDialog` e `InfoDialog`.

Anatomia: velo `fixed inset-0 z-50 bg-scrim p-2 sm:p-4 animate-fade-in`,
allineato in alto sotto `sm` e centrato da `sm`; pannello `role="dialog"`,
`aria-modal="true"`, `aria-labelledby` (titolo) e, se c'è, `aria-describedby`,
`tabindex="-1"`, `rounded-panel border-line bg-surface shadow-overlay
animate-dialog-in`, `flex-col` con `max-h-dialog`. Larghezze: `sm` 384px
(Informazioni), `lg` 512px (predefinita), `xl` 576px che diventa 768px da
1280px di finestra (invito a donare), `2xl` 672px, `full` (visualizzatore:
il velo perde il padding, il pannello occupa tutta la finestra, `h-full`,
`max-w-none`, senza raggio, bordo né ombra). Il corpo scorrevole è
l'elemento con `data-dialog-body`; intestazione e piè ne restano fuori.

Comportamento:
- Focus iniziale: sul controllo con `data-autofocus`, altrimenti sul primo
  focalizzabile del corpo, altrimenti sul primo del pannello, altrimenti sul
  pannello.
- `Tab` e `Maiusc+Tab` restano nel pannello (`trapTab` in `lib/focus.js`); se
  il focus esce per altra via (`focusin` fuori dal pannello) viene riportato
  dentro.
- `Esc` chiude e ferma la propagazione: la scorciatoia globale non chiude un
  secondo dialogo con lo stesso tasto.
- Alla chiusura il focus torna al controllo che aveva aperto il dialogo, se
  esiste ancora.
- Il velo chiude solo se il gesto è cominciato sul velo: un trascinamento
  della firma o una selezione di testo che finisce fuori non chiude.

### 6.3 `Uploader`

Anatomia: un `<button type="button">` a tutta larghezza, `rounded-panel
border-2 border-dashed`, icona nuvola con freccia 40/48px, riga «Clicca per
caricare oppure trascina qui i tuoi file» (azione in `text-accent-ink`
semibold, resto `text-ink-muted`), suggerimento sui formati e sulla privacy in
`text-xs text-ink-muted`, collegato con `aria-describedby`.

| Stato | Aspetto |
|---|---|
| default | bordo `line-strong`, superficie `surface`, icona `ink-subtle` |
| hover | bordo `accent-line`, sfondo `accent-soft`, icona `accent-ink` |
| trascinamento sopra | come hover, con `data-dragging="true"` |
| focus | anello unico; `Invio` e `Spazio` aprono la scelta dei file |
| disabled (elaborazione in corso) | attributo `disabled`, `opacity-50`, `cursor-not-allowed`, `pointer-events-none` |
| errore | il file rifiutato produce il banner d'errore `errors.dropped` |

Comportamento: clic, `Invio` o `Spazio` → finestra di apertura nativa;
rilascio → i `File` vengono convertiti in array (il `FileList` non attraversa
il ponte) e descritti dal processo principale come `{path, name}`; i
duplicati (stesso percorso) sono ignorati in silenzio. Ogni nuovo caricamento
azzera i banner.

### 6.4 `FileList`

Anatomia: `<section>` con `aria-labelledby` sul titolo `h2` «File caricati
(n)» (`files.title` con `{count}`) e «Svuota elenco» (`.btn-text-danger`);
elenco `<ol>` di `<li>`: maniglia di trascinamento (`div role="button"
tabindex="0"`, `.btn-icon` 32px, due linee 20px, `aria-label` «Sposta nome»,
`aria-describedby` sul suggerimento nascosto `files.drag`), icona PDF 32px su
`danger-bg` (solo da `sm`, `aria-hidden`), «n. nome» troncato con il nome
intero nel `title` + dimensione `text-ink-subtle tabular-nums`, sulle righe PDF
(con il visualizzatore attivo) pulsante occhio `view-file` (`.btn-icon` 32px,
`aria-label` «Visualizza nome», hover `accent-soft`/`accent-ink`), pulsante ✕
(`.btn-icon` 32px, `aria-label` «Rimuovi nome»). Le righe PDF sono
focalizzabili (`tabindex="0"`, `aria-describedby` sul suggerimento nascosto
`files.viewHint`): `Invio` sulla riga o doppio clic (non sui suoi pulsanti)
aprono il visualizzatore; il doppio clic porta prima il focus sulla riga, che
lo riceve di nuovo alla chiusura. Sotto l'elenco una regione
`aria-live="polite"` nascosta per gli annunci di riordino. La maniglia non è
un `<button>` perché SortableJS parte dal trascinamento nativo, che non nasce
dai controlli di modulo.

| Stato | Aspetto |
|---|---|
| default | `rounded-control border-line bg-surface shadow-raised` |
| hover riga | `shadow-raised-hover` |
| maniglia | `cursor-grab`, `active:cursor-grabbing`, `text-ink-subtle`, hover `bg-surface-hover text-ink` |
| trascinamento | fantasma `opacity-30`, riassestamento 150 ms (0 con movimento ridotto) |
| hover ✕ | `bg-danger-bg text-danger-ink` |
| hover occhio | `bg-accent-soft text-accent-ink` |
| focus | anello unico su maniglia, ✕ e «Svuota» |
| disabled durante l'elaborazione | — (si può riordinare e rimuovere mentre gira, D11) |

Comportamento: l'ordine delle righe è l'ordine d'uso (unione, Bates); il
numero progressivo si aggiorna dopo il riordino. Da tastiera: sulla maniglia
`↑`/`↓` spostano la riga di una posizione; da qualunque controllo della riga
`Alt+↑`/`Alt+↓`. Dopo lo spostamento il focus resta sulla maniglia della riga
spostata e la regione viva annuncia «nome: posizione p di N» (`files.moved`).
«Svuota» non chiede conferma (azione facilmente reversibile ricaricando,
accettabile).

### 6.5 `ActionBar`

Anatomia: `<section>` con, in alto, `nav` di tab-filtro (`aria-label`
`actions.title`; pillole «Tutte n», «Documento n», … nell'ordine di
`GROUP_ORDER`) e, a destra, interruttore «PDF/A-1b» (pillola con checkbox, con
la spiegazione estesa nel `title` e in un testo nascosto collegato con
`aria-describedby`); sotto, griglia di card-comando: contenitore icona 36px
`rounded-control` (icona del gruppo, 20px, tratto 1.75), etichetta troncata,
punto 6px `bg-pdfa-line` in alto a destra se l'operazione produce sempre
PDF/A (in quel caso anche il contenitore icona è `pdfa-bg`/`pdfa-ink`).

Tab di gruppo

| Stato | Aspetto |
|---|---|
| default | `rounded-full px-3 py-1.5 text-xs font-medium text-ink-muted`, contatore dello stesso colore in `font-normal tabular-nums` |
| hover | `bg-surface-hover text-ink` |
| active | `bg-line` |
| selezionata | `bg-accent text-on-accent`, `aria-pressed="true"` |
| focus | anello unico |

Interruttore PDF/A (compare solo se almeno un'operazione lo prevede come
opzione, `supportsPdfA` senza `forcesPdfA`): spento `border-line-strong
text-ink-muted`, hover `bg-surface-hover text-ink`; acceso `border-pdfa-line
bg-pdfa-bg text-pdfa-ink`, checkbox `accent-pdfa-line`.

Card di comando

| Stato | Aspetto |
|---|---|
| default | `rounded-panel border-line bg-surface shadow-raised` |
| hover | `border-accent-line bg-accent-soft` |
| active (pressione) | `bg-accent-soft` |
| focus | anello unico |
| disabled | `opacity-50 cursor-not-allowed`, senza ombra; `title` = motivo tradotto (`unavailableReason`, chiavi `actions.reason.*`) |
| loading (in esecuzione) | `border-accent-line bg-accent-soft`, `aria-busy="true"`, spinner 16px (`motion-safe:animate-spin`) al posto dell'icona, etichetta «Elaborazione…»; tutte le card disattivate |
| errore | nel `StatusBanner`, non sulla card |
| vuoto | «Nessuna funzionalità attiva. Riattivala dalle impostazioni.» in `text-warn-ink` |

Comportamento: senza parametri l'operazione parte subito (finestra di
salvataggio nativa); con parametri apre `OperationDialog`. Se la tab aperta
scompare (funzioni disattivate), si torna a «Tutte». L'icona è per gruppo, non
per operazione (6 simboli invece di 26, scelta documentata in `groups.js`).

### 6.6 `OperationDialog`

Anatomia: `BaseDialog` largo `lg` (512px), `2xl` (672px) se c'è un parametro
di piazzamento; intestazione con titolo (etichetta dell'operazione) e
descrizione collegata con `aria-describedby`; corpo con un blocco per
parametro visibile; piè con «Annulla» (`.btn-secondary`) e pulsante primario
che ripete il nome dell'operazione («Unisci PDF», non «OK»).

Tipi di parametro generati dal descrittore (8)

| Tipo | Controllo | Larghezza |
|---|---|---|
| `text` | `input.field type=text` | `w-full` |
| `password` | `input.field type=password`, `autocomplete=new-password` | `w-full sm:w-80` |
| `textarea` | `textarea.field`, 5 righe, `font-mono` | `w-full` |
| `number` | `input.field type=number` con `min/max/step`, `tabular-nums` | `w-40` |
| `choice` | `select.field`, opzioni tradotte | `w-full sm:w-64` |
| `file` | `.btn-secondary.btn-sm` «Sfoglia…» + nome del file (mai il percorso) o «Nessun file scelto», collegato con `aria-describedby` | — |
| `placement` | `SignaturePlacer` | piena |
| `boolean` | `.checkbox` con il testo d'aiuto come etichetta | — |

Ogni campo: `label` collegata con `for/id` (`text-sm font-medium`), aiuto sotto
in `text-xs text-ink-muted` collegato con `aria-describedby`. Visibilità
condizionale con `visibleWhen` (`lib/params.js`). Valori ripristinati ai
predefiniti a ogni apertura.

| Stato | Aspetto |
|---|---|
| lettura del documento (`inspect`) | «Lettura del documento in corso…» `text-ink-muted` con `role="status"`; pulsante primario disattivato finché la lettura non finisce |
| errore di lettura | messaggio tradotto (`engineErrorMessage`) in `text-danger-ink` con `role="alert"` sopra i campi |
| focus campo | anello unico senza scostamento e bordo `accent` (`.field`) |
| hover campo | bordo `ink-subtle` |
| campo disattivato | `bg-surface-hover text-ink-subtle cursor-not-allowed` |
| errore di validazione | — (la validazione avviene nel motore; l'errore arriva nel banner della pagina dopo la chiusura, D14) |

Comportamento: chiusura con «Annulla», `Esc` o clic sul velo (regole di
`BaseDialog`). I valori sono copiati in profondità prima dell'IPC.

### 6.7 `SettingsDialog`

Anatomia: `BaseDialog` largo `2xl`; intestazione con titolo e ✕ (`.btn-icon`,
`aria-label` `settings.close`); corpo con le sezioni generate dallo schema
(Aspetto, Memoria ed elaborazione, Documenti), ognuna `<section>` con
`aria-labelledby` sulla sua `.section-title`; sezione «Funzionalità» (una
`.checkbox` per operazione opzionale con etichetta e descrizione); riquadro
«Verifica del motore» su `surface-sunken` con bordo `line`, limite effettivo e
pulsante «Misura limite reale» (`.btn-secondary.btn-sm`); piè con «Ripristina
predefiniti» (`.btn-text-danger`) a sinistra e «Annulla»/«Salva» a destra.

| Stato | Aspetto |
|---|---|
| campo dipendente disattivato (`disabledWhen`) | blocco `opacity-50`, controllo `disabled` |
| numero | `label for` + aiuto + campo `w-36 tabular-nums` + «unità · intervallo min–max» (`settings.range`), tutti collegati con `aria-describedby` |
| scelta | `label for` + `select.field w-full sm:w-56` |
| booleano | `.checkbox` dentro la `label`, aiuto collegato |
| diagnostica | «Heap del processo: n MB · memoria di sistema: n MB» con `role="status"`; errore nel banner della pagina |
| loading su Salva / Misura | — |

Comportamento: si lavora su una bozza; «Annulla» la scarta; «Salva» applica
tema, lingua, zoom, PDF/A predefinito e aggiorna catalogo e menu; «Ripristina
predefiniti» agisce subito, senza conferma (D15). `lastFolder` non viaggia
dal renderer al main (`rendererPatch`).

### 6.8 `InfoDialog`

Anatomia: `BaseDialog` largo `sm` (384px): icona 64px, «PDFix» (titolo del
dialogo), versione (`info.version` con `{version}`), autore e licenza, frase
sulla privacy, versioni di Electron/Chromium/Node in `text-xs text-ink-subtle
tabular-nums`; due pulsanti a tutta larghezza, «Segnala un Bug»
(`.btn-secondary`) e «Donazioni» (`.btn-primary`), ognuno con una nota
esplicativa sotto collegata con `aria-describedby`; piè con «Chiudi», che
riceve il focus all'apertura (`data-autofocus`).

Stati: quelli delle ricette (§6.12). Il donare è dichiarato esplicitamente
facoltativo («non sblocca nulla»): tono da mantenere.

### 6.9 `SignaturePlacer`

Anatomia: barra con frecce «pagina precedente/successiva» (`.btn-secondary`
32×32 con icona chevron e `aria-label`), «Pagina n di N» (`aria-live`) e, a
destra, percentuale di larghezza; foglio d'anteprima `h-sheet` (46vh) con il
rapporto della pagina reale, bordo `line-strong`, sempre bianco; sopra, il
riquadro della firma (`role="application"`, `tabindex="0"`, `aria-label` con
le istruzioni da tastiera, `border-accent-line/70 bg-accent-line/5`) con
maniglia di ridimensionamento: punto 12px `bg-accent border-white
shadow-raised` dentro un'area di presa di 24×24 in basso a destra. Sotto, una
regione `aria-live="polite"` nascosta per gli annunci.

| Stato | Aspetto / testo |
|---|---|
| senza immagine scelta | «Scegli prima l'immagine della firma…» |
| caricamento | nel foglio «Apertura del documento…» |
| anteprima non disponibile | messaggio che rassicura: la firma si colloca lo stesso sul foglio in scala |
| focus riquadro | anello unico, rientrato (`-outline-offset-2`) |
| trascinamento | `cursor-move`; ridimensionamento `cursor-se-resize` |
| prima/ultima pagina | freccia disattivata (`opacity-50`) |

Comportamento: trascinamento con *pointer events* ascoltati su tutta la
finestra fino al rilascio; posizione sempre ricondotta dentro il foglio;
valori in frazioni di pagina, origine in alto a sinistra. Tastiera sul
riquadro: frecce spostano di 0,5 %; `+`/`=` e `−`/`_`, oppure `Alt` con le
frecce (destra e su allargano), ridimensionano di 1 %; con `Maiusc` i passi
sono dieci volte più ampi (5 %, 10 %); larghezza minima 3 %. Ogni gesto da
tastiera annuncia «Firma a x% da sinistra e y% dall'alto, larga w%»
(`placer.status`). È il prototipo dell'interazione su pagina da riusare nel
visualizzatore e nell'editor (§13).

### 6.10 `StatusBanner`

Due regioni sempre presenti, così un lettore di schermo annuncia ciò che vi
compare dentro: `role="status" aria-live="polite"` per avanzamento e
successo, `role="alert"` per l'errore. Ogni banner: `mt-4`, `rounded-control`,
bordo e sfondo del colore semantico, `text-sm`, `animate-fade-in`.

| Banner | Contenuto | Colori |
|---|---|---|
| Avanzamento | spinner 16px (`motion-safe:animate-spin`) + «Elaborazione n di N — p pagine lette» (`status.progress`, `tabular-nums`) | `info` |
| Successo | icona di spunta 20px; «File salvato: percorso» o «File salvati in: cartella» in `font-medium`; sotto «p pagine · dimensione · PDF/A-1b» in `text-xs tabular-nums` | `success` |
| Errore | icona di avviso 20px; messaggio tradotto (§9), `break-words` | `danger` |

Comportamento: si azzerano a ogni nuova azione; il successo resta finché non
si fa altro (non scompare da solo: corretto).

**Azioni sul risultato** (2026-12-07, VIEWER V.12–V.13, chiude D18). Le
decide `resultActions` (`client/src/lib/results.js`) dal risultato,
dall'operazione e dai file in ingresso; stanno dentro la regione del
successo, dopo il testo, così si leggono nell'ordine giusto.

| Caso | Cosa compare |
|---|---|
| uscita PDF singola | riga `status-actions` (`mt-3 flex flex-wrap gap-2`) di `.btn-secondary .btn-sm` con icona 16px: «Apri» (occhio, `aria-label` «Apri nome nel visualizzatore»), «Confronta» (frecce opposte, solo 1→1, `title` che lo spiega), «Mostra nella cartella» (cartella) |
| uscita a cartella | «File prodotti» (`text-xs font-medium`), elenco `ul` (`status-outputs`, `aria-labelledby`) dei primi 5 PDF come pulsanti-link: icona occhio, nome troncato `font-medium`, sottolineatura `success-ink` al 40 % che si fa piena in hover, percorso nel `title`; poi «e altri N» (`text-xs tabular-nums`) e «Mostra nella cartella» (apre la cartella con il primo file selezionato) |
| uscita non PDF (JSON di `formfields`) | solo «Mostra nella cartella» |
| visualizzatore spento nelle preferenze | solo «Mostra nella cartella» |

Un rifiuto di «Mostra nella cartella» (file sparito, percorso non
autorizzato) compare nel banner d'errore sotto, tradotto; il successo resta.
Le azioni ereditano focus, hover e disabled delle ricette (§6.12) e il
contrasto dei pulsanti secondari su `success-bg` in entrambi i temi.

### 6.11 Splash

Finestra senza cornice 420×260, logo 96px, «PDFix», barra d'avanzamento 3 s,
testo di stato tradotto («Avvio in corso…» / «Starting…»). Tema e lingua sono
quelli delle preferenze, letti dall'indirizzo prima del disegno (§4.3); il
colore della finestra nativa segue lo stesso tema. Con movimento ridotto la
barra è nascosta.

### 6.12 Ricette condivise (`@layer components`)

Ogni controllo nasce con focus, hover e disabled. Una schermata nuova usa
queste classi invece di ripetere utilità.

| Classe | Composizione |
|---|---|
| `.field` | `rounded-control border border-line-strong bg-field px-3 py-1.5 text-sm text-ink`, segnaposto `ink-subtle`, hover bordo `ink-subtle`, focus bordo `accent` con anello senza scostamento, disabled `bg-surface-hover text-ink-subtle cursor-not-allowed` |
| `.btn` | `inline-flex items-center justify-center gap-2 rounded-control px-4 py-2 text-sm font-medium transition-colors`, disabled `opacity-50 cursor-not-allowed` |
| `.btn-primary` | `.btn` + `bg-accent text-on-accent`, hover e pressione `bg-accent-hover` |
| `.btn-secondary` | `.btn` + `border border-line-strong bg-surface text-ink`, hover `bg-surface-hover`, pressione `bg-line` |
| `.btn-sm` | `px-3 py-1.5` |
| `.btn-text` | `rounded-control px-1 text-sm text-ink-muted`, hover `text-ink` |
| `.btn-text-danger` | `.btn-text`, hover `text-danger-ink` |
| `.btn-icon` | 36×36 `rounded-control text-ink-muted`, hover `bg-surface-hover text-ink`, pressione `bg-line` |
| `.checkbox` | 16×16, `accent-accent`, disabled `cursor-not-allowed` |
| `.section-title` | `text-xs font-semibold uppercase tracking-wide text-ink-muted` |
| Pillola filtro | `rounded-full px-3 py-1.5 text-xs font-medium` (in `ActionBar`, non è una ricetta) |

Non esistono componenti Vue di base per pulsanti e campi: le ricette CSS
bastano. L'unico componente di base è `BaseDialog` (§6.2).


### 6.13 Visualizzatore (`ViewerDialog`, `ViewerToolbar`, `PdfViewer`)

Codice in `client/src/viewer/`, caricato pigramente alla prima apertura.
Architettura in `docs/studi/VIEWER.md` §18.

**`ViewerDialog`**: `BaseDialog` con `width="full"`, `testid="viewer-dialog"`,
titolo = nome del file. Colonna: barra (48px) sopra, barra di ricerca
(quando aperta), poi una riga con pannello laterale e documento
(`flex-1`). All'apertura il focus va sul documento (`data-autofocus`); `Esc`
o ✕ chiudono e il focus torna alla riga o al pulsante che l'ha aperto. Mentre
è aperto, le azioni di zoom del menu vanno al documento (§7.7) e le
scorciatoie dell'elenco tacciono.

**`ViewerToolbar`** (`viewer-toolbar`): `h-12 border-b border-line bg-surface
shadow-raised`, gruppi con `gap-2`/`sm:gap-4`.

| Zona | Contenuto |
|---|---|
| pannello | pulsante `viewer-sidebar-toggle` (icona del pannello) a sinistra del titolo, `aria-pressed`, `aria-controls`; acceso = `bg-accent-soft text-accent-ink` |
| titolo | icona documento su `danger-bg` (da `sm`), `h2` `text-sm font-semibold` troncato con il nome intero nel `title` |
| navigazione (`role="group"`) | ‹ (`viewer-prev`), campo pagina `w-14 tabular-nums` (`viewer-page-input`, `Invio` o uscita confermano; numero inesistente → torna alla pagina corrente), «di N» (`viewer-page-total`), › (`viewer-next`). Con le etichette di pagina del documento (`/PageLabels`, solo se diverse da 1, 2, 3…) il campo, largo `w-16`, mostra l'etichetta («iii») e accetta etichetta o numero; accanto «(3 di 120)» con la posizione vera; `aria-label` «Pagina corrente (etichetta o numero)», annuncio «Pagina iii (3 di 120)» |
| zoom (`role="group"`) | − (`viewer-zoom-out`), menu `viewer-zoom-select` che mostra sempre la percentuale corrente e offre «Automatico», «Larghezza pagina», «Pagina intera», «Dimensione reale» e i passi 25–400 %, + (`viewer-zoom-in`) |
| rotazione (`role="group"`) | ↺ / ↻ (`viewer-rotate-ccw`, `viewer-rotate-cw`): ruotano la **vista**, il file non cambia |
| ricerca | lente (`viewer-find-toggle`), `aria-pressed`, `aria-keyshortcuts="Control+F"`, disattivata finché il documento non è pronto; accesa come il pulsante del pannello |
| chiusura | ✕ (`viewer-close`, 20px) |

Pulsanti `.btn-icon` 32px; `title` e `aria-label` uguali; `aria-keyshortcuts`
su zoom e chiusura. Una regione `aria-live` nascosta (`viewer-announcer`)
annuncia pagina confermata, zoom e rotazione. A 800×600 la barra entra senza
scorrimento orizzontale anche con i pulsanti di pannello e ricerca
(verificato in e2e): il menu «Altro» di §13.1 non è servito.

| Stato | Aspetto |
|---|---|
| apertura | comandi `disabled` (`opacity-50`, `cursor-not-allowed`) tranne ✕ |
| limiti | ‹ a pagina 1, › all'ultima, − a 25 %, + a 400 % disattivati |
| hover / focus / active | quelli di `.btn-icon` e dei campi (§6.12), anello unico |

**`PdfViewer`** (`viewer-document`): tavolo `bg-desk`, contenitore assoluto
scorrevole e focalizzabile con `aria-label` «Documento nome» e `aria-busy`
durante l'apertura. Pagine bianche con bordo `line`, ombra dei token, 16px
fra l'una e l'altra; selezione del testo in `accent` al 30 %, link in hover
`accent` al 15 %, link a fuoco con anello `focus`.

| Stato | Aspetto |
|---|---|
| apertura (`viewer-loading`) | scheletro del foglio in rapporto A4 (`aspect-sheet`), `motion-safe:animate-pulse`, `role="status"` con testo nascosto |
| pronto | pagine disegnate da pdf.js; strato 5 (`.pdfix-overlay`) vuoto sopra ciascuna |
| errore (`viewer-error`, `data-error`) | scheda `bg-surface rounded-panel border-line shadow-overlay` centrata, titolo, messaggio `role="alert"`, «Riprova» (secondario) e «Chiudi» (primario) |
| pagina non disegnabile | messaggio in scala dentro la pagina, le altre continuano |
| documento protetto (`viewer-password`) | scheda come quella d'errore al posto del foglio (vedi sotto) |

**`ViewerPassword`** (`viewer-password`, `data-reason` `need`/`incorrect`):
scheda `bg-surface rounded-panel border-line shadow-overlay`, `max-w-md`,
icona del lucchetto in un quadrato `bg-accent-soft text-accent-ink`, titolo
«Documento protetto», descrizione con il nome del file. Campo `.field`
`type="password"` con `autocomplete="off"` e pulsante occhio (36px, dentro il
campo a destra, `aria-pressed`, nome «Mostra la password»). Sotto il campo la
nota sulla riservatezza (`text-xs text-ink-muted`: la password apre solo la
vista, non si salva né si registra, il file resta protetto) — è l'avvertenza
dichiarata prima dell'azione di §11. Password errata: la nota lascia il
posto a «Password errata…» in `danger-ink` con `role="alert"`, il campo ha
`aria-invalid` e torna vuoto e a fuoco. Pulsanti «Annulla» (secondario,
chiude il visualizzatore) e «Apri» (primario, disattivato a campo vuoto,
«Verifica…» mentre pdf.js controlla). Il focus entra nel campo.

**`ViewerSidebar`** (`viewer-sidebar`): `aside` `w-60` (240px, al massimo
85 % della finestra), `bg-surface border-r border-line`. In alto le schede a
pillola come le tab di `ActionBar` (`role="tab"`, attiva `bg-accent
text-on-accent`, frecce ←/→): «Miniature» sempre, «Indice» solo se il
documento ne ha uno. Da 960px in su sta accanto al documento e parte aperto;
sotto si sovrappone (`absolute z-30 shadow-overlay`, velo `bg-scrim` `z-20`
che lo chiude al clic), parte chiuso e si chiude con Esc o dopo aver scelto
una pagina. Aperto/chiuso e scheda si ricordano per la sessione dell'app.
In apertura del documento mostra caselle vuote (`motion-safe:animate-pulse`)
al posto delle miniature.

**`ViewerThumbnails`** (`viewer-thumbnails`, `role="listbox"`): fondo
`bg-desk` come il tavolo; ogni opzione (`viewer-thumbnail`, `role="option"`,
`aria-label` «Pagina n», `aria-selected` sulla corrente) è una casella di
120px di larghezza con il rapporto della pagina 1, foglio bianco con bordo
`line` e `shadow-raised` (hover `shadow-raised-hover`), numero `text-xs
tabular-nums` sotto. Corrente: `ring-2 ring-accent ring-offset-2
ring-offset-desk` e numero `font-semibold text-accent-ink`. Opzione attiva da
tastiera: l'anello di focus del sistema intorno alla miniatura (offset 4px),
solo con `:focus-visible` sulla lista. Lista virtualizzata: si vedono subito
le caselle bianche, le miniature arrivano a due alla volta.

**`ViewerOutline`** (`viewer-outline`, `role="tree"`): fondo `bg-surface`,
voci `text-sm` su una riga troncata (titolo intero nel `title`), rientro di
12px per livello, freccia di apertura `text-ink-subtle` (ruota di 90°),
numero di pagina `text-xs tabular-nums text-ink-subtle` a destra; hover
`surface-hover`; voce corrente `bg-accent-soft text-accent-ink`
(`aria-current`); grassetto e corsivo del PDF rispettati; focus con l'anello
rientrato (`-outline-offset-2`).

**`ViewerFind`** (`viewer-find`, `role="search"`): striscia sotto la barra,
`bg-surface border-b border-line`, `px-2 sm:px-3 py-2`, che **va a capo**
invece di scorrere. Campo con lente (`viewer-find-input`), stato a destra
(`text-xs tabular-nums text-ink-muted`: «Ricerca…», «3 di 12», «12
risultati», «Nessun risultato»), ‹ › 32px (disattivati senza risultati),
interruttori a pillola con bordo `line-strong` (spenti) o `bg-accent
text-on-accent` (accesi, `aria-pressed`): «Maiuscole/minuscole», «Parola
intera», «Evidenzia tutte» (acceso in partenza); ✕. Documento senza testo:
riga a tutta larghezza con icona informativa `info-ink` e il messaggio che
cita l'OCR come funzione che PDFix oggi non offre. Sul foglio: tutte le
corrispondenze `find-match` al 35 % con sottolineatura `find-match-line`,
la corrente `find-current` al 45 % con contorno `find-current-line`.

**`ViewerCompare`** (`viewer-compare`, 2026-12-07, VIEWER V.13): si apre da
«Confronta» nel banner di successo. `BaseDialog` `width="full"`. Barra
`viewer-compare-toolbar` come quella del visualizzatore (`h-12`, `surface`,
`shadow-raised`): icona delle frecce opposte su `accent-soft`, titolo «Prima
e dopo: nome», interruttore a pillola «Sincronizza» (`viewer-compare-sync`,
`aria-pressed`; acceso `bg-accent text-on-accent`, spento bordo
`line-strong`, come quelli della ricerca), ✕ (`viewer-compare-close`).
Sotto, due pannelli `ViewerComparePane` affiancati con un bordo `line` fra
loro, ognuno con una testata `h-11`: etichetta a pillola «Prima»
(`surface-hover`, `ink-muted`) o «Dopo» (`accent-soft`, `accent-ink`), nome
del file, «Pagina n di N» (da `sm`), gruppo zoom − % + con `btn-icon` 32px e
`aria-label` che dice il lato. Ogni pannello è un `PdfViewer` con il suo
tavolo `bg-desk`. Sotto i 960px CSS (come il pannello laterale) i pannelli si
alternano: nella barra compaiono due schede a pillola «Prima»/«Dopo»
(`role="tablist"`, frecce/Inizio/Fine, stile delle tab di `ActionBar`), il
pannello non scelto resta aperto ma `invisible` e `inert` (tornare indietro
non lo ricarica) e un annuncio dice quale si vede. A 800×600 né la pagina né
la barra scorrono in orizzontale (e2e). Con «Sincronizza» acceso, scorrere,
cambiare zoom o usare le scorciatoie del menu in un pannello porta l'altro
alla stessa pagina e allo stesso punto; la rotazione della vista resta per
pannello. Esc chiude e il focus torna a «Confronta».

### 6.14 `DonationAppeal` (invito mensile a donare)

Studio: [`studi/DONAZIONI.md`](studi/DONAZIONI.md); requisito PRD-118. Compare
una volta al mese, a finestra pronta dopo lo splash; mai sopra un altro
dialogo, il visualizzatore o un'elaborazione (aspetta che si liberino).

Anatomia: `BaseDialog` largo `xl`, `testid="donation-appeal"`,
`aria-labelledby` sul titolo e `aria-describedby` sul messaggio (sul testo del
ringraziamento nel secondo stato). Corpo scorrevole (`data-dialog-body`):

1. **Illustrazione** in una fascia `bg-accent-soft`: SVG in linea, il documento
   di PDFix in `accent`/`accent-hover` con «PDF» in `on-accent` e un cuore
   (`heart`) in un medaglione `surface`, due scintille `accent-line/40`;
   `aria-hidden`. La ✕ (`btn-icon`, etichetta «Chiudi») sta nell'angolo.
2. **Titolo** `text-xl font-semibold text-balance`: «PDFix vive grazie a chi lo
   usa».
3. **Messaggio in prima persona** (3 paragrafi `text-sm leading-6`, il primo in
   `ink`, gli altri in `ink-muted`): saluto con il numero di funzioni dal
   catalogo e i tre sistemi; valori (gratuito, AGPL‑3.0, niente pubblicità,
   account, tracciamento, file sul computer); confronto sobrio con gli
   abbonamenti degli editor commerciali, senza nomi né prezzi. Senza
   elaborazioni registrate, un quarto paragrafo generico e nessun numero.
   Chiude la **firma** «— Lorenzo, sviluppatore di PDFix».
4. **Reciprocità**: riquadro `accent-soft` con bordo `accent-line/40`, icona
   documento-con-spunta, frase in grassetto («Il mese scorso PDFix ha portato a
   termine 37 elaborazioni per te», altrimenti il totale) e nota «Il conteggio
   è tenuto solo su questo computer». Solo con un numero > 0.
5. **Tre punti** con icona in un cerchio `accent-soft`: «Nessuna pubblicità»,
   «I tuoi file restano tuoi», «Aggiornamenti per tutti».
6. **In arrivo**: icona scintille, etichetta in `ink`, testo dalla chiave
   `appeal.upcoming.<UPCOMING_FEATURE>`; la riga sparisce se la chiave manca.

Piè fisso (sempre visibile): gruppo `role="group"` «Scegli il tuo contributo»
con la nota «Si apre PayPal nel browser, con l'importo già impostato»; quattro
pulsanti-importo (5, 10, 25, 50 €) con importo `text-lg tabular-nums` ed effetto
in `text-xs ink-muted`. Il 10 € è «Suggerito»: bordo `accent`, fondo
`accent-soft`, ombra `raised`, distintivo `bg-accent text-on-accent` (mai «il
più scelto»: PDFix non lo sa). Sotto, a pari evidenza, «Altro importo» e «Non
ora» (`btn-secondary`, due colonne uguali); poi la nota `text-xs` «Questo
messaggio compare una volta al mese. PDFix funziona allo stesso modo, che tu
doni o no.».

Layout: fino a 1279px una colonna (576px), importi 2×2, punti su tre colonne
da `sm`. Da 1280px (`xl`) il dialogo passa a 768px: lettera a sinistra (riga
sui 65–75 caratteri), riquadro di reciprocità, punti in colonna e «in arrivo»
a destra (14rem), importi in una fila di quattro. Con finestre basse
(`short:` = `max-height: 720px`, quindi 800×600) fascia dell'illustrazione,
spaziature e pulsanti-importo si compattano: a 600px il messaggio scorre e il
piè con importi, «Non ora» e nota resta visibile. Nessuno scroll orizzontale.

Stati:
- **Richiesta** (iniziale): focus sul 10 € (`data-autofocus`); `Tab` raggiunge
  gli altri importi, «Altro importo», «Non ora», la ✕.
- **Invio in corso**: importi e «Altro importo» `disabled` (`opacity-60`) finché
  il main risponde; «Non ora» resta attivo.
- **Ringraziamento** dopo un importo o «Altro importo»: «Grazie, davvero.», la
  pagina si è aperta nel browser, «PDFix non riceve conferme del pagamento: non
  sa e non registra se hai donato», firma; piè con «Chiudi» (`btn-primary`),
  che riceve il focus. Non si chiude da solo.
- **Errore**: se il browser non si apre, avviso `role="alert"` (`danger-*`) che
  rimanda a Informazioni → Donazioni; nessun ringraziamento.
- Hover: bordo `accent-line` e fondo `surface-hover` sugli importi, ombra
  `raised-hover` sul suggerito; pressione `scale(0.98)`; focus con l'anello
  unico (§8.2).

Chiusura: «Non ora», ✕, `Esc`, clic sul velo; il focus torna dove era. Con
l'invito aperto le scorciatoie globali e le azioni di menu tacciono.

Limiti di tono (DONAZIONI §2.1): niente conti alla rovescia, urgenza, senso di
colpa, riprova sociale inventata; «Non ora» mai attenuato né nascosto.

---

## 7. Pattern di interazione

### 7.1 Caricamento e trascinamento

- Tre ingressi equivalenti: uploader (clic, `Invio`, `Spazio`),
  trascinamento, `Ctrl/Cmd+O` (anche dal menu). Ogni nuovo ingresso di file
  deve passare da `useDocuments.add` (duplicati scartati).
- Il riscontro del trascinamento è sul solo bersaglio (bordo e sfondo
  d'accento), non sulla finestra intera.
- Durante un'elaborazione l'uploader è disattivato.

### 7.2 Riordino

- Col puntatore solo tramite la maniglia (`handle=".drag-handle"`): il resto
  della riga resta selezionabile e cliccabile.
- Fantasma al 30 %, riassestamento 150 ms (0 con movimento ridotto),
  numerazione aggiornata.
- Da tastiera: `↑`/`↓` sulla maniglia, `Alt+↑`/`Alt+↓` da qualunque controllo
  della riga; il focus segue la riga e la nuova posizione viene annunciata.
  Regola per il nuovo: ogni lista riordinabile offre gli stessi tasti e lo
  stesso annuncio.

### 7.3 Comandi dal catalogo

- I comandi sono generati dal catalogo, raggruppati in sei famiglie
  (`documento`, `pagine`, `impaginazione`, `contenuto`, `moduli`, `sicurezza`).
- Eseguibilità calcolata sul client (`isRunnable`): numero di file, estensioni.
  Il motivo dell'indisponibilità, tradotto, sta nel `title` della card.
- Le funzioni disattivate nelle preferenze spariscono; un gruppo vuoto non
  mostra la tab.

### 7.4 Dialoghi generati dal catalogo

- Un dialogo per operazione con parametri; i controlli si scelgono dal `type`
  del parametro (§6.6). Un tipo nuovo si aggiunge in `OperationDialog.vue` e
  vale per tutte le operazioni.
- Il pulsante di conferma porta il nome dell'azione.
- Ogni dialogo nuovo si costruisce su `BaseDialog` (§6.2): ruolo, focus,
  `Esc` e chiusura dal velo vengono da lì. Mai chiudere per un gesto iniziato
  nel pannello.
- Parametri dinamici: se il descrittore dichiara `inspect`, il dialogo legge il
  documento e aggiunge i campi (es. i campi di un modulo); la conferma resta
  disattivata durante la lettura.
- Dopo la conferma si apre la finestra di salvataggio nativa; l'annullamento lì
  non produce errori (`result.canceled`).

### 7.5 Esito

- Un solo esito alla volta sotto i comandi: avanzamento → successo o errore.
- Il successo riporta percorso, pagine, dimensione e conformità PDF/A.
- Gli errori del motore arrivano come codice stabile più parametri e sono
  tradotti nella lingua dell'interfaccia (`client/src/lib/errors.js`, §9);
  senza traduzione si mostra il messaggio italiano di riserva.
- Esiti annunciati dalle regioni vive di `StatusBanner`. Nessun toast, nessun
  suono, nessuna notifica di sistema.

### 7.6 Preferenze

- Bozza + Salva/Annulla per il dialogo; la lingua si cambia anche
  dall'intestazione con effetto immediato e persistente, e cambia anche le
  voci del menu, le finestre di sistema e lo splash dell'avvio successivo.
- Tema: «Come il sistema» segue `prefers-color-scheme` anche a caldo;
  `color-scheme` sulla radice allinea i controlli nativi; le barre di
  scorrimento seguono i token del tema (§4.10.1).
  Il colore di fondo della finestra nativa segue il tema scelto (anche al
  salvataggio), quindi l'avvio in tema scuro non ha più il lampo chiaro.

### 7.7 Tastiera

| Tasto | Effetto |
|---|---|
| `Ctrl/Cmd+O` | aggiungi file |
| `Ctrl/Cmd+,` | impostazioni |
| `Ctrl/Cmd+Backspace` | svuota elenco (menu *File*, tutte le piattaforme; in un campo di testo su Windows e Linux cancella una parola, perché lì la pagina riceve il tasto per prima) |
| `Esc` | chiude il dialogo in primo piano |
| `Tab` / `Maiusc+Tab` | percorre intestazione, uploader, maniglie, ✕, «Svuota», tab, PDF/A, card attive; nei dialoghi resta nel pannello |
| `Invio` / `Spazio` sull'uploader | apre la scelta dei file |
| `↑`/`↓` sulla maniglia, `Alt+↑`/`↓` sulla riga | sposta il file |
| Frecce sul riquadro firma | sposta la firma; `Maiusc` per passi ampi |
| `+`/`−` o `Alt`+frecce sul riquadro firma | ridimensiona la firma; `Maiusc` per passi ampi |
| `Ctrl/Cmd+0`, `Ctrl/Cmd+Più` (anche `Ctrl/Cmd+=`), `Ctrl/Cmd+-` | menu *Visualizza*, su tutte le piattaforme: ruoli `resetZoom`, `zoomIn`, `zoomOut` sullo zoom di Chromium. **Con il visualizzatore aperto** le stesse voci (stessi acceleratori) inviano `menu:action` `zoom-reset`/`zoom-in`/`zoom-out` e cambiano lo zoom del **documento** (`Ctrl/Cmd+0` = dimensione reale, 100 %) |
| `Invio` o doppio clic sulla riga PDF, occhio | apre il visualizzatore |
| `Ctrl`+rotellina sul documento | zoom del documento attorno al puntatore (mai dell'interfaccia) |
| `Inizio` / `Fine` sul documento | prima / ultima pagina |
| `←` / `→` sul documento | pagina precedente / successiva, solo se non c'è nulla da scorrere in orizzontale |
| `PgSu` / `PgGiù`, `↑` / `↓` sul documento | scorrimento nativo |
| `Invio` nel campo pagina | va alla pagina |
| `Ctrl/Cmd+F` col visualizzatore aperto | apre la barra di ricerca o rimette il focus nel campo (testo selezionato). Nessuna voce del menu usa il tasto: lo gestisce il renderer su tutte le piattaforme |
| `Invio` / `Maiusc+Invio` nel campo di ricerca, `F3` / `Maiusc+F3`, `Ctrl/Cmd+G` / `Ctrl/Cmd+Maiusc+G` | risultato successivo / precedente |
| `Esc` nella barra di ricerca o nel pannello sovrapposto | chiude la barra o il pannello, non il visualizzatore |
| `↑`/`↓`, `PgSu`/`PgGiù`, `Inizio`/`Fine` sulle miniature | scelgono la miniatura; `Invio`/`Spazio` vanno alla pagina |
| `↑`/`↓` sull'indice; `→` apre o entra, `←` chiude o sale; `Inizio`/`Fine` | percorrono l'albero; `Invio`/`Spazio` vanno alla voce |
| `←`/`→` sulle schede del pannello | Miniature ↔ Indice |

Il menu applicativo esiste su tutte le piattaforme (`menu-template.js`): su
macOS nella barra di sistema, su Windows e Linux con la barra nascosta, solo
per le scorciatoie. È ricostruito quando cambia la lingua. Su Windows e Linux
le scorciatoie del menu scattano solo se la pagina non ha già gestito il tasto
(`menu.js`): `Ctrl+O` e `Ctrl+,` restano del renderer.

---

## 8. Accessibilità

Obiettivo: WCAG 2.2 livello AA in entrambi i temi. Con la revisione del
2026-12-06 il flusso si completa da tastiera, i dialoghi sono modali veri, gli
esiti sono annunciati e tutte le coppie di colore misurate superano le soglie
(§8.5). Restano i debiti di §14.

### 8.1 Tastiera

- Raggiungibili: controlli dell'intestazione, uploader, maniglie di riordino,
  ✕ delle righe, «Svuota elenco», tab, interruttore PDF/A, card attive, tutti
  i controlli dei dialoghi, frecce di pagina e riquadro della firma.
- Il ridimensionamento della firma ha l'alternativa da tastiera (`+`/`−`,
  `Alt`+frecce); la maniglia col puntatore resta fuori dall'ordine di `Tab`,
  di proposito.
- Non raggiungibili: le card disattivate, e quindi il loro motivo (D24).
- Dialoghi: il focus entra all'apertura, resta intrappolato e torna al
  comando che li ha aperti (§6.2).

### 8.2 Focus visibile

- Un solo anello per tutta l'interfaccia, in `style.css`: `:focus-visible {
  outline: 2px solid rgb(var(--focus)); outline-offset: 2px }`. Il contorno
  non occupa spazio, quindi comparire e sparire non sposta nulla.
- `.field` lo porta a scostamento 0 e aggiunge il bordo `accent`; il riquadro
  della firma lo rientra (`-outline-offset-2`) perché sta dentro il foglio.
- Contrasto dell'anello: 5,17:1 su `surface` in chiaro, 7,02:1 in scuro
  (§8.5).
- Nei dialoghi intestazione e piè stanno fuori dall'area che scorre: un campo
  focalizzato non finisce sotto di loro (2.4.11).

### 8.3 Etichette e semantica

| Elemento | Stato |
|---|---|
| Campi dei parametri | `label for` collegata, aiuto con `aria-describedby` |
| Campi delle preferenze | `label for` per numero e scelta, checkbox dentro `label`; aiuto e intervallo con `aria-describedby` |
| Selettore lingua | `aria-label` tradotto; ogni opzione con il proprio `lang` |
| Pulsanti icona | `aria-label` tradotto (più `title`); impostazioni con `aria-keyshortcuts` |
| Frecce pagina della firma | `aria-label` tradotto |
| Tab di gruppo | `nav aria-label` + `aria-pressed`: corretto come gruppo di filtri |
| Icone decorative | `aria-hidden="true"` su tutte le SVG |
| Elenco file | `<section aria-labelledby>`, `<ol>`/`<li>`, maniglia `role="button"` con nome «Sposta nome» |
| Card in esecuzione | `aria-busy="true"` |
| Dialoghi | `role="dialog"`, `aria-modal`, `aria-labelledby`, `aria-describedby` dove c'è una descrizione |
| Banner | regioni `role="status"` (avanzamento, successo) e `role="alert"` (errore) sempre presenti |
| Lettura e diagnostica nei dialoghi | `role="status"`; errore di lettura `role="alert"` |
| Lingua del documento | `lang` della radice aggiornato a ogni cambio di lingua (`useI18n.setLanguage`); `index.html` parte da `it` |
| Riquadro firma | `role="application"` con `aria-label` = istruzioni; posizione e dimensione annunciate in una regione viva |

### 8.4 Bersagli

Applicazione desktop da mouse: il riferimento è 2.5.8 (minimo 24×24 px CSS).
Pulsanti icona dell'intestazione 36×36, maniglie e ✕ delle righe 32×32, frecce
di pagina 32×32, tab ~28px di altezza: conformi. La maniglia di
ridimensionamento della firma è un punto di 12px con area di presa di 24×24,
e ha l'alternativa da tastiera (2.5.7).

### 8.5 Contrasto — rapporti calcolati

Calcolati con la formula WCAG 2.x sui valori RGB dei token di
`client/src/style.css`. Soglie: 4,5:1 testo normale, 3:1 testo grande ed
elementi non testuali (bordi dei controlli, anello di focus, icone
informative).

| Coppia (uso) | Chiaro | Scuro | Esito |
|---|---|---|---|
| `ink` su `surface` (titoli, nomi file, testo dei campi) | 17,85 | 16,30 | ✔ |
| `ink` su `canvas` (titolo dell'elenco) | 17,06 | 18,41 | ✔ |
| `ink-muted` su `surface` (secondario, aiuti, uploader) | 7,58 | 12,02 | ✔ |
| `ink-muted` su `canvas` (tab inattive, PDF/A spento) | 7,24 | 13,59 | ✔ |
| `ink-muted` su `surface-sunken` (riquadro motore) | 7,24 | 13,59 | ✔ |
| `ink-muted` su `surface-hover` (hover dei pulsanti icona) | 6,92 | 9,85 | ✔ |
| `ink-muted` su `accent-soft` (uploader in hover) | 6,96 | 9,90 | ✔ |
| `ink-subtle` su `surface` (dimensioni file, versioni, segnaposto) | 4,76 | 6,96 | ✔ |
| `ink-subtle` su `canvas` (piè di pagina) | 4,55 | 7,87 | ✔ (di poco in chiaro) |
| `accent-ink` su `surface` («Clicca per caricare») | 6,70 | 7,02 | ✔ |
| `accent-ink` su `accent-soft` (icone delle card, uploader in hover) | 6,16 | 5,78 | ✔ |
| `on-accent` su `accent` (primario, tab attiva con contatore) | 5,17 | 5,17 | ✔ |
| `on-accent` su `accent-hover` | 6,70 | 6,70 | ✔ |
| `info-ink` su `info-bg` (avanzamento) | 8,01 | 10,34 | ✔ |
| `success-ink` su `success-bg` (esito e dettaglio) | 6,81 | 12,30 | ✔ |
| `danger-ink` su `danger-bg` (errore, icona PDF) | 5,91 | 8,51 | ✔ |
| `danger-ink` su `surface` (errore di lettura, hover distruttivi) | 6,47 | 9,41 | ✔ |
| `warn-ink` su `canvas` (avviso) | 4,80 | 12,08 | ✔ |
| `pdfa-ink` su `pdfa-bg` (PDF/A acceso, icona) | 5,21 | 9,94 | ✔ |
| `line-strong` su `surface` / `field` (bordi dei campi, secondari, uploader) | 3,50 / 3,50 | 3,75 / 4,24 | ✔ |
| `line-strong` su `canvas` (interruttore PDF/A spento) | 3,35 | 4,24 | ✔ |
| `pdfa-line` su `surface` (punto PDF/A) | 3,77 | 7,04 | ✔ |
| `accent-line` su `surface` (bordo card in esecuzione, riquadro firma) | 3,68 | 4,85 | ✔ |
| `focus` su `surface` / `canvas` / `field` | 5,17 / 4,94 / 5,17 | 7,02 / 7,93 / 7,93 | ✔ |
| slate-600 su bianco (messaggio sul foglio della firma) | 7,58 | 7,58 | ✔ |
| `ink` su `desk` (testo sul tavolo del visualizzatore) | 14,48 | 18,41 | ✔ |
| `accent-ink` su `desk` (numero della miniatura corrente) | 5,44 | 7,93 | ✔ |
| `accent` su `desk` (anello della miniatura corrente) | 4,19 | 3,90 | ✔ (≥ 3:1) |
| `ink` su `accent-soft` (frase di reciprocità, importo suggerito) | 16,40 | 13,41 | ✔ |
| `accent` su `surface` (bordo dell'importo suggerito) | 5,17 | 3,45 | ✔ (≥ 3:1) |
| `heart` su `surface` / `accent-soft` (cuore dell'invito, grafica) | 4,70 / 4,32 | 6,63 / 5,46 | ✔ (≥ 3:1) |
| `accent-ink` su `accent-soft` (voce corrente dell'indice, pulsanti accesi della barra) | 6,16 | 5,78 | ✔ |
| testo nero del PDF sotto `find-match` al 35 % (corrispondenza) | 7,64 | uguale | ✔ (il foglio è bianco in entrambi i temi) |
| testo nero del PDF sotto `find-current` al 45 % (corrispondenza corrente) | 5,45 | uguale | ✔ |
| `find-match-line` su bianco / sul fondo della corrispondenza | 5,02 / 4,40 | uguale | ✔ (≥ 3:1) |
| `find-current-line` su bianco / sul fondo della corrente | 5,18 / 4,09 | uguale | ✔ (≥ 3:1) |
| fondo `find-match` al 35 % su bianco | 1,2 | uguale | decorativo: l'indicatore è la sottolineatura, più il contatore |
| `ink-muted` su `desk` | 6,15 | 13,59 | ✔ |
| `focus` su `desk` (anello del documento a fuoco) | 4,19 | 7,93 | ✔ |
| bianco su `desk` (bordo della pagina) | 1,23 | 20,17 | decorativo in chiaro: la pagina si stacca con ombra e bordo; non è un controllo |
| `line` su `surface` (bordo di card e righe) | 1,23 | 1,72 | decorativo: la card ha anche testo e icona |
| `ink-subtle` su `surface-hover` (campo disattivato) | 4,34 | 5,71 | esente (1.4.3 esclude i controlli inattivi) |
| controlli a `opacity-50` (card, pulsanti, uploader disattivati) | — | — | esente |

Sintesi: tutte le coppie in uso superano AA in entrambi i temi. Il margine più
stretto è `ink-subtle` su `canvas` in chiaro (4,55): un testo terziario nuovo
su `canvas` va verificato. Ogni coppia nuova si aggiunge qui (§15).

---

## 9. Internazionalizzazione

- **Lingue**: italiano (predefinita e riserva) e inglese. Dizionari piatti in
  `client/src/i18n/it.js` e `en.js`, stesse chiavi (oggi 330 per lingua).
  I test di `client/tests/i18n.test.js` verificano parità delle chiavi,
  nessuna stringa vuota, meno del 10 % di voci identiche fra le lingue e
  stessi segnaposti nelle due lingue.
- **Risoluzione**: `t(chiave, riserva)` o `t(chiave, {valori})` o
  `t(chiave, riserva, {valori})` → lingua scelta → italiano → testo fornito dal
  processo principale → chiave. Una voce nuova del catalogo non appare mai
  vuota. `translate` (`useI18n.js`) è la stessa funzione, utilizzabile fuori
  dai componenti (composables, ponte inerte). Dal 2026-12-06 le chiavi sono
  389 per lingua.
- **Segnaposti**: `{nome}` sostituito dal valore omonimo
  (`files.title` → «File caricati ({count})», `status.progress`,
  `files.moved`, `placer.status`, `info.version`, `settings.range`,
  `settings.diagnostics`). I numeri entrano nella frase invece di esservi
  concatenati: l'ordine delle parole resta libero in ogni lingua.
- **Spazi dei nomi**: `app.`, `header.`, `uploader.`, `files.`, `actions.`
  (con `actions.reason.*` per i motivi di indisponibilità), `groups.`,
  `status.`, `settings.`, `info.`, `operation.`, `errors.`, `sections.`,
  `settingsFields.`, `themes.`, `operations.<name>.label|description`,
  `params.<name>.<key>.label|help|options.<valore>` (con la forma corta
  `params.<key>.…` per i parametri condivisi), `placer.`, `features.<name>.label|description`
  (funzioni dell'app disattivabili, oggi `viewer`), `viewer.` (40 chiavi:
  barra, annunci, `viewer.fit.*`, `viewer.errors.*` e `viewer.pdfjs.*`,
  queste ultime usate dall'adattatore di localizzazione di pdf.js,
  `client/src/viewer/engine/l10n.js`).
- **Errori del motore**: il motore risponde `{ok: false, code, params, error}`
  (`core/errors.js`). `engineErrorMessage` (`client/src/lib/errors.js`)
  traduce `code` con la chiave `errors.<code>` e riempie i segnaposti con
  `params`; `{operation}` e `{param}` diventano le etichette tradotte
  dell'operazione e del parametro. Le chiavi `errors.*` sono 57: 54 codici del
  motore (tutti tranne `internal`, che porta il testo della libreria) più
  `errors.generic`, `errors.diagnostics` ed `errors.dropped` dell'interfaccia.
  Un codice senza traduzione, o un rifiuto del processo principale senza
  codice, mostra `error` così com'è.
- **Regole**:
  1. Nessuna stringa visibile scritta nel template o nello script: tutto passa
     da `t()`. Fanno eccezione solo i nomi propri (PDFix, Electron, Chromium,
     Node), le sigle di standard (PDF/A-1b) e le unità (MB, GB, %).
  2. Ogni testo che dipende da numeri o nomi usa segnaposti, mai
     concatenazioni.
  3. Prevedere testi inglesi fino al 30 % più lunghi e italiani più lunghi
     dell'inglese nei verbi: per questo etichette e nomi file usano `truncate`
     e le righe di controlli `flex-wrap`.
  4. Le finestre di sistema (apri, salva), il menu applicativo e lo splash
     usano `electron/lib/strings.js`: una schermata nuova che apre dialoghi
     nativi deve aggiungere lì le sue stringhe, in entrambe le lingue.
- **Lingua del documento**: `setLanguage` aggiorna `document.documentElement.lang`;
  lo splash riceve la lingua nell'indirizzo e imposta il proprio `lang`.

---

## 10. Iconografia

- **Stile**: Heroicons v2 *outline* (griglia 24, tratto arrotondato,
  `stroke-linecap/linejoin="round"`), inseriti come `<svg>` in linea con
  `aria-hidden="true"`: nessuna libreria, nessun font di icone, nessuna rete.
  Un'eccezione *solid* 20px: l'icona del documento nella riga file.
- **Inventario**:

| Icona | Dove | Dimensione | Tratto |
|---|---|---|---|
| informazioni (cerchio con i) | header | 20 | 1.75 |
| ingranaggio | header | 20 | 1.75 |
| nuvola con freccia | uploader | 40/48 | 1.5 |
| due linee (maniglia) | riga file | 20 | 1.75 |
| documento pieno | riga file | 20 | — (solid) |
| ✕ | riga file (16), chiudi Settings (20) | 16 / 20 | 2 / 1.75 |
| sei icone di gruppo | card di comando | 20 | 1.75 |
| spinner (cerchio + spicchio) | card in esecuzione, banner di avanzamento | 16 | 2.5 |
| spunta in un cerchio, avviso in un cerchio | banner di successo ed errore | 20 | 1.75 |
| chevron sinistra/destra | frecce di pagina della firma e del visualizzatore | 16 | 2 |
| occhio | riga file (Visualizza) | 20 | 1.75 |
| meno / più | zoom del visualizzatore | 16 | 2 |
| freccia circolare antioraria / oraria | rotazione della vista | 16 | 2 |
| ✕ | chiusura del visualizzatore | 20 | 1.75 |
| logo dell'app (PNG) | header 44/48, informazioni 64, splash 96 | — | — |

- **Regole**: un simbolo per gruppo, non per operazione; icone sempre
  accompagnate da testo o da un nome accessibile; colore da `currentColor`;
  nessuna emoji come icona. Tratto: 1.5 per le icone ≥24px, 1.75 per quelle da
  20px, 2 o più per quelle ≤16px.

---

## 11. Testi e tono della microcopia

- Etichette dei comandi: verbo + oggetto («Unisci PDF», «Estrai pagine»,
  «Blocca il modulo»).
- Pulsante di conferma = nome dell'azione; «Annulla» per uscire senza effetti;
  «Chiudi» per i pannelli informativi.
- Aiuti: una frase, con l'esempio concreto quando c'è una sintassi
  («`1-3,7,10-`. «1-» significa tutte»).
- Stato d'attesa con i puntini di sospensione tipografici (`…`).
- Virgolette caporali «» in italiano, “” in inglese; apostrofo tipografico `’`.
- Avvertenze sui rischi (password, censura, firma) dichiarate prima
  dell'azione, nel testo d'aiuto del parametro.
- Nomi accessibili con l'oggetto: «Rimuovi nome.pdf», «Sposta nome.pdf», non
  solo «Rimuovi».

---

## 12. Regole per le nuove schermate

Lista di controllo da soddisfare prima di considerare finita una schermata o un
componente. È la traduzione visiva della Definition of done (PLAN §13).

**Struttura**
- [ ] Nasce dal catalogo o dallo schema se il contenuto è un elenco di
      operazioni, parametri o preferenze; mai un elenco scritto a mano.
- [ ] Usa solo i token di §4.1–4.2 (classi semantiche, niente palette
      Tailwind diretta né varianti `dark:`); nessun colore nuovo senza token e
      ruolo documentati qui.
- [ ] Raggi: `rounded-control` per i controlli, `rounded-panel` per i
      contenitori, pillola per filtri.
- [ ] Ombre: `shadow-raised` per elementi cliccabili, `shadow-overlay` +
      `border-line` per pannelli sovrapposti.
- [ ] Spaziature dalla scala di §4.5; nessun valore arbitrario `[...]`
      (misure ricorrenti si nominano in `tailwind.config.js`).
- [ ] Tipografia dalla scala di §4.4; nessun testo sotto i 12px.

**Stati**
- [ ] Ogni controllo ha default, hover, focus-visible, active (se rilevante),
      disabled, e dove serve loading ed errore, in entrambi i temi: le ricette
      di §6.12 li danno già.
- [ ] Il focus è l'anello unico di §8.2; non va tolto né ridisegnato.
- [ ] I controlli disattivati spiegano il perché in modo raggiungibile anche da
      tastiera (testo visibile o `aria-describedby`), non solo nel `title`.
- [ ] Stato vuoto che insegna cosa fare, non «niente qui».

**Layout**
- [ ] Verificata a 800×600 (zoom 100 % e 125 %) e a 1920×1080, temi chiaro e
      scuro; nessuno scorrimento orizzontale.
- [ ] I testi lunghi si troncano (nomi, con il testo intero nel `title`) o
      vanno a capo (messaggi), mai escono dal contenitore.

**Accessibilità**
- [ ] Tutto raggiungibile e azionabile da tastiera; ogni trascinamento ha
      un'alternativa da tastiera con annuncio del risultato.
- [ ] Ogni controllo ha un'etichetta visibile o un `aria-label` tradotto.
- [ ] Contrasto ≥4,5:1 per il testo, ≥3:1 per bordi di campo, icone
      informative e anelli di focus, verificato in entrambi i temi e
      registrato in §8.5.
- [ ] Dialoghi costruiti su `BaseDialog`.
- [ ] Esiti annunciati (`role="status"` / `role="alert"`, regioni presenti
      prima del contenuto).
- [ ] Movimento con le durate dei token e, se sposta o scala, `motion-safe:`.

**Testo**
- [ ] Nessuna stringa visibile fuori dai dizionari; chiavi presenti in `it.js`
      e `en.js`, con gli stessi segnaposti.
- [ ] Tono di §2.2 e §11.

**Vincoli di progetto (vincono su ogni gusto)**
- [ ] Nessuna risorsa di rete (la CSP le blocca comunque); font e icone, se
      aggiunti, nel bundle.
- [ ] Nessuna libreria di componenti aggiunta senza necessità: il renderer è
      Vue 3 + Tailwind senza altro (`vuedraggable` è l'unica dipendenza UI).
- [ ] Test di componente (`client/tests`) ed end-to-end (`e2e/`); la suite e2e
      gira sempre sotto display virtuale (`npm run test:e2e` su Linux si
      avvolge da sé in `xvfb-run -a`).

---

## 13. Superfici future: visualizzatore ed editing

Questa sezione dà **solo la direzione di design**. Architettura, librerie e
rendering sono in `docs/studi/VIEWER.md` e `docs/studi/EDITING.md`. Dove i due
documenti e questo brief divergono sul comportamento visibile, si allinea il
brief con una revisione esplicita (§15). Roadmap: visualizzatore negli Sprint
9A/9B, editing negli Sprint 10–23. Ogni pagina del visualizzatore ha cinque
strati (VIEWER §8): i primi quattro sono di pdf.js (canvas, testo,
annotazioni, editor nativo disattivato); tutto ciò che PDFix disegna sopra la
pagina — firma, maniglie, oggetti dell'editor, aree di ritaglio — sta nel
quinto, l'overlay registrato con `registerOverlay`, ed è quindi materia di
questo brief.

### 13.0 Principi comuni

1. **Stessa famiglia visiva.** Stessi ruoli di colore, raggi, tipografia e
   icone Heroicons outline. Le nuove superfici sono più dense della pagina
   principale, non diverse.
2. **Il documento al centro, gli strumenti ai bordi.** Il visualizzatore e
   l'editor usano tutta la larghezza della finestra, non la colonna da 896px.
3. **Il foglio resta bianco** in entrambi i temi (come in `SignaturePlacer`);
   cambia solo il «tavolo» attorno: token `desk` (**adottato** il 2026-12-06,
   §4.1: slate-200 in chiaro, slate-950 in scuro; contrasti in §8.5), con il
   foglio ombreggiato e bordo `line`. Un'eventuale modalità «pagina invertita» per la
   lettura notturna è un'opzione dell'utente, mai il comportamento
   predefinito.
4. **Rendering locale**, come già fa `lib/preview.js` con pdf.js: nessuna
   pagina esce dal computer, e l'interfaccia può ripeterlo.
5. **Ogni gesto di puntatore ha un equivalente da tastiera**, come le frecce
   del riquadro firma.
6. **Il catalogo resta la fonte**: le operazioni lanciate dal visualizzatore
   (ruota, estrai, elimina pagine selezionate) sono le stesse del catalogo, con
   i parametri precompilati dalla selezione, non funzioni parallele.

### 13.1 Visualizzatore PDF interno

**Struttura** (da 800×600 in su):

```
┌ barra superiore ────────────────────────────────────────────────┐
│ [pannello] nome.pdf    [‹] 3 / 24 [›]   [−] 100 % [+] [adatta] [cerca] │
├──────────┬──────────────────────────────────────────────────────┤
│ Miniature│                                                       │
│ Indice   │                tavolo  +  pagine                      │
│ (tab)    │                                                       │
└──────────┴──────────────────────────────────────────────────────┘
```

(i simboli dello schema sono segnaposto; nell'interfaccia vanno icone Heroicons)

- **Barra superiore**: altezza fissa ~48px, superficie `surface`, bordo
  inferiore `line` come l'header attuale. Gruppi separati da 16px: pannello,
  navigazione, zoom, ricerca. Pulsanti icona con la ricetta `.btn-icon`
  (§6.12).
- **Pannello laterale**: larghezza 200–240px, ridimensionabile e richiudibile,
  con due schede (Miniature, Indice) nello stile pillola delle tab di
  `ActionBar`. Sotto i ~960px CSS di larghezza diventa sovrapposto
  (`z-30`, si chiude con `Esc` o al cambio di pagina).
- **Navigazione pagine**: campo numerico compatto (`w-14`, `tabular-nums`) con
  «/ N»; frecce precedente/successiva; tastiera `PgSu/PgGiù`, `Home/Fine`,
  frecce quando il documento ha il focus. La pagina corrente si riflette nella
  miniatura selezionata e nel campo.
- **Miniature**: rapporto reale della pagina, bordo `line`,
  selezionata con `ring-2 ring-accent` e numero sotto in `text-xs`
  `tabular-nums`. Generate pigramente (solo quelle visibili). Selezione multipla
  con `Ctrl`/`Maiusc` come nei gestori file, base per le operazioni sulle
  pagine. Ogni miniatura è un `button` con `aria-label` «Pagina n».
- **Zoom del documento**: preimpostati (adatta alla larghezza, adatta alla
  pagina, dimensione reale) e intervallo **25–400 %** come VIEWER RV-4, passi
  coerenti con `ZOOM_STEPS` dove possibile. Scorciatoie (uguali in VIEWER
  RV-4): `Ctrl/Cmd+=` (o `+`) ingrandisce, `Ctrl/Cmd+-` riduce, `Ctrl/Cmd+0`
  torna alla **dimensione reale (100 %)**, `Ctrl`+rotellina. Conflitto su
  tutte e tre le piattaforme: il menu applicativo esiste ovunque
  (`menu-template.js`) e il menu *Visualizza* lega `Ctrl/Cmd+0`
  (`resetZoom`), `Ctrl/Cmd+Più` più una voce nascosta `Ctrl/Cmd+=` (`zoomIn`)
  e `Ctrl/Cmd+-` (`zoomOut`) allo zoom dell'interfaccia. Su macOS
  l'acceleratore arriva prima del renderer; su Windows e Linux, con la barra
  nascosta, il renderer riceve il tasto per primo ma lo deve consumare
  esplicitamente, altrimenti scatta il ruolo del menu. Proposta, uguale per
  tutte le piattaforme: con il visualizzatore aperto le tre voci del menu
  inviano `menu:action` (`zoom-in`, `zoom-out`, `zoom-reset`) al renderer, che
  le applica al documento; senza visualizzatore restano lo zoom
  dell'interfaccia, sempre raggiungibile anche dalle preferenze. Un solo
  percorso per i tre sistemi evita di dipendere dall'ordine fra menu e pagina.
  **Realizzato il 2026-12-06** (Sprint 9A, VIEWER §18.2): il renderer
  dichiara la presenza con `viewer:presence`, il main ricostruisce il menu;
  le scorciatoie sono nei `title`/`aria-keyshortcuts` della barra e in §7.7.
- **Realizzato il 2026-12-07** (Sprint 9B, V.7–V.10; VIEWER §19): pannello
  laterale, miniature, indice, ricerca e richiesta della password come in
  §6.13. Scostamenti: il pannello è largo 240px fisso (non ridimensionabile),
  la selezione multipla delle miniature non c'è ancora, le miniature sono
  opzioni di un `listbox` (non `button`) per reggere la virtualizzazione.
- **Realizzato il 2026-12-07** (Sprint 9B, V.11–V.14; VIEWER §20): etichette
  di pagina nel campo della barra («iii (3 di 120)», §6.13), azioni sul
  risultato nel banner (§6.10) e confronto prima/dopo (`ViewerCompare`,
  §6.13). Lo stato «documento molto grande (avanzamento nel banner)» non è
  servito: su 2000 pagine la prima compare in meno di mezzo secondo dopo la
  prima apertura, lo scheletro del foglio basta.
- **Ricerca**: `Ctrl/Cmd+F` apre una barra in linea sotto la barra superiore
  (non un dialogo) con campo, contatore «3 di 12», precedente/successivo
  (`Invio`/`Maiusc+Invio`), `Esc` chiude. Evidenziazione: proposta di due
  nuovi token — corrispondenza amber-200 al 60 %, corrispondenza corrente
  amber-400 con bordo amber-600 — da verificare a 3:1 sul foglio bianco e da
  aggiungere a `style.css` e a §4.2 quando adottati. **Adottati con
  ritocchi** (§4.2, §8.5): amber-300 al 35 % con sottolineatura amber-700 per
  tutte, amber-400 al 45 % con contorno orange-700 per la corrente; con le
  trasparenze proposte il testo nero sotto la corrente scendeva a 3,2:1, e il
  bordo amber-600 non arrivava a 3:1 sul fondo ambra. Se il documento non ha testo
  (scansione) la barra lo dice e propone l'OCR quando esisterà (sprint 8).
- **Indice (outline)**: albero con `role="tree"`/`treeitem`, espandi e chiudi
  con frecce destra/sinistra, voce corrente evidenziata con `accent-soft`, come le
  card in hover. Stato vuoto: «Questo documento non ha segnalibri» con
  collegamento all'operazione «Crea segnalibri».
- **Stati**: apertura (scheletro del foglio con il rapporto della pagina, non
  uno spinner al centro), documento protetto (richiesta password in linea, con
  la stessa avvertenza di §11), pagina non rendibile (riquadro in scala con
  messaggio, come in `SignaturePlacer`), documento molto grande (avanzamento
  nel banner).
- **Movimento**: scorrimento fra pagine istantaneo sotto `motion-reduce`;
  nessuna animazione di sfogliatura.

### 13.2 Modalità di editing (tipo Acrobat Pro)

- **Ingresso esplicito**: interruttore «Visualizza / Modifica» nella barra
  superiore. In modifica compaiono barra strumenti e pannello proprietà; il
  passaggio non sposta il documento (niente salti di layout: le barre si
  sovrappongono o riservano spazio fin dall'inizio).
- **Barra strumenti**: verticale a sinistra, 44px di larghezza, oppure
  orizzontale sotto la barra superiore quando la finestra è sotto i ~960px.
  Strumento Seleziona, poi i gruppi di EDITING §6 (ognuno disattivabile dalle
  preferenze): **Commenta** (nota, evidenzia/sottolinea/barrato, disegno,
  forme, timbri, casella di testo), **Aggiungi** (testo, immagine, firma a
  mano, campi modulo, link), **Pagine**, **Modifica** (testo e immagini
  esistenti, fase 3), **Oscura** (redazione, fase 4). La firma sull'immagine
  riusa il modello di `SignaturePlacer`, portato sull'overlay del visualizzatore
  (storia V.16). Strumento attivo: `bg-accent text-on-accent`
  come la tab attiva; altri come pulsante icona. Ogni strumento ha `aria-label`,
  `title` con la scorciatoia e una lettera singola come acceleratore (V, T, I,
  …) attiva solo con il focus nel documento.
- **Pannello proprietà**: a destra, 260–300px, richiudibile; titolo con il tipo
  dell'oggetto selezionato; campi **generati da descrittori** con gli stessi
  tipi di parametro di `OperationDialog` (testo, numero, scelta, booleano,
  file), così un oggetto nuovo non richiede un pannello nuovo. Le modifiche si
  applicano dal vivo; numeri con unità esplicita (mm o pt, coerente col
  catalogo). Stato vuoto: proprietà della pagina corrente.
- **Selezione di oggetti**: contorno 1px `accent-line` + maniglie 8–12px come
  la maniglia della firma (`bg-accent border-white rounded-full`, area di presa
  24px), hover con contorno tratteggiato `accent-line`. Selezione multipla con `Maiusc`/riquadro.
  Tastiera: `Tab` scorre gli oggetti della pagina, frecce spostano (0,5 % /
  `Maiusc` 5 %, come la firma), `+`/`−` o `Alt+frecce` ridimensionano, `Canc` elimina,
  `Esc` deseleziona. Posizione e dimensione annunciate in una regione
  `aria-live` discreta.
- **Annullamento**: `Ctrl/Cmd+Z`, `Ctrl/Cmd+Maiusc+Z` e `Ctrl+Y`, più due
  pulsanti nella barra superiore con lo stato disattivato quando la pila è
  vuota e il `title` che nomina l'azione («Annulla: sposta immagine»). Il menu
  *Modifica* usa oggi i ruoli nativi `undo/redo`: con il focus nel documento
  vanno instradati alla cronologia del documento. La cronologia è per
  documento, non per sessione.
- **Salvataggio**: mai sovrascrittura silenziosa. Indicatore «modifiche non
  salvate» (punto accanto al nome del file) e richiesta di conferma
  all'uscita; «Salva come» con la finestra nativa, come le operazioni di oggi.
  Esito nello `StatusBanner`.
- **Onestà**: dove l'utente può confondere coprire con eliminare (rettangolo
  bianco sopra un testo), l'interfaccia lo dice, come fa oggi «Ritaglia
  margini». La censura vera, se arriverà, sarà uno strumento distinto e con
  colore di pericolo.

### 13.3 Scala dei livelli per le nuove superfici (proposta)

| Livello | z-index | Uso |
|---|---|---|
| contenuto | `z-0` | tavolo, pagine |
| oggetti selezionati, maniglie | `z-10` | editor |
| barre e pannelli fissi | `z-20` | barra superiore, strumenti, proprietà |
| pannelli sovrapposti (sotto 960px) | `z-30` | pannello laterale a comparsa |
| menu a comparsa e tooltip | `z-40` | menu zoom, suggerimenti |
| dialoghi modali | `z-50` | come oggi |

---

## 14. Debiti di design rilevati e proposte

Gli ID restano stabili: un debito risolto non si rinumera, si segna con la
data. Priorità: **A** blocca l'accessibilità AA o un flusso; **M**
incoerenza visibile; **B** pulizia.

### 14.1 Debiti

Aperti:

| # | Prio | Debito | Dove |
|---|---|---|---|
| D11 | B | Righe modificabili durante l'elaborazione: maniglie e ✕ restano attivi mentre il motore lavora sull'elenco già inviato | `FileList` |
| D14 | M | Nessuna validazione in linea: gli errori sui parametri arrivano nel banner, a dialogo chiuso | `OperationDialog` |
| D15 | B | «Ripristina predefiniti» immediato, senza conferma né annullamento | `SettingsDialog` |
| D24 | M | Motivo di indisponibilità solo nel `title` di una card disattivata: la card non è focalizzabile, il motivo resta invisibile da tastiera e su schermi tattili | `ActionBar` |
| D27 | B | Colonna fissa a 896px anche in 4K | `App.vue` |

Risolti:

| # | Debito | Risolto | Come |
|---|---|---|---|
| D1 | Due famiglie di neutri (`gray` e `slate`) | 2026-12-06 | token su una sola famiglia slate (§4.1) |
| D2 | `body` senza variante scura e finestra nativa sempre chiara | 2026-12-06 | `body` `bg-canvas`; colore della finestra dal tema scelto (`appearance.js`), aggiornato anche al salvataggio |
| D3 | Righe file `slate-800` in scuro | 2026-12-06 | righe su `surface` come le altre superfici |
| D4 | Splash con il tema del sistema, sfondo fisso, testo solo italiano | 2026-12-06 | tema, lingua e testo dalle preferenze via indirizzo (§4.3) |
| D5 | Testo a 11px | 2026-12-06 | minimo 12px ovunque |
| D6 | Pulsanti di `InfoDialog` sotto AA | 2026-12-06 | `btn-secondary` e `btn-primary` |
| D7 | Tre opacità di «disattivato», raggi da 4px sui pulsanti icona | 2026-12-06 | `opacity-50` unica; raggi `control`/`panel` (resta il 4px del riquadro firma, §4.11) |
| D8 | Nessun rispetto di `prefers-reduced-motion` | 2026-12-06 | §4.9 |
| D9 | Uploader non azionabile da tastiera | 2026-12-06 | `<button>` vero |
| D10 | Riordino solo col mouse | 2026-12-06 | frecce sulla maniglia, `Alt`+frecce sulla riga, annuncio |
| D12 | Conferma attiva durante la lettura del documento | 2026-12-06 | pulsante primario disattivato durante `inspect` |
| D13 | `focus:ring-blue-500` senza larghezza | 2026-12-06 | anello unico `:focus-visible` (§8.2) |
| D16 | Ridimensionamento della firma solo col puntatore, maniglia 12px | 2026-12-06 | `+`/`−` e `Alt`+frecce, area di presa 24px |
| D17 | Banner non annunciati | 2026-12-06 | regioni `role="status"` e `role="alert"` sempre presenti |
| D18 | L'esito non offriva «Apri file» / «Mostra nella cartella» | 2026-12-07 | azioni nel banner di successo (§6.10): «Apri», elenco dei file prodotti, «Confronta», «Mostra nella cartella» (`files:reveal`, solo file del registro) |
| D19 | Dialoghi senza ruolo e gestione del focus | 2026-12-06 | `BaseDialog` (§6.2) |
| D20 | Campi delle preferenze senza etichetta, controlli con solo `title` | 2026-12-06 | `label for`, `aria-label` tradotti |
| D21 | Stringhe fuori dai dizionari e `lang` fisso | 2026-12-06 | `actions.reason.*`, `app.engineUnavailable`, `splash.loading`, `lang` dinamico |
| D22 | Spessori di tratto diversi | 2026-12-06 | 1.5 / 1.75 / 2 secondo la dimensione (§10) |
| D23 | Testo terziario, contatori delle tab e dettaglio del successo sotto AA | 2026-12-06 | `ink-subtle` (4,55–4,76 in chiaro), contatori senza opacità, dettaglio pieno |
| D25 | Ricette di classi ripetute a mano | 2026-12-06 | `@layer components` (§6.12) |
| D26 | Bordi dei campi sotto 3:1 | 2026-12-06 | `line-strong` (3,35–4,24) |
| D28 | In tema scuro il fondo nativo della finestra era slate-900, `canvas` slate-950 | 2026-12-06 | finestra = `canvas`, splash = `surface`, `ink`, `ink-subtle`, `line`, `accent`; `test/app-shell.test.mjs` confronta `appearance.js` e `splash.html` con i token di `style.css` (C30) |

### 14.2 Proposte

Aperte:

| # | Risolve | Proposta |
|---|---|---|
| P10 | D24 | Sotto la griglia, una riga di testo secondario che spiega il comando focalizzato o sorvolato (motivo se disattivato, descrizione se attivo), con `aria-describedby`; card disattivate focalizzabili con `aria-disabled` invece di `disabled`. |
| P13 (resto) | D14 | Validazione in linea dei parametri con il testo d'errore sotto il campo (`text-xs text-danger-ink`, `aria-invalid`, `aria-describedby`); il motore ha già i codici `param.*` da tradurre. |
| P14 | D27 | Lasciare la colonna da 896px per il flusso a una colonna; dare piena larghezza alle superfici di §13. Nessun cambiamento finché non esistono. |
| P16 | D15 | Conferma in linea su «Ripristina predefiniti» (secondo clic entro pochi secondi, o piccolo dialogo). |
| P17 | D11 | Durante l'elaborazione disattivare maniglie e ✕ (o l'intero elenco con `aria-disabled`), come già l'uploader. |

Adottate il 2026-12-06: P1 (token semantici, §4), P2 (ricette in
`@layer components` e `BaseDialog`; nessun `BaseButton`/`BaseField`), P3
(`BaseDialog` con trappola propria in `lib/focus.js` invece del `<dialog>`
nativo; uploader `<button>`), P4, P5, P6, P7, P8, P9 (ruoli delle regioni;
il resto, le azioni del banner, il 2026-12-07),
P11, P12, P13 (conferma disattivata durante `inspect`), P15, P18 (fondi
nativi uguali ai token, con un test che li confronta invece di una tabella
condivisa).

Ordine consigliato per il resto: P10 (unico debito di accessibilità rimasto),
P13, P17, poi gli altri.

---

## 15. Manutenzione del documento

- **Aggiornalo a ogni nuova funzionalità** che tocca l'interfaccia: componente
  nuovo o modificato (§6), tipo di parametro nuovo (§6.6), token o ruolo nuovo
  (§4), ricetta nuova (§6.12), scorciatoia nuova (§7.7), spazio dei nomi i18n
  o codice d'errore nuovo (§9), icona nuova (§10). Fa parte della Definition
  of done, come README e CHANGELOG.
- **Valori dal codice, sempre.** Se il codice e questo documento divergono,
  vale il codice finché non si decide quale dei due correggere; la divergenza
  si registra in §14.
- **Token**: un colore, raggio, ombra o durata nuovi si aggiungono in
  `client/src/style.css` (entrambi i temi) e in `tailwind.config.js`, poi in
  §4. Niente palette Tailwind diretta nei componenti, salvo le eccezioni di
  §4.11.
- **Contrasti**: ogni coppia di colori nuova si calcola con la formula WCAG 2.x
  sui valori RGB dei token e si aggiunge a §8.5, in entrambi i temi.
- **Debiti**: quando un debito viene risolto si sposta fra i risolti di §14.1
  con la data, senza cambiare ID, e si aggiorna la sezione che lo descriveva;
  le proposte adottate diventano regole nelle sezioni pertinenti.
- **Superfici future**: quando visualizzatore o editor vengono realizzati, §13
  diventa una descrizione dell'esistente con lo stesso formato di §6, e
  `docs/studi/VIEWER.md` / `EDITING.md` restano il riferimento tecnico.
- **Aggiornamento delle librerie**: un passaggio di Tailwind a una versione
  maggiore (v4) cambia configurazione dei temi, ombre e preflight: rivedere
  `tailwind.config.js`, `style.css`, §4 e §8.5.
- **Roadmap e nomi**: sprint, scorciatoie e strati delle superfici future
  restano allineati a `TRD.md` §11.0 e agli studi; un cambiamento si fa in
  tutti i documenti insieme (vedi [`README.md`](README.md)).
- Ultima revisione: 2026-12-07, versione dell'app 1.3.5 (visualizzatore completo, invito mensile a donare, token semantici, `BaseDialog`, tastiera, contrasti AA,
  movimento ridotto, errori tradotti, menu su tutte le piattaforme).
