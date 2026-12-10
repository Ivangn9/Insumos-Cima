// Ajustes de stock (V6.19): todo cambio de stock que no es compra, consumo ni
// traslado queda como movimiento "Ajuste" (ajuste manual en la ficha, lote
// eliminado, faltante al entregar un pedido), y los ajustes viejos de la
// auditoría se pueden registrar después sin tocar el stock ni duplicar.
const vm=require('vm');const {DB,FieldValue,FieldPath}=require('./fakefs');const extract=require('./extract');
const code=extract(process.argv[2],['saveSupply','deleteEditLote','markSolicitudEntregado','SOLICITUD_ABASTECIDA_DESDE','_stockCenterFor',
  '_ajusteMov','_txnCenter','_txnBuildCenterData','_txnWriteCenterData','_movPush','_centerKey','_ymdLocal','_lock','_unlock','_busy',
  '_saveErrMsg','_txnErrorMsg','_logClientError','_errSeen','_errSessionCount','SYS_DOC','_deviceId','_deviceLabel','fmtDate',
  '_ajNorm','_ajPendientes','_ajPend','_registrarAjustesPendientes']);
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  PASS ':'  FAIL ')+m);};
const db=new DB();
const S=p=>db.store.get('insumos_cima/'+p);
db.store.set('insumos_cima/center_GN',{stock:{a:9,b:4},lotes:{b:[{id:'L1',numeroLote:'X9',fechaVenc:'2027-03-01',qty:4}]},movementsMigrated:true});
db.store.set('insumos_cima/center_Sarmiento',{stock:{a:2},lotes:{},movements:[]}); // sucursal sin migrar (movimientos en el doc)
db.store.set('insumos_cima/solicitudes_log/items/p1',{sector:'GN',leido:false});
const toasts=[], audits=[], vals={addName:'Accesorio para colon',addCode:'',addCategory:'Varios',addUnit:'UND',addPrice:'100',addMinStock:'0',addInitStock:'5'};
let backups=0;
const elx=id=>({value:vals[id]??'',classList:{add(){},remove(){}},style:{},textContent:'',disabled:false});
const ctx={console:{warn(){},log(){},error(){}},Object,Promise,JSON,Date,Math,Set,Map,Error,String,Number,Array,isFinite,parseInt,parseFloat,
  firebase:{firestore:{FieldValue,FieldPath}},db,toast:m=>toasts.push(m),closePdfViewer(){},
  _auditLog:(a,d,b,af)=>audits.push({a,d,b,af}),BRAND_THEMES:{Sarmiento:{nombre:'Pedernera-Sarmiento'}},
  document:{getElementById:elx},openConfirm:(t,m,cb)=>cb(),renderGestion(){},renderInventario(){},renderCurrentTab(){},updateCenterStats(){},
  closeEditLoteModal(){},renderVencimientos(){},openSupplyDetail(){},openSystemStatus(){},
  _functions:{httpsCallable:()=>async()=>{backups++;return {data:{}};}}};
vm.createContext(ctx);
vm.runInContext(`const DB_COL="insumos_cima",CENTERS=["GN","Sarmiento"];let _db=db,currentUser={email:"ana@cima.com"},isAdmin=true,_dataReady=true,
  currentTab="",_sdSupplyId=null,_editId=null,_editLote=null,activeCenter="GN",_addPresentacion="unitario",_addFmts=new Set();
  let supplies=[{id:"a",name:"Accesorio para colon",unit:"UND",price:100,active:true},{id:"b",name:"Gasa",unit:"UND",price:5,active:true}];
  let cs={GN:{stock:{a:9,b:4},lotes:{b:[{id:"L1",numeroLote:"X9",fechaVenc:"2027-03-01",qty:4}]},movements:[]},Sarmiento:{stock:{a:2},lotes:{},movements:[]}};
  let solicitudes=[{id:"p1",sector:"GN",solicitante:"Ana",items:[{id:"a",cantidad:12},{id:"b",cantidad:1}]}];
  function _txnSupplies(fn){ return Promise.resolve(); } function _txnSupply(){ return {}; }
  ${code};
  globalThis.T={saveSupply,deleteEditLote,markSolicitudEntregado,_ajPendientes,_registrarAjustesPendientes,
    edit(id,center){_editId=id;activeCenter=center;}, lote(o){_editLote=o;}, setPend(p){_ajPend=p;}, cs:()=>cs};`,ctx);
const tick=()=>new Promise(r=>setTimeout(r,30));
const movsOf=c=>c==='GN'?[...db.store.entries()].filter(([k])=>k.startsWith('insumos_cima/center_GN/movements/')).map(([,v])=>v):S('center_Sarmiento').movements;
(async()=>{
  console.log('Ajuste manual en la ficha del insumo');
  ctx.T.edit('a','GN'); ctx.T.saveSupply(); await tick();
  ok(S('center_GN').stock.a===5,'el stock queda en el número cargado (9 → 5)');
  let aj=movsOf('GN').find(m=>m.ajuste);
  ok(aj&&aj.type==='salida'&&aj.qty===4&&aj.supplyId==='a'&&aj.note==='Ajuste manual de stock (de 9 a 5)'&&aj.user==='ana@cima.com','queda un movimiento "Ajuste" de −4 con nota y usuario');
  const au=audits.find(x=>x.a==='stock_adjust');
  ok(au&&au.af.movId===aj.id,'la auditoría lleva el id del movimiento (no se vuelve a registrar después)');
  vals.addInitStock='7'; ctx.T.edit('a','Sarmiento'); ctx.T.saveSupply(); await tick();
  const ajS=movsOf('Sarmiento').find(m=>m.ajuste);
  ok(S('center_Sarmiento').stock.a===7&&ajS&&ajS.type==='entrada'&&ajS.qty===5,'sucursal sin migrar: ajuste +5 dentro del propio documento');
  ok(ctx.T.cs().Sarmiento.movements.some(m=>m.id===ajS.id),'la memoria local ve el movimiento nuevo');
  const nAj=movsOf('GN').filter(m=>m.ajuste).length;
  vals.addInitStock='5'; ctx.T.edit('a','GN'); ctx.T.cs().GN.stock.a=5; ctx.T.saveSupply(); await tick();
  ok(movsOf('GN').filter(m=>m.ajuste).length===nAj,'sin cambio de stock no hay ajuste');

  console.log('Borrar un lote');
  ctx.T.lote({center:'GN',supplyId:'b',loteId:'L1'}); ctx.T.deleteEditLote(); await tick();
  const ajL=movsOf('GN').find(m=>m.ajuste&&m.supplyId==='b');
  ok(S('center_GN').stock.b===0&&!S('center_GN').lotes.b,'el lote y su stock se van (4 → 0)');
  ok(ajL&&ajL.type==='salida'&&ajL.qty===4&&ajL.note.startsWith('Lote eliminado X9 (vence 01/03/2027'),'queda un "Ajuste" de −4 con el lote y su vencimiento');
  ok(audits.find(x=>x.a==='lote_delete').af.movId===ajL.id,'la auditoría lleva el id del movimiento');

  console.log('Pedido entregado con más de lo que figura en stock');
  ctx.T.markSolicitudEntregado('p1',{a:12,b:1}); await tick();
  const sal=S('center_GN/movements/sol_p1_a'), ajP=S('center_GN/movements/sol_p1_a_aj'), ajB=S('center_GN/movements/sol_p1_b_aj');
  ok(sal&&sal.type==='salida'&&sal.qty===12,'la salida registra lo entregado (12)');
  ok(ajP&&ajP.ajuste&&ajP.type==='entrada'&&ajP.qty===7&&ajP.note.includes('había 5, se entregaron 12'),'ajuste +7 por la diferencia (había 5)');
  ok(ajB&&ajB.qty===1,'mismo caso con stock 0 (Gasa): ajuste +1');
  ok(S('center_GN').stock.a===0,'stock 0: 5 + 7 − 12, la cuenta cierra');
  ok(toasts.some(t=>t.includes('Faltaba stock: se registró un ajuste (Accesorio para colon +7, Gasa +1)')),'el aviso lo dice');
  const nMov=movsOf('GN').length;
  ctx.T.markSolicitudEntregado('p1',{a:12,b:1}); await tick();
  ok(movsOf('GN').length===nMov,'entregarlo de nuevo no duplica nada');

  console.log('Ajustes viejos de la auditoría');
  const sup=[{id:'a',name:'Accesorio para colon',active:true},{id:'g1',name:'Guantes',active:false},{id:'g2',name:'Guantes',active:true},
    {id:'d1',name:'Dup',active:true},{id:'d2',name:'Dup',active:true}];
  const E=[
    {id:'e1',action:'stock_adjust',description:'Ajuste manual de stock: "Accesorio colon" 3 → 10 en GN',before:{stock:3},after:{stock:10},ts:'2026-10-05T13:00:00.000Z',user:'ana@cima.com'},
    {id:'r1',action:'supply_edit',description:'Insumo editado: "Accesorio para colon"',before:{name:'Accesorio colon'},after:{name:'Accesorio para colon'},ts:'2026-11-01T12:00:00.000Z'},
    {id:'e2',action:'lote_delete',description:'Lote eliminado: Guantes (Sarmiento) · 01/02/2027 · 6u',before:{id:'L',fechaVenc:'2027-02-01',qty:6},ts:'2026-11-20T02:30:00.000Z',user:'bob@cima.com'},
    {id:'e3',action:'stock_adjust',description:'Ajuste manual de stock: "Accesorio para colon" 10 → 9 en GN',before:{stock:10},after:{stock:9,movId:'aj_x'},ts:'2026-12-01T12:00:00.000Z'},
    {id:'e4',action:'stock_adjust',description:'Ajuste manual de stock: "Dup" 1 → 2 en GN',before:{stock:1},after:{stock:2},ts:'2026-11-02T12:00:00.000Z'},
    {id:'e5',action:'stock_adjust',description:'Ajuste manual de stock: "Accesorio para colon" 4 → 4 en GN',before:{stock:4},after:{stock:4},ts:'2026-11-03T12:00:00.000Z'},
    {id:'e6',action:'stock_adjust',description:'Ajuste manual de stock: "Accesorio para colon" 1 → 2 en GN',before:{stock:1},after:{stock:2},ts:'2026-11-04T12:00:00.000Z'}];
  const r=ctx.T._ajPendientes(E,sup,new Set(['aj_aud_e6']));
  const p1=r.pend.find(m=>m.desdeAuditoria==='e1'), p2=r.pend.find(m=>m.desdeAuditoria==='e2');
  ok(p1&&p1.supplyId==='a'&&p1.type==='entrada'&&p1.qty===7&&p1.date==='2026-10-05'&&p1.ajuste&&p1.id==='aj_aud_e1','sigue el cambio de nombre posterior ("Accesorio colon" → "Accesorio para colon"): +7 el 05/10');
  ok(p2&&p2.supplyId==='g2'&&p2.type==='salida'&&p2.qty===6&&p2._center==='Sarmiento'&&p2.date==='2026-11-19'&&p2.time==='23:30','lote eliminado: −6, fecha en hora argentina (02:30 UTC = 19/11 23:30), nombre repetido → el activo');
  ok(!r.pend.some(m=>m.desdeAuditoria==='e3'),'los de V6.19 (con movId) no se vuelven a registrar');
  ok(!r.pend.some(m=>m.desdeAuditoria==='e5'),'sin diferencia, no hay ajuste');
  ok(!r.pend.some(m=>m.desdeAuditoria==='e6'),'el que ya está registrado no se repite');
  ok(r.sinInsumo.length===1&&r.sinInsumo[0].name==='Dup','nombre ambiguo (dos activos iguales): no se registra, se informa');
  ok(r.pend.length===2&&r.total===4,'2 para registrar de 4 ajustes con diferencia');

  console.log('Registrar los pendientes: solo agrega movimientos');
  const antesGN=JSON.stringify(S('center_GN').stock), antesS=JSON.stringify(S('center_Sarmiento').stock);
  ctx.T.setPend(r.pend); await ctx.T._registrarAjustesPendientes(); await tick();
  ok(backups===1,'antes hace un respaldo completo del servidor');
  ok(JSON.stringify(S('center_GN').stock)===antesGN&&JSON.stringify(S('center_Sarmiento').stock)===antesS,'el stock NO cambia');
  const g=S('center_GN/movements/aj_aud_e1'), sm=S('center_Sarmiento').movements.find(m=>m.id==='aj_aud_e2');
  ok(g&&g.qty===7&&g.date==='2026-10-05'&&g.note.includes('registrado desde la auditoría')&&!('_center' in g)&&!('_origen' in g),'GN (migrada): movimiento con su fecha original, sin campos internos');
  ok(sm&&sm.qty===6&&sm.type==='salida','Sarmiento (sin migrar): dentro del documento');
  const n2=S('center_Sarmiento').movements.length;
  ctx.T.setPend(r.pend); await ctx.T._registrarAjustesPendientes(); await tick();
  ok(S('center_Sarmiento').movements.length===n2,'repetirlo no duplica');
  ok(audits.some(x=>x.a==='ajustes_registrados'),'queda en la auditoría');
  console.log('Auditoría: nunca corta al que la llama');
  const sent=[];
  const actx={console:{warn(){}},JSON,Date,Object,
    _db:{collection:()=>({add(o){ const hasUndef=v=>v===undefined||(v&&typeof v==='object'&&Object.values(v).some(hasUndef));
      if(hasUndef(o)) throw new Error('Unsupported field value: undefined'); sent.push(o); return Promise.resolve(); }})},currentUser:{email:'ana@cima.com'}};
  vm.createContext(actx);
  vm.runInContext('const AUDIT_COL="cima_audit";'+extract(process.argv[2],['_auditLog'])+';globalThis.A=_auditLog;',actx);
  let lanzo=false; try{ actx.A('supply_edit','Insumo editado',{name:'X',minStock:undefined,presentacion:undefined},{name:'Y'}); }catch(e){ lanzo=true; }
  ok(!lanzo&&sent.length===1&&!('minStock' in sent[0].before)&&sent[0].before.name==='X','un campo vacío (insumo sin stock mínimo) ya no hace fallar el guardado: se omite');
  actx._db.collection=()=>({add(){ throw new Error('sin conexión'); }});
  lanzo=false; try{ actx.A('x','y'); }catch(e){ lanzo=true; }
  ok(!lanzo,'cualquier otro error de la auditoría tampoco sale hacia afuera');
  console.log(`\n${pass} PASS · ${fail} FAIL`);process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exitCode=1;});
