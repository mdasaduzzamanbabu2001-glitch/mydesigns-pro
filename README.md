# Pro Tool Suite  (Pixelcut Pro + MyDesigns Pro in ONE app)

## Folder structure (repo root = ei folder-er shob kichu)
- package.json, main.js, preload.js, renderer.js, index.html  -> ROOT FILES (purono app-er updater ei 5 ta file-i nameay)
- main.js     : bootstrapper. Suite file na thakle GitHub theke nameay, tarpor app chalay; 30 min por por update check kore
- apps/hub.js : nav bar (Pixelcut | MyDesigns) + section switch
- apps/pixelcut, apps/mydesign : original app code (logic unchanged)

## Test korte
npm install  ->  npm start

## Installer (.exe) banate (notun user-er jonno)
npm run build   (output: dist/)

## GitHub-e push (colleague-der purono app auto-update paabe)
Ei FULL folder-ta pixelcut-pro AND mydesigns-pro, dui repo-te-i push korte hobe (same content).
Version 1.3.0 -> Pixelcut (1.2.0) ar MyDesigns (1.0.2) duita-r cheyei boro, tai popup ashbe.
Porer update: kono file bodle package.json-er "version" barao (1.3.1) ar push koro.
