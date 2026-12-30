const {chromium,webkit}=require('playwright');
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=path.join(root,'tmp/print-layout');fs.mkdirSync(out,{recursive:true});
const fixture=vm.runInNewContext('('+fs.readFileSync(path.join(__dirname,'print-layout.cjs'),'utf8').match(/const fixture=(\{[\s\S]*?\n\});/)[1]+')');
const libraries={html2canvas:fs.readFileSync(require.resolve('html2canvas/dist/html2canvas.min.js'),'utf8'),jspdf:fs.readFileSync(require.resolve('jspdf/dist/jspdf.umd.min.js'),'utf8')};
const server=require('./local-server.cjs')(root,{syntheticDoctorSignature:true});
async function run(engine,name){
 const browser=await engine.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();const origin=`http://127.0.0.1:${server.address().port}`;
  page.setDefaultTimeout(30000);const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.route('**/*',r=>{const url=r.request().url();if(url.startsWith(origin))return r.continue();if(url.includes('/html2canvas/'))return r.fulfill({contentType:'text/javascript',body:libraries.html2canvas});if(url.includes('/jspdf/'))return r.fulfill({contentType:'text/javascript',body:libraries.jspdf});return r.abort()});
  // The compact toolbar introduced a collapsed menu. Exercise the same
  // navigation as the user rather than forcing hidden controls.
  async function reveal(selector){
   const target=page.locator(selector);
   await target.waitFor({state:'attached'});
   if(await target.isVisible())return;
   const group=page.locator('#toolbarExtra .tool-group').filter({has:target});
   const heading=group.locator('.lumen-group-toggle');
   await heading.waitFor({state:'attached'});
   if(await page.locator('#btnAltriComandi').getAttribute('aria-expanded')==='false')await page.locator('#btnAltriComandi').click();
   if(await heading.getAttribute('aria-expanded')==='false')await heading.click();
   await target.waitFor({state:'visible'});
  }
  await page.goto(origin);await reveal('#printDestination');assert.equal(await page.locator('#printDestination').inputValue(),'standard');
  await page.selectOption('#printDestination','thermal');await page.reload();await reveal('#printDestination');assert.equal(await page.locator('#printDestination').inputValue(),'thermal');
  await page.evaluate(d=>{const c=document.createElement('canvas');c.width=400;c.height=100;const x=c.getContext('2d');x.font='30px sans-serif';x.fillText('FIRMA TEST',20,60);d.firma_lavoratore_png=c.toDataURL();window.lumenBatchCertApi.apply(d);window.testInitial=JSON.stringify(window.lumenBatchCertApi.collect());window.testStore=JSON.stringify({...localStorage});window.testShareFiles=[];Object.defineProperty(navigator,'canShare',{value:()=>true,configurable:true});Object.defineProperty(navigator,'share',{value:async({files})=>{window.testShareFiles=files;if(window.testCancelShare)throw new DOMException('Cancelled','AbortError')},configurable:true});},fixture);
  // Collect geometry only (no clinical values) when the renderer fails.
  await page.evaluate(()=>{
   const render=window.html2canvas;
   const box=el=>{const r=el.getBoundingClientRect(),css=el.ownerDocument.defaultView.getComputedStyle(el);return {tag:el.tagName,id:el.id,cls:el.className,display:css.display,visibility:css.visibility,width:r.width,height:r.height}};
   const ancestors=el=>{const values=[];for(let n=el;n;n=n.parentElement)values.push(box(n));return values};
   window.thermalDiagnostics=[];
   window.html2canvas=async(el,options)=>{
    const diag={source:ancestors(el),audit:el.classList.contains('lumen-audit-print'),spiro:!!el.querySelector('[data-exam=spiro]'),auditMarker:el.classList.contains('lumen-audit-print')&&el.textContent.includes('VALUTAZIONE FITTIZIA AUDIT-C')};
    window.thermalDiagnostics.push(diag);
    const canvas=await render(el,{...options,onclone(doc,clone){diag.clone=ancestors(clone);diag.frame=doc.defaultView.frameElement?box(doc.defaultView.frameElement):null;}});
    diag.canvas={width:canvas.width,height:canvas.height};return canvas;
   };
  });
  const snapshot=()=>page.evaluate(async()=>({data:window.lumenBatchCertApi.collect(),storage:{...localStorage},record:await window.lumenBatchCertApi.getCartellaRecord('CF_TSTPRV80A01H501X')}));
  function unchanged(before,after,context){
   for(const section of ['data','storage']){
    const changed=[...new Set([...Object.keys(before[section]),...Object.keys(after[section])])].filter(key=>JSON.stringify(before[section][key])!==JSON.stringify(after[section][key]));
    assert.deepEqual(changed,[],`${context}: unchanged ${section} keys`);
   }
   assert.equal(JSON.stringify(after.record),JSON.stringify(before.record),`${context}: saved record and history unchanged`);
  }
  for(const [type,generate,button] of [['cartella',null,'btnStampa'],['certificato','btnCert','btnPrintCert'],['consenso','btnConsenso','btnPrintConsenso']]){
   if(generate){await reveal('#'+generate);await page.locator('#'+generate).click();}
   await page.locator('#'+button).waitFor({state:'visible'});
   // GENERA CERTIFICATO intentionally saves the record, before PRINT opens.
   // Preserve the saved result, including history, throughout actual export.
   const before=await snapshot();
   assert.equal(JSON.stringify(before.data),await page.evaluate(()=>window.testInitial),'Generation must preserve form values');
   if(type==='certificato'){
    assert.ok(before.record,'Certificate generation saved the synthetic record');
    assert.equal(before.record.data.firma_lavoratore_png,before.data.firma_lavoratore_png,'Saved signature matches form');
   }
   await page.locator('#'+button).click();await page.locator('#thermalDialog').waitFor({state:'visible'});
   await page.locator('#thermalPrepare').click();try{await page.waitForFunction(()=>/^PDF (PRONTO|NON CREATO)/.test(document.getElementById('thermalStatus').textContent),{},{timeout:45000});assert.match(await page.locator('#thermalStatus').textContent(),/^PDF PRONTO/)}catch(e){console.error('THERMAL STATUS:',await page.locator('#thermalStatus').textContent());console.error('PAGE ERRORS:',errors);console.error('RENDER GEOMETRY:',JSON.stringify(await page.evaluate(()=>window.thermalDiagnostics)));await page.screenshot({path:path.join(out,`thermal-${name}-error.png`)});throw e}
   const download=page.waitForEvent('download');await page.locator('#thermalDownload').click();await(await download).saveAs(path.join(out,`thermal-${name}-${type}.pdf`));
   await page.locator('#thermalShare').click();assert.equal(await page.evaluate(()=>window.testShareFiles[0].type),'application/pdf');assert.match(await page.locator('#thermalStatus').textContent(),/Condivisione completata/);
   await page.evaluate(()=>window.testCancelShare=true);await page.locator('#thermalShare').click();assert.match(await page.locator('#thermalStatus').textContent(),/annullata/);await page.evaluate(()=>window.testCancelShare=false);
   if(type==='cartella'){
    const d=await page.evaluate(()=>window.thermalDiagnostics);
    assert.equal(d.length,5,'No optional hidden AUDIT-C page may be rendered');
    assert.equal(d.some(x=>x.audit),false);
    assert.equal(d[2].spiro,true,'Thermal spirometry must appear on the exam sheet');
    assert.equal(d[3].spiro,false,'Thermal spirometry must not be duplicated on the clinical sheet');
    await page.screenshot({path:path.join(out,`thermal-${name}-dialog.png`)});
   }
   await page.locator('#thermalClose').click();assert.equal(await page.locator('iframe[title="Preparazione PDF"]').count(),0);
   unchanged(before,await snapshot(),`Thermal ${type}`);
   console.log(`PASS ${name}: thermal ${type} PDF, share, cancellation, unchanged records`);
   if(type==='certificato')await page.locator('#btnTorna').click();
  }
  // Changing printer back to standard must restore the original handler.
  await page.locator('#btnTornaConsenso').click();
  // A populated, entirely synthetic AUDIT-C must not be removed.
  await page.evaluate(()=>{
   const api=window.lumenBatchCertApi;
   api.apply({...api.collect(),lumenAuditValue:JSON.stringify({version:1,model:'modello-utente-ISS-frequenze',answers:[0,1,2],outcome:'VALUTAZIONE FITTIZIA AUDIT-C',informed:true})});
   window.thermalDiagnostics=[];window.testInitial=JSON.stringify(api.collect());window.testStore=JSON.stringify({...localStorage});
  });
  assert.equal(await page.locator('.lumen-audit-print').getAttribute('hidden'),null,'The populated optional page exists');
  const auditBefore=await snapshot();
  await page.locator('#btnStampa').click();await page.locator('#thermalDialog').waitFor({state:'visible'});
  await page.locator('#thermalPrepare').click();await page.waitForFunction(()=>/^PDF (PRONTO|NON CREATO)/.test(document.getElementById('thermalStatus').textContent),{},{timeout:45000});assert.match(await page.locator('#thermalStatus').textContent(),/^PDF PRONTO/);
  const auditDiagnostics=await page.evaluate(()=>window.thermalDiagnostics);
  assert.equal(auditDiagnostics.length,6,'Filled AUDIT-C is the sixth logical sheet');
  assert.equal(auditDiagnostics[5].auditMarker,true,'The printed optional page contains the synthetic clinician assessment');
  assert.ok(auditDiagnostics[5].canvas.height>0,'Filled AUDIT-C has real render content');
  const auditDownload=page.waitForEvent('download');await page.locator('#thermalDownload').click();await(await auditDownload).saveAs(path.join(out,`thermal-${name}-audit.pdf`));
  await page.locator('#thermalClose').click();
  unchanged(auditBefore,await snapshot(),'Filled AUDIT-C');
  console.log(`PASS ${name}: thermal filled AUDIT-C included, unchanged data`);
  await reveal('#printDestination');await page.selectOption('#printDestination','standard');await page.evaluate(()=>window.print=()=>window.testPrinted=true);await page.locator('#btnStampa').click();assert.equal(await page.evaluate(()=>window.testPrinted),true);assert.equal(await page.locator('#thermalDialog').isVisible(),false);
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));try{await run(chromium,'chromium');if(!process.env.CHROMIUM_ONLY)await run(webkit,'webkit');}finally{server.close()}})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
