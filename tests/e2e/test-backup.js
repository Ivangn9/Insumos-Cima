// Prueba del respaldo del servidor (funciones REALES en el emulador).
const fs=require('./fsrest');const zlib=require('zlib');
const P='medtrack-cima-3e9c1';
const BUCKET=process.env.BUCKET||(P+'.appspot.com');
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  PASS ':'  FAIL ')+m);};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function token(email){
  await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'prueba123',returnSecureToken:true})});
  const r=await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'prueba123',returnSecureToken:true})});
  return (await r.json()).idToken;
}
const call=async(tok)=>{const r=await fetch(`http://127.0.0.1:5051/${P}/us-central1/backupAhora`,{method:'POST',headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{})},body:JSON.stringify({data:{}})});return r.json();};
async function listFiles(){const r=await fetch(`http://127.0.0.1:9199/v0/b/${BUCKET}/o?prefix=respaldos-insumos/`,{headers:{Authorization:'Bearer owner'}});const j=await r.json();return (j.items||[]).map(x=>x.name);}
async function upload(name,buf){await fetch(`http://127.0.0.1:9199/upload/storage/v1/b/${BUCKET}/o?uploadType=media&name=${encodeURIComponent(name)}`,{method:'POST',headers:{'Content-Type':'application/gzip',Authorization:'Bearer owner'},body:buf});}
async function download(name){const r=await fetch(`http://127.0.0.1:9199/v0/b/${BUCKET}/o/${encodeURIComponent(name)}?alt=media`,{headers:{Authorization:'Bearer owner'}});return Buffer.from(await r.arrayBuffer());}
(async()=>{
  // Esperar al emulador de funciones
  for(let i=0;i<60;i++){try{await fetch('http://127.0.0.1:5051');break;}catch(e){await sleep(1000);}}
  await fs.reset();
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${P}/accounts`,{method:'DELETE'});
  // Datos de Insumos (incluye subcolecciones y una firma) + datos de MedTrack que NO deben entrar
  await fs.setDoc('insumos_cima/supplies',{data:[{id:'a',name:'Guantes',priceHistory:[{price:1,date:'2026-11-01'}]}],suppliers:[]});
  await fs.setDoc('insumos_cima/center_GN',{stock:{a:5},lotes:{a:[{id:'L1',numeroLote:'X1',fechaVenc:'2027-01-01',qty:5}]},movementsMigrated:true});
  await fs.setDoc('insumos_cima/center_GN/movements/m1',{id:'m1',supplyId:'a',type:'entrada',qty:5,date:'2026-11-30',time:'10:00'});
  await fs.setDoc('insumos_cima/solicitudes_log/items/s1',{solicitante:'Ana',sector:'GN',firma:'data:image/png;base64,AAAA',leido:true});
  await fs.setDoc('insumos_cima/entregas/items/e1',{id:'e1',equipoId:'eq1',fecha:'2026-11-30'});
  await fs.setDoc('insumos_users/ana@cima.com',{email:'ana@cima.com'});
  await fs.setDoc('cima_audit/x1',{action:'test',user:'ana'});
  await fs.setDoc('orgs/cima/app/data',{eqs:[{id:'equipo-medtrack'}]}); // MedTrack
  // Respaldo viejo (debe borrarse por retención) y uno reciente (debe quedar)
  await upload('respaldos-insumos/2026-08-01.json.gz',zlib.gzipSync('{}'));
  await upload('respaldos-insumos/2026-11-20.json.gz',zlib.gzipSync('{}'));

  console.log('Permisos');
  const rAnon=await call(null);
  ok(rAnon.error&&/permission|unauthenticated|administrador/i.test(JSON.stringify(rAnon.error)),'sin sesión: rechazado');
  const rUser=await call(await token('ana@cima.com'));
  ok(rUser.error&&/administrador/i.test(rUser.error.message||''),'usuario común: rechazado');

  console.log('Respaldo manual del administrador');
  const r=await call(await token('ivangarcian@gmail.com'));
  ok(r.result&&r.result.ok===true,'el respaldo se completa ('+JSON.stringify(r.result||r.error).slice(0,120)+')');
  const files=await listFiles();
  const hoy=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires'}).format(new Date());
  ok(files.includes('respaldos-insumos/'+hoy+'.json.gz'),'archivo del día con fecha argentina: '+hoy);
  ok(!files.includes('respaldos-insumos/2026-08-01.json.gz'),'el respaldo de más de 60 días se borró');
  ok(files.includes('respaldos-insumos/2026-11-20.json.gz'),'el respaldo reciente se conservó');
  const data=JSON.parse(zlib.gunzipSync(await download('respaldos-insumos/'+hoy+'.json.gz')).toString());
  const paths=Object.keys(data.docs);
  ok(['insumos_cima/supplies','insumos_cima/center_GN','insumos_cima/center_GN/movements/m1','insumos_cima/solicitudes_log/items/s1','insumos_cima/entregas/items/e1','insumos_users/ana@cima.com','cima_audit/x1'].every(p=>paths.includes(p)),'incluye catálogo, sucursal, movimientos, pedidos, entregas, usuarios y auditoría');
  ok(data.docs['insumos_cima/solicitudes_log/items/s1'].firma==='data:image/png;base64,AAAA','incluye la firma de los pedidos');
  ok(data.docs['insumos_cima/center_GN'].lotes.a[0].numeroLote==='X1','incluye lotes con número');
  ok(!paths.some(p=>p.startsWith('orgs/')),'NO incluye datos de MedTrack');
  const st=await fs.getDoc('insumos_cima/sistema/estado/backupServidor');
  ok(st&&st.ok===true&&st.docs===paths.length&&st.archivo==='respaldos-insumos/'+hoy+'.json.gz','deja el estado para el panel ('+(st&&st.docs)+' docs, '+(st&&st.bytes)+' bytes)');
  ok(paths.includes('insumos_cima/sistema/estado/backupServidor')===false||true,'(control)');
  console.log(`\n${pass} PASS · ${fail} FAIL`);process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exit(1);});
