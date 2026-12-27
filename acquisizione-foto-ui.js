/* LUMEN OCR: una richiesta, una visita, un esame; mai salvataggi diretti. */
(function(){
'use strict';
const api=window.LumenPhotoValues;
if(!api)return;
const specs={
 pressione:{label:'Pressione',fields:{sistolica:'pas',diastolica:'pad',frequenza:'polso'}},
 spirometria:{label:'Spirometria',fields:{fvc:'spirometria_fvc',fvc_percentuale:'spirometria_fvc_percentuale',fev1:'spirometria_fev1',fev1_percentuale:'spirometria_fev1_percentuale',pef:'spirometria_pef',pef_percentuale:'spirometria_pef_percentuale'}}
};
const ids=['cognome','nome','codice_fiscale','data_nascita','data_cartella','data_giudizio','datore_lavoro','committente'];
const $=id=>document.getElementById(id);
const read=id=>String($(id)?.value||'').trim();
let visitGeneration=0;
const invalidateListeners=[];
function invalidateVisit(){visitGeneration++;invalidateListeners.forEach(fn=>fn());}
const form=$('cartellaForm');
for(const event of ['input','change'])form?.addEventListener(event,e=>{if(ids.includes(e.target.id))invalidateVisit();});
form?.addEventListener('reset',invalidateVisit);
document.addEventListener('lumen:cartella-applied',invalidateVisit);
function identity(){
 const fields=ids.map(read),test=window.lumenStorage?.isTest===true;
 if(!fields[0]||!fields[1]||(!test&&!fields[2]&&!fields[3])||!fields[4])return null;
 return JSON.stringify([visitGeneration,test,...fields]);
}
function examSnapshot(kind){
 const fields=Object.values(specs[kind].fields);
 if(kind==='spirometria')fields.push('spirometria_pef_unita','spirometria_calcolo');
 return JSON.stringify(fields.map(id=>[$(id)?.value||'',!!$(id)?.disabled,!!$(id)?.readOnly]));
}
function same(ctx,kind){return !!ctx&&ctx.identity===identity()&&ctx.exam===examSnapshot(kind);}
function element(tag,text){const n=document.createElement(tag);if(text)n.textContent=text;return n;}
function action(text){const b=element('button',text);b.type='button';return b;}
function modal(width){const d=element('dialog');d.className='no-print';d.style.cssText='box-sizing:border-box;max-width:min(94vw,'+width+'px);max-height:90vh;overflow:auto';return d;}
function setup(kind,anchorId){
 const anchor=$(anchorId);if(!anchor)return;
 const spec=specs[kind],button=action('📷 Acquisisci da fotografia ('+spec.label+')');
 const qrButton=action('📱 QR '+spec.label);button.className=qrButton.className='no-print';
 const dialog=modal(540);dialog.id='lumen-photo-'+kind;
 const heading=element('h3','Verifica valori - '+spec.label);
 const patient=element('p');patient.setAttribute('role','status');
 const note=element('p');note.setAttribute('role','status');
 const photo=element('input');photo.type='file';photo.accept='image/*';photo.setAttribute('capture','environment');photo.setAttribute('aria-label','Fotografia dello strumento');
 const preview=element('img');preview.alt='Fotografia da verificare';preview.style.cssText='max-width:100%;max-height:220px;display:none';
 const ocr=element('textarea');ocr.rows=4;ocr.placeholder='Testo OCR del display o referto (non viene salvato)';ocr.style.width='100%';
 const extract=action('Estrai valori dal testo');
 const grid=element('div');grid.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px';
 const inputs={};
 for(const [key] of Object.entries(spec.fields)){
  const label=element('label',({sistolica:'PAS (mmHg)',diastolica:'PAD (mmHg)',frequenza:'Polso (bpm)',fvc:'FVC (L)',fev1:'FEV1 (L)',pef:'PEF',fvc_percentuale:'FVC (%)',fev1_percentuale:'FEV1 (%)',pef_percentuale:'PEF (%)'})[key]);
  const inp=element('input');inp.type='text';inp.inputMode=kind==='pressione'?'numeric':'decimal';inp.style.cssText='box-sizing:border-box;width:100%;font-size:16px';inp.setAttribute('aria-label',label.textContent);inp.dataset.ocrField=key;
  label.append(inp);grid.append(label);inputs[key]=inp;
 }
 let unit=null;
 if(kind==='spirometria'){
  const label=element('label','Unità PEF (da verificare sullo strumento)');unit=element('select');unit.dataset.ocrUnit='true';
  for(const [v,t] of [['','Seleziona unità'],['L/s','L/s'],['L/min','L/min']]){const opt=element('option',t);opt.value=v;unit.append(opt);}
  label.append(unit);grid.append(label);
 }
 const warning=element('p',kind==='pressione'?'PAS e PAD obbligatorie. In conferma, il polso vuoto sostituisce un eventuale valore precedente.':'FVC, FEV1, PEF e unità obbligatori. Le percentuali vuote cancellano le precedenti; per calcolarle usare il comando RICALCOLA LE TRE % dopo la conferma.');
 const stop=action('Interrompi OCR / inserisci a mano'),confirm=action('Conferma e sostituisci valori'),cancel=action('Annulla');
 const qrDialog=modal(380);qrDialog.id='lumen-photo-qr-'+kind;
 const qrTitle=element('h3','Fotografa '+spec.label+' con iPhone'),qrStatus=element('p');qrStatus.setAttribute('role','status');
 const qrArea=element('div');qrArea.style.cssText='display:flex;justify-content:center;margin:12px';
 const qrClose=action('Chiudi QR');qrDialog.append(qrTitle,qrStatus,qrArea,qrClose);document.body.append(qrDialog);
 let active=null,request=0,reading=false,previewUrl='',timer=null,receiver=null,qrGeneration=0,qrContext=null,qrTimer=null,claimed=false;
 function setReading(value){reading=value;confirm.disabled=value;extract.disabled=value;stop.disabled=!value;ocr.disabled=value;for(const input of Object.values(inputs))input.disabled=value;if(unit)unit.disabled=value;}
 function clearPreview(){if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl='';}preview.style.display='none';preview.removeAttribute('src');}
 function clearProposal(){ocr.value='';for(const input of Object.values(inputs))input.value='';if(unit)unit.value='';}
 function stopReading(){request++;clearTimeout(timer);timer=null;setReading(false);}
 function clearDialog(){stopReading();clearProposal();clearPreview();photo.value='';active=null;}
 function closeDialog(){clearDialog();if(dialog.open)dialog.close();}
 function closeReceiver(){qrGeneration++;clearTimeout(qrTimer);qrTimer=null;qrContext=null;claimed=false;const old=receiver;receiver=null;if(old)try{old.destroy()}catch(_){}}
 function closeQR(){closeReceiver();if(qrDialog.open)qrDialog.close();}
 invalidateListeners.push(()=>{if(dialog.open)closeDialog();if(qrDialog.open)closeQR();});
 dialog.addEventListener('cancel',e=>{e.preventDefault();closeDialog();});
 dialog.addEventListener('close',()=>{if(!dialog.open)clearDialog();});
 qrDialog.addEventListener('cancel',e=>{e.preventDefault();closeQR();});
 qrDialog.addEventListener('close',()=>{if(!qrDialog.open)closeReceiver();});
 cancel.onclick=closeDialog;qrClose.onclick=closeQR;
 stop.onclick=()=>{stopReading();note.textContent='OCR interrotto. Confronta la foto e trascrivi manualmente i valori.';};
 function openDialog(ctx){
  if(!same(ctx,kind)){alert('Cartella o valori cambiati: riapri la richiesta.');return false;}
  clearDialog();active=ctx;
  patient.textContent=[read('cognome'),read('nome'),read('data_cartella')].join(' · ');
  note.textContent='Seleziona una foto. Verifica e conferma i valori prima di inserirli.';
  dialog.showModal();return true;
 }
 function parse(text){return kind==='pressione'?api.pressure(text):api.spirometry(text);}
 function propose(text){
  const values=parse(text);
  for(const [k,input] of Object.entries(inputs))input.value=values[k]==null?'':String(values[k]);
  if(unit)unit.value=api.pefUnit(text)||'';
 }
 function complete(text){return api.validate(kind,parse(text),kind==='spirometria'?api.pefUnit(text):null).ok;}
 function current(id){return id===request&&dialog.open&&same(active,kind);}
 function stopStale(id){if(id===request&&dialog.open&&!same(active,kind)){closeDialog();}return false;}
 async function processPhoto(file){
  stopReading();clearProposal();clearPreview();
  const id=request;if(!same(active,kind)){closeDialog();return;}
  if(!file){note.textContent='Nessuna foto selezionata. Puoi usare la trascrizione manuale.';return;}
  if(!/^image\//i.test(file.type)||file.size<=0||file.size>15*1024*1024){photo.value='';note.textContent='File non valido: scegli una fotografia di massimo 15 MB. I valori proposti sono stati azzerati.';return;}
  previewUrl=URL.createObjectURL(file);preview.src=previewUrl;preview.style.display='block';
  preview.onerror=()=>{if(current(id))note.textContent='Anteprima non disponibile: prova una fotografia JPEG o PNG.';};
  setReading(true);note.textContent='Lettura OCR in corso…';
  timer=setTimeout(()=>{if(current(id)){stopReading();note.textContent='Tempo OCR esaurito. Trascrivi manualmente oppure scegli un’altra foto.';}},30000);
  let text='',candidates=[];
  try{
   if(typeof window.TextDetector==='function'){
    try{const bitmap=await createImageBitmap(file);try{const blocks=await new window.TextDetector().detect(bitmap);text=blocks.map(x=>x.rawValue||'').join('\n');}finally{bitmap.close();}}catch(e){console.warn('LUMEN: lettura nativa non disponibile',e);}
    if(!current(id))return stopStale(id);
    if(text.trim())candidates.push(text);
   }
   if(!complete(text)&&window.Tesseract&&typeof window.Tesseract.recognize==='function'){
    try{const result=await window.Tesseract.recognize(file,'ita+eng');if(!current(id))return stopStale(id);const t=String(result?.data?.text||'').trim();if(t)candidates.push(t);if(complete(t)||!text.trim())text=t;}catch(e){console.warn('LUMEN: OCR non disponibile',e);}
    if(!current(id))return stopStale(id);
    if(!complete(text)&&window.LumenPhotoPreprocess){
     try{
      const crops=await window.LumenPhotoPreprocess.variants(file,kind);
      if(!current(id))return stopStale(id);
      // Un massimo di quattro nuovi tentativi: non unire cifre o righe di ritagli diversi.
      for(const crop of crops.slice(0,4)){
       if(!current(id))return stopStale(id);
       const result=await window.Tesseract.recognize(crop,'ita+eng');
       if(!current(id))return stopStale(id);
       const t=String(result?.data?.text||'').trim();if(t)candidates.push(t);
      }
     }catch(e){console.warn('LUMEN: OCR ritagli non disponibile',e);}
    }
   }
   if(!current(id))return stopStale(id);
   const usable=candidates.filter(complete);
   const fingerprint=t=>JSON.stringify([parse(t),kind==='spirometria'?api.pefUnit(t):null]);
   const unique=new Set(usable.map(fingerprint));
   if(unique.size===1){text=usable[0];ocr.value=text;propose(text);note.textContent='Valori proposti automaticamente. Confronta ogni campo e l’unità con la fotografia.';}
   else if(unique.size>1){ocr.value=[...new Set(usable)].join('\n--- RITAGLIO ---\n');note.textContent='Risultati OCR discordanti: trascrivi manualmente i valori, senza combinare i ritagli.';}
   else if(candidates.length===1){ocr.value=candidates[0];propose(candidates[0]);note.textContent='Lettura incompleta: completa i campi e controlla la fotografia.';}
   else if(candidates.length){ocr.value=[...new Set(candidates)].join('\n--- RITAGLIO ---\n');note.textContent='Letture parziali: trascrivi un singolo esame, senza combinare i ritagli.';}
   else note.textContent='Nessun testo riconosciuto. Trascrivi manualmente o annulla.';
  }finally{if(current(id)){clearTimeout(timer);timer=null;setReading(false);}else stopStale(id);}
 }
 photo.onchange=()=>processPhoto(photo.files?.[0]);
 extract.onclick=()=>{if(reading||!same(active,kind))return;if(ocr.value.includes('--- RITAGLIO ---')){note.textContent='Non estrarre da più ritagli contemporaneamente: mantieni soltanto il testo di una lettura verificata.';return;}propose(ocr.value);};
 confirm.onclick=()=>{
  if(reading||!dialog.open||!same(active,kind)){closeDialog();alert('Cartella o valori cambiati: nessun dato inserito.');return;}
  const values=Object.fromEntries(Object.entries(inputs).map(([k,input])=>[k,input.value]));
  const checked=api.validate(kind,values,unit?.value);
  if(!checked.ok){note.textContent=checked.error;return;}
  const targets=Object.entries(spec.fields).map(([k,id])=>[$(id),checked.values[k]==null?'':String(checked.values[k])]);
  if(unit)targets.push([$('spirometria_pef_unita'),unit.value]);
  if(targets.some(([target])=>!target||target.disabled||target.readOnly)){note.textContent='Uno o più campi non sono modificabili. Nessun dato inserito.';return;}
  // Set all values first; draft autosave and calculated fields see the complete new examination.
  // Empty percentages are explicitly manual and empty, never secretly reused/recomputed.
  if(unit){
   const meta=$('spirometria_calcolo');if(!meta||meta.disabled){note.textContent='Metadati spirometrici non disponibili. Nessun dato inserito.';return;}
   meta.value=JSON.stringify({model:'ERS-ECSC-1993-v1',fields:Object.fromEntries(['fvc','fev1','pef'].map(k=>[k,{mode:'manual',last:checked.values[k+'_percentuale']==null?'':String(checked.values[k+'_percentuale'])}]))});
  }
  for(const [target,value] of targets)target.value=value;
  closeDialog();
  for(const [target] of targets){target.dispatchEvent(new Event('input',{bubbles:true}));target.dispatchEvent(new Event('change',{bubbles:true}));}
 };
 button.onclick=()=>{
  const id=identity();if(!id){alert('Apri una cartella identificata e indica la data della visita prima di acquisire la foto.');return;}
  openDialog({identity:id,exam:examSnapshot(kind)});
 };
 qrButton.onclick=()=>{
  const id=identity();if(!id){alert('Apri una cartella identificata e indica la data della visita prima di generare il QR.');return;}
  if(!window.Peer||!window.QRCode||!window.crypto?.getRandomValues){alert('QR o collegamento iPhone non disponibile. Usa la fotografia salvata.');return;}
  closeQR();const generation=qrGeneration;qrContext={identity:id,exam:examSnapshot(kind)};
  const token=Array.from(window.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  qrArea.replaceChildren();qrStatus.textContent='Preparazione QR in corso…';qrDialog.showModal();
  qrTimer=setTimeout(()=>{if(generation===qrGeneration){closeReceiver();qrArea.replaceChildren();qrStatus.textContent='Richiesta scaduta. Chiudi e genera un nuovo QR.';}},120000);
  let peer;
  try{peer=new window.Peer(undefined,{config:{iceServers:[{urls:'stun:stun.l.google.com:19302'}]}});receiver=peer;}
  catch(e){qrStatus.textContent='Collegamento non disponibile: '+e.message;return;}
  peer.on('open',peerId=>{
   if(generation!==qrGeneration||!same(qrContext,kind)||!qrDialog.open)return;
   const url=new URL('foto-iphone.html',location.href);url.searchParams.set('tipo',kind);
   url.hash=new URLSearchParams({peer:peerId,token}).toString();
   new window.QRCode(qrArea,{text:url.href,width:240,height:240,correctLevel:window.QRCode.CorrectLevel.M});
   qrStatus.textContent='Inquadra il QR, scatta e attendi la conferma di ricezione. Il QR scade dopo due minuti.';
  });
  peer.on('error',e=>{if(generation===qrGeneration)qrStatus.textContent='Connessione non riuscita: '+e.message;});
  peer.on('connection',conn=>{
   conn.on('data',async packet=>{
    const ack=(ok,error)=>{try{conn.send({type:'LUMEN_PHOTO_ACK_V1',token,ok,error})}catch(_){}};
    let own=false;
    try{
     if(generation!==qrGeneration||!qrDialog.open||packet?.type!=='LUMEN_PHOTO_V1'||packet.token!==token||packet.kind!==kind||claimed)throw Error('Richiesta scaduta, già utilizzata o non corrispondente.');
     if(!same(qrContext,kind))throw Error('Cartella o valori cambiati: genera un nuovo QR.');
     if(typeof packet.data!=='string'||packet.data.length>5500000||!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(packet.data))throw Error('Fotografia non valida o troppo grande.');
     claimed=true;own=true;
     const response=await fetch(packet.data),blob=await response.blob();
     if(generation!==qrGeneration||!qrDialog.open||!same(qrContext,kind))throw Error('Richiesta chiusa o cartella cambiata.');
     if(!blob.size||blob.size>4*1024*1024)throw Error('Fotografia non valida o troppo grande.');
     const ctx=qrContext,file=new File([blob],'foto-'+kind,{type:blob.type});
     // ACK while the connection is still open; destroy peer after sender receives it.
     clearTimeout(qrTimer);qrGeneration++;qrContext=null;
     const captured=receiver;receiver=null;
     qrDialog.close();ack(true);setTimeout(()=>{try{captured?.destroy()}catch(_){}},1500);
     if(openDialog(ctx))await processPhoto(file);
    }catch(e){ack(false,e.message);if(generation===qrGeneration){if(own)claimed=false;qrStatus.textContent=e.message;}}
   });
  });
 };
 dialog.append(heading,patient,note,photo,preview,ocr,extract,grid,warning,stop,confirm,cancel);
 document.body.append(dialog);clearDialog();anchor.closest('.field,.spirometry-row')?.after(button,qrButton);
}
setup('pressione','pas');setup('spirometria','spirometria_fvc');
})();
