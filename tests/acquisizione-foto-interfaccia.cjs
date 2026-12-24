const assert=require('node:assert/strict');
const fs=require('node:fs');
const html=fs.readFileSync('index.html','utf8');
const section=html.slice(html.lastIndexOf('<script src="acquisizione-foto-valori.js"></script>'));
assert.ok(section.includes("setup('pressione','pas')"),'Pulsante pressione assente');
assert.ok(section.includes("setup('spirometria','spirometria_fvc')"),'Pulsante spirometria assente');
for(const id of ['pas','pad','polso','spirometria_fvc','spirometria_fvc_percentuale','spirometria_fev1','spirometria_fev1_percentuale','spirometria_pef','spirometria_pef_percentuale']){
 assert.ok(html.includes('id="'+id+'"')||html.includes("id='"+id+"'"),'Campo non presente: '+id);
 assert.ok(section.includes("'"+id+"'"),'Mappatura OCR mancante: '+id);
}
assert.ok(section.includes("confirm.onclick=()=>"),'Conferma esplicita assente');
assert.ok(section.includes("cancel.onclick=()=>{photoRequest++;dialog.close();}"),'Annulla assente');
assert.ok(section.includes("dispatchEvent(new Event('input'"),'Notifica input assente');
assert.ok(section.includes("f.size>15*1024*1024"),'Limite dimensione assente');
assert.ok(section.includes("typeof window.TextDetector==='function'"),'Controllo TextDetector assente');
assert.ok(section.includes("window.Tesseract.recognize(f,'ita+eng')"),'Fallback OCR Tesseract assente');
assert.ok(section.includes('request!==photoRequest'),'Protezione contro foto obsolete assente');
console.log('Controlli statici interfaccia acquisizione fotografica superati');
