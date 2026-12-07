/**
 * Test della geometria di impaginazione.
 *
 * Sono funzioni pure su numeri: qui si verifica la matematica, mentre l'effetto
 * sui documenti veri è coperto dai test del motore in `operations.test.mjs`.
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PDFDocument, PDFTextField } from '@cantoo/pdf-lib'

import {
  EDGE_MARGIN,
  PAGE_SIZES,
  PT_PER_MM,
  bookletOrder,
  edgePosition,
  cellAt,
  fitCentered,
  insetCell,
  placement,
  quarterTurn,
  sheetGrid,
  visualSize,
} from '../core/pdf/layout.js'
import { detectImageFormat, embedImage, fitInside, readImageFile } from '../core/pdf/images.js'
import { imposePages } from '../core/pdf/imposition.js'
import { isStandardFontText, labelPosition } from '../core/pdf/text.js'
import { complementOf, formatPageLabel, parsePageSelection, splitGroups } from '../core/pdf/pages.js'
import { applyValue, describeField, fieldParam, readForm } from '../core/pdf/forms.js'
import { bookmarkGroups, parseOutlineSpec, safeFileName } from '../core/pdf/outline.js'

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures')

const round = (value) => Math.round(value * 100) / 100

test('un millimetro vale 72/25.4 punti', () => {
  assert.equal(round(PT_PER_MM * 10), 28.35)
  assert.equal(round(PAGE_SIZES.a4.width), 595.28)
  assert.equal(round(PAGE_SIZES.a4.height), 841.89)
})

test('la rotazione viene ridotta a uno dei quattro quarti', () => {
  assert.equal(quarterTurn(0), 0)
  assert.equal(quarterTurn(90), 90)
  assert.equal(quarterTurn(450), 90)
  assert.equal(quarterTurn(-90), 270)
  assert.equal(quarterTurn(-450), 270)
  assert.equal(quarterTurn(undefined), 0)
})

test('le dimensioni viste scambiano i lati sulle pagine coricate', () => {
  assert.deepEqual(visualSize({ width: 200, height: 100, rotation: 0 }), { width: 200, height: 100 })
  assert.deepEqual(visualSize({ width: 200, height: 100, rotation: 180 }), { width: 200, height: 100 })
  assert.deepEqual(visualSize({ width: 200, height: 100, rotation: 90 }), { width: 100, height: 200 })
  assert.deepEqual(visualSize({ width: 200, height: 100, rotation: 270 }), { width: 100, height: 200 })
})

test('fitCentered scala senza deformare e centra il risultato', () => {
  const fitted = fitCentered({ width: 200, height: 100 }, { width: 400, height: 400 })
  assert.equal(fitted.scale, 2, 'la scala è quella del lato più stretto')
  assert.equal(fitted.x, 0)
  assert.equal(fitted.y, 100, 'lo spazio in eccesso è diviso in due')
})

test('fitCentered può rifiutare di ingrandire', () => {
  const fitted = fitCentered({ width: 200, height: 100 }, { width: 400, height: 400 }, { allowEnlarge: false })
  assert.equal(fitted.scale, 1)
  assert.equal(fitted.x, 100)
  assert.equal(fitted.y, 150)
})

test('le celle seguono l ordine di lettura, con la riga 0 in alto', () => {
  const griglia = { columns: 2, rows: 2, width: 400, height: 200 }
  assert.deepEqual(cellAt(0, griglia), { x: 0, y: 100, width: 200, height: 100 })
  assert.deepEqual(cellAt(1, griglia), { x: 200, y: 100, width: 200, height: 100 })
  assert.deepEqual(cellAt(2, griglia), { x: 0, y: 0, width: 200, height: 100 })
  assert.deepEqual(cellAt(3, griglia), { x: 200, y: 0, width: 200, height: 100 })
})

test('il margine si toglie da entrambi i lati e non può divorare la cella', () => {
  assert.deepEqual(insetCell({ x: 10, y: 20, width: 100, height: 50 }, 5), {
    x: 15,
    y: 25,
    width: 90,
    height: 40,
  })
  assert.throws(() => insetCell({ x: 0, y: 0, width: 20, height: 20 }, 10), /margine/)
})

test('la collocazione compensa la rotazione della pagina sorgente', () => {
  const cella = { x: 0, y: 0, width: 400, height: 200 }
  const orizzontale = { width: 200, height: 100 }

  const dritta = placement({ ...orizzontale, rotation: 0 }, cella)
  assert.deepEqual([dritta.x, dritta.y, dritta.scale, dritta.rotate], [0, 0, 2, 0])

  // Ruotata di 90°: pdf-lib ruota attorno a (x, y), quindi l'origine va portata
  // sull'angolo che dopo la rotazione torna in basso a sinistra della cella.
  const quarto = placement({ ...orizzontale, rotation: 90 }, cella)
  assert.deepEqual([quarto.x, quarto.y, quarto.scale, quarto.rotate], [250, 0, 1, 90])

  const mezza = placement({ ...orizzontale, rotation: 180 }, cella)
  assert.deepEqual([mezza.x, mezza.y, mezza.scale, mezza.rotate], [400, 200, 2, 180])

  const treQuarti = placement({ ...orizzontale, rotation: 270 }, cella)
  assert.deepEqual([treQuarti.x, treQuarti.y, treQuarti.scale, treQuarti.rotate], [150, 200, 1, 270])
})

test('la collocazione resta dentro la cella qualunque sia la rotazione', () => {
  const cella = { x: 50, y: 30, width: 300, height: 400 }
  for (const rotation of [0, 90, 180, 270]) {
    const spot = placement({ width: 210, height: 297, rotation }, cella)
    // Angoli effettivamente occupati, ricostruiti dall'origine e dalla rotazione.
    const sinistra = spot.rotate === 90 || spot.rotate === 180 ? spot.x - spot.width : spot.x
    const basso = spot.rotate === 180 || spot.rotate === 270 ? spot.y - spot.height : spot.y
    assert.ok(sinistra >= cella.x - 0.001, `rotazione ${rotation}: sfora a sinistra`)
    assert.ok(basso >= cella.y - 0.001, `rotazione ${rotation}: sfora in basso`)
    assert.ok(sinistra + spot.width <= cella.x + cella.width + 0.001, `rotazione ${rotation}: sfora a destra`)
    assert.ok(basso + spot.height <= cella.y + cella.height + 0.001, `rotazione ${rotation}: sfora in alto`)
  }
})

test('il foglio del 2-up è orizzontale, quello del 4-up verticale', () => {
  const due = sheetGrid(2)
  assert.deepEqual([due.columns, due.rows], [2, 1])
  assert.ok(due.sheet.width > due.sheet.height)

  const quattro = sheetGrid(4)
  assert.deepEqual([quattro.columns, quattro.rows], [2, 2])
  assert.ok(quattro.sheet.height > quattro.sheet.width)
})

test('l imposizione a sella accoppia la prima pagina con l ultima', () => {
  assert.deepEqual(bookletOrder(8), [7, 0, 1, 6, 5, 2, 3, 4])
  assert.deepEqual(bookletOrder(4), [3, 0, 1, 2])
})

test('le pagine mancanti del libretto diventano facciate bianche', () => {
  const ordine = bookletOrder(5)
  assert.equal(ordine.length, 8, 'si arrotonda sempre al multiplo di quattro')
  assert.equal(ordine.filter((voce) => voce === null).length, 3)
  assert.deepEqual(
    ordine.filter((voce) => voce !== null).sort((a, b) => a - b),
    [0, 1, 2, 3, 4],
    'ogni pagina compare una volta sola',
  )
  assert.throws(() => bookletOrder(0), /non ha pagine/)
})

// ------------------------------------------------------ quarti di giro ---

test('una rotazione fuori standard va al quarto di giro più vicino', () => {
  assert.equal(quarterTurn(44), 0)
  assert.equal(quarterTurn(46), 90)
  assert.equal(quarterTurn(135), 180, 'il mezzo quarto si arrotonda verso l alto')
  assert.equal(quarterTurn(-135), 270, 'anche sui negativi, come Math.round')
  assert.equal(quarterTurn(Number.NaN), 0)
  assert.equal(quarterTurn('270'), 270)
})

test('margini troppo grandi e documenti vuoti hanno un codice', () => {
  assert.throws(() => insetCell({ x: 0, y: 0, width: 10, height: 10 }, 5), { code: 'layout.marginTooLarge' })
  assert.throws(() => bookletOrder(0), { code: 'layout.noPages' })
})

// ------------------------------------------------- posizioni sul bordo ---

test('le posizioni sul bordo coprono i sei punti della pagina', () => {
  const page = { width: 600, height: 800 }
  const box = { width: 100, height: 20 }
  assert.deepEqual(edgePosition('basso-sinistra', page, box), { x: EDGE_MARGIN, y: EDGE_MARGIN })
  assert.deepEqual(edgePosition('basso-centro', page, box), { x: 250, y: EDGE_MARGIN })
  assert.deepEqual(edgePosition('basso-destra', page, box), { x: 600 - EDGE_MARGIN - 100, y: EDGE_MARGIN })
  assert.deepEqual(edgePosition('alto-sinistra', page, box), { x: EDGE_MARGIN, y: 800 - EDGE_MARGIN - 20 })
  assert.deepEqual(edgePosition('alto-centro', page, box), { x: 250, y: 756 })
  assert.deepEqual(edgePosition('alto-destra', page, box), { x: 476, y: 756 })
  assert.deepEqual(
    labelPosition('alto-destra', { width: 600, height: 800, textWidth: 100, size: 20 }),
    edgePosition('alto-destra', page, box),
    'le etichette usano la stessa geometria',
  )
})

// ------------------------------------------------------------- testo ---

test('il font standard accetta solo testo Latin-1 stampabile', () => {
  assert.equal(isStandardFontText(''), true)
  assert.equal(isStandardFontText('Città è già lì — no'), false, 'la lineetta lunga è fuori da Latin-1')
  assert.equal(isStandardFontText('Città è già lì'), true)
  assert.equal(isStandardFontText('a\nb'), false, 'i caratteri di controllo non si stampano')
  assert.equal(isStandardFontText('测试'), false)
})

// ----------------------------------------------------------- immagini ---

test('il formato di un immagine si riconosce dai primi byte', () => {
  assert.equal(detectImageFormat(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'jpg')
  assert.equal(detectImageFormat(Buffer.from([0xff, 0xd8, 0xff])), null, 'troppo corto')
  assert.equal(detectImageFormat(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), 'png')
  assert.equal(detectImageFormat(Buffer.from('%PDF-1.7')), null)
})

test('fitInside rispetta il margine, centra e non ingrandisce mai', () => {
  const piccola = fitInside({ width: 100, height: 50 }, { width: 600, height: 800 }, 20)
  assert.deepEqual(piccola, { width: 100, height: 50, x: 250, y: 375 })
  const grande = fitInside({ width: 2000, height: 1000 }, { width: 600, height: 800 }, 50)
  assert.equal(grande.width, 500)
  assert.equal(grande.height, 250)
  assert.equal(grande.x, 50)
  assert.equal(grande.y, (800 - 250) / 2)
})

test('readImageFile rifiuta ciò che non è PNG né JPG; embedImage incorpora il formato giusto', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pdfix-img-'))
  try {
    const finta = path.join(dir, 'finta.png')
    writeFileSync(finta, 'non un immagine')
    await assert.rejects(readImageFile(finta), { code: 'image.notPngOrJpg' })

    const document = await PDFDocument.create()
    for (const file of ['sample.png', 'sample.jpg']) {
      const picture = await readImageFile(path.join(fixtures, file))
      const image = await embedImage(document, picture)
      assert.ok(image.width > 0 && image.height > 0, file)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// --------------------------------------------------------- imposizione ---

test('imposePages crea un foglio per gruppo e lascia bianche le facciate nulle', async () => {
  const source = await PDFDocument.create()
  for (let index = 0; index < 3; index++) source.addPage([200, 300])
  const progress = []
  const { document, sheets } = await imposePages(source, {
    order: [2, 0, 1, null],
    perSheet: 2,
    margin: 0,
    onSheet: (step) => progress.push(step),
  })
  assert.equal(sheets, 2)
  assert.equal(document.getPageCount(), 2)
  assert.deepEqual(document.getPage(0).getSize(), { width: PAGE_SIZES.a4.height, height: PAGE_SIZES.a4.width })
  assert.deepEqual(progress, [
    { index: 0, total: 4, sheets: 1 },
    { index: 2, total: 4, sheets: 2 },
  ])

  const quattro = await imposePages(source, { order: [0, 1, 2], perSheet: 4, margin: 10, frame: true })
  assert.equal(quattro.sheets, 1)
  assert.deepEqual(quattro.document.getPage(0).getSize(), PAGE_SIZES.a4)
})

// ------------------------------------------------------------- pagine ---

test('le selezioni di pagine errate hanno un codice e i loro parametri', () => {
  assert.throws(() => parsePageSelection(' ', 3), { code: 'pages.empty' })
  assert.throws(() => parsePageSelection(',,', 3), { code: 'pages.none' })
  assert.throws(() => parsePageSelection('0', 3), (error) => error.code === 'pages.outOfRange' && error.params.page === 0)
  assert.throws(() => parsePageSelection('2-3', 1), { code: 'pages.outOfRange' })
  assert.throws(() => parsePageSelection('2-', 1), { code: 'pages.reversed' }, 'coda aperta oltre la fine')
  assert.throws(() => parsePageSelection('3-2', 3), (error) => error.code === 'pages.reversed' && error.params.part === '3-2')
  assert.throws(() => parsePageSelection('1;2', 3), { code: 'pages.invalid' })
  assert.throws(() => splitGroups('intervalli', ' ', 3), { code: 'pages.rangesMissing' })
  assert.deepEqual(parsePageSelection('2-', 3), [1, 2])
  assert.deepEqual(splitGroups('intervalli', '3,1-2', 3), [[2], [0, 1]])
  assert.deepEqual(complementOf([5], 2), [0, 1], 'un indice fuori dal documento non toglie nulla')
  assert.equal(formatPageLabel('sconosciuto', 4, 9), '4')
})

// ------------------------------------------------------------- moduli ---

test('i valori del modulo vengono scritti per tipo di campo', async () => {
  const document = await PDFDocument.create()
  const page = document.addPage()
  const form = document.getForm()
  const nome = form.createTextField('nome')
  nome.addToPage(page)
  const accetto = form.createCheckBox('accetto')
  accetto.addToPage(page)
  const reparto = form.createDropdown('reparto')
  reparto.setOptions(['Vendite', 'Tecnico'])
  reparto.addToPage(page)

  assert.equal(readForm(document).fields.length, 3)
  assert.equal(applyValue(nome, 42), true)
  assert.equal(nome.getText(), '42')
  assert.equal(applyValue(accetto, true), true)
  assert.equal(accetto.isChecked(), true)
  assert.equal(applyValue(accetto, ''), true)
  assert.equal(accetto.isChecked(), false)
  assert.equal(applyValue(reparto, ''), false, 'vuoto significa non scegliere')
  assert.equal(applyValue(reparto, 'Tecnico'), true)
  assert.deepEqual(reparto.getSelected(), ['Tecnico'])
  assert.throws(
    () => applyValue(reparto, 'Magazzino'),
    (error) => error.code === 'form.valueNotAllowed' && error.params.field === 'reparto' && error.params.value === 'Magazzino',
  )

  assert.deepEqual(describeField(nome), { name: 'nome', type: 'text', value: '42' })
  assert.deepEqual(fieldParam(describeField(accetto)), { key: 'campo:accetto', label: 'accetto', default: false, type: 'boolean' })
  assert.ok(nome instanceof PDFTextField)
})

test('un documento senza campi viene rifiutato con un codice', async () => {
  const document = await PDFDocument.load(readFileSync(path.join(fixtures, 'sample1.pdf')))
  assert.throws(() => readForm(document), { code: 'form.noFields' })
})

// --------------------------------------------------------- segnalibri ---

test('gli errori dell elenco dei segnalibri hanno un codice', () => {
  assert.throws(() => parseOutlineSpec('senza separatore', 3), { code: 'bookmarks.invalidLine' })
  assert.throws(() => parseOutlineSpec(': titolo', 3), { code: 'bookmarks.invalidLine' })
  assert.throws(() => parseOutlineSpec('4: oltre', 3), (error) => error.code === 'pages.outOfRange' && error.params.count === 3)
  assert.throws(() => parseOutlineSpec('1.5: mezza', 3), { code: 'pages.outOfRange' })
  assert.throws(() => parseOutlineSpec('2:', 3), (error) => error.code === 'bookmarks.missingTitle' && error.params.page === 2)
  assert.throws(() => parseOutlineSpec('\n\n', 3), { code: 'bookmarks.empty' })
  assert.deepEqual(parseOutlineSpec('1: Uno: e mezzo\r\n3: Tre', 3), [
    { title: 'Uno: e mezzo', pageIndex: 0 },
    { title: 'Tre', pageIndex: 2 },
  ])
})

test('i nomi di file dai titoli restano brevi e senza caratteri vietati', () => {
  assert.equal(safeFileName('  ..Capitolo: 1/2?  ', 'x'), 'Capitolo- 1-2-')
  assert.equal(safeFileName('...', 'riserva'), 'riserva')
  assert.equal(safeFileName('a'.repeat(80), 'x').length, 60)
  assert.deepEqual(bookmarkGroups([{ title: 'A', pageIndex: 1 }], 3), [{ title: 'A', indices: [1, 2] }])
})
