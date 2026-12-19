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
- Sits bottom right of your main screen and stays on top of other programs. **Drag** it anywhere, **click** it to open the menu.
- The ring fills up until the next reminder, in that reminder's colour. It turns grey when everything is paused or there are no reminders.
- The small **x** on the ring quits Hive.
- The small **image button** below the x opens a little menu: **Choose image…** puts a picture of your choice in the middle of the orb (PNG, JPG, BMP or GIF, up to 25 MB; it is cropped to a square, and animated GIFs show their first frame), **Use default image** brings the Cancer constellation back. The same two choices are in the tray menu. Hive keeps its own copy of the picture in `%APPDATA%\Hive`, so the original file can be moved or deleted.

## Reminders
Open the **Reminders** tab of the menu. Hive starts with two: stretch every two hours and a glass of water every hour. They are lined up (half past, quarter past) so they never go off together. Copies of the old defaults you never changed (hourly stretch, coffee, water every 30 minutes) are switched to these once.

- **Add** a reminder with the + button while the Reminders tab is open: the **Add Content** window opens on its Reminders tab (from the Entries tab it opens on Entries).
- **Interval**: repeat every N minutes, hours or days, optionally lined up on a **start time** (every 2 hours from 14:00). **Set time**: every day at a time.
- **Color** for the card and the orb ring. **Repeat** or **Only once**: a one-time reminder stays on screen until you tap **Done**, then it is removed.
- A reminder card shows next to the orb with **Done** and **In 10 min** (snooze). Repeating cards close themselves after a minute. Reminders that are due together appear one after the other.
- **Pause all** (top of the Reminders tab, or in the tray menu) stops every reminder; the single pause button pauses just one.
- **Missed reminders**: if the PC was asleep, one summary card lists what you missed (with how many times). It stays until you tap **Got it**. Repeating reminders that came due while Hive was closed simply continue.
- A **soft chime** plays with each reminder (switch it off per reminder; **Preview sound** in the form).

## The menu
- **TEMP** at the top is a scratch pad. It lives in memory only and is cleared when the menu closes, on quit and after a crash.
- Link, text and Formatter entries (green, blue, yellow). Drag the icon of an entry to reorder. Edit a Formatter's JavaScript with the pencil.
- Resize the menu by dragging its edges (double click an edge to reset).
- The moon/sun button next to + switches between light and dark mode (remembered).
- The + button opens the **Add Content** window (tab **Entries**) to create links, texts, Formatters and **groups**.
- **Groups** hold entries: drag an entry by its icon into a group or out of it (or use the arrow keys: left leaves, right enters the group above). A group has a pencil to rename it, a trash can to delete it (its entries stay) and an arrow to collapse it.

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
