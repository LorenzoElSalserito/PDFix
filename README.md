# PDFix

![PDFix icon](build/icon.png)

A desktop app for everyday PDF work: merge, split, extract, rotate, watermark,
number, describe, shrink — and convert to PDF/A for long-term archiving.

Everything happens on your computer. No file is ever uploaded anywhere, no
account is needed, and the installed app needs no runtime, interpreter or extra
library: you install it, you open it, it works.

<br clear="left" />

Available for **Windows** (installer or portable), **macOS** (Intel and Apple
Silicon) and **Linux** (AppImage, `.deb` and `.rpm`), in **English** and
**Italian**.

---

## What it can do

| Feature | What it does |
|---|---|
| **Merge PDFs** | Joins several documents into one, in the order you choose — drag the rows to reorder. |
| **Convert to PDF/A** | Rewrites a document as PDF/A-1b, the format archives ask for. |
| **Extract pages** | Keeps only the pages you list (`1-3,7`), in the order you list them. |
| **Delete pages** | Removes the pages you list and keeps everything else. |
| **Rotate pages** | Turns selected pages by 90°, 180° or 270°. |
| **Split PDF** | Produces one file per page, or one file per range, into a folder you pick. |
| **Pages per sheet** | Puts two or four pages on every sheet, so printing uses less paper. |
| **Booklet** | Imposes the document for saddle stitching: print double-sided on the short edge, fold in half. |
| **Uniform page size** | Brings mixed A4, A5 and scan sizes to one format, scaled and centred, never distorted. |
| **Trim margins** | Narrows the visible area of the pages — handy on crooked scans and black borders. |
| **Images to PDF** | Turns JPG and PNG files into a document, one image per page, at original size or fitted to A4. |
| **Watermark** | Lays a diagonal text over every page — size, opacity and angle are yours to set. |
| **Image watermark** | Places your logo or stamp over the pages you choose, at the position, size and opacity you set. |
| **Page numbers** | Prints page numbers in any of six positions, optionally as “3 / 12”. |
| **Bates numbering** | Numbers a whole bundle with one continuous sequence that carries on from file to file, as legal work requires. |
| **Read form fields** | Lists the fillable fields of a form and saves them as a JSON file. |
| **Fill in the form** | Asks for a value for every field the document actually has, then writes them in. |
| **Lock the form** | Turns filled fields into fixed content: the document looks the same and can no longer be edited. |
| **Edit metadata** | Sets title, author, subject and keywords. |
| **Attach a file** | Embeds a file — an XML invoice, a spreadsheet — and writes the result as PDF/A-3b, the format compliant archiving asks for. |
| **Create bookmarks** | Builds the navigable outline from a list of pages and titles. |
| **Split at bookmarks** | One file per top-level bookmark, each named after the bookmark. |
| **Protect with a password** | Encrypts the document with AES-256 and sets what a reader may print, copy or change. |
| **Remove the protection** | Produces an unencrypted copy, given the password. |
| **Signature on the page** | Places your scanned signature — a PNG or a JPG — on the page: drag it onto the live preview of the document, resize it, pick the page. With the keyboard: arrows move it, <kbd>+</kbd> and <kbd>−</kbd> resize it. |
| **Optimise** | Repacks the document to make it smaller, without touching the pages. |

**Trim margins is framing, not redaction.** The content outside the visible area
stays in the file and can still be extracted — use it to tidy a scan, never to
hide anything.

**A password you forget cannot be recovered.** PDFix encrypts with AES-256 and
keeps nothing: without the password the document is gone. Write it down before
you close the dialog.

**A signature on the page is not a digital signature.** It is the image of your
handwriting, placed where you would sign on paper: it proves nothing
cryptographically, and any reader can see it is a picture. Certificate-based
PAdES signing is not available in this version.

**The preview never leaves the computer.** The page you drag the signature onto
is rendered locally, in the application window, like every other operation.

The PDF/A switch also applies to merging: combine several documents and get a
PDF/A-1b file straight away.

> **A note on PDF/A.** PDFix writes everything the standard asks of the document
> itself: the `%PDF-1.4` header, a file identifier, an output intent with an
> embedded sRGB colour profile and the XMP metadata that declares conformance.
> Fonts and images come from your original file as they are — if the original
> does not embed its fonts, no tool can make it conformant by rewriting
> metadata.

---

## Installing

| System | File | How |
|---|---|---|
| Windows | `pdfix_vX.Y.Z_x64_setup.exe` | Installer for your user account, no administrator rights: pick the folder, get Start menu and desktop shortcuts, uninstall from *Settings → Apps*. |
| Windows | `pdfix_vX.Y.Z_x64_portable.exe` | Portable: run it, no installation. Your settings are kept in `%APPDATA%\PDFix`, temporary files in `%TEMP%`. |
| macOS | `pdfix_vX.Y.Z_arm64.dmg` / `_x64.dmg` | Open the disk image and drag PDFix into Applications. |
| Debian / Ubuntu | `pdfix_vX.Y.Z_amd64.deb` | `sudo apt install ./pdfix_vX.Y.Z_amd64.deb` |
| Fedora / RHEL / openSUSE | `pdfix_vX.Y.Z_x86_64.rpm` | `sudo dnf install ./pdfix_vX.Y.Z_x86_64.rpm` (openSUSE: `sudo zypper install ./…`) |
| Any Linux | `pdfix_vX.Y.Z_x86_64.AppImage` | `chmod +x`, then run it. |

The macOS packages are not signed: if macOS refuses to open PDFix the first
time, allow it from *System Settings → Privacy & Security → Open Anyway*.

---

## Using it

When you launch PDFix a small logo window appears for a moment: the app is
warming up its engine, and the main window opens as soon as everything is ready.

1. **Add files** — click the drop area (or reach it with <kbd>Tab</kbd> and
   press <kbd>Enter</kbd>), drag files onto it, or press
   <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>O</kbd>. On Linux you can also right-click
   a PDF in the file manager and open it with PDFix.
2. **Put them in order** — drag the handle on the left of each row, or focus
   the handle and use the arrow keys (<kbd>Alt</kbd>+arrows work from anywhere
   on the row). Remove a file with the ✕, or empty the list
   (<kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>Backspace</kbd>).
3. **Pick a command** — only the commands that fit what you loaded stay
   enabled; hover a disabled one to read why.
4. **Set the details** — commands that need them (page ranges, angle, watermark
   text…) ask in a small window first.
5. **Choose where to save** — a normal save dialog; splitting asks for a folder
   instead.

The result is written straight to disk and the app tells you how many pages it
produced and how big the file is.

### Viewing a document

You can read any PDF in the list without leaving PDFix: click the eye button on
its row, double-click the row, or focus the row and press <kbd>Enter</kbd>.
The document opens over the whole window and is drawn on your computer, with
no network access.

| To… | Do this |
|---|---|
| Move between pages | Scroll, use ‹ and ›, type a page number and press <kbd>Enter</kbd>, or press <kbd>Home</kbd>/<kbd>End</kbd> for the first and last page (<kbd>←</kbd>/<kbd>→</kbd> also turn pages when nothing scrolls sideways). When the document numbers its own pages (for example roman numerals in a book's front matter) the toolbar shows that number with the real position, such as "iii (3 of 120)", and the page field accepts either |
| Zoom | − and +, the zoom menu (automatic, page width, whole page, actual size, 25%–400%), <kbd>Ctrl</kbd>+mouse wheel, or <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>=</kbd>, <kbd>-</kbd> and <kbd>0</kbd> (actual size). While the viewer is open these shortcuts zoom the document, not the interface |
| See all pages | The panel button at the left of the toolbar shows **Thumbnails**, and **Contents** when the document has a table of contents. Click a thumbnail or an entry, or move with the arrow keys and press <kbd>Enter</kbd>. On wide windows the panel sits beside the page and stays as you left it until PDFix closes; on small windows it slides over the page and closes after you pick one |
| Find text | <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>F</kbd> or the magnifier. The bar shows "3 of 12"; <kbd>Enter</kbd>/<kbd>Shift</kbd>+<kbd>Enter</kbd>, <kbd>F3</kbd>/<kbd>Shift</kbd>+<kbd>F3</kbd> or <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>G</kbd> go to the next or previous match. **Match case**, **Whole word** and **Highlight all** refine the search; <kbd>Esc</kbd> closes the bar. A scanned document with no text says so: searching it would need text recognition (OCR), which PDFix does not offer today |
| Rotate | ↺ and ↻ turn the view only: the file on disk is not changed (use **Rotate pages** for that) |
| Copy text | Select it with the mouse and press <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>C</kbd>, unless the document forbids copying |
| Follow links | Links inside the document jump to their page; a web or e-mail link asks for confirmation, showing the full address, and then opens in your browser or mail program |
| Close | <kbd>Esc</kbd> or ✕ — you are back on the row you started from |

A damaged file shows a message with **Try again** and **Close**.
A password-protected document asks for its password (the eye button shows what
you typed). A wrong password lets you try again; **Cancel** or <kbd>Esc</kbd>
closes the viewer. The password only unlocks the view: it is not saved,
logged or sent anywhere, and the file stays protected — use **Remove the
protection** to change that. Don't need the viewer? Switch it off under
**Settings → Features**.

#### Opening and comparing a result

After an operation succeeds, the result message offers:

- **Open** — shows the new PDF in the viewer straight away.
- **Compare** — puts the original (**Before**) and the result (**After**) side
  by side, for operations that turn one PDF into one PDF (rotate, watermark,
  crop, number, optimize…). With **Sync** on, scrolling or zooming one side
  takes the other to the same page and zoom; switch it off to move them
  separately. On small windows the two documents take turns, with a
  **Before**/**After** tab each.
- **Show in folder** — opens your file manager with the result selected. It
  is the only action for results that are not PDFs, such as the JSON list of
  form fields.

When an operation fills a folder (split, split by bookmarks, Bates numbering)
the message lists the first files it produced, each one opening in the viewer
with a click, followed by "and N more".

---

## Settings

Open them with the gear button or <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>,</kbd>.

| Setting | What it changes |
|---|---|
| **Language** | English or Italian, for the whole app and its system dialogs. You can also switch it from the dropdown in the title bar. |
| **Theme** | Light, dark, or follow the system. |
| **Interface zoom** | 10% to 150% — useful on very small screens and on very dense ones. |
| **Memory limit** | How much memory the processing may use. Automatic by default (half your RAM); raise it for very large documents. |
| **Processing timeout** | How long a job may run before it is stopped. |
| **PDF/A by default** | Pre-selects PDF/A conversion at startup. |
| **Remember last folder** | Open and save dialogs start where you left off. |
| **Features** | Switch off the commands you never use: they disappear from the toolbar. The document viewer can be switched off here too. |
| **AI assistants** | Let an assistant on this computer use PDFix on the folders you choose. Off by default: see [Using PDFix from an AI assistant](#using-pdfix-from-an-ai-assistant). |

“Measure real limit” runs a real processing job and reports the memory ceiling
actually in force — handy when a big document fails and you want to know
whether raising the limit will help.

The window works from 800×600 up to 4K, and your settings are remembered
between sessions.

---

## Using PDFix from an AI assistant

Claude, Codex, Gemini and other assistants that speak MCP (Model Context
Protocol) can use PDFix on your files: “merge the three quotes in this folder”,
“which of these forms are still empty?”.

1. In **Settings → AI assistants**, choose what an assistant can do: read
   documents, or also create new ones.
2. Add the folders to open. Outside them an assistant neither reads nor writes.
3. Pick your assistant, copy the configuration, save, and paste it where the
   settings say.

- It is **off** until you turn it on, and the assistant starts PDFix by itself:
  no port is opened and PDFix still makes no network connection.
- The result is always a **new file**: originals are never changed.
- Passwords, certificates and signatures are not available to assistants.
- What an assistant reads reaches the company that runs it. Open only the
  folders you want to share.

The portable Windows version cannot be connected: use the
installer, the AppImage, the `.deb`, the `.rpm` or the macOS app.

---

## Help and bug reports

The **i** button in the title bar shows the version, the author and the
licence — and a **Report a bug** button that opens your mail app with the
subject already filled in and the version details of your installation in the
message, so a report takes one click and a description.

The same window has a **Donate** button that opens the project's PayPal page in
your browser. Donating is entirely optional: PDFix is free software under the
AGPLv3 and every feature works the same either way.

---

## Supporting PDFix

PDFix is written and maintained by one person, in his spare time. To keep it
free, open source and without ads, accounts or tracking, it asks for support
in a plain, transparent way:

- **Once a month**, the first time you start PDFix in a new calendar month, a
  short note from the developer appears after the splash screen. It never
  appears on the very first start after installing, never more than once a
  month, and never on top of another dialog, the document viewer or a task in
  progress.
- It suggests **€5, €10 (marked "suggested"), €25 or €50**, each with what it
  helps pay for, plus **Other amount**. Choosing one opens PayPal in your
  browser with that amount filled in; PDFix never sees the payment and never
  knows whether you donated.
- **Not now**, the ✕ button or Esc close it straight away.
- **It cannot be turned off** — there is no setting for it. That is a
  deliberate choice, and the reason this section exists: you know in advance
  exactly what it does. **PDFix works exactly the same whether you donate or
  not**; no feature is limited, delayed or unlocked.
- To show what PDFix did for you, the note mentions how many tasks it completed
  last month. That count is a **local counter** in your preferences file: it
  never leaves your computer, and the note itself is part of the app — nothing
  is downloaded.

---

## Privacy

PDFix opens files you point it at, writes the file you ask for, and nothing
else. It makes no network connections, collects no telemetry and stores nothing
beyond your own preferences (a single JSON file in your user profile, which
also holds the month of the last donation note and the local count of
completed tasks described in [Supporting PDFix](#supporting-pdfix)).

---

## Building from source

```bash
npm install
npm start            # build and run
npm run dev          # development, with hot reload
npm test             # interface, engine and end-to-end suites
```

Requirements: Node.js 20.19+ and npm 9+. On Linux the end-to-end suite always
runs under a virtual display (`xvfb-run -a`, from the `xvfb` package), never on
your real screen.

### Packages

Building packages **never changes the version**. Every package is certified on
the final artifact before it counts as ready:

| Command | Builds | Certified by |
|---|---|---|
| `npm run package:linux` | AppImage, `.deb`, `.rpm` | the same command, locally (and in CI) |
| `npm run package:win` | NSIS installer + portable `.exe` (x64) | the *Release* workflow on GitHub Actions |
| `npm run package:mac` | `.dmg` + `.zip`, x64 and arm64 (macOS only) | the *Release* workflow on GitHub Actions |

`npm run package:linux` is a single command that builds **and** certifies:
format checks (`verify:artifacts`, `verify:deb`, `verify:rpm`),
the bundled runtimes started from a relocated copy with the host `PATH`
disabled inside a `bwrap` sandbox (`smoke:packaged`), the full end-to-end suite
on the extracted payload of every format, isolated the same way and always
under a virtual display (`xvfb-run`), and a final check that the version files
are unchanged. `npm run certify:linux` runs the certification alone on what is
already in `release/`. Temporary files go to `~/.cache/pdfix-build/tmp`
(override with `PDFIX_BUILD_TMPDIR`), because `/tmp` is often a small tmpfs.

Linux host tools: `fakeroot`, `dpkg-dev`, `rpm`, `cpio`, `squashfs-tools`,
`xvfb`, `binutils`, `appstream`, `desktop-file-utils`; `bubblewrap` for the
sandbox (without it the checks still run, with the host `PATH` disabled only)
and optionally `lintian`:

```bash
sudo apt install fakeroot dpkg-dev rpm cpio squashfs-tools xvfb bubblewrap lintian binutils appstream desktop-file-utils
```

Windows and macOS are certified only by CI: the *Release* workflow installs the
NSIS installer silently into a temporary folder, runs the bundled engine from
the installed app and from the portable executable, runs the end-to-end suite on
the installed app and uninstalls it; on macOS it copies the app out of each
`.dmg` and runs the suite on that copy.

Packages come out in `release/` as `pdfix_vX.Y.Z_<arch>.<ext>`.

### Releasing (bumps the version)

The version changes only when a release is asked for explicitly:
`npm run version:bump` (patch; `-- --minor`, `-- --major`, `-- --set X.Y.Z`)
updates `package.json`, `package-lock.json`, `CHANGELOG.md` and
`release-history.json` together. The `dist:bump*` scripts chain that bump with
a build (`dist:bump:linux` = bump + `package:linux`); every other script leaves
the version alone.

---

## License

GNU Affero General Public License v3.0 or later.
Copyright © 2026 Lorenzo De Marco.
