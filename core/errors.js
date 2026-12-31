/**
 * Errori del motore: un codice stabile, i parametri che lo completano e un
 * messaggio italiano di riserva.
 *
 * Il codice è il contratto con l'interfaccia, che lo traduce con i propri
 * dizionari (`errors.<codice>`); il messaggio italiano resta nella busta per chi
 * non conosce il codice — un'interfaccia più vecchia del motore, gli script, i
 * log. Per questo i modelli qui sotto e quelli del dizionario italiano devono
 * restare identici: un test lo verifica.
 *
 * Segnaposto: `{nome}` è sostituito da `params.nome`; un elenco diventa una
 * lista separata da virgole. `{operation}` e `{param}` sono speciali, perché
 * l'interfaccia li traduce: nei parametri viaggiano il nome tecnico
 * (`operation`, `param`) e l'etichetta italiana del catalogo
 * (`operationLabel`, `paramLabel`), usata qui e come riserva.
 *
 * Il file non importa nulla: `catalog.js` deve restare caricabile dal processo
 * principale senza il motore, e non dipende da questo modulo. Il processo
 * principale importa anche questo file (è in `build.files`), per dare ai propri
 * errori la stessa busta del motore.
 */

/** Modelli italiani dei messaggi, per codice. */
export const ERROR_MESSAGES = {
  internal: 'Errore sconosciuto durante l’elaborazione.',

  'request.unknownOperation': 'Operazione non valida: {name}',
  'request.notInspectable': '«{operation}» non ha parametri da leggere dal documento.',
  'request.inspectFailed': 'Impossibile leggere i parametri dal documento.',
  'request.featureDisabled': 'Funzionalità disattivata nelle impostazioni: {operation}.',
  'request.invalidAmount': 'Importo della donazione non ammesso: {amount}.',

  'files.invalidList': 'Elenco file non valido.',
  'files.tooFew': '«{operation}» richiede almeno {min} file.',
  'files.tooMany': '«{operation}» accetta al massimo {max} file.',
  'files.wrongType': '«{operation}» accetta solo file {extensions}.',
  'files.unreadable': 'File non leggibile: {path}',
  'files.unsupported': 'File non valido o non supportato: {path}',
  'files.droppedUnsupported': 'Uno dei file trascinati non è un documento o un’immagine supportata: {name}',
  'files.notAllowed': 'File non autorizzato: {path}',

  'output.missingDir': 'Cartella di destinazione mancante.',
  'output.dirNotWritable': 'Cartella non scrivibile: {path}',
  'output.missingPath': 'Percorso di destinazione mancante.',
  'output.wrongExtension': 'Il file di destinazione deve avere estensione {extensions}',
  'output.overwritesInput': 'La destinazione sovrascriverebbe un file in ingresso: {path}. Scegli un altro nome o un’altra cartella.',

  'param.notNumber': '«{param}» deve essere un numero.',
  'param.belowMin': '«{param}» non può essere minore di {min}.',
  'param.aboveMax': '«{param}» non può superare {max}.',
  'param.notAllowed': 'Valore non ammesso per «{param}».',
  'param.required': '«{param}» è obbligatorio.',
  'param.fileRequired': '«{param}» è obbligatorio: scegli un file.',
  'param.fileWrongType': '«{param}» accetta solo file {extensions}.',
  'param.invalidPlacement': '«{param}» non è un piazzamento valido.',
  'param.invalidPlacementPage': '«{param}»: numero di pagina non valido.',
  'param.notLatin': '«{param}» accetta solo caratteri latini.',

  'pdf.wrongPassword': 'Password errata: il documento non è stato aperto.',
  'pdf.encrypted': 'PDF protetto da password: {path}',
  'pdf.corrupted': 'File PDF illeggibile o danneggiato: {path}',
  'pdf.loadFailed': 'Impossibile leggere {path}: {detail}',
  'pdf.badHeader': 'Header PDF inatteso: impossibile impostare la versione.',

  'pages.empty': 'Indica almeno una pagina (per esempio 1-3,7).',
  'pages.outOfRange': 'Pagina {page} inesistente: il documento ha {count} pagine.',
  'pages.outOfRange.one': 'Pagina {page} inesistente: il documento ha {count} pagina.',
  'pages.invalid': 'Selezione non valida: «{part}». Usa numeri e intervalli, come 1-3,7.',
  'pages.reversed': 'Intervallo rovesciato: «{part}».',
  'pages.none': 'La selezione non contiene pagine.',
  'pages.rangesMissing': 'Indica gli intervalli da estrarre (per esempio 1-3,4-8).',
  'pages.removeAll': 'L’operazione eliminerebbe tutte le pagine: il documento resterebbe vuoto.',

  'layout.marginTooLarge': 'Il margine è più grande dello spazio disponibile: riducilo.',
  'layout.noPages': 'Il documento non ha pagine.',
  'layout.unknownFormat': 'Formato non riconosciuto: {format}.',

  'crop.noMargins': 'Indica almeno un margine da ritagliare.',
  'crop.nothingLeft': 'Il ritaglio non lascia nulla della pagina {page}: riduci i margini.',

  'image.unrecognized': 'Formato immagine non riconosciuto: {file}',
  'image.notPngOrJpg': 'Il file scelto non è un PNG né un JPG.',

  'watermark.notLatin': 'La filigrana accetta solo caratteri latini.',

  'form.xfa': 'Il documento usa un modulo XFA, che PDFix non è in grado di trattare.',
  'form.noFields': 'Il documento non contiene campi compilabili.',
  'form.onlyUnfillable': 'Il documento ha solo campi non compilabili (pulsanti o firme).',
  'form.valueNotAllowed': 'Valore non ammesso per «{field}»: {value}.',

  'bookmarks.invalidLine': 'Riga non valida: «{line}». Usa la forma «3: Titolo».',
  'bookmarks.missingTitle': 'Manca il titolo del segnalibro per la pagina {page}.',
  'bookmarks.empty': 'Indica almeno un segnalibro, per esempio «1: Introduzione».',
  'bookmarks.none': 'Il documento non ha segnalibri di primo livello da cui ricavare le parti.',

  'sign.wrongPassword': 'Password del certificato errata: il file non è stato firmato.',
  'sign.invalidCertificate': 'Il file scelto non è un certificato PKCS#12 valido.',
  'sign.tooLarge': 'La firma non entra nello spazio riservato: il certificato ha una catena troppo lunga.',
  'sign.failed': 'Firma non riuscita: {detail}',

  // Errori del processo principale: stessa busta, così l'interfaccia li
  // traduce come quelli del motore.
  'engine.timeout': 'Elaborazione interrotta: superato il timeout di {seconds} s.',
  'engine.outOfMemory': 'Memoria insufficiente: il limite di {limit} MB è stato superato. Aumentalo nelle impostazioni.',
  'engine.startFailed': 'Impossibile avviare il motore di elaborazione.',
  'engine.crashed': 'Motore terminato in modo anomalo (codice {exit}).',

  'preview.tooLarge': 'Documento troppo grande per l’anteprima ({size} MB, massimo {max} MB).',

  'viewer.unknownHandle': 'Il documento non è più aperto nel visualizzatore: chiudilo e riaprilo.',
  'viewer.invalidRange': 'Lettura non valida del documento ({begin}–{end} di {size} byte).',
  'viewer.tooManyOpen': 'Troppi documenti aperti nel visualizzatore (massimo {max}): chiudine qualcuno.',
  'viewer.linkNotAllowed': 'Collegamento non ammesso: {url}',
}

/** Testo di un valore inserito in un messaggio. */
function textOf(value) {
  return Array.isArray(value) ? value.join(', ') : String(value)
}

/**
 * Compone il messaggio italiano di un codice.
 *
 * @param {string} code
 * @param {Record<string, unknown>} [params]
 */
export function formatErrorMessage(code, params = {}) {
  const singular = params.count === 1 ? ERROR_MESSAGES[`${code}.one`] : undefined
  const template = singular ?? ERROR_MESSAGES[code] ?? ERROR_MESSAGES.internal
  return template.replace(/\{(\w+)\}/g, (placeholder, name) => {
    const value =
      name === 'operation'
        ? (params.operationLabel ?? params.operation)
        : name === 'param'
          ? (params.paramLabel ?? params.param)
          : params[name]
    return value === undefined || value === null ? placeholder : textOf(value)
  })
}

/** Errore con codice: è l'unico tipo di errore che il motore lancia di proposito. */
export class EngineError extends Error {
  /**
   * @param {string} code chiave di `ERROR_MESSAGES`
   * @param {Record<string, unknown>} [params]
   */
  constructor(code, params = {}) {
    super(formatErrorMessage(code, params))
    this.name = 'EngineError'
    this.code = code
    this.params = params
  }
}

/** Scorciatoia per `throw engineError(...)`. */
export function engineError(code, params) {
  return new EngineError(code, params)
}

/** Parametri che identificano un'operazione del catalogo in un messaggio. */
export function operationParams(descriptor) {
  return { operation: descriptor.name, operationLabel: descriptor.label }
}

/**
 * Busta d'errore che attraversa il confine di processo.
 *
 * Un errore senza codice viene da una libreria o da un difetto del motore: il
 * suo testo è l'unica informazione utile, quindi resta in `error` e il codice è
 * `internal`, che l'interfaccia non traduce.
 *
 * @param {unknown} error
 * @param {string} [fallbackCode] codice da usare se l'errore non ha testo
 * @returns {{ok: false, code: string, params: object, error: string}}
 */
export function failure(error, fallbackCode = 'internal') {
  if (error instanceof EngineError) {
    return { ok: false, code: error.code, params: error.params, error: error.message }
  }
  const message = error instanceof Error ? error.message : error ? String(error) : ''
  return {
    ok: false,
    code: message ? 'internal' : fallbackCode,
    params: {},
    error: message || formatErrorMessage(fallbackCode),
  }
}
