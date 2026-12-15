// Ajustes de stock (V6.19) de punta a punta: Stock real (admin) contra los
// emuladores. Caso real reportado (dic-2026): "Accesorio para colon" con una
// compra cargada cambiando el número de stock en la ficha (sin movimiento):
// el informe contable no la mostraba y el stock del informe era el de hoy.
//  1) Entradas y Salidas muestra stock inicial → final de cada mes;
//  2) Estado del sistema encuentra el ajuste viejo en la auditoría y lo
//     registra como movimiento (respaldo antes, stock sin cambios);
//  3) el informe de octubre ya lo explica (ajuste +13, inicio real 2);
//  4) un ajuste manual nuevo deja su movimiento al instante;
//  5) entregar más de lo que hay avisa en la pantalla de cantidades.
const puppeteer=require('puppeteer-core');const fs=require('./fsrest');const path=require('path');
const CHROME=process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const STOCK='http://127.0.0.1:8099/stock-insumos.html';
const ADMIN='ivangarcian@gmail.com', PASS='prueba123'; // cuenta SOLO del emulador local
const OUT=path.join(__dirname,'out');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  PASS ':'  FAIL ')+m);};
async function until(fn,ms=15000){const t0=Date.now();while(Date.now()-t0<ms){try{if(await fn())return Date.now()-t0;}catch(e){}await sleep(250);}return -1;}
(async()=>{
  await fs.reset();
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/medtrack-cima-3e9c1/accounts',{method:'DELETE'});
  await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:ADMIN,password:PASS,returnSecureToken:true})});
  await fs.setDoc('insumos_cima/supplies',{data:[
    {id:'ac',name:'Accesorio para colon',code:'AC-1',category:'Gastroenterología',unit:'UND',price:15000,active:true},
    {id:'gs',name:'Gasa estéril',code:'GS-1',category:'Descartables',unit:'UND',price:120,active:true}],suppliers:[]});
  // GN: 2 al empezar octubre → ficha 2→15 (01/10, sin movimiento) → −4 (15/10) → −8 (10/11) = 3 hoy
  await fs.setDoc('insumos_cima/center_GN',{stock:{ac:3,gs:50},lotes:{},movementsMigrated:true});
  await fs.setDoc('insumos_cima/center_Sarmiento',{stock:{ac:6},lotes:{},movementsMigrated:true});
  await fs.setDoc('insumos_cima/center_GN/movements/m1',{id:'m1',supplyId:'ac',supplyName:'Accesorio para colon',type:'salida',qty:4,date:'2026-10-15',time:'10:00'});
  await fs.setDoc('insumos_cima/center_GN/movements/m2',{id:'m2',supplyId:'ac',supplyName:'Accesorio para colon',type:'salida',qty:8,date:'2026-11-10',time:'10:00'});
  await fs.setDoc('cima_audit/aud1',{action:'stock_adjust',description:'Ajuste manual de stock: "Accesorio para colon" 2 → 15 en GN',
    before:{stock:2},after:{stock:15},ts:'2026-10-01T14:00:00.000Z',user:'compras@cima.com'});
  await fs.setDoc('cima_audit/aud2',{action:'mov_salida',description:'Salida: 4 UND de "Accesorio para colon" en GN',ts:'2026-10-15T13:00:00.000Z'});
  await fs.setDoc('insumos_cima/solicitudes_log/items/p1',{sector:'GN',solicitante:'Guardia',fecha:'10/12/2026',leido:false,
    items:[{id:'ac',name:'Accesorio para colon',cantidad:5},{id:'gs',name:'Gasa estéril',cantidad:2}]});

  const browser=await puppeteer.launch({executablePath:CHROME,headless:'new'});
  const ctx=await browser.createBrowserContext();const p=await ctx.newPage();await p.setViewport({width:1100,height:1300,deviceScaleFactor:1});
  const errores=[]; p.on('pageerror',e=>errores.push(String(e)));
  await p.goto(STOCK,{waitUntil:'domcontentloaded'});
  await p.waitForSelector('#loginEmail',{visible:true});await p.type('#loginEmail',ADMIN);await p.type('#loginPass',PASS);
  await p.evaluate(()=>document.getElementById('loginForm').requestSubmit());
  ok(await until(()=>p.evaluate(()=>_dataReady===true&&isAdmin===true&&(cs.GN.movements||[]).length===2))>=0,'el administrador inicia sesión y ve los movimientos');

  const verMes=async mes=>p.evaluate(m=>{ switchTabDirect('contable'); _pracMovMes=m; _pracMovCenter='Todas'; renderPracMovs(document.getElementById('contableContainer'));
    const row=[...document.querySelectorAll('#pracSupList label')].find(l=>l.textContent.includes('Accesorio para colon')); return row?row.textContent.replace(/\s+/g,' '):''; },mes);
  console.log('1) Entradas y Salidas: stock al inicio y al cierre del mes');
  let nov=await verMes('2026-11'), oct=await verMes('2026-10');
  ok(nov.includes('GN 11→3')&&nov.includes('P-Sarmiento 6→6')&&nov.includes('Total 17→9'),'noviembre: GN 11→3, total 17→9 ('+nov.slice(0,140)+')');
  ok(oct.includes('GN 15→11')&&oct.includes('Total 21→17'),'octubre: su cierre (17) es el inicio de noviembre — ya no repite el stock de hoy');
  ok(!oct.includes('⚖️'),'antes de registrar: octubre no muestra el ajuste (la compra "no impacta")');

  console.log('2) Estado del sistema: registrar el ajuste viejo de la auditoría');
  await p.evaluate(()=>openSystemStatus());
  ok(await until(()=>p.evaluate(()=>document.getElementById('sysBody').textContent.includes('Ajustes de stock sin movimiento')),30000)>=0,'el panel muestra la sección');
  const txt=await p.evaluate(()=>document.getElementById('sysBody').textContent.replace(/\s+/g,' '));
  ok(txt.includes('1 para registrar')&&txt.includes('Accesorio para colon · GN · ajuste manual')&&txt.includes('01/10/2026 · +13'),'lista el ajuste: GN, 01/10, +13');
  await p.evaluate(()=>document.getElementById('sysAjBtn').scrollIntoView());
  await p.screenshot({path:path.join(OUT,'ajustes-panel.png')});
  await p.evaluate(()=>document.getElementById('sysAjBtn').click());
  await until(()=>p.evaluate(()=>document.getElementById('confirmOverlay').classList.contains('open')),5000);
  await p.evaluate(()=>document.getElementById('confirmOkBtn').click());
  const tReg=await until(async()=>!!(await fs.getDoc('insumos_cima/center_GN/movements/aj_aud_aud1')),120000);
  ok(tReg>=0,'el ajuste queda guardado como movimiento'+(tReg>=0?' ('+(tReg/1000).toFixed(1)+' s, con respaldo previo)':''));
  const mv=await fs.getDoc('insumos_cima/center_GN/movements/aj_aud_aud1');
  ok(mv&&mv.ajuste===true&&mv.type==='entrada'&&mv.qty===13&&mv.date==='2026-10-01'&&mv.user==='compras@cima.com','con su fecha y usuario originales');
  const gn=await fs.getDoc('insumos_cima/center_GN');
  ok(gn.stock.ac===3&&gn.stock.gs===50,'el stock NO cambió');
  const est=await fs.getDoc('insumos_cima/sistema/estado/backupServidor');
  ok(est&&est.ok===true,'antes se hizo un respaldo completo del servidor');
  ok(await until(()=>p.evaluate(()=>document.getElementById('sysBody').textContent.includes('todos registrados')),20000)>=0,'el panel queda en "todos registrados"');

  console.log('3) Octubre ya explica la compra');
  await p.evaluate(()=>closeSystemStatus());
  await until(()=>p.evaluate(()=>cs.GN.movements.some(m=>m.id==='aj_aud_aud1')),10000);
  oct=await verMes('2026-10');
  ok(oct.includes('GN 2→11')&&oct.includes('⚖️ +13')&&oct.includes('−4'),'octubre: GN 2→11 con ajuste +13 y salida 4 ('+oct.slice(0,160)+')');
  await p.screenshot({path:path.join(OUT,'ajustes-contable.png')});
  // PDF real del mes (resumen + detalle) para revisarlo a ojo
  const pdfB64=await p.evaluate(async()=>{ let out=null; const orig=_pdfSave; _pdfSave=(doc)=>{ out=doc.output('datauristring'); };
    await exportContableMovsPDF(); _pdfSave=orig; return out; });
  ok(pdfB64&&pdfB64.startsWith('data:application/pdf'),'genera el PDF');
  if(pdfB64) require('fs').writeFileSync(path.join(OUT,'ajustes-octubre.pdf'),Buffer.from(pdfB64.split(',')[1],'base64'));

  console.log('4) Ajuste manual nuevo desde la ficha');
  await p.evaluate(()=>{ activeCenter='GN'; openAddModal('gs'); });
  await until(()=>p.evaluate(()=>document.getElementById('addModal').classList.contains('open')),5000);
  await p.evaluate(()=>{ window.__toasts=[]; const o=toast; window.toast=m=>{window.__toasts.push(m);o(m);}; document.getElementById('addInitStock').value='47'; saveSupply(); });
  const tAj=await until(async()=>(await fs.getDoc('insumos_cima/center_GN')).stock.gs===47,15000);
  ok(tAj>=0,'el stock queda en 47');
  const movs=await p.evaluate(()=>cs.GN.movements.filter(m=>m.ajuste&&m.supplyId==='gs').map(m=>m.type+' '+m.qty+' '+m.note));
  ok(movs.length===1&&movs[0]==='salida 3 Ajuste manual de stock (de 50 a 47)','queda su movimiento "Ajuste" (−3): '+movs.join(' | '));
  const enMovs=await p.evaluate(()=>{ switchTabDirect('movimientos'); renderMovimientos(); return (document.getElementById('movContainer')||document.body).textContent; });
  ok(enMovs.includes('Ajuste'),'en Movimientos se ve con la etiqueta "Ajuste"');

  console.log('5) Entregar más de lo que hay');
  await until(()=>p.evaluate(()=>solicitudes.some(s=>s.id==='p1')),10000);
  const aviso=await p.evaluate(()=>{ document.getElementById('pdf-viewer-overlay').style.display='flex'; openEqModal('p1');
    return [...document.querySelectorAll('#eq-form-wrap [data-falta]')].map(x=>x.style.display==='none'?'':x.textContent); });
  ok(aviso[0].includes('En stock figuran 3')&&aviso[0].includes('ajuste de +2')&&aviso[1]==='','Accesorio (pide 5, hay 3): avisa ajuste +2; Gasa (hay 47): sin aviso');
  await p.screenshot({path:path.join(OUT,'ajustes-entrega.png')});
  const aviso2=await p.evaluate(()=>{ const b=document.querySelector('#eq-form-wrap button[data-delta="-1"]'); b.click(); b.click();
    return document.querySelector('#eq-form-wrap [data-falta]').style.display; });
  ok(aviso2==='none','al bajar la cantidad a 3 el aviso se va');

  console.log('6) Cantidad a entregar escrita a mano (V6.20; antes solo con + y −)');
  const q0='#eq-form-wrap input[data-qty]';
  ok(await p.$eval(q0,el=>el.tagName==='INPUT'&&el.value==='3'),'la cantidad es un campo editable (muestra 3)');
  await p.click(q0,{clickCount:3}); await p.keyboard.type('12');
  let st=await p.$eval(q0,el=>({v:el.value,q:el.dataset.qty,falta:el.parentElement.parentElement.querySelector('[data-falta]').textContent}));
  ok(st.v==='12'&&st.q==='12'&&st.falta.includes('ajuste de +9'),'al escribir 12 se toma 12 y el aviso se actualiza al instante (+9)');
  await p.click(q0,{clickCount:3}); await p.keyboard.press('Backspace');
  ok(await p.$eval(q0,el=>el.value===''&&el.dataset.qty==='0'),'se puede borrar todo para escribir otro número (vacío mientras se escribe)');
  await p.keyboard.press('Enter');
  ok(await p.$eval(q0,el=>el.value==='0'),'con Enter, vacío queda en 0');
  await p.click(q0,{clickCount:3}); await p.keyboard.type('007');
  await p.evaluate(()=>document.activeElement.blur());
  ok(await p.$eval(q0,el=>el.value==='7'&&el.dataset.qty==='7'),'"007" queda en 7');
  await p.evaluate(()=>{ const b=document.querySelector('#eq-form-wrap button[data-delta="+1"]'); b.click(); });
  ok(await p.$eval(q0,el=>el.value==='8'),'los + y − siguen funcionando desde lo escrito (7 → 8)');
  await p.click(q0,{clickCount:3}); await p.keyboard.type('99999');
  ok(await p.$eval(q0,el=>Number(el.value)<=9999),'no pasa del máximo');
  // Escribir y confirmar SIN salir del campo: se usa lo escrito
  const q1='#eq-form-wrap input[data-id="gs"]';
  await p.click(q1,{clickCount:3}); await p.keyboard.type('4');
  await p.click(q0,{clickCount:3}); await p.keyboard.type('6');
  await p.screenshot({path:path.join(OUT,'entrega-cantidad-manual.png')});
  const qm=await p.evaluate(()=>{ confirmarEqModal(); return _eqQtyMap; });
  ok(qm.ac===6&&qm.gs===4,'al confirmar se entregan las cantidades escritas (Accesorio 6, Gasa 4)');
  ok(!errores.length,'sin errores en la página'+(errores.length?': '+errores.join(' | '):''));
  console.log(`\n${pass} PASS · ${fail} FAIL`);await browser.close();process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exit(1);});
