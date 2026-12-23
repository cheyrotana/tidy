# Tidy

Tidy is a desktop app that keeps your Downloads folder (and any other folder you pick) in order. When a new file arrives, Tidy works out what it is and moves it to the right folder a few seconds later.

- **Private.** Files are read and sorted on your computer. Nothing is uploaded.
- **Undoable.** Every move can be undone, one at a time or all together.
- **Careful.** Removed files go to the Recycle Bin. Nothing is overwritten: if a name is taken, the new file gets "(1)".

## What it does

| Feature                | What you get                                                                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Automatic sorting**  | New files are moved as they arrive, or held for your approval if you choose "Ask me first".                                                                  |
| **Sorting by content** | Tidy reads the file's name and first pages, so an invoice goes to `Documents\Invoices`. Add your own topics to get folders like `Documents\Networking\Labs`. |
| **Reading scans**      | Text in photos and scanned PDFs is read with the text recognition built into Windows, offline.                                                               |
| **Clear names**        | A file like `scan0042.pdf` can be renamed from what is written in it, such as `Invoice 2291 – 2026-12.pdf`.                                                  |
| **Exact copies**       | If the same file is already in the destination folder, the extra copy goes to the Recycle Bin. You can choose to keep both instead.                          |
| **Free up space**      | Finds exact copies, older versions of a document, empty folders, old installers and very big files.                                                          |
| **Sort a whole drive** | Files a drive into the folders it already has. Programs, games and code projects are left alone.                                                             |
| **Search**             | Finds files by name or by the words inside them.                                                                                                             |
| **Learning**           | When you move a sorted file somewhere else with **Move…**, Tidy remembers and files similar ones there.                                                      |

### Where files go at first

Tidy looks at a file's content first. If nothing there fits, the rules decide:

| File                                                            | Goes to                                          |
| --------------------------------------------------------------- | ------------------------------------------------ |
| Invoices, receipts, contracts, CVs, tickets, assignments, labs… | `Documents\<Type>` or `Documents\<Topic>\<Type>` |
| Screenshots                                                     | `Pictures\Screenshots\<year>-<month>`            |
| Installers (`.exe`, `.msi`, `.apk`…)                            | `Downloads\Installers`                           |
| Zips and other archives                                         | `Downloads\Archives`                             |
| Everything else Tidy recognises                                 | `Downloads\PDFs`, `Downloads\Images` and so on   |

Unfinished downloads, hidden and system files, and shortcuts stay where they are. So do files of a kind Tidy does not know.

## Install on Windows

You need [Node.js](https://nodejs.org) 22.12 or newer and [Git](https://git-scm.com) to build the installer. The finished app does not need them.

1. Get the code and its dependencies:

   ```powershell
   git clone https://github.com/cheyrotana/tidy.git
   cd tidy
   npm ci
   ```

2. Build the installer:

   ```powershell
   npm run build:win
   ```

3. Run `dist\tidy-0.1.0-setup.exe`. It installs Tidy for your user account and adds a desktop and Start menu shortcut.

The installer is not signed, so Windows may show "Windows protected your PC". For an installer you built yourself, choose **More info › Run anyway**.

**To update:** quit Tidy from its tray icon, run `git pull` and `npm ci`, then repeat steps 2 and 3. Your settings are kept.

**To uninstall:** open Windows **Settings › Apps › Installed apps**, find Tidy and choose **Uninstall**. Files Tidy has sorted stay where they are.

## How to use it

### First start

1. Open **Tidy** from the desktop or Start menu.
2. Tick the folders to look after. Downloads is ticked; Desktop is off.
3. Tick **Ask me first** if you want to approve each new file before it moves.
4. Press **Show me what it would do first** to see the plan for the files you already have, or **Start filing** to begin with new files only.

Files that were already in your folders do not move until you approve them.

### Every day

- **New files** are sorted on their own. If Tidy is not sure of a file's topic, the file waits on the home screen for your answer.
- **Sort what is waiting** shows older files and where each would go. Untick what should stay, or press **Elsewhere…** to pick another folder, then press **Sort**.
- **Recently sorted** lists what Tidy did. Each moved file has **Open**, **Move…** and **Undo**. A file you undo is left alone from then on.
- **Closing the window does not quit Tidy.** It keeps running in the tray, next to the clock. Right-click the icon to pause or quit.

| Shortcut     | What it does                    |
| ------------ | ------------------------------- |
| `Ctrl+Alt+F` | Search for a file, from any app |
| `Ctrl+K`     | Search for a file, inside Tidy  |
| `Ctrl+Z`     | Undo the last sort              |

### Make it yours

Open **Settings** to:

- add or remove watched folders;
- add topics, each with the words that point to it (for example _Networking_: `network, tcp, osi, router`);
- switch between automatic sorting and "Ask me first";
- turn off renaming, scan reading, notifications or starting with Windows.

Press **Rules** in Settings to change where files go when their content fits nothing. Rules are checked from top to bottom and the first match wins. A rule can move, rename, bin or leave a file. The rule that bins installers older than 30 days is off until you turn it on.

## Good to know

- Only the top level of a watched folder is sorted. Its subfolders are left alone, apart from the ones chat apps such as Telegram save into.
- Tidy will not sort the whole Windows drive, your whole user folder, or system and app folders.
- Settings, history and the search index are in `%APPDATA%\tidy`. The search index holds short pieces of text from your files.

## For developers

| Command             | What it does                                                |
| ------------------- | ----------------------------------------------------------- |
| `npm run demo`      | Opens Tidy on sample files in `.demo`, away from your own   |
| `npm run dev`       | Runs the app from source. This one works on your real files |
| `npm test`          | Runs the tests                                              |
| `npm run typecheck` | Checks the types                                            |
| `npm run lint`      | Checks the code style                                       |

Built with Electron, React, TypeScript and Tailwind CSS. The sorting engine is in `src/main/engine`, the window in `src/renderer`.

## License

[MIT](LICENSE)
