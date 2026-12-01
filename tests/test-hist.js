// Historial de precios en documentos propios: migración, guardado, concurrencia
// y compatibilidad con versiones viejas (código real + Firestore simulado).
const vm=require('vm');const {DB,FieldValue,FieldPath,clone}=require('./fakefs');const extract=require('./extract');
const HTML=process.argv[2];
const code=extract(HTML,['SUPPLIES_MAX_KB','PRICE_HIST_MAX','HIST_COL','MIGR_DOC','_histMigrated','_priceHist','_unsubHist','_histKey','_mergeHist','_attachHist',
  '_rerenderPriceViews','_txnSupplies','_txnSupply','_saveErrMsg','_logClientError','_errSeen','_errSessionCount','SYS_DOC','_deviceId','_deviceLabel','_pushPriceHistory',
  '_migrateHistorialPrecios','confirmCostosPrice','_findPriceHistIdx','deleteCostosHist','_piApply','_takeSnapshot','_centerForBackup','_ymdLocal','fmtDate']);
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  PASS ':'  FAIL ')+m);};
const tick=()=>new Promise(r=>setTimeout(r,30));
function env(){
  const db=new DB();const toasts=[];const els={};
  const el=id=>els[id]||(els[id]={value:'',disabled:false,textContent:'',innerHTML:'',classList:{add(){},remove(){}}});
  let backups=0;
  const ctx={console:{log(){},warn(){},error(){}},JSON,Math,Date,Object,Array,Set,Map,Promise,Error,String,Number,parseFloat,parseInt,
    firebase:{firestore:{FieldValue,FieldPath}},toast:m=>toasts.push(m),document:{getElementById:el},
    _auditLog(){},openSystemStatus(){},renderCostos(){},openCostosDetail(){},renderSuppliersList(){},renderGestion(){},renderContable(){},closePriceImport(){},_updateBackupStatusBar(){},
    buildDefaultSupplies:()=>[],fmt:x=>String(x),_impNorm:s=>String(s||'').toLowerCase(),openConfirm:(t,m,cb)=>cb(),
    _functions:{httpsCallable:()=>async()=>{backups++;return {data:{ok:true}};}},db,toasts,el,get backups(){return backups;}};
  vm.createContext(ctx);
  vm.runInContext(`const DB_COL="insumos_cima";const APP_VERSION="6.14";const BACKUP_COL="cima_backups";let _db=db,supplies=[],suppliers=[],cs={GN:{stock:{}},Sarmiento:{stock:{}}},currentUser={email:"admin@x"},
    currentTab="gestion",isAdmin=true,_costosDetailId=null,_dataReady=true,_lastSnapshotDate=null,_pracConfig=null,_pracMes={},_loadedFlags={supplies:true},_piRows=[],_piSupId='',_piNewSup='',_piFileName='lista.xlsx';
    ${code}
    globalThis.T={_txnSupplies,_migrateHistorialPrecios,confirmCostosPrice,deleteCostosHist,_piApply,_takeSnapshot,_attachHist,_pushPriceHistory,
      get supplies(){return supplies},set supplies(v){supplies=v},set migrated(v){_histMigrated=v},get migrated(){return _histMigrated},
      set priceHist(v){_priceHist=v},get priceHist(){return _priceHist},set costosId(v){_costosDetailId=v},
      set piRows(v){_piRows=v},set piSup(v){_piSupId=v}};`,ctx);
  return ctx;
}
const S=(db,p)=>db.store.get('insumos_cima/'+p);
const h=(p,d,o)=>({price:p,date:d,origin:o||'manual',ts:d+'T12:00:00.000Z'});
(async()=>{
  console.log('Migración');
  { const E=env(),db=E.db,T=E.T;
    db.store.set('insumos_cima/supplies',{data:[{id:'a',name:'A',price:30,priceHistory:[h(30,'2026-11-03'),h(20,'2026-10-01')]},{id:'b',name:'B',price:5,priceHistory:[h(5,'2026-09-09')]},{id:'c',name:'C',price:0}],suppliers:[{id:'p1',name:'Prov'}],otroCampo:'se conserva'});
    await T._migrateHistorialPrecios(); await tick();
    ok(E.backups===1,'hace un respaldo completo ANTES de migrar');
    ok(JSON.stringify(S(db,'supplies/historial/a').entries)===JSON.stringify([h(30,'2026-11-03'),h(20,'2026-10-01')]),'historial de A en su documento, mismo orden');
    ok(S(db,'supplies/historial/b').entries.length===1&&!db.store.has('insumos_cima/supplies/historial/c'),'B migrado; C (sin historial) no genera documento');
    const cat=S(db,'supplies');
    ok(cat.data.every(x=>!('priceHistory' in x))&&cat.data[0].price===30&&cat.suppliers.length===1&&cat.otroCampo==='se conserva','catálogo sin historial, resto intacto');
    ok(S(db,'sistema/estado/migraciones').historialPrecios===true&&S(db,'sistema/estado/migraciones').registros===3,'marca de migración (3 precios)');
    ok(E.toasts.some(t=>t.includes('migrado y verificado: 3 precios de 2 insumos')),'verifica y avisa');
    E.toasts.length=0; await T._migrateHistorialPrecios(); await tick();
    ok(E.toasts.some(t=>t.includes('ya estaba migrado'))&&E.backups===2,'correrla de nuevo no cambia nada');
  }
  { const E=env(),db=E.db,T=E.T;
    db.store.set('insumos_cima/supplies',{data:[{id:'a',name:'A',priceHistory:[h(1,'2026-01-01')]}],suppliers:[]});
    E._functions.httpsCallable=()=>async()=>{throw Object.assign(new Error('respaldo caído'),{code:'internal'});};
    await T._migrateHistorialPrecios(); await tick();
    ok(!db.store.has('insumos_cima/supplies/historial/a')&&S(db,'supplies').data[0].priceHistory.length===1,'si el respaldo falla, NO migra nada');
  }
  { const E=env(),db=E.db,T=E.T;
    db.store.set('insumos_cima/supplies',{data:Array.from({length:3},(_,i)=>({id:'s'+i,name:'S'+i,priceHistory:[h(i,'2026-01-0'+(i+1))]})),suppliers:[]});
    db.rules=(op)=>{ if(op.path.endsWith('historial/s2')) throw Object.assign(new Error('denied'),{code:'permission-denied'}); };
    await T._migrateHistorialPrecios(); await tick();
    ok(!db.store.has('insumos_cima/supplies/historial/s0')&&S(db,'supplies').data[0].priceHistory&&!db.store.has('insumos_cima/sistema/estado/migraciones'),'si una escritura falla, la transacción no deja NADA a medias');
  }
  console.log('Guardado con historial migrado');
  { const E=env(),db=E.db,T=E.T;
    db.store.set('insumos_cima/supplies',{data:[{id:'a',name:'A',price:30},{id:'b',name:'B',price:5}],suppliers:[]});
    db.store.set('insumos_cima/supplies/historial/a',{entries:[h(30,'2026-11-03'),h(20,'2026-10-01')]});
    db.store.set('insumos_cima/sistema/estado/migraciones',{historialPrecios:true});
    T.migrated=true; T.priceHist={a:[h(30,'2026-11-03'),h(20,'2026-10-01')]};
    T.supplies=clone(S(db,'supplies').data); T._attachHist(T.supplies);
    ok(T.supplies[0].priceHistory.length===2,'en memoria cada insumo tiene su historial (Costos/reportes sin cambios)');
    // Otro dispositivo agregó un precio a A después de que este cargó
    db.store.get('insumos_cima/supplies/historial/a').entries.unshift(h(35,'2026-11-20','entrada'));
    T.costosId='a'; E.el('costosPriceInput').value='40';
    T.confirmCostosPrice(); await tick();
    const ea=S(db,'supplies/historial/a').entries;
    ok(ea[0].price===40&&ea.some(x=>x.price===35)&&ea.length===4,'agrega el precio nuevo SIN pisar el del otro dispositivo (lee el historial fresco)');
    ok(!S(db,'supplies').data.some(x=>'priceHistory' in x)&&S(db,'supplies').data[0].price===40,'el catálogo sigue sin historial y con el precio nuevo');
    ok(T.supplies[0].priceHistory.length===4,'la memoria queda al día');
    // Borrar un registro
    T.deleteCostosHist(1); await tick();
    ok(S(db,'supplies/historial/a').entries.length===3,'borrar un registro del historial funciona');
    // Insumo sin documento todavía
    T.costosId='b'; E.el('costosPriceInput').value='6'; T.confirmCostosPrice(); await tick();
    ok(S(db,'supplies/historial/b').entries.length===1,'insumo sin historial previo: se crea su documento');
  }
  console.log('Compatibilidad con una versión vieja');
  { const E=env(),db=E.db,T=E.T;
    db.store.set('insumos_cima/supplies/historial/a',{entries:[h(20,'2026-10-01')]});
    db.store.set('insumos_cima/sistema/estado/migraciones',{historialPrecios:true});
    // La versión vieja (6.13) reescribe el catálogo entero con un precio "embebido"
    db.store.set('insumos_cima/supplies',{data:[{id:'a',name:'A',price:25,priceHistory:[h(25,'2026-11-25','entrada')]}],suppliers:[]});
    T.migrated=true; T.priceHist={a:[h(20,'2026-10-01')]};
    T.supplies=clone(S(db,'supplies').data); T._attachHist(T.supplies);
    ok(T.supplies[0].priceHistory.map(x=>x.price).join()==='25,20','se muestran unidos: el precio de la versión vieja + el historial');
    await T._txnSupplies(d=>{ d.supplies[0].name='A2'; }); await tick();
    ok(S(db,'supplies/historial/a').entries.map(x=>x.price).join()==='25,20'&&!('priceHistory' in S(db,'supplies').data[0]),'el siguiente guardado lo pasa a su documento y limpia el catálogo');
    ok(S(db,'sistema/estado/migraciones').historialPrecios===true,'la marca de migración no depende del catálogo');
  }
  console.log('Importación de precios y respaldo rápido');
  { const E=env(),db=E.db,T=E.T;
    db.store.set('insumos_cima/supplies',{data:[{id:'a',name:'A',price:10},{id:'b',name:'B',price:10}],suppliers:[]});
    db.store.set('insumos_cima/sistema/estado/migraciones',{historialPrecios:true});
    T.migrated=true; T.priceHist={}; T.supplies=clone(S(db,'supplies').data); T._attachHist(T.supplies);
    T.piRows=[{status:'matched',targetId:'a',price:12},{status:'matched',targetId:'b',price:13}];
    await T._piApply(); await tick();
    ok(S(db,'supplies/historial/a').entries[0].price===12&&S(db,'supplies/historial/b').entries[0].price===13&&!S(db,'supplies').data.some(x=>'priceHistory' in x),'importar precios crea el historial de cada insumo en su documento');
    await T._takeSnapshot('2026-12-01');
    const bk=db.store.get('cima_backups/2026-12-01');
    ok(bk&&bk.supplies.length===2&&bk.supplies.every(x=>!('priceHistory' in x)),'el respaldo rápido ya no copia el historial');
  }
  console.log('Sin migrar (todo igual que antes)');
  { const E=env(),db=E.db,T=E.T;
    db.store.set('insumos_cima/supplies',{data:[{id:'a',name:'A',price:10,priceHistory:[h(10,'2026-01-01')]}],suppliers:[]});
    T.supplies=clone(S(db,'supplies').data); T.costosId='a'; E.el('costosPriceInput').value='11';
    T.confirmCostosPrice(); await tick();
    ok(S(db,'supplies').data[0].priceHistory.length===2&&!db.store.has('insumos_cima/supplies/historial/a'),'antes de migrar, el historial sigue en el catálogo como siempre');
  }
  console.log(`\n${pass} PASS · ${fail} FAIL`);process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exit(1);});
