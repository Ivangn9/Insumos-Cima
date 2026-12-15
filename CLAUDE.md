# Insumos-Cima — Instrucciones para Claude

Este repositorio contiene el sistema completo de **gestión de insumos médicos CIMA**: dos apps que se sincronizan en tiempo real a través del mismo proyecto Firebase.

## Las dos apps

| Archivo | Rol | Audiencia |
|---|---|---|
| `stock-insumos.html` | Panel de **control de stock** — catálogo, altas/bajas, vencimientos, entregas, visor de solicitudes | Equipo CIMA (autenticado, no anónimo) |
| `pedido-insumos.html` | Formulario de **solicitud de insumos** | Cualquier persona del staff (login anónimo) |

Ambas leen/escriben la misma base Firestore (proyecto `medtrack-cima-3e9c1`, colección raíz `insumos_cima`). Cuando se edita el catálogo en `stock-insumos.html`, se refleja al instante en `pedido-insumos.html`, y viceversa: cuando una solicitud se marca como leída/entregada en `stock-insumos.html`, ese estado aparece también en `pedido-insumos.html`.

`stock-insumos.html` además intenta leer (solo lectura, `_loadEntregasCounts()` ~línea 7093) un documento de equipos para mostrar conteos de entregas por categoría — pero lee `users/{currentUser.uid}/app/data` (ruta LEGACY de MedTrack, un doc personal por uid), NO `orgs/cima/app/data` (la ruta actual de MedTrack, compartida por org). Corregido acá el 2026-07-29: la documentación anterior decía `orgs/cima/app/data`, estaba mal. Como el uid de un usuario de Insumos normalmente no tiene datos en esa ruta legacy, es probable que `_medtrackEqs` quede vacío en la práctica — parece un bug preexistente, no relacionado con el fix de seguridad de MedTrack del mismo día. No se tocó, queda para revisar si se pide puntualmente.

## `telicioso.html`

App de venta de comida, sin relación con CIMA. Convive en este repo pero es un proyecto totalmente aparte — **no tocar** salvo pedido explícito para esa app puntual.

## Firebase

- Proyecto: `medtrack-cima-3e9c1` (compartido con el repo `medtrack` — no crear proyectos nuevos sin confirmación explícita del usuario)
- Cloud Function `notifySolicitud` (`functions/index.js`): dispara push (FCM) al equipo cuando llega una solicitud nueva vía `pedido-insumos.html`. El link/ícono del push apuntan a `stock-insumos.html?tab=solicitudes` **de este mismo repo**.
- Cloud Function `adminSetPassword` (`functions/index.js`): callable, solo el admin (`ivangarcian@gmail.com`) puede invocarla — crea o resetea la contraseña de acceso de cualquier usuario. Necesaria porque el SDK cliente de Firebase Auth solo puede tocar la contraseña de la sesión ya logueada, nunca la de otra cuenta.
- `stock-insumos.html` (agosto 2026) dejó de usar Google Sign-In — el login de Google no funciona dentro de webviews embebidos (Tauri, apps instaladas) por política antiphishing de Google ("disallowed_useragent"). Ahora es 100% email/contraseña: el admin autoriza emails en `insumos_users` (como siempre) y además les asigna una contraseña inicial desde "Gestión de usuarios" → botón "Contraseña" (llama a `adminSetPassword`). Cada usuario puede cambiar la suya después desde el sidebar → "Cambiar mi contraseña". `firestore.rules` no cambió — `isAuthorizedInsumos()`/`isAdmin()` ya validaban solo por `request.auth.token.email`, sin importar el proveedor.
- `firestore.rules` v6 (dic-2026) protege contra pérdida de datos: catálogo (`supplies`) y centros (`center_GN`/`center_Sarmiento`) no se pueden borrar; el catálogo no puede quedar vacío ni perder más de la mitad de los insumos en una escritura; un centro siempre tiene `stock` (mapa), no pierde más de la mitad de sus claves de stock de una vez y no puede volver de `movementsMigrated:true` a la lista vieja; historial de precios y `cima_backups` no se borran; borrar pedidos solo el admin. Si la app necesita una escritura nueva sobre esos documentos, revisar estas condiciones. **Ojo con los comodines**: en Firestore basta que UNA regla permita, y `{rest=**}` coincide también con cero niveles (por eso la de subcolecciones es `/insumos_cima/{doc}/{sub}/{rest=**}`). Probar SIEMPRE con `tests/e2e/e2e-reglas.js` + las e2e de las apps antes de pegar en la consola.
- `firestore.rules`: copia de referencia — el archivo real se pega manualmente en Firebase Console → Firestore → Reglas. Cubre ambas apps de este repo (y también las colecciones de MedTrack, porque es la misma base). Si se edita acá, recordar pegar el cambio en la consola.
- Deploy de Functions: workflow `.github/workflows/deploy-functions.yml`, dispara con push a `main` que toque `functions/**`, `firebase.json` o `.firebaserc`. Requiere el secret `FIREBASE_SERVICE_ACCOUNT` configurado en este repo (Settings → Secrets → Actions).

## Versiones — `stock-insumos.html`

- `const APP_VERSION` (en `stock-insumos.html`) debe coincidir SIEMPRE con la misma constante en `firebase-messaging-sw.js` — el propio service worker lo indica ("Auto-update: keep this in sync"). Si no coinciden, el aviso de nueva versión no se detecta correctamente.
- Formato `MAJOR.MINOR` (sin PATCH). Bump manual (no hay script tipo `tools/bump.js` acá todavía): patch/fix menores no requieren bump; una feature nueva sube MINOR (ej. `6.0`→`6.1`); un cambio estructural grande sube MAJOR y resetea MINOR a 0.
- No hay changelog embebido (a diferencia de MedTrack) — no hace falta tocar nada más allá de las dos constantes.

## Versiones — `pedido-insumos.html` (sistema APARTE del de Stock)

- Pedido tiene su propio auto-update: compara `const CURRENT_VERSION` (en `pedido-insumos.html`) con `version.json` (leído vía GitHub API para saltear la caché del CDN). Si `version.json` es mayor, borra cachés y recarga sola.
- **Todo cambio en `pedido-insumos.html` tiene que subir las DOS** (`CURRENT_VERSION` y `version.json`, formato `1.0.N`). Si no, las copias ya abiertas/instaladas no se enteran del cambio y siguen mostrando la versión vieja (pasó con CRS, nov-2026). El bump de `APP_VERSION` de Stock no afecta a Pedido.

## Guardado y cache offline — `stock-insumos.html`

Las escrituras (`persist*`) están bloqueadas hasta que `_dataReady` sea `true`, y eso solo pasa con snapshots confirmados por el servidor (`_markLoaded` ignora `fromCache`). Como hay cache offline (`enablePersistence`), los listeners de `supplies`, `center_GN` y `center_Sarmiento` **deben** usar `onSnapshot({includeMetadataChanges:true}, …)`: sin eso, si el servidor confirma datos idénticos al cache, Firestore no emite el snapshot de confirmación y todas las escrituras quedan bloqueadas en silencio desde la segunda apertura de la app (bug real, corregido en V6.4). Cualquier listener nuevo que alimente `_markLoaded` necesita el mismo flag.

### Reglas de guardado (V6.5 — auditoría completa de escrituras)

No reintroducir estos patrones, cada uno causó o podía causar pérdida de datos real:

- **Catálogo (`supplies`: insumos + proveedores)**: toda escritura pasa por `_txnSupplies(fn)` — transacción que lee el doc fresco del servidor, aplica `fn(data)` sobre esa copia y escribe. Nunca `.set({data:supplies,…})` desde la memoria (pisa cambios de otros dispositivos). `fn` no debe tener efectos fuera de `data` (la transacción se puede reintentar). Para ubicar un insumo usar `_txnSupply(d,id)` (aborta si ya no existe). `persist()`/`persistSupplies()` fueron eliminadas: `persist()` además reescribía el stock de ambos centros desde memoria al cambiar cualquier precio/proveedor.
- **Stock**: siempre `_txnCenter` / `_txnTransfer`, y toda validación ("stock insuficiente") va DENTRO de la transacción, con el dato fresco.
- **Avisar éxito solo después de la confirmación del servidor**, y no tocar la memoria local antes (o revertirla si falla). Mensajes de error vía `_saveErrMsg(e)`, que siempre dice "NO se guardó".
- **Botones de guardar**: `_lock(key)` / `_unlock(key)` contra doble toque.
- **Operaciones de varios pasos** (ej. entregar pedido = descontar stock + marcar entregado): una sola transacción que además verifique que no se aplicó antes (idempotencia), con IDs deterministas en vez de `Date.now()`.
- **Todo cambio de stock deja un movimiento** (V6.19): compra/consumo (entrada/salida), traslado (`traslado:true`) o **ajuste** (`ajuste:true`, armado con `_ajusteMov`). Ajustes: cambiar el stock en la ficha del insumo, borrar un lote, y el faltante al entregar un pedido con más de lo que figura (`sol_<pedido>_<insumo>_aj`, entrada por la diferencia; la pantalla de cantidades lo avisa). Los ajustes cuentan para el stock pero NO como compra, consumo ni gasto: todo cálculo de consumo/gasto filtra `!m.ajuste` (además de `!m.traslado`). Nunca volver a cambiar `data.stock` sin `_movPush` de su movimiento: el informe contable reconstruye el stock de cada mes con los movimientos.
- **Cantidades: siempre se pueden escribir** (V6.20, pedido del usuario): todo contador con + y − tiene que ser un `<input type="number" inputmode="numeric">` editable, no un texto fijo. "Cantidades a entregar" de un pedido (`openEqModal`) usa `_eqInput` (solo dígitos, 0–máximo, vacío mientras se escribe → 0 al salir) y `confirmarEqModal` toma lo escrito aunque el campo no haya perdido el foco. Pedido ya lo tenía (`mkCtr`).
- **`_auditLog` nunca lanza** (V6.19): quita los `undefined` y atrapa todo. Hasta V6.18, editar un insumo sin `presentacion`/`minStock` hacía que `.add()` lanzara en el acto: el insumo se guardaba, la app decía "No se guardó" y el ajuste de stock posterior NO se aplicaba.
- **Arrays compartidos en un doc** (ej. `itemsPreparados`): `arrayUnion`/`arrayRemove`, nunca reescribir el array entero.
- **Mapas anidados**: `set(…,{merge:true})` FUSIONA en profundidad (una clave borrada nunca se borra en el servidor). Para reemplazar un campo completo: `mergeFields:[new firebase.firestore.FieldPath(campo)]` (ver `_savePracMesDoc`).
- **Tamaño**: 1MB por documento. Nada de crecer sin límite dentro de un único doc — las entregas nuevas van a `entregas/items/{id}` y su PDF a `entregas/pdfs/{id}`; el doc legado `entregas` se sigue leyendo (no migrado) para las viejas.
- **`pedido-insumos.html`**: el ID del pedido se genera antes de enviar y se reutiliza en reintentos (nunca `.add()`), con timeout de 20s.

### Sincronización Stock ↔ Pedido (verificada punta a punta, dic-2026)

- Verificado con las apps reales contra el emulador de Firebase (Firestore + Auth, mismas `firestore.rules`) y dos dispositivos de Stock + Pedido abiertos a la vez, con red local y con 600-700 ms de latencia: entradas, entregas de pedidos, altas y archivados de insumos se reflejan en todos en milisegundos.
- Pedido (1.0.35): el catálogo se suscribe recién con la sesión anónima lista (`_subscribeSupplies`), reintenta solo con esperas crecientes si la suscripción se cae (`_scheduleSuppliesRetry`), y muestra `#syncBanner` si lo que ve es la lista guardada en el dispositivo sin confirmar por el servidor. Hasta 1.0.34 la suscripción se hacía antes del login: con red lenta, si el rechazo llegaba después del login, Pedido quedaba para siempre con la lista vieja sin avisar.
- Regla para cualquier listener nuevo de Firestore en estas apps: "en vivo" = `!snap.metadata.fromCache`, con `{includeMetadataChanges:true}`; sin conexión el SDK entrega resultados desde memoria (incluso "no existe") que no deben pisar datos ni contar como confirmación.
- Para repetir la verificación: `firebase emulators:start --only firestore,auth --project medtrack-cima-3e9c1` con un `firebase.json` que apunte a `firestore.rules`, servir copias de los HTML con `firebase.firestore().useEmulator(...)`/`firebase.auth().useEmulator(...)` inyectado tras `initializeApp`, y manejar Chrome con puppeteer-core. Nunca contra la base real.

## Fechas: SIEMPRE hora local (V6.11 / Pedido 1.0.36)

- "Hoy" o cualquier fecha de calendario (YYYY-MM-DD) se arma con `_ymdLocal(d)` (existe en los dos HTML). **Nunca** `new Date().toISOString().slice(0,10)` ni `input.valueAsDate=new Date()`: dan la fecha en UTC y en Argentina (UTC-3), entre las 21:00 y la medianoche, devuelven MAÑANA. Bug real hasta V6.10: un pedido entregado el 30/11 22:30 quedaba con fecha 01/12 (mes equivocado en el cierre contable).
- `toISOString()` completo sí está bien para marcas de tiempo (`creadoAt`, `ts`, `tsLocal`).
- Los movimientos viejos cargados entre 21:00 y 23:59 NO se corrigieron automáticamente (algunos pudieron tener la fecha elegida a mano): el panel "Estado del sistema" los lista para revisar.

## Monitoreo (V6.11)

- Errores: `_logClientError(kind,err,extra)` guarda en `insumos_cima/sistema/errores` (sin spam: una vez por tipo+mensaje, máx. 20 por sesión; nunca lanza). Se llama solo desde `window` error/unhandledrejection, desde `_saveErrMsg`/`_txnErrorMsg` (todo "NO se guardó") y desde los listeners de supplies/centros. Los errores de scripts de otro origen llegan como "Script error." y se descartan a propósito.
- Dispositivos: `_heartbeat()` al iniciar sesión y cada 6 h → `insumos_cima/sistema/dispositivos/{deviceId}` (usuario, versión, tipo de dispositivo). `deviceId` vive en `localStorage` (`cima_device_id`).
- Panel admin "🩺 Estado del sistema" (`openSystemStatus`, menú lateral): tamaño de cada documento vs 1 MB + proyección del catálogo con historial de precios lleno (`_suppliesProjection`), último respaldo (busca por fecha día a día; no usar orden descendente por id, el emulador no lo soporta), dispositivos/versiones, errores recientes (con limpieza > 30 días), volumen y movimientos nocturnos a revisar (`_suspectNightMovs`).
- Todo va bajo `insumos_cima/`, que `firestore.rules` ya cubre: no hizo falta cambiar reglas.

## Respaldo en el servidor (Fase 2, V6.12)

- Lectura POR COLECCIÓN (`_readAll`, tandas de 1000) y subcolecciones solo en los docs de `insumos_cima` (`_dumpRoot`): la primera versión leía doc por doc (3 consultas en fila por doc) y en producción, con miles de docs y la función en us-central1 vs la base en southamerica-east1, superaba los 9 min y Google la cortaba ("internal", sin rastro). Al empezar marca `enCurso:true`; el panel muestra "SE CORTÓ" si pasan 15 min sin terminar.
- Cloud Function `backupDiario` (todos los días 03:00 hora argentina) y `backupAhora` (callable, solo admin, botón "Hacer respaldo ahora" del panel). Exportan TODO `insumos_cima` (con subcolecciones: movimientos, pedidos con firma, entregas, sistema), `insumos_users` y `cima_audit` — NO las colecciones de MedTrack — a Storage: `respaldos-insumos/AAAA-MM-DD.json.gz` (fecha argentina). Retención 60 días. Estado en `insumos_cima/sistema/estado/backupServidor` (lo muestra el panel); si falla, también va a `insumos_cima/sistema/errores`. Solo lee: nunca modifica datos.
- Bucket: el de `FIREBASE_CONFIG`; si no viniera, `medtrack-cima-3e9c1.firebasestorage.app` (`_bucketName()`).
- En el código de funciones, los tipos de Firestore se importan de `firebase-admin/firestore` (`FieldValue`, `Timestamp`…): a través de `admin.firestore.X` llegan vacíos en el emulador.
- Restaurar: `cd functions && npm install && GOOGLE_APPLICATION_CREDENTIALS=clave.json node ../tools/restaurar-respaldo.js ARCHIVO.json.gz` → por defecto SOLO SIMULA; `--escribir` restaura; `--solo=insumos_cima/center_GN` restaura solo ese camino. Probado en emulador: respaldo → base vacía → restauración idéntica.
- Deploy de funciones (workflow): DIRIGIDO a las funciones de este repo (`--only functions:adminSetPassword,functions:notifySolicitud,functions:backupDiario,functions:backupAhora`) porque el proyecto se comparte con MedTrack. Runtime Node 22 (`functions/package.json` engines; Node 18 y 20 ya fueron dados de baja por Google — Node 20 el 30/10/2026; Node 22 se da de baja el 31/10/2028, revisar antes). Si se agrega una función nueva, sumarla a esa lista.
- El respaldo viejo del navegador (`cima_backups`, catálogo+stock+lotes, restaurable desde Gestión) sigue como "Respaldo rápido".

## Historial de precios en documentos propios (Fase 2, V6.14)

- El historial vivía en el doc del catálogo y con el tope de 60 precios por insumo lo iba a llevar por encima de 1 MB (el panel proyectaba 1.222 KB). Tras la migración: `insumos_cima/supplies/historial/{supplyId}` = `{entries:[…]}` (más nuevo primero, máx. `PRICE_HIST_MAX`). El catálogo queda sin `priceHistory`.
- Marca de migración: `insumos_cima/sistema/estado/migraciones.historialPrecios` — NUNCA en el catálogo (las versiones viejas lo reescriben entero y la borrarían).
- En MEMORIA no cambia nada: `s.priceHistory` sigue en cada insumo (`_attachHist`), así Costos, reportes y edición del historial no se tocaron. Toda escritura sigue pasando por `_txnSupplies(fn)`: en modo migrado lee dentro de la transacción la marca y los historiales FRESCOS de los insumos que cambian (corre `fn`, detecta cambios, lee, vuelve a correr `fn`), escribe esos `historial/{id}` y el catálogo sin historial.
- Versiones viejas: si cargan un precio después de migrar, queda "embebido" en el catálogo; se UNE (`_mergeHist`, sin duplicados) al mostrar y se pasa a su doc en el siguiente guardado de una versión nueva. Probado con 6.13 y 6.14 a la vez en el emulador.
- Migración (`_migrateHistorialPrecios`, botón en Estado del sistema, solo admin): respaldo completo del servidor → UNA transacción (escribe todos los historiales, limpia el catálogo, pone la marca) → verificación de cada precio. Si el respaldo falla, no migra; si una escritura falla, no queda nada a medias. Re-ejecutarla no hace nada.
- El respaldo rápido (`cima_backups`) ya no copia el historial cuando está migrado (lo tiene el respaldo del servidor).

## Lotes: número de lote + vencimiento (V6.7)

- Cada lote (`cs[centro].lotes[supplyId][]`) puede tener `numeroLote` (opcional, texto del fabricante). Un lote se identifica por **vencimiento + número**: misma fecha con distinto número = lotes separados. Comparar SIEMPRE con `_loteKey()` (ignora mayúsculas y espacios), limpiar la entrada con `_cleanLote()`, mostrar con `_loteLabel()`.
- No se puede cargar número sin fecha de vencimiento (sin fecha no se crea lote).
- Trazabilidad: `lotesConsumidos[]` de salidas, traslados y entregas de pedidos guarda `numeroLote`; las entradas guardan `mov.numeroLote`. Un traslado lleva el número al lote creado en destino. Cualquier código nuevo que consuma o cree lotes tiene que propagar `numeroLote` igual.
- IDs de lote: `_newLoteId()` (nunca `"lot_"+Date.now()` solo, que duplicaba IDs cuando un traslado creaba varios lotes en el mismo milisegundo).
- Inventario tiene dos vistas (`_invView`, solo en memoria): "Por insumo" (etiquetas de lotes debajo de cada fila) y "Por lote y vencimiento" (`_renderInvLotes`: una fila por lote ordenada por vencimiento + bloque "Sin lote registrado" con el stock no asignado a lotes). Los buscadores de Inventario, Vencimientos y de la ficha del insumo (pestaña Lotes) encuentran por número de lote.

## Centros que piden sin depósito propio (CRS)

`pedido-insumos.html` ofrece GN, Pedernera-Sarmiento y **CRS · Clínica del Sud** (valor `CRS`). CRS no es una sucursal de Stock: al entregar su pedido, `markSolicitudEntregado` descuenta de la sucursal que lo abastece según `SOLICITUD_ABASTECIDA_DESDE` (`{CRS:"Sarmiento"}`), y la salida queda con la nota "Pedido CRS · …". Para sumar otro centro así: agregar la opción en el `<select id="sector">` de Pedido + una entrada en ese mapa. Un sector que no esté en el mapa ni sea sucursal se marca entregado sin descontar stock.

## PDF: armado común (V6.9)

- Estilo de todos los PDF de la app: cabecera azul marino con logo + franja azul, caja de datos (etiqueta chica azul + valor), tablas autotable con encabezado azul marino y filas alternadas `bgBlue`, barra de total azul marino, pie "CIMA · … · año" + "Página X de Y".
- Piezas reutilizables (usarlas en todo PDF nuevo en vez de copiar código): `_pdfPalette`, `_pdfLoadLogo()`, `_pdfDrawHeader(doc,{logo,title,subtitle,right})` → devuelve `y`, `_pdfDrawMetaBox(doc,y,[{label,val}])` → devuelve `y`, `_pdfDrawFooter(doc,label)`, `_pdfSave(doc,filename)`. Los PDF anteriores (reporte de stock, contable, solicitud) todavía tienen su código propio equivalente; no se migraron para no arriesgarlos.
- Paginación por bloque: en tablas, `rowPageBreak:"avoid"` (una fila nunca se parte entre hojas) y `showHead:"everyPage"`; las barras/bloques de total se pasan enteros a la hoja siguiente si no entran.
- Control Contable → Entradas y Salidas: Excel y PDF salen de la MISMA fuente, `_pracMovExportData()` (movimientos tildados del mes/sucursal, orden cronológico, totales). El PDF (`exportContableMovsPDF`) es A4 apaisado por la cantidad de columnas; los anchos de columna deben sumar 269 mm.
- (V6.17, pedido del estudio contable) **Resumen por insumo**: `_movsResumenPorInsumo(items)` (en `js/stock-pdf.js`) da una fila por insumo con entradas, salidas, traslados recibidos/enviados (aparte: no son compras ni consumo), precio y gasto real. **Sin totales generales ni subtotales**: el estudio lo pidió así, cada insumo por separado (ordenado por categoría y nombre). Lo usan el PDF (opción "Contenido" de la ventana: resumen + detalle —por defecto—, solo resumen, solo detalle; "solo detalle" = el PDF de antes) y una segunda hoja del Excel (la primera no cambió). Columnas del resumen: `_movsResCols(o,centers)` (según filtros y columnas elegidas). Montos del PDF con `_pdfMoney` (siempre 2 decimales).
- (V6.19, informe con fallas reportado por el usuario) **Stock inicial y final del mes** en lugar del "stock actual": `_pracStockPeriodo(ym,centers)` parte del stock de hoy y deshace los movimientos posteriores. Por cada insumo siempre cierra: inicial + entradas − salidas + traslados recibidos − enviados + ajustes = final. Si da negativo, hubo cambios sin movimiento (la pantalla lo marca). Resumen del PDF: Stock inicial (por sucursal + total, encabezado agrupado con `_movsResHead`), Entradas, Salidas, Traslados, **Ajustes** (con signo), Stock final; columnas `stockIni`/`ajuste`/`stockFin` en `MOVS_PDF_COLS`. En el PDF usar guion común "-" y nunca "→"/"−" (la fuente estándar de jsPDF no los tiene).
- (V6.19) **Ajustes viejos de la auditoría**: Estado del sistema → "Ajustes de stock sin movimiento" (`_ajPendientes`/`_registrarAjustesPendientes` en `js/stock-monitoreo.js`) lee `cima_audit` (`stock_adjust`, `lote_delete` sin `after.movId`), busca el insumo por nombre siguiendo los renombres (`supply_edit`) y, con respaldo completo previo, los registra como movimientos `aj_aud_<id de auditoría>` con su fecha original SIN tocar el stock. Repetible sin duplicar. Los pedidos entregados sin stock antes de V6.19 no se pueden reconstruir (no quedó dato).
- (V6.18, pedido del usuario) La pantalla de Entradas y Salidas lista **INSUMOS, no movimientos**: todos los activos (con 0 si no se movieron en el período) + los archivados que sí tuvieron movimientos (`_pracSupList`), con buscador (`_pracSupQuery`: nombre, categoría o código, sin tildes; solo filtra lo que se ve, se exporta lo tildado) y **tildado por insumo** (`_pracSupExcluded`; ya no hay tildado por movimiento). Cada insumo muestra el **stock actual** de cada sucursal elegida y, con "Todas", además el total; va al resumen del PDF y del Excel. `_pracMovExportData()` devuelve también `supRows` (insumos tildados con stock) y `centers`. Las columnas elegidas en la ventana del PDF valen para TODO el PDF (resumen y detalle, `_movsResCols`); "Stock actual" solo aplica al resumen y Fecha/Sucursal/Tipo/Cantidad/Proveedor/Nota/Usuario solo al detalle (`MOVS_SOLO_DETALLE`).
- (V6.10) "📄 Exportar PDF" abre primero una ventana de opciones (`#movsPdfModal`, `openMovsPdfOptions`): tipo (entradas/salidas/ambas), incluir traslados, categorías y columnas. Las columnas están definidas en `MOVS_PDF_COLS` (key, label, head, ancho base `w`, alineación, `val(it)`); para sumar una columna nueva basta agregarla ahí. Los anchos se reparten proporcionalmente y siempre suman el ancho útil. Las opciones arrancan siempre en "todo" (no se recuerdan); por defecto el PDF sale igual que en V6.9 (Categoría arranca desmarcada). Los totales se calculan sobre lo filtrado (`_movsPdfApply`) y los filtros quedan escritos en el PDF (`_movsPdfFilterLabel`). El Excel no tiene filtros: sigue exportando todo lo tildado.

## Features — Comparador de presupuestos de proveedores

Modal `#comparadorModal`, prefijo de funciones `_cp*` (cerca de `_pi*` en el código, cerca de la línea 4025). Permite subir hasta 10 Excel (uno por proveedor, columnas variables por archivo) y compara precio por insumo, emparejando entre archivos por similitud de nombre (reutiliza `_impNorm`/`_impSim`, umbral ajustable, default 95%). **No persiste nada en Firestore** — es una herramienta de trabajo puntual, el estado se pierde al cerrar el modal. No confundir con `_pi*` (Importar lista de precios), que sí actualiza el catálogo real.

## Código de Stock separado en `js/` (V6.16, en curso)

El `<script>` principal de `stock-insumos.html` se está separando por etapas en archivos `js/stock-*.js` (scripts clásicos, NO módulos ES: sus funciones y constantes siguen siendo globales, el HTML las llama igual). Etapa 1: `js/stock-monitoreo.js` (registro de errores, latido, panel Estado del sistema, umbrales de volumen) y `js/stock-pdf.js` (piezas comunes `_pdf*` + PDF de Entradas y Salidas). El código se movió sin cambiar una línea (verificado reconstruyendo el original).

Reglas para mover más código:
- Se cargan con `<script src="js/stock-X.js?v=APP_VERSION">` justo ANTES del script principal. El `?v=` tiene que ser igual a `APP_VERSION` (si no, un dispositivo puede mezclar un HTML nuevo con un archivo viejo del caché).
- El service worker los guarda por `LOCAL_ASSETS` (`js/stock-*.js`): sin eso la app no abre sin conexión (comprobado).
- Un bloque solo se puede mover si lo que ejecuta AL CARGAR no usa nada del script principal (sí puede usarlo dentro de funciones). `tests/test-modulos.js` lo controla junto con el `?v=`, el caché y nombres duplicados.
- Las pruebas encuentran funciones en el HTML y en sus `js/` (`tests/extract.js`). Para buscar texto del código usar `extract.sources(HTML)`, no leer el HTML solo.
- Después de mover: `node tests/run.js` y en Chrome `e2e-stock`, `e2e-monitoreo`, `e2e-librerias` (incluye abrir sin conexión).

## Librerías de CDN e integridad (V6.15 / Pedido 1.0.37)

- Los `<script>` de cdnjs/jsdelivr llevan `integrity` (SRI, sha384) + `crossorigin="anonymous"`. Los de Firebase (`gstatic.com`) NO, a propósito: Google no publica hashes y un cambio de bytes dejaría la app sin abrir en todos los dispositivos.
- Librerías a demanda: `LIB_XLSX` y `LIB_PDFJS` (URL + hash) se cargan con `_piLoadScript(lib)` (caché de promesas; si falla se puede reintentar). Nunca escribir la URL suelta en otro lado.
- xlsx 0.20.3 desde `cdn.sheetjs.com` (la 0.18.5 de cdnjs/npm tiene CVE-2023-30533 y CVE-2024-22363; las versiones corregidas solo están en ese CDN). Misma API: comparado byte a byte el resultado de leer/escribir con 0.18.5.
- pdf.js sigue en 3.11.174 con `getDocument({…, isEvalSupported:false})` (mitigación oficial de CVE-2024-4367). Pasar a 4.x implica módulos ES: no se hizo.
- Service worker: una copia "opaca" en caché (de antes del SRI) no se entrega a un pedido CORS — sin eso, la primera apertura tras actualizar quedaba sin gráficos ni PDF (comprobado en `tests/e2e/e2e-librerias.js`, que falla sin el arreglo).
- Al cambiar una versión: recalcular el hash (`curl -s URL | openssl dgst -sha384 -binary | openssl base64 -A`), actualizar también `CDN_ASSETS` del service worker si la URL está ahí, y correr `node e2e-librerias.js`.

## Volumen y "carga liviana" (V6.15)

Movimientos y pedidos se descargan completos al abrir la app. Con el volumen de dic-2026 (~1.000 movimientos, 168 pedidos / 117 con firma) no hace falta cambiarlo. El panel "Estado del sistema" → Volumen avisa con `_volumeLevel` (`VOL_WARN` = 5.000 movimientos o 600 pedidos con firma → amarillo; `VOL_BAD` = 15.000 / 1.500 → rojo). Al llegar al amarillo: carga liviana (movimientos por mes, firmas a pedido).

## Pruebas (tests/)

- `cd tests && npm install && node run.js`: 257 pruebas de lógica que extraen las funciones REALES de los dos HTML y las corren contra un Firestore simulado (`fakefs.js`). Las corre GitHub en cada PR (`.github/workflows/tests.yml`) y el despliegue del sitio las corre ANTES de publicar (si fallan, no se publica — también frena a `telicioso.html`, que se publica con el mismo workflow).
- Todo cambio en la lógica de guardado, lotes, fechas, exportaciones o historial debe sumar o ajustar su prueba. Si una prueba nueva usa más funciones del HTML, agregarlas a su lista de extracción.
- Pruebas de punta a punta con emuladores + Chrome: `tests/e2e/` (manuales, ver `tests/README.md`).

## Deploy — GitHub Pages

Cada push a `main` dispara "Deploy to GitHub Pages" (`.github/workflows/deploy.yml`), igual que en `medtrack`. Los cambios no se ven en `ivangn9.github.io/Insumos-Cima/` hasta que el workflow termina en verde.

## Historia

Este repo separó `stock-insumos.html` de `github.com/Ivangn9/medtrack` (donde vivía mezclado junto a la app MedTrack) para que Stock de Insumos quede independiente. `pedido-insumos.html` ya vivía acá desde antes. La URL de MedTrack (con los QR físicos pegados en equipos) no cambió en ningún momento de esa separación.
