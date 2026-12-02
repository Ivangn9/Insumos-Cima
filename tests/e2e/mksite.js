// Copia las apps REALES a una carpeta de prueba e inyecta, justo después de
// cargar el SDK de Firebase, la redirección al emulador local. Nada más cambia.
const fs=require('fs');const path=require('path');
const [repo,site,variant]=process.argv.slice(2);
const inject=`<script>
(function(){
  var _init=firebase.initializeApp.bind(firebase);
  firebase.initializeApp=function(cfg){
    var app=_init(cfg);
    firebase.firestore().useEmulator('127.0.0.1',8085);
    firebase.auth().useEmulator('http://127.0.0.1:9099',{disableWarnings:true});
    if(firebase.functions) firebase.functions().useEmulator('127.0.0.1',5051);
    return app;
  };
})();
</script>`;
for(const f of ['pedido-insumos.html','stock-insumos.html']){
  let h=fs.readFileSync(path.join(repo,f),'utf8');
  const marker='firebase-firestore-compat.js"></script>';
  const i=h.indexOf(marker); if(i<0) throw new Error('sin SDK en '+f);
  // tras el último script del SDK de Firebase
  let last=i+marker.length;
  for(const extra of ['firebase-functions-compat.js"></script>','firebase-messaging-compat.js"></script>']){
    const j=h.indexOf(extra); if(j>last-marker.length) last=Math.max(last,j+extra.length);
  }
  h=h.slice(0,last)+inject+h.slice(last);
  // Sin service worker ni push en la prueba
  h=h.replace(/navigator\.serviceWorker\.register\(/g,'(function(){return Promise.reject("sw off")})(');
  fs.writeFileSync(path.join(site,f),h);
}
for(const f of ['logo.png','manifest.json','version.json','firebase-messaging-sw.js']) if(fs.existsSync(path.join(repo,f))) fs.copyFileSync(path.join(repo,f),path.join(site,f));
// Partes del código separadas en js/ (V6.16): se copian tal cual
if(fs.existsSync(path.join(repo,'js'))){ fs.mkdirSync(path.join(site,'js'),{recursive:true});
  for(const f of fs.readdirSync(path.join(repo,'js'))) fs.copyFileSync(path.join(repo,'js',f),path.join(site,'js',f)); }
console.log('sitio de prueba listo:',site);
