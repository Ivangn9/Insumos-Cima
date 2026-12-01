const vm = require('vm');
const { DB, FieldValue } = require('./fakefs');
const extract = require('./extract');
const code = extract(process.argv[2], ['PEDIDO_TIMEOUT_MS','_pedidoPending','enviarPedido']).replace('const PEDIDO_TIMEOUT_MS = 20000;','const PEDIDO_TIMEOUT_MS = 50;');
let pass=0, fail=0; const ok=(c,m)=>{ c?pass++:fail++; console.log((c?'  PASS ':'  FAIL ')+m); };
(async()=>{
  const db=new DB(); const els={}; const toasts=[];
  const el=id=>els[id]||(els[id]={value:'',textContent:'',innerHTML:'',disabled:false,classList:{add(c){els[id].open=true},remove(){}}});
  el('solicitante').value='Ana'; el('fecha').value='2026-10-02'; el('sector').value='GN';
  const ctx={console:{log(){},warn(){},error(){}},JSON,Object,Promise,Error,String,setTimeout,clearTimeout,
    document:{getElementById:el}, toast:m=>toasts.push(m), db, el,
    firebase:{auth:()=>({currentUser:{uid:'anon'}}),firestore:{FieldValue}},
    SUPPLIES:{Cat:{items:[{id:'a',name:'A'}]}}, qty:{a:{cantidad:2,caja:0,pack:0}}, customItems:[],
    hasQty:id=>id==='a', _ensurePedidoAuth:async()=>{}};
  vm.createContext(ctx);
  vm.runInContext(`window={_pedidoDB:db}; ${code}; globalThis.enviar=enviarPedido;`,ctx);
  const col=()=>[...db.store.keys()].filter(k=>k.startsWith('insumos_cima/solicitudes_log/items/'));
  // Reglas como las reales: anónimo solo puede CREAR (una 2da escritura al mismo doc = update → denegado)
  db.rules=(op,d)=>{ if(op.path.includes('solicitudes_log')&&d.store.has(op.path)) throw Object.assign(new Error('denied'),{code:'permission-denied'}); };

  // 1) Señal tan mala que no llega confirmación: no queda colgado, avisa
  const realCommit=db._commit.bind(db); let hold=null;
  db._commit=ops=>new Promise(res=>{ hold=()=>{ realCommit(ops); res(); }; });
  await ctx.enviar();
  ok(el('errorTitle').textContent==='Sin confirmación del servidor','sin confirmación en el tiempo límite: avisa en vez de quedar en "Enviando…"');
  ok(el('btnEnviar').disabled===false,'el botón vuelve a habilitarse');
  // el primer envío termina llegando tarde
  hold(); await new Promise(r=>setTimeout(r,10)); db._commit=realCommit;
  ok(col().length===1,'el pedido llegó (tarde)');
  // 2) La persona reintenta: NO se duplica y se toma como enviado
  toasts.length=0; await ctx.enviar();
  ok(col().length===1,'reintento NO duplica el pedido');
  ok(toasts.some(t=>t.includes('enviado correctamente')),'el reintento informa éxito (ya había llegado)');
  // 3) Un pedido nuevo (otro contenido) sí crea otro documento
  ctx.qty.a.cantidad=5; await ctx.enviar();
  ok(col().length===2,'un pedido distinto se envía como nuevo');
  console.log(`\n${pass} PASS · ${fail} FAIL`); process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exitCode=1;});
