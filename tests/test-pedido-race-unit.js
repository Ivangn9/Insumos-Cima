// Ejecuta el arranque REAL de Pedido (initFirebasePedido + cargador del catálogo)
// con un Firebase simulado que reproduce el orden malo: el inicio de sesión
// termina ANTES de que llegue el rechazo de la primera suscripción.
const fs=require('fs'),vm=require('vm');const acorn=require('acorn');
const [HTML,label]=process.argv.slice(2);
const html=fs.readFileSync(HTML,'utf8');
// Script principal completo (incluye la función autoejecutable de arranque)
const scripts=[...html.matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const main=scripts.find(s=>s.includes('initFirebasePedido'));
// Quedarse solo con lo necesario: declaraciones del cargador + arranque
const ast=acorn.parse(main,{ecmaVersion:'latest'});
const want=new Set(['SUPPLIES','qty','CAT_CONFIG','SUPPLIES_CACHE_KEY','SUPPLIES_RETRY_MS','_suppliesUnsub','_suppliesLive','_suppliesRetryTimer','_suppliesRetryN','_suppliesBannerTimer',
  'applySupplies','_setSuppliesLive','_renderCachedSupplies','_subscribeSupplies','_scheduleSuppliesRetry','_suppliesRetryNow',
  '_suppliesSubscribed','loadSuppliesFromFirestore','_firebaseAuthReady','_firebaseAuthError']);
let code='';
for(const n of ast.body){
  const src=main.slice(n.start,n.end);
  if(n.type==='FunctionDeclaration'&&want.has(n.id.name)) code+=src+'\n';
  else if(n.type==='VariableDeclaration'&&n.declarations.some(d=>want.has(d.id.name))) code+=src+'\n';
  else if(n.type==='ExpressionStatement'&&src.includes('initFirebasePedido')) code+=src+'\n';
}
// ── Firebase simulado ──
let attempts=0, listeners=[], authCb=null, now=0; const timers=[];
const tick=ms=>{ now+=ms; timers.sort((a,b)=>a.t-b.t); while(timers.length&&timers[0].t<=now){ const t=timers.shift(); t.fn(); timers.sort((a,b)=>a.t-b.t);} };
const sim={
  currentUser:null,
  db:{collection:()=>({doc:()=>({onSnapshot:(a,b,c)=>{ const [next,err]=typeof a==='function'?[a,b]:[b,c];
    attempts++; const L={next,err,on:true}; listeners.push(L);
    if(attempts===1){ // primera: sin sesión → rechazo que llega TARDE (después del login)
      timers.push({t:now+3000,fn:()=>{ if(L.on){L.on=false; err({code:'permission-denied'});} }});
    } else { // siguientes: con sesión → datos
      timers.push({t:now+200,fn:()=>{ if(L.on) next({exists:true,metadata:{fromCache:false},data:()=>({data:[{id:'a',name:'Guantes',category:'Desc',active:true},{id:'n',name:'Insumo NUEVO',category:'Desc',active:true}]})}); }});
    }
    return ()=>{L.on=false;};
  }})})}};
const els={}; const el=id=>els[id]||(els[id]={classList:{_s:new Set(),add(c){this._s.add(c)},remove(c){this._s.delete(c)},has(c){return this._s.has(c)}},value:''});
let rendered=null;
const ctx={console:{log(){},warn(){},error(){}},JSON,Object,Array,Math,Date,Promise,String,
  setTimeout:(fn,ms)=>{const t={t:now+ms,fn};timers.push(t);return t;},clearTimeout:t=>{const i=timers.indexOf(t);if(i>=0)timers.splice(i,1);},
  localStorage:{_d:{pedido_supplies_cache:JSON.stringify([{id:'a',name:'Guantes',category:'Desc',active:true}])},getItem(k){return this._d[k]||null},setItem(k,v){this._d[k]=v}},
  document:{getElementById:el},toast(){},renderAll(){rendered=JSON.stringify(ctx.__S());},refreshStats(){},subscribeToPedidos(){},
  window:{},
  firebase:{apps:[],initializeApp(){this.apps.push(1);},firestore:()=>sim.db,
    auth:()=>({get currentUser(){return sim.currentUser;},onAuthStateChanged(cb){authCb=cb;},
      signInAnonymously(){return new Promise(res=>timers.push({t:now+500,fn:()=>{sim.currentUser={isAnonymous:true};res();authCb&&authCb(sim.currentUser);}}));}})}};
vm.createContext(ctx);
vm.runInContext(code+';globalThis.__S=()=>SUPPLIES;',ctx);
// Visitante nuevo: Firebase informa "sin sesión" → Pedido pide sesión anónima
authCb(null);
// (el tiempo avanza en el bucle de abajo, dejando correr las promesas en cada paso)
(async()=>{
  // dejar correr promesas entre ticks
  for(let i=0;i<400;i++){ await null; tick(100); }
  const tieneNuevo=String(rendered).includes('Insumo NUEVO');
  const banner=el('syncBanner').classList.has('visible');
  console.log(`  [${label}] suscripciones intentadas: ${attempts} · recibió el alta de Stock: ${tieneNuevo?'SÍ':'NO'} · aviso de "sin conexión" visible: ${banner?'sí':'no'}`);
  process.exitCode=tieneNuevo?0:1;
})();
