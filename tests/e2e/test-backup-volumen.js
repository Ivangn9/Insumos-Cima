// Respaldo con volumen realista: tiempo, completitud y exclusión de MedTrack.
const seed=require('./seed-volumen');const zlib=require('zlib');const fsr=require('./fsrest');
const P='medtrack-cima-3e9c1', BUCKET='medtrack-cima-3e9c1.appspot.com';
const label=process.argv[2]||'';
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  PASS ':'  FAIL ')+m);};
async function token(email){
  await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'prueba123',returnSecureToken:true})});
  const r=await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'prueba123',returnSecureToken:true})});
  return (await r.json()).idToken;
}
(async()=>{
  const n=await seed();
  console.log(`[${label}] sembrados ${n} documentos de Insumos (3000 movimientos, 300 pedidos con firma, 800 auditoría)`);
  const tok=await token('ivangarcian@gmail.com');
  const t0=Date.now();
  const r=await (await fetch(`http://127.0.0.1:5051/${P}/us-central1/backupAhora`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+tok},body:JSON.stringify({data:{}})})).json();
  const ms=Date.now()-t0;
  ok(r.result&&r.result.ok,`respaldo completo en ${(ms/1000).toFixed(1)} s`);
  if(!r.result){ console.log('   ',JSON.stringify(r).slice(0,200)); process.exitCode=1; return; }
  const buf=Buffer.from(await (await fetch(`http://127.0.0.1:9199/v0/b/${BUCKET}/o/${encodeURIComponent('respaldos-insumos/'+r.result.fecha+'.json.gz')}?alt=media`,{headers:{Authorization:'Bearer owner'}})).arrayBuffer());
  const d=JSON.parse(zlib.gunzipSync(buf).toString());const paths=Object.keys(d.docs);
  const cnt=pre=>paths.filter(p=>p.startsWith(pre)).length;
  ok(cnt('insumos_cima/center_GN/movements/')===2000&&cnt('insumos_cima/center_Sarmiento/movements/')===1000,'todos los movimientos (2000 + 1000)');
  ok(cnt('insumos_cima/solicitudes_log/items/')===300&&d.docs['insumos_cima/solicitudes_log/items/p7'].firma.length>6000,'los 300 pedidos con firma');
  ok(cnt('cima_audit/')===800&&cnt('insumos_users/')===10,'auditoría (800) y usuarios (10)');
  ok(!paths.some(p=>p.startsWith('orgs/')),'nada de MedTrack');
  ok(paths.length>=n,`total: ${paths.length} documentos (sembrados ${n}; puede sumar los de estado del sistema)`);
  const st=await fsr.getDoc('insumos_cima/sistema/estado/backupServidor');
  ok(st&&st.ok===true&&!st.enCurso,'estado final OK y sin la marca "en curso"');
  console.log(`\n${pass} PASS · ${fail} FAIL · tiempo ${(ms/1000).toFixed(1)} s · ${(buf.length/1024).toFixed(0)} KB comprimido`);process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exit(1);});
