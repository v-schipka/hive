# Hive

Version 1.1.0

A small desktop orb for Windows that keeps your **links**, **texts** and **Formatters**, and shows **reminders** you define yourself.
Built with Electron. Nothing leaves your computer: there is no account, no network access and no tracking.

<p align="center">
  <img src="docs/menu-entries.png" alt="Hive menu with entries, light mode" width="260">
  <img src="docs/menu-dark.png" alt="Hive menu in dark mode" width="260">
  <img src="docs/menu-reminders.png" alt="Reminders tab" width="260">
</p>
<p align="center">
  <img src="docs/add-content.png" alt="Add Content window" width="520">
  <img src="docs/reminder-card.png" alt="Reminder card" width="200">
</p>

## Install
Run the installer from `dist/` (see "Develop and build" for how to create it). Hive asks whether it should start with Windows.
Uninstalling removes the autostart entry. Your data stays in `%APPDATA%\Hive` until you delete that folder.

## The orb
<img src="docs/orb.png" alt="The Hive orb" width="140" align="right">

- Sits on your screen above other programs. **Drag** it anywhere, **click** it to open the menu.
- The ring fills up until your next reminder, in that reminder's colour.
- The **x** quits Hive. The **image button** lets you put your own picture in the middle of the orb (PNG, JPG, BMP or GIF) or go back to the default constellation.

## Reminders
Open the **Reminders** tab of the menu and press **+** to add one. Hive starts with a stretch reminder every two hours and a water reminder every hour.

- **Interval** (every N minutes, hours or days, optionally from a start time) or **Set time** (every day at a time).
- Pick a **color**, choose **Repeat** or **Only once**, and switch the soft chime on or off.
- A card appears next to the orb with **Done** and **In 10 min** (snooze).
- **Pause all** stops every reminder. If your PC was asleep, one card lists the reminders you missed.

## Entries
- The **Entries** tab holds your **links**, **texts** and **Formatters**. Add them with **+**, drag them to reorder, and collect them in **groups**.
- **TEMP** at the top is a scratch pad that is cleared when the menu closes.
- The moon/sun button switches between light and dark mode.

A **Formatter** is JavaScript with a function `format(input)` that takes a string and returns a string. It runs in a sandbox
without network or file access, and the result is copied to the clipboard.

## Data
Stored locally in `%APPDATA%\Hive\data.json`. When you start Hive for the first time and `%APPDATA%\Noticia\data.json` (or `%APPDATA%\Theo Assistant\data.json`)
exists, your entries are taken over.

## Installer
The installer asks whether Hive should start with Windows and remembers the answer (Hive only asks itself when started without the installer).

## Develop and build
Requires [Node.js](https://nodejs.org) 20 or newer. The Windows installer has to be built on Windows.

```
npm install
npm start          # run
npm test           # unit tests (store, schedules)
npm run dist       # Windows installer in dist/ (run this on Windows)
npm run icons      # re-render assets/icon.png, tray.png, icon.ico (needs playwright)
```
UI tests drive the real app with Electron: `npx electron tests/smoke.electron.js` and `tests/formatter.electron.js`
(Linux needs xvfb: `xvfb-run -a npx electron --no-sandbox ...`).

Environment variables for testing: `HIVE_DATA_DIR`, `HIVE_SNOOZE_MS`, `HIVE_NOTE_MS`, `HIVE_TEST`.

## Project layout
```
main.js                 entry point (loads src/main/index.js)
src/main/index.js       app start, tray, IPC between the windows and the data
src/main/desktop.js     orb, reminder scheduler, reminder card, menu and Add Content windows
src/main/store.js       data file (entries, groups, reminders, theme)
src/main/formatter.js   sandbox that runs Formatters
src/shared/schedule.js  reminder maths (intervals, set times, next run)
src/renderer/           the windows (orb, menu, Add Content, reminder card, setup) and styles
build/installer.nsh     installer question "Start Hive with Windows?"
tests/                  unit tests and tests that drive the real app
docs/                   screenshots used in this README
```

## Credits
The orb shows the constellation Cancer (five stars joined by fine lines). The Inter font is under the SIL Open Font License.
