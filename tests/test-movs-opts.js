const vm=require('vm');const extract=require('./extract');
const HTML=process.argv[2];
const code=extract(HTML,['_pracMovList','_pracMovExportData','_monthLabel','fmt','fmtDate','_pdfPalette','_pdfLoadLogo','_pdfDrawHeader',
  '_pdfDrawMetaBox','_pdfDrawFooter','_pdfSave','MOVS_PDF_COLS','_movsSucCorto','_movsPdfDefaults','_movsPdfApply','_movsPdfFilterLabel',
  '_movsPdfOpts','openMovsPdfOptions','closeMovsPdfModal','_movsPdfRender','_movsPdfSetTipo','_movsPdfSetTraslados','_movsPdfToggleCat',
  '_movsPdfAllCats','_movsPdfToggleCol','_movsPdfAllCols','_movsPdfGenerate','exportContableMovsPDF','escHtml','escAttr',
  '_movsResumenPorInsumo','MOVS_RES_COLS','_movsPdfColStyles','_pdfMoney','_movsPdfSetContenido']);
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  PASS ':'  FAIL ')+m);};
let pdf=null;const toasts=[];const els={};
const el=id=>els[id]||(els[id]={id,innerHTML:'',textContent:'',checked:false,disabled:false,style:{},_open:false,
  classList:{add(c){if(c==='open')els[id]._open=true},remove(c){if(c==='open')els[id]._open=false},toggle(c,v){els[id]['_'+c]=v}}});
class FakePDF{constructor(o){this.o=o;this.texts=[];this.tables=[];this.internal={pageSize:{getWidth:()=>297,getHeight:()=>210},getNumberOfPages:()=>1};pdf=this;}
  setFillColor(){}rect(){}setTextColor(){}setFontSize(){}setFont(){}setDrawColor(){}setLineWidth(){}roundedRect(){}line(){}addImage(){}addPage(){}setPage(){}
  text(t){this.texts.push(Array.isArray(t)?t.join(' '):String(t));}splitTextToSize(t){return [t];}
  autoTable(o){this.tables.push(o);this.lastAutoTable={finalY:80};}output(){return 'blob';}}
const ctx={console:{log(){},warn(){},error(){}},JSON,Math,Date,Object,Array,Set,Map,Promise,String,Number,Error,Intl,setTimeout,
  toast:m=>toasts.push(m),fetch:async()=>({ok:false}),navigator:{userAgent:'Mac'},URL:{createObjectURL:()=>'u',revokeObjectURL(){}},
  document:{getElementById:el,querySelectorAll:()=>[],createElement:()=>{const a={click(){},remove(){}};ctx._a=a;return a;},body:{appendChild(){}}},
  window:{jspdf:{jsPDF:FakePDF}},CENTERS:['GN','Sarmiento'],BRAND_THEMES:{GN:{nombre:'GN · Guardias Nacionales'},Sarmiento:{nombre:'Pedernera-Sarmiento'}}};
vm.createContext(ctx);
vm.runInContext(`
  let supplies=[{id:'a',name:'Guantes',unit:'par',price:100,category:'Descartables'},{id:'b',name:'Contraste',unit:'fr',price:1000,category:'Medicamentos'}];
  let cs={GN:{movements:[
    {id:'m1',supplyId:'a',supplyName:'Guantes',type:'entrada',qty:50,date:'2026-11-02',time:'09:00'},
    {id:'m2',supplyId:'a',supplyName:'Guantes',type:'salida',qty:5,date:'2026-11-03',time:'10:00'},
    {id:'m3',supplyId:'b',supplyName:'Contraste',type:'salida',qty:2,date:'2026-11-04',time:'11:00'},
    {id:'m4',supplyId:'b',supplyName:'Contraste',type:'salida',qty:1,date:'2026-11-05',time:'12:00',traslado:true}]},Sarmiento:{movements:[]}};
  let _pracMovCenter='Todas', _pracMovMes='2026-11', _pracMovExcluded=new Set();
  ${code}
  globalThis.T={openMovsPdfOptions,_movsPdfSetContenido,_movsPdfSetTipo,_movsPdfSetTraslados,_movsPdfToggleCat,_movsPdfAllCats,_movsPdfToggleCol,_movsPdfAllCols,
    _movsPdfGenerate,exportContableMovsPDF,_movsPdfDefaults,get opts(){return _movsPdfOpts}};`,ctx);
const T=ctx.T, tick=()=>new Promise(r=>setTimeout(r,10));
const OLD_HEAD=["Fecha","Sucursal","Tipo","Insumo","Cantidad","Precio unit.","Monto","Traslado","Proveedor","Nota","Usuario"];
(async()=>{
  const det=()=>pdf.tables.find(x=>x.head[0][0]==='Fecha'), res=()=>pdf.tables.find(x=>x.head[0][0]==='Insumo');
  console.log('Por defecto = resumen por insumo + el detalle de siempre');
  await T.exportContableMovsPDF();
  ok(pdf.tables.length===2&&pdf.tables[0]===res(),'primero el resumen por insumo, después el detalle');
  ok(JSON.stringify(res().body.map(r=>r[0]))==='["Guantes","Contraste"]','resumen: una fila por insumo, ordenado por categoría (Descartables, Medicamentos)');
  let t=det();
  ok(JSON.stringify(t.head[0])===JSON.stringify(OLD_HEAD),'mismas 11 columnas que la V6.9 (Categoría arranca desmarcada)');
  ok(t.body.length===4,'todos los movimientos tildados');
  const w=Object.values(t.columnStyles).reduce((a,c)=>a+c.cellWidth,0);
  ok(Math.abs(w-269)<0.01,'anchos suman 269 mm ('+w+')');
  ok(!pdf.texts.some(x=>x.startsWith('FILTROS')),'sin filtros, no escribe línea de filtros');
  ok(ctx._a.download==='entradas-salidas-cima-todas-2026-11.pdf','mismo nombre de archivo de siempre');

  console.log('Ventana de opciones');
  T.openMovsPdfOptions();
  ok(els.movsPdfModal._open,'se abre al tocar Exportar PDF');
  ok(els.mpCats.innerHTML.includes('Descartables')&&els.mpCats.innerHTML.includes('Medicamentos'),'muestra las categorías presentes');
  ok(els.mpCols.innerHTML.includes('Nombre del insumo')&&els.mpCols.innerHTML.includes('Categoría'),'muestra todas las columnas');
  ok(els.mpSummary.textContent==='Se van a exportar 4 movimientos · resumen de 2 insumos · 11 columnas','resumen en vivo: '+els.mpSummary.textContent);
  T._movsPdfSetTipo('salida'); T._movsPdfSetTraslados(false);
  ok(els.mpSummary.textContent.startsWith('Se van a exportar 2 movimientos'),'solo salidas sin traslados → 2');
  T._movsPdfToggleCat('Medicamentos');
  ok(els.mpSummary.textContent.startsWith('Se van a exportar 1 movimiento '),'y sin Medicamentos → 1');
  T._movsPdfAllCats(false);
  ok(els.mpSummary.textContent.includes('Ningún movimiento')&&els.mpGenBtn.disabled,'sin categorías: avisa y deshabilita Generar');
  T._movsPdfAllCats(true); T._movsPdfAllCols(false);
  ok(els.mpSummary.textContent.includes('al menos una columna')&&els.mpGenBtn.disabled,'sin columnas: avisa y deshabilita Generar');
  T._movsPdfAllCols(true);
  ok(els.mpSummary.textContent.includes('12 columnas'),'"Todas" incluye la columna Categoría');

  console.log('PDF con filtros y columnas elegidas');
  T._movsPdfAllCols(false); ['fecha','insumo','categoria','cantidad','monto'].forEach(k=>T._movsPdfToggleCol(k));
  T._movsPdfToggleCat('Medicamentos'); // fuera
  pdf=null; T._movsPdfGenerate(); await tick();
  ok(!els.movsPdfModal._open,'la ventana se cierra al generar');
  const r=res();
  ok(JSON.stringify(r.head[0])===JSON.stringify(["Insumo","Categoría","Unidad","Salidas","Precio unit.","Gasto real"]),'resumen con solo salidas y sin traslados: sin columnas de entradas ni traslados ('+r.head[0].join(', ')+')');
  ok(r.body.length===1&&r.body[0][0]==='Guantes'&&r.body[0][3]==='5'&&r.body[0][5]==='$500,00','resumen respeta los filtros: solo Guantes, 5 salidas, $500,00');
  ok(Math.abs(Object.values(r.columnStyles).reduce((a,c)=>a+c.cellWidth,0)-269)<0.01,'resumen: con menos columnas los anchos igual suman 269');
  t=det();
  ok(JSON.stringify(t.head[0])===JSON.stringify(["Fecha","Insumo","Categoría","Cantidad","Monto"]),'solo las columnas elegidas, en orden');
  ok(t.body.length===1&&t.body[0][1]==='Guantes'&&t.body[0][2]==='Descartables','solo salidas, sin traslados, sin Medicamentos');
  const w2=Object.values(t.columnStyles).reduce((a,c)=>a+c.cellWidth,0);
  ok(Math.abs(w2-269)<0.01,'con 5 columnas los anchos se reparten y suman 269 ('+w2.toFixed(1)+')');
  ok(t.columnStyles[3].halign==='center'&&t.columnStyles[4].halign==='right','conserva alineación de cada columna');
  const all=pdf.texts.join(' | ');
  ok(all.includes('solo salidas · sin traslados · categorías: Descartables'),'deja escritos los filtros en el PDF');
  ok(all.includes('$500')&&all.includes('SALIDAS: 5 u.')&&all.includes('ENTRADAS: 0 u.'),'totales calculados sobre lo filtrado');
  ok(ctx._a.download==='entradas-salidas-cima-todas-2026-11-filtrado.pdf','nombre de archivo indica "filtrado"');

  console.log('Solo resumen');
  T.openMovsPdfOptions(); T._movsPdfSetContenido('resumen');
  ok(els.mpColsSec.style.display==='none','oculta las columnas del detalle (no aplican)');
  T._movsPdfAllCols(false);
  ok(!els.mpGenBtn.disabled&&els.mpSummary.textContent==='Se van a exportar 4 movimientos · resumen de 2 insumos','no exige columnas del detalle: '+els.mpSummary.textContent);
  pdf=null; T._movsPdfGenerate(); await tick();
  ok(pdf.tables.length===1&&res(),'una sola tabla: el resumen');
  ok(!pdf.texts.some(x=>x.startsWith('ENTRADAS:')||x==='GASTO REAL DEL PERÍODO'),'sin barra de totales generales');
  ok(ctx._a.download==='entradas-salidas-cima-todas-2026-11-resumen.pdf','nombre de archivo indica "resumen": '+ctx._a.download);
  const rr=res(), H=rr.head[0];
  ok(rr.body.find(x=>x[0]==='Guantes')[H.indexOf('Entradas')]==='50'&&rr.body.find(x=>x[0]==='Contraste')[H.indexOf('Traslados\nenviados')]==='1','entradas y traslados de cada insumo');

  console.log('Solo detalle = el PDF de antes');
  T.openMovsPdfOptions(); T._movsPdfSetContenido('detalle');
  ok(els.mpColsSec.style.display==='','muestra las columnas');
  pdf=null; T._movsPdfGenerate(); await tick();
  ok(pdf.tables.length===1&&JSON.stringify(pdf.tables[0].head[0])===JSON.stringify(OLD_HEAD),'una sola tabla: el detalle con las 11 columnas de siempre');
  ok(!pdf.texts.includes('RESUMEN POR INSUMO')&&!pdf.texts.includes('DETALLE DE MOVIMIENTOS'),'sin títulos de sección (idéntico al anterior)');
  ok(pdf.texts.some(x=>x.startsWith('ENTRADAS:')),'con su barra de totales');
  ok(ctx._a.download==='entradas-salidas-cima-todas-2026-11.pdf','mismo nombre de archivo de siempre');

  console.log('Reabrir arranca de cero');
  T.openMovsPdfOptions();
  ok(T.opts.contenido==='ambos'&&T.opts.tipo==='ambos'&&T.opts.traslados&&T.opts.catsOff.size===0&&T.opts.cols.size===11,'no recuerda la elección anterior (todo marcado)');
  console.log(`\n${pass} PASS · ${fail} FAIL`);process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exitCode=1;});
