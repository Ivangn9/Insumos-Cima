const vm = require('vm');
const { DB, FieldValue, FieldPath, clone } = require('./fakefs');
const extract = require('./extract');
const HTML = process.argv[2];

const NAMES = ['SUPPLIES_MAX_KB','_txnSupplies','HIST_COL','MIGR_DOC','_priceHist','_histKey','_mergeHist','_txnSupply','_saveErrMsg','_logClientError','_errSeen','_errSessionCount','SYS_DOC','_deviceId','_deviceLabel','_ymdLocal','_busy','_lock','_unlock','_txnErrorMsg',
  '_centerKey','_txnBuildCenterData','_txnWriteCenterData','_txnCenter','_txnTransfer','_movPush','_movDrop',
  '_lotesSalida','_lotesEntrada','_cleanLote','_loteKey','_newLoteId','_loteLabel','_revertLotesSalida','_pushPriceHistory','PRICE_HIST_MAX','saveEditSupply','confirmCostosPrice',
  '_findPriceHistIdx','deleteCostosHist','saveCostosHistEdit','_updateSupplyField','updateMinStock',
  'saveSupplierModal','removeSupplier','archiveSupply','SOLICITUD_ABASTECIDA_DESDE','_stockCenterFor','markSolicitudEntregado','saveTraslado','_otherCenter',
  'saveMovimiento','saveSupply','_savePracMesDoc','savePracMes','_piApply'];
const code = extract(HTML, NAMES);

let pass = 0, fail = 0;
function ok(c, m){ if (c){ pass++; console.log('  PASS ' + m); } else { fail++; console.log('  FAIL ' + m); } }
const tick = () => new Promise(r => setTimeout(r, 20));

function makeEnv(){
  const db = new DB();
  const els = {};
  const toasts = [];
  const el = id => els[id] || (els[id] = { id, value:'', textContent:'', innerHTML:'', disabled:false, style:{},
    _open:true, classList:{ add(c){ if(c==='open') els[id]._open=true; }, remove(c){ if(c==='open') els[id]._open=false; }, toggle(){} } });
  const ctx = {
    console:{ log(){}, warn(){}, error(){} }, setTimeout, clearTimeout, JSON, Math, Date, Object, Array, Set, Promise, Error, parseInt, parseFloat, String, Number,
    navigator:{}, document:{ getElementById: el, querySelectorAll: () => ctx.__inputs || [] },
    firebase:{ firestore:{ FieldValue, FieldPath } },
    toast: m => toasts.push(m), _auditLog(){}, renderGestion(){}, renderInventario(){}, renderSuppliersList(){},
    renderCurrentTab(){}, updateVencBadge(){}, updateCenterStats(){}, closePdfViewer(){}, openCostosDetail(){},
    closeEditSupplyModal(){ el('editSupplyOverlay')._open=false; }, closePriceImport(){}, renderCostos(){}, renderContable(){},
    openConfirm: (t, m, cb) => cb(), fmt: x => String(x), fmtDate: x => x, buildDefaultSupplies: () => [],
    _impNorm: s => String(s||'').toLowerCase().trim(),
    BRAND_THEMES:{}, CENTERS:['GN','Sarmiento'], currentUser:{email:'t@x.com'}, currentTab:'gestion',
    db, els, toasts, el,
  };
  vm.createContext(ctx);
  vm.runInContext(`
    const DB_COL='insumos_cima';
    let _db=db, supplies=[], suppliers=[], cs={GN:{stock:{},movements:[],lotes:{}},Sarmiento:{stock:{},movements:[],lotes:{}}};
    let solicitudes=[], activeCenter='GN', _editId=null, _editPresentacion='unitario', _editFmts=new Set(['unidad']);
    let _addPresentacion='unitario', _addFmts=new Set(['unidad']), _movType='entrada', _costosDetailId=null;
    let _pracMes={}, _pracCierreMes=null, _pracMesSaveTimer=null;
    let _piRows=[], _piSupId='', _piNewSup='', _piFileName='lista.xlsx', _loadedFlags={supplies:true};
    ${code}
    globalThis.T={
      get supplies(){return supplies}, set supplies(v){supplies=v},
      get suppliers(){return suppliers}, set suppliers(v){suppliers=v},
      get cs(){return cs}, set solicitudes(v){solicitudes=v},
      set _costosDetailId(v){_costosDetailId=v}, set _movType(v){_movType=v}, set _editId(v){_editId=v},
      set activeCenter(v){activeCenter=v},
      set _pracMes(v){_pracMes=v}, set _pracCierreMes(v){_pracCierreMes=v},
      set _piRows(v){_piRows=v}, set _piSupId(v){_piSupId=v}, set _piNewSup(v){_piNewSup=v},
      saveEditSupply, confirmCostosPrice, deleteCostosHist, updateMinStock, saveSupplierModal, archiveSupply,
      markSolicitudEntregado, saveTraslado, saveMovimiento, saveSupply, savePracMes, _piApply,
    };`, ctx);
  return ctx;
}
const S = (db, p) => db.store.get('insumos_cima/' + p);

(async () => {
  console.log('1) Edición concurrente del catálogo desde dos dispositivos');
  { const E = makeEnv(), T = E.T, db = E.db;
    db.store.set('insumos_cima/supplies', {data:[{id:'a',name:'A',price:1},{id:'b',name:'B',price:1}], suppliers:[]});
    db.store.set('insumos_cima/center_GN', {stock:{a:5}, lotes:{}, movementsMigrated:true});
    T.supplies = clone(S(db,'supplies').data);              // memoria local
    S(db,'supplies').data[1].price = 99;                     // otro dispositivo cambia B
    E.el('editSupplyId').value='a'; E.el('editSupplyName').value='A2'; E.el('editSupplyCode').value='C';
    E.el('editSupplyUnit').value='ud'; E.el('editSupplyCategory').value='X';
    db.log = [];
    T.saveEditSupply(); await tick();
    const d = S(db,'supplies').data;
    ok(d[0].name === 'A2', 'el cambio propio se guardó');
    ok(d[1].price === 99, 'el cambio del OTRO dispositivo NO se pisó');
    ok(!db.log.some(p => p.includes('center_')), 'no se reescribió ningún documento de stock');
    ok(E.toasts.some(t => t.includes('✓ Insumo actualizado')), 'avisa éxito recién después de guardar');
  }

  console.log('2) Cambiar un precio ya no puede borrar stock de otro dispositivo');
  { const E = makeEnv(), T = E.T, db = E.db;
    db.store.set('insumos_cima/supplies', {data:[{id:'a',name:'A',price:1}], suppliers:[]});
    db.store.set('insumos_cima/center_GN', {stock:{a:5}, lotes:{}, movementsMigrated:true});
    T.supplies = clone(S(db,'supplies').data); T.cs.GN.stock = {a:3};   // memoria vieja
    T._costosDetailId = 'a'; E.el('costosPriceInput').value = '150';
    T.confirmCostosPrice(); await tick();
    ok(S(db,'center_GN').stock.a === 5, 'stock del servidor intacto (5, no el 3 de memoria)');
    ok(S(db,'supplies').data[0].price === 150 && S(db,'supplies').data[0].priceHistory.length === 1, 'precio + historial guardados');
  }

  console.log('3) Sin conexión: avisa que NO se guardó y no cambia la memoria');
  { const E = makeEnv(), T = E.T, db = E.db;
    db.store.set('insumos_cima/supplies', {data:[{id:'a',name:'A'}], suppliers:[]});
    T.supplies = clone(S(db,'supplies').data); db.offline = true;
    E.el('supNombre').value = 'Prov1'; E.el('supplierEditId').value = '';
    T.saveSupplierModal(); await tick();
    ok(E.toasts.some(t => t.includes('NO se guardó')), 'mensaje claro de no guardado');
    ok(T.suppliers.length === 0, 'la memoria local no muestra un proveedor que no existe');
    ok(E.el('supplierModal')._open === true, 'el modal queda abierto para reintentar');
  }

  console.log('4) Catálogo inexistente en el servidor: nunca escribe uno desde cero');
  { const E = makeEnv(), T = E.T, db = E.db;
    T.supplies = [{id:'a',name:'A'}];
    T.updateMinStock('a','7'); await tick();
    ok(!db.store.has('insumos_cima/supplies'), 'no se creó un catálogo vacío/parcial');
    ok(E.toasts.some(t => t.includes('No se guardó')), 'avisa el error');
  }

  console.log('5) Doble toque en "Guardar" no duplica');
  { const E = makeEnv(), T = E.T, db = E.db;
    db.store.set('insumos_cima/supplies', {data:[{id:'a',name:'A'}], suppliers:[]});
    T.supplies = clone(S(db,'supplies').data);
    E.el('supNombre').value = 'Prov1'; E.el('supplierEditId').value = '';
    T.saveSupplierModal(); T.saveSupplierModal(); await tick();
    ok(S(db,'supplies').suppliers.length === 1, 'un solo proveedor creado');
  }

  console.log('6) Entregar un pedido: atómico e imposible de descontar dos veces');
  { const E = makeEnv(), T = E.T, db = E.db;
    db.store.set('insumos_cima/supplies', {data:[{id:'a',name:'A'}], suppliers:[]});
    db.store.set('insumos_cima/center_GN', {stock:{a:5}, lotes:{}, movementsMigrated:true});
    db.store.set('insumos_cima/solicitudes_log/items/sol1', {sector:'GN', items:[{id:'a',name:'A',cantidad:2}], leido:false});
    T.supplies = clone(S(db,'supplies').data);
    T.solicitudes = [{id:'sol1', sector:'GN', items:[{id:'a',name:'A',cantidad:2}], solicitante:'x'}];
    // 6a: falla la marca del pedido -> NADA se aplica
    db.rules = (op) => { if (op.path.includes('solicitudes_log')) throw Object.assign(new Error('denied'), {code:'permission-denied'}); };
    T.markSolicitudEntregado('sol1'); await tick();
    ok(S(db,'center_GN').stock.a === 5, 'si falla marcar el pedido, el stock NO se descuenta');
    db.rules = null;
    // 6b: éxito
    T.markSolicitudEntregado('sol1'); await tick();
    ok(S(db,'center_GN').stock.a === 3, 'stock descontado una vez (5→3)');
    ok(S(db,'solicitudes_log/items/sol1').entregado === true, 'pedido marcado entregado');
    // 6c: reintento / otro dispositivo
    T.markSolicitudEntregado('sol1'); await tick();
    ok(S(db,'center_GN').stock.a === 3, 'reintento NO descuenta otra vez');
    ok(E.toasts.some(t => t.includes('ya estaba entregado')), 'avisa que ya estaba entregado');
    // 6d: doble toque simultáneo en un pedido nuevo
    db.store.set('insumos_cima/solicitudes_log/items/sol2', {sector:'GN', items:[{id:'a',cantidad:1}], leido:false});
    T.solicitudes = [{id:'sol2', sector:'GN', items:[{id:'a',name:'A',cantidad:1}]}];
    T.markSolicitudEntregado('sol2'); T.markSolicitudEntregado('sol2'); await tick();
    ok(S(db,'center_GN').stock.a === 2, 'doble toque descuenta una sola vez (3→2)');
  }

  console.log('7) Traslado valida contra el stock real del servidor');
  { const E = makeEnv(), T = E.T, db = E.db;
    db.store.set('insumos_cima/center_GN', {stock:{a:1}, lotes:{}, movementsMigrated:true});
    db.store.set('insumos_cima/center_Sarmiento', {stock:{a:0}, lotes:{}, movementsMigrated:true});
    T.supplies = [{id:'a',name:'A',unit:'ud'}]; T.cs.GN.stock = {a:5};   // memoria vieja
    Object.assign(E.el('trasladoFrom'),{value:'GN'}); E.el('trasladoSupplySelect').value='a';
    E.el('trasladoQty').value='3'; E.el('trasladoDate').value='2026-10-02'; E.el('trasladoLoteSelect').value='fefo';
    T.saveTraslado(); await tick();
    ok(S(db,'center_GN').stock.a === 1 && S(db,'center_Sarmiento').stock.a === 0, 'no se trasladó: no queda stock negativo');
    ok(E.toasts.some(t => t.includes('Stock insuficiente')), 'avisa stock insuficiente');
    ok(E.el('trasladoModal')._open === true, 'el modal queda abierto para corregir');
  }

  console.log('8) Entrada con precio: si el movimiento falla, el precio tampoco se guarda');
  { const E = makeEnv(), T = E.T, db = E.db;
    db.store.set('insumos_cima/supplies', {data:[{id:'a',name:'A',price:10,unit:'ud'}], suppliers:[]});
    db.store.set('insumos_cima/center_GN', {stock:{a:5}, lotes:{}, movementsMigrated:true});
    T.supplies = clone(S(db,'supplies').data); T._movType = 'entrada';
    E.el('movSupplySelect').value='a'; E.el('movQty').value='2'; E.el('movDate').value='2026-10-02'; E.el('movUnitPrice').value='20';
    E.el('movPresTipo').value='Unitario';
    db.rules = (op) => { if (op.path.includes('center_GN')) throw Object.assign(new Error('x'), {code:'unavailable'}); };
    T.saveMovimiento(); await tick();
    ok(S(db,'supplies').data[0].price === 10, 'precio sin cambios (el movimiento falló)');
    db.rules = null;
    T.saveMovimiento(); await tick();
    ok(S(db,'center_GN').stock.a === 7, 'movimiento guardado');
    ok(S(db,'supplies').data[0].price === 20, 'precio guardado después del movimiento');
    T.saveMovimiento(); T.saveMovimiento(); await tick();
    ok(S(db,'center_GN').stock.a === 9, 'doble toque registra una sola entrada (7→9)');
  }

  console.log('9) Cierre mensual de Prácticas');
  { const E = makeEnv(), T = E.T, db = E.db;
    db.store.set('insumos_cima/practicas_mes', {'2026-08':{x:5,y:3,z:9}, '2026-09':{x:1}});
    T._pracMes = clone(S(db,'practicas_mes')); T._pracCierreMes = '2026-08';
    E.__inputs = null;
    vm.runInContext('globalThis.__inputs=[]', E);
    E.__inputs = [];
    T.savePracMes(true); await tick();
    ok(JSON.stringify(S(db,'practicas_mes')['2026-08']) === JSON.stringify({x:5,y:3,z:9}), 'sin la grilla en pantalla NO se toca nada');
    E.__inputs = [{dataset:{key:'x'}, value:'0'}, {dataset:{key:'y'}, value:'4'}];
    T.savePracMes(true); await tick();
    const m = S(db,'practicas_mes');
    ok(!('x' in m['2026-08']), 'una cantidad bajada a 0 se borra de verdad');
    ok(m['2026-08'].y === 4, 'cantidad editada guardada');
    ok(m['2026-08'].z === 9, 'estudio sin campo en pantalla se conserva');
    ok(m['2026-09'].x === 1, 'los otros meses no se tocan');
  }

  console.log('10) Importar precios: si falla, nada queda a medias en pantalla');
  { const E = makeEnv(), T = E.T, db = E.db;
    db.store.set('insumos_cima/supplies', {data:[{id:'a',name:'A',price:10}], suppliers:[]});
    T.supplies = clone(S(db,'supplies').data);
    T._piRows = [{status:'matched', targetId:'a', price:15}]; T._piSupId='__new__'; T._piNewSup='Nuevo Prov';
    db.offline = true;
    await T._piApply();
    ok(T.suppliers.length === 0 && T.supplies[0].price === 10, 'memoria intacta tras fallar');
    db.offline = false;
    await T._piApply();
    const d = S(db,'supplies');
    ok(d.data[0].price === 15 && d.suppliers.length === 1 && d.suppliers[0].name === 'Nuevo Prov', 'precio + proveedor nuevo guardados juntos');
  }

  console.log(`\n${pass} PASS · ${fail} FAIL`);
  process.exitCode = fail ? 1 : 0;
})().catch(e => { console.error('ERROR', e); process.exitCode = 1; });
