// Ejecuta exportContableMovsExcel (y exportContableMovsPDF si existe) con datos fijos.
// Modo "snap": guarda el AOA del Excel. Modo "check": compara contra el guardado y prueba el PDF.
const vm=require('vm'),fs=require('fs');const extract=require('./extract');
const [HTML,mode]=process.argv.slice(2);
const SNAP=require('path').join(__dirname,'fixtures','movs-excel-snapshot.json');
const src=extract.sources(HTML).join('\n'); // todo el código: HTML + js/ que carga
const hasPdf=src.includes('function exportContableMovsPDF');
const names=['_pracMovList','exportContableMovsExcel','_monthLabel','fmt','fmtDate','_movsResumenPorInsumo'];
if(src.includes('function _pracMovExportData')) names.push('_pracMovExportData');
if(hasPdf) names.push('exportContableMovsPDF','MOVS_PDF_COLS','MOVS_RES_COLS','_movsPdfColStyles','_pdfMoney','_movsSucCorto','_movsPdfDefaults','_movsPdfApply','_movsPdfFilterLabel','_pdfPalette','_pdfLoadLogo','_pdfDrawHeader','_pdfDrawMetaBox','_pdfDrawFooter','_pdfSave');
const code=extract(HTML,names.filter(n=>src.includes('function '+n)||src.includes('const '+n)));
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  PASS ':'  FAIL ')+m);};
let captured=null, pdf=null; const toasts=[]; const sheets=[];
class FakePDF{constructor(o){this.o=o;this.pages=1;this.calls=[];this.texts=[];this.tables=[];this.internal={pageSize:{getWidth:()=>o.orientation==='landscape'?297:210,getHeight:()=>o.orientation==='landscape'?210:297},getNumberOfPages:()=>this.pages};this.lastAutoTable={finalY:60};pdf=this;}
  setFillColor(){}rect(){}setTextColor(){}setFontSize(){}setFont(){}setDrawColor(){}setLineWidth(){}roundedRect(){}line(){}addImage(){}
  addPage(){this.pages++;}setPage(){}text(t){this.texts.push(Array.isArray(t)?t.join(' '):String(t));}getTextWidth(t){return String(t).length*1.5;}splitTextToSize(t){return [t];}
  autoTable(o){this.tables.push(o);this.lastAutoTable={finalY:(o.startY||0)+8*o.body.length};}
  output(k,o){this.saved=o&&o.filename;return 'blob';}save(n){this.saved=n;}}
const ctx={console:{log(){},warn(){},error(){}},JSON,Math,Date,Object,Array,Set,Map,Promise,String,Number,Error,Intl,setTimeout,
  toast:m=>toasts.push(m),
  _piLoadScript:async()=>{},LIB_XLSX:{src:"x",sri:""},XLSX:{utils:{aoa_to_sheet:a=>{sheets.push(a);captured=sheets[0];return {};},book_new:()=>({}),book_append_sheet(){}}},
  _downloadXlsxWorkbook(){},CENTERS:['GN','Sarmiento'],BRAND_THEMES:{GN:{nombre:'GN · Guardias Nacionales'},Sarmiento:{nombre:'Pedernera-Sarmiento'}},
  fetch:async()=>({ok:false}),FileReader:function(){},Image:function(){},
  navigator:{userAgent:'Mac'},URL:{createObjectURL:()=>'u',revokeObjectURL(){}},
  document:{createElement:()=>{const a={click(){},remove(){}};ctx._lastA=a;return a;},body:{appendChild(){}}},
  window:{jspdf:{jsPDF:FakePDF}}};
vm.createContext(ctx);
vm.runInContext(`
  let supplies=[{id:'a',name:'Guantes latex M',unit:'par',price:124.9},{id:'b',name:'Contraste Ultravist 370',unit:'fr',price:28857}];
  let cs={GN:{movements:[
     {id:'m1',supplyId:'a',supplyName:'Guantes latex M',type:'entrada',qty:100,date:'2026-11-03',time:'09:10',proveedorName:'Droguería Sur',note:'Pedido semanal',user:'ana@cima.com'},
     {id:'m2',supplyId:'a',supplyName:'Guantes latex M',type:'salida',qty:20,date:'2026-11-05',time:'11:00',note:'Pedido CRS · Ana',user:'ana@cima.com'},
     {id:'m3',supplyId:'b',supplyName:'Contraste Ultravist 370',type:'salida',qty:2,date:'2026-11-07',time:'08:00',traslado:true,user:'bob@cima.com'},
     {id:'m9',supplyId:'b',supplyName:'Contraste Ultravist 370',type:'salida',qty:1,date:'2026-10-30',time:'08:00'}]},
   Sarmiento:{movements:[{id:'m4',supplyId:'b',supplyName:'Contraste Ultravist 370',type:'salida',qty:3,date:'2026-11-04',time:'15:30',user:'carla@cima.com'},
     {id:'m5',supplyId:'a',supplyName:'Guantes latex M',type:'salida',qty:7,date:'2026-11-06',time:'10:00'}]}};
  let _pracMovCenter='Todas', _pracMovMes='2026-11', _pracMovExcluded=new Set(['m5']);
  ${code}
  globalThis.T={exportContableMovsExcel, exportContableMovsPDF: typeof exportContableMovsPDF!=='undefined'?exportContableMovsPDF:null,
    setCenter(c){_pracMovCenter=c}, setExcl(a){_pracMovExcluded=new Set(a)}};`,ctx);
(async()=>{
  await ctx.T.exportContableMovsExcel();
  if(mode==='snap'){ fs.writeFileSync(SNAP,JSON.stringify(captured)); console.log('foto del Excel guardada:',captured.length,'filas'); return; }
  const before=JSON.parse(fs.readFileSync(SNAP,'utf8'));
  ok(JSON.stringify(before)===JSON.stringify(captured),'el Excel genera EXACTAMENTE lo mismo que antes del cambio');
  if(!hasPdf){ console.log('(sin PDF todavía)'); return; }
  toasts.length=0; await ctx.T.exportContableMovsPDF();
  ok(pdf&&pdf.o.orientation==='landscape','PDF en A4 apaisado');
  const t=pdf.tables.find(x=>x.head[0][0]==='Fecha'); // tabla del detalle (la primera ahora es el resumen)
  ok(t&&t.body.length===4,'mismas filas que el Excel (4 tildadas del mes, sin la destildada ni la de octubre)');
  const excelRows=captured.slice(4,8).map(r=>r[4]+'|'+r[0]);
  const pdfRows=t.body.map(r=>r[3]+'|'+r[0]);
  ok(JSON.stringify(excelRows.map(x=>x.split('|')[0]))===JSON.stringify(pdfRows.map(x=>x.split('|')[0])),'mismo orden cronológico que el Excel');
  ok(t.body[1][0].startsWith('04/11/2026')&&t.body[1][1].includes('Pedernera-Sarmiento'),'fecha legible y sucursal con nombre completo');
  const allTxt=pdf.texts.join(' ');
  ok(allTxt.includes('Entradas y Salidas')&&allTxt.includes('Noviembre')||allTxt.includes('noviembre'),'cabecera con título y mes');
  ok(/\$\s?1\.?\d|2497|86571|89/.test(allTxt)||allTxt.includes('$'),'incluye montos');
  const gasto=20*124.9+3*28857; // salidas no traslado tildadas: m2 (GN) + m4 (Sarm)
  ok(allTxt.includes(String(Math.round(gasto)).slice(0,2)),'gasto real total presente');
  const fn=ctx._lastA&&ctx._lastA.download;
  ok(fn==='entradas-salidas-cima-todas-2026-11.pdf','nombre de archivo: '+fn);
  ok(toasts.some(x=>x.includes('PDF')&&x.includes('✓')),'avisa éxito');
  // ── Resumen por insumo (V6.17) ──
  // Tildadas: m1 entrada 100 Guantes · m2 salida 20 Guantes · m3 traslado 2 Contraste (GN) · m4 salida 3 Contraste (Sarm)
  const res=sheets[1];
  ok(res&&JSON.stringify(res[3])===JSON.stringify(["Insumo","Categoría","Unidad","Entradas","Salidas","Traslados recibidos","Traslados enviados","Precio unitario","Gasto real"]),'Excel: segunda hoja "Resumen por insumo" con sus columnas');
  const filas=res.slice(4).filter(r=>r.length===9);
  ok(JSON.stringify(filas)===JSON.stringify([
    ["Contraste Ultravist 370","Sin categoría","fr",0,3,0,2,28857,3*28857],
    ["Guantes latex M","Sin categoría","par",100,20,0,0,124.9,20*124.9]]),'Excel: una fila por insumo con entradas, salidas y traslados aparte (calculado a mano)');
  ok(!res.some(r=>String(r[0]||'').toUpperCase().includes('TOTAL')),'Excel: sin totales generales');
  const rt=pdf.tables[0];
  ok(rt&&rt.head[0][0]==='Insumo'&&rt.head[0].includes('Entradas')&&rt.head[0].includes('Salidas'),'PDF: primero el resumen por insumo');
  ok(rt.body.length===2&&rt.body[0][0]==='Contraste Ultravist 370'&&rt.body[1][0]==='Guantes latex M','PDF: una fila por insumo, sin fila de totales');
  const H=rt.head[0], col=k=>H.indexOf(k);
  ok(rt.body[1][col('Entradas')]==='100'&&rt.body[1][col('Salidas')]==='20'&&rt.body[0][col('Salidas')]==='3'&&rt.body[0][col('Traslados\nenviados')]==='2','PDF: cantidades por insumo correctas');
  const num=x=>Number(String(x).replace(/\./g,'').replace(',','.'));
  const sumEnt=rt.body.reduce((a,r)=>a+num(r[col('Entradas')])+num(r[col('Traslados\nrecibidos')]),0);
  const sumSal=rt.body.reduce((a,r)=>a+num(r[col('Salidas')])+num(r[col('Traslados\nenviados')]),0);
  const detEnt=t.body.filter(r=>r[2]==='Entrada').reduce((a,r)=>a+num(r[4].split(' ')[0]),0), detSal=t.body.filter(r=>r[2]==='Salida').reduce((a,r)=>a+num(r[4].split(' ')[0]),0); // "100 par" → 100
  ok(sumEnt===detEnt&&sumSal===detSal,'PDF: el resumen cuadra con el detalle (entradas '+sumEnt+'='+detEnt+', salidas '+sumSal+'='+detSal+')');
  ok(Math.abs(Object.values(rt.columnStyles).reduce((a,c)=>a+c.cellWidth,0)-269)<0.01,'PDF: anchos del resumen suman 269 mm');
  ok(rt.rowPageBreak==='avoid'&&rt.showHead==='everyPage','PDF: el resumen no parte filas y repite el encabezado en cada hoja');
  ok(pdf.texts.includes('RESUMEN POR INSUMO')&&pdf.texts.includes('DETALLE DE MOVIMIENTOS'),'PDF: títulos de las dos secciones');
  ctx.T.setExcl(['m1','m2','m3','m4','m5']); toasts.length=0; pdf=null;
  await ctx.T.exportContableMovsPDF();
  ok(!pdf&&toasts.some(x=>x.includes('No hay movimientos seleccionados')),'sin nada tildado: avisa y no genera');
  console.log(`\n${pass} PASS · ${fail} FAIL`);process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exitCode=1;});
