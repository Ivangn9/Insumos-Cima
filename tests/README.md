# Pruebas de Stock y Pedido de Insumos

## Pruebas de lógica (las corre GitHub en cada PR y antes de publicar)

```
cd tests && npm install && node run.js
```

Cada prueba extrae las funciones **reales** de `stock-insumos.html` / `pedido-insumos.html` (con `acorn`, `extract.js`) y las corre contra un Firestore simulado en memoria (`fakefs.js`: transacciones, batch, `mergeFields`, `arrayUnion`, reglas y el límite de 1 MB por documento). No usan red ni la base real. `run.js` termina con error si alguna falla.

- `test-movs-export.js` compara el Excel de Entradas y Salidas contra `fixtures/movs-excel-snapshot.json`: si un cambio altera el Excel a propósito, regenerar la foto con `node test-movs-export.js ../stock-insumos.html snap`.
- Al agregar una función nueva que use otras del HTML, sumarlas a la lista de nombres que extrae cada prueba (el extractor avisa "No encontradas: …").

## Pruebas de punta a punta (manuales: emulador + Chrome)

Corren las apps reales en Chrome contra los emuladores de Firebase (Firestore, Auth, Functions, Storage) con las mismas `firestore.rules`. **Nunca tocan la base real.** Requieren Java, `firebase-tools` y Chrome.

```
cd tests/e2e && npm install
cp ../../firestore.rules . && mkdir -p functions && cp ../../functions/index.js ../../functions/package.json functions/ && (cd functions && npm install)
firebase emulators:start --only functions,firestore,auth,storage --project medtrack-cima-3e9c1   # en otra terminal
node mksite.js ../.. site && (cd site && python3 -m http.server 8099 --bind 127.0.0.1)          # en otra terminal
node e2e-stock.js            # dos dispositivos de Stock + Pedido sincronizando (LAT=600 para red lenta)
node e2e-pedido.js 6         # Pedido refleja altas/bajas del catálogo
node e2e-pedido-offline.js   # aviso "Sin conexión" y reconexión
node e2e-monitoreo.js        # registro de errores, dispositivos y panel Estado del sistema
BUCKET=medtrack-cima-3e9c1.appspot.com node test-backup.js          # respaldo del servidor
BUCKET=medtrack-cima-3e9c1.appspot.com node test-backup-volumen.js  # respaldo con volumen realista
node test-restore.js         # respaldo → base vacía → restauración idéntica
node e2e-ajustes.js          # Entradas y Salidas con stock inicial/final, registrar ajustes viejos de la auditoría, ajuste manual y faltante al entregar
node e2e-backup-panel.js     # botón "Hacer respaldo ahora"
node e2e-reglas.js           # firestore.rules: lo legítimo pasa, lo que pierde datos se bloquea (solo emulador de Firestore)
node e2e-librerias.js        # librerías de CDN con integridad (SRI), xlsx/pdf.js reales y service worker (no necesita emuladores)
```

- `e2e-reglas.js` hay que correrlo ANTES de pegar en la consola cualquier cambio de `firestore.rules` (copiarlo antes a `tests/e2e/`), y después `e2e-stock.js`/`e2e-pedido.js`/`e2e-monitoreo.js` con las reglas nuevas cargadas en el emulador.
- `e2e-librerias.js` conviene correrlo cada vez que se cambie la versión o el hash de una librería de CDN.

- `mksite.js` copia las apps a `site/` e inyecta la redirección a los emuladores (nada más cambia).
- `e2e-hist.js` (migración del historial con una versión vieja abierta a la vez) necesita además `site/stock-old.html`: la versión anterior generada con `mksite.js` desde un checkout viejo.
- Chrome: por defecto la ruta de macOS; en otro sistema, `CHROME_PATH=/ruta/a/chrome`.
- Las capturas quedan en `tests/e2e/out/`.
- En macOS el puerto 5001 suele estar ocupado (AirPlay): por eso el emulador de funciones usa el 5051.
