// Corre con TZ=America/Argentina/Buenos_Aires. Congela el reloj en distintos
// momentos y verifica la fecha que usa la app (código real extraído).
const vm=require('vm');const {DB,FieldValue,FieldPath}=require('./fakefs');const extract=require('./extract');
const [STOCK,PEDIDO]=process.argv.slice(2);
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  PASS ':'  FAIL ')+m);};
const RealDate=Date;
function frozenDate(iso){ const T=new RealDate(iso).getTime();
  class D extends RealDate{ constructor(...a){ if(a.length===0) super(T); else super(...a);} static now(){return T;} }
  return D; }
const casos=[['2026-11-30T22:30:00-03:00','2026-11-30','22:30 del 30/11'],['2026-11-30T23:59:00-03:00','2026-11-30','23:59 del 30/11'],
  ['2026-12-01T00:05:00-03:00','2026-12-01','00:05 del 01/12'],['2026-12-31T21:15:00-03:00','2026-12-31','21:15 del 31/12 (cambio de año)'],['2026-06-15T10:00:00-03:00','2026-06-15','10:00 de día']];
(async()=>{
  console.log('Zona horaria del proceso:',Intl.DateTimeFormat().resolvedOptions().timeZone);
  const ymdStock=extract(STOCK,['_ymdLocal']), ymdPed=extract(PEDIDO,['_ymdLocal']);
  for(const [iso,esperado,lbl] of casos){
    const c1={Date:frozenDate(iso),String};vm.createContext(c1);vm.runInContext(ymdStock+';globalThis.r=_ymdLocal();',c1);
    const c2={Date:frozenDate(iso),String};vm.createContext(c2);vm.runInContext(ymdPed+';globalThis.r=_ymdLocal();',c2);
    ok(c1.r===esperado&&c2.r===esperado,`${lbl}: Stock y Pedido dan ${c1.r} / ${c2.r} (esperado ${esperado})`);
  }
  // Entrega real de un pedido a las 22:30 del 30/11
  const code=extract(STOCK,['_ymdLocal','SOLICITUD_ABASTECIDA_DESDE','_stockCenterFor','markSolicitudEntregado','_lock','_unlock','_busy','_saveErrMsg','_centerKey','_txnBuildCenterData','_txnWriteCenterData','_movPush','_logClientError','_errSeen','_errSessionCount','SYS_DOC','_deviceId','_deviceLabel']);
  const db=new DB();
  db.store.set('insumos_cima/solicitudes_log/items/s1',{sector:'GN',leido:false});
  db.store.set('insumos_cima/center_GN',{stock:{a:5},lotes:{},movementsMigrated:true});
  const ctx={Date:frozenDate('2026-11-30T22:30:00-03:00'),console:{warn(){},log(){}},Object,Promise,JSON,Math,Set,Error,String,firebase:{firestore:{FieldValue,FieldPath}},
    toast(){},closePdfViewer(){},_auditLog(){},BRAND_THEMES:{},db};
  vm.createContext(ctx);
  vm.runInContext(`const DB_COL="insumos_cima";const APP_VERSION="t";let _db=db,supplies=[{id:"a",name:"A"}],cs={GN:{},Sarmiento:{}},currentUser={email:"t"},currentTab="x",
    solicitudes=[{id:"s1",sector:"GN",items:[{id:"a",cantidad:1}]}];${code};globalThis.go=markSolicitudEntregado;`,ctx);
  ctx.go('s1'); await new Promise(r=>setTimeout(r,30));
  const mv=db.store.get('insumos_cima/center_GN/movements/sol_s1_a');
  ok(mv&&mv.date==='2026-11-30'&&mv.time==='22:30','pedido entregado el 30/11 a las 22:30 queda registrado el 30/11 ('+(mv&&mv.date+' '+mv.time)+')');
  console.log(`\n${pass} PASS · ${fail} FAIL`);process.exitCode=fail?1:0;
})();
