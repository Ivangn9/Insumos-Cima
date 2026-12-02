// Extrae declaraciones top-level (funciones y const/let) por nombre desde el
// código de un HTML: sus <script> inline Y los archivos locales que carga con
// <script src="js/…"> (el código de Stock se va separando en archivos, V6.16).
const fs = require('fs');
const path = require('path');
const acorn = require('acorn');
function sources(htmlPath){
  const html = fs.readFileSync(htmlPath, 'utf8');
  const out = [];
  const re = /<script([^>]*)>([\s\S]*?)<\/script>/g;
  let m;
  while ((m = re.exec(html))){
    const src = (m[1].match(/\ssrc="([^"]+)"/) || [])[1];
    if (!src) { out.push(m[2]); continue; }
    if (/^(https?:)?\/\//.test(src)) continue;          // CDN: no es código de la app
    out.push(fs.readFileSync(path.join(path.dirname(htmlPath), src.split('?')[0]), 'utf8'));
  }
  return out;
}
module.exports = function extract(htmlPath, names){
  const found = {};
  for (const code of sources(htmlPath)){
    let ast;
    try { ast = acorn.parse(code, {ecmaVersion:'latest', sourceType:'script'}); } catch(e){ continue; }
    for (const node of ast.body){
      if (node.type === 'FunctionDeclaration' && names.includes(node.id.name)) found[node.id.name] = code.slice(node.start, node.end);
      if (node.type === 'VariableDeclaration') for (const d of node.declarations)
        if (d.id.type === 'Identifier' && names.includes(d.id.name)) found[d.id.name] = code.slice(node.start, node.end);
    }
  }
  const missing = names.filter(n => !found[n]);
  if (missing.length) throw new Error('No encontradas: ' + missing.join(', '));
  return names.map(n => found[n]).join('\n');
};
module.exports.sources = sources;
