const functions = require("firebase-functions");
const admin     = require("firebase-admin");
admin.initializeApp();

const ADMIN_EMAIL = "ivangarcian@gmail.com";

// Crea o resetea la contraseña de acceso de un usuario de Stock de Insumos.
// Solo lo puede llamar el admin — el SDK cliente de Firebase Auth únicamente
// puede cambiar la contraseña de LA SESIÓN YA LOGUEADA (self-service), nunca
// la de otra cuenta; para que el admin "genere" acceso a otra persona hace
// falta el SDK de Admin, que solo puede correr acá (nunca en el navegador).
// No toca insumos_users/{email} (la lista de autorización) — eso lo sigue
// manejando el cliente directo contra Firestore, como siempre.
exports.adminSetPassword = functions.https.onCall(async (data, context) => {
  if (!context.auth || context.auth.token.email !== ADMIN_EMAIL) {
    throw new functions.https.HttpsError("permission-denied", "Solo el administrador puede crear o resetear contraseñas.");
  }
  const email    = String((data && data.email) || "").trim().toLowerCase();
  const password = String((data && data.password) || "");
  if (!email || !email.includes("@")) {
    throw new functions.https.HttpsError("invalid-argument", "Email inválido.");
  }
  if (password.length < 6) {
    throw new functions.https.HttpsError("invalid-argument", "La contraseña debe tener al menos 6 caracteres.");
  }
  try {
    const existing = await admin.auth().getUserByEmail(email).catch(() => null);
    if (existing) {
      await admin.auth().updateUser(existing.uid, { password });
      return { ok: true, created: false };
    }
    await admin.auth().createUser({ email, password, emailVerified: true });
    return { ok: true, created: true };
  } catch (e) {
    throw new functions.https.HttpsError("internal", e.message || String(e));
  }
});

exports.notifySolicitud = functions.firestore
  .document("insumos_cima/solicitudes_log/items/{itemId}")
  .onCreate(async (snap, context) => {
    const sol = snap.data();
    const prioEmoji = { "Muy urgente": "🚨", "Urgente": "⚠️", "Normal": "📬" }[sol.prioridad] || "📬";

    const tokensDoc = await admin.firestore()
      .collection("insumos_cima").doc("push_tokens").get();
    if (!tokensDoc.exists) return null;

    // Deduplicar tokens: el mismo dispositivo puede estar registrado bajo varios UIDs
    const tokens = [...new Set(
      Object.values(tokensDoc.data())
        .map(v => v.token)
        .filter(Boolean)
    )];
    if (!tokens.length) return null;

    const itemCount = (sol.items || []).length;
    const message = {
      tokens,
      notification: {
        title: `${prioEmoji} Pedido ${sol.prioridad || "Normal"} · ${sol.sector || ""}`,
        body:  `${sol.solicitante || "—"} · ${itemCount} insumo${itemCount !== 1 ? "s" : ""}`,
      },
      webpush: {
        notification: {
          icon:   "https://ivangn9.github.io/Insumos-Cima/Iconogestioninsumos.png",
          badge:  "https://ivangn9.github.io/Insumos-Cima/Iconogestioninsumos.png",
          vibrate: [200, 100, 200],
          requireInteraction: false,
        },
        fcmOptions: {
          link: "https://ivangn9.github.io/Insumos-Cima/stock-insumos.html?tab=solicitudes",
        },
      },
    };

    try {
      const response = await admin.messaging().sendEachForMulticast(message);
      console.log(`FCM: ${response.successCount}/${tokens.length} enviadas`);

      // Limpiar tokens inválidos
      if (response.failureCount > 0) {
        const data    = tokensDoc.data();
        const updates = {};
        response.responses.forEach((resp, i) => {
          if (!resp.success) {
            const bad = tokens[i];
            Object.entries(data).forEach(([uid, val]) => {
              if (val.token === bad) updates[uid] = admin.firestore.FieldValue.delete();
            });
          }
        });
        if (Object.keys(updates).length) {
          await admin.firestore()
            .collection("insumos_cima").doc("push_tokens").update(updates);
        }
      }
    } catch (e) {
      console.error("FCM error:", e);
    }
    return null;
  });

// ═══ Respaldo diario en el servidor (Fase 2) ═══════════════════════════════
// Antes el único respaldo lo hacía el NAVEGADOR del administrador, y solo si
// abría la app ese día; además no incluía movimientos, pedidos ni entregas.
// Ahora: todos los días a las 03:00 (hora argentina) esta función exporta
// TODO lo de Stock/Pedido de Insumos a un archivo comprimido en Firebase
// Storage, borra los de más de RETENCION_DIAS, y deja el resultado en
// insumos_cima/sistema/estado/backupServidor (lo muestra el panel "Estado
// del sistema"). Si falla, además lo registra en insumos_cima/sistema/errores.
// Solo LEE la base: nunca modifica datos de la app.
const zlib = require("zlib");
// Tipos de Firestore importados de forma explícita: accederlos a través del
// objeto "admin" depende de la envoltura del entorno (en el emulador llegan vacíos).
const { FieldValue, FieldPath, Timestamp, GeoPoint, DocumentReference } = require("firebase-admin/firestore");
const BACKUP_PREFIX = "respaldos-insumos/";
const RETENCION_DIAS = 60;
// Colecciones raíz que pertenecen a Stock/Pedido de Insumos (NO las de MedTrack)
const BACKUP_ROOTS = ["insumos_cima", "insumos_users", "cima_audit"];

// Bucket de Storage del proyecto: el de la configuración que Cloud Functions
// inyecta (FIREBASE_CONFIG) y, si no viniera, el bucket conocido del proyecto
// (el mismo storageBucket que usan las apps).
function _bucketName() {
  try { const c = JSON.parse(process.env.FIREBASE_CONFIG || "{}"); if (c.storageBucket) return c.storageBucket; } catch (e) {}
  return "medtrack-cima-3e9c1.firebasestorage.app";
}
function _ymdAR(d) {
  // Fecha del día en Argentina (la función corre en UTC)
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit" }).format(d || new Date());
}
// Convierte tipos de Firestore a JSON restaurable (Timestamp → {__ts}, etc.)
function _ser(v) {
  if (v === null || v === undefined) return v;
  if (v instanceof Timestamp) return { __ts: v.toDate().toISOString() };
  if (v instanceof DocumentReference) return { __ref: v.path };
  if (v instanceof GeoPoint) return { __geo: [v.latitude, v.longitude] };
  if (Buffer.isBuffer(v)) return { __bytes: v.toString("base64") };
  if (Array.isArray(v)) return v.map(_ser);
  if (typeof v === "object") { const o = {}; for (const k of Object.keys(v)) o[k] = _ser(v[k]); return o; }
  return v;
}
// Lee una colección ENTERA con consultas en tandas de 1000 documentos.
// (La primera versión leía documento por documento —3 consultas por doc, en
// fila— y con miles de movimientos/auditoría, más la distancia entre la
// función (us-central1) y la base (southamerica-east1), superaba el límite
// de 9 minutos y se cortaba sin dejar rastro.)
const LOTE = 1000;
async function _readAll(colRef, out) {
  let last = null, n = 0;
  for (;;) {
    let q = colRef.orderBy(FieldPath.documentId()).limit(LOTE);
    if (last) q = q.startAfter(last);
    const snap = await q.get();
    snap.docs.forEach(d => { out[d.ref.path] = _ser(d.data()); });
    n += snap.size;
    if (snap.size < LOTE) return n;
    last = snap.docs[snap.size - 1];
  }
}
// Exporta una colección raíz. Solo los documentos de las raíces en
// CON_SUBCOLECCIONES tienen subcolecciones (insumos_cima/center_GN/movements,
// insumos_cima/solicitudes_log/items, insumos_cima/entregas/items|pdfs,
// insumos_cima/sistema/…): se recorren esos ~15 documentos (incluidos los
// "contenedores" sin datos propios) y sus subcolecciones se leen enteras, en
// paralelo. Los documentos de las subcolecciones no tienen subcolecciones.
const CON_SUBCOLECCIONES = ["insumos_cima"];
async function _dumpRoot(root, out) {
  const db = admin.firestore();
  const col = db.collection(root);
  await _readAll(col, out);
  if (!CON_SUBCOLECCIONES.includes(root)) return;
  const refs = await col.listDocuments(); // incluye contenedores sin datos propios
  const subs = (await Promise.all(refs.map(r => r.listCollections()))).flat();
  await Promise.all(subs.map(sc => _readAll(sc, out)));
}
async function _hacerRespaldo(origen) {
  const db = admin.firestore();
  const statusRef = db.doc("insumos_cima/sistema/estado/backupServidor");
  const t0 = Date.now();
  const fecha = _ymdAR();
  try {
    // Marca "en curso": si la función se corta (p. ej. por tiempo) el panel lo
    // ve como respaldo trabado, en vez de que falle en silencio.
    await statusRef.set({ enCurso: true, inicio: FieldValue.serverTimestamp(), origen }, { merge: true });
    const docs = {};
    for (const root of BACKUP_ROOTS) await _dumpRoot(root, docs);
    const payload = { formato: 1, proyecto: "medtrack-cima-3e9c1", fecha, creado: new Date().toISOString(), origen, colecciones: BACKUP_ROOTS, docs };
    const gz = zlib.gzipSync(Buffer.from(JSON.stringify(payload)));
    const bucket = admin.storage().bucket(_bucketName());
    const path = BACKUP_PREFIX + fecha + ".json.gz";
    await bucket.file(path).save(gz, { contentType: "application/gzip", resumable: false, metadata: { metadata: { docs: String(Object.keys(docs).length) } } });
    // Retención: borrar respaldos de más de RETENCION_DIAS
    const limite = _ymdAR(new Date(Date.now() - RETENCION_DIAS * 86400000));
    const [files] = await bucket.getFiles({ prefix: BACKUP_PREFIX });
    let borrados = 0;
    for (const f of files) {
      const m = f.name.match(/(\d{4}-\d{2}-\d{2})\.json\.gz$/);
      if (m && m[1] < limite) { await f.delete().catch(() => {}); borrados++; }
    }
    const conteo = {};
    for (const p of Object.keys(docs)) { const r = p.split("/")[0]; conteo[r] = (conteo[r] || 0) + 1; }
    const res = { ok: true, fecha, archivo: path, bytes: gz.length, docs: Object.keys(docs).length, porColeccion: conteo,
      borradosPorRetencion: borrados, retencionDias: RETENCION_DIAS, duracionMs: Date.now() - t0, origen,
      ts: FieldValue.serverTimestamp() };
    await statusRef.set(res);
    console.log("Respaldo OK", JSON.stringify(Object.assign({}, res, { ts: undefined })));
    return { ok: true, fecha, bytes: gz.length, docs: res.docs };
  } catch (e) {
    console.error("Respaldo FALLÓ", e);
    const msg = String((e && e.message) || e).slice(0, 500);
    await statusRef.set({ ok: false, fecha, error: msg, origen, duracionMs: Date.now() - t0, ts: FieldValue.serverTimestamp() }).catch(() => {});
    await db.collection("insumos_cima/sistema/errores").add({ kind: "backup-servidor", message: "Falló el respaldo diario del servidor: " + msg,
      user: "servidor", version: "functions", device: "Cloud Functions", ts: FieldValue.serverTimestamp(), tsLocal: new Date().toISOString() }).catch(() => {});
    throw e;
  }
}
exports.backupDiario = functions
  .runWith({ timeoutSeconds: 540, memory: "1GB" })
  .pubsub.schedule("every day 03:00").timeZone("America/Argentina/Buenos_Aires")
  .onRun(async () => { await _hacerRespaldo("programado"); return null; });

// Respaldo manual desde el panel "Estado del sistema" (solo admin)
exports.backupAhora = functions
  .runWith({ timeoutSeconds: 540, memory: "1GB" })
  .https.onCall(async (data, context) => {
    if (!context.auth || context.auth.token.email !== ADMIN_EMAIL) {
      throw new functions.https.HttpsError("permission-denied", "Solo el administrador puede pedir un respaldo.");
    }
    try { return await _hacerRespaldo("manual"); }
    catch (e) { throw new functions.https.HttpsError("internal", String((e && e.message) || e)); }
  });
