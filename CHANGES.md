# Update-ALL  (everything in ONE package - upload these 5 files to BOTH repos)

| # | File                       | What                                                                   | Where (Ctrl+F) |
|---|----------------------------|------------------------------------------------------------------------|----------------|
| 1 | main.js (root)             | INSTANT detection (every 30 s) + AUTO-INSTALL while the app is open     | [AUTO-INSTALL] ~386, CHECK_EVERY_MS ~17 |
| 2 | apps/pixelcut/main.js      | ONE line: tells the suite "a process is running"                       | [AUTOUPDATE] (line 88) |
| 3 | apps/mydesign/main.js      | ONE line: same                                                         | [AUTOUPDATE] (line 41) |
| 4 | apps/suite-nav.js          | Update History button + panel                                          | [UPDATEHISTORY] |
| 5 | apps/pixelcut/index.html   | MyDesigns look for Pixelcut                                            | [MDTHEME] |
(+ your root package.json with a HIGHER "version" and a short "updateNotes")

## If you edited apps/*/main.js yourself after sending it to me
Do NOT overwrite. Just paste this ONE line right after the "let isAutomationRunning ..." line:
  Pixelcut  (apps/pixelcut/main.js):
    global.__suiteBusy = global.__suiteBusy || {}; global.__suiteBusy.pixelcut = () => isAutomationRunning; // [AUTOUPDATE]
  MyDesigns (apps/mydesign/main.js):
    global.__suiteBusy = global.__suiteBusy || {}; global.__suiteBusy.mydesign = () => isAutomationRunning; // [AUTOUPDATE]

## How the new update works
 1. You bump "version" in package.json and push.
 2. Every app that is open asks GitHub every 30 seconds (and when you click into the window) -> found within ~30-60 s.
 3. A toast appears: "Update vX found. Restarting in 5 seconds to install it..." -> it installs and restarts BY ITSELF.
    No button, no popup.
 4. If a batch / single process is RUNNING it waits (checks every 5 s), and installs right after it finishes.
    If someone starts a process during the 5 s countdown it waits again.
 5. When the app is closed and opened later: it updates BEFORE the window opens (Updating to vX... screen).
 6. Logins are kept, and the new version is listed in "Update History".

## Settings (top of main.js)
   const CHECK_EVERY_MS = 30 * 1000;            // how often an open app checks
   const AUTO_RESTART_WHEN_RUNNING = true;      // false = no automatic restart (only the green Update Available button)
   const RESTART_COUNTDOWN_S = 5;               // seconds of warning before the restart
   const AUTO_UPDATE_AT_START = true;           // update before the window opens
 Developers (npm start) are never auto-updated or auto-restarted.

## Why it was slow before
 - Apps that are still on an OLD version run the OLD updater (it checked every 5-30 min and showed a popup).
   They need ONE normal update to get this new main.js. After that it is instant.
 - GitHub itself can need up to ~1 minute after your commit before the new package.json is served.
