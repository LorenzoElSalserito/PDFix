/**
 * Collegamento per le donazioni.
 *
 * Come `bug-report.js`, il modulo non importa Electron: espone solo l'indirizzo,
 * così è verificabile senza aprire una finestra e resta un unico punto da
 * cambiare se il link cambia.
 */

/** Pagina PayPal a cui punta il pulsante «Donazioni». */
export const DONATION_URL = 'https://www.paypal.com/paypalme/lorenzodemarco92'

/** Importi proposti dall'invito mensile, in euro (DONAZIONI §2.1). */
export const DONATION_AMOUNTS = [5, 10, 25, 50]

/** Importo evidenziato come «suggerito»: una scelta di Lorenzo, non un dato sugli altri. */
export const SUGGESTED_AMOUNT = 10

export const DONATION_CURRENCY = 'EUR'

/**
 * Indirizzo della donazione, con l'importo già impostato se richiesto.
 *
 * PayPal.Me accetta importo e codice ISO della valuta come ultimo segmento
 * (`…/paypalme/<utente>/10EUR`). L'URL si costruisce qui e solo da importi
 * ammessi: il renderer non passa mai un indirizzo.
 *
 * @param {number} [amount] uno di `DONATION_AMOUNTS`; assente → pagina senza importo
 * @returns {string|null} null se l'importo non è ammesso
 */
export function donationUrl(amount) {
  if (amount === undefined || amount === null) return DONATION_URL
  if (!DONATION_AMOUNTS.includes(amount)) return null
  return `${DONATION_URL}/${amount}${DONATION_CURRENCY}`
}
