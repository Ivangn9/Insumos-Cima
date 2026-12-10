// Stock de Insumos CIMA — monitoreo: registro de errores, latido de
// dispositivos y panel "Estado del sistema" (admin). Separado de
// stock-insumos.html en V6.16 sin cambiar una línea de código. Se carga
// PRIMERO: así el registro de errores ya escucha mientras carga el resto.

// ─── Monitoreo (V6.11): errores, dispositivos y Estado del sistema ─────────
// Todo vive en insumos_cima/sistema/{errores,dispositivos} — las reglas
// actuales ya permiten escribir ahí a cualquier usuario autorizado, así que
// no hizo falta tocar firestore.rules.
const SYS_DOC=()=>_db.collection(DB_COL).doc("sistema");
const DOC_LIMIT_BYTES=1048576; // límite de Firestore por documento
let _errSessionCount=0; const _errSeen=new Set();
function _deviceId(){
  try{
    let id=localStorage.getItem("cima_device_id");
    if(!id){ id="dev_"+Date.now().toString(36)+Math.random().toString(36).slice(2,8); localStorage.setItem("cima_device_id",id); }
    return id;
  }catch(e){ return "dev_sin_almacenamiento"; }
}
function _deviceLabel(){
  const ua=navigator.userAgent||"";
  const app=!!(window.__TAURI__||window.__TAURI_INTERNALS__);
  const os=/Android/i.test(ua)?"Android":/iPad|iPhone|iPod/.test(ua)?"iOS":/Macintosh|Mac OS/.test(ua)?"Mac":/Windows/.test(ua)?"Windows":"Otro";
  return (app?"App Stock Cima":"Navegador")+" · "+os;
}
// Registra un error en la base (sin spam: una vez por tipo+mensaje y máximo
// 20 por sesión). Nunca lanza: el monitoreo jamás debe romper la app.
function _logClientError(kind,err,extra){
  try{
    if(typeof _db==="undefined"||!_db||!currentUser) return;
    const msg=String((err&&(err.message||err.code))||err||"").slice(0,500);
    if(!msg||msg==="Script error."||/ResizeObserver loop/i.test(msg)) return;
    const key=kind+"|"+msg;
    if(_errSeen.has(key)||_errSessionCount>=20) return;
    _errSeen.add(key); _errSessionCount++;
    SYS_DOC().collection("errores").add({
      ts:firebase.firestore.FieldValue.serverTimestamp(), tsLocal:new Date().toISOString(),
      kind, message:msg, code:(err&&err.code)||null, stack:String((err&&err.stack)||"").slice(0,1500),
      user:currentUser.email||"?", version:APP_VERSION, device:_deviceLabel(), deviceId:_deviceId(),
      tab:(typeof currentTab!=="undefined"?currentTab:null)||null,
      ...(extra?{extra:String(extra).slice(0,300)}:{})
    }).catch(()=>{});
  }catch(e){}
}
window.addEventListener("error",e=>_logClientError("error",e.error||e.message,e.filename?(e.filename.split("/").pop()+":"+e.lineno):""));
window.addEventListener("unhandledrejection",e=>_logClientError("promesa",e.reason));
function _heartbeat(){
  try{
    if(!_db||!currentUser) return;
    SYS_DOC().collection("dispositivos").doc(_deviceId()).set({
      user:currentUser.email||"?", version:APP_VERSION, device:_deviceLabel(), ua:(navigator.userAgent||"").slice(0,200),
      lastSeen:firebase.firestore.FieldValue.serverTimestamp(), lastSeenLocal:new Date().toISOString()
    },{merge:true}).catch(()=>{});
  }catch(e){}
}
function _docBytes(obj){ try{ return new TextEncoder().encode(JSON.stringify(obj||{})).length; }catch(e){ return 0; } }
function _kb(b){ return (b/1024).toLocaleString("es-AR",{maximumFractionDigits:0})+" KB"; }
function _sizeBar(bytes){
  const pct=Math.min(100,bytes/DOC_LIMIT_BYTES*100);
  const cls=pct>=85?"sys-bad":pct>=60?"sys-warn":"sys-ok";
  const color=pct>=85?"#ff3b30":pct>=60?"#ff9500":"#30d158";
  return {pct,cls,html:`<div class="sys-bar"><i style="width:${pct.toFixed(1)}%;background:${color}"></i></div>`};
}
function _agoLabel(date){
  if(!date) return "—";
  const min=Math.round((Date.now()-date.getTime())/60000);
  if(min<2) return "recién"; if(min<60) return "hace "+min+" min";
  const h=Math.round(min/60); if(h<48) return "hace "+h+" h";
  return "hace "+Math.round(h/24)+" días";
}
// Proyección del catálogo si TODOS los insumos completan el historial de
// precios (PRICE_HIST_MAX registros): mide el riesgo de superar 1 MB.
function _suppliesProjection(data){
  const list=(data&&data.data)||[];
  let entries=0, entryBytes=0;
  list.forEach(s=>(s.priceHistory||[]).forEach(h=>{ entries++; entryBytes+=_docBytes(h)+1; }));
  const avg=entries?entryBytes/entries:170;
  const faltan=list.reduce((a,s)=>a+Math.max(0,PRICE_HIST_MAX-((s.priceHistory||[]).length)),0);
  return {actual:_docBytes(data), proyectado:Math.round(_docBytes(data)+faltan*avg), insumos:list.length, registros:entries};
}
// Movimientos registrados entre las 21:00 y las 23:59: con el error de
// fechas en UTC (hasta V6.10) quedaron con fecha del día SIGUIENTE. No se
// corrigen solos (algunos pudieron cargarse con la fecha elegida a mano):
// se listan para revisarlos.
function _suspectNightMovs(){
  const out=[];
  ["GN","Sarmiento"].forEach(c=>(cs[c]?.movements||[]).forEach(m=>{
    if(m.time&&m.time>="21:00"&&m.time<="23:59") out.push(Object.assign({},m,{_center:c}));
  }));
  return out.sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time));
}
function closeSystemStatus(e){ if(e&&e.target!==e.currentTarget) return; document.getElementById("sysModal").classList.remove("open"); }
async function openSystemStatus(){
  if(!isAdmin) return;
  const body=document.getElementById("sysBody");
  document.getElementById("sysModal").classList.add("open");
  body.innerHTML=`<div class="sys-note">Cargando datos del servidor…</div>`;
  let html="";
  // ── 1. Almacenamiento ──
  try{
    const ids=["supplies","center_GN","center_Sarmiento","practicas_config","practicas_mes","entregas"];
    const snaps=await Promise.all(ids.map(id=>_db.collection(DB_COL).doc(id).get({source:"server"})));
    let rows="", alerta=false;
    snaps.forEach((sn,i)=>{
      const b=sn.exists?_docBytes(sn.data()):0; const bar=_sizeBar(b); if(bar.pct>=60) alerta=true;
      rows+=`<div class="sys-row" style="flex-wrap:wrap"><span class="k">${escHtml(ids[i])}</span><span class="v">${_kb(b)} <span class="sys-pill ${bar.cls}">${bar.pct.toFixed(0)}%</span></span><div style="flex-basis:100%">${bar.html}</div></div>`;
    });
    const sup=snaps[0].exists&&!_histMigrated?_suppliesProjection(snaps[0].data()):null;
    let proy="";
    if(_histMigrated){
      const hs=await HIST_COL().get({source:"server"});
      let maxB=0,reg=0; hs.docs.forEach(d=>{ maxB=Math.max(maxB,_docBytes(d.data())); reg+=(d.data().entries||[]).length; });
      proy=`<div class="sys-note" style="margin-top:10px"><b>Historial de precios:</b> en documentos propios <span class="sys-pill sys-ok">migrado</span> — ${hs.size} insumos, ${reg} precios; el más grande ocupa ${_kb(maxB)} (${(maxB/DOC_LIMIT_BYTES*100).toFixed(1)}% del límite). El catálogo ya no crece con los precios.</div>`;
    }else if(sup){
      const pb=_sizeBar(sup.proyectado);
      const hace24=Date.now()-86400000;
      let viejos=[];
      try{
        const dv=await SYS_DOC().collection("dispositivos").get({source:"server"});
        viejos=dv.docs.map(d=>d.data()).filter(x=>{ const t=x.lastSeen&&x.lastSeen.toDate?x.lastSeen.toDate().getTime():0; return t>hace24&&x.version&&_versionIsNewer(APP_VERSION,x.version); });
      }catch(e){}
      proy=`<div class="sys-note" style="margin-top:10px"><b>Proyección del catálogo:</b> hoy ${_kb(sup.actual)} con ${sup.insumos} insumos y ${sup.registros} precios históricos. Si cada insumo llega a ${PRICE_HIST_MAX} precios: <b>${_kb(sup.proyectado)}</b> <span class="sys-pill ${pb.cls}">${pb.pct.toFixed(0)}% del límite</span>${pb.pct>=100?" — superaría el límite y el catálogo dejaría de poder editarse.":""}</div>
      <div class="sys-note"><b>Solución:</b> mover el historial de precios a documentos propios (uno por insumo). Primero se hace un respaldo completo; después todo se mueve en una sola operación (o todo o nada) y se verifica que no falte ningún precio.${viejos.length?`<br><span style="color:#b86e00">⚠️ Hay ${viejos.length} dispositivo(s) con versión anterior en las últimas 24 h (${escHtml(viejos.map(v=>v.user+" V"+v.version).join(", "))}). No se pierde nada si cargan precios, pero conviene que actualicen.</span>`:""}</div>
      <button class="btn btn-primary" id="sysMigrBtn" style="padding:6px 12px;font-size:.8rem" onclick="openConfirm('Mover historial de precios','Se hará un respaldo completo y luego se moverá el historial de precios de todos los insumos a documentos propios, verificando que no falte ninguno. ¿Continuar?',_migrateHistorialPrecios)">Mover historial de precios</button>`;
    }
    html+=`<div class="sys-sec"><div class="rep-section-label">Almacenamiento <span class="sys-pill ${alerta?"sys-warn":"sys-ok"}">${alerta?"revisar":"OK"}</span></div>
      <div class="sys-note">Firestore no admite documentos de más de 1 MB. Si uno se acerca al límite, los guardados en él empiezan a fallar.</div>${rows}${proy}</div>`;
  }catch(e){ html+=`<div class="sys-sec"><div class="rep-section-label">Almacenamiento</div><div class="sys-note">No se pudo leer: ${escHtml(e.message||String(e))}</div></div>`; }
  // ── 2a. Respaldo del servidor (Cloud Function backupDiario, Fase 2) ──
  try{
    const st=await SYS_DOC().collection("estado").doc("backupServidor").get({source:"server"});
    let cuerpo, pill;
    if(!st.exists){
      pill=`<span class="sys-pill sys-warn">todavía no corrió</span>`;
      cuerpo=`<div class="sys-note">El respaldo automático corre todos los días a las 03:00. Si todavía no corrió ninguno, podés hacer el primero ahora.</div>`;
    }else{
      const x=st.data(); const when=x.ts&&x.ts.toDate?x.ts.toDate():null;
      const horas=when?(Date.now()-when.getTime())/3600000:999;
      const ini=x.inicio&&x.inicio.toDate?x.inicio.toDate():null;
      const minCurso=ini?(Date.now()-ini.getTime())/60000:0;
      if(x.enCurso){
        // Marcado "en curso" al empezar: si pasan más de 15 min sin terminar, se cortó
        pill=minCurso<15?`<span class="sys-pill sys-warn">en curso</span>`:`<span class="sys-pill sys-bad">SE CORTÓ</span>`;
        cuerpo=`<div class="sys-row"><span class="k">${minCurso<15?"Respaldo en curso":"Último intento sin terminar"}</span><span class="v">empezó ${escHtml(ini?ini.toLocaleString("es-AR"):"—")} · ${escHtml(_agoLabel(ini))}</span></div>`
          +(minCurso<15?`<div class="sys-note">Puede tardar unos minutos. Tocá ↻ Actualizar para ver el resultado.</div>`:`<div class="sys-note" style="color:#c0271f">El respaldo empezó pero no terminó (probablemente superó el tiempo máximo). Avisá para revisarlo.</div>`)
          +(x.ok&&x.fecha?`<div class="sys-note">Último respaldo completo anterior: ${escHtml(fmtDate(x.fecha))}.</div>`:"");
      }else{
      pill=!x.ok?`<span class="sys-pill sys-bad">FALLÓ</span>`:horas<=30?`<span class="sys-pill sys-ok">OK</span>`:`<span class="sys-pill sys-bad">atrasado</span>`;
      cuerpo=x.ok
        ?`<div class="sys-row"><span class="k">Último respaldo completo</span><span class="v">${escHtml(when?when.toLocaleString("es-AR"):x.fecha||"—")} · ${escHtml(_agoLabel(when))}</span></div>
          <div class="sys-row"><span class="k">Contenido</span><span class="v">${(x.docs||0).toLocaleString("es-AR")} documentos · ${_kb(x.bytes||0)} comprimido</span></div>
          <div class="sys-note">Incluye todo: catálogo, sucursales, movimientos, lotes, pedidos, entregas, prácticas, usuarios y auditoría. Se guardan los últimos ${x.retencionDias||60} días.${x.origen==="manual"?" (último: manual)":""}</div>`
        :`<div class="sys-row"><span class="k">Último intento</span><span class="v">${escHtml(when?when.toLocaleString("es-AR"):"—")}</span></div><div class="sys-note" style="color:#c0271f">${escHtml(x.error||"")}</div>`;
      }
    }
    html+=`<div class="sys-sec"><div class="rep-section-label">Respaldo del servidor ${pill}</div>${cuerpo}
      <button class="btn btn-secondary" id="sysBackupNowBtn" style="margin-top:6px;padding:6px 12px;font-size:.8rem" onclick="_sysBackupNow()">Hacer respaldo ahora</button></div>`;
  }catch(e){ html+=`<div class="sys-sec"><div class="rep-section-label">Respaldo del servidor</div><div class="sys-note">No se pudo leer: ${escHtml(e.message||String(e))}</div></div>`; }
  // ── 2. Respaldo ──
  try{
    // Cada respaldo se llama con su fecha (YYYY-MM-DD): se busca el de hoy,
    // si no el de ayer, y así hasta 30 días atrás (cada búsqueda vacía no
    // descarga datos). No se usa una consulta "orden descendente por id":
    // no está soportada en todos los entornos de Firestore.
    let d=null;
    for(let i=0;i<=30&&!d;i++){
      const sn=await _db.collection(BACKUP_COL).doc(_ymdLocal(new Date(Date.now()-i*86400000))).get({source:"server"});
      if(sn.exists) d=sn;
    }
    if(!d){ html+=`<div class="sys-sec"><div class="rep-section-label">Respaldo rápido (desde la app) <span class="sys-pill sys-warn">ninguno en 30 días</span></div><div class="sys-note">Respaldo liviano (catálogo, stock y lotes) que hace la app cuando un administrador la abre; se puede restaurar desde Gestión. El respaldo completo es el del servidor.</div></div>`; }
    else{
      const [y,mo,da]=d.id.split("-").map(Number); const fecha=new Date(y,mo-1,da);
      const dias=Math.round((new Date(new Date().setHours(0,0,0,0))-fecha)/86400000);
      const b=_docBytes(d.data()); const bar=_sizeBar(b);
      html+=`<div class="sys-sec"><div class="rep-section-label">Respaldo rápido (desde la app) <span class="sys-pill ${dias<=1?"sys-ok":dias<=3?"sys-warn":"sys-bad"}">${dias<=0?"hoy":dias===1?"ayer":"hace "+dias+" días"}</span></div>
        <div class="sys-row"><span class="k">Último respaldo</span><span class="v">${fmtDate(d.id)} · ${_kb(b)} <span class="sys-pill ${bar.cls}">${bar.pct.toFixed(0)}%</span></span></div>
        <div class="sys-note">Respaldo liviano (catálogo, stock y lotes) que hace la app cuando un administrador la abre; se puede restaurar desde Gestión. El respaldo completo es el del servidor.</div></div>`;
    }
  }catch(e){ html+=`<div class="sys-sec"><div class="rep-section-label">Respaldo rápido (desde la app)</div><div class="sys-note">No se pudo leer: ${escHtml(e.message||String(e))}</div></div>`; }
  // ── 3. Dispositivos ──
  try{
    const q=await SYS_DOC().collection("dispositivos").orderBy("lastSeen","desc").limit(60).get({source:"server"});
    let rows="", viejos=0;
    q.docs.forEach(d=>{
      const x=d.data(); const old=x.version&&_versionIsNewer(APP_VERSION,x.version); if(old) viejos++;
      const seen=x.lastSeen&&x.lastSeen.toDate?x.lastSeen.toDate():(x.lastSeenLocal?new Date(x.lastSeenLocal):null);
      rows+=`<div class="sys-row"><span class="k">${escHtml(x.user||"?")} <span style="color:var(--text3);font-weight:500">· ${escHtml(x.device||"")}</span></span><span class="v"><span class="sys-pill ${old?"sys-bad":"sys-ok"}">V${escHtml(x.version||"?")}</span> ${escHtml(_agoLabel(seen))}</span></div>`;
    });
    html+=`<div class="sys-sec"><div class="rep-section-label">Dispositivos ${viejos?`<span class="sys-pill sys-bad">${viejos} con versión vieja</span>`:`<span class="sys-pill sys-ok">todos al día</span>`}</div>
      <div class="sys-note">Cada dispositivo se reporta al abrir la app. Versión actual: V${escHtml(APP_VERSION)}.</div>${rows||`<div class="sys-note">Todavía no se reportó ningún dispositivo.</div>`}</div>`;
  }catch(e){ html+=`<div class="sys-sec"><div class="rep-section-label">Dispositivos</div><div class="sys-note">No se pudo leer: ${escHtml(e.message||String(e))}</div></div>`; }
  // ── 4. Errores recientes ──
  try{
    const q=await SYS_DOC().collection("errores").orderBy("ts","desc").limit(30).get({source:"server"});
    let rows="";
    q.docs.forEach(d=>{
      const x=d.data(); const when=x.ts&&x.ts.toDate?x.ts.toDate():(x.tsLocal?new Date(x.tsLocal):null);
      const kindLbl={guardado:"No se guardó",error:"Error",promesa:"Error",listener:"Conexión"}[x.kind]||x.kind;
      rows+=`<div class="sys-err"><div class="m"><span class="sys-pill ${x.kind==="guardado"?"sys-warn":"sys-bad"}">${escHtml(kindLbl)}</span> ${escHtml(x.message||"")}</div>
        <div class="meta">${escHtml(when?when.toLocaleString("es-AR"):"—")} · ${escHtml(x.user||"?")} · ${escHtml(x.device||"")} · V${escHtml(x.version||"?")}${x.tab?" · "+escHtml(x.tab):""}${x.extra?" · "+escHtml(x.extra):""}</div></div>`;
    });
    html+=`<div class="sys-sec"><div class="rep-section-label">Errores recientes ${q.empty?`<span class="sys-pill sys-ok">ninguno</span>`:`<span class="sys-pill sys-warn">${q.size}${q.size===30?"+":""}</span>`}</div>
      <div class="sys-note">Errores inesperados de la app y guardados que fallaron, en cualquier dispositivo.</div>
      ${rows}${q.empty?"":`<button class="btn btn-secondary" style="margin-top:8px;padding:6px 12px;font-size:.8rem" onclick="_purgeOldErrors()">Borrar errores de más de 30 días</button>`}</div>`;
  }catch(e){ html+=`<div class="sys-sec"><div class="rep-section-label">Errores recientes</div><div class="sys-note">No se pudo leer: ${escHtml(e.message||String(e))}</div></div>`; }
  // ── 5. Volumen (datos en este dispositivo) ──
  const movGN=(cs.GN?.movements||[]).length, movS=(cs.Sarmiento?.movements||[]).length;
  const conFirma=solicitudes.filter(x=>x.firma).length;
  const vol=_volumeLevel(movGN+movS,conFirma);
  html+=`<div class="sys-sec"><div class="rep-section-label">Volumen <span class="sys-pill ${vol.cls}">${vol.label}</span></div>
    <div class="sys-row"><span class="k">Insumos (activos / total)</span><span class="v">${supplies.filter(x=>x.active).length} / ${supplies.length}</span></div>
    <div class="sys-row"><span class="k">Movimientos GN · Pedernera-Sarmiento</span><span class="v">${movGN.toLocaleString("es-AR")} · ${movS.toLocaleString("es-AR")}</span></div>
    <div class="sys-row"><span class="k">Pedidos (con firma)</span><span class="v">${solicitudes.length.toLocaleString("es-AR")} (${conFirma})</span></div>
    <div class="sys-note">Movimientos y pedidos se descargan completos al abrir la app (después solo baja lo que cambió, por la caché del dispositivo). ${vol.note}</div></div>`;
  // ── 6. Movimientos posiblemente con fecha corrida ──
  const sus=_suspectNightMovs();
  if(sus.length){
    html+=`<div class="sys-sec"><div class="rep-section-label">Movimientos a revisar por fecha <span class="sys-pill sys-warn">${sus.length}</span></div>
      <div class="sys-note">Hasta la V6.10, lo registrado entre las 21:00 y las 23:59 quedaba con la fecha del <b>día siguiente</b> (error de zona horaria, ya corregido). Estos movimientos probablemente ocurrieron el día anterior al que figura: revisalos antes de cerrar el mes. No se modificaron automáticamente.</div>
      ${sus.slice(0,40).map(m=>`<div class="sys-row"><span class="k">${escHtml(m.supplyName||"")} <span style="color:var(--text3);font-weight:500">· ${escHtml(m._center==="GN"?"GN":"Pedernera-Sarmiento")} · ${m.type==="entrada"?"Entrada":"Salida"} ${m.qty||0}</span></span><span class="v">figura ${fmtDate(m.date)} ${escHtml(m.time||"")}</span></div>`).join("")}
      ${sus.length>40?`<div class="sys-note">…y ${sus.length-40} más.</div>`:""}</div>`;
  }
  // ── 7. Ajustes de stock que no quedaron como movimiento (antes de V6.19) ──
  try{
    const r=await _ajPendLoad();
    _ajPend=r.pend;
    if(r.pend.length||r.sinInsumo.length){
      const lbl=m=>`${escHtml(m.supplyName)} <span style="color:var(--text3);font-weight:500">· ${escHtml(m._center==="GN"?"GN":"Pedernera-Sarmiento")} · ${escHtml(m._origen)}</span>`;
      html+=`<div class="sys-sec"><div class="rep-section-label">Ajustes de stock sin movimiento <span class="sys-pill ${r.pend.length?"sys-warn":"sys-ok"}">${r.pend.length} para registrar</span></div>
        <div class="sys-note">Hasta la V6.18, cambiar el stock en la ficha del insumo o borrar un lote cambiaba el número sin dejar un movimiento, y el informe contable no podía explicar la diferencia. Estos cambios están en la auditoría: al registrarlos quedan como movimientos <b>"Ajuste"</b> con su fecha original. <b>El stock no cambia</b> (ya los tiene incluidos); antes se hace un respaldo completo. Se puede repetir sin duplicar nada.</div>
        ${r.pend.slice(0,60).map(m=>`<div class="sys-row"><span class="k">${lbl(m)}</span><span class="v">${fmtDate(m.date)} · ${m.type==="entrada"?"+":"−"}${m.qty}</span></div>`).join("")}
        ${r.pend.length>60?`<div class="sys-note">…y ${r.pend.length-60} más.</div>`:""}
        ${r.sinInsumo.length?`<div class="sys-note" style="color:#c2410c">⚠️ ${r.sinInsumo.length} ajuste(s) de insumos que ya no se encuentran por nombre (no se pueden registrar): ${escHtml(r.sinInsumo.slice(0,10).map(x=>x.name+" "+fmtDate(x.date)).join(" · "))}${r.sinInsumo.length>10?"…":""}</div>`:""}
        ${r.pend.length?`<button class="btn btn-primary" id="sysAjBtn" style="margin-top:8px" onclick="_registrarAjustesPendientes()">Registrar ${r.pend.length} ajuste${r.pend.length!==1?"s":""} como movimientos</button>`:""}
      </div>`;
    } else if(r.total){
      html+=`<div class="sys-sec"><div class="rep-section-label">Ajustes de stock sin movimiento <span class="sys-pill sys-ok">todos registrados</span></div>
        <div class="sys-note">Los ${r.total} ajustes de la auditoría ya figuran como movimientos "Ajuste".</div></div>`;
    }
  }catch(e){ html+=`<div class="sys-sec"><div class="rep-section-label">Ajustes de stock sin movimiento</div><div class="sys-note">No se pudo leer la auditoría: ${escHtml(e.message||String(e))}</div></div>`; }
  body.innerHTML=html;
}
// ─── Ajustes viejos de la auditoría → movimientos "Ajuste" (V6.19) ───────
// Hasta la V6.18, el ajuste manual de stock (ficha del insumo) y el borrado
// de un lote cambiaban el stock sin movimiento; solo quedaba una línea en
// cima_audit. Desde la V6.19 esos cambios generan un movimiento y su línea de
// auditoría lleva after.movId (no se vuelve a registrar). La auditoría guarda
// el NOMBRE del insumo (no su id): se busca por nombre, siguiendo los cambios
// de nombre posteriores (supply_edit). Sin coincidencia única → no se registra.
let _ajPend=[];
function _ajNorm(t){ return String(t||"").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s+/g," "); }
// entries: [{id, action, description, before, after, ts, user}]
// supplies: catálogo; existentes: Set de ids de movimientos ya guardados.
// Devuelve {pend:[mov], sinInsumo:[{name,date}], total}
function _ajPendientes(entries,supplies,existentes){
  const ord=entries.slice().sort((a,b)=>String(a.ts).localeCompare(String(b.ts)));
  const renames=ord.filter(e=>e.action==="supply_edit"&&e.before&&e.after&&e.before.name&&e.after.name&&_ajNorm(e.before.name)!==_ajNorm(e.after.name));
  const resolver=function(name,ts){
    let cur=name;
    renames.forEach(rn=>{ if(String(rn.ts)>String(ts)&&_ajNorm(rn.before.name)===_ajNorm(cur)) cur=rn.after.name; });
    const byId=supplies.find(s=>s.id===name);
    if(byId) return byId;
    let c=supplies.filter(s=>_ajNorm(s.name)===_ajNorm(cur));
    if(c.length>1) c=c.filter(s=>s.active!==false);
    return c.length===1?c[0]:null;
  };
  const pend=[], sinInsumo=[]; let total=0;
  ord.forEach(e=>{
    if(e.action!=="stock_adjust"&&e.action!=="lote_delete") return;
    if(e.after&&e.after.movId) return; // V6.19+: ya tiene su movimiento
    const desc=String(e.description||"");
    let name, center, delta, nota;
    if(e.action==="stock_adjust"){
      const m=desc.match(/^Ajuste manual de stock: "(.*)" (-?[\d.]+) → (-?[\d.]+) en (\S+)$/);
      if(!m) return;
      name=m[1]; center=m[4];
      const antes=Number(e.before&&e.before.stock!=null?e.before.stock:m[2]), despues=Number(e.after&&e.after.stock!=null?e.after.stock:m[3]);
      delta=despues-antes;
      nota="Ajuste manual de stock (de "+antes+" a "+despues+")";
    } else {
      const m=desc.match(/^Lote eliminado: (.*) \((GN|Sarmiento)\) · (.*)$/);
      if(!m) return;
      name=m[1]; center=m[2];
      delta=-(Number(e.before&&e.before.qty)||0);
      nota="Lote eliminado (vence "+String(m[3]).split(" · ")[0]+")";
    }
    if(!delta||!isFinite(delta)||(center!=="GN"&&center!=="Sarmiento")) return;
    total++;
    const d=new Date(e.ts);
    const date=_ymdLocal(d), time=String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0");
    const sup=resolver(name,e.ts);
    if(!sup){ sinInsumo.push({name,date,center}); return; }
    const id="aj_aud_"+e.id;
    if(existentes.has(id)) return;
    pend.push(Object.assign({id,supplyId:sup.id,supplyName:sup.name,type:delta>0?"entrada":"salida",qty:Math.abs(delta),
      ajuste:true,date,time,note:nota+" · registrado desde la auditoría",desdeAuditoria:e.id,_center:center,
      _origen:e.action==="stock_adjust"?"ajuste manual":"lote eliminado"},e.user&&e.user!=="?"?{user:e.user}:{}));
  });
  return {pend,sinInsumo,total};
}
async function _ajPendLoad(){
  const q=await _db.collection(AUDIT_COL).where("action","in",["stock_adjust","lote_delete","supply_edit"]).get();
  const entries=q.docs.map(d=>Object.assign({id:d.id},d.data()));
  const existentes=new Set();
  CENTERS.forEach(c=>(cs[c]?.movements||[]).forEach(m=>existentes.add(m.id)));
  return _ajPendientes(entries,supplies,existentes);
}
// Registra los ajustes pendientes: respaldo completo del servidor (si falla,
// no se hace nada) → por sucursal, transacciones que SOLO agregan movimientos
// (el stock se reescribe tal cual lo leyó la transacción). IDs deterministas
// (aj_aud_<id de auditoría>): repetirlo no duplica.
async function _registrarAjustesPendientes(){
  if(!isAdmin) return;
  const lista=_ajPend.slice();
  if(!lista.length) return;
  openConfirm("Registrar ajustes de stock","Se van a registrar "+lista.length+" ajuste(s) como movimientos, con su fecha original. El stock NO cambia. Antes se hace un respaldo completo del servidor. ¿Confirmar?",async function(){
    const btn=document.getElementById("sysAjBtn");
    const busy=t=>{ if(btn){ btn.disabled=true; btn.textContent=t; } };
    try{
      busy("1/2 · Respaldo completo…");
      await _functions.httpsCallable("backupAhora",{timeout:540000})({});
      busy("2/2 · Registrando…");
      let n=0;
      for(const c of CENTERS){
        const movs=lista.filter(m=>m._center===c).map(m=>{ const x=Object.assign({},m); delete x._center; delete x._origen; return x; });
        for(let i=0;i<movs.length;i+=400){
          const chunk=movs.slice(i,i+400);
          const data=await _txnCenter(c,function(d){ chunk.forEach(m=>_movPush(d,Object.assign({},m))); return d; });
          if(data.movements) cs[c].movements=data.movements;
          n+=chunk.length;
        }
      }
      _auditLog("ajustes_registrados","Ajustes de stock de la auditoría registrados como movimientos: "+n,null,{cantidad:n});
      toast("✓ "+n+" ajuste(s) registrados como movimientos. El stock no cambió.");
    }catch(e){
      console.warn("[ajustes auditoría]",e);
      _logClientError("ajustes",e);
      toast("⚠️ Los ajustes NO se registraron: "+((e&&e.message)||e));
    }
    openSystemStatus();
  });
}
// Umbrales de "carga liviana" (dic-2026: ~1.000 movimientos y 117 firmas,
// muy por debajo). Si se pasa el amarillo, conviene que la app deje de bajar
// todo al abrir (movimientos por mes / firmas a pedido).
const VOL_WARN={movs:5000,firmas:600}, VOL_BAD={movs:15000,firmas:1500};
function _volumeLevel(movs,firmas){
  if(movs>=VOL_BAD.movs||firmas>=VOL_BAD.firmas)
    return {level:2,cls:"sys-bad",label:"conviene carga liviana YA",note:"El volumen ya es alto: la apertura de la app se va a notar lenta, sobre todo en celulares. Conviene implementar la carga liviana."};
  if(movs>=VOL_WARN.movs||firmas>=VOL_WARN.firmas)
    return {level:1,cls:"sys-warn",label:"planificar carga liviana",note:`Se pasó el umbral de aviso (${VOL_WARN.movs.toLocaleString("es-AR")} movimientos o ${VOL_WARN.firmas} pedidos con firma): conviene planificar la carga liviana.`};
  return {level:0,cls:"sys-ok",label:"sin problema",note:`Con este volumen no hace falta cambiar nada; avisa en amarillo al llegar a ${VOL_WARN.movs.toLocaleString("es-AR")} movimientos o ${VOL_WARN.firmas} pedidos con firma.`};
}
// Migración del historial de precios a documentos propios. Pasos:
//  1) respaldo completo del servidor (si falla, no se migra nada);
//  2) UNA transacción: escribe historial/{id} de cada insumo y limpia el
//     catálogo, y marca sistema/estado/migraciones. O todo o nada;
//  3) verifica que cada precio original esté en su documento.
async function _migrateHistorialPrecios(){
  if(!isAdmin) return;
  const btn=document.getElementById("sysMigrBtn");
  const busy=t=>{ if(btn){ btn.disabled=true; btn.textContent=t; } };
  try{
    busy("1/3 · Respaldo completo…");
    await _functions.httpsCallable("backupAhora",{timeout:540000})({});
    busy("2/3 · Moviendo el historial…");
    const ref=_db.collection(DB_COL).doc("supplies"), mref=MIGR_DOC();
    const res=await _db.runTransaction(async function(txn){
      const [snap,msnap]=await Promise.all([txn.get(ref),txn.get(mref)]);
      if(msnap.exists&&msnap.data().historialPrecios===true) return {ya:true};
      const raw=snap.exists?snap.data():null;
      if(!raw||!Array.isArray(raw.data)||!raw.data.length) throw Object.assign(new Error("no se pudo leer el catálogo del servidor"),{code:"supplies-missing"});
      const conHist=raw.data.filter(x=>Array.isArray(x.priceHistory)&&x.priceHistory.length);
      if(conHist.length>450) throw new Error("demasiados insumos con historial para una sola transacción ("+conHist.length+")");
      const prev=await Promise.all(conHist.map(x=>txn.get(HIST_COL().doc(x.id))));
      const orig={}; let total=0;
      conHist.forEach((x,i)=>{
        orig[x.id]=x.priceHistory.map(_histKey); total+=x.priceHistory.length;
        const ya=prev[i].exists?(prev[i].data().entries||[]):[];
        txn.set(HIST_COL().doc(x.id),{entries:_mergeHist(x.priceHistory,ya),updated:new Date().toISOString(),migradoDesdeCatalogo:true});
      });
      txn.set(ref,Object.assign({},raw,{data:raw.data.map(x=>{ const c=Object.assign({},x); delete c.priceHistory; return c; })}));
      txn.set(mref,{historialPrecios:true,fecha:firebase.firestore.FieldValue.serverTimestamp(),por:currentUser.email,insumosConHistorial:conHist.length,registros:total},{merge:true});
      return {orig,total,insumos:conHist.length};
    });
    if(res.ya){ toast("ℹ️ El historial ya estaba migrado"); openSystemStatus(); return; }
    busy("3/3 · Verificando…");
    const hs=await HIST_COL().get({source:"server"});
    const map={}; hs.docs.forEach(d=>{ map[d.id]=(d.data().entries||[]).map(_histKey); });
    const faltan=Object.keys(res.orig).reduce((a,id)=>a+res.orig[id].filter(k=>!(map[id]||[]).includes(k)).length,0);
    const cat=await _db.collection(DB_COL).doc("supplies").get({source:"server"});
    const quedaEmbebido=(cat.data().data||[]).some(x=>x.priceHistory&&x.priceHistory.length);
    if(faltan||quedaEmbebido) throw new Error("verificación: "+faltan+" precio(s) sin encontrar"+(quedaEmbebido?" y quedó historial en el catálogo":"")+" — avisá antes de seguir (hay respaldo completo de hoy)");
    _auditLog("historial_migrado","Historial de precios movido a documentos propios: "+res.insumos+" insumos, "+res.total+" precios",null,{insumos:res.insumos,registros:res.total});
    toast("✓ Historial migrado y verificado: "+res.total+" precios de "+res.insumos+" insumos");
  }catch(e){
    console.warn("[migración historial]",e);
    _logClientError("migracion",e);
    toast("⚠️ La migración NO se hizo: "+((e&&e.message)||e));
  }
  openSystemStatus();
}
// Respaldo completo en el servidor, a pedido (Cloud Function backupAhora)
async function _sysBackupNow(){
  if(!isAdmin) return;
  const btn=document.getElementById("sysBackupNowBtn");
  if(btn){ btn.disabled=true; btn.textContent="Respaldando… (puede tardar un minuto)"; }
  try{
    const r=await _functions.httpsCallable("backupAhora",{timeout:540000})({});
    const d=r&&r.data||{};
    toast("✓ Respaldo completo: "+(d.docs||0).toLocaleString("es-AR")+" documentos · "+_kb(d.bytes||0));
  }catch(e){
    console.warn("[backupAhora]",e);
    _logClientError("backup",e,"código: "+((e&&e.code)||"?")); // queda en "Errores recientes" del panel
    toast("⚠️ El respaldo NO se completó: "+((e&&e.message)||e)+(e&&e.code?" ("+e.code+")":""));
  }
  openSystemStatus();
}
async function _purgeOldErrors(){
  if(!isAdmin) return;
  const cutoff=firebase.firestore.Timestamp.fromDate(new Date(Date.now()-30*86400000));
  try{
    const q=await SYS_DOC().collection("errores").where("ts","<",cutoff).limit(400).get();
    if(q.empty){ toast("No hay errores de más de 30 días"); return; }
    const b=_db.batch(); q.docs.forEach(d=>b.delete(d.ref)); await b.commit();
    toast("✓ "+q.size+" error(es) viejos borrados");
    openSystemStatus();
  }catch(e){ toast(_saveErrMsg(e)); }
}

