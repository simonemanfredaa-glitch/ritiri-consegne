# Ritiri & Consegne

App per producer: liste di ritiri e riconsegne con orari calcolati, link per il driver (senza account) e avvisi quando segna "Fatto".

- `index.html`, `app.js`: l'app
- `config.js`: configurazione Firebase (pubblica) e chiave Google Maps
- `fb.js`: Firebase SDK in un unico file (ricostruibile con `cd src && npm i && npx esbuild fb-entry.js --bundle --minify --format=iife --outfile=../fb.js`)
- `firestore.rules`: ogni producer vede le sue liste e quelle condivise con lui; il driver può solo segnare le tappe
- Pubblicazione automatica su Firebase Hosting a ogni modifica (GitHub Actions, secret `FIREBASE_SA`)
