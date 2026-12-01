// Ciclo completo: respaldo → borrar todo → restaurar → comparar (emulador).
const fs=require('./fsrest');const {execFileSync}=require('child_process');const nfs=require('fs');
const P='medtrack-cima-3e9c1', BUCKET='medtrack-cima-3e9c1.appspot.com';
const REPO=require('path').resolve(__dirname,'..','..');
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  PASS ':'  FAIL ')+m);};
async function token(email){
  await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'prueba123',returnSecureToken:true})});
  const r=await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'prueba123',returnSecureToken:true})});
  return (await r.json()).idToken;
}
(async()=>{
  await fs.reset();
  const sup={data:[{id:'a',name:'Guantes',price:12.5,priceHistory:[{price:12.5,date:'2026-11-01',origin:'manual'}]}],suppliers:[{id:'p1',name:'Prov'}]};
  const gn={stock:{a:5},lotes:{a:[{id:'L1',numeroLote:'X1',fechaVenc:'2027-01-01',qty:5}]},movementsMigrated:true};
  const mov={id:'m1',supplyId:'a',type:'entrada',qty:5,date:'2026-11-30',time:'10:00',lotesConsumidos:[]};
  const sol={solicitante:'Ana',sector:'GN',firma:'data:image/png;base64,AAAA',items:[{id:'a',cantidad:2}],leido:true};
  await fs.setDoc('insumos_cima/supplies',sup);await fs.setDoc('insumos_cima/center_GN',gn);
  await fs.setDoc('insumos_cima/center_GN/movements/m1',mov);await fs.setDoc('insumos_cima/solicitudes_log/items/s1',sol);
  await fs.setDoc('insumos_users/ana@cima.com',{email:'ana@cima.com'});
  // 1) Respaldo real con la función
  const tok=await token('ivangarcian@gmail.com');
  const r=await (await fetch(`http://127.0.0.1:5051/${P}/us-central1/backupAhora`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+tok},body:JSON.stringify({data:{}})})).json();
  ok(r.result&&r.result.ok,'respaldo hecho');
  const hoy=r.result.fecha;
  const buf=Buffer.from(await (await fetch(`http://127.0.0.1:9199/v0/b/${BUCKET}/o/${encodeURIComponent('respaldos-insumos/'+hoy+'.json.gz')}?alt=media`,{headers:{Authorization:'Bearer owner'}})).arrayBuffer());
  const f=require('path').join(__dirname,'out','respaldo-prueba.json.gz'); nfs.writeFileSync(f,buf);
  // 2) Desastre: se borra todo
  await fs.reset();
  ok(!(await fs.getDoc('insumos_cima/supplies')),'(desastre simulado: base vacía)');
  const env={...process.env,FIRESTORE_EMULATOR_HOST:'127.0.0.1:8085',GCLOUD_PROJECT:P};
  const run=a=>execFileSync('node',[REPO+'/tools/restaurar-respaldo.js',f,...a],{cwd:require('path').join(REPO,'functions'),env}).toString();
  // 3) Simulación: no escribe
  const sim=run([]);
  ok(/SIMULACIÓN: no se escribió nada/.test(sim)&&!(await fs.getDoc('insumos_cima/supplies')),'sin --escribir solo simula y no toca la base');
  // 4) Restauración real
  const out=run(['--escribir']);
  ok(/Restauración completa/.test(out),'restauración completa');
  const s2=await fs.getDoc('insumos_cima/supplies'),g2=await fs.getDoc('insumos_cima/center_GN'),m2=await fs.getDoc('insumos_cima/center_GN/movements/m1'),so2=await fs.getDoc('insumos_cima/solicitudes_log/items/s1'),u2=await fs.getDoc('insumos_users/ana@cima.com');
  ok(JSON.stringify(s2)===JSON.stringify(sup),'catálogo idéntico (con historial de precios y proveedores)');
  ok(JSON.stringify(g2)===JSON.stringify(gn),'sucursal idéntica (stock y lotes con número)');
  ok(JSON.stringify(m2)===JSON.stringify(mov),'movimiento idéntico');
  ok(JSON.stringify(so2)===JSON.stringify(sol),'pedido idéntico (con firma)');
  ok(u2&&u2.email==='ana@cima.com','usuarios restaurados');
  // 5) Restauración parcial
  await fs.setDoc('insumos_cima/center_GN',{stock:{a:999},lotes:{},movementsMigrated:true});
  await fs.setDoc('insumos_cima/supplies',{data:[{id:'z',name:'cambiado'}],suppliers:[]});
  run(['--escribir','--solo=insumos_cima/center_GN']);
  ok((await fs.getDoc('insumos_cima/center_GN')).stock.a===5&&(await fs.getDoc('insumos_cima/supplies')).data[0].id==='z','--solo restaura únicamente lo pedido (GN) sin tocar el resto');
  console.log(`\n${pass} PASS · ${fail} FAIL`);process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e.stdout?e.stdout.toString():'',e);process.exit(1);});
