// Control Contable → Entradas y Salidas: Excel y PDF con datos fijos.
// Modo "snap": guarda la primera hoja del Excel. Modo "check": compara contra
// la foto guardada (el formato de esa hoja no cambia) y prueba el PDF y el
// resumen por insumo (V6.17–6.18: tildado por insumo; V6.19: stock inicial y
// final del mes, ajustes aparte).
const vm=require('vm'),fs=require('fs');const extract=require('./extract');
const [HTML,mode]=process.argv.slice(2);
const SNAP=require('path').join(__dirname,'fixtures','movs-excel-snapshot.json');
const names=['_pracMovList','_pracStockPeriodo','_pracSupList','_movsTipoLabel','_movsSigned','_movsResHead','_pracMovExportData','exportContableMovsExcel','_monthLabel','fmt','fmtDate','_movsResumenPorInsumo',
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
     {id:'m9',supplyId:'b',supplyName:'Contraste Ultravist 370',type:'salida',qty:1,date:'2026-10-30',time:'08:00'},
     {id:'m10',supplyId:'a',supplyName:'Guantes latex M',type:'salida',qty:10,date:'2026-12-02',time:'08:00'}]},
   Sarmiento:{stock:{a:5,b:9},movements:[{id:'m4',supplyId:'b',supplyName:'Contraste Ultravist 370',type:'salida',qty:3,date:'2026-11-04',time:'15:30',user:'carla@cima.com'},
     {id:'m5',supplyId:'c',supplyName:'Barbijo',type:'salida',qty:7,date:'2026-11-06',time:'10:00'}]}};
  let _pracMovCenter='Todas', _pracMovMes='2026-11', _pracSupExcluded=new Set(['c']), _pracSupQuery='';
  ${code}
  globalThis.T={exportContableMovsExcel, exportContableMovsPDF, _pracSupList, _pracMovExportData, _movsPdfDefaults,
    setCenter(c){_pracMovCenter=c}, setExcl(a){_pracSupExcluded=new Set(a)}, setMes(m){_pracMovMes=m},
    addMov(c,m,stock){ cs[c].movements.push(m); if(stock) Object.assign(cs[c].stock,stock); }};`,ctx);
(async()=>{
  await ctx.T.exportContableMovsExcel();
  const captured=sheets[0];
  if(mode==='snap'){ fs.writeFileSync(SNAP,JSON.stringify(captured)); console.log('foto del Excel guardada:',captured.length,'filas'); return; }
  const before=JSON.parse(fs.readFileSync(SNAP,'utf8'));
  ok(JSON.stringify(before)===JSON.stringify(captured),'Excel, 1ª hoja: EXACTAMENTE igual que antes (el insumo destildado no aparece)');

  console.log('Lista de insumos para tildar (stock inicial y final del mes)');
  const list=ctx.T._pracSupList();
  ok(JSON.stringify(list.map(r=>r.id).sort())==='["a","b","c","d"]','todos los activos (Gasa sin movimientos incluida), sin el archivado sin movimientos');
  const gasa=list.find(r=>r.id==='d');
  ok(gasa.ent===0&&gasa.sal===0&&gasa.ini.GN===12&&gasa.fin.GN===12&&gasa.ini.Sarmiento===0,'insumo sin movimientos: 0 y 0, mismo stock al inicio y al cierre');
  const gu=list.find(r=>r.id==='a');
  ok(gu.ent===100&&gu.sal===20&&gu.fin.GN===90&&gu.ini.GN===10&&gu.fin.Sarmiento===5,'Guantes: el cierre de noviembre NO es el stock de hoy (80): deshace la salida de diciembre → 90; inicio 10');
  const co=list.find(r=>r.id==='b');
  ok(co.ini.GN===6&&co.fin.GN===4&&co.ini.Sarmiento===12&&co.fin.Sarmiento===9,'Contraste: traslado y salidas del mes por sucursal (GN 6→4, Sarmiento 12→9)');
  const bar=list.find(r=>r.id==='c');
  ok(bar.ini.Sarmiento===7&&bar.fin.Sarmiento===0,'Barbijo: salió todo en el mes (7→0)');
  ctx.T.setMes('2026-10');
  const oct=ctx.T._pracSupList().find(r=>r.id==='b');
  ok(oct.fin.GN===6&&oct.ini.GN===7&&oct.sal===1,'octubre: su cierre es el inicio de noviembre (6) y su inicio 7');
  ctx.T.setMes('2026-12');
  const dic=ctx.T._pracSupList().find(r=>r.id==='a');
  ok(dic.ini.GN===90&&dic.fin.GN===80,'diciembre (mes en curso): cierre = stock de hoy');
  ctx.T.setMes('2026-11');
  ctx.T.setCenter('GN');
  ok(JSON.stringify(Object.keys(ctx.T._pracSupList().find(r=>r.id==='a').fin))==='["GN"]','con una sola sucursal, solo su stock');
  ctx.T.setCenter('Todas');

  console.log('Excel, hoja de resumen');
  const res=sheets[1];
  ok(JSON.stringify(res[3])===JSON.stringify(["Insumo","Categoría","Unidad","Stock inicial GN","Stock inicial Pedernera-Sarmiento","Stock inicial total",
    "Entradas","Salidas","Traslados recibidos","Traslados enviados","Ajustes","Stock final GN","Stock final Pedernera-Sarmiento","Stock final total","Precio unitario","Gasto real"]),'columnas: stock inicial, movimientos, ajustes y stock final');
  const filas=res.slice(4).filter(r=>r.length===16);
  ok(JSON.stringify(filas)===JSON.stringify([
    ["Gasa","Descartables","UND",12,0,12,0,0,0,0,0,12,0,12,10,0],
    ["Contraste Ultravist 370","Sin categoría","fr",6,12,18,0,3,0,2,0,4,9,13,28857,3*28857],
    ["Guantes latex M","Sin categoría","par",10,5,15,100,20,0,0,0,90,5,95,124.9,20*124.9]]),'una fila por insumo tildado (calculado a mano); sin el destildado');
  ok(filas.every(r=>r[5]+r[6]-r[7]+r[8]-r[9]+r[10]===r[13]),'en cada fila: inicial + entradas − salidas ± traslados ± ajustes = final');
  ok(!res.some(r=>String(r[0]||'').toUpperCase().includes('TOTAL')),'sin totales generales');

  console.log('PDF');
  toasts.length=0; await ctx.T.exportContableMovsPDF();
  ok(pdf&&pdf.o.orientation==='landscape','A4 apaisado');
  const t=pdf.tables.find(x=>x.head[0][0]==='Fecha'), rt=pdf.tables[0];
  ok(t&&t.body.length===4,'detalle: los 4 movimientos de los insumos tildados (sin el destildado ni los de otros meses)');
  ok(JSON.stringify(t.body.map(r=>r[3]))===JSON.stringify(captured.slice(4,8).map(r=>r[4])),'detalle en el mismo orden que el Excel');
  ok(t.body[1][0].startsWith('04/11/2026')&&t.body[1][1].includes('Pedernera-Sarmiento'),'fecha legible y sucursal');
  const cellTxt=c=>typeof c==='string'?c:c.content;
  ok(JSON.stringify(rt.head[0].map(cellTxt))===JSON.stringify(["Insumo","Unidad","Stock inicial","Entradas","Salidas","Traslados\nrecibidos","Traslados\nenviados","Ajustes","Stock final","Precio unit.","Gasto real"])
    &&rt.head[0][2].colSpan===3&&rt.head[0][8].colSpan===3&&rt.head[0][0].rowSpan===2,'resumen: encabezado agrupado "Stock inicial" / "Stock final" (3 columnas cada uno)');
  ok(JSON.stringify(rt.head[1])===JSON.stringify(["GN","Sarmiento","Total","GN","Sarmiento","Total"]),'segundo renglón: sucursales y total');
  ok(rt.body.every(r=>r.length===15),'15 columnas por fila');
  ok(JSON.stringify(rt.body.map(r=>r[0]))==='["Gasa","Contraste Ultravist 370","Guantes latex M"]','resumen: los insumos tildados, también sin movimientos; sin fila de totales');
  const num=x=>{ const v=String(x).replace(/\./g,'').replace(',','.').replace('−','-').replace('+',''); return Number(v); };
  const g=rt.body[2];
  ok(g[2]==='10'&&g[4]==='15'&&g[5]==='100'&&g[6]==='20'&&g[10]==='90'&&g[12]==='95','Guantes: inicial 10 (total 15), +100 −20, final 90 (total 95)');
  ok(rt.body.every(r=>num(r[4])+num(r[5])-num(r[6])+num(r[7])-num(r[8])+num(r[9])===num(r[12])),'PDF: la cuenta cierra en cada insumo');
  const sumEnt=rt.body.reduce((a,r)=>a+num(r[5])+num(r[7]),0), sumSal=rt.body.reduce((a,r)=>a+num(r[6])+num(r[8]),0);
  const detEnt=t.body.filter(r=>r[2]==='Entrada').reduce((a,r)=>a+num(r[4].split(' ')[0]),0), detSal=t.body.filter(r=>r[2]==='Salida').reduce((a,r)=>a+num(r[4].split(' ')[0]),0);
  ok(sumEnt===detEnt&&sumSal===detSal,'el resumen cuadra con el detalle (entradas '+sumEnt+'='+detEnt+', salidas '+sumSal+'='+detSal+')');
  ok(Math.abs(Object.values(rt.columnStyles).reduce((a,c)=>a+c.cellWidth,0)-269)<0.01,'anchos del resumen suman 269 mm');
  ok(rt.rowPageBreak==='avoid'&&rt.showHead==='everyPage','no parte filas y repite el encabezado');
  ok(pdf.texts.includes('RESUMEN POR INSUMO')&&pdf.texts.includes('DETALLE DE MOVIMIENTOS'),'títulos de las dos secciones');
  ok(pdf.texts.some(x=>x.includes('Stock inicial y final: unidades al empezar y al terminar el mes')),'aclara qué es el stock inicial y final');
  ok(ctx._lastA&&ctx._lastA.download==='entradas-salidas-cima-todas-2026-11.pdf','nombre de archivo');
  ok(toasts.some(x=>x.includes('PDF')&&x.includes('✓')),'avisa éxito');

  console.log('Una sola sucursal: sin agrupar');
  ctx.T.setCenter('GN'); pdf=null; await ctx.T.exportContableMovsPDF();
  ok(JSON.stringify(pdf.tables[0].head)===JSON.stringify([["Insumo","Unidad","Stock\ninicial","Entradas","Salidas","Traslados\nrecibidos","Traslados\nenviados","Ajustes","Stock\nfinal","Precio unit.","Gasto real"]]),'un renglón: Stock inicial / Stock final');
  ctx.T.setCenter('Todas');

  console.log('Ajustes (V6.19): cuentan para el stock, no como compra, consumo ni gasto');
  ctx.T.addMov('GN',{id:'aj1',supplyId:'d',supplyName:'Gasa',type:'entrada',qty:3,ajuste:true,date:'2026-11-10',time:'10:00',note:'Ajuste manual de stock (12 → 15)'},{d:15});
  ctx.T.addMov('GN',{id:'aj2',supplyId:'a',supplyName:'Guantes latex M',type:'salida',qty:2,ajuste:true,date:'2026-11-12',time:'10:00',note:'Lote eliminado'},{a:78});
  const dA=ctx.T._pracMovExportData();
  ok(dA.ent===100&&dA.sal===25&&dA.aj===1,'totales: entradas y salidas sin ajustes, ajustes aparte (neto +1)');
  ok(Math.abs(dA.monto-(20*124.9+3*28857))<0.001,'el gasto real no incluye el ajuste');
  const lA=ctx.T._pracSupList();
  const gA=lA.find(r=>r.id==='d'), uA=lA.find(r=>r.id==='a');
  ok(gA.ent===0&&gA.aj===3&&gA.ini.GN===12&&gA.fin.GN===15,'Gasa: entradas 0, ajuste +3, 12 → 15');
  ok(uA.sal===20&&uA.aj===-2&&uA.ini.GN===10&&uA.fin.GN===88,'Guantes: salidas 20 (sin el ajuste), ajuste −2, 10 → 88');
  pdf=null; sheets=[]; await ctx.T.exportContableMovsPDF();
  const rA=pdf.tables[0].body, tA=pdf.tables.find(x=>x.head[0][0]==='Fecha').body;
  ok(rA[0][9]==='+3'&&rA[2][9]==='-2','resumen: columna Ajustes con signo (guion común: la fuente del PDF no tiene "−")');
  ok(rA.every(r=>num(r[4])+num(r[5])-num(r[6])+num(r[7])-num(r[8])+num(r[9])===num(r[12])),'con ajustes la cuenta sigue cerrando en cada insumo');
  ok(tA.some(r=>r[2]==='Ajuste +')&&tA.some(r=>r[2]==='Ajuste -'),'detalle: tipo "Ajuste +" / "Ajuste -"');
  ok(!pdf.texts.concat(rA.flat(),tA.flat()).some(x=>/[→−]/.test(String(x))),'el PDF no usa caracteres que su fuente no tiene (→, −)');
  ok(tA.filter(r=>r[2].startsWith('Ajuste')).every(r=>r[7]==='—'),'detalle: el ajuste no tiene monto');
  ok(pdf.texts.some(x=>x.startsWith('AJUSTES: +1')),'barra de totales: ajustes aparte');
  await ctx.T.exportContableMovsExcel();
  ok(sheets[0].some(r=>r[3]==='Ajuste (+)')&&sheets[0].some(r=>r[3]==='Ajuste (−)')&&sheets[0].some(r=>r[3]==='Ajustes de stock (neto)'&&r[4]===1),'Excel: tipo de ajuste y total neto aparte');

  console.log('Columnas destildadas: no salen en ninguna parte');
  const o=ctx.T._movsPdfDefaults(); ['traslado','precio','stockIni','stockFin','ajuste','monto'].forEach(k=>o.cols.delete(k));
  pdf=null; await ctx.T.exportContableMovsPDF(o);
  const r2=pdf.tables[0].head, d2=pdf.tables.find(x=>x.head[0][0]==='Fecha').head[0];
  ok(JSON.stringify(r2)==='[["Insumo","Unidad","Entradas","Salidas"]]','resumen sin traslados, stock, ajustes, precio ni gasto');
  ok(!d2.includes('Traslado')&&!d2.includes('Precio unit.')&&!d2.includes('Monto'),'detalle sin traslado, precio ni monto');

  console.log('Sin nada tildado');
  ctx.T.setExcl(['a','b','c','d']); toasts.length=0; pdf=null;
  await ctx.T.exportContableMovsPDF();
  ok(!pdf&&toasts.some(x=>x.includes('No hay insumos seleccionados')),'avisa y no genera');
  console.log(`\n${pass} PASS · ${fail} FAIL`);process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exitCode=1;});
