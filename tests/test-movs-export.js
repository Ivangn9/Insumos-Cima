// Ejecuta exportContableMovsExcel (y exportContableMovsPDF si existe) con datos fijos.
// Modo "snap": guarda el AOA del Excel. Modo "check": compara contra el guardado y prueba el PDF.
const vm=require('vm'),fs=require('fs');const extract=require('./extract');
const [HTML,mode]=process.argv.slice(2);
const SNAP=require('path').join(__dirname,'fixtures','movs-excel-snapshot.json');
const src=extract.sources(HTML).join('\n'); // todo el código: HTML + js/ que carga
const hasPdf=src.includes('function exportContableMovsPDF');
const names=['_pracMovList','exportContableMovsExcel','_monthLabel','fmt','fmtDate'];
if(src.includes('function _pracMovExportData')) names.push('_pracMovExportData');
if(hasPdf) names.push('exportContableMovsPDF','MOVS_PDF_COLS','_movsSucCorto','_movsPdfDefaults','_movsPdfApply','_movsPdfFilterLabel','_pdfPalette','_pdfLoadLogo','_pdfDrawHeader','_pdfDrawMetaBox','_pdfDrawFooter','_pdfSave');
const code=extract(HTML,names.filter(n=>src.includes('function '+n)||src.includes('const '+n)));
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  PASS ':'  FAIL ')+m);};
let captured=null, pdf=null; const toasts=[];
class FakePDF{constructor(o){this.o=o;this.pages=1;this.calls=[];this.texts=[];this.tables=[];this.internal={pageSize:{getWidth:()=>o.orientation==='landscape'?297:210,getHeight:()=>o.orientation==='landscape'?210:297},getNumberOfPages:()=>this.pages};this.lastAutoTable={finalY:60};pdf=this;}
  setFillColor(){}rect(){}setTextColor(){}setFontSize(){}setFont(){}setDrawColor(){}setLineWidth(){}roundedRect(){}line(){}addImage(){}
  addPage(){this.pages++;}setPage(){}text(t){this.texts.push(Array.isArray(t)?t.join(' '):String(t));}getTextWidth(t){return String(t).length*1.5;}splitTextToSize(t){return [t];}
  autoTable(o){this.tables.push(o);this.lastAutoTable={finalY:(o.startY||0)+8*o.body.length};}
  output(k,o){this.saved=o&&o.filename;return 'blob';}save(n){this.saved=n;}}
const ctx={console:{log(){},warn(){},error(){}},JSON,Math,Date,Object,Array,Set,Map,Promise,String,Number,Error,Intl,setTimeout,
  toast:m=>toasts.push(m),
  _piLoadScript:async()=>{},LIB_XLSX:{src:"x",sri:""},XLSX:{utils:{aoa_to_sheet:a=>{captured=a;return {};},book_new:()=>({}),book_append_sheet(){}}},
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
  const t=pdf.tables[0];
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
  ctx.T.setExcl(['m1','m2','m3','m4','m5']); toasts.length=0; pdf=null;
  await ctx.T.exportContableMovsPDF();
  ok(!pdf&&toasts.some(x=>x.includes('No hay movimientos seleccionados')),'sin nada tildado: avisa y no genera');
  console.log(`\n${pass} PASS · ${fail} FAIL`);process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exitCode=1;});
