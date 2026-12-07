/*
 * Tema, lingua e testo dello splash, letti dall'indirizzo della pagina.
 *
 * Il main li risolve dalle preferenze (`splashPageQuery` in `lib/startup.js`).
 * Lo script gira nell'intestazione, prima del disegno del corpo: il tema è
 * applicato prima che si veda qualcosa. Senza parametri la pagina resta valida:
 * segue il tema del sistema e parla italiano.
 */
;(() => {
  const query = new URLSearchParams(location.search)
  const root = document.documentElement
  const tema = query.get('tema')
  const lingua = query.get('lingua')
  const stato = query.get('stato')

  if (tema === 'scuro' || tema === 'chiaro') root.dataset.tema = tema
  else root.dataset.tema = matchMedia('(prefers-color-scheme: dark)').matches ? 'scuro' : 'chiaro'
  if (lingua) root.lang = lingua
  if (stato) {
    document.addEventListener('DOMContentLoaded', () => {
      document.getElementById('stato').textContent = stato
    })
  }
})()
