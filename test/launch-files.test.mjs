/** Documenti con cui il sistema apre PDFix. */

import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchedFiles } from '../electron/lib/launch-files.js'

test('fra gli argomenti restano solo i documenti, con il percorso intero', () => {
  const cwd = path.resolve('cartella')
  const other = path.resolve('altra', 'due pagine.PDF')
  assert.deepEqual(
    launchedFiles(['/opt/PDFix/pdfix', '.', '--no-sandbox', '--file=x.pdf', 'uno.pdf', pathToFileURL(other).href, 'foto.jpg', 'note.txt', 'https://esempio.it/a'], cwd),
    [path.join(cwd, 'uno.pdf'), other, path.join(cwd, 'foto.jpg')],
  )
})

test('un indirizzo che non è di questo computer non ferma l’avvio', { skip: process.platform === 'win32' }, () => {
  assert.deepEqual(launchedFiles(['file://altrove/uno.pdf'], '/'), [])
})
