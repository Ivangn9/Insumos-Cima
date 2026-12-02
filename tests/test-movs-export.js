// Control Contable → Entradas y Salidas: Excel y PDF con datos fijos.
// Modo "snap": guarda la primera hoja del Excel. Modo "check": compara contra
// la foto guardada (el formato de esa hoja no cambia) y prueba el PDF y el
// resumen por insumo (V6.17–6.18: tildado por insumo, stock actual).
const vm=require('vm'),fs=require('fs');const extract=require('./extract');
const [HTML,mode]=process.argv.slice(2);
const SNAP=require('path').join(__dirname,'fixtures','movs-excel-snapshot.json');
const names=['_pracMovList','_pracSupList','_pracMovExportData','exportContableMovsExcel','_monthLabel','fmt','fmtDate','_movsResumenPorInsumo',
  'exportContableMovsPDF','MOVS_PDF_COLS','_movsResCols','_movsPdfColStyles','_pdfMoney','_movsSucCorto','_movsPdfDefaults','_movsPdfApply',
  '_movsPdfFilterLabel','_pdfPalette','_pdfLoadLogo','_pdfDrawHeader','_pdfDrawMetaBox','_pdfDrawFooter','_pdfSave'];
const code=extract(HTML,names);
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  PASS ':'  FAIL ')+m);};
let pdf=null; const toasts=[]; let sheets=[];
class FakePDF{constructor(o){this.o=o;this.pages=1;this.texts=[];this.tables=[];this.internal={pageSize:{getWidth:()=>o.orientation==='landscape'?297:210,getHeight:()=>o.orientation==='landscape'?210:297},getNumberOfPages:()=>this.pages};this.lastAutoTable={finalY:60};pdf=this;}
  setFillColor(){}rect(){}setTextColor(){}setFontSize(){}setFont(){}setDrawColor(){}setLineWidth(){}roundedRect(){}line(){}addImage(){}
  addPage(){this.pages++;}setPage(){}text(t){this.texts.push(Array.isArray(t)?t.join(' '):String(t));}getTextWidth(t){return String(t).length*1.5;}splitTextToSize(t){return [t];}
  autoTable(o){this.tables.push(o);this.lastAutoTable={finalY:(o.startY||0)+8*o.body.length};}
  output(k,o){this.saved=o&&o.filename;return 'blob';}save(n){this.saved=n;}}
const ctx={console:{log(){},warn(){},error(){}},JSON,Math,Date,Object,Array,Set,Map,Promise,String,Number,Error,Intl,setTimeout,
  toast:m=>toasts.push(m),
  _piLoadScript:async()=>{},LIB_XLSX:{src:"x",sri:""},XLSX:{utils:{aoa_to_sheet:a=>{sheets.push(a);return {};},book_new:()=>({}),book_append_sheet(){}}},
  _downloadXlsxWorkbook(){},CENTERS:['GN','Sarmiento'],BRAND_THEMES:{GN:{nombre:'GN · Guardias Nacionales'},Sarmiento:{nombre:'Pedernera-Sarmiento'}},
  fetch:async()=>({ok:false}),FileReader:function(){},Image:function(){},
  navigator:{userAgent:'Mac'},URL:{createObjectURL:()=>'u',revokeObjectURL(){}},
  document:{createElement:()=>{const a={click(){},remove(){}};ctx._lastA=a;return a;},body:{appendChild(){}}},
  window:{jspdf:{jsPDF:FakePDF}}};
vm.createContext(ctx);
vm.runInContext(`
  let supplies=[{id:'a',name:'Guantes latex M',unit:'par',price:124.9,active:true},{id:'b',name:'Contraste Ultravist 370',unit:'fr',price:28857,active:true},
    {id:'c',name:'Barbijo',unit:'UND',price:50,active:true},{id:'d',name:'Gasa',unit:'UND',price:10,active:true,category:'Descartables'},
    {id:'z',name:'Viejo archivado',unit:'UND',price:1,active:false}];
  let cs={GN:{stock:{a:80,b:4,d:12},movements:[
     {id:'m1',supplyId:'a',supplyName:'Guantes latex M',type:'entrada',qty:100,date:'2026-11-03',time:'09:10',proveedorName:'Droguería Sur',note:'Pedido semanal',user:'ana@cima.com'},
     {id:'m2',supplyId:'a',supplyName:'Guantes latex M',type:'salida',qty:20,date:'2026-11-05',time:'11:00',note:'Pedido CRS · Ana',user:'ana@cima.com'},
     {id:'m3',supplyId:'b',supplyName:'Contraste Ultravist 370',type:'salida',qty:2,date:'2026-11-07',time:'08:00',traslado:true,user:'bob@cima.com'},
     {id:'m9',supplyId:'b',supplyName:'Contraste Ultravist 370',type:'salida',qty:1,date:'2026-10-30',time:'08:00'}]},
   Sarmiento:{stock:{a:5,b:9},movements:[{id:'m4',supplyId:'b',supplyName:'Contraste Ultravist 370',type:'salida',qty:3,date:'2026-11-04',time:'15:30',user:'carla@cima.com'},
     {id:'m5',supplyId:'c',supplyName:'Barbijo',type:'salida',qty:7,date:'2026-11-06',time:'10:00'}]}};
  let _pracMovCenter='Todas', _pracMovMes='2026-11', _pracSupExcluded=new Set(['c']), _pracSupQuery='';
  ${code}
  globalThis.T={exportContableMovsExcel, exportContableMovsPDF, _pracSupList, _pracMovExportData, _movsPdfDefaults,
    setCenter(c){_pracMovCenter=c}, setExcl(a){_pracSupExcluded=new Set(a)}};`,ctx);
(async()=>{
  await ctx.T.exportContableMovsExcel();
  const captured=sheets[0];
  if(mode==='snap'){ fs.writeFileSync(SNAP,JSON.stringify(captured)); console.log('foto del Excel guardada:',captured.length,'filas'); return; }
  const before=JSON.parse(fs.readFileSync(SNAP,'utf8'));
  ok(JSON.stringify(before)===JSON.stringify(captured),'Excel, 1ª hoja: EXACTAMENTE igual que antes (el insumo destildado no aparece)');

  console.log('Lista de insumos para tildar');
  const list=ctx.T._pracSupList();
  ok(JSON.stringify(list.map(r=>r.id).sort())==='["a","b","c","d"]','todos los activos (Gasa sin movimientos incluida), sin el archivado sin movimientos');
  const gasa=list.find(r=>r.id==='d');
  ok(gasa.ent===0&&gasa.sal===0&&gasa.stock.GN===12&&gasa.stock.Sarmiento===0,'insumo sin movimientos: 0 y 0, con su stock actual por sucursal');
  const gu=list.find(r=>r.id==='a');
  ok(gu.ent===100&&gu.sal===20&&gu.stock.GN===80&&gu.stock.Sarmiento===5,'Guantes: +100 −20, stock GN 80 / Sarmiento 5');
  ctx.T.setCenter('GN');
  ok(JSON.stringify(Object.keys(ctx.T._pracSupList().find(r=>r.id==='a').stock))==='["GN"]','con una sola sucursal, solo su stock');
  ctx.T.setCenter('Todas');

  console.log('Excel, hoja de resumen');
  const res=sheets[1];
  ok(JSON.stringify(res[3])===JSON.stringify(["Insumo","Categoría","Unidad","Entradas","Salidas","Traslados recibidos","Traslados enviados",
    "Stock actual GN","Stock actual Pedernera-Sarmiento","Stock actual total","Precio unitario","Gasto real"]),'columnas con stock por sucursal y total');
  const filas=res.slice(4).filter(r=>r.length===12);
  ok(JSON.stringify(filas)===JSON.stringify([
    ["Gasa","Descartables","UND",0,0,0,0,12,0,12,10,0],
    ["Contraste Ultravist 370","Sin categoría","fr",0,3,0,2,4,9,13,28857,3*28857],
    ["Guantes latex M","Sin categoría","par",100,20,0,0,80,5,85,124.9,20*124.9]]),'una fila por insumo tildado, con stock (calculado a mano); sin el destildado');
  ok(!res.some(r=>String(r[0]||'').toUpperCase().includes('TOTAL')),'sin totales generales');

  console.log('PDF');
  toasts.length=0; await ctx.T.exportContableMovsPDF();
  ok(pdf&&pdf.o.orientation==='landscape','A4 apaisado');
  const t=pdf.tables.find(x=>x.head[0][0]==='Fecha'), rt=pdf.tables[0];
  ok(t&&t.body.length===4,'detalle: los 4 movimientos de los insumos tildados (sin el destildado ni el de octubre)');
  ok(JSON.stringify(t.body.map(r=>r[3]))===JSON.stringify(captured.slice(4,8).map(r=>r[4])),'detalle en el mismo orden que el Excel');
  ok(t.body[1][0].startsWith('04/11/2026')&&t.body[1][1].includes('Pedernera-Sarmiento'),'fecha legible y sucursal');
  const H=rt.head[0], col=k=>H.indexOf(k);
  ok(JSON.stringify(H)===JSON.stringify(["Insumo","Unidad","Entradas","Salidas","Traslados\nrecibidos","Traslados\nenviados","Stock\nGN","Stock\nPedernera-\nSarmiento","Stock\ntotal","Precio unit.","Gasto real"]),'resumen: columnas por defecto con stock por sucursal y total ('+H.join('|').replace(/\n/g,' ')+')');
  ok(JSON.stringify(rt.body.map(r=>r[0]))==='["Gasa","Contraste Ultravist 370","Guantes latex M"]','resumen: los insumos tildados, también sin movimientos; sin fila de totales');
  ok(rt.body[2][col('Entradas')]==='100'&&rt.body[2][col('Salidas')]==='20'&&rt.body[1][col('Traslados\nenviados')]==='2'&&rt.body[2][col('Stock\ntotal')]==='85','resumen: cantidades y stock correctos');
  const num=x=>Number(String(x).replace(/\./g,'').replace(',','.'));
  const sumEnt=rt.body.reduce((a,r)=>a+num(r[col('Entradas')])+num(r[col('Traslados\nrecibidos')]),0);
  const sumSal=rt.body.reduce((a,r)=>a+num(r[col('Salidas')])+num(r[col('Traslados\nenviados')]),0);
  const detEnt=t.body.filter(r=>r[2]==='Entrada').reduce((a,r)=>a+num(r[4].split(' ')[0]),0), detSal=t.body.filter(r=>r[2]==='Salida').reduce((a,r)=>a+num(r[4].split(' ')[0]),0);
  ok(sumEnt===detEnt&&sumSal===detSal,'el resumen cuadra con el detalle (entradas '+sumEnt+'='+detEnt+', salidas '+sumSal+'='+detSal+')');
  ok(Math.abs(Object.values(rt.columnStyles).reduce((a,c)=>a+c.cellWidth,0)-269)<0.01,'anchos del resumen suman 269 mm');
  ok(rt.rowPageBreak==='avoid'&&rt.showHead==='everyPage','no parte filas y repite el encabezado');
  ok(pdf.texts.includes('RESUMEN POR INSUMO')&&pdf.texts.includes('DETALLE DE MOVIMIENTOS'),'títulos de las dos secciones');
  ok(pdf.texts.some(x=>x.startsWith('Stock actual: unidades en stock al momento')),'aclara que el stock es el actual');
  ok(ctx._lastA&&ctx._lastA.download==='entradas-salidas-cima-todas-2026-11.pdf','nombre de archivo');
  ok(toasts.some(x=>x.includes('PDF')&&x.includes('✓')),'avisa éxito');

  console.log('Columnas destildadas: no salen en ninguna parte');
  const o=ctx.T._movsPdfDefaults(); ['traslado','precio','stock','monto'].forEach(k=>o.cols.delete(k));
  pdf=null; await ctx.T.exportContableMovsPDF(o);
  const r2=pdf.tables[0].head[0], d2=pdf.tables.find(x=>x.head[0][0]==='Fecha').head[0];
  ok(JSON.stringify(r2)==='["Insumo","Unidad","Entradas","Salidas"]','resumen sin traslados, stock, precio ni gasto');
  ok(!d2.includes('Traslado')&&!d2.includes('Precio unit.')&&!d2.includes('Monto'),'detalle sin traslado, precio ni monto');

  console.log('Sin nada tildado');
  ctx.T.setExcl(['a','b','c','d']); toasts.length=0; pdf=null;
  await ctx.T.exportContableMovsPDF();
  ok(!pdf&&toasts.some(x=>x.includes('No hay insumos seleccionados')),'avisa y no genera');
  console.log(`\n${pass} PASS · ${fail} FAIL`);process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exitCode=1;});
