// Punta a punta: Stock (dos dispositivos) + Pedido, apps REALES contra el emulador.
const puppeteer=require('puppeteer-core');const fs=require('./fsrest');
const CHROME=process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const STOCK='http://127.0.0.1:8099/stock-insumos.html', PEDIDO='http://127.0.0.1:8099/pedido-insumos.html';
const EMAIL='prueba@cima.test', PASS='prueba123';
const LAT=Number(process.env.LAT||0);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  PASS ':'  FAIL ')+m);};
async function until(fn,ms=12000){const t0=Date.now();while(Date.now()-t0<ms){try{if(await fn())return Date.now()-t0;}catch(e){}await sleep(200);}return -1;}
async function newPage(browser,label,logs){
  const ctx=await browser.createBrowserContext();const p=await ctx.newPage();
  if(LAT){const cdp=await p.createCDPSession();await cdp.send('Network.enable');await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:LAT,downloadThroughput:60000,uploadThroughput:30000});}
  p.on('console',m=>{const t=m.text();if(/error|denied|bloquead|NO se guard/i.test(t))logs.push(label+': '+t.slice(0,150));});
  p.on('pageerror',e=>logs.push(label+' pageerror: '+e.message.slice(0,150)));
  return p;
}
async function loginStock(p){
  await p.goto(STOCK,{waitUntil:'domcontentloaded'});
  await p.waitForSelector('#loginEmail',{visible:true,timeout:20000});
  await p.type('#loginEmail',EMAIL);await p.type('#loginPass',PASS);
  await p.evaluate(()=>document.getElementById('loginForm').requestSubmit());
  const t=await until(()=>p.evaluate(()=>typeof _dataReady!=='undefined'&&_dataReady===true),25000);
  await p.waitForSelector('button.center-card[onclick="enterCenter(\'GN\')"]',{visible:true,timeout:15000});
  await p.click('button.center-card[onclick="enterCenter(\'GN\')"]');
  await until(()=>p.evaluate(()=>activeCenter==='GN'&&getComputedStyle(document.getElementById('center-content')).display!=='none'));
  return t;
}
const stockOf=(p,c,id)=>p.evaluate((c,id)=>(cs[c]&&cs[c].stock||{})[id]||0,c,id);
const visibleInInv=(p,name)=>p.evaluate(n=>{const c=document.getElementById('invContainer');return !!c&&c.offsetParent!==null&&c.innerText.includes(n);},name);
const badgeOf=(p,name)=>p.evaluate(n=>{const r=[...document.querySelectorAll('.stock-row')].find(x=>x.querySelector('.stock-name')?.textContent===n);return r?r.querySelector('.stock-level-badge')?.textContent:null;},name);
(async()=>{
  // ── Datos iniciales ──
  await fs.reset();
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/medtrack-cima-3e9c1/accounts',{method:'DELETE'});
  await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:EMAIL,password:PASS,returnSecureToken:true})});
  await fs.setDoc('insumos_users/'+EMAIL,{email:EMAIL,name:EMAIL});
  await fs.setDoc('insumos_cima/supplies',{data:[
    {id:'a',name:'Guantes latex M',code:'G1',category:'Descartables',unit:'par',price:100,active:true,minStock:0},
    {id:'b',name:'Jeringa 10ml',code:'J10',category:'Descartables',unit:'ud',price:50,active:true,minStock:0}],suppliers:[]});
  await fs.setDoc('insumos_cima/center_GN',{stock:{a:10,b:5},lotes:{},movementsMigrated:true});
  await fs.setDoc('insumos_cima/center_Sarmiento',{stock:{a:4,b:0},lotes:{},movementsMigrated:true});
  await fs.setDoc('insumos_cima/solicitudes_log/items/s1',{solicitante:'Ana',sector:'GN',fecha:'2026-12-01',prioridad:'Normal',
    items:[{id:'a',name:'Guantes latex M',cat:'Descartables',cantidad:3,caja:0,pack:0,custom:false}],totalItems:1,leido:false});

  const browser=await puppeteer.launch({executablePath:CHROME,headless:'new',args:['--no-first-run']});
  const logs=[];
  const A=await newPage(browser,'StockA',logs), B=await newPage(browser,'StockB',logs), P=await newPage(browser,'Pedido',logs);
  console.log(LAT?`Red lenta simulada: ${LAT} ms de latencia`:'Red local');
  const [ta,tb]=await Promise.all([loginStock(A),loginStock(B)]);
  ok(ta>=0&&tb>=0,`los dos dispositivos inician sesión y habilitan escrituras (A ${ta}ms · B ${tb}ms)`);
  await P.goto(PEDIDO,{waitUntil:'domcontentloaded'});
  ok(await until(()=>P.evaluate(()=>document.body.innerText.includes('Guantes latex M')))>=0,'Pedido carga el catálogo');

  console.log('1) Entrada de stock en A');
  await A.evaluate(()=>{openMovModal('a','entrada');document.getElementById('movQty').value='7';document.getElementById('movDate').value='2026-12-01';saveMovimiento();});
  ok(await until(async()=>await stockOf(A,'GN','a')===17)>=0,'A: stock 10 → 17');
  const tB1=await until(async()=>await stockOf(B,'GN','a')===17&&await badgeOf(B,'Guantes latex M')==='17');
  ok(tB1>=0,'B (otro dispositivo) ve 17 en pantalla'+(tB1>=0?` en ${tB1}ms`:''));

  console.log('2) Entregar el pedido de Pedido de Insumos (3 u.) en A');
  ok(await until(()=>A.evaluate(()=>solicitudes.some(s=>s.id==='s1')))>=0,'A recibe el pedido');
  await A.evaluate(()=>markSolicitudEntregado('s1'));
  ok(await until(async()=>await stockOf(A,'GN','a')===14)>=0,'A: stock 17 → 14');
  const tB2=await until(async()=>await stockOf(B,'GN','a')===14&&await badgeOf(B,'Guantes latex M')==='14');
  ok(tB2>=0,'B ve 14 en pantalla'+(tB2>=0?` en ${tB2}ms`:''));
  const sol=await fs.getDoc('insumos_cima/solicitudes_log/items/s1');
  ok(sol&&sol.entregado===true,'el pedido queda marcado entregado en la base');

  console.log('3) Alta de insumo nuevo en A');
  await A.evaluate(()=>{openAddModal&&openAddModal();});
  await A.evaluate(()=>{_editId=null;document.getElementById('addName').value='Insumo NUEVO e2e';document.getElementById('addCode').value='NEW1';
    document.getElementById('addCategory').value='Descartables';document.getElementById('addUnit').value='ud';
    document.getElementById('addPrice').value='10';document.getElementById('addMinStock').value='0';document.getElementById('addInitStock').value='5';saveSupply();});
  ok(await until(()=>A.evaluate(()=>supplies.some(s=>s.name==='Insumo NUEVO e2e')))>=0,'A: el insumo nuevo está en el catálogo');
  const tB3=await until(async()=>await B.evaluate(()=>supplies.some(s=>s.name==='Insumo NUEVO e2e'))&&await visibleInInv(B,'Insumo NUEVO e2e'));
  ok(tB3>=0,'B lo ve en pantalla'+(tB3>=0?` en ${tB3}ms`:''));
  const tP3=await until(()=>P.evaluate(()=>document.body.innerText.includes('Insumo NUEVO e2e')));
  ok(tP3>=0,'Pedido lo ve en la lista'+(tP3>=0?` en ${tP3}ms`:''));
  ok(await until(async()=>await stockOf(B,'GN',(await B.evaluate(()=>supplies.find(s=>s.name==='Insumo NUEVO e2e').id)))===5)>=0,'B ve su stock inicial (5)');

  console.log('4) Archivar un insumo en A');
  await A.evaluate(()=>archiveSupply('b'));
  await A.waitForSelector('#confirmOverlay.open #confirmOkBtn',{visible:true,timeout:5000});
  await A.click('#confirmOkBtn');
  ok(await until(async()=>{const d=await fs.getDoc('insumos_cima/supplies');return d.data.find(x=>x.id==='b').active===false;})>=0,'queda archivado en la base');
  const tP4=await until(()=>P.evaluate(()=>!document.body.innerText.includes('Jeringa 10ml')));
  ok(tP4>=0,'desaparece de Pedido'+(tP4>=0?` en ${tP4}ms`:''));
  ok(await visibleInInv(B,'Guantes latex M'),'(control: el inventario de B está visible)');
  const tB4=await until(async()=>!(await visibleInInv(B,'Jeringa 10ml')));
  ok(tB4>=0,'desaparece del inventario de B'+(tB4>=0?` en ${tB4}ms`:''));

  if(logs.length){console.log('\nAvisos de consola:');[...new Set(logs)].slice(0,12).forEach(l=>console.log('   '+l));}
  console.log(`\n${pass} PASS · ${fail} FAIL`);
  await browser.close();process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exit(1);});
