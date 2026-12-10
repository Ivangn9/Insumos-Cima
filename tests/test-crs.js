const vm=require('vm');const {DB,FieldValue,FieldPath}=require('./fakefs');const extract=require('./extract');
const code=extract(process.argv[2],['SOLICITUD_ABASTECIDA_DESDE','_stockCenterFor','markSolicitudEntregado','_lock','_unlock','_busy','_saveErrMsg','_logClientError','_errSeen','_errSessionCount','SYS_DOC','_deviceId','_deviceLabel','_ymdLocal','_centerKey','_txnBuildCenterData','_txnWriteCenterData','_movPush','_ajusteMov']);
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  PASS ':'  FAIL ')+m);};
const db=new DB();
db.store.set('insumos_cima/solicitudes_log/items/c1',{sector:'CRS',leido:false});
db.store.set('insumos_cima/solicitudes_log/items/g1',{sector:'GN',leido:false});
db.store.set('insumos_cima/center_GN',{stock:{a:5},lotes:{},movementsMigrated:true});
db.store.set('insumos_cima/center_Sarmiento',{stock:{a:9},lotes:{a:[{id:'L1',numeroLote:'X1',fechaVenc:'2027-01-01',qty:9}]},movementsMigrated:true});
const toasts=[];
const ctx={console:{warn(){},log(){}},Object,Promise,JSON,Date,Math,Set,Error,String,firebase:{firestore:{FieldValue,FieldPath}},
  toast:m=>toasts.push(m),closePdfViewer(){},_auditLog(){},BRAND_THEMES:{Sarmiento:{nombre:'Pedernera-Sarmiento'}},db};
vm.createContext(ctx);
vm.runInContext(`const DB_COL="insumos_cima";let _db=db,supplies=[{id:"a",name:"A"}],cs={GN:{},Sarmiento:{}},currentUser={email:"t"},
  solicitudes=[{id:"c1",sector:"CRS",solicitante:"Ana",items:[{id:"a",cantidad:2}]},{id:"g1",sector:"GN",items:[{id:"a",cantidad:1}]}];
  ${code};globalThis.go=markSolicitudEntregado;`,ctx);
const tick=()=>new Promise(r=>setTimeout(r,20));
(async()=>{
  ctx.go('c1');await tick();
  const S=p=>db.store.get('insumos_cima/'+p);
  ok(S('center_Sarmiento').stock.a===7,'pedido de CRS descuenta de Pedernera-Sarmiento (9→7)');
  ok(S('center_GN').stock.a===5,'no toca GN');
  ok(S('center_Sarmiento').lotes.a[0].qty===7,'descuenta también del lote (FEFO)');
  const mv=S('center_Sarmiento/movements/sol_c1_a');
  ok(mv&&mv.note.startsWith('Pedido CRS · Ana')&&mv.lotesConsumidos[0].numeroLote==='X1','la salida dice "Pedido CRS" y registra el lote');
  ok(S('solicitudes_log/items/c1').entregado===true,'pedido marcado entregado');
  ok(toasts.some(t=>t.includes('Stock actualizado en Pedernera-Sarmiento')),'el aviso dice de qué sucursal salió');
  ctx.go('c1');await tick();
  ok(S('center_Sarmiento').stock.a===7,'entregarlo de nuevo no vuelve a descontar');
  ctx.go('g1');await tick();
  ok(S('center_GN').stock.a===4&&S('center_GN/movements/sol_g1_a').note.startsWith('Pedido · '),'los pedidos de GN siguen igual que antes');
  console.log(`\n${pass} PASS · ${fail} FAIL`);process.exitCode=fail?1:0;
})();
