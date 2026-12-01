// Siembra volumen realista en el emulador usando commits por lotes (REST).
const P='medtrack-cima-3e9c1';
const BASE=`http://127.0.0.1:8085/v1/projects/${P}/databases/(default)/documents`;
function enc(v){ if(v===null) return {nullValue:null}; if(typeof v==='boolean') return {booleanValue:v};
  if(typeof v==='number') return Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v}; if(typeof v==='string') return {stringValue:v};
  if(Array.isArray(v)) return {arrayValue:{values:v.map(enc)}}; return {mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,enc(x)]))}}; }
async function commit(writes){ const r=await fetch(BASE+':commit',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer owner'},body:JSON.stringify({writes})}); if(!r.ok) throw new Error(await r.text()); }
async function put(docs){ for(let i=0;i<docs.length;i+=400){ await commit(docs.slice(i,i+400).map(([path,data])=>({update:{name:`projects/${P}/databases/(default)/documents/${path}`,fields:enc(data).mapValue.fields}}))); } }
module.exports=async function seed(){
  await fetch(`http://127.0.0.1:8085/emulator/v1/projects/${P}/databases/(default)/documents`,{method:'DELETE'});
  const docs=[];
  docs.push(['insumos_cima/supplies',{data:Array.from({length:234},(_,i)=>({id:'s'+i,name:'Insumo '+i,price:100,active:true})),suppliers:[]}]);
  docs.push(['insumos_cima/center_GN',{stock:{s0:5},lotes:{},movementsMigrated:true}]);
  docs.push(['insumos_cima/center_Sarmiento',{stock:{s0:5},lotes:{},movementsMigrated:true}]);
  for(let i=0;i<2000;i++) docs.push([`insumos_cima/center_GN/movements/m${i}`,{id:'m'+i,supplyId:'s'+(i%234),type:i%3?'salida':'entrada',qty:1+i%9,date:'2026-11-01',time:'10:00'}]);
  for(let i=0;i<1000;i++) docs.push([`insumos_cima/center_Sarmiento/movements/n${i}`,{id:'n'+i,supplyId:'s'+(i%234),type:'salida',qty:2,date:'2026-11-02',time:'11:00'}]);
  const firma='data:image/png;base64,'+'A'.repeat(6000);
  for(let i=0;i<300;i++) docs.push([`insumos_cima/solicitudes_log/items/p${i}`,{solicitante:'Persona '+i,sector:'GN',firma,items:[{id:'s1',cantidad:2}],leido:true}]);
  for(let i=0;i<800;i++) docs.push([`cima_audit/a${i}`,{action:'mov_salida',user:'x@cima.com',description:'Salida '+i}]);
  for(let i=0;i<10;i++) docs.push([`insumos_users/u${i}@cima.com`,{email:`u${i}@cima.com`}]);
  docs.push(['orgs/cima/app/data',{eqs:[{id:'medtrack'}]}]); // MedTrack: NO debe entrar
  await put(docs);
  return docs.length-1; // docs de Insumos sembrados
};
