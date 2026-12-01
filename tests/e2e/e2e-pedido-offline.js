// Pedido abre SIN conexión al servidor (Firestore bloqueado) y con la lista
// vieja guardada: tiene que avisar. Al volver la conexión, el aviso se va y
// la lista se pone al día sola, sin recargar.
const puppeteer=require('puppeteer-core');const fs=require('./fsrest');
const CHROME=process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  PASS ':'  FAIL ')+m);};
(async()=>{
  await fs.reset();
  await fs.setDoc('insumos_cima/supplies',{data:[{id:'a',name:'Guantes latex M',category:'Descartables',active:true},{id:'n',name:'Insumo NUEVO offline',category:'Descartables',active:true}],suppliers:[]});
  const browser=await puppeteer.launch({executablePath:CHROME,headless:'new'});
  const ctx=await browser.createBrowserContext();const page=await ctx.newPage();
  await page.evaluateOnNewDocument(()=>{try{localStorage.setItem('pedido_supplies_cache',JSON.stringify([{id:'a',name:'Guantes latex M',category:'Descartables',active:true}]));}catch(e){}});
  await page.setRequestInterception(true);
  let bloqueado=true;
  page.on('request',req=>{ if(bloqueado&&req.url().includes(':8085')) req.abort('internetdisconnected'); else req.continue(); });
  await page.goto('http://127.0.0.1:8099/pedido-insumos.html',{waitUntil:'domcontentloaded'});
  await sleep(1500);
  const body0=await page.evaluate(()=>document.body.innerText);
  ok(body0.includes('Guantes latex M')&&!body0.includes('Insumo NUEVO offline'),'sin conexión muestra al instante la lista guardada (vieja)');
  await sleep(6500);
  const banner1=await page.evaluate(()=>document.getElementById('syncBanner').classList.contains('visible'));
  ok(banner1,'a los pocos segundos avisa "Sin conexión con el servidor: se muestra la última lista guardada"');
  bloqueado=false; // vuelve la conexión
  let t=-1;const t0=Date.now();
  while(Date.now()-t0<45000){ if((await page.evaluate(()=>document.body.innerText)).includes('Insumo NUEVO offline')){t=Date.now()-t0;break;} await sleep(300); }
  ok(t>=0,'al volver la conexión la lista se actualiza sola'+(t>=0?` (${(t/1000).toFixed(1)} s)`:''));
  const banner2=await page.evaluate(()=>document.getElementById('syncBanner').classList.contains('visible'));
  ok(!banner2,'y el aviso desaparece');
  console.log(`\n${pass} PASS · ${fail} FAIL`);await browser.close();process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exit(1);});
