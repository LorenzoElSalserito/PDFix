/**
 * Presenza del visualizzatore nelle pagine.
 *
 * Il menu applicativo instrada le scorciatoie di zoom al documento solo
 * mentre un visualizzatore è aperto (DESIGN-BRIEF §13.1). Il renderer lo
 * dichiara con `viewer:presence`; una pagina che si ricarica o si chiude
 * smette di contare anche senza dirlo, altrimenti lo zoom dell'interfaccia
 * resterebbe dirottato. Senza Electron: `webContents` è un emettitore con un id.
 */

/**
 * @param {object} options
 * @param {(open: boolean) => void} options.onChange chiamata quando cambia
 *   «almeno un visualizzatore è aperto»
 */
export function createViewerPresence({ onChange }) {
  const present = new Set()
  const followed = new Set()
  let last = false

  function update(id, open) {
    if (open) present.add(id)
    else present.delete(id)
    const now = present.size > 0
    if (now !== last) {
      last = now
      onChange(now)
    }
  }

  function follow(contents) {
    const id = contents.id
    if (followed.has(id)) return
    followed.add(id)
    contents.once('destroyed', () => {
      followed.delete(id)
      update(id, false)
    })
    contents.on('did-start-navigation', (details) => {
      if (details?.isMainFrame && !details.isSameDocument) update(id, false)
    })
  }

  return {
    /** Il visualizzatore della pagina `contents` si è aperto (`true`) o chiuso. */
    set(contents, open) {
      follow(contents)
      update(contents.id, open === true)
    },
    /** C'è almeno un visualizzatore aperto? */
    get open() {
      return last
    },
  }
}
