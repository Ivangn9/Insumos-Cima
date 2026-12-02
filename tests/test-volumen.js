// Umbrales del panel "Estado del sistema" → Volumen (aviso de carga liviana).
const vm=require('vm');const extract=require('./extract');
const [STOCK]=process.argv.slice(2);
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'  PASS ':'  FAIL ')+m);};
const ctx={};vm.createContext(ctx);
vm.runInContext(extract(STOCK,['VOL_WARN','_volumeLevel'])+';globalThis.f=_volumeLevel;',ctx);
const casos=[
  [996,117,0,'volumen real dic-2026 (996 movimientos, 117 firmas) → sin problema'],
  [4999,599,0,'justo debajo del aviso → sin problema'],
  [5000,0,1,'5.000 movimientos → aviso amarillo'],
  [100,600,1,'600 firmas → aviso amarillo'],
  [15000,0,2,'15.000 movimientos → rojo'],
  [0,1500,2,'1.500 firmas → rojo'],
];
for(const [m,f,lvl,lbl] of casos){ const r=ctx.f(m,f); ok(r.level===lvl&&r.label&&r.note&&r.cls,lbl); }
console.log(`${pass} PASS · ${fail} FAIL`);process.exit(fail?1:0);
