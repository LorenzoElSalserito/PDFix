# Studio — Invito mensile a sostenere il progetto

> Ultimo allineamento al codice: 2026-12-07, versione 1.3.5 (Sprint 9B del
> visualizzatore e invito mensile a donare, `CHANGELOG.md` sezione `[1.3.5]`).

Studio di ingegnerizzazione di una finestra interna che, una volta al mese,
invita a sostenere PDFix con una donazione. Chiesto da Lorenzo il 2026-12-07:
l'invito **non si può disattivare** e deve ricordare la donazione il più spesso
possibile senza diventare un ostacolo al lavoro. Ispirazione dichiarata: gli
appelli che Thunderbird mostra ai propri utenti.

Documenti affini: [`PRD.md`](../PRD.md) (requisito PRD-118),
[`TRD.md`](../TRD.md), [`DESIGN-BRIEF.md`](../DESIGN-BRIEF.md),
[`BACKEND-SCHEMA.md`](../BACKEND-SCHEMA.md), [`WORKFLOW.md`](../WORKFLOW.md).

---

## 1. Cosa fa, in una frase

Alla prima accensione di ogni mese nuovo, appena la finestra principale è
pronta, PDFix mostra un invito curato a donare tramite il canale già esistente
(PayPal, `app:donate`); l'utente lo chiude con un clic o con Esc e lo rivede il
mese successivo.

## 2. Cosa prende da Thunderbird, e cosa no

Gli appelli di Thunderbird funzionano perché:

- **parlano in prima persona**: chi sviluppa spiega perché il progetto ha
  bisogno di sostegno, senza toni da pubblicità;
- **legano la richiesta ai valori del prodotto**: gratuito, indipendente,
  senza pubblicità né tracciamento; le donazioni sono ciò che lo mantiene così;
- **chiedono poco e una volta**: un pulsante principale per donare e un modo
  sempre visibile per proseguire.

Si prende il tono e la struttura, **non il testo**: i messaggi di PDFix sono
scritti per PDFix e tradotti nei dizionari del progetto. Non si usano marchi,
immagini o frasi di Thunderbird.

Cosa **non** si fa, perché rovinerebbe la fiducia che l'invito vuole
coltivare:

- nessun conto alla rovescia, nessun pulsante «chiudi» nascosto o ritardato,
  nessun senso di colpa («stai usando PDFix gratis…»);
- nessuna funzione bloccata o rallentata per chi non dona;
- nessun contenuto remoto: il testo è nel pacchetto, l'app resta offline;
- nessuna misura di chi dona: PDFix non sa e non registra se l'utente ha
  donato.

## 2.1 Essere convincenti (richiesta di Lorenzo, 2026-12-07)

L'invito deve essere **estremamente convincente**. Si ottiene con leve oneste,
che funzionano meglio nel tempo di quelle manipolative e non tradiscono la
promessa di un'app che rispetta l'utente:

| Leva | Come si usa in PDFix |
|---|---|
| **Reciprocità concreta** | Il messaggio ricorda quanto PDFix ha fatto *per questo utente*: «Questo mese hai elaborato 37 documenti con PDFix» (o il totale da sempre, se il mese è scarso). Il conteggio è **locale**: un contatore nelle preferenze, incrementato a ogni elaborazione riuscita, mai inviato da nessuna parte. Senza elaborazioni il messaggio usa una formula generica. |
| **Impatto tangibile** | Importi suggeriti (decisi da Lorenzo il 2026-12-07) con il loro effetto: «5 € — una sera di correzioni», «10 € — una nuova funzione più vicina», «25 € — un mese di manutenzione su tre sistemi», «50 € — uno sprint di sviluppo sostenuto». Pulsanti d'importo che aprono PayPal con l'importo già impostato (`paypal.me/<utente>/<importo>EUR`, da verificare), più «Altro importo». 10 € è evidenziato come scelta suggerita. |
| **Volto e voce** | Messaggio firmato da Lorenzo, in prima persona, con fatti veri: sviluppatore unico, tempo libero, tre sistemi operativi, numero di funzioni (26) e di rilasci ottenuti dal codice, non scritti a mano. |
| **Valore a confronto** | Una frase sobria: gli editor PDF commerciali chiedono un abbonamento ogni mese; PDFix chiede, una volta al mese, un contributo libero. Nessun nome di prodotto né prezzo altrui. |
| **Valori condivisi** | Gratuito, open source (AGPL‑3.0), nessuna pubblicità, nessun account, nessun tracciamento, i file non lasciano mai il computer: la donazione è ciò che permette di restare così. |
| **Futuro visibile** | Una riga su cosa arriva dopo, presa dalla roadmap reale (per esempio «in arrivo: riconoscimento del testo nelle scansioni»), letta da una costante aggiornata a ogni rilascio. |
| **Gratitudine** | Dopo il clic su un importo: ringraziamento caldo e personale; nessuna conferma di pagamento (PDFix non la riceve). |

Limiti che restano fermi anche con un invito molto persuasivo: niente numeri
inventati (riprova sociale solo con dati veri, quindi oggi nessuna), niente
conti alla rovescia o urgenza finta, niente senso di colpa, «Non ora» sempre
visibile e della stessa evidenza, nessuna funzione limitata per chi non dona,
nessun dato inviato fuori dal computer.

## 3. Regole di comparsa

| Regola | Comportamento |
|---|---|
| Quando | Alla **prima accensione di un mese diverso** da quello dell'ultimo invito mostrato, dopo lo splash, quando la finestra principale è pronta e visibile. |
| Primo avvio assoluto | **Non** mostra l'invito: registra il mese corrente come punto di partenza. Il primo invito arriva alla prima accensione del mese successivo. Chi ha appena installato l'app la deve prima poter provare. |
| Frequenza | Al massimo **una volta per mese di calendario**, anche se l'app si riapre più volte o l'invito viene chiuso subito. |
| Quando si registra | Il mese è registrato **nel momento in cui l'invito compare**, non alla chiusura: un crash o una chiusura brusca non lo fa ricomparire nello stesso mese. |
| Orologio spostato indietro | Se il mese corrente è **precedente** a quello registrato (orologio sbagliato, cambio di fuso), non compare e il registro non cambia. |
| Disattivazione | **Nessuna**: non c'è preferenza né variabile d'ambiente per l'utente. Lo scrive anche il README, per trasparenza. |
| Chiusura | Sempre possibile, subito: pulsante «Non ora», ✕, Esc, clic sullo sfondo. |
| Conflitti | Se all'avvio c'è un'altra finestra modale (per esempio file aperti dal sistema che richiedono una scelta), l'invito aspetta che si chiuda. Non compare mai sopra il visualizzatore o durante un'elaborazione. |

Funzione pura che decide, testabile senza Electron:

```js
// electron/lib/donation-appeal.js
/**
 * @param {string|null} lastMonth mese dell'ultimo invito, 'YYYY-MM', o null
 * @param {Date} now
 * @returns {{show: boolean, record: string|null}} se mostrare e quale mese registrare
 */
export function donationAppealDecision(lastMonth, now) {
  const current = monthKey(now) // 'YYYY-MM' nel fuso locale
  if (lastMonth === null) return { show: false, record: current } // primo avvio
  if (current > lastMonth) return { show: true, record: current } // mese nuovo
  return { show: false, record: null } // stesso mese o orologio indietro
}
```

Il confronto fra stringhe `YYYY-MM` è corretto perché il formato ha lunghezza
fissa e campi ordinati.

## 4. Architettura

```mermaid
sequenceDiagram
    participant M as main
    participant S as settings.json
    participant R as renderer
    M->>S: legge donationAppeal.lastMonth
    M->>M: donationAppealDecision(lastMonth, now)
    alt primo avvio
        M->>S: scrive il mese corrente
    else mese nuovo
        R->>M: app:appeal (alla finestra pronta)
        M->>S: scrive il mese corrente
        M-->>R: {show: true}
        R->>R: apre DonationAppeal.vue
        R->>M: app:donate (se l'utente sceglie di donare)
    end
```

- **Stato**: chiave interna `donationAppeal.lastMonth` nelle preferenze del
  main. Come `lastFolder`, **non** è modificabile dal renderer
  (`rendererPatch` la ignora) e non compare nella finestra delle preferenze né
  nel «Ripristina predefiniti».
- **Decisione nel main**: il renderer chiede `app:appeal` una sola volta dopo il
  montaggio; il main decide, registra e risponde. Un renderer compromesso o
  ricaricato non può far ricomparire l'invito né sopprimerlo.
- **Canale**: `app:appeal` (invoke) → `{show: boolean}`. Nuovo metodo del
  preload `window.pdfix.appeal()`. La donazione riusa `app:donate`, che apre la
  pagina PayPal di `DONATION_URL` nel browser.
- **Orario di riferimento**: `new Date()` del main, nel fuso locale. Sotto test
  `PDFIX_E2E_NOW` (data ISO) sostituisce l'orologio.
- **Test e automazione**: con `isAutomated()` vero l'invito **non** compare,
  così le suite esistenti non cambiano; si abilita solo con
  `PDFIX_E2E_APPEAL=1`, che usano soltanto i test dell'invito.

## 5. Interfaccia

Componente `client/src/components/DonationAppeal.vue`, costruito su
`BaseDialog` (ruolo `dialog`, trappola del focus, Esc, focus restituito).

Anatomia, dall'alto:

1. **Illustrazione**: SVG in linea con l'icona di PDFix e un cuore, nei colori
   d'accento dei token; nessuna immagine esterna. Decorativa
   (`aria-hidden`).
2. **Titolo** breve e caldo, per esempio «PDFix vive grazie a chi lo usa».
3. **Messaggio in prima persona** di Lorenzo, 3–4 frasi: PDFix è gratuito,
   open source (AGPL‑3.0), senza pubblicità, senza account, senza tracciamento,
   e i tuoi file non lasciano mai il computer; è sviluppato e mantenuto da una
   persona nel tempo libero; una donazione, anche piccola, paga il tempo per
   correzioni, nuove funzioni e la manutenzione su tre sistemi operativi.
4. **Riga di reciprocità** (§2.1): «Questo mese hai elaborato N documenti con
   PDFix», in evidenza, se il contatore locale è > 0.
5. **Tre punti** con icone: «Nessuna pubblicità», «I tuoi file restano tuoi»,
   «Aggiornamenti per tutti».
6. **Importi suggeriti** (§2.1): quattro pulsanti 5 € / 10 € / 25 € / 50 €
   con il loro effetto in una riga, 10 € evidenziato come «suggerito» (mai
   «il più scelto»: PDFix non lo sa), più «Altro importo» che apre PayPal
   senza importo. Su finestre strette i quattro importi vanno su due righe.
7. **Pulsante secondario** «Non ora», sempre visibile e mai attenuato.
8. **Nota** in piccolo: «Questo messaggio compare una volta al mese. PDFix
   funziona allo stesso modo, che tu doni o no.»
9. Firma: «— Lorenzo, sviluppatore di PDFix».

Il contatore locale (`donationAppeal.processed`, per mese e totale) è una
chiave interna del main come `lastMonth`: si incrementa in `pdf:run` a ogni
elaborazione riuscita, non è modificabile dal renderer e non lascia il
computer. Il canale `app:appeal` lo restituisce insieme a `show`. `app:donate`
accetta un importo facoltativo fra quelli ammessi (5, 10, 25, 50) e costruisce
l'URL nel main; il renderer non passa mai un URL.

Dopo «Sostieni PDFix» la finestra mostra per qualche secondo un ringraziamento
(«Grazie! Si è aperta la pagina della donazione nel browser») e un pulsante
«Chiudi»; non si chiude da sola.

Requisiti di design (DESIGN-BRIEF):

- token del progetto, temi chiaro e scuro, contrasto AA (testo ≥ 4,5:1,
  pulsanti e bordi ≥ 3:1);
- larghezza massima circa 480 px, leggibile da 800×600 al 4K senza scroll
  orizzontale; a 600 px di altezza il contenuto scorre, i pulsanti restano
  visibili;
- ingresso con la stessa animazione dei dialoghi (`animate-dialog-in`), nulla
  con `prefers-reduced-motion`;
- focus iniziale su «Sostieni PDFix»; Tab raggiunge «Non ora» e la ✕;
- tutte le stringhe in `client/src/i18n/it.js` ed `en.js`, chiavi `appeal.*`.

## 6. Test richiesti

- **Unit (`node --test`)**: `donationAppealDecision` — primo avvio, stesso
  mese, mese nuovo, cambio d'anno (`2026-12` → `2027-01`), orologio indietro,
  formato del mese con zeri iniziali; `rendererPatch` ignora
  `donationAppeal.lastMonth`.
- **Unit (vitest)**: `DonationAppeal.vue` — ARIA, focus iniziale, Esc e «Non
  ora» chiudono, «Sostieni» chiama `donate` e mostra il ringraziamento, testi
  in inglese.
- **e2e** (`e2e/donation-appeal.spec.js`, con `PDFIX_E2E_APPEAL=1` e
  `PDFIX_E2E_NOW`):
  1. primo avvio: nessun invito;
  2. riavvio nello stesso mese: nessun invito;
  3. riavvio nel mese successivo: l'invito compare dopo lo splash; «Sostieni»
     apre l'URL di PayPal (`shell.openExternal` sostituito);
  4. riavvio ancora nello stesso mese, anche dopo una chiusura brusca: nessun
     invito;
  5. Esc chiude e il focus torna all'interfaccia;
  6. nessuna violazione CSP.
- La suite e2e esistente resta invariata: senza `PDFIX_E2E_APPEAL` l'invito
  non compare mai sotto automazione.

## 7. Piano

| # | Storia | SP | Criteri di accettazione |
|---|---|---|---|
| D.1 ✅ | Logica e stato nel main | 2 | `donation-appeal.js` puro e testato; chiave interna nelle preferenze; canale `app:appeal`; preload |
| D.2 ✅ | `DonationAppeal.vue` | 3 | anatomia del §5, temi, AA, tastiera, i18n it/en |
| D.3 ✅ | Integrazione all'avvio | 1 | richiesta dopo il montaggio, nessuna sovrapposizione con altri dialoghi |
| D.4 ✅ | Test e documentazione | 2 | test del §6; README (sezione «Supporting PDFix»), CHANGELOG, PRD, TRD, BACKEND-SCHEMA, DESIGN-BRIEF, WORKFLOW |
| D.5 ✅ | Persuasione (§2.1) | 3 | contatore locale delle elaborazioni (mese e totale) incrementato in `pdf:run`; importi 5/10/25/50 € con URL costruito nel main e verificato; riga «in arrivo» da costante; test: contatore, URL per importo, importo non ammesso rifiutato, messaggio con e senza elaborazioni |

Totale **11 SP**, da inserire prima del bump della 1.3.5. Tutte fatte il
2026-12-07 (§10).

## 8. Rischi e note

- **Fastidio**: una volta al mese, chiudibile subito, mai durante il lavoro. Se
  in futuro arrivassero lamentele, la leva è il testo e la frequenza, non
  l'aggiunta di un interruttore (decisione di Lorenzo: non disattivabile).
- **Licenza**: PDFix è AGPL‑3.0; chiunque può ricompilarlo senza l'invito.
  È accettato: l'invito si rivolge a chi usa i pacchetti ufficiali.
- **Snap e sandbox**: `shell.openExternal` funziona già per il pulsante
  «Donazioni» della finestra informazioni (`e2e/shell.spec.js`).
- **Fuso orario**: il mese si calcola nel fuso locale; a cavallo della
  mezzanotte del primo del mese l'invito può comparire qualche ora prima o dopo
  in base al fuso, senza effetti sulla regola «una volta al mese».

## 9. Manutenzione del documento

Aggiornare questo studio quando cambiano il canale di donazione
(`electron/lib/donation.js`), le regole di comparsa o l'aspetto dell'invito;
a implementazione fatta, segnare le storie come completate con la data.

## 10. Realizzazione (2026-12-07)

### 10.1 Dove sta

| Pezzo | File |
|---|---|
| Decisione, contatore, risposta del canale | `electron/lib/donation-appeal.js` (`monthKey`, `previousMonthKey`, `donationAppealDecision`, `defaultDonationAppeal`, `normalizeDonationAppeal`, `countProcessed`, `processedSummary`, `answerAppeal`, `UPCOMING_FEATURE`) |
| Importi e URL | `electron/lib/donation.js` (`DONATION_AMOUNTS` = 5, 10, 25, 50; `SUGGESTED_AMOUNT` = 10; `donationUrl(amount)`) |
| Stato interno | `electron/lib/settings-schema.js` (`donationAppeal` in `defaultSettings`/`normalizeSettings`, ignorato da `rendererPatch`, tolto da `rendererValues`); `electron/lib/settings.js` (`updateDonationAppeal`; `reset()` lo conserva) |
| Automazione | `electron/lib/automation.js` (`donationAppealAllowed()`, `appealNow()`) |
| Canali | `electron/ipc/app.js` (`app:appeal`, `app:donate` con importo); `electron/ipc/pdf.js` (incremento a ogni `pdf:run` riuscito); `electron/main.js` (`whenWindowShown`, `rendererValues` in `settings:changed`); `electron/preload.cjs` (`appeal()`, `donate(amount)`) |
| Interfaccia | `client/src/components/DonationAppeal.vue`; `client/src/App.vue` (`requestAppeal`, `pendingAppeal`, `appealBlocked`); `client/src/composables/useBridge.js` (ponte inerte); token `heart` e animazione `heart-beat`; larghezza `xl` di `BaseDialog`; variante `short:` (`max-height: 720px`) in `tailwind.config.js` |
| Testi | `client/src/i18n/it.js`, `en.js`: chiavi `appeal.*` (stesse nelle due lingue) e `errors.request.invalidAmount` |
| Test | `test/donation-appeal.test.mjs` (18), `client/tests/DonationAppeal.test.js` (20), `e2e/donation-appeal.spec.js` (7) |

### 10.2 Formato dell'URL di PayPal, verificato

PayPal.Me accetta importo e valuta come ultimo segmento del link: «aggiungi
l'importo alla fine del link… puoi chiedere una valuta aggiungendo il suo
codice all'importo, per esempio PayPal.Me/DiaRusso/25AUD» (pagina d'aiuto di
PayPal «Cos'è PayPal.Me?», help432, letta il 2026-12-07 nella versione
`zettleintegrations.paypal.com/se/cshelp/article/vad-är-paypalme-help432`;
la stessa pagina su `paypal.com` risponde 403 ai client automatici). Prova in
rete con un nome di comodo: `https://paypal.me/<utente>/10EUR` → 301 su
`https://www.paypal.me/<utente>/10EUR` → 301 su
`https://www.paypal.com/paypalme/<utente>/10EUR` → 200. PDFix apre quindi
direttamente `DONATION_URL + '/' + importo + 'EUR'`, cioè
`https://www.paypal.com/paypalme/lorenzodemarco92/10EUR`.

Avvertenza nota (segnalazioni della comunità PayPal, non documentazione
ufficiale): con l'app PayPal installata sul telefono un link con codice valuta
può arrivare senza importo. Sul desktop, dove PDFix apre il browser, il
formato funziona; nel peggiore dei casi la pagina chiede l'importo a mano.
«Altro importo» apre `DONATION_URL` senza importo.

### 10.3 Decisioni prese realizzando

- **«Questo mese» → «il mese scorso».** L'invito compare alla *prima*
  accensione di un mese nuovo: il contatore del mese corrente lì vale quasi
  sempre zero. La riga di reciprocità parla quindi del mese di calendario
  appena concluso («Il mese scorso PDFix ha portato a termine 37 elaborazioni
  per te»); se quel mese è vuoto usa il totale da sempre («Finora…»); con zero
  elaborazioni la riga sparisce e il messaggio usa una frase generica. Per
  questo il main conserva mese corrente e mese precedente
  (`processedMonth`/`processedMonthCount`, `previousMonth`/`previousMonthCount`)
  più il totale. `processed.month` di `app:appeal` è il mese concluso.
- **«Elaborazioni», non «documenti».** Il contatore conta i `pdf:run` riusciti:
  un'unione di dieci file è una elaborazione. Dire «documenti» sarebbe un
  numero inventato.
- **Il main risponde a finestra visibile.** `App.vue` chiede appena montato
  (la finestra è ancora nascosta dietro lo splash); `app:appeal` aspetta
  `whenWindowShown()` (Promise risolta da `startWithSplash`), poi decide,
  registra il mese e risponde. Il mese si registra prima della risposta: una
  chiusura brusca non fa ricomparire l'invito (e2e).
- **Il renderer non vede lo stato.** `donationAppeal` è tolto dai valori di
  `settings:get` e `settings:changed` (`rendererValues`), oltre a essere
  ignorato da `settings:set`; «Ripristina predefiniti» non lo azzera (azzerarlo
  farebbe ricomparire l'invito come «primo avvio» o lo cancellerebbe).
- **Attesa dei conflitti.** Con un altro dialogo (informazioni, impostazioni,
  parametri), il visualizzatore o un confronto aperti, o un'elaborazione in
  corso, `App.vue` tiene la risposta e apre l'invito quando tutto è libero.
  Con l'invito aperto le scorciatoie globali e le azioni di menu tacciono.
- **Focus iniziale sul 10 €**, l'importo suggerito (richiesta di Lorenzo); il
  §5 diceva «Sostieni PDFix», pulsante che non esiste più perché ogni importo
  è un pulsante. Dopo il clic il focus va su «Chiudi» del ringraziamento.
- **Firma** in fondo alla lettera, prima dei fatti (riquadro, tre punti, «in
  arrivo»): si legge come una lettera; il piè fisso tiene importi, «Altro
  importo», «Non ora» e la nota.
- **Numero di funzioni** = operazioni non `hidden` del catalogo (oggi 26);
  il numero di rilasci non c'è nel messaggio: aggiungeva una cifra senza
  aggiungere fiducia.
- **«In arrivo»** è una chiave (`UPCOMING_FEATURE = 'ocr'` →
  `appeal.upcoming.ocr`, lo Sprint 8 della roadmap). Se la chiave manca nel
  dizionario la riga non compare. Va aggiornata a ogni rilascio.
- **Importo non ammesso** (7, `'10'`, un URL…) → busta
  `request.invalidAmount` (`amount`), nulla si apre. Il componente usa gli
  stessi importi del main (un test lo confronta).
- **Layout.** Fino a 1279 px una colonna larga 576 px e importi 2×2; da
  1280 px il dialogo passa a 768 px con la lettera a sinistra e i fatti a
  destra, importi in fila. Con finestre basse (≤ 720 px) fascia
  dell'illustrazione, spaziature e pulsanti si compattano: a 800×600 il
  messaggio scorre e il piè resta visibile.
- **Ringraziamento** anche dopo «Altro importo»; se il browser non si apre,
  avviso d'errore che rimanda a Informazioni → Donazioni.
- **Automazione.** `PDFIX_E2E_APPEAL=1` e `PDFIX_E2E_NOW` contano solo sotto
  `isAutomated()`. Fuori dai test nessuna variabile spegne l'invito. Restano i
  limiti già noti: chi ricompila (AGPL) o avvia con `PDFIX_USER_DATA` (un
  aggancio dei test) non lo vede; è accettato (§8).

### 10.4 Testi finali

Italiano (it.js) e inglese (en.js), chiavi `appeal.*`: titolo «PDFix vive
grazie a chi lo usa» / «PDFix lives thanks to the people who use it»; firma
«— Lorenzo, sviluppatore di PDFix» / «— Lorenzo, PDFix developer»; importi
«Una sera di correzioni», «Una nuova funzione più vicina» (suggerito), «Un
mese di manutenzione su tre sistemi», «Uno sprint di sviluppo sostenuto» /
«An evening of bug fixes», «A new feature, sooner», «A month of upkeep on
three systems», «A full development sprint, funded». Il testo completo è nei
dizionari: vale quello.

