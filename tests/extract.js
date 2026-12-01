// Extrae declaraciones top-level (funciones y const/let) por nombre desde los <script> inline de un HTML.
const fs = require('fs');
const acorn = require('acorn');
module.exports = function extract(htmlPath, names){
  const html = fs.readFileSync(htmlPath, 'utf8');
  const re = /<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g;
  const found = {};
  let m;
  while ((m = re.exec(html))){
    const code = m[1];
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
