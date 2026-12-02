// Monitoreo de punta a punta: Stock real (admin) contra el emulador.
const puppeteer=require('puppeteer-core');const fs=require('./fsrest');
const CHROME=process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const STOCK='http://127.0.0.1:8099/stock-insumos.html';
const ADMIN='ivangarcian@gmail.com', PASS='prueba123'; // cuenta SOLO del emulador local
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  PASS ':'  FAIL ')+m);};
async function until(fn,ms=15000){const t0=Date.now();while(Date.now()-t0<ms){try{if(await fn())return Date.now()-t0;}catch(e){}await sleep(250);}return -1;}
const listDocs=async col=>{const r=await fetch('http://127.0.0.1:8085/v1/projects/medtrack-cima-3e9c1/databases/(default)/documents/'+col,{headers:{Authorization:'Bearer owner'}});const j=await r.json();return j.documents||[];};
(async()=>{
  await fs.reset();
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/medtrack-cima-3e9c1/accounts',{method:'DELETE'});
  await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:ADMIN,password:PASS,returnSecureToken:true})});
  const ph=Array.from({length:12},(_,i)=>({price:100+i,date:'2026-0'+(1+i%9)+'-01',origin:'import',ts:'2026-01-01T12:00:00.000Z',proveedorName:'Droguería del Sur SA'}));
  await fs.setDoc('insumos_cima/supplies',{data:Array.from({length:40},(_,i)=>({id:'s'+i,name:'Insumo '+i,code:'C'+i,category:'Descartables',unit:'ud',price:100,active:true,priceHistory:ph})),suppliers:[]});
  await fs.setDoc('insumos_cima/center_GN',{stock:{s0:10},lotes:{},movementsMigrated:true});
  await fs.setDoc('insumos_cima/center_Sarmiento',{stock:{},lotes:{},movementsMigrated:true});
  await fs.setDoc('insumos_cima/center_GN/movements/m1',{id:'m1',supplyId:'s0',supplyName:'Insumo 0',type:'salida',qty:2,date:'2026-12-01',time:'22:10'});
  await fs.setDoc('insumos_cima/center_GN/movements/m2',{id:'m2',supplyId:'s0',supplyName:'Insumo 0',type:'entrada',qty:5,date:'2026-11-29',time:'10:00'});
  await fs.setDoc('cima_backups/2026-11-27',{supplies:[],createdAt:'2026-11-27'});
  const browser=await puppeteer.launch({executablePath:CHROME,headless:'new'});
  const ctx=await browser.createBrowserContext();const p=await ctx.newPage();await p.setViewport({width:900,height:1400,deviceScaleFactor:1});
  await p.goto(STOCK,{waitUntil:'domcontentloaded'});
  await p.waitForSelector('#loginEmail',{visible:true});await p.type('#loginEmail',ADMIN);await p.type('#loginPass',PASS);
  await p.evaluate(()=>document.getElementById('loginForm').requestSubmit());
  ok(await until(()=>p.evaluate(()=>_dataReady===true&&isAdmin===true))>=0,'el administrador inicia sesión');
  ok(await until(()=>p.evaluate(()=>getComputedStyle(document.getElementById('sbSysBtn')).display!=='none'))>=0,'el menú muestra "Estado del sistema" al administrador');

  console.log('Latido del dispositivo');
  ok(await until(async()=>(await listDocs('insumos_cima/sistema/dispositivos')).length===1,10000)>=0,'el dispositivo queda registrado al iniciar sesión');
  const dev=(await listDocs('insumos_cima/sistema/dispositivos'))[0];
  ok(dev&&dev.fields.version.stringValue===(await p.evaluate(()=>APP_VERSION))&&dev.fields.user.stringValue===ADMIN,'con usuario y versión ('+(dev&&dev.fields.version.stringValue)+')');

  console.log('Registro de errores');
  // Error real de la página: un botón cuyo onclick llama a algo inexistente
  await p.evaluate(()=>{const bt=document.createElement('button');bt.id='btFalla';bt.setAttribute('onclick','funcionDePruebaInexistente()');document.body.appendChild(bt);});
  await p.click('#btFalla');
  await p.evaluate(()=>{_txnSupplies(d=>{_txnSupply(d,'no-existe').active=false;}).catch(e=>toast(_saveErrMsg(e)));});
  const tErr=await until(async()=>(await listDocs('insumos_cima/sistema/errores')).length>=2,20000);
  ok(tErr>=0,'un error inesperado y un guardado fallido quedan registrados');
  if(tErr<0) console.log('     DEBUG errores:',JSON.stringify((await listDocs('insumos_cima/sistema/errores')).map(d=>d.fields.kind.stringValue+':'+d.fields.message.stringValue)),await p.evaluate(()=>JSON.stringify({seen:[..._errSeen],n:_errSessionCount})));
  const errs=(await listDocs('insumos_cima/sistema/errores')).map(d=>d.fields.kind.stringValue+':'+d.fields.message.stringValue);
  ok(errs.some(x=>x.startsWith('error:')&&x.includes('funcionDePruebaInexistente'))&&errs.some(x=>x.startsWith('guardado:')&&x.includes('ya no existe')),'con tipo y mensaje correctos');
  await p.click('#btFalla'); await sleep(1500);
  ok((await listDocs('insumos_cima/sistema/errores')).length===2,'el mismo error repetido no se registra dos veces (sin spam)');

  console.log('Panel Estado del sistema');

  await p.evaluate(()=>openSystemStatus());
  const tPanel=await until(()=>p.evaluate(()=>document.getElementById('sysBody').textContent.includes('Errores recientes')),30000);
  ok(tPanel>=0,'el panel carga'+(tPanel>=0?' ('+(tPanel/1000).toFixed(1)+' s)':''));
  if(tPanel<0) console.log('     DEBUG panel:',(await p.evaluate(()=>document.getElementById('sysBody').textContent)).slice(0,300));
  const txt=await p.evaluate(()=>document.getElementById('sysBody').textContent);
  ok(/supplies[\s\S]*KB/.test(txt)&&txt.includes('Proyección del catálogo'),'muestra tamaños y la proyección del catálogo');
  const hoyAR=new Date().toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit',year:'numeric'});
  console.log('     DEBUG respaldo:',(txt.match(/Respaldo rápido[\s\S]{0,260}/)||[''])[0]);
  ok(/Respaldo rápido \(desde la app\)\s*hoy/.test(txt)&&txt.includes('Último respaldo'+hoyAR),'muestra el respaldo de hoy (lo genera el login del administrador, con fecha local)');
  ok(txt.includes(ADMIN)&&txt.includes('todos al día'),'muestra el dispositivo con su versión');
  ok(txt.includes('funcionDePruebaInexistente')&&txt.includes('No se guardó'),'muestra los errores registrados');
  ok(txt.includes('Movimientos a revisar por fecha')&&txt.includes('figura 01/12/2026 22:10')&&!txt.includes('figura 29/11/2026'),'lista solo el movimiento cargado a las 22:10 para revisar');
  await sleep(900); await p.screenshot({path:require('path').join(__dirname,'out','panel-sistema.png'),fullPage:false});
  console.log(`\n${pass} PASS · ${fail} FAIL`);await browser.close();process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exit(1);});
