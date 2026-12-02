// Reglas de Firestore (firestore.rules v6) contra el emulador: lo legítimo que
// hacen las apps sigue permitido y lo que puede perder datos queda bloqueado.
//   cp ../../firestore.rules .
//   firebase emulators:start --only firestore --project medtrack-cima-3e9c1   # en otra terminal
//   npm install --no-save @firebase/rules-unit-testing@3 firebase@10
//   node e2e-reglas.js
const fs=require('fs'),path=require('path');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {doc,setDoc,updateDoc,deleteDoc,getDoc,arrayUnion}=require('firebase/firestore');
let pass=0,fail=0;
async function expect(ok,label,fn){
  try{ await (ok?assertSucceeds(fn()):assertFails(fn())); pass++; console.log('  PASS '+(ok?'permite: ':'bloquea: ')+label); }
  catch(e){ fail++; console.log('  FAIL '+(ok?'debía permitir: ':'debía bloquear: ')+label+' — '+(e.message||e).split('\n')[0]); }
}
const items=n=>Array.from({length:n},(_,i)=>({id:'s'+i,name:'Insumo '+i,active:true,price:100+i}));
const stock=n=>Object.fromEntries(Array.from({length:n},(_,i)=>['s'+i,i]));
(async()=>{
  const env=await initializeTestEnvironment({projectId:'medtrack-cima-3e9c1',
    firestore:{host:'127.0.0.1',port:8085,rules:fs.readFileSync(path.join(__dirname,'firestore.rules'),'utf8')}});
  const seed=async()=>{ await env.clearFirestore(); await env.withSecurityRulesDisabled(async c=>{ const db=c.firestore();
    await setDoc(doc(db,'insumos_users/equipo@cima.test'),{role:'user'});
    await setDoc(doc(db,'insumos_cima/supplies'),{data:items(10),suppliers:[{id:'p1',name:'Prov'}]});
    await setDoc(doc(db,'insumos_cima/supplies/historial/s1'),{entries:[{price:100,date:'2026-11-01'}]});
    await setDoc(doc(db,'insumos_cima/center_GN'),{stock:stock(10),lotes:{s1:[{id:'l1',qty:1,vence:'2027-01-01'}]},movementsMigrated:true});
    await setDoc(doc(db,'insumos_cima/center_GN/movements/m1'),{type:'entrada',qty:1});
    await setDoc(doc(db,'insumos_cima/center_Sarmiento'),{stock:stock(10),lotes:{},movements:[]});
    await setDoc(doc(db,'insumos_cima/solicitudes_log/items/p1'),{solicitante:'X',items:[],leido:false});
    await setDoc(doc(db,'insumos_cima/sistema/errores/e1'),{kind:'error'});
    await setDoc(doc(db,'insumos_cima/entregas/items/x1'),{a:1});
    await setDoc(doc(db,'insumos_cima/practicas_mes'),{meses:{'2026-11':{a:1}}});
    await setDoc(doc(db,'cima_backups/2026-12-01'),{supplies:items(10)});
  }); };
  await seed();
  const team=env.authenticatedContext('u1',{email:'equipo@cima.test',firebase:{sign_in_provider:'password'}}).firestore();
  const admin=env.authenticatedContext('u0',{email:'ivangarcian@gmail.com',firebase:{sign_in_provider:'password'}}).firestore();
  const otro=env.authenticatedContext('u2',{email:'intruso@gmail.com',firebase:{sign_in_provider:'password'}}).firestore();
  const anon=env.authenticatedContext('u3',{firebase:{sign_in_provider:'anonymous'}}).firestore();

  console.log('— Uso normal de Stock (equipo autorizado) —');
  await expect(true,'cambiar un precio (catálogo completo)',()=>setDoc(doc(team,'insumos_cima/supplies'),{data:items(10).map(x=>({...x,price:x.price+1})),suppliers:[]}));
  await expect(true,'alta de insumo',()=>setDoc(doc(team,'insumos_cima/supplies'),{data:items(11),suppliers:[]}));
  await expect(true,'catálogo con algunos insumos menos (restaurar respaldo viejo)',()=>setDoc(doc(team,'insumos_cima/supplies'),{data:items(6),suppliers:[]}));
  await seed();
  await expect(true,'entrada de stock en un centro (transacción normal)',()=>setDoc(doc(team,'insumos_cima/center_GN'),{stock:{...stock(10),s1:5},lotes:{},movementsMigrated:true}));
  await expect(true,'centro sin migrar sigue guardando su lista de movimientos',()=>setDoc(doc(team,'insumos_cima/center_Sarmiento'),{stock:stock(10),lotes:{},movements:[{id:'a'}]}));
  await expect(true,'registrar un movimiento',()=>setDoc(doc(team,'insumos_cima/center_GN/movements/m2'),{type:'salida',qty:1}));
  await expect(true,'borrar/corregir un movimiento',()=>deleteDoc(doc(team,'insumos_cima/center_GN/movements/m1')));
  await expect(true,'guardar historial de precios',()=>setDoc(doc(team,'insumos_cima/supplies/historial/s1'),{entries:[{price:101}]}));
  await expect(true,'marcar pedido entregado',()=>updateDoc(doc(team,'insumos_cima/solicitudes_log/items/p1'),{entregado:true,leido:true}));
  await expect(true,'preparar ítems de un pedido (arrayUnion)',()=>updateDoc(doc(team,'insumos_cima/solicitudes_log/items/p1'),{itemsPreparados:arrayUnion('s1')}));
  await expect(true,'respaldo rápido',()=>setDoc(doc(team,'cima_backups/2026-12-02'),{supplies:items(10)}));
  await expect(true,'borrar errores viejos',()=>deleteDoc(doc(team,'insumos_cima/sistema/errores/e1')));
  await expect(true,'latido de dispositivo',()=>setDoc(doc(team,'insumos_cima/sistema/dispositivos/d1'),{v:'6.16'}));
  await expect(true,'anular una entrega de equipos',()=>deleteDoc(doc(team,'insumos_cima/entregas/items/x1')));
  await expect(true,'prácticas del mes',()=>setDoc(doc(team,'insumos_cima/practicas_mes'),{meses:{'2026-12':{b:1}}},{merge:true}));
  await expect(true,'leer centros',()=>getDoc(doc(team,'insumos_cima/center_GN')));
  await expect(true,'admin: eliminar un pedido',()=>deleteDoc(doc(admin,'insumos_cima/solicitudes_log/items/p1')));
  await expect(true,'admin: restaurar centro desde respaldo (conserva migrado)',()=>setDoc(doc(admin,'insumos_cima/center_GN'),{stock:stock(9),lotes:{},movementsMigrated:true}));

  console.log('— Pedido de Insumos (anónimo) —');
  await expect(true,'leer el catálogo',()=>getDoc(doc(anon,'insumos_cima/supplies')));
  await expect(true,'enviar un pedido',()=>setDoc(doc(anon,'insumos_cima/solicitudes_log/items/p9'),{solicitante:'Ana',sector:'CRS',items:[{id:'s1',cantidad:2}],leido:false}));
  await expect(false,'leer stock de un centro',()=>getDoc(doc(anon,'insumos_cima/center_GN')));
  await expect(false,'modificar el catálogo',()=>setDoc(doc(anon,'insumos_cima/supplies'),{data:items(10)}));
  await expect(false,'enviar un pedido ya marcado entregado',()=>setDoc(doc(anon,'insumos_cima/solicitudes_log/items/p8'),{solicitante:'Ana',items:[],leido:false,entregado:true}));

  console.log('— Pérdida de datos (bloqueado aun para el equipo) —');
  await seed();
  await expect(false,'borrar el catálogo',()=>deleteDoc(doc(team,'insumos_cima/supplies')));
  await expect(false,'borrar el catálogo (admin)',()=>deleteDoc(doc(admin,'insumos_cima/supplies')));
  await expect(false,'borrar el centro GN',()=>deleteDoc(doc(team,'insumos_cima/center_GN')));
  await expect(false,'borrar el centro Sarmiento (admin)',()=>deleteDoc(doc(admin,'insumos_cima/center_Sarmiento')));
  await expect(false,'catálogo vacío',()=>setDoc(doc(team,'insumos_cima/supplies'),{data:[],suppliers:[]}));
  await expect(false,'catálogo sin la lista de insumos',()=>setDoc(doc(team,'insumos_cima/supplies'),{suppliers:[]}));
  await expect(false,'catálogo que pierde más de la mitad de golpe (10 → 4)',()=>setDoc(doc(team,'insumos_cima/supplies'),{data:items(4),suppliers:[]}));
  await expect(false,'centro sin stock',()=>setDoc(doc(team,'insumos_cima/center_GN'),{lotes:{},movementsMigrated:true}));
  await expect(false,'centro vacío',()=>setDoc(doc(team,'insumos_cima/center_GN'),{}));
  await expect(false,'centro que pierde más de la mitad del stock (10 → 3 insumos)',()=>setDoc(doc(team,'insumos_cima/center_GN'),{stock:stock(3),lotes:{},movementsMigrated:true}));
  await expect(false,'versión vieja reescribe GN con la lista de movimientos (des-migra)',()=>setDoc(doc(team,'insumos_cima/center_GN'),{stock:stock(10),lotes:{},movements:[]}));
  await expect(false,'borrar historial de precios',()=>deleteDoc(doc(team,'insumos_cima/supplies/historial/s1')));
  await expect(false,'borrar un respaldo rápido',()=>deleteDoc(doc(admin,'cima_backups/2026-12-01')));
  await expect(false,'equipo (no admin) borra un pedido',()=>deleteDoc(doc(team,'insumos_cima/solicitudes_log/items/p1')));
  await expect(false,'cuenta no autorizada escribe stock',()=>setDoc(doc(otro,'insumos_cima/center_GN'),{stock:stock(10),lotes:{},movementsMigrated:true}));
  await expect(false,'cuenta no autorizada lee stock',()=>getDoc(doc(otro,'insumos_cima/center_GN')));
  await expect(false,'cuenta no autorizada escribe un movimiento',()=>setDoc(doc(otro,'insumos_cima/center_GN/movements/z'),{qty:1}));

  await env.cleanup();
  console.log(`${pass} PASS · ${fail} FAIL`);process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
