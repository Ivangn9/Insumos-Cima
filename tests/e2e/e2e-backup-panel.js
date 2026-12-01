// Panel "Estado del sistema" → "Hacer respaldo ahora" (app real + funciones reales en el emulador)
const puppeteer=require('puppeteer-core');const fs=require('./fsrest');
const CHROME=process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  PASS ':'  FAIL ')+m);};
async function until(fn,ms=30000){const t0=Date.now();while(Date.now()-t0<ms){try{if(await fn())return Date.now()-t0;}catch(e){}await sleep(300);}return -1;}
(async()=>{
  await fs.reset();
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/medtrack-cima-3e9c1/accounts',{method:'DELETE'});
  await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'ivangarcian@gmail.com',password:'prueba123',returnSecureToken:true})});
  await fs.setDoc('insumos_cima/supplies',{data:[{id:'a',name:'Guantes',category:'Descartables',active:true}],suppliers:[]});
  await fs.setDoc('insumos_cima/center_GN',{stock:{a:1},lotes:{},movementsMigrated:true});
  await fs.setDoc('insumos_cima/center_Sarmiento',{stock:{},lotes:{},movementsMigrated:true});
  const b=await puppeteer.launch({executablePath:CHROME,headless:'new'});
  const p=await (await b.createBrowserContext()).newPage();await p.setViewport({width:900,height:1100});
  const toasts=[];await p.exposeFunction('__t',m=>toasts.push(m));
  await p.goto('http://127.0.0.1:8099/stock-insumos.html');
  await p.waitForSelector('#loginEmail',{visible:true});await p.type('#loginEmail','ivangarcian@gmail.com');await p.type('#loginPass','prueba123');
  await p.evaluate(()=>document.getElementById('loginForm').requestSubmit());
  await until(()=>p.evaluate(()=>_dataReady===true&&isAdmin===true));
  await p.evaluate(()=>{const o=window.toast;window.toast=m=>{window.__t(m);o(m);};});
  await p.evaluate(()=>openSystemStatus());
  await until(()=>p.evaluate(()=>document.getElementById('sysBody').textContent.includes('Respaldo del servidor')));
  let txt=await p.evaluate(()=>document.getElementById('sysBody').textContent);
  ok(/Respaldo del servidor\s*todavía no corrió/.test(txt),'antes del primer respaldo: "todavía no corrió"');
  await p.click('#sysBackupNowBtn');
  ok(await until(()=>toasts.some(t=>t.includes('Respaldo completo')))>=0,'el botón hace el respaldo y avisa: '+(toasts.find(t=>t.includes('Respaldo'))||'—'));
  await until(()=>p.evaluate(()=>/Respaldo del servidor\s*OK/.test(document.getElementById('sysBody').textContent)));
  txt=await p.evaluate(()=>document.getElementById('sysBody').textContent);
  ok(/Respaldo del servidor\s*OK/.test(txt)&&/documentos/.test(txt)&&txt.includes('Incluye todo'),'el panel muestra el respaldo OK con su contenido');
  ok(txt.includes('Respaldo rápido (desde la app)'),'el respaldo del navegador queda como "Respaldo rápido"');
  await sleep(900);
  await p.screenshot({path:require('path').join(__dirname,'out','panel-backup.png'),clip:{x:0,y:150,width:900,height:640}});
  console.log(`\n${pass} PASS · ${fail} FAIL`);await b.close();process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exit(1);});
