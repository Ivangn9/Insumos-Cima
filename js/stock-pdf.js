// Stock de Insumos CIMA — piezas comunes de PDF + PDF de Entradas y Salidas
// (Control Contable). Separado de stock-insumos.html en V6.16 sin cambiar
// una línea de código. Se carga ANTES del script principal: solo declara
// funciones/constantes; usa en tiempo de ejecución globales del principal
// (_pracMovExportData, toast, fmtDate, …).

// ─── Piezas comunes de los PDF (mismo armado visual que el reporte de stock
// y el PDF contable: cabecera azul marino con logo, caja de datos, tablas con
// encabezado azul marino y filas alternadas, pie con número de página). Por
// ahora las usa exportContableMovsPDF; los PDF anteriores siguen con su
// código propio, intacto. ─────────────────────────────────────────────────
const _pdfPalette={navy:[15,35,80],blue:[0,113,227],blueLight:[0,90,180],dark:[28,28,30],gray2:[100,100,112],gray3:[155,155,168],
  bgLight:[245,247,252],bgBlue:[236,244,255],border:[208,220,238],white:[255,255,255],green:[26,143,60],red:[200,40,30]};
async function _pdfLoadLogo(){
  try{
    const resp=await fetch("logo.png");
    if(!resp.ok) return null;
    const blob=await resp.blob();
    const data=await new Promise(res=>{const r=new FileReader();r.onload=e=>res(e.target.result);r.readAsDataURL(blob);});
    return await new Promise(res=>{
      const img=new Image();
      img.onload=()=>{const maxH=16,maxW=42;const ratio=img.naturalWidth/img.naturalHeight;res({data,h:maxH,w:Math.min(maxW,maxH*ratio)});};
      img.onerror=()=>res(null); img.src=data;
    });
  }catch(e){ return null; }
}
// Dibuja la cabecera y devuelve la posición vertical donde sigue el contenido.
function _pdfDrawHeader(doc,{logo,title,subtitle,right}){
  const C=_pdfPalette, pageW=doc.internal.pageSize.getWidth(), mg=14, headerH=32;
  doc.setFillColor(...C.navy);doc.rect(0,0,pageW,headerH,"F");
  doc.setFillColor(...C.blue);doc.rect(0,headerH-1.8,pageW,1.8,"F");
  let titleX=mg;
  if(logo&&logo.w>0){try{doc.addImage(logo.data,"PNG",mg,(headerH-1.8-logo.h)/2,logo.w,logo.h,undefined,"FAST");titleX=mg+logo.w+7;}catch(e){}}
  doc.setTextColor(...C.white);doc.setFontSize(15.5);doc.setFont("helvetica","bold");
  doc.text(title,titleX,headerH*0.43);
  doc.setFontSize(7.5);doc.setFont("helvetica","normal");doc.setTextColor(170,200,240);
  doc.text(subtitle,titleX,headerH*0.71);
  if(right){doc.setFontSize(7);doc.setTextColor(130,170,220);doc.text(right,pageW-mg,headerH*0.55,{align:"right"});}
  return headerH+9;
}
// Caja de datos (etiqueta chica azul + valor) en columnas iguales.
function _pdfDrawMetaBox(doc,y,items){
  const C=_pdfPalette, pageW=doc.internal.pageSize.getWidth(), mg=14, boxH=20;
  doc.setFillColor(...C.bgLight);doc.setDrawColor(...C.border);doc.setLineWidth(0.3);
  doc.roundedRect(mg,y,pageW-mg*2,boxH,2,2,"FD");
  const colW=(pageW-mg*2)/items.length;
  items.forEach((item,i)=>{
    const ix=mg+i*colW+5;
    doc.setFontSize(6);doc.setFont("helvetica","bold");doc.setTextColor(...C.blue);
    doc.text(item.label,ix,y+6.5);
    doc.setFontSize(8.6);doc.setFont("helvetica","bold");doc.setTextColor(...C.dark);
    doc.text(item.val,ix,y+13.5,{maxWidth:colW-8});
    if(i<items.length-1){doc.setDrawColor(...C.border);doc.setLineWidth(0.3);doc.line(mg+colW*(i+1),y+4,mg+colW*(i+1),y+boxH-4);}
  });
  return y+boxH+10;
}
function _pdfDrawFooter(doc,label){
  const C=_pdfPalette, pageW=doc.internal.pageSize.getWidth(), pageH=doc.internal.pageSize.getHeight(), mg=14;
  const pageCount=doc.internal.getNumberOfPages();
  for(let i=1;i<=pageCount;i++){
    doc.setPage(i);
    doc.setFillColor(...C.blue);doc.rect(mg,pageH-10,4,0.8,"F");
    doc.setDrawColor(...C.border);doc.setLineWidth(0.25);doc.line(mg+6,pageH-9.6,pageW-mg,pageH-9.6);
    doc.setFontSize(7);doc.setFont("helvetica","bold");doc.setTextColor(...C.blue);
    doc.text("CIMA",mg,pageH-5.5);
    doc.setFont("helvetica","normal");doc.setTextColor(...C.gray3);
    doc.text(" · "+label+" · "+new Date().getFullYear(),mg+8.5,pageH-5.5);
    doc.setFont("helvetica","bold");doc.setTextColor(...C.gray2);
    doc.text("Página "+i+" de "+pageCount,pageW-mg,pageH-5.5,{align:"right"});
  }
}
function _pdfSave(doc,filename){
  const isIOS=/iPad|iPhone|iPod/.test(navigator.userAgent)&&!window.MSStream;
  if(isIOS){doc.output("dataurlnewwindow",{filename});return;}
  const blob=doc.output("blob");const url=URL.createObjectURL(blob);
  const a=document.createElement("a");a.href=url;a.download=filename;
  document.body.appendChild(a);a.click();
  setTimeout(()=>{URL.revokeObjectURL(url);a.remove();},2000);
}

// Dinero en los PDF contables: siempre con 2 decimales ($3.351.852,70; antes
// salía "$3.351.852,7" o "$276.225"), como lo espera un estudio contable.
function _pdfMoney(n){ return "$"+Number(n||0).toLocaleString("es-AR",{minimumFractionDigits:2,maximumFractionDigits:2}); }

// ─── PDF de Entradas y Salidas: columnas y filtros elegibles ──────────────
// Nombre corto de sucursal para la tabla (el completo ya figura en la caja de
// datos): un nombre largo partía cada fila en dos renglones.
function _movsSucCorto(c){ return c==="GN"?"GN":((BRAND_THEMES[c]&&BRAND_THEMES[c].nombre)||c||""); }
// Columnas disponibles, en el orden en que aparecen. `w` = ancho base en mm
// (con todas las de def:true suman 269, el ancho útil del A4 apaisado); al
// elegir menos columnas los anchos se reparten proporcionalmente.
const MOVS_PDF_COLS=[
  {key:"fecha",     label:"Fecha y hora",       head:"Fecha",        w:28, val:it=>fmtDate(it.m.date)+(it.m.time?" "+it.m.time:"")},
  {key:"sucursal",  label:"Sucursal",           head:"Sucursal",     w:29, val:it=>_movsSucCorto(it.m._center)},
  {key:"tipo",      label:"Tipo",               head:"Tipo",         w:15, val:it=>_movsTipoLabel(it.m)},
  {key:"insumo",    label:"Nombre del insumo",  head:"Insumo",       w:51, val:it=>it.m.supplyName||""},
  {key:"categoria", label:"Categoría",          head:"Categoría",    w:26, def:false, val:it=>it.cat},
  {key:"cantidad",  label:"Cantidad",           head:"Cantidad",     w:18, halign:"center", val:it=>(it.m.qty||0)+" "+it.unit},
  {key:"precio",    label:"Precio unitario",    head:"Precio unit.", w:21, halign:"right",  val:it=>it.precio>0?_pdfMoney(it.precio):"—"},
  {key:"monto",     label:"Monto",              head:"Monto",        w:22, halign:"right",  val:it=>it.esGasto?_pdfMoney(it.rowMonto):"—"},
  {key:"traslado",  label:"Traslado",           head:"Traslado",     w:17, halign:"center", val:it=>it.m.traslado?"Sí":"—"},
  {key:"proveedor", label:"Proveedor",          head:"Proveedor",    w:26, val:it=>it.m.proveedorName||""},
  {key:"nota",      label:"Nota",               head:"Nota",         w:24, val:it=>String(it.m.note||"").replace(/→/g,"->").replace(/−/g,"-")}, // la fuente del PDF no tiene "→" ni "−"
  {key:"usuario",   label:"Usuario",            head:"Usuario",      w:18, val:it=>(it.m.user||"").split("@")[0]},
  // Solo del resumen por insumo (no es un dato de cada movimiento) — V6.19
  {key:"stockIni",  label:"Stock inicial",      soloResumen:true},
  {key:"ajuste",    label:"Ajustes",            soloResumen:true},
  {key:"stockFin",  label:"Stock final",        soloResumen:true},
];
// Tipo de un movimiento para mostrar: los ajustes (V6.19) no son ni compra ni consumo
// (con guion común: la fuente del PDF no tiene el signo menos tipográfico "−")
function _movsTipoLabel(m){ return m.ajuste?(m.type==="entrada"?"Ajuste +":"Ajuste -"):(m.type==="entrada"?"Entrada":"Salida"); }
// Número con signo (ajustes): +3 / -2 / 0
function _movsSigned(n){ n=Number(n)||0; return n>0?"+"+fmt(n):n<0?"-"+fmt(-n):"0"; }
// Columnas que solo tienen sentido en el detalle (una fila = un movimiento)
const MOVS_SOLO_DETALLE=["fecha","sucursal","tipo","cantidad","proveedor","nota","usuario"];
// ─── Resumen por insumo (V6.17, pedido del estudio contable) ─────────────
// Una fila por insumo con cuánto ENTRÓ y cuánto SALIÓ en los movimientos
// dados (los mismos del detalle: tildados del mes/sucursal y filtrados).
// Los traslados entre sucursales van en columnas aparte: no son compras ni
// consumo. Gasto real = mismo criterio que el detalle (salidas que no son
// traslado × precio). SIN totales generales ni subtotales: cada insumo por
// separado, ordenado por categoría y nombre. Lo usan el PDF y el Excel.
// V6.18: `base` = insumos tildados en la pantalla: salen en el resumen aunque
// en el período no hayan tenido movimientos. V6.19: traen el stock al inicio
// y al cierre del mes (ini/fin por sucursal); los ajustes van aparte (aj, neto).
function _movsResumenPorInsumo(items,base){
  const map=new Map();
  (base||[]).forEach(function(b){
    map.set(b.id,{supplyId:b.id,name:b.name,cat:b.cat,unit:b.unit,precio:b.precio,ini:b.ini||{},fin:b.fin||{},fromBase:true,ent:0,sal:0,trasIn:0,trasOut:0,aj:0,gasto:0,movs:0});
  });
  items.forEach(function(it){
    const m=it.m, key=m.supplyId||("nombre:"+(m.supplyName||""));
    let r=map.get(key);
    if(!r){ r={supplyId:m.supplyId||"",name:"",cat:it.cat,unit:it.unit,precio:it.precio,ini:{},fin:{},ent:0,sal:0,trasIn:0,trasOut:0,aj:0,gasto:0,movs:0}; map.set(key,r); }
    if(!r.fromBase&&m.supplyName) r.name=m.supplyName; // sin catálogo: queda el nombre más reciente (orden cronológico)
    const q=Number(m.qty)||0;
    if(m.traslado){ if(m.type==="entrada") r.trasIn+=q; else r.trasOut+=q; }
    else if(m.ajuste) r.aj+=m.type==="entrada"?q:-q;
    else if(m.type==="entrada") r.ent+=q; else r.sal+=q;
    if(it.esGasto) r.gasto+=it.rowMonto;
    r.movs++;
  });
  return [...map.values()].sort(function(a,b){ return a.cat.localeCompare(b.cat,"es")||a.name.localeCompare(b.name,"es"); });
}
// Columnas del resumen (V6.18): siguen los filtros (solo entradas → sin
// salidas ni gasto; sin traslados → sin esas columnas) Y las columnas elegidas
// en la ventana (Categoría, Traslado, Stock inicial, Ajustes, Stock final,
// Precio unitario, Monto = gasto real). Insumo, unidad, entradas y salidas van
// siempre. V6.19: orden contable — stock inicial, lo que entró/salió en el mes,
// ajustes y stock final. Con las dos sucursales, el stock va por sucursal +
// total bajo un encabezado agrupado (`group`).
function _movsResCols(o,centers){
  const has=k=>o.cols.has(k), cols=[], cs_=centers||[], multi=cs_.length>1;
  const sumC=obj=>cs_.reduce((a,c)=>a+((obj||{})[c]||0),0);
  const stockCols=(key,titulo,campo)=>{
    if(!multi){ cols.push({key:key+"_"+(cs_[0]||""),head:titulo.replace(" ","\n"),w:17,halign:"center",val:r=>fmt(sumC(r[campo]))}); return; }
    // bajo el título del grupo alcanza con el nombre corto (el completo está en la caja de datos)
    cs_.forEach(c=>cols.push({key:key+"_"+c,group:titulo,head:c==="GN"?"GN":"Sarmiento",w:16,halign:"center",val:r=>fmt((r[campo]||{})[c]||0)}));
    cols.push({key:key+"_total",group:titulo,head:"Total",w:14,halign:"center",val:r=>fmt(sumC(r[campo]))});
  };
  cols.push({key:"insumo",head:"Insumo",w:54,val:r=>r.name});
  if(has("categoria")) cols.push({key:"cat",head:"Categoría",w:28,val:r=>r.cat});
  cols.push({key:"unidad",head:"Unidad",w:15,halign:"center",val:r=>r.unit});
  if(has("stockIni")) stockCols("stockIni","Stock inicial","ini");
  if(o.tipo!=="salida") cols.push({key:"ent",head:"Entradas",w:17,halign:"center",val:r=>fmt(r.ent)});
  if(o.tipo!=="entrada") cols.push({key:"sal",head:"Salidas",w:17,halign:"center",val:r=>fmt(r.sal)});
  if(o.traslados&&has("traslado")){
    if(o.tipo!=="salida") cols.push({key:"tin",head:"Traslados\nrecibidos",w:19,halign:"center",val:r=>fmt(r.trasIn)});
    if(o.tipo!=="entrada") cols.push({key:"tout",head:"Traslados\nenviados",w:19,halign:"center",val:r=>fmt(r.trasOut)});
  }
  if(has("ajuste")) cols.push({key:"aj",head:"Ajustes",w:16,halign:"center",val:r=>_movsSigned(r.aj)});
  if(has("stockFin")) stockCols("stockFin","Stock final","fin");
  if(has("precio")) cols.push({key:"precio",head:"Precio unit.",w:22,halign:"right",val:r=>r.precio>0?_pdfMoney(r.precio):"—"});
  if(has("monto")&&o.tipo!=="entrada") cols.push({key:"gasto",head:"Gasto real",w:24,halign:"right",val:r=>_pdfMoney(r.gasto)});
  return cols;
}
// Encabezado de autotable para columnas con `group`: dos renglones (el grupo
// abarca sus columnas; las columnas sin grupo ocupan los dos renglones).
function _movsResHead(cols){
  if(!cols.some(c=>c.group)) return [cols.map(c=>c.head)];
  const r0=[], r1=[];
  cols.forEach((c,i)=>{
    if(!c.group){ r0.push({content:c.head,rowSpan:2}); return; }
    if(i===0||cols[i-1].group!==c.group){
      let n=0; while(i+n<cols.length&&cols[i+n].group===c.group) n++;
      r0.push({content:c.group,colSpan:n});
    }
    r1.push(c.head);
  });
  return [r0,r1];
}
// Anchos proporcionales al ancho base que suman exactamente `usable` (la
// última columna absorbe el redondeo) — mismo criterio que el detalle.
function _movsPdfColStyles(cols,usable){
  const baseW=cols.reduce((a,c)=>a+c.w,0), st={}; let acc=0;
  cols.forEach((c,i)=>{
    const w=i<cols.length-1?Math.floor(c.w*usable/baseW*10)/10:Math.round((usable-acc)*10)/10;
    acc+=w; st[i]=Object.assign({cellWidth:w},c.halign?{halign:c.halign}:{});
  });
  return st;
}
// Opciones por defecto: resumen por insumo + el detalle de siempre (todas las
// columnas originales, todos los movimientos tildados). La categoría es opcional.
function _movsPdfDefaults(){
  return {contenido:"ambos", tipo:"ambos", traslados:true, catsOff:new Set(), cols:new Set(MOVS_PDF_COLS.filter(c=>c.def!==false).map(c=>c.key))};
}
// Aplica los filtros a los datos compartidos y recalcula los totales sobre lo filtrado.
function _movsPdfApply(d,o){
  const items=d.items.filter(it=>
    (o.tipo==="ambos"||it.m.type===o.tipo) &&
    (o.traslados||!it.m.traslado) &&
    !o.catsOff.has(it.cat));
  let ent=0,sal=0,aj=0,monto=0;
  items.forEach(it=>{
    if(it.m.ajuste) aj+=it.m.type==="entrada"?it.m.qty:-it.m.qty;
    else if(it.m.type==="entrada") ent+=it.m.qty; else sal+=it.m.qty;
    if(it.esGasto) monto+=it.rowMonto;
  });
  const supRows=(d.supRows||[]).filter(r=>!o.catsOff.has(r.cat));
  return Object.assign({},d,{items,ent,sal,aj,monto,supRows});
}
// Texto de los filtros aplicados (vacío si no hay ninguno), para dejarlo escrito en el PDF.
function _movsPdfFilterLabel(o,allCats){
  const p=[];
  if(o.tipo==="entrada") p.push("solo entradas");
  if(o.tipo==="salida") p.push("solo salidas");
  if(!o.traslados) p.push("sin traslados");
  const on=allCats.filter(c=>!o.catsOff.has(c));
  if(on.length<allCats.length) p.push("categorías: "+on.join(", "));
  return p.join(" · ");
}

// ── Ventana de opciones ──
let _movsPdfOpts=null, _movsPdfCats=[];
function openMovsPdfOptions(){
  const d=_pracMovExportData();
  if(!d.items.length&&!(d.supRows||[]).length){toast("⚠️ No hay insumos seleccionados para exportar");return;}
  _movsPdfOpts=_movsPdfDefaults(); // siempre arranca con todo: se elige para ESTE PDF
  _movsPdfCats=[...new Set(d.items.map(it=>it.cat).concat((d.supRows||[]).map(r=>r.cat)))].sort((a,b)=>a.localeCompare(b,"es"));
  document.getElementById("mpTraslados").checked=true;
  _movsPdfRender();
  document.getElementById("movsPdfModal").classList.add("open");
}
function closeMovsPdfModal(e){
  if(e&&e.target!==e.currentTarget) return;
  document.getElementById("movsPdfModal").classList.remove("open");
}
function _movsPdfRender(){
  const o=_movsPdfOpts; if(!o) return;
  document.querySelectorAll("#mpContenido .rep-pill").forEach(b=>b.classList.toggle("active",b.dataset.cont===o.contenido));
  // Las columnas valen para todo el PDF; las que no aplican al contenido elegido se ven apagadas
  const noAplica=c=>(o.contenido==="resumen"&&MOVS_SOLO_DETALLE.includes(c.key))||(o.contenido==="detalle"&&c.soloResumen);
  document.querySelectorAll("#mpTipo .rep-pill").forEach(b=>b.classList.toggle("active",b.dataset.tipo===o.tipo));
  document.getElementById("mpCats").innerHTML=_movsPdfCats.map(c=>
    `<span class="fmt-pill${o.catsOff.has(c)?"":" active"}" data-cat="${escAttr(c)}" onclick="_movsPdfToggleCat(this.dataset.cat)">${escHtml(c)}</span>`).join("");
  document.getElementById("mpCols").innerHTML=MOVS_PDF_COLS.map(c=>
    `<span class="fmt-pill${o.cols.has(c.key)?" active":""}" data-col="${escAttr(c.key)}" onclick="_movsPdfToggleCol(this.dataset.col)"${noAplica(c)?' style="opacity:.4" title="No aplica a este contenido"':''}>${escHtml(c.label)}</span>`).join("");
  // Resumen en vivo + validación
  const f=_movsPdfApply(_pracMovExportData(),o);
  const sum=document.getElementById("mpSummary"), btn=document.getElementById("mpGenBtn");
  let msg, ok=true;
  const conDetalle=o.contenido!=="resumen", conResumen=o.contenido!=="detalle";
  const detCols=MOVS_PDF_COLS.filter(c=>o.cols.has(c.key)&&!c.soloResumen).length;
  if(conDetalle&&!conResumen&&!detCols){ msg="⚠️ Elegí al menos una columna del detalle"; ok=false; }
  else if(!conResumen&&!f.items.length){ msg="⚠️ Ningún movimiento coincide con estos filtros"; ok=false; }
  else if(conResumen&&!f.items.length&&!f.supRows.length){ msg="⚠️ Ningún insumo coincide con estos filtros"; ok=false; }
  else{
    const nIns=conResumen?_movsResumenPorInsumo(f.items,f.supRows).length:0;
    msg=`Se van a exportar ${f.items.length} movimiento${f.items.length!==1?"s":""}`
      +(conResumen?` · resumen de ${nIns} insumo${nIns!==1?"s":""}`:"")
      +(conDetalle?` · ${detCols} columna${detCols!==1?"s":""} en el detalle`:"");
  }
  sum.textContent=msg; sum.classList.toggle("warn",!ok);
  btn.disabled=!ok; btn.style.opacity=ok?"":".5";
}
function _movsPdfSetContenido(c){ _movsPdfOpts.contenido=c; _movsPdfRender(); }
function _movsPdfSetTipo(t){ _movsPdfOpts.tipo=t; _movsPdfRender(); }
function _movsPdfSetTraslados(v){ _movsPdfOpts.traslados=v; _movsPdfRender(); }
function _movsPdfToggleCat(c){ const s=_movsPdfOpts.catsOff; if(s.has(c)) s.delete(c); else s.add(c); _movsPdfRender(); }
function _movsPdfAllCats(on){ _movsPdfOpts.catsOff=on?new Set():new Set(_movsPdfCats); _movsPdfRender(); }
function _movsPdfToggleCol(k){ const s=_movsPdfOpts.cols; if(s.has(k)) s.delete(k); else s.add(k); _movsPdfRender(); }
function _movsPdfAllCols(on){ _movsPdfOpts.cols=on?new Set(MOVS_PDF_COLS.map(c=>c.key)):new Set(); _movsPdfRender(); }
function _movsPdfGenerate(){
  const o=_movsPdfOpts; if(!o) return;
  closeMovsPdfModal();
  exportContableMovsPDF(o);
}

// Mismos datos que exportContableMovsExcel (vía _pracMovExportData), en PDF,
// con los filtros y columnas elegidos en la ventana de opciones (sin opciones
// = todo, igual que siempre). A4 apaisado; el encabezado de la tabla se repite
// en cada hoja y ni las filas ni la barra de totales se parten entre hojas.
async function exportContableMovsPDF(opts){
  const o=opts||_movsPdfDefaults();
  const base=_pracMovExportData();
  if(!base.items.length&&!(base.supRows||[]).length){toast("⚠️ No hay insumos seleccionados para exportar");return;}
  const allCats=[...new Set(base.items.map(it=>it.cat))].sort((a,b)=>a.localeCompare(b,"es"));
  const d=_movsPdfApply(base,o);
  const cols=MOVS_PDF_COLS.filter(c=>o.cols.has(c.key)&&!c.soloResumen);
  const conResumen=o.contenido!=="detalle";
  // El detalle va si se eligió y hay movimientos (con "resumen + detalle" y ningún movimiento, sale solo el resumen)
  const conDetalle=o.contenido!=="resumen"&&d.items.length>0&&cols.length>0;
  if(o.contenido==="detalle"&&!d.items.length){toast("⚠️ Ningún movimiento coincide con los filtros elegidos");return;}
  if(o.contenido==="detalle"&&!cols.length){toast("⚠️ Elegí al menos una columna");return;}
  if(conResumen&&!d.items.length&&!d.supRows.length){toast("⚠️ Ningún insumo coincide con los filtros elegidos");return;}
  if(!window.jspdf){toast("⚠️ Librería PDF no cargada, intentá de nuevo");return;}
  toast("Generando PDF…");
  try{
    const {jsPDF}=window.jspdf;
    const doc=new jsPDF({orientation:"landscape",unit:"mm",format:"a4"});
    const C=_pdfPalette, pageW=doc.internal.pageSize.getWidth(), pageH=doc.internal.pageSize.getHeight(), mg=14;
    const logo=await _pdfLoadLogo();
    let y=_pdfDrawHeader(doc,{logo,title:"Control de Entradas y Salidas",subtitle:"CIMA · Movimientos de Insumos · Control Contable",right:d.mesLabel});

    const totalMes=_pracMovList().length;
    y=_pdfDrawMetaBox(doc,y,[
      {label:"PERÍODO",val:d.mesLabel},
      {label:"SUCURSAL",val:d.centerLabel},
      {label:"MOVIMIENTOS",val:d.items.length===totalMes?String(d.items.length):d.items.length+" de "+totalMes+" (selección)"},
      {label:"GASTO REAL",val:_pdfMoney(d.monto)},
    ]);
    // Filtros aplicados, escritos en el PDF para que se sepa qué incluye
    const filtros=_movsPdfFilterLabel(o,allCats);
    if(filtros){
      doc.setFontSize(7.4);doc.setFont("helvetica","bold");doc.setTextColor(...C.blue);
      doc.text("FILTROS:",mg,y-3);
      doc.setFont("helvetica","normal");doc.setTextColor(...C.gray2);
      const lines=doc.splitTextToSize(filtros,pageW-mg*2-16);
      doc.text(lines,mg+14,y-3);
      y+=lines.length*3.4+3;
    }

    const usableW=pageW-mg*2;
    // Título de sección; si no entra con al menos un renglón de tabla, va a la hoja siguiente
    const secTitle=(title,sub)=>{
      if(y>pageH-40){doc.addPage();y=mg+6;}
      doc.setFont("helvetica","bold");doc.setFontSize(10);doc.setTextColor(...C.navy);
      doc.text(title,mg,y);
      if(sub){doc.setFont("helvetica","normal");doc.setFontSize(7.4);doc.setTextColor(...C.gray2);doc.text(sub,mg,y+4.6);}
      y+=sub?9:6;
    };
    const tableHead={fillColor:C.navy,textColor:255,fontStyle:"bold",fontSize:7.4,cellPadding:{top:3,bottom:3,left:2,right:2},overflow:"visible"};
    const tableBody={fontSize:7.3,textColor:C.dark,cellPadding:2.4,overflow:"linebreak",valign:"middle"};

    // ── Resumen por insumo: cada insumo por separado, sin totales generales ──
    if(conResumen){
      const rows=_movsResumenPorInsumo(d.items,d.supRows);
      const rcols=_movsResCols(o,d.centers);
      secTitle("RESUMEN POR INSUMO",rows.length+" insumo"+(rows.length!==1?"s":"")+" · stock al inicio y al cierre del mes, y lo que entró y salió de cada uno");
      const entIdx=rcols.findIndex(c=>c.key==="ent"), salIdx=rcols.findIndex(c=>c.key==="sal"), ajIdx=rcols.findIndex(c=>c.key==="aj");
      doc.autoTable({startY:y,margin:{left:mg,right:mg,top:mg+4,bottom:16},
        head:_movsResHead(rcols),
        body:rows.map(r=>rcols.map(c=>c.val(r))),
        showHead:"everyPage",
        rowPageBreak:"avoid",
        headStyles:Object.assign({},tableHead,{overflow:"linebreak",valign:"middle",fontSize:7,cellPadding:{top:2.2,bottom:2.2,left:1.2,right:1.2}}), bodyStyles:tableBody,
        alternateRowStyles:{fillColor:C.bgBlue},
        columnStyles:_movsPdfColStyles(rcols,usableW),
        didParseCell:(data)=>{
          const col=rcols[data.column.index];
          if(data.section==="head"){
            if(data.cell.colSpan>1) data.cell.styles.halign="center";
            else if(col.halign) data.cell.styles.halign=col.halign;
            return;
          }
          if(data.section!=="body") return;
          const k=String(col.key);
          if(data.column.index===entIdx){data.cell.styles.fontStyle="bold";data.cell.styles.textColor=C.green;}
          if(data.column.index===salIdx){data.cell.styles.fontStyle="bold";data.cell.styles.textColor=C.red;}
          if(data.column.index===ajIdx&&data.cell.raw!=="0"){data.cell.styles.fontStyle="bold";data.cell.styles.textColor=[180,83,9];}
          if(k.startsWith("stockFin_")){data.cell.styles.fontStyle="bold";data.cell.styles.textColor=C.navy;}
          if((k.startsWith("stockIni_")||k.startsWith("stockFin_"))&&String(data.cell.raw).startsWith("-")) data.cell.styles.textColor=C.red;
        }
      });
      y=doc.lastAutoTable.finalY+5;
      if(y>pageH-24){doc.addPage();y=mg+5;}
      doc.setTextColor(...C.gray2);doc.setFontSize(6.8);doc.setFont("helvetica","normal");
      const notas=[], ks=rcols.map(c=>String(c.key));
      if(ks.some(k=>k.startsWith("stockIni_")||k.startsWith("stockFin_"))) notas.push("Stock inicial y final: unidades al empezar y al terminar el mes");
      if(ks.includes("aj")) notas.push("Ajustes: correcciones de stock (ajuste manual, lote eliminado, faltante al entregar un pedido), no son compras ni consumo");
      if(ks.includes("tin")||ks.includes("tout")) notas.push("Traslados: entre sucursales (no son compras ni consumo)");
      if(ks.includes("gasto")) notas.push("Gasto real: salidas sin traslados ni ajustes × precio actual");
      if(notas.length){ const nl=doc.splitTextToSize(notas.join(". ")+".",pageW-mg*2); doc.text(nl,mg,y); y+=nl.length*3; }
      y+=8;
    }

    // ── Detalle de movimientos (el PDF de siempre) ──
    if(conDetalle){
      if(conResumen){ doc.addPage(); y=mg+6; secTitle("DETALLE DE MOVIMIENTOS",d.items.length+" movimiento"+(d.items.length!==1?"s":"")+" en orden cronológico"); }
      // Anchos: proporcionales al ancho base de cada columna elegida, ajustados
      // para sumar exactamente el ancho útil (la última absorbe el redondeo).
      const usable=pageW-mg*2;
      const baseW=cols.reduce((a,c)=>a+c.w,0);
      const columnStyles={}; let acc=0;
      cols.forEach((c,i)=>{
        const w=i<cols.length-1?Math.floor(c.w*usable/baseW*10)/10:Math.round((usable-acc)*10)/10;
        acc+=w;
        columnStyles[i]=Object.assign({cellWidth:w},c.halign?{halign:c.halign}:{});
      });
      const tipoIdx=cols.findIndex(c=>c.key==="tipo");
      doc.autoTable({startY:y,margin:{left:mg,right:mg,top:mg+4,bottom:16},
        head:[cols.map(c=>c.head)],
        body:d.items.map(it=>cols.map(c=>c.val(it))),
        showHead:"everyPage",
        // Una fila nunca se parte entre dos hojas: si no entra entera, pasa completa a la siguiente
        rowPageBreak:"avoid",
        headStyles:{fillColor:C.navy,textColor:255,fontStyle:"bold",fontSize:7.4,cellPadding:{top:3,bottom:3,left:2,right:2},overflow:"visible"},
        bodyStyles:{fontSize:7.3,textColor:C.dark,cellPadding:2.4,overflow:"linebreak",valign:"middle"},
        alternateRowStyles:{fillColor:C.bgBlue},
        columnStyles,
        didParseCell:(data)=>{
          if(data.section==="body"&&data.column.index===tipoIdx){
            data.cell.styles.fontStyle="bold";
            data.cell.styles.textColor=data.cell.raw==="Entrada"?C.green:String(data.cell.raw).startsWith("Ajuste")?[180,83,9]:C.red;
          }
        }
      });
      y=doc.lastAutoTable.finalY+8;

      // ── Barra de totales (sobre lo filtrado), nunca partida ──
      if(y>pageH-38){doc.addPage();y=mg+5;}
      doc.setFillColor(...C.navy);doc.roundedRect(mg,y,pageW-mg*2,16,2,2,"F");
      doc.setTextColor(...C.white);doc.setFontSize(8.6);doc.setFont("helvetica","bold");
      doc.text("ENTRADAS: "+fmt(d.ent)+" u.",mg+6,y+10);
      doc.text("SALIDAS: "+fmt(d.sal)+" u.",mg+62,y+10);
      if(d.aj) doc.text("AJUSTES: "+_movsSigned(d.aj)+" u.",mg+118,y+10);
      doc.setFontSize(8);doc.text("GASTO REAL DEL PERÍODO",pageW-mg-70,y+10,{align:"right"});
      doc.setFontSize(12.5);doc.text(_pdfMoney(d.monto),pageW-mg-6,y+10.4,{align:"right"});
      y+=21;
      doc.setTextColor(...C.gray2);doc.setFontSize(6.8);doc.setFont("helvetica","normal");
      doc.text("Gasto real: salidas valorizadas al precio actual de cada insumo, sin contar traslados entre sucursales ni ajustes de stock.",mg,y);
    }

    _pdfDrawFooter(doc,"Control Contable · Entradas y Salidas");
    _pdfSave(doc,d.fileBase+(o.contenido==="resumen"?"-resumen":"")+(filtros?"-filtrado":"")+".pdf");
    toast("✓ PDF de entradas y salidas exportado");
  }catch(e){
    console.error(e);toast("⚠️ Error al generar PDF");
  }
}
