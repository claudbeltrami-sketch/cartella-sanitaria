const {chromium,webkit}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=path.join(root,'tmp/print-exams');
fs.mkdirSync(out,{recursive:true});
const fixture=vm.runInNewContext('('+fs.readFileSync(path.join(__dirname,'print-layout.cjs'),'utf8').match(/const fixture=(\{[\s\S]*?\n\});/)[1]+')');
Object.assign(fixture,{nome:'FANTASMA',codice_fiscale:'',data_nascita:'',lumen_prova:true,
 audio_dx_500:'20',audio_dx_1000:'30',audio_dx_2000:'45',audio_dx_4000:'30',
 audio_sx_500:'25',audio_sx_1000:'35',audio_sx_2000:'55',audio_sx_4000:'35',
 spirometria_fvc:'4,75',spirometria_fvc_percentuale:'85',spirometria_fev1:'3,52',spirometria_fev1_percentuale:'80',
 spirometria_pef:'2,3',spirometria_pef_percentuale:'20',accertamenti_integrativi:'ACCERTAMENTO FITTIZIO',valutazioni_conclusive:'VALUTAZIONE FITTIZIA',prossima_visita:'2027-10-19'});
const server=require('./local-server.cjs')(root,{syntheticDoctorSignature:true});
const examFields=['audio_dx_500','audio_dx_1000','audio_dx_2000','audio_dx_4000',
 'audio_sx_500','audio_sx_1000','audio_sx_2000','audio_sx_4000','audiometria_esito','audiometria_difetto',
 'audiometria_interpretazione','spirometria_fvc','spirometria_fvc_percentuale','spirometria_fev1',
 'spirometria_fev1_percentuale','spirometria_pef','spirometria_pef_percentuale','spirometria_rapporto',
 'spirometria_interpretazione','visiotest_esito','visiotest_note','altri_accertamenti','periodicita_protocollo'];
const examSnapshot=page=>page.evaluate(()=>JSON.stringify({data:window.lumenBatchCertApi.collect(),storage:{...localStorage}}));
async function printExams(page,scale){
 await page.setViewportSize({width:Math.floor(186*96/25.4/scale),height:1100});
 await page.emulateMedia({media:'print'});
 await page.evaluate(()=>{document.body.className='print-cartella';window.dispatchEvent(new Event('beforeprint'))});
 await page.evaluate(()=>document.fonts.ready);
}
async function checkExamContent(page){
 const sheet=page.locator('.surveillance-page');
 assert.equal(await sheet.locator('.no-print:visible').count(),0,'Screen-only exam controls must not consume print space');
 for(const id of examFields){
  const field=sheet.locator('#'+id), printed=sheet.locator('#'+id+'+.lumen-print-value');
  const expected=await field.evaluate(el=>el.tagName==='SELECT'?(el.selectedOptions[0]?.textContent||''):el.value);
  assert.equal(await printed.textContent(),expected,id+' must preserve the exact form value');
  assert.equal(await printed.isVisible(),true,id+' must be visible in print');
 }
 const box=await sheet.boundingBox();
 for(const el of await sheet.locator('.lumen-print-value:visible, .audiogramma-box:visible, .spirometry-chart:visible, .check:visible').all()){
  const b=await el.boundingBox();
  assert.ok(b&&b.x>=box.x-1&&b.x+b.width<=box.x+box.width+1,'Exam content must not overflow horizontally');
 }
 const audio=await sheet.locator('.audiometry-grid').boundingBox(),graph=await sheet.locator('#audiogrammaBox').boundingBox();
 assert.ok(audio&&graph&&graph.x>=audio.x+audio.width-1,'Threshold table and audiogram share the printed row');
 const result=await sheet.locator('.audio-print-result').boundingBox();
 assert.ok(result&&result.y>=audio.y+audio.height-1&&result.x+result.width<=graph.x+1,'Audio result remains below the thresholds and beside the graph');
}
async function finishPrint(page,before){
 await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
 await page.emulateMedia({media:'screen'});
 const previous=JSON.parse(before), current=JSON.parse(await examSnapshot(page));
 for(const section of ['data','storage']){
  const changed=[...new Set([...Object.keys(previous[section]),...Object.keys(current[section])])].filter(key=>JSON.stringify(previous[section][key])!==JSON.stringify(current[section][key]));
  assert.deepEqual(changed,[],`Printing must preserve ${section}; changed keys (no values logged)`);
 }
 assert.equal(await page.locator('.lumen-print-value,.lumen-print-source').count(),0);
 assert.equal(await page.locator('.clinical-page #lumenSpiroFields').count(),1,'Spirometry must return to the clinical screen');
}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await engine.launch();
  try{
   const errors=[],origin=`http://127.0.0.1:${server.address().port}`;
   async function freshPage(){
    const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,deviceScaleFactor:3});
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
    return p;
   }
   let page=await freshPage();
   await page.goto(origin+'/?prova=fantasma');
   await page.waitForFunction(()=>window.lumenBatchCertApi&&document.getElementById('nome').value==='FANTASMA');
   await page.evaluate(d=>window.lumenBatchCertApi.apply(d),fixture);
   for(const value of ['4,,75','4,75abc','4.7.5','0','-4']){
    await page.locator('#spirometria_fvc').fill(value);
    assert.equal(await page.locator('#spirometria_fvc').inputValue(),value,'Never silently correct the entered measurement');
    assert.equal(await page.locator('#spirometria_rapporto').inputValue(),'');
    assert.equal(await page.locator('#spirometria_interpretazione').inputValue(),'');
    assert.equal(await page.locator('#spirometryCharts').isVisible(),false);
    assert.equal(await page.locator('#spirometria_fvc').getAttribute('aria-invalid'),'true');
    assert.match(await page.locator('#spirometryGraphStatus').textContent(),/CONTROLLARE FVC/);
   }
   for(const value of ['4.75','4,75']){
    await page.locator('#spirometria_fvc').fill(value);
    assert.equal(await page.locator('#spirometria_rapporto').inputValue(),'74.1');
    assert.match(await page.locator('#spirometryGraphSummary').textContent(),/FVC 4.75 L/);
    assert.equal(await page.locator('#spirometria_fvc').getAttribute('aria-invalid'),null);
   }
   // Emulate a confirmed audio exam; the button and status remain available on screen.
   await page.locator('#btnConfermaAudiometria').click();
   assert.match(await page.locator('#audioConfermaMessaggio').textContent(),/confermati/i);
   assert.equal(await page.locator('#btnConfermaAudiometria').isVisible(),true);
   for(const scale of [1,1.25]){
    const before=await examSnapshot(page);
    await printExams(page,scale);
    const metrics=await page.locator('#cartellaForm>.page').nth(2).evaluate(el=>({height:el.getBoundingClientRect().height,
     children:[...el.children].filter(e=>e.getBoundingClientRect().height).map(e=>({id:e.id,cls:e.className,height:e.getBoundingClientRect().height}))}));
    console.log(name,scale,'exam height:',metrics.height);
    fs.writeFileSync(path.join(out,`${name}-exams-${scale}-metrics.json`),JSON.stringify(metrics,null,2));
    // Keep diagnostics when the geometry assertion fails (no relaxed threshold).
    await page.locator('.surveillance-page').screenshot({path:path.join(out,`${name}-exams-${scale}-layout.png`)});
    if(!process.env.BASELINE){
     assert.ok(metrics.height<277*96/25.4/scale,`${name}: full exams must fit at ${scale*100}%`);
     await checkExamContent(page);
    }
    if(name==='chromium'){
     const pdf=path.join(out,`exams-${scale}.pdf`);
     await page.pdf({path:pdf,preferCSSPageSize:true,printBackground:true,scale});
     execFileSync('python',['-c',`import fitz,sys
p=fitz.open(sys.argv[1]);t=p[2].get_text()
print('PDF pages:',len(p))
p[2].get_pixmap(matrix=fitz.Matrix(1.4,1.4)).save(sys.argv[2])
if not int(sys.argv[3]):
 assert len(p)==5,len(p)
 for s in ['AUDIOGRAMMA INDICATIVO','CURVA VOLUME','CURVA FLUSSO','FVC 4.75 L','74.1','Visiotest','OCCHIALI','Periodicità protocollo','PEF','ANNUALE','DX','SX','NORMALE CON CORREZIONE']:
  assert s in t,s
 for s in ['Conferma valori audiometrici','Valori audiometrici confermati','Occhiali abituali','Controllo oculistico','CONFERMA ESITO']:
  assert s.casefold() not in t.casefold(),s
 clinical=p[3].get_text()
for s in ['5. ESAME CLINICO GENERALE','6. ACCERTAMENTI INTEGRATIVI','7. VALUTAZIONI CONCLUSIVE','ACCERTAMENTO FITTIZIO','VALUTAZIONE FITTIZIA']:
 assert s in clinical,s
assert '8. GIUDIZIO DI IDONEITÀ' in p[4].get_text()
assert '19/10/2027' in p[4].get_text(),'Next visit date must be printed as one readable date'
`,pdf,path.join(out,`exams-${scale}.png`),process.env.BASELINE?'1':'0'],{stdio:'inherit'});
    }
    await finishPrint(page,before);
    assert.equal(await page.locator('#btnConfermaAudiometria').isVisible(),true);
   }
   // A fresh browser context contains only synthetic data. Fantasma deliberately has no birth date.
   await page.close();page=await freshPage();
   await page.goto(origin);await page.waitForFunction(()=>window.lumenBatchCertApi&&window.lumenSpirometriaPercentuali);
   await page.evaluate(d=>window.lumenBatchCertApi.apply(d),{...fixture,lumen_prova:false,sesso:'M',altezza:'175',data_nascita:'1951-01-01',data_giudizio:'2026-10-03',spirometria_fvc_percentuale:'',spirometria_fev1_percentuale:'',spirometria_pef_percentuale:''});
   const autoBefore=await examSnapshot(page);
   await printExams(page,1.25);
   const autoHeight=await page.locator('#cartellaForm>.page').nth(2).evaluate(el=>el.getBoundingClientRect().height);
   console.log(name,'auto125',autoHeight);
   assert.ok(autoHeight<277*96/25.4/1.25,'Automatic reference note must fit at 125%');
   await checkExamContent(page);
   const autoNote=page.locator('#spirometria_calcolo_nota');
   assert.equal(await autoNote.isVisible(),true);
   assert.match(await autoNote.textContent(),/ERS\/ECSC 1993/);
   if(name==='chromium'){
    const pdf=path.join(out,'exams-auto.pdf');
    await page.pdf({path:pdf,preferCSSPageSize:true,printBackground:true,scale:1.25});
    execFileSync('python',['-c',`import fitz,sys
p=fitz.open(sys.argv[1])
assert len(p)==5,len(p)
t=p[2].get_text()
for s in ['ERS/ECSC 1993','AUDIOGRAMMA INDICATIVO','CURVA VOLUME','CURVA FLUSSO','Periodicità protocollo']:
 assert s in t,s
clinical=p[3].get_text()
for s in ['5. ESAME CLINICO GENERALE','6. ACCERTAMENTI INTEGRATIVI','7. VALUTAZIONI CONCLUSIVE','ACCERTAMENTO FITTIZIO','VALUTAZIONE FITTIZIA']:
 assert s in clinical,s
assert '8. GIUDIZIO DI IDONEITÀ' in p[4].get_text()
assert '19/10/2027' in p[4].get_text(),'Next visit date must be printed as one readable date'
`,pdf]);
   }
   await finishPrint(page,autoBefore);
   // Only Chromium produces PDF files; do not navigate WebKit again for an
   // unused fixture after completing its layout and lifecycle assertions.
   if(name==='chromium'){
    await page.close();page=await freshPage();
    await page.goto(origin+'/?prova=fantasma');await page.waitForFunction(()=>window.lumenBatchCertApi&&document.getElementById('nome').value==='FANTASMA');
    await page.evaluate(d=>window.lumenBatchCertApi.apply(d),fixture);
    // Compaction may not crop a longer clinician-edited interpretation.
    for(const scale of [1,1.25]){
    await page.locator('#audiometria_interpretazione').fill(Array.from({length:65},(_,i)=>`NOTA AUDIO ${String(i+1).padStart(3,'0')}: TESTO FITTIZIO DA CONSERVARE IN STAMPA.`).join('\n'));
    await page.locator('#cuore').fill(Array.from({length:35},(_,i)=>`NOTA CLINICA ${String(i+1).padStart(3,'0')}: TESTO FITTIZIO DA CONSERVARE IN STAMPA.`).join('\n'));
    // The real print button commits the focused editor (change/blur) before
    // opening the print dialog. Complete that normal draft save before the
    // print-only snapshot, then require exact storage equality afterwards.
    await page.locator('#cuore').blur();
    const longBefore=await examSnapshot(page);
    const prior=JSON.parse(longBefore);
    const drafts=Object.entries(prior.storage).filter(([key])=>key.includes('beltrami_bozza_visita_v1_')).map(([,value])=>JSON.parse(value).data);
    assert.ok(drafts.some(d=>d.audiometria_interpretazione===prior.data.audiometria_interpretazione&&d.cuore===prior.data.cuore),'Both edited notes must already be safely saved to a synthetic draft');
    await printExams(page,scale);
    const pdf=path.join(out,`exams-long-${scale}.pdf`);
    await page.pdf({path:pdf,preferCSSPageSize:true,printBackground:true,scale});
    execFileSync('python',['-c',`import fitz,sys
p=fitz.open(sys.argv[1]);t=chr(10).join(x.get_text() for x in p)
for i in range(1,66): assert f'NOTA AUDIO {i:03d}:' in t,i
for i in range(1,36): assert f'NOTA CLINICA {i:03d}:' in t,i
for s in ['FVC 4.75 L','Periodicità protocollo','5. ESAME CLINICO GENERALE']: assert s in t,s
`,pdf]);
    await finishPrint(page,longBefore);
    }
   }
   assert.deepEqual(errors,[]);
   console.log('PASS',name);
  }finally{await browser.close()}
 }}finally{server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
