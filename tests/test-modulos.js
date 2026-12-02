// Partes del código de Stock separadas en js/ (V6.16): controles que evitan
// romper la app al seguir separando.
const fs=require('fs'),path=require('path');const acorn=require('acorn');
const [STOCK]=process.argv.slice(2);
const ROOT=path.dirname(STOCK);
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  PASS ':'  FAIL ')+m);};
const html=fs.readFileSync(STOCK,'utf8');
const ver=(html.match(/const APP_VERSION = "([^"]+)"/)||[])[1];
const sw=fs.readFileSync(path.join(ROOT,'firebase-messaging-sw.js'),'utf8');
const swVer=(sw.match(/const APP_VERSION = '([^']+)'/)||[])[1];
ok(ver&&ver===swVer,`APP_VERSION igual en la app y el service worker (${ver} / ${swVer})`);
const local=[...html.matchAll(/<script src="(js\/[^"]+)"><\/script>/g)].map(m=>m[1]);
ok(local.length>0,'la app carga partes desde js/: '+local.join(', '));
const swRe=eval((sw.match(/const LOCAL_ASSETS = (\/.*\/);/)||[])[1]);
for(const src of local){
  const [file,q]=src.split('?');
  ok(fs.existsSync(path.join(ROOT,file)),file+' existe');
  ok(q==='v='+ver,file+' se pide con ?v='+ver+' (si no, un dispositivo podría mezclar versiones)');
  ok(swRe.test('/Insumos-Cima/'+file),file+' lo guarda el service worker (abre sin conexión)');
}
// Todo el código, en el orden en que lo ejecuta el navegador
const re=/<script([^>]*)>([\s\S]*?)<\/script>/g;const parts=[];let m;
while((m=re.exec(html))){ const src=(m[1].match(/\ssrc="([^"]+)"/)||[])[1];
  if(!src) parts.push({name:'(script del HTML)',code:m[2]});
  else if(!/^(https?:)?\/\//.test(src)) parts.push({name:src.split('?')[0],code:fs.readFileSync(path.join(ROOT,src.split('?')[0]),'utf8')}); }
const decl=new Map();let parsed=true;
parts.forEach((p,i)=>{ try{ p.ast=acorn.parse(p.code,{ecmaVersion:'latest',sourceType:'script'}); }catch(e){ parsed=false; ok(false,p.name+' no se puede leer: '+e.message); return; }
  p.names=[]; for(const n of p.ast.body){
    if(n.type==='FunctionDeclaration'||n.type==='ClassDeclaration') p.names.push(n.id.name);
    if(n.type==='VariableDeclaration') n.declarations.forEach(d=>d.id.type==='Identifier'&&p.names.push(d.id.name)); }
});
if(parsed){
  const dups=[];parts.forEach((p,i)=>p.names.forEach(n=>{ if(decl.has(n)&&p.names!==undefined) dups.push(n+' ('+decl.get(n)+' y '+p.name+')'); else decl.set(n,p.name); }));
  ok(!dups.length,'ningún nombre declarado dos veces entre archivos'+(dups.length?': '+dups.slice(0,5).join(', '):''));
  // Lo que cada parte ejecuta al cargar no puede usar algo declarado en una parte POSTERIOR
  const topIds=(node,out)=>{ if(!node||typeof node!=='object'||/Function/.test(node.type)) return;
    if(node.type==='Identifier') out.add(node.name);
    for(const k in node){ const v=node[k]; if(Array.isArray(v)) v.forEach(x=>topIds(x,out)); else if(v&&typeof v.type==='string') topIds(v,out); } };
  const bad=[];
  parts.forEach((p,i)=>{ const later=new Set(parts.slice(i+1).flatMap(q=>q.names||[]));
    for(const n of p.ast.body){ if(n.type==='FunctionDeclaration') continue; const s=new Set(); topIds(n,s);
      s.forEach(x=>{ if(later.has(x)) bad.push(p.name+' usa '+x+' al cargar (todavía no existe)'); }); } });
  ok(!bad.length,'orden de carga: ninguna parte usa al cargar algo de una parte posterior'+(bad.length?': '+bad.slice(0,5).join('; '):''));
}
console.log(`${pass} PASS · ${fail} FAIL`);process.exit(fail?1:0);
