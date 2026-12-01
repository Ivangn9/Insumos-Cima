// Fuerza el orden "malo": el inicio de sesión anónimo responde rápido y el
// tráfico de Firestore llega tarde (como en una red móvil congestionada).
// ¿Pedido sigue recibiendo los cambios del catálogo?
const puppeteer=require('puppeteer-core');const fs=require('./fsrest');
const CHROME=process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const URL='http://127.0.0.1:8099/pedido-insumos.html';
const DELAY=Number(process.env.DELAY||2500), RUNS=Number(process.argv[2]||4);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function waitText(page,txt,ms,present=true){const t0=Date.now();while(Date.now()-t0<ms){const b=await page.evaluate(()=>document.body.innerText);if(b.includes(txt)===present)return Date.now()-t0;await sleep(150);}return -1;}
(async()=>{
  const browser=await puppeteer.launch({executablePath:CHROME,headless:'new'});
  let ok=0,fail=0;
  for(let run=1;run<=RUNS;run++){
    await fs.reset();
    await fs.setDoc('insumos_cima/supplies',{data:[{id:'a',name:'Guantes latex M',category:'Descartables',active:true}],suppliers:[]});
    const ctx=await browser.createBrowserContext();const page=await ctx.newPage();
    // Visitante que ya usó Pedido: tiene el catálogo viejo guardado en el dispositivo
    await page.evaluateOnNewDocument(()=>{try{localStorage.setItem('pedido_supplies_cache',JSON.stringify([{id:'a',name:'Guantes latex M',category:'Descartables',active:true}]));}catch(e){}});
    await page.setRequestInterception(true);
    let delayed=0; const t0=Date.now();
    page.on('request',async req=>{
      // Solo los primeros segundos y solo Firestore: el login va rápido
      if(req.url().includes(':8085')&&Date.now()-t0<6000){delayed++;await sleep(DELAY);}
      try{req.continue();}catch(e){}
    });
    let loadErr=false; page.on('console',m=>{if(m.text().includes('Supplies load error'))loadErr=true;});
    await page.goto(URL,{waitUntil:'domcontentloaded'});
    await sleep(DELAY*3+2000); // que pase el arranque completo
    await fs.setDoc('insumos_cima/supplies',{data:[{id:'a',name:'Guantes latex M',category:'Descartables',active:true},{id:'n',name:'Insumo NUEVO '+run,category:'Descartables',active:true}],suppliers:[]});
    const t=await waitText(page,'Insumo NUEVO '+run,12000);
    const good=t>=0; good?ok++:fail++;
    console.log(`  ${good?'PASS':'FAIL'} corrida ${run}: rechazo inicial del catálogo: ${loadErr?'SÍ':'no'} · alta de insumo ${good?'llegó en '+t+'ms':'NUNCA LLEGÓ (Pedido quedó con la lista vieja)'}`);
    await ctx.close();
  }
  console.log(`\n${ok} PASS · ${fail} FAIL`);await browser.close();process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exit(1);});
