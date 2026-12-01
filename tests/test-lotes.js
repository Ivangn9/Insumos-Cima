const vm = require('vm');
const { DB, FieldValue, FieldPath, clone } = require('./fakefs');
const extract = require('./extract');
const HTML = process.argv[2];
const code = extract(HTML, ['SUPPLIES_MAX_KB','_txnSupplies','HIST_COL','MIGR_DOC','_priceHist','_histKey','_mergeHist','_txnSupply','_saveErrMsg','_logClientError','_errSeen','_errSessionCount','SYS_DOC','_deviceId','_deviceLabel','_ymdLocal','_busy','_lock','_unlock','_txnErrorMsg',
  '_centerKey','_txnBuildCenterData','_txnWriteCenterData','_txnCenter','_txnTransfer','_movPush','_movDrop',
  '_cleanLote','_loteKey','_newLoteId','_loteLabel','_lotesEntrada','_lotesSalida','_revertLotesSalida','_pushPriceHistory','PRICE_HIST_MAX',
  'saveMovimiento','saveTraslado','_otherCenter','deleteMov','SOLICITUD_ABASTECIDA_DESDE','_stockCenterFor','markSolicitudEntregado','openEditLoteModal','saveEditLote','closeEditLoteModal',
  'getAllLotes','renderVencimientos','_invView','setInvView','_vencStyle','_invMatch','_renderInvLotes','renderInventario',
  'escHtml','escAttr','escJs','_impNorm','fmtDate','_daysLeft']);
let pass=0, fail=0; const ok=(c,m)=>{ c?pass++:fail++; console.log((c?'  PASS ':'  FAIL ')+m); };
const tick=()=>new Promise(r=>setTimeout(r,20));

function env(){
  const db=new DB(); const els={}; const toasts=[];
  const el=id=>els[id]||(els[id]={id,value:'',textContent:'',innerHTML:'',style:{},disabled:false,dataset:{},_open:true,children:[],
    classList:{add(c){if(c==='open')els[id]._open=true},remove(c){if(c==='open')els[id]._open=false},toggle(){}},
    appendChild(ch){this.children.push(ch);}});
  const ctx={console:{log(){},warn(){},error(){}},setTimeout,clearTimeout,JSON,Math,Date,Object,Array,Set,Map,Promise,Error,parseInt,parseFloat,String,Number,
    navigator:{},document:{getElementById:el,querySelectorAll:()=>[],createElement:()=>({style:{},innerHTML:'',appendChild(){},classList:{add(){},remove(){},toggle(){}}})},
    firebase:{firestore:{FieldValue,FieldPath}},toast:m=>toasts.push(m),_auditLog(){},renderCurrentTab(){},updateVencBadge(){},
    renderMovimientos(){},renderInventarioStub(){},closePdfViewer(){},openSupplyDetail(){},updateCenterStats(){},buildCatFilters(){},
    openConfirm:(t,m,cb)=>cb(),fmt:x=>String(x),buildDefaultSupplies:()=>[],BRAND_THEMES:{},CENTERS:['GN','Sarmiento'],
    currentUser:{email:'t@x'},currentTab:'inventario',getCategories:()=>['Desc','Med'],CAT_SVG:{},CAT_ICONS:{},CAT_COLORS:{},
    db,els,toasts,el};
  vm.createContext(ctx);
  vm.runInContext(`const DB_COL='insumos_cima';
    let _db=db, supplies=[], suppliers=[], cs={GN:{stock:{},movements:[],lotes:{}},Sarmiento:{stock:{},movements:[],lotes:{}}};
    let solicitudes=[], activeCenter='GN', _movType='entrada', _dataReady=true, _sdSupplyId=null, activeCat='Todos';
    let _editLote={center:null,supplyId:null,loteId:null};
    const curStock=()=>(activeCenter?cs[activeCenter].stock:{});
    ${code}
    globalThis.T={saveMovimiento,saveTraslado,deleteMov,markSolicitudEntregado,openEditLoteModal,saveEditLote,renderVencimientos,setInvView,renderInventario,_lotesEntrada,
      get cs(){return cs}, set supplies(v){supplies=v}, set solicitudes(v){solicitudes=v}, set _movType(v){_movType=v}, set activeCat(v){activeCat=v}};`,ctx);
  return ctx;
}
const S=(db,p)=>db.store.get('insumos_cima/'+p);
function seed(E){
  E.db.store.set('insumos_cima/supplies',{data:[{id:'a',name:'Guantes M',code:'G1',category:'Desc',unit:'par',active:true},{id:'b',name:'Contraste',code:'C1',category:'Med',unit:'fr',active:true}],suppliers:[]});
  E.db.store.set('insumos_cima/center_GN',{stock:{},lotes:{},movementsMigrated:true});
  E.db.store.set('insumos_cima/center_Sarmiento',{stock:{},lotes:{},movementsMigrated:true});
  E.T.supplies=clone(S(E.db,'supplies').data);
}
async function entrada(E,id,qty,venc,num){
  E.T._movType='entrada';
  E.el('movSupplySelect').value=id; E.el('movQty').value=String(qty); E.el('movDate').value='2026-11-13';
  E.el('movFechaVenc').value=venc||''; E.el('movNumeroLote').value=num||''; E.el('movPresTipo').value='Unitario';
  E.T.saveMovimiento(); await tick();
  Object.assign(E.T.cs.GN, {stock:clone(S(E.db,'center_GN').stock), lotes:clone(S(E.db,'center_GN').lotes)});
}

(async()=>{
  console.log('Carga de lotes con número');
  { const E=env(); seed(E);
    await entrada(E,'a',10,'2027-05-12','L23A0457');
    await entrada(E,'a',5,'2027-05-12','L99B');          // mismo vencimiento, otro número
    await entrada(E,'a',3,'2027-05-12',' l23a 0457 ');   // mismo lote escrito distinto
    const L=S(E.db,'center_GN').lotes.a;
    ok(L.length===2,'mismo vencimiento con distinto número = lotes separados');
    ok(L.find(l=>l.numeroLote==='L23A0457').qty===13,'mismo número (mayúsculas/espacios distintos) se suma al mismo lote');
    ok(new Set(L.map(l=>l.id)).size===2,'IDs de lote distintos');
    const movs=[...E.db.store.keys()].filter(k=>k.includes('center_GN/movements/')).map(k=>E.db.store.get(k));
    ok(movs.some(m=>m.numeroLote==='L23A0457'),'el movimiento de entrada guarda el número de lote');
    E.toasts.length=0; await entrada(E,'a',1,'','SOLO-NUMERO');
    ok(E.toasts.some(t=>t.includes('cargá también la fecha de vencimiento')),'número sin vencimiento: pide la fecha y no guarda');
  }
  console.log('Salidas, traslados y entregas registran el número');
  { const E=env(); seed(E);
    await entrada(E,'a',4,'2027-01-01','LA'); await entrada(E,'a',4,'2027-02-01','LB');
    E.T._movType='salida'; E.el('movQty').value='6'; E.el('movLoteSelect').value='fefo'; E.el('movFechaVenc').value='';
    E.T.saveMovimiento(); await tick();
    const sal=[...E.db.store.values()].find(m=>m.type==='salida');
    ok(sal&&sal.lotesConsumidos.map(c=>c.numeroLote+':'+c.qty).join()==='LA:4,LB:2','salida FEFO registra de qué números de lote salió');
    Object.assign(E.T.cs.GN,{stock:clone(S(E.db,'center_GN').stock),lotes:clone(S(E.db,'center_GN').lotes)});
    // traslado: agrego otro lote y traslado 3 (consume LB:2 + LC:1)
    await entrada(E,'a',5,'2027-03-01','LC');
    E.el('trasladoFrom').value='GN'; E.el('trasladoSupplySelect').value='a'; E.el('trasladoQty').value='3';
    E.el('trasladoDate').value='2026-11-13'; E.el('trasladoLoteSelect').value='fefo';
    E.T.saveTraslado(); await tick();
    const dest=S(E.db,'center_Sarmiento').lotes.a;
    ok(dest.map(l=>l.numeroLote+':'+l.qty).join()==='LB:2,LC:1','el número de lote viaja con el traslado');
    ok(new Set(dest.map(l=>l.id)).size===dest.length,'lotes creados en el mismo traslado tienen IDs distintos (bug viejo)');
  }
  console.log('Entrega de pedido y eliminar entrada');
  { const E=env(); seed(E);
    await entrada(E,'b',3,'2027-01-01','X1'); await entrada(E,'b',3,'2027-01-01','X2');
    E.db.store.set('insumos_cima/solicitudes_log/items/s1',{items:[],leido:false});
    E.T.solicitudes=[{id:'s1',sector:'GN',items:[{id:'b',name:'Contraste',cantidad:4}]}];
    E.T.markSolicitudEntregado('s1'); await tick();
    const mv=E.db.store.get('insumos_cima/center_GN/movements/sol_s1_b');
    ok(mv&&mv.lotesConsumidos.map(c=>c.numeroLote+':'+c.qty).join()==='X1:3,X2:1','entrega de pedido registra los números de lote');
  }
  { const E=env(); seed(E);
    await entrada(E,'a',5,'2027-01-01','K1'); await entrada(E,'a',7,'2027-01-01','K2');
    const movK2=[...E.db.store.entries()].find(([k,m])=>k.includes('/movements/')&&m.numeroLote==='K2');
    E.T.cs.GN.movements=[movK2[1]];
    E.T.deleteMov(movK2[1].id); await tick();
    const L=S(E.db,'center_GN').lotes.a;
    ok(L.length===1&&L[0].numeroLote==='K1'&&L[0].qty===5,'eliminar una entrada revierte SU lote (no el otro con igual vencimiento)');
  }
  console.log('Editar lote');
  { const E=env(); seed(E);
    await entrada(E,'a',5,'2027-01-01','');
    const lote=S(E.db,'center_GN').lotes.a[0];
    E.T.openEditLoteModal('GN','a',lote.id);
    E.el('editLoteNumero').value='  nuevo-77 '; E.T.saveEditLote(); await tick();
    ok(S(E.db,'center_GN').lotes.a[0].numeroLote==='nuevo-77','se puede agregar el número a un lote existente');
    Object.assign(E.T.cs.GN,{lotes:clone(S(E.db,'center_GN').lotes)});
    E.T.openEditLoteModal('GN','a',lote.id); E.el('editLoteNumero').value=''; E.T.saveEditLote(); await tick();
    ok(!('numeroLote' in S(E.db,'center_GN').lotes.a[0]),'y también quitarlo');
  }
  console.log('Vencimientos: buscador');
  { const E=env(); seed(E);
    await entrada(E,'a',5,'2027-01-01','L23A0457'); await entrada(E,'b',2,'2027-02-01','ZZ9');
    E.el('vencCenterFilter').value='ambos';
    E.el('vencSearch').value='l23 a04'; E.T.renderVencimientos();
    let h=E.el('vencContainer').innerHTML;
    ok(h.includes('L23A0457')&&!h.includes('Contraste'),'busca por número de lote (ignora mayúsculas y espacios)');
    E.el('vencSearch').value='contraste'; E.T.renderVencimientos(); h=E.el('vencContainer').innerHTML;
    ok(h.includes('Contraste')&&h.includes('ZZ9'),'busca por nombre del insumo');
    E.el('vencSearch').value='nada'; E.T.renderVencimientos();
    ok(E.el('vencContainer').innerHTML.includes('Ningún lote coincide'),'sin coincidencias: mensaje claro');
  }
  console.log('Inventario: vista por lote y vencimiento');
  { const E=env(); seed(E);
    await entrada(E,'a',5,'2027-06-01','LB'); await entrada(E,'a',4,'2026-12-01','LA'); await entrada(E,'b',3,'','');
    E.T.cs.GN.stock=clone(S(E.db,'center_GN').stock);
    E.T.setInvView('lotes');
    let h=E.el('invContainer').innerHTML;
    ok(h.indexOf('Lote LA')>-1&&h.indexOf('Lote LA')<h.indexOf('Lote LB'),'una fila por lote, ordenadas por vencimiento');
    ok(h.includes('Sin lote registrado')&&h.includes('Contraste'),'el stock sin lote aparece aparte (no se pierde nada)');
    E.el('invSearch').value='lb'; E.T.renderInventario(); h=E.el('invContainer').innerHTML;
    ok(h.includes('Lote LB')&&!h.includes('Lote LA')&&!h.includes('Contraste'),'buscador por número de lote');
    E.el('invSearch').value=''; E.T.activeCat='Med'; E.T.renderInventario(); h=E.el('invContainer').innerHTML;
    ok(!h.includes('Guantes')&&h.includes('Contraste'),'respeta el filtro de categoría');
    E.T.activeCat='Todos'; E.el('invSearch').value='zzz'; E.T.renderInventario();
    ok(E.el('invContainer').innerHTML.includes('Ningún lote ni insumo coincide'),'sin coincidencias: mensaje claro');
  }
  console.log(`\n${pass} PASS · ${fail} FAIL`); process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exitCode=1;});
