const vm = require('vm');
const extract = require('./extract');
const code = extract(process.argv[2], ['_repSupMode','_repSupSel','setRepSupMode','_repSupVisible','_repSupUpdateCount',
  'renderRepSupList','_repSupToggle','_repSupToggleCat','_repSupMarkVisible','_repSupClear','generateReport','_repCenter',
  'escHtml','escAttr','_impNorm']);
let pass=0, fail=0; const ok=(c,m)=>{ c?pass++:fail++; console.log((c?'  PASS ':'  FAIL ')+m); };

function env(){
  const els={}; const toasts=[]; const tables=[]; const texts=[];
  const mk=id=>({id,value:'',checked:true,textContent:'',innerHTML:'',style:{},disabled:false,dataset:{},
    classList:{toggle(){},add(){},remove(){}},querySelectorAll:()=>[]});
  const el=id=>els[id]||(els[id]=mk(id));
  ['repIncConsumos','repIncGastos','repIncPrecios'].forEach(i=>el(i).checked=true);
  class FakePDF{ constructor(){ this.internal={pageSize:{getWidth:()=>210,getHeight:()=>297},getNumberOfPages:()=>1}; this.lastAutoTable={finalY:50}; }
    setFillColor(){} rect(){} setTextColor(){} setFontSize(){} setFont(){} setDrawColor(){} setLineWidth(){} roundedRect(){} line(){} addPage(){} setPage(){} addImage(){}
    text(t){ texts.push(Array.isArray(t)?t.join(' '):t); } getTextWidth(){return 10;} splitTextToSize(t){return [t];}
    autoTable(o){ tables.push({head:o.head[0],body:o.body}); } output(){ return 'blob'; } }
  const ctx={console:{log(){},warn(){},error(){}},JSON,Math,Date,Object,Array,Set,Map,Promise,String,Number,setTimeout,clearTimeout,
    toast:m=>toasts.push(m), fmt:x=>String(x), fetch:async()=>({ok:false}),
    navigator:{userAgent:'Mac'}, URL:{createObjectURL:()=>'u',revokeObjectURL(){}},
    document:{getElementById:el,querySelectorAll:()=>[],createElement:()=>({click(){},remove(){}}),body:{appendChild(){}}},
    window:{jspdf:{jsPDF:FakePDF}}, els, toasts, tables, texts};
  vm.createContext(ctx);
  vm.runInContext(`
    let supplies=[
      {id:'a',name:'Guantes M',code:'G1',category:'Descartables',unit:'par',active:true,price:10,priceHistory:[{price:10,date:'2026-10-01'}]},
      {id:'b',name:'Jeringa 10ml',code:'J10',category:'Descartables',unit:'ud',active:true,price:5},
      {id:'c',name:'Contraste',code:'C1',category:'Medicamentos',unit:'fr',active:true,price:100},
      {id:'d',name:'Archivado',code:'X',category:'Medicamentos',unit:'ud',active:false,price:1}];
    let cs={GN:{stock:{a:4,b:9,c:2},movements:[
      {supplyId:'a',type:'salida',qty:3,date:'2026-10-05'},{supplyId:'c',type:'entrada',qty:5,date:'2026-10-06'}]},
      Sarmiento:{stock:{},movements:[]}};
    ${code}
    globalThis.T={setRepSupMode,renderRepSupList,_repSupToggle,_repSupToggleCat,_repSupMarkVisible,_repSupClear,generateReport,
      get sel(){return [..._repSupSel].sort()}, set supplies(v){supplies=v}, get supplies(){return supplies}};`,ctx);
  return ctx;
}

(async()=>{
  console.log('Modo "Todos" (como antes)');
  { const E=env(), T=E.T;
    await T.generateReport();
    const cons=E.tables.find(t=>t.head[0]==='Insumo'&&t.head[3]==='Entradas');
    ok(cons&&cons.body.map(r=>r[0]).join()==='Guantes M,Contraste','consumos: solo insumos con movimiento (comportamiento de siempre)');
    ok(E.texts.includes('Todos'),'cabecera dice "Insumos: Todos"');
  }
  console.log('Modo "Elegir insumos"');
  { const E=env(), T=E.T;
    T.setRepSupMode('elegir');
    ok(E.els['rep-sup-list'].innerHTML.includes('Guantes M')&&!E.els['rep-sup-list'].innerHTML.includes('Archivado'),'la lista muestra los activos (no los archivados)');
    await T.generateReport();
    ok(E.toasts.some(t=>t.includes('Elegí al menos un insumo')),'sin nada tildado: avisa y no genera');
    T._repSupToggle('a',true); T._repSupToggle('b',true);
    ok(E.els.repSupCount.textContent==='2 seleccionados','contador de seleccionados');
    E.tables.length=0; E.texts.length=0;
    await T.generateReport();
    const cons=E.tables.find(t=>t.head[3]==='Entradas');
    ok(cons.body.map(r=>r[0]).join()==='Guantes M,Jeringa 10ml','consumos: SOLO los elegidos (incluye Jeringa sin movimiento, con su stock)');
    const gas=E.tables.find(t=>t.head[4]==='Gasto total');
    ok(gas.body.filter(r=>r[0]).map(r=>r[0]).join()==='Guantes M','gastos: solo elegidos con salidas');
    const pre=E.tables.find(t=>t.head[2]==='Precio actual');
    ok(pre.body.map(r=>r[0]).join()==='Guantes M,Jeringa 10ml','precios: solo los elegidos');
    ok(E.texts.includes('2 seleccionados')&&E.texts.some(t=>t.startsWith('Insumos incluidos: Guantes M · Jeringa 10ml')),'el PDF dice cuántos y cuáles insumos incluye');
  }
  console.log('Búsqueda y categorías');
  { const E=env(), T=E.T;
    T.setRepSupMode('elegir');
    T._repSupToggleCat('Descartables',true);
    ok(T.sel.join()==='a,b','marcar una categoría entera');
    T._repSupToggleCat('Descartables',false);
    ok(T.sel.length===0,'desmarcar la categoría');
    E.els.repSupSearch.value='contraste'; T.renderRepSupList();
    ok(!E.els['rep-sup-list'].innerHTML.includes('Guantes')&&E.els['rep-sup-list'].innerHTML.includes('Contraste'),'el buscador filtra la lista');
    ok(E.els.repSupMarkBtn.textContent.includes('encontrados'),'con búsqueda, el botón marca solo los encontrados');
    T._repSupMarkVisible(true);
    ok(T.sel.join()==='c','"Marcar los encontrados" no tilda lo que no se ve');
    E.els.repSupSearch.value=''; T._repSupMarkVisible(true);
    ok(T.sel.join()==='a,b,c','"Marcar todos" sin búsqueda tilda todos los activos');
    T._repSupClear(); ok(T.sel.length===0,'"Desmarcar todos"');
    E.els.repSupSearch.value='zzz'; T.renderRepSupList();
    ok(E.els['rep-sup-list'].innerHTML.includes('No hay insumos'),'búsqueda sin resultados: mensaje claro');
  }
  console.log('Insumo archivado después de tildarlo');
  { const E=env(), T=E.T;
    T.setRepSupMode('elegir'); T._repSupToggle('a',true); T._repSupToggle('c',true);
    T.supplies.find(s=>s.id==='c').active=false; T.renderRepSupList();
    ok(E.els.repSupCount.textContent==='1 seleccionado','deja de contarlo');
    E.tables.length=0; await T.generateReport();
    ok(E.tables.find(t=>t.head[3]==='Entradas').body.map(r=>r[0]).join()==='Guantes M','y no aparece en el PDF');
  }
  console.log('Volver a "Todos" con selección hecha');
  { const E=env(), T=E.T;
    T.setRepSupMode('elegir'); T._repSupToggle('b',true); T.setRepSupMode('todos');
    E.tables.length=0; await T.generateReport();
    ok(E.tables.find(t=>t.head[3]==='Entradas').body.map(r=>r[0]).join()==='Guantes M,Contraste','"Todos" ignora la selección previa');
  }
  console.log(`\n${pass} PASS · ${fail} FAIL`); process.exitCode=fail?1:0;
})().catch(e=>{console.error('ERROR',e);process.exitCode=1;});
