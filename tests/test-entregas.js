const vm = require('vm');
const { DB, FieldValue, FieldPath, clone } = require('./fakefs');
const extract = require('./extract');
const code = extract(process.argv[2], ['makeEntregaId','_entregasItemsCol','_entregasPdfsCol','loadEntregasHistorial',
  'saveNuevaEntrega','deleteEntrega','updateHomeStatsEntregas','openEntregaPdf','_saveErrMsg','_logClientError','_errSeen','_errSessionCount','SYS_DOC','_deviceId','_deviceLabel','_ymdLocal','escHtml','escAttr','escJs']);
let pass=0, fail=0; const ok=(c,m)=>{ c?pass++:fail++; console.log((c?'  PASS ':'  FAIL ')+m); };
(async()=>{
  const db=new DB(); const els={}; const toasts=[];
  const el=id=>els[id]||(els[id]={value:'',textContent:'',innerHTML:'',disabled:false,style:{},classList:{add(){},remove(){}}});
  const ctx={console:{log(){},warn(){},error(){}},JSON,Math,Date,Object,Array,Promise,Error,String,
    document:{getElementById:el,body:{style:{}}},firebase:{firestore:{FieldValue,FieldPath}},toast:m=>toasts.push(m),
    openConfirm:(t,m,cb)=>cb(),renderEntregasHistorial(){},formatFecha:x=>x,db,el};
  vm.createContext(ctx);
  vm.runInContext(`const DB_COL='insumos_cima'; let _db=db, currentUser={email:'t@x'}, entregasActiveEquipo={id:'eq1'},
    _entregasHistorial=[], _nuevaEntregaPdfBase64=null, _nuevaEntregaPdfNombre=null; ${code}
    globalThis.T={saveNuevaEntrega,loadEntregasHistorial,deleteEntrega,updateHomeStatsEntregas,openEntregaPdf,
      get hist(){return _entregasHistorial}, setPdf(b,n){_nuevaEntregaPdfBase64=b;_nuevaEntregaPdfNombre=n;}};`,ctx);
  const T=ctx.T;
  db.store.set('insumos_cima/entregas',{eq1:[{id:'old1',fecha:'2026-01-01',creadoAt:'2026-01-01',pdfBase64:'data:old'}], eq2:[{id:'old2'}]});
  const legacyBefore=JSON.stringify(db.store.get('insumos_cima/entregas'));
  el('nuevaEntregaFecha').value='2026-10-02'; el('nuevaEntregaLic').value='Lic X';
  T.setPdf('data:application/pdf;base64,'+'A'.repeat(500000),'doc.pdf');
  await T.saveNuevaEntrega();
  const items=[...db.store.keys()].filter(k=>k.startsWith('insumos_cima/entregas/items/'));
  const pdfs=[...db.store.keys()].filter(k=>k.startsWith('insumos_cima/entregas/pdfs/'));
  ok(items.length===1&&pdfs.length===1,'entrega y PDF en documentos propios');
  ok(!('pdfBase64' in db.store.get(items[0])),'el documento de la entrega no lleva el PDF adentro');
  ok(JSON.stringify(db.store.get('insumos_cima/entregas'))===legacyBefore,'documento viejo intacto');
  await T.loadEntregasHistorial('eq1');
  ok(T.hist.length===2&&T.hist[0].hasPdf&&T.hist[1]._legacy,'historial muestra nuevas + viejas, ordenadas');
  await T.openEntregaPdf(T.hist[0].id,'doc.pdf');
  ok(el('pdf-viewer-frame').src&&el('pdf-viewer-frame').src.startsWith('data:application/pdf'),'el PDF nuevo se abre (carga bajo demanda)');
  await T.updateHomeStatsEntregas();
  ok(el('home-stats-entregas').innerHTML.includes('3 entregas'),'conteo total = 2 viejas + 1 nueva');
  // muchas entregas con PDF: ya no hay techo de 1MB
  for(let i=0;i<5;i++){ T.setPdf('data:x;base64,'+'B'.repeat(500000),'p.pdf'); await T.saveNuevaEntrega(); }
  ok(!toasts.some(t=>t.includes('No se guardó')),'6 entregas con PDF de ~500KB se guardan sin chocar con el límite');
  await T.loadEntregasHistorial('eq1');
  const nueva=T.hist.find(h=>!h._legacy); await T.deleteEntrega(nueva.id); await new Promise(r=>setTimeout(r,10));
  ok(!db.store.has('insumos_cima/entregas/items/'+nueva.id)&&!db.store.has('insumos_cima/entregas/pdfs/'+nueva.id),'borrar una nueva elimina entrega + PDF');
  await T.deleteEntrega('old1'); await new Promise(r=>setTimeout(r,10));
  const leg=db.store.get('insumos_cima/entregas');
  ok(leg.eq1.length===0&&leg.eq2.length===1,'borrar una vieja sigue funcionando y no toca otros equipos');
  console.log(`\n${pass} PASS · ${fail} FAIL`); process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exitCode=1;});
