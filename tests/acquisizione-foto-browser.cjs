/* True browser/IndexedDB integration. Only fictional records, OCR text simulated;
 * no remote signaling, no real medical files, no production origin. */
'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {chromium,webkit}=require('playwright');
const server=require('./local-server.cjs')(path.resolve(__dirname,'..'));
const date='2026-12-27';
const ghost=n=>({lumen_prova:true,cognome:'PROVA',nome:n===1?'FANTASMA':'FANTASMA '+n,codice_fiscale:'',data_nascita:'',data_cartella:date,data_giudizio:date,mansione:'COLLAUDO OCR',pas:'110',pad:'70',polso:'60'});
const keys=['pas','pad','polso','spirometria_fvc','spirometria_fvc_percentuale','spirometria_fev1','spirometria_fev1_percentuale','spirometria_pef','spirometria_pef_percentuale','spirometria_pef_unita'];
async function run(engine,origin,label){
 // A persistent temporary profile matches ordinary (non-private) browser storage;
 // WebKit's nonpersistent contexts may reject Blob writes to IndexedDB.
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'lumen-ocr-profile-'));
 const restoredProfile=fs.mkdtempSync(path.join(os.tmpdir(),'lumen-ocr-restore-'));
 const options={headless:true,viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true,serviceWorkers:'block'};
 const context=await engine.launchPersistentContext(profile,options);let restoredContext;
 try{
 await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const real=await context.newPage(),page=await context.newPage(),errors=[];
 for(const p of [real,page]){p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());}
 await real.goto(origin);
 await real.waitForFunction(()=>window.lumenBatchCertApi);
 const sentinel=await real.evaluate(async()=>{
  const a=lumenBatchCertApi,d={cognome:'SINTETICO',nome:'SENTINELLA',codice_fiscale:'SENTINELLA_TEST',data_cartella:'2026-12-27',data_giudizio:'2026-12-27',pas:'111',pad:'71',firma_lavoratore_png:''};
  a.apply(d);await a.saveToLocalArchive();
  return await a.getCartellaRecord(a.cartellaId(d));
 });
 await page.goto(origin+'/?prova=fantasma');
 await page.waitForFunction(()=>window.lumenBatchCertApi&&window.lumenStorage.isTest&&document.querySelector('#nome').value==='FANTASMA');
 const apply=d=>page.evaluate(d=>lumenBatchCertApi.apply(d),d);
 const vals=()=>page.evaluate(keys=>Object.fromEntries(keys.map(k=>[k,document.getElementById(k).value])),keys);
 const current=()=>page.evaluate(()=>lumenBatchCertApi.collect());
 const open=async(kind)=>{if(kind==='spirometria'&&!await page.locator('#lumenSpiroFields').isVisible()){await page.locator('[data-exam=spiro] .lumen-exam-toggle').click();}await page.getByRole('button',{name:kind==='pressione'?'📷 Acquisisci da fotografia (Pressione)':'📷 Acquisisci da fotografia (Spirometria)',exact:true}).click();const d=page.locator('#lumen-photo-'+kind);await d.waitFor({state:'visible'});return d;};
 const parse=async(d,t)=>{await d.locator('textarea').fill(t);await d.getByRole('button',{name:'Estrai valori dal testo'}).click();};
 const confirm=d=>d.getByRole('button',{name:'Conferma e sostituisci valori'}).click();
 const saved=async()=>page.evaluate(async()=>{const a=lumenBatchCertApi;return a.getCartellaRecord(a.cartellaId(a.collect()))});
 await apply(ghost(1));console.log(label+': opened first ghost');
 await page.evaluate(async()=>{
  const c=document.createElement('canvas');c.width=80;c.height=30;c.getContext('2d').fillRect(2,2,60,2);
  const a=lumenBatchCertApi;a.useWorkerSignature(c.toDataURL());try{await a.saveToLocalArchive();}catch(e){throw Error('Initial ghost save: '+(e?.message||String(e)));}
  const storage=lumenAllegatiStorage,db=await storage.open();
  const d=a.collect(),bytes=new TextEncoder().encode('%PDF-1.4\n% FANTASMA SYNTHETIC\n%%EOF');
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  await new Promise((resolve,reject)=>{const tx=db.transaction(storage.store,'readwrite');const req=tx.objectStore(storage.store).put({id:'OCR_TEST_PDF',kind:'allegato_cartella_v1',workerKey:a.cartellaId(d),visit:d.data_cartella,name:'fantasma.pdf',type:'application/pdf',size:bytes.length,hash,blob:new Blob([bytes],{type:'application/pdf'}),lumen_prova:true});tx.oncomplete=resolve;req.onerror=()=>reject(Error('Synthetic PDF put: '+(req.error?.message||req.error?.name||'unknown')));tx.onerror=tx.onabort=()=>reject(Error('Synthetic PDF transaction: '+(tx.error?.message||tx.error?.name||'unknown')));});db.close();
 });
 const old=await saved(),sig=old.data.firma_lavoratore_png;assert.ok(sig);
 const before=await vals();
 let dialog=await open('pressione');await parse(dialog,'SYS 125 DIA 82 PUL 67');assert.deepEqual(await vals(),before);
 await dialog.getByRole('button',{name:'Annulla',exact:true}).click();assert.deepEqual(await vals(),before);
 dialog=await open('pressione');await parse(dialog,'DIA 145');await confirm(dialog);assert(await dialog.isVisible());assert.deepEqual(await vals(),before);
 await parse(dialog,'SYS 125 DIA 82 PUL 67');await confirm(dialog);assert.equal((await vals()).pas,'125');assert.equal((await vals()).pad,'82');
 console.log(label+': pressure confirmation and cancellation passed');
 // Feed a real synthetic PNG through native file input/preview and the simulated OCR engine.
 const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=600;c.height=480;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,600,480);x.fillStyle='black';x.font='40px sans-serif';['FVC 3.50 95%','FEV1 2.80 91%','PEF 420 L/min 90%'].forEach((t,i)=>x.fillText(t,15,80+i*120));return c.toDataURL().split(',')[1];});
 await page.evaluate(()=>{window.TextDetector=undefined;window.Tesseract={recognize:async()=>({data:{text:'FVC 3.50 95%\nFEV1 2.80 91%\nPEF 420 L/min 90%'}})};});
 dialog=await open('spirometria');await dialog.locator('input[type=file]').setInputFiles({name:'fantasma.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await page.waitForFunction(()=>document.querySelector('#lumen-photo-spirometria [data-ocr-field="pef"]').value==='420');
 assert.equal(await dialog.locator('[data-ocr-unit]').inputValue(),'L/min');await confirm(dialog);
 const expected={pas:'125',pad:'82',polso:'67',spirometria_fvc:'3.5',spirometria_fvc_percentuale:'95',spirometria_fev1:'2.8',spirometria_fev1_percentuale:'91',spirometria_pef:'420',spirometria_pef_percentuale:'90',spirometria_pef_unita:'L/min'};
 assert.deepEqual(await vals(),expected);assert.equal((await current()).firma_lavoratore_png,sig);
 await page.evaluate(()=>lumenBatchCertApi.saveToLocalArchive());
 const first=await saved();for(const k of keys)assert.equal(first.data[k],expected[k]);
 assert.equal(first.data.firma_lavoratore_png,sig);assert.deepEqual(first.history.at(-1).data,old.data);
 console.log(label+': spirometry and first archive save passed');
 // Changing a selected fictional record destroys the pending proposal.
 dialog=await open('pressione');await parse(dialog,'SYS 180 DIA 100');await apply(ghost(2));assert.equal(await dialog.isVisible(),false);assert.equal((await vals()).pas,'110');
 dialog=await open('pressione');await parse(dialog,'SYS 130 DIA 85');await confirm(dialog);await page.evaluate(()=>lumenBatchCertApi.saveToLocalArchive());const second=await saved();assert.equal(second.data.pas,'130');assert.notEqual(first.id,second.id);
 await page.reload();await page.waitForFunction(()=>window.lumenBatchCertApi&&window.lumenStorage.isTest);
 const firstAgain=await page.evaluate(id=>lumenBatchCertApi.getCartellaRecord(id),first.id);
 assert.deepEqual(firstAgain,first);await apply(firstAgain.data);assert.deepEqual(await vals(),expected);assert.equal((await current()).firma_lavoratore_png,sig);
 const original=await page.evaluate(async()=>{const row=(await lumenAllegatiStorage.list()).find(r=>r.id==='OCR_TEST_PDF');return {hash:row.hash,text:await row.blob.text(),workerKey:row.workerKey};});
 assert.equal(original.workerKey,first.id);assert.match(original.text,/FANTASMA SYNTHETIC/);
 console.log(label+': two archived ghosts and original re-read passed');
 // Export the real application's full backup, then restore into a fresh isolated
 // ghost context. The production/ordinary sentinel stays in the first context.
 await page.evaluate(()=>window.lumenBackupActions.full());
 await page.waitForFunction(()=>document.getElementById('lumenBackupDownload').style.display!=='none'&&!!document.getElementById('lumenBackupDownload').getAttribute('href'));
 const dl=page.waitForEvent('download');await page.locator('#lumenBackupDownload').click();const download=await dl;const backup=fs.readFileSync(await download.path());
 const packet=JSON.parse(backup.toString());assert.equal(packet.lumen_prova,true);assert.equal(packet.contenuto.cartelle.length,2);
 restoredContext=await engine.launchPersistentContext(restoredProfile,options);
 await restoredContext.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const restored=await restoredContext.newPage();restored.on('dialog',d=>d.accept());restored.on('pageerror',e=>errors.push(e.message));
 await restored.goto(origin+'/?prova=fantasma');await restored.waitForFunction(()=>window.lumenBatchCertApi&&window.lumenStorage.isTest);
 // Ghost mode intentionally disables the ordinary restore control; call its existing handler only in this fresh, synthetic browser context.
 await restored.evaluate(async raw=>{const target={files:[new File([raw],'fantasma.json',{type:'application/json'})],value:''};await document.getElementById('fileRipristinaBackup').onchange({target});},backup.toString());
 const recovered=await restored.evaluate(async ids=>{const a=lumenBatchCertApi,records=await Promise.all(ids.map(id=>a.getCartellaRecord(id)));const row=(await lumenAllegatiStorage.list()).find(r=>r.id==='OCR_TEST_PDF');return {records,original:{hash:row.hash,text:await row.blob.text(),workerKey:row.workerKey}};},[first.id,second.id]);
 assert.deepEqual(recovered.records,[first,second]);assert.deepEqual(recovered.original,original);
 assert.deepEqual(await real.evaluate(id=>lumenBatchCertApi.getCartellaRecord(id),sentinel.id),sentinel);
 assert.deepEqual(errors,[]);
 console.log(label+': PASS two ghost records, native file/photo preview, simulated OCR, confirm/cancel, archive reload, signature, original PDF, full backup/restore and ordinary data isolation');
 }finally{await restoredContext?.close();await context.close();fs.rmSync(profile,{recursive:true,force:true});fs.rmSync(restoredProfile,{recursive:true,force:true});}
}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;try{for(const [label,engine] of [['Chromium mobile viewport',chromium],['WebKit mobile viewport',webkit]]){await run(engine,origin,label);}}finally{server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
