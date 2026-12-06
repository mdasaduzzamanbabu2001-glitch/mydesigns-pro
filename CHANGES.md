# Update-FINAL  (2 files, upload to BOTH repos: pixelcut-pro and mydesigns-pro)

| # | File                     | What                                                                | Where (Ctrl+F)               |
|---|--------------------------|---------------------------------------------------------------------|------------------------------|
| 1 | main.js (root)           | NO auto-restart any more. Hidden background download instead.       | [BACKGROUND DOWNLOAD] ~238, setting ~18 |
| 2 | apps/mydesign/main.js    | Delete designs that already exist in the design section BEFORE upload | [PRECLEAN] ~42, ~1423, ~1463 |
(+ your root package.json with a HIGHER "version" and a short "updateNotes")

## 1) Updates now: hidden download, install at next start (the app is NEVER restarted while open)
 - App open (even in the middle of a batch): when you push a new version, every app downloads the new files
   QUIETLY into a hidden folder  (AppData/ProToolSuite-Vault/pending-update). The running app is not touched,
   nothing restarts, nothing closes. Only a small toast: "Update vX downloaded in the background...".
 - Next time the app is opened: the hidden files are installed first (a 1-second "Update vX installed" screen),
   the app restarts once by itself and opens the new version. No click, no internet needed at that moment.
 - Logins stay, and the update is listed in "Update History" as Automatic.
 - The green "Update Available" button still works if someone WANTS to update right now (their choice).
 - If the hidden download is broken or incomplete it is ignored and the normal check at start takes over.
 - Developers (npm start) are never touched.
 - Setting in main.js:  const STAGE_UPDATES_IN_BACKGROUND = true;   (false = no hidden download)

## 2) MyDesigns: delete old designs first  (apps/mydesign/main.js)
 - Before EVERY file is uploaded the app looks into the design section. If designs are already there it deletes them
   (same delete routine as the Reset button), checks again, and only then uploads and vectorizes.
 - Message shown: "Old designs found in the design section - deleting them first (try 1/3)..."
 - Up to 3 tries (the page is reloaded between tries). If they still cannot be deleted, that one file is marked
   failed ("Could not delete the old designs...") and the batch goes on with the next file, which tries again.
 - Nothing there = no delay except about 1 second.
 - Setting at the top of apps/mydesign/main.js:  const DELETE_EXISTING_DESIGNS_FIRST = true;  (false = off)
 - If you edited apps/mydesign/main.js yourself after you sent it to me: do NOT overwrite it. Paste only the 3 parts
   marked [PRECLEAN] (the constant, the function ensureEmptyDesignSection, and the one call line before "Uploading image").

## Reminder
 - The leftover line  global.__suiteBusy...  in apps/*/main.js is harmless, you can keep it.
 - Bump "version" in root package.json and upload it too, otherwise nobody updates.
 - Old versions must receive this main.js ONCE by the normal way (button/popup/auto). After that it works as described.
