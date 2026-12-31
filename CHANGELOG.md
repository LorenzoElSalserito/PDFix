# Changelog

All notable changes to PDFix are listed in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the
version numbers follow [Semantic Versioning](https://semver.org/).

The section of the changes not released yet is the only place to write by hand:
`npm run version:bump` (also inside the `dist:bump*` scripts) moves it into a
dated section, updates `release-history.json` and creates it again, empty.

## [Unreleased]

## [1.3.6] - 2026-12-30

### Added
- AI assistants installed on your computer (Claude, Codex, Gemini and others) can use PDFix on the folders you choose, from **Settings → AI assistants**. They can list documents, read page counts, sizes, metadata and form fields and, if you allow it, use the features that are on: merge, split, rotate, fill in and more. The result is always a new file. It is off by default, opens no network connection, and never gives an assistant passwords, certificates or signatures.
- **Restore defaults** can be undone as long as the settings window stays open.
- The reasons why some commands are greyed out are now written below them, so you no longer have to hover over each one.

### Changed
- A missing or out-of-range value is explained next to its field, before you are asked where to save the result. An emptied number field stays empty instead of turning into 0.
- While PDFix is working, the file list can no longer be reordered or emptied by mistake.
- The AppImage starts without FUSE 2, which recent distributions no longer install.
- On Linux, software centres show PDFix with its description, icon and license.

### Fixed
- Opening a PDF with PDFix from the file manager or the terminal now adds it to the list. Before, PDFix started with an empty window.
- When a task ends, keyboard focus goes back to the command you started it from.
- “Edit metadata” starts from the title, author, subject and keywords the document already has. Before, changing one of them erased the others.
- Keywords keep their commas. “Edit metadata” used to save “annual report, 2026” as “annual report 2026”.
- Checkboxes in the command windows show what they do, with the explanation below. Some showed only the explanation, and others an internal code.
- The result of a task scrolls into view. In a window of the starting size it used to appear below the visible part of the page.
- A PDF whose pages cannot be read is reported as damaged, with its name. Before, some of these files showed a technical error in English.
- With one page the texts say “1 page”, not “1 pages”, and the viewer shows a single scroll bar.
- The `.deb` and `.rpm` packages name every system library PDFix needs, so it also starts on minimal installations.
- On Ubuntu 24.04 and later the `.deb` package starts with its processes isolated, as Chromium expects.
- The `.deb` and `.rpm` packages include the helper that isolates PDFix’s processes on systems without user namespaces, where PDFix could not start.
- Updating the `.rpm` package no longer removes the `pdfix` command. Removing the `.rpm` package no longer leaves its empty folders behind.
- The AppImage opens straight away. Before, it first asked you to accept its open-source license.

### Removed
- The Snap package. On Linux PDFix comes as `.deb`, `.rpm` and AppImage. If you use the Snap, remove it with `sudo snap remove pdfix` and install one of these: your documents stay where they are, only the settings start again from the defaults.

## [1.3.5] - 2026-12-07

### Added
- The viewer opens password-protected documents: it asks for the password in place of the page, with a button to show it while you type. If it is wrong the viewer says so and you can try again; "Cancel" or Esc closes. The password only opens the view: it is not saved, logged or sent anywhere, and the file stays protected.
- Side panel in the viewer, with thumbnails of every page (documents with thousands of pages stay smooth) and the outline of the document when it has one. Choose a page with a click, or with the arrows and Enter. In wide windows the panel sits next to the document and stays as you left it while PDFix is open; in small windows it slides over the page and closes after you choose.
- Search in the viewer: Ctrl/Cmd+F opens the bar, which shows "3 of 12"; Enter, Shift+Enter, F3 and Ctrl/Cmd+G go to the next or previous result. You can match case, search for whole words and highlight every result. On a document without text (a scan, for example) a message explains that searching it would need text recognition (OCR), which PDFix does not offer today.
- After a successful operation the result message offers "Open", which shows the result in the viewer at once, and "Show in folder", which opens the file manager with the file already selected. When the operation fills a folder (split, split at bookmarks, Bates numbering) a list of the first files appears, each of which opens with a click, followed by "and N more". For a result that is not a PDF, such as the list of form fields in JSON, only "Show in folder" is offered.
- "Compare" puts the source document ("Before") and the result ("After") side by side for the operations that turn one PDF into another (rotate, watermark, trim, number, optimize…). With "Sync" on, scrolling or zooming one side takes the other to the same page and the same zoom; with it off, each side moves on its own. In narrow windows the two documents alternate in two tabs. The comparison does not appear when the operation joins several files or produces more than one.
- The viewer shows the page numbers printed on the document when it has them: for example "iii (3 of 120)" in the opening pages of a book. In the page field you can type the label ("iii", "A-1") or the number.
- Very large documents open quickly: in a PDF of 2000 pages the first page appears in less than 3 seconds, and closing the viewer frees the memory used by pages and thumbnails at once.
- Once a month, the first time you open it in a new month and after the start-up screen, PDFix invites you to support its development with a donation. The message, signed by Lorenzo, says how many tasks PDFix completed in the month just ended (the count stays on your computer and is sent to nobody), suggests €5, €10 (recommended), €25 and €50, each with what it makes possible, plus "Other amount", and opens PayPal in the browser with the amount already set. "Not now", ✕ and Esc close it at once. It does not appear at the first start after installing, nor over another dialog, the viewer or a task in progress; it cannot be turned off, but PDFix works the same whether you donate or not, and does not know if you did.

### Changed
- The viewer loads less code: the pdf.js style sheet is reduced to the rules PDFix uses (from about 170 KB to about 25 KB), with no change in how pages look.
- The scroll bars of the whole app (list, windows, viewer) take the colors of the theme, light or dark, with rounded corners and a highlighted state under the pointer.

### Fixed
- In the outline of the viewer the focus stays on the chosen entry: after a jump it no longer ends up inside the page (sometimes at once, sometimes at the next zoom), so the arrows keep moving between entries.
- The automatic check of the PAdES digital signature (a hidden feature) no longer fails at random: it misread signatures ending with a zero byte, about one in 256. The signature produced was already correct.

## [1.3.4] - 2026-12-06

### Added
- Document viewer: every PDF in the list opens in the full window with the eye button, a double click on the row or Enter. You can scroll through the pages, jump to a page, zoom in and out (also with Ctrl+wheel and with Ctrl/Cmd+plus, minus and 0, which act on the document and not on the interface while the viewer is open), fit the width or the page, rotate the view without touching the file, select and copy text, and follow internal links. Esc closes it and takes you back to the row you started from. Everything is drawn on your computer, without network, in the light and dark themes, in Italian and English.
- A link to a site or an e-mail address inside a document opens in the browser or in the mail program only after a confirmation that shows the full address.
- If a document is damaged the viewer says so with a clear message and offers "Try again" and "Close"; password-protected documents do not open in the viewer yet, and the message suggests removing the protection first.
- The viewer can be turned off in the preferences, among the features.
- Windows also has an installer (`pdfix_vX.Y.Z_x64_setup.exe`): it installs for the current user only, without administrator rights, with shortcuts in the Start menu and on the desktop, and uninstalls from *Settings → Apps*. The portable version stays, with the new name `pdfix_vX.Y.Z_x64_portable.exe`.
- Linux has an `.rpm` package for Fedora, RHEL and openSUSE, next to AppImage, `.deb` and snap.
- The whole interface can be used from the keyboard: the upload area is reached with Tab and opens with Enter or Space; in the list the arrows on the handle move a document, and Alt+arrows move it from anywhere in the row; in the signature on the page the arrows move the signature (Shift for longer steps), and + and − or Alt+arrows resize it.
- Screen readers announce progress, outcome and errors, the new position of a moved document and that of the signature; dialogs are declared as such, keep the focus inside and give it back to the control that opened them.
- On Windows and Linux the shortcuts of the application menu work, which existed only on macOS before: Ctrl+Backspace empties the list, Ctrl+plus, Ctrl+minus and Ctrl+0 set the zoom of the interface. The menu bar stays hidden.

### Changed
- Error messages about documents, pages, entered values, forms and signature come in the language of the interface: before, they were always in Italian. The same goes for the reason why a command is disabled.
- Colors adjusted in both themes: secondary text, field borders and the "Report a bug" and "Donate" buttons reach the minimum contrast of WCAG AA. Every control has a visible focus ring.
- With the dark theme the start no longer flashes light: window and start-up screen follow the theme and language chosen in the preferences, instead of the theme of the system.
- With "reduce motion" on in the system, animations and transitions stop, including the sliding of the rows while you reorder them.
- The operations that fill a folder (split, split at bookmarks, Bates numbering) all report the folder and the files produced in the same way.
- Building the packages no longer changes the version: `npm run package:linux` builds and certifies AppImage, `.deb`, `.rpm` and snap on the final artifacts, `package:win` and `package:mac` build for Windows and macOS, which are certified in CI. The version advances only with `npm run version:bump` or with the `dist:bump*` scripts, which replace the old `dist*`.
- `npm run test:e2e` on Linux always runs on a virtual display (`xvfb-run -a`), even when started from an IDE.

### Fixed
- The preview of the signature on the page shows pages as they are: scans compressed in JBIG2 or CCITT and JPEG 2000 images, which used to stay blank, are now visible; Chinese, Japanese and Korean text with fonts not embedded in the document no longer disappears, and the standard fonts (Helvetica, Times…) look the same on every computer. Everything stays on your computer, with nothing downloaded.
- An operation no longer overwrites one of the files it starts from: if the chosen destination is one of the input documents, or a file produced in a folder would take its name, it stops and says so; the last messages left in Italian (time limit reached, memory exhausted, unsupported file, preview too large, feature disabled) also follow the language of the interface, and in the dark theme the background of the window matches that of the page.

### Security
- The interface has a strict Content-Security-Policy, applied by the main process, and can neither navigate outside the application nor open windows.
- The main process hands over bytes and accepts tasks only for files the user has chosen, dragged in or produced with PDFix, including the files named in the parameters (images, certificates, attachments). A compromised interface can no longer read other files on the disk.
- Hidden features, such as the withdrawn digital signature, can no longer be run by asking the main process for them directly.

## [1.3.3] - 2026-09-10

### Added
- Two versioned git guards in `.githooks/`, enabled on their own after `npm install`. Before a commit and before a push they check that the four version declarations — `package.json`, `package-lock.json`, `release-history.json`, `CHANGELOG.md` — agree **in the index**, that is in what the commit will really contain, not in the working folder. Three releases in a row stopped on the runner because a commit held only some of them: now it stops before leaving, and says which files are missing. `npm run verify:version` runs the same check by hand.

### Changed
- The description of the packages becomes "Your Swiss Army knife for PDFs" everywhere it is shown to whoever installs: npm manifest, synopsis and long description of the `.deb`, comment of the menu entry, summary of the snap. The previous wording promised only merging and conversion to PDF/A, while the application now does twenty-six operations: readers of the package page could not know.

### Fixed
- The check on the permissions of the git guards reads the mode recorded in the index (`100755`) instead of the one of the file system: Windows has no execute bit, and there `statSync` always answered no, which made the suite fail on that system alone. It is also the right check, because the index decides whether the hook will be executable after a checkout.
- `run-packaged-e2e.js` no longer runs the suite when it is simply imported. Its `main()` sat at the top level of the module, without the entry guard all the other scripts have: importing it, as a test does to reuse one of its functions, started the whole suite or exited with an error when there was no packaged application. Locally the `release/` folder existed and the tests passed; on every runner the whole test file failed. A new test now requires the guard in any script that has a `main()`.
- The marker of a pending release is no longer set by a resynchronization (`version:bump --no-bump`) nor by a build in CI: neither uses up a version number, and finding it set tied the next bump to the current version.
- `version:bump` lists the files it has just rewritten: the version lives in four places, and committing only some of them makes the consistency guard fail once the release has started.

## [1.3.2] - 2026-09-10

### Fixed
- The release no longer tries to publish the packages. With `publish: null` in the manifest, electron-builder still resolves the Snap Store publisher when the build starts from a tag: on the runner it looked for `snapcraft`, did not find it and failed a release already built and verified. The scripts now pass `--publish never`: the workflow uploads the artifacts, not electron-builder.
- The macOS build produces both architectures again. The target names passed to `electron-builder` on the command line (`--mac dmg zip`) replace the list in the manifest, architectures included: CI built only the one of the runner and the Intel DMG was never made. Now the scripts name only the system (`--mac`, `--win`, `--linux`) and the formats are declared in one place, `package.json`.
- The end-to-end suite on the packaged application also starts on Windows: it was started through `npx`, which there is `npx.cmd`, and `spawnSync` cannot run it without a shell. Playwright did not start and the command exited with 1 without printing anything, not even a trace file to upload. Now this Node is used directly with the Playwright command line, and a failed start is reported instead of being swallowed.

## [1.3.1] - 2026-09-08

### Fixed
- Dialogs no longer close when a drag started inside the panel ends on the background. Placing the signature near the edge and releasing the pointer outside the frame made the window disappear with all the work done, and made the end-to-end tests fail on the macOS runners, where the window is smaller and the gesture leaves it sooner. A real click on the background still closes.
- The gestures of the end-to-end tests are measured in fractions of the preview instead of fixed pixels: the same test holds at any window size.

### Changed
- The maintainer of the packages is `Lorenzo De Marco <commercial.lorenzodm@gmail.com>` everywhere: npm author, `Maintainer` field of the `.deb`, constant of the pipeline and all seven entries of the release history. The GitHub no-reply alias used before receives no mail: as a Debian maintainer it was an unreachable address. The consistency guard now checks that the four places stay aligned, and a test explicitly refuses a `users.noreply.github.com` address.

## [1.3.0] - 2026-09-08

### Added
- **Signature on the page**: the image of your own signature, a PNG or a JPG, placed on the document. The window shows a preview of the real page, drawn locally, and you place the signature by dragging it: the handle resizes it, the arrows move it slightly, the selector changes page. What you see in the preview is what the document gets, because the position travels in fractions of the page and not in screen pixels.
- Rotated pages are handled: on a sheet with `/Rotate` the signature stays upright and inside the margin instead of lying on its side.
- Dedicated end-to-end tests: the signature that was dragged, moved with the arrows, resized with the handle and put on a different page is found again in the PDF by reading back the coordinates written in the file, within two pixels of the preview.

### Changed
- The digital signature with a PKCS#12 certificate is no longer among the commands: it needs a valid certificate and an explanation the interface does not give yet. The engine and its tests stay in place, and the feature becomes visible again by removing a flag in the catalog.
- Structured parameters cross the IPC boundary as plain data: Vue's reactivity also wraps nested objects, and the call would have failed with "An object could not be cloned".

## [1.2.0] - 2026-09-08

### Added
- The feature buttons are now divided into groups (Document, Pages, Layout, Content, Forms, Security), with tabs that show how many there are and filter the commands. Twenty-six buttons side by side were a wall: the grouping lives in the catalog, next to the descriptors, so a new feature is born in its place.
- Every command is a card with the symbol of its group; a green dot marks the operations that always produce a PDF/A, and the PDF/A switch has become a pill next to the tabs.
- End-to-end tests of dragging: files dropped in the upload area, images, duplicates, refused files, highlighting of the area and reordering of the list with three documents, including the check that only the handle drags.
- End-to-end tests of the feature buttons driven by the catalog: every operation has a button in the group it declares, every button opens its window or really starts the task, the tabs filter, and Esc closes without running anything.
- The entries of the drop-down lists of the parameters are translated, and a test checks that translations cover the whole catalog: labels, descriptions, parameters, hints, list entries, groups, fields and sections of the settings. A missing key now fails the suite instead of appearing in Italian in the middle of the English.

### Fixed
- **Dragging files loaded nothing.** The `FileList` of the drop event crossed Electron's context bridge as an empty object: the main process received a list without paths, and the application added neither files nor errors. The component now passes an array of `File`, which the bridge delivers intact.
- The "Features" section of the settings stayed in Italian with the interface in English: its translation key was missing.

### Changed
- The Windows build is **portable**: `pdfix_vX.Y.Z_x64.exe` runs without installation and without administrator rights, in keeping with an application that leaves nothing on the system. The NSIS installer is no longer produced.
- The macOS package is not signed implicitly: the identity is declared null in the manifest. Without a certificate the signature failed, and the building of the DMG with it.
- The pipeline checks the artifacts it has just built (`npm run verify:artifacts`): for every target declared in the manifest the file of the current version must exist, with both architectures where the manifest declares two. A DMG that does not build stops the release instead of leaving an incomplete folder.
- Continuous integration: `fakeroot`, `dpkg-dev` and `squashfs-tools` are also installed on the Linux runners, so the tests of the Debian package and of the snap really run instead of skipping themselves; those were the very checks missing when the release failed.
- `.gitattributes` sets line endings to LF at checkout: on Windows the automatic conversion to CRLF would have made the content comparisons and the package checksums fail on that system alone.

## [1.1.0] - 2026-08-31

### Added
- **Pages per sheet**: two or four pages on each sheet, with an adjustable margin and an optional cutting frame.
- **Booklet**: saddle-stitch imposition for stapled binding, with blank pages added when the pages are not a multiple of four.
- **Uniform page size**: brings a document with pages of different sizes to a single format (A3, A4, A5, Letter or that of the first page), scaling the content without distorting it.
- **Trim margins**: narrows the visible area of the chosen pages. The content cut away stays in the file: it serves to frame a scan, not to hide information, and the description says so.
- **Image watermark**: lays a PNG or JPG logo or stamp over the chosen pages, with adjustable position, width and opacity.
- **Bates numbering**: numbers a set of several documents with one continuous sequence, with prefix, suffix and fixed digits, as legal use requires.
- **PDF forms**: a list of the fillable fields in a JSON file, guided filling, where the window asks for a value for each field the document really has, and locking of the filled fields.
- Operations can ask for a file as a parameter (the image of a stamp) and can produce a file that is not a PDF: the save window follows the operation.
- **Attach a file**: embeds a file of any type in the document and produces a PDF/A-3b, the part of the standard that compliant archiving requires for a document accompanied by its own data, such as an electronic invoice with its XML.
- **Create bookmarks**: builds the navigable outline of the document from a list of pages and titles written in the window.
- **Split at bookmarks**: one file for each top-level bookmark, named after the bookmark instead of numbered.
- **Protect with a password**: AES-256 encryption with an opening password and an owner password, and separate permissions for printing, copying, editing, annotating and filling in forms.
- **Remove the protection**: produces a free copy from the password it was protected with.
- **Sign digitally**: PAdES signature with the user's own PKCS#12 certificate, without a timestamp and without any connection.
- The PDF/A profile now accepts the part of the standard: conversion stays PDF/A-1b, attachments require and produce PDF/A-3b.

### Changed
- The engine uses `@cantoo/pdf-lib` in place of `pdf-lib`: same API, with encryption added. The bundle of the engine goes from 0.95 MB to 2.02 MB, mostly due to `node-forge`, which the digital signature needs.

### Fixed
- The pipeline scripts recognize that they were started from the command line on Windows too, and in paths with spaces: the comparison made by joining `file://` to the path never matched, so `version-bump`, `deb-finalize` and the other tools were imported without doing anything and continuous integration failed on Windows.
- The names of the files inside the Debian package are always in POSIX form: the comparison with `DEBIAN/` used the separator of the system and got the expected permissions wrong outside Linux.
- The consistency guard no longer makes the engine tests fail on a freshly cloned copy: a missing build is still reported, but it is not mistaken for an inconsistency of the repository. The release flow compiles before running the suites.

## [1.0.2] - 2026-08-31

### Added
- "Donate" button in the about window: it opens the project's PayPal page in the browser. The contribution is optional and unlocks no feature.
- IntelliJ IDEA run configurations versioned in the repository: development start, build and start, the three test suites and the build of the Linux packages, available as buttons as soon as the project is opened.

### Fixed
- The development start no longer worked: Vite put the server on IPv6 only while the script waited for it on 127.0.0.1, so Electron was never launched and the wait never ended. The address of the development server is now explicit.
- The verification and testing scripts choose the artifact of the current version: with several builds in the `release/` folder they certified, or tested, the previous one.

## [1.0.1] - 2026-08-31

### Added
- Start-up screen with the logo: it stays visible for at least three seconds and gives way to the main window only when that is ready, so the application can no longer seem frozen when it opens.
- "i" button in the header with version, author, AGPLv3 license and runtime versions.
- "Report a bug" command: it opens the default mail program with the subject `[BUG PDFIX]`, the contact address and the version details already in the body of the message.
- Complete English translation of the interface, the system windows and the messages of the main process, with a language selector next to the settings button; the chosen language is remembered between sessions.

## [1.0.0] - 2026-08-30

### Added
- Page handling: extraction, deletion, rotation and splitting into several files.
- Creation of PDFs from JPG and PNG images, at their original size or laid out on A4.
- Text watermark, page numbering, metadata editing and document optimization.
- Parameters for each operation: every command that needs them asks for its own values in a window generated from the catalog.
- Dark mode and interface zoom from 10% to 150%, both remembered between sessions.
- Application icon in the header, and a window that can be used from 800×600 up to 4K.

### Changed
- The Chromium menu bar is no longer shown on Windows and Linux: the commands are all in the interface, with the matching keyboard shortcuts.
- The file list also accepts images; each operation declares the formats it can handle and stays disabled on the others.

### Fixed
- The window could stay invisible when the graphics compositor was idle (locked screen or minimal session): now it is also sure to appear once loading is complete.

## [0.9.0] - 2026-08-30

Release candidate: a complete application, verified and packaged for the three
platforms.

### Added
- Electron desktop application for Windows, macOS and Linux (deb, AppImage, Snap, NSIS, DMG).
- PDF merging and conversion to PDF/A-1b with an internal engine based on pdf-lib, run in a separate process: no external runtime to install.
- Settings with a memory limit for tasks, time limit, path behavior and activation of single features.
- Catalog of operations as the single source of truth: the interface generates the commands, it does not know them.
- Release pipeline with automatic versioning, a compliant Debian changelog and rebuilding of the `.deb` package.
- Automatic check of the packages produced: compliance of the `.deb` and integrity of the Snap image.
- Continuous integration workflow on Linux, Windows and macOS.
- Test suite on three levels: interface, engine and the real application end to end.
