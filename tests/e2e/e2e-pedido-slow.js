// Prueba de punta a punta: Pedido de Insumos (real) contra el emulador.
// ¿Pedido refleja en vivo un alta y una baja (archivado) del catálogo?
const puppeteer=require('puppeteer-core');const fs=require('./fsrest');
const CHROME=process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const URL='http://127.0.0.1:8099/pedido-insumos.html';
const RUNS=Number(process.argv[2]||6);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const base=()=>[
  {id:'a',name:'Guantes latex M',code:'G1',category:'Descartables',active:true},
  {id:'b',name:'Jeringa 10ml',code:'J10',category:'Descartables',active:true},
  {id:'c',name:'Contraste Ultravist',code:'C1',category:'Medicamentos',active:true}];
async function waitText(page,txt,ms,present=true){
  const t0=Date.now();
  while(Date.now()-t0<ms){
    const body=await page.evaluate(()=>document.body.innerText);
    if(body.includes(txt)===present) return Date.now()-t0;
    await sleep(150);
  }
  return -1;
}
(async()=>{
  const browser=await puppeteer.launch({executablePath:CHROME,headless:'new',args:['--no-first-run']});
  let ok=0,fail=0;const fails=[];
  for(let run=1;run<=RUNS;run++){
    const returning=run%2===0; // pares: visitante que vuelve (ya tiene sesión y caché)
    await fs.reset();
    await fs.setDoc('insumos_cima/supplies',{data:base(),suppliers:[]});
    const ctx=await browser.createBrowserContext();
    const page=await ctx.newPage();const cdp=await page.createCDPSession();await cdp.send("Network.enable");await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:Number(process.env.LAT||600),downloadThroughput:50000,uploadThroughput:25000});
    const errs=[];page.on('console',m=>{const t=m.text();if(/error|denied|warn/i.test(t))errs.push(t.slice(0,140));});
    await page.goto(URL,{waitUntil:'domcontentloaded'});
    const t1=await waitText(page,'Guantes latex M',15000);
    if(returning){ // segunda apertura: misma sesión anónima + caché local, como alguien que vuelve
      await page.reload({waitUntil:'domcontentloaded'});
      await waitText(page,'Guantes latex M',15000);
    }
    await sleep(1500);
    // ALTA (lo que escribe Stock al crear un insumo)
    const d1=base(); d1.push({id:'n'+run,name:'Insumo NUEVO '+run,code:'N'+run,category:'Descartables',active:true});
    await fs.setDoc('insumos_cima/supplies',{data:d1,suppliers:[]});
    const tAlta=await waitText(page,'Insumo NUEVO '+run,10000);
    // BAJA (archivar en Stock = active:false)
    d1[1].active=false;
    await fs.setDoc('insumos_cima/supplies',{data:d1,suppliers:[]});
    const tBaja=await waitText(page,'Jeringa 10ml',10000,false);
    const good=t1>=0&&tAlta>=0&&tBaja>=0;
    good?ok++:fail++;
    const tag=(returning?'vuelve':'nuevo ').padEnd(6);
    console.log(`  ${good?'PASS':'FAIL'} corrida ${run} (${tag}) carga:${t1}ms alta:${tAlta<0?'NO LLEGÓ':tAlta+'ms'} baja:${tBaja<0?'NO LLEGÓ':tBaja+'ms'}`+(good?'':'  errores: '+errs.slice(0,3).join(' | ')));
    await ctx.close();
  }
  console.log(`\n${ok} PASS · ${fail} FAIL`);
  await browser.close(); process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exit(1);});
