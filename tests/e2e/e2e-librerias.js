// Librerías de CDN con integridad (SRI) en Chrome real. No necesita emuladores
// (Firebase apunta al emulador por mksite.js y simplemente no conecta).
//   node mksite.js ../.. site && (cd site && python3 -m http.server 8099 --bind 127.0.0.1)
//   node e2e-librerias.js
// Verifica: chart.js, jsPDF y autotable cargan con SRI (Stock y Pedido);
// xlsx (a demanda) lee un Excel real; pdf.js (a demanda, isEvalSupported:false)
// lee un PDF real; y con el service worker de Stock activo y una copia "opaca"
// vieja en caché, las librerías igual cargan.
const puppeteer=require('puppeteer-core');
const BASE=process.env.BASE||'http://127.0.0.1:8099';
const CHROME=process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  PASS ':'  FAIL ')+m);};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const browser=await puppeteer.launch({executablePath:CHROME,headless:'new',args:['--no-first-run']});
  try{
    // ── Stock ──
    const p=await browser.newPage();const errs=[];
    p.on('console',m=>{ if(/integrity|Failed to find a valid digest/i.test(m.text())) errs.push(m.text()); });
    await p.goto(BASE+'/stock-insumos.html',{waitUntil:'networkidle0'});
    const s=await p.evaluate(()=>({chart:typeof Chart, jspdf:typeof (window.jspdf&&window.jspdf.jsPDF),
      at:!!(window.jspdf&&new window.jspdf.jsPDF().autoTable)}));
    ok(s.chart==='function','Stock: chart.js cargó con integrity');
    ok(s.jspdf==='function'&&s.at,'Stock: jsPDF + autotable cargaron con integrity');
    const x=await p.evaluate(async()=>{
      await _piLoadScript(LIB_XLSX);
      const wb=XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([["Insumo","Precio"],["Jeringa 10 ml",1140.46],["Guante M","$2.500,00"]]),"Lista");
      const buf=XLSX.write(wb,{bookType:'xlsx',type:'array'});
      const file=new File([buf],'lista.xlsx');
      await _piParseExcel(file);
      return {v:XLSX.version, raw:_piRaw};
    });
    ok(x.v==='0.20.3','xlsx cargado a demanda: versión '+x.v);
    ok(JSON.stringify(x.raw)==='[["Insumo","Precio"],["Jeringa 10 ml",1140.46],["Guante M","$2.500,00"]]','xlsx: _piParseExcel (real) lee la lista de precios');
    const twice=await p.evaluate(async()=>{ await Promise.all([_piLoadScript(LIB_XLSX),_piLoadScript(LIB_XLSX)]);
      return document.querySelectorAll('script[data-pi="'+LIB_XLSX.src+'"]').length; });
    ok(twice===1,'xlsx: pedirla varias veces no la vuelve a descargar');
    const pdf=await p.evaluate(async()=>{
      const d=new window.jspdf.jsPDF(); d.text('Jeringa 10 ml   $1.140,46',10,20); d.text('Guante nitrilo M   2500',10,30);
      const file=new File([d.output('blob')],'lista.pdf',{type:'application/pdf'});
      let rows=null; window._piStartMatching=p=>{ rows=p; };   // capturar lo leído sin abrir la pantalla de emparejar
      await _piParsePDF(file); return rows;
    });
    ok(Array.isArray(pdf)&&pdf.length===2&&pdf[0].price===1140.46&&pdf[1].price===2500,'pdf.js (isEvalSupported:false) lee la lista en PDF: '+JSON.stringify(pdf));
    const bad=await p.evaluate(async()=>{ try{ await _piLoadScript({src:LIB_XLSX.src.replace('0.20.3','0.20.2'),sri:LIB_XLSX.sri}); return 'cargó'; }catch(e){ return e.message; } });
    ok(/No se pudo cargar/.test(bad),'archivo distinto al del hash → el navegador lo bloquea ('+bad+')');
    ok(errs.length===1,'solo ese bloqueo aparece en consola ('+errs.length+')');
    await p.close();

    // ── Pedido ──
    const q=await browser.newPage();
    await q.goto(BASE+'/pedido-insumos.html',{waitUntil:'load'}); await sleep(500);
    const r=await q.evaluate(()=>({jspdf:typeof (window.jspdf&&window.jspdf.jsPDF), at:!!(window.jspdf&&new window.jspdf.jsPDF().autoTable)}));
    ok(r.jspdf==='function'&&r.at,'Pedido: jsPDF + autotable cargaron con integrity');
    await q.close();

    // ── Service worker de Stock con copia opaca vieja en caché ──
    const ctx=await browser.createBrowserContext();const w=await ctx.newPage();
    await w.goto(BASE+'/stock-insumos.html',{waitUntil:'networkidle0'});
    const cacheName=await w.evaluate(async()=>{
      const name='cima-'+APP_VERSION; const c=await caches.open(name);
      for(const u of ['https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js','https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js'])
        await c.put(u,await fetch(u,{mode:'no-cors'}));            // así quedaba en versiones anteriores
      await navigator.serviceWorker.register('firebase-messaging-sw.js'); await navigator.serviceWorker.ready; return name; });
    // primer recargo con el SW controlando: es el que recibe la copia opaca
    await w.reload({waitUntil:'networkidle0'});
    const sw=await w.evaluate(async(n)=>({ctrl:!!navigator.serviceWorker.controller, chart:typeof Chart, jspdf:typeof (window.jspdf&&window.jspdf.jsPDF),
      cached:(await (await caches.open(n)).match('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'))?.type}),cacheName);
    ok(sw.ctrl,'service worker de Stock controlando la página');
    ok(sw.chart==='function'&&sw.jspdf==='function','con copia opaca vieja en caché, chart.js y jsPDF igual cargan (caché ahora: '+sw.cached+')');
    // Sin conexión: la app (HTML + partes en js/) abre desde el caché
    await sleep(800); // que termine de guardar lo pedido en el último recargo
    await w.setCacheEnabled(false); // sin caché HTTP del navegador: solo cuenta el service worker
    await w.setOfflineMode(true);
    await w.reload({waitUntil:'load'}); await sleep(800);
    const off=await w.evaluate(()=>({v:typeof APP_VERSION!=='undefined'?APP_VERSION:null, mon:typeof openSystemStatus, log:typeof _logClientError, pdf:typeof exportContableMovsPDF, pal:typeof _pdfPalette}));
    ok(off.v&&off.mon==='function'&&off.log==='function'&&off.pdf==='function'&&off.pal==='object','sin conexión abre V'+off.v+' con sus partes de js/ (monitoreo y PDF) desde el caché');
    await w.setOfflineMode(false);
    await ctx.close();
  }finally{ await browser.close(); }
  console.log(`${pass} PASS · ${fail} FAIL`);process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
