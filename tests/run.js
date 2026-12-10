#!/usr/bin/env node
// Corre todas las pruebas de lógica de Stock y Pedido de Insumos.
//   cd tests && npm install && node run.js
// Cada prueba extrae las funciones REALES de los HTML (con acorn) y las corre
// contra un Firestore simulado (fakefs.js). No usa red ni la base real.
// Termina con código 1 si alguna falla (así el CI lo marca en rojo).
const { spawnSync } = require("child_process");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const STOCK = path.join(ROOT, "stock-insumos.html");
const PEDIDO = path.join(ROOT, "pedido-insumos.html");

const PRUEBAS = [
  ["Guardado de datos (catálogo, stock, entregas de pedidos, prácticas)", "test-stock.js", [STOCK]],
  ["Entregas de equipos (documentos propios y PDF)", "test-entregas.js", [STOCK]],
  ["Reportes: selector de insumos", "test-reporte.js", [STOCK]],
  ["Número de lote e Inventario por lote", "test-lotes.js", [STOCK]],
  ["Pedidos de CRS descontados de Pedernera-Sarmiento", "test-crs.js", [STOCK]],
  ["Ajustes de stock como movimientos (ficha, lotes, pedidos, auditoría)", "test-ajustes.js", [STOCK], { TZ: "America/Argentina/Buenos_Aires" }],
  ["Entradas y Salidas: Excel idéntico y PDF", "test-movs-export.js", [STOCK, "check"]],
  ["Entradas y Salidas: opciones del PDF", "test-movs-opts.js", [STOCK]],
  ["Historial de precios en documentos propios", "test-hist.js", [STOCK]],
  ["Estado del sistema: umbrales de volumen", "test-volumen.js", [STOCK]],
  ["Código separado en js/: versión, caché y orden de carga", "test-modulos.js", [STOCK]],
  ["Fechas en hora local (Stock y Pedido)", "test-fechas.js", [STOCK, PEDIDO], { TZ: "America/Argentina/Buenos_Aires" }],
  ["Pedido: envío sin duplicados ni bloqueos", "test-pedido.js", [PEDIDO]],
  ["Pedido: reconexión del catálogo (orden malo)", "test-pedido-race-unit.js", [PEDIDO, "actual"]],
];

let totalPass = 0, totalFail = 0, roto = [];
for (const [nombre, archivo, args, env] of PRUEBAS) {
  const r = spawnSync(process.execPath, [path.join(__dirname, archivo), ...args], {
    cwd: __dirname, env: { ...process.env, ...(env || {}) }, encoding: "utf8", timeout: 120000,
  });
  const salida = (r.stdout || "") + (r.stderr || "");
  const m = salida.match(/(\d+) PASS · (\d+) FAIL/);
  // test-pedido-race-unit informa con su propio formato
  const raceOk = archivo === "test-pedido-race-unit.js" && r.status === 0 && /recibió el alta de Stock: SÍ/.test(salida);
  const pass = m ? +m[1] : raceOk ? 1 : 0;
  const fail = m ? +m[2] : raceOk ? 0 : 1;
  const ok = r.status === 0 && fail === 0;
  totalPass += pass; totalFail += fail;
  console.log(`${ok ? "✔" : "✘"} ${nombre.padEnd(64)} ${pass} ok${fail ? " · " + fail + " FALLAN" : ""}`);
  if (!ok) { roto.push(nombre); console.log(salida.split("\n").filter(l => /FAIL|ERROR|Error/.test(l)).slice(0, 12).map(l => "    " + l).join("\n")); }
}
console.log(`\n${totalPass} pruebas OK · ${totalFail} fallan`);
if (roto.length) { console.log("Fallaron: " + roto.join(" | ")); process.exit(1); }
