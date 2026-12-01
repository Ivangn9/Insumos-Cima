// Migración del historial de precios de punta a punta: app nueva (admin) +
// versión publicada (6.13) en otro dispositivo, contra el emulador.
const puppeteer=require('puppeteer-core');const fs=require('./fsrest');
const CHROME=process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  PASS ':'  FAIL ')+m);};
async function until(fn,ms=30000){const t0=Date.now();while(Date.now()-t0<ms){try{if(await fn())return Date.now()-t0;}catch(e){}await sleep(300);}return -1;}
async function user(email){await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'prueba123',returnSecureToken:true})});}
async function login(b,url,email){
  const p=await (await b.createBrowserContext()).newPage();await p.setViewport({width:1000,height:900});
  p.__t=[];await p.exposeFunction('__t',m=>p.__t.push(m));
  await p.goto(url);await p.waitForSelector('#loginEmail',{visible:true});
  await p.type('#loginEmail',email);await p.type('#loginPass','prueba123');
  await p.evaluate(()=>document.getElementById('loginForm').requestSubmit());
  await until(()=>p.evaluate(()=>_dataReady===true));
  await p.evaluate(()=>{const o=window.toast;window.toast=m=>{window.__t(m);o(m);};});
  return p;
}
const h=(p,d,o)=>({price:p,date:d,origin:o||'manual',ts:d+'T12:00:00.000Z'});
(async()=>{
  await fs.reset();
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/medtrack-cima-3e9c1/accounts',{method:'DELETE'});
  await user('ivangarcian@gmail.com');await user('ana@cima.com');
  await fs.setDoc('insumos_users/ana@cima.com',{email:'ana@cima.com'});
  await fs.setDoc('insumos_cima/supplies',{data:[
    {id:'a',name:'Guantes latex M',code:'G1',category:'Descartables',unit:'par',price:130,active:true,priceHistory:[h(130,'2026-11-10','import'),h(124.9,'2026-09-01')]},
    {id:'b',name:'Contraste Ultravist',code:'C1',category:'Medicamentos',unit:'fr',price:28857,active:true,priceHistory:[h(28857,'2026-10-15')]},
    {id:'c',name:'Cubre Camilla',code:'CC',category:'Descartables',unit:'ud',price:240,active:true}],suppliers:[]});
  await fs.setDoc('insumos_cima/center_GN',{stock:{a:10,b:2,c:5},lotes:{},movementsMigrated:true});
  await fs.setDoc('insumos_cima/center_Sarmiento',{stock:{a:0,b:0,c:0},lotes:{},movementsMigrated:true});
  const b=await puppeteer.launch({executablePath:CHROME,headless:'new'});
  const A=await login(b,'http://127.0.0.1:8099/stock-insumos.html','ivangarcian@gmail.com');
  const O=await login(b,'http://127.0.0.1:8099/stock-old.html','ana@cima.com');
  ok(await A.evaluate(()=>APP_VERSION)==='6.14'&&await O.evaluate(()=>APP_VERSION)==='6.13','app nueva (6.14, admin) y versión publicada (6.13, Ana) abiertas a la vez');

  const listDev=async()=>{const r=await fetch('http://127.0.0.1:8085/v1/projects/medtrack-cima-3e9c1/databases/(default)/documents/insumos_cima/sistema/dispositivos',{headers:{Authorization:'Bearer owner'}});return ((await r.json()).documents||[]).map(d=>d.fields.version.stringValue);};
  await until(async()=>(await listDev()).includes('6.13'),15000);
  console.log('Migración desde el panel');
  await A.evaluate(()=>openSystemStatus());
  ok(await until(()=>A.evaluate(()=>!!document.getElementById('sysMigrBtn')))>=0,'el panel ofrece "Mover historial de precios"');
  ok(await A.evaluate(()=>document.getElementById('sysBody').textContent.includes('versión anterior en las últimas 24 h')),'avisa que hay un dispositivo con versión anterior (Ana, 6.13)');
  await A.click('#sysMigrBtn');
  await A.waitForSelector('#confirmOverlay.open #confirmOkBtn',{visible:true});await A.click('#confirmOkBtn');
  ok(await until(()=>A.__t.some(t=>t.includes('migrado y verificado')),60000)>=0,'migra y verifica: '+(A.__t.find(t=>/migr/i.test(t))||'—'));
  const cat=await fs.getDoc('insumos_cima/supplies');
  ok(!cat.data.some(x=>'priceHistory' in x),'el catálogo quedó sin historial');
  ok((await fs.getDoc('insumos_cima/supplies/historial/a')).entries.length===2&&(await fs.getDoc('insumos_cima/supplies/historial/b')).entries.length===1,'cada historial en su documento');
  const st=await fs.getDoc('insumos_cima/sistema/estado/backupServidor');
  ok(st&&st.ok===true,'antes se hizo el respaldo completo del servidor');
  await until(()=>A.evaluate(()=>document.getElementById('sysBody').textContent.includes('Historial de precios:')));
  ok(await A.evaluate(()=>/Historial de precios:\s*en documentos propios\s*migrado/.test(document.getElementById('sysBody').textContent)),'el panel ahora muestra "Historial de precios: en documentos propios · migrado"');
  await A.evaluate(()=>closeSystemStatus());
  ok(await until(()=>A.evaluate(()=>_histMigrated===true&&supplies.find(s=>s.id==='a').priceHistory.length===2))>=0,'la app nueva sigue teniendo el historial en memoria');
  await A.evaluate(()=>{_setActiveCenter&&_setActiveCenter('GN');switchTab('costos',document.querySelector('.tab-btn'));openCostosDetail('a');});
  await sleep(600);
  const costosTxt=await A.evaluate(()=>document.getElementById('costos-detail-content').textContent);
  ok(costosTxt.includes('124,9')&&costosTxt.includes('130'),'Costos muestra el historial de Guantes (130 y 124,9)');

  console.log('La versión vieja carga un precio después de migrar');
  await O.evaluate(()=>{_setActiveCenter('GN');openMovModal('a','entrada');document.getElementById('movQty').value='5';document.getElementById('movDate').value='2026-12-01';document.getElementById('movUnitPrice').value='135';saveMovimiento();});
  ok(await until(async()=>{const c=await fs.getDoc('insumos_cima/supplies');return c.data.find(x=>x.id==='a').price===135;})>=0,'la versión vieja guarda su entrada con precio 135');
  const cat2=await fs.getDoc('insumos_cima/supplies');
  ok((cat2.data.find(x=>x.id==='a').priceHistory||[]).length>=1,'(como se esperaba, la versión vieja lo dejó embebido en el catálogo)');
  ok(await until(()=>A.evaluate(()=>supplies.find(s=>s.id==='a').priceHistory.map(x=>x.price).join(',')==='135,130,124.9'))>=0,'la app nueva lo muestra unido: 135, 130, 124,9 — no se perdió nada');
  await A.evaluate(()=>{_costosDetailId='c';document.getElementById('costosPriceInput')||0;});
  await A.evaluate(()=>_txnSupplies(d=>{_txnSupply(d,'c').price=250;}));
  await sleep(500);
  const ha=await fs.getDoc('insumos_cima/supplies/historial/a');const cat3=await fs.getDoc('insumos_cima/supplies');
  ok(ha.entries.map(x=>x.price).join(',')==='135,130,124.9'&&!cat3.data.some(x=>'priceHistory' in x),'el siguiente guardado de la app nueva lo pasa a su documento y limpia el catálogo');
  ok((await fs.getDoc('insumos_cima/sistema/estado/migraciones')).historialPrecios===true,'la marca de migración sigue intacta pese a que la versión vieja reescribió el catálogo');
  await A.evaluate(()=>{closeCostosDetail&&closeCostosDetail();});
  await A.evaluate(()=>openSystemStatus());await until(()=>A.evaluate(()=>document.getElementById('sysBody').textContent.includes('Historial de precios:')));await sleep(900);
  await A.screenshot({path:require('path').join(__dirname,'out','panel-hist.png'),clip:{x:0,y:120,width:1000,height:560}});
  console.log(`\n${pass} PASS · ${fail} FAIL`);await b.close();process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exit(1);});
