# Tidy

Tidy is a desktop app for Windows and Mac that sorts messy folders. Pick a folder, and Tidy reads what each file is about, moves it into a clearly named folder and lets you undo every move.

- **Sort a folder** into subjects, such as `Quantum Computing\Reports`. Files join the folders you already have, on any drive. You check the list before anything moves.
- **Clear names**: `chapter_3 (1).pdf` becomes `Chapter 3 – Routing Protocols.pdf`. You can keep the old name.
- **Sort new files automatically**, if you switch it on.
- **Free up space** by finding exact copies, old installers and big files.
- **See what fills a drive or folder** in a folder tree with the biggest files and file types. Tidy points out what can be deleted without touching Windows or your apps.
- **Search** files by the words inside them, also in pictures and scans.

Everything stays on your computer.

## Install

Download the file for your computer from the [latest release](https://github.com/cheyrotana/tidy/releases/latest):

| Computer             | File                       |
| -------------------- | -------------------------- |
| Windows              | `tidy-<version>-setup.exe` |
| Mac, M1 or newer     | `tidy-<version>-arm64.dmg` |
| Mac, Intel processor | `tidy-<version>-x64.dmg`   |

**Windows:** run the file. If Windows shows "Windows protected your PC", choose **More info › Run anyway**.

**Mac:** open the file and drag Tidy to Applications. The first time, macOS blocks it. Go to **System Settings › Privacy & Security** and choose **Open Anyway**.

These warnings appear because the app is not signed.

**Updates:** on Windows, Tidy updates itself. On a Mac, it shows a button when there is a new version to download.

## For developers

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
git clone https://github.com/cheyrotana/tidy.git
cd tidy
npm ci
npm run demo
```

| Command             | What it does                      |
| ------------------- | --------------------------------- |
| `npm run demo`      | Opens Tidy on a folder of samples |
| `npm run dev`       | Runs the app on your real files   |
| `npm test`          | Runs the tests                    |
| `npm run build:win` | Builds the Windows installer      |
| `npm run build:mac` | Builds the Mac app, only on a Mac |

To make a release, change the version in `package.json` and push a matching tag, such as `v0.2.0`. Each installer is added to a draft release once it has been installed and tried, so a missing Mac does not hold back Windows. Publish the draft on GitHub.

## License

[MIT](LICENSE)
