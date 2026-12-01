#!/usr/bin/env node
// Restaura un respaldo del servidor (respaldos-insumos/AAAA-MM-DD.json.gz,
// generado por la Cloud Function backupDiario/backupAhora) en Firestore.
//
// USO (desde functions/, para usar su firebase-admin):
//   node ../tools/restaurar-respaldo.js ARCHIVO.json.gz                → SIMULA: muestra qué escribiría, no toca nada
//   node ../tools/restaurar-respaldo.js ARCHIVO.json.gz --escribir     → escribe en el proyecto de las credenciales
//   Opciones: --solo=insumos_cima/center_GN   (restaura solo los documentos que empiezan con ese camino)
//
// Credenciales: GOOGLE_APPLICATION_CREDENTIALS=clave-de-servicio.json (o el
// emulador si FIRESTORE_EMULATOR_HOST está definido).
// Seguridad: por defecto NO escribe. Con --escribir, cada documento del
// respaldo se escribe completo (set), pisando la versión actual de ESE
// documento; los documentos que no están en el respaldo no se tocan.
const fs = require("fs");
const zlib = require("zlib");
// firebase-admin se toma de la carpeta desde donde se ejecuta (functions/, ver USO)
const path = require("path");
const req = require("module").createRequire(path.join(process.cwd(), "index.js"));
const admin = req("firebase-admin");
const { Timestamp, GeoPoint } = req("firebase-admin/firestore");

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith("--"));
const escribir = args.includes("--escribir");
const solo = (args.find(a => a.startsWith("--solo=")) || "").slice(7);
if (!file) { console.error("Falta el archivo del respaldo (.json.gz)"); process.exit(1); }

const data = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString());
if (data.formato !== 1 || !data.docs) { console.error("Formato de respaldo desconocido"); process.exit(1); }

admin.initializeApp({ projectId: process.env.GCLOUD_PROJECT || data.proyecto });
const db = admin.firestore();

// Inversa de _ser() de functions/index.js
function des(v) {
  if (v === null || v === undefined) return v;
  if (Array.isArray(v)) return v.map(des);
  if (typeof v === "object") {
    const k = Object.keys(v);
    if (k.length === 1 && k[0] === "__ts") return Timestamp.fromDate(new Date(v.__ts));
    if (k.length === 1 && k[0] === "__ref") return db.doc(v.__ref);
    if (k.length === 1 && k[0] === "__geo") return new GeoPoint(v.__geo[0], v.__geo[1]);
    if (k.length === 1 && k[0] === "__bytes") return Buffer.from(v.__bytes, "base64");
    const o = {}; for (const x of k) o[x] = des(v[x]); return o;
  }
  return v;
}

(async () => {
  const paths = Object.keys(data.docs).filter(p => !solo || p === solo || p.startsWith(solo + "/"));
  console.log(`Respaldo del ${data.fecha} (${data.origen}) · ${Object.keys(data.docs).length} documentos en total · a restaurar: ${paths.length}${solo ? " (filtro: " + solo + ")" : ""}`);
  if (!escribir) {
    paths.slice(0, 20).forEach(p => console.log("  simulación →", p));
    if (paths.length > 20) console.log(`  … y ${paths.length - 20} más`);
    console.log("\nSIMULACIÓN: no se escribió nada. Para restaurar de verdad agregá --escribir");
    return;
  }
  let n = 0;
  for (let i = 0; i < paths.length; i += 400) {
    const batch = db.batch();
    paths.slice(i, i + 400).forEach(p => batch.set(db.doc(p), des(data.docs[p])));
    await batch.commit(); n += Math.min(400, paths.length - i);
    console.log(`  escritos ${n}/${paths.length}`);
  }
  console.log("✓ Restauración completa");
})().catch(e => { console.error("ERROR:", e.message || e); process.exit(1); });
