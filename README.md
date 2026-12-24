# Tidy

Tidy is a desktop app that sorts messy folders. Pick any folder: Tidy works out what each file is about, makes folders with meaningful names on the drive you choose, and moves the files when you press **Sort**. It can also sort new files automatically, but only if you switch that on.

- **Private.** Files are read and sorted on your computer. Nothing is uploaded.
- **Undoable.** Every move can be undone, one at a time or all together with **Undo everything**.
- **Careful.** Removed files go to the Recycle Bin. Nothing is overwritten: if a name is taken, the new file gets "(1)".

## What it does

| Feature                     | What you get                                                                                                                                                                                            |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Sort a folder**           | Sorts a folder into subjects such as `Quantum Computing\Reports` or `Human Resources\Meeting Notes`. You check the list before anything moves.                                                          |
| **Automatic sorting**       | Off by default. When on, new files are moved as they arrive, or held for your approval.                                                                                                                 |
| **Sorting by content**      | Tidy reads the file's name and first pages, so an invoice goes to `Documents\Invoices`. Add your own topics to get folders like `Documents\Networking\Labs`.                                            |
| **Reading scans**           | Text in photos and scanned PDFs is read with the text recognition built into Windows, offline.                                                                                                          |
| **Clear names**             | A file like `scan0042.pdf` can be renamed from what is written in it, such as `Invoice 2291 – 2026-12.pdf`.                                                                                             |
| **Exact copies**            | If the same file is already in the destination folder, the extra copy goes to the Recycle Bin. You can choose to keep both instead.                                                                     |
| **Free up space**           | Finds exact copies, older versions of a document, empty folders, old installers and very big files.                                                                                                     |
| **Sort a whole drive**      | Files a drive into the folders it already has. Programs, games and code projects are left alone.                                                                                                        |
| **See what takes up space** | Adds up every folder on a drive and draws them as blocks by size. It only looks, and never changes a file.                                                                                              |
| **Search**                  | Finds files by name or by the words inside them.                                                                                                                                                        |
| **Learning**                | When you move a file with **Move…** or **Elsewhere…**, Tidy remembers its name and typical words, and sends files that read like it to the same folder. See and delete what it learned in **Settings**. |

### Where files go

**Sort a folder** makes its folders straight on the drive you choose, such as `D:\Machine Learning`. It uses D: to start with, or your Documents folder on a computer with no D: drive. Pick another drive beside **Sort into**, or press **Other folder…** for a folder. Tidy remembers your choice, and you can also change it in **Settings**.

Tidy reads each file's name and first pages, including Word, PowerPoint, Excel, PDF, notebooks, the file names inside zips, and Khmer. It needs no setup:

| Tidy finds                                                          | Example folder                                |
| ------------------------------------------------------------------- | --------------------------------------------- |
| A subject and a type of document                                    | `Quantum Computing\Reports`                   |
| A subject only                                                      | `Machine Learning`                            |
| A name repeated in three or more files, such as a project or school | `Blue Lantern`                                |
| Only a type of document                                             | `Timetables`, `Name Lists`, `Coursework\Labs` |
| Source code and the program built from it                           | `Programming\Labs\LAB-1`                      |
| Photos and videos                                                   | `Photos and Pictures\2026`, `Videos\2026`     |
| Nothing it recognises                                               | `Unsorted Documents`                          |

Tidy combines a list of common subjects with a small machine learning step (TF-IDF with nearest neighbours). When a file's subject is unclear, Tidy compares its words with the other files in the folder and with files you moved yourself. It runs on your computer and needs no download.

It still guesses wrong sometimes. Check the list before you press Sort.

**Automatic sorting** works differently: a file with a clear type goes to `Documents\<Type>`, and the rest follow the rules in Settings.

Unfinished downloads, hidden and system files, and shortcuts stay where they are. So do files of a kind Tidy does not know.

## Download

Get the newest version from the [Releases page](https://github.com/cheyrotana/tidy/releases/latest):

| Computer                      | File                       |
| ----------------------------- | -------------------------- |
| Windows                       | `tidy-<version>-setup.exe` |
| Mac with Apple Silicon (M1 +) | `tidy-<version>-arm64.dmg` |
| Mac with an Intel processor   | `tidy-<version>-x64.dmg`   |

### Windows

Run the installer. It installs Tidy for your user account and adds a desktop and Start menu shortcut.

The installer is not signed, so Windows may show "Windows protected your PC". Choose **More info › Run anyway**.

**To update:** quit Tidy from its tray icon, then run the new installer. Your settings are kept.

**To uninstall:** open Windows **Settings › Apps › Installed apps**, find Tidy and choose **Uninstall**. Files Tidy has sorted stay where they are.

### Mac

Mac support is new. Open the `.dmg` and drag Tidy to Applications.

The app is not signed by a registered Apple developer, so macOS blocks it the first time. Try to open it once, then go to **System Settings › Privacy & Security** and choose **Open Anyway**.

On a Mac, Tidy does not read text in photos and scanned PDFs, sorts into Documents until you choose another place, and uses the Trash. Shortcuts use `⌘` in place of `Ctrl`.

## Build it yourself

You need [Node.js](https://nodejs.org) 22.12 or newer and [Git](https://git-scm.com).

```bash
git clone https://github.com/cheyrotana/tidy.git
cd tidy
npm ci
npm run build:win
```

On a Mac, run `npm run build:mac` instead. The installer is saved in `dist`.

## How to use it

### First start

1. Open **Tidy** from the desktop or Start menu.
2. Switch on the folders that get messy. They are used for search and for freeing up space.
3. Leave **Sort new files automatically** off to sort only when you say so.
4. Press the yellow arrow.

### Sort a folder

Buttons show only an icon. Point at one to see what it does.

1. On the home screen, press the yellow folder button and pick any folder on any drive.
2. Check the **Sort into** place at the top. Pick another drive, or press the folder button beside them.
3. Check the list. Untick what should stay, or press the folder button on a file to put it somewhere else.
4. Press the yellow ✓.

Only the files directly inside the folder are sorted. Its subfolders are left alone.

### Put files back

- The undo arrow next to a file in **Recently sorted** puts that file back.
- The double arrow above the **Recently sorted** list puts back every file in Tidy's history that it moved, after asking you to confirm. Files in the Recycle Bin stay there; restore those from the bin.
- Automatic sorting leaves a file alone after you undo it. Choosing its folder yourself includes it again.

**Closing the window does not quit Tidy.** It keeps running in the tray, next to the clock. Right-click the icon to quit.

| Shortcut     | What it does                    |
| ------------ | ------------------------------- |
| `Ctrl+Alt+F` | Search for a file, from any app |
| `Ctrl+K`     | Search for a file, inside Tidy  |
| `Ctrl+Z`     | Undo the last sort              |

### Make it yours

Open **Settings** to:

- turn on **Sort new files automatically** for the folders in the list, with or without asking you first;
- add or remove those folders;
- add topics, each with the words that point to it (for example _Networking_: `network, tcp, osi, router`);
- turn off renaming, scan reading, notifications or starting with Windows.

Open **Rules** in the sidebar to change where automatic sorting puts files when their content fits nothing. Rules are checked from top to bottom and the first match wins. A rule can move, rename, bin or leave a file. The rule that bins installers older than 30 days is off until you turn it on.

## Good to know

- Automatic sorting covers the top level of each folder in the list, plus the subfolders chat apps such as Telegram save into.
- Tidy keeps the last 2,000 actions in its history. Older moves can no longer be undone.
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
