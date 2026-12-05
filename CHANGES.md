# Update: (1) Pixelcut = MyDesigns look   (2) AUTO-UPDATE   (3) UPDATE HISTORY section

Upload these 3 files (same folders) to BOTH repos (pixelcut-pro and mydesigns-pro)
+ your own root package.json with a HIGHER "version" (e.g. 1.3.11 -> 1.3.12):

| # | File                       | What changed                                          | Where (Ctrl+F)                 |
|---|----------------------------|-------------------------------------------------------|--------------------------------|
| 1 | main.js (root)             | auto-update at start + update history log             | [AUTO-UPDATE] ~230, [UPDATE HISTORY] ~91, recordUpdate ~190 |
| 2 | apps/suite-nav.js          | "Update History" button + panel in the top bar        | [UPDATEHISTORY] ~85            |
| 3 | apps/pixelcut/index.html   | theme block that copies the MyDesigns look            | [MDTHEME] ~1082                  |

(MDTHEME-block.css = the same theme block alone, in case you edited index.html yourself - paste before </style>.)

## 3) Update History (NEW)
 - Top bar (both apps) has a new button "Update History". Click -> panel with one card per update:
       v1.3.8 -> v1.3.11   [Automatic]   Dec 5, 2026, 08:05 AM
       (the update notes of that version)
 - Tags:  Automatic = installed by auto-update at start | Manual = Update button/popup | Merged setup = old app -> suite
 - Newest first. Light/night aware. Close with X, Esc or click outside. If the website view is open it is hidden first.
 - Saved in  (AppData)/ProToolSuite-Vault/update-history.json  (outside the profile folder, last 50 updates, survives updates).
 - It starts recording from the moment a user gets THIS version. Earlier updates are not known.
 - The "update notes" text comes from "updateNotes" in your root package.json -> write a short note each time.

## 2) Auto-update (see previous guide)   - turn off: const AUTO_UPDATE_AT_START = false;  in main.js
## 1) Theme (see previous guide)         - remove the [MDTHEME] block to go back to the old look

REMEMBER: bump "version" in root package.json and upload it too, otherwise nobody updates.
