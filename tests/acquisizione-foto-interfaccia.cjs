const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8'),js=fs.readFileSync('acquisizione-foto-ui.js','utf8'),sw=fs.readFileSync('lumen-sw.js','utf8'),phone=fs.readFileSync('foto-iphone.html','utf8');
for(const id of ['pas','pad','polso','spirometria_fvc','spirometria_fvc_percentuale','spirometria_fev1','spirometria_fev1_percentuale','spirometria_pef','spirometria_pef_percentuale','spirometria_pef_unita','spirometria_calcolo']){
 assert.ok(html.includes('id="'+id+'"'),'Campo non presente: '+id);assert.ok(js.includes("'"+id+"'"),'Mappatura OCR mancante: '+id);
}
for(const filename of ['acquisizione-foto-valori.js','acquisizione-foto-preprocess.js','acquisizione-foto-ui.js','foto-iphone.html'])assert.ok(sw.includes("'"+filename+"'"),'Cache mancante: '+filename);
const build=html.match(/<meta name="lumen-build" content="([^"]+)"/)[1];
assert.ok(sw.includes("VERSION='"+build+"'"));assert.ok(html.includes('acquisizione-foto-ui.js?v='+build));
assert.ok(js.includes("setup('pressione','pas')"));assert.ok(js.includes("setup('spirometria','spirometria_fvc')"));assert.ok(js.includes('api.validate('));assert.ok(js.includes("lumen:cartella-applied"));
assert.ok(js.includes("url.hash=new URLSearchParams"));assert.ok(phone.includes('location.hash.slice(1)'));
for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
for(const m of phone.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
console.log('PASS: interfaccia, campi, cache programma, versione coerente, percorsi protetti e sintassi');
