// Acceso de administrador al emulador de Firestore (Bearer owner salta las reglas).
const BASE='http://127.0.0.1:8085/v1/projects/medtrack-cima-3e9c1/databases/(default)/documents/';
function enc(v){
  if(v===null||v===undefined) return {nullValue:null};
  if(typeof v==='boolean') return {booleanValue:v};
  if(typeof v==='number') return Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v};
  if(typeof v==='string') return {stringValue:v};
  if(Array.isArray(v)) return {arrayValue:{values:v.map(enc)}};
  return {mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,enc(x)]))}};
}
function dec(f){
  if('nullValue' in f) return null; if('booleanValue' in f) return f.booleanValue;
  if('integerValue' in f) return Number(f.integerValue); if('doubleValue' in f) return f.doubleValue;
  if('stringValue' in f) return f.stringValue; if('timestampValue' in f) return f.timestampValue;
  if('arrayValue' in f) return (f.arrayValue.values||[]).map(dec);
  if('mapValue' in f) return Object.fromEntries(Object.entries(f.mapValue.fields||{}).map(([k,x])=>[k,dec(x)]));
  return undefined;
}
const H={'Content-Type':'application/json','Authorization':'Bearer owner'};
async function setDoc(path,obj){
  const r=await fetch(BASE+path,{method:'PATCH',headers:H,body:JSON.stringify({fields:enc(obj).mapValue.fields})});
  if(!r.ok) throw new Error('setDoc '+path+' '+r.status+' '+await r.text());
}
async function getDoc(path){
  const r=await fetch(BASE+path,{headers:H}); if(r.status===404) return null;
  const j=await r.json(); return dec({mapValue:{fields:j.fields||{}}});
}
async function reset(){ await fetch('http://127.0.0.1:8085/emulator/v1/projects/medtrack-cima-3e9c1/databases/(default)/documents',{method:'DELETE'}); }
module.exports={setDoc,getDoc,reset};
