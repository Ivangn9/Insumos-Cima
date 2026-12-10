// Control Contable → Entradas y Salidas: pantalla (lista de INSUMOS con
// buscador y tildado por insumo, V6.18) y ventana de opciones del PDF.
const vm=require('vm');const extract=require('./extract');
const HTML=process.argv[2];
const code=extract(HTML,['_pracMovList','_pracStockPeriodo','_movsTipoLabel','_movsSigned','_movsResHead','_pracSupList','_pracSupNorm','_pracSupVisible','renderPracMovs','_pracSupRenderList','_pracSupRenderTotals',
  '_pracSupSetQuery','_pracSupToggle','_pracMovToggleAll','_pracFmt',
  '_pracMovExportData','_monthLabel','fmt','fmtDate','_pdfPalette','_pdfLoadLogo','_pdfDrawHeader',
  '_pdfDrawMetaBox','_pdfDrawFooter','_pdfSave','MOVS_PDF_COLS','MOVS_SOLO_DETALLE','_movsSucCorto','_movsPdfDefaults','_movsPdfApply','_movsPdfFilterLabel',
  '_movsPdfOpts','openMovsPdfOptions','closeMovsPdfModal','_movsPdfRender','_movsPdfSetTipo','_movsPdfSetTraslados','_movsPdfToggleCat',
  '_movsPdfAllCats','_movsPdfToggleCol','_movsPdfAllCols','_movsPdfGenerate','exportContableMovsPDF','escHtml','escAttr',
  '_movsResumenPorInsumo','_movsResCols','_movsPdfColStyles','_pdfMoney','_movsPdfSetContenido']);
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
  window:{jspdf:{jsPDF:FakePDF}},CENTERS:['GN','Sarmiento'],BRAND_THEMES:{GN:{nombre:'GN · Guardias Nacionales'},Sarmiento:{nombre:'Pedernera-Sarmiento'}},
  _monthOptionsHtml:()=>'<option>nov</option>'};
vm.createContext(ctx);
vm.runInContext(`
  let supplies=[{id:'a',name:'Guantes',code:'G-01',unit:'par',price:100,category:'Descartables',active:true},
    {id:'b',name:'Contraste',unit:'fr',price:1000,category:'Medicamentos',active:true},
    {id:'c',name:'Gasa estéril',unit:'UND',price:10,category:'Descartables',active:true}];
  let cs={GN:{stock:{a:30,b:7},movements:[
    {id:'m1',supplyId:'a',supplyName:'Guantes',type:'entrada',qty:50,date:'2026-11-02',time:'09:00'},
    {id:'m2',supplyId:'a',supplyName:'Guantes',type:'salida',qty:5,date:'2026-11-03',time:'10:00'},
    {id:'m3',supplyId:'b',supplyName:'Contraste',type:'salida',qty:2,date:'2026-11-04',time:'11:00'},
    {id:'m4',supplyId:'b',supplyName:'Contraste',type:'salida',qty:1,date:'2026-11-05',time:'12:00',traslado:true}]},
    Sarmiento:{stock:{a:2},movements:[]}};
  let _pracMovCenter='Todas', _pracMovMes='2026-11', _pracSupExcluded=new Set(), _pracSupQuery='';
  ${code}
  globalThis.T={openMovsPdfOptions,_movsPdfSetContenido,_movsPdfSetTipo,_movsPdfSetTraslados,_movsPdfToggleCat,_movsPdfAllCats,_movsPdfToggleCol,_movsPdfAllCols,
    _movsPdfGenerate,exportContableMovsPDF,_movsPdfDefaults,renderPracMovs,_pracSupSetQuery,_pracSupToggle,_pracMovToggleAll,
    get opts(){return _movsPdfOpts}, get excl(){return _pracSupExcluded}, setQuery(q){_pracSupQuery=q}};`,ctx);
const T=ctx.T, tick=()=>new Promise(r=>setTimeout(r,10));
const OLD_HEAD=["Fecha","Sucursal","Tipo","Insumo","Cantidad","Precio unit.","Monto","Traslado","Proveedor","Nota","Usuario"];
const cellTxt=c=>typeof c==='string'?c:c.content;
const det=()=>pdf.tables.find(x=>x.head[0][0]==='Fecha'), res=()=>pdf.tables.find(x=>cellTxt(x.head[0][0])==='Insumo');
const rowsOf=()=>(els.pracSupList.innerHTML.match(/data-id="[^"]+"/g)||[]).map(x=>x.slice(9,-1));
(async()=>{
  console.log('Pantalla: lista de insumos para tildar');
  const view=el('view'); T.renderPracMovs(view);
  ok(view.innerHTML.includes('id="pracSupSearch"'),'tiene buscador');
  ok(JSON.stringify(rowsOf())==='["c","a","b"]','lista INSUMOS (no movimientos): todos los activos, también Gasa sin movimientos; por categoría y nombre');
  ok(els.pracSupList.innerHTML.includes('sin movimientos'),'el insumo sin movimientos lo indica');
  ok(/GN<\/span> <b>10<\/b>→<b>7<\/b> · <span[^>]*>P-Sarmiento<\/span> <b>0<\/b>→<b>0<\/b> · <span[^>]*>Total<\/span> <b>10<\/b>→<b>7<\/b>/.test(els.pracSupList.innerHTML),'stock inicio→cierre por sucursal y total (Contraste: GN 10→7 · P-Sarmiento 0→0 · Total 10→7)');
  const fila=id=>els.pracSupList.innerHTML.split('<label').find(x=>x.includes('data-id="'+id+'"'))||'';
  ok(fila('a').includes('El stock da negativo')&&!fila('b').includes('El stock da negativo'),'Guantes: el stock de hoy (30) no alcanza para las salidas registradas (+50 −5 → inicio −15): lo marca; Contraste no');
  ok(els.pracSupTotals.innerHTML.includes('3 de 3 insumos · 4 movimientos'),'totales: insumos y movimientos seleccionados');
  T._pracSupSetQuery('gasa');
  ok(JSON.stringify(rowsOf())==='["c"]','buscador: "gasa" encuentra "Gasa estéril" (sin importar tildes ni mayúsculas)');
  T._pracSupSetQuery('g-01');
  ok(JSON.stringify(rowsOf())==='["a"]','buscador: también por código');
  T._pracSupSetQuery('medicam');
  ok(JSON.stringify(rowsOf())==='["b"]','buscador: también por categoría');
  T._pracMovToggleAll(false);
  ok(T.excl.has('b')&&!T.excl.has('a')&&!T.excl.has('c'),'"Desmarcar todos" con búsqueda: solo lo que se ve');
  T._pracSupSetQuery('zzz');
  ok(els.pracSupList.innerHTML.includes('Ningún insumo coincide'),'búsqueda sin resultados: lo avisa');
  T._pracSupSetQuery('');
  ok(els.pracSupTotals.innerHTML.includes('2 de 3 insumos · 2 movimientos'),'el buscador no cambia lo que se exporta: 2 de 3 tildados');
  T._pracSupToggle('b',true); T._pracSupToggle('c',false);
  ok(!T.excl.has('b')&&T.excl.has('c')&&els.pracSupTotals.innerHTML.includes('2 de 3 insumos · 4 movimientos'),'tildar/destildar un insumo actualiza los totales');
  T._pracSupToggle('c',true);

  console.log('PDF por defecto: resumen por insumo + detalle');
  await T.exportContableMovsPDF();
  ok(pdf.tables.length===2&&pdf.tables[0]===res(),'primero el resumen, después el detalle');
  ok(JSON.stringify(res().head[0].map(cellTxt))===JSON.stringify(["Insumo","Unidad","Stock inicial","Entradas","Salidas","Traslados\nrecibidos","Traslados\nenviados","Ajustes","Stock final","Precio unit.","Gasto real"]),'resumen con stock inicial y final (por sucursal y total) y ajustes');
  ok(JSON.stringify(res().body.map(r=>r[0]))==='["Gasa estéril","Guantes","Contraste"]','resumen: los insumos tildados, incluso sin movimientos');
  let t=det();
  ok(JSON.stringify(t.head[0])===JSON.stringify(OLD_HEAD),'detalle con las 11 columnas de siempre (stock y ajustes no aplican al detalle)');
  ok(t.body.length===4,'detalle: todos los movimientos de los insumos tildados');
  ok(Math.abs(Object.values(t.columnStyles).reduce((a,c)=>a+c.cellWidth,0)-269)<0.01,'anchos del detalle suman 269 mm');
  ok(ctx._a.download==='entradas-salidas-cima-todas-2026-11.pdf','nombre de archivo');

  console.log('Ventana de opciones');
  T.openMovsPdfOptions();
  ok(els.movsPdfModal._open,'se abre');
  ok(['Stock inicial','Ajustes','Stock final','Precio unitario'].every(x=>els.mpCols.innerHTML.includes(x))&&!els.mpCols.innerHTML.includes('Stock actual'),'columnas: Stock inicial, Ajustes y Stock final (ya no "Stock actual")');
  ok(els.mpSummary.textContent==='Se van a exportar 4 movimientos · resumen de 3 insumos · 11 columnas en el detalle','resumen en vivo: '+els.mpSummary.textContent);
  T._movsPdfSetTipo('salida'); T._movsPdfSetTraslados(false);
  ok(els.mpSummary.textContent.startsWith('Se van a exportar 2 movimientos'),'solo salidas sin traslados → 2');
  T._movsPdfAllCats(false);
  ok(els.mpSummary.textContent.includes('Ningún insumo')&&els.mpGenBtn.disabled,'sin categorías: avisa y deshabilita');
  T._movsPdfAllCats(true);

  console.log('Lo destildado no sale en NINGUNA parte del PDF');
  T._movsPdfAllCols(false); ['fecha','insumo','categoria','cantidad','monto'].forEach(k=>T._movsPdfToggleCol(k));
  T._movsPdfToggleCat('Medicamentos');
  pdf=null; T._movsPdfGenerate(); await tick();
  ok(!els.movsPdfModal._open,'la ventana se cierra al generar');
  const r=res();
  ok(JSON.stringify(r.head[0])===JSON.stringify(["Insumo","Categoría","Unidad","Salidas","Gasto real"]),'resumen sin traslados, stock ni precio (destildados): '+r.head[0].join(', ').replace(/\n/g,' '));
  ok(JSON.stringify(r.body)===JSON.stringify([["Gasa estéril","Descartables","UND","0","$0,00"],["Guantes","Descartables","par","5","$500,00"]]),'resumen respeta los filtros (sin Medicamentos)');
  ok(Math.abs(Object.values(r.columnStyles).reduce((a,c)=>a+c.cellWidth,0)-269)<0.01,'anchos del resumen suman 269');
  t=det();
  ok(JSON.stringify(t.head[0])===JSON.stringify(["Fecha","Insumo","Categoría","Cantidad","Monto"]),'detalle: solo las columnas elegidas');
  ok(t.body.length===1&&t.body[0][1]==='Guantes','detalle: solo salidas, sin traslados, sin Medicamentos');
  const all=pdf.texts.join(' | ');
  ok(all.includes('solo salidas · sin traslados · categorías: Descartables'),'deja escritos los filtros');
  ok(ctx._a.download==='entradas-salidas-cima-todas-2026-11-filtrado.pdf','archivo "filtrado"');

  console.log('Solo resumen');
  T.openMovsPdfOptions(); T._movsPdfSetContenido('resumen'); T._movsPdfAllCols(false);
  ok(!els.mpGenBtn.disabled&&els.mpSummary.textContent==='Se van a exportar 4 movimientos · resumen de 3 insumos','no exige columnas del detalle: '+els.mpSummary.textContent);
  ok(/data-col="fecha"[^>]*opacity:\.4/.test(els.mpCols.innerHTML)&&!/data-col="stockIni"[^>]*opacity/.test(els.mpCols.innerHTML),'marca como "no aplica" las columnas del detalle');
  pdf=null; T._movsPdfGenerate(); await tick();
  ok(pdf.tables.length===1&&JSON.stringify(res().head[0])==='["Insumo","Unidad","Entradas","Salidas"]','una sola tabla, sin las columnas destildadas');
  ok(!pdf.texts.some(x=>x.startsWith('ENTRADAS:')||x==='GASTO REAL DEL PERÍODO'),'sin barra de totales generales');
  ok(ctx._a.download==='entradas-salidas-cima-todas-2026-11-resumen.pdf','archivo "resumen"');

  console.log('Solo detalle = el PDF de antes');
  T.openMovsPdfOptions(); T._movsPdfSetContenido('detalle');
  pdf=null; T._movsPdfGenerate(); await tick();
  ok(pdf.tables.length===1&&JSON.stringify(pdf.tables[0].head[0])===JSON.stringify(OLD_HEAD),'una sola tabla: el detalle de siempre');
  ok(!pdf.texts.includes('RESUMEN POR INSUMO')&&!pdf.texts.includes('DETALLE DE MOVIMIENTOS'),'sin títulos de sección');
  ok(pdf.texts.some(x=>x.startsWith('ENTRADAS:')),'con su barra de totales');

  console.log('Insumos tildados sin movimientos en el mes');
  T._pracSupToggle('a',false); T._pracSupToggle('b',false); // queda solo Gasa
  pdf=null; await T.exportContableMovsPDF();
  ok(pdf&&pdf.tables.length===1&&res().body.length===1&&res().body[0][0]==='Gasa estéril','sale el resumen (con su stock) aunque no haya movimientos; sin tabla de detalle vacía');
  T._pracSupToggle('a',true); T._pracSupToggle('b',true);

  console.log('Reabrir arranca de cero');
  T.openMovsPdfOptions();
  ok(T.opts.contenido==='ambos'&&T.opts.tipo==='ambos'&&T.opts.traslados&&T.opts.catsOff.size===0&&T.opts.cols.size===14,'todo marcado (11 columnas + Stock inicial, Ajustes y Stock final)');
  console.log(`\n${pass} PASS · ${fail} FAIL`);process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exitCode=1;});
