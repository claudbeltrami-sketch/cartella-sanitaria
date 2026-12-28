/* Integrate missing charts from a LUMEN backup without replacing local records. */
(function(root){
'use strict';
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const norm=x=>String(x||'').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Z0-9]/g,'');
function identity(d){const cf=norm(d.codice_fiscale),name=norm(d.cognome)+'|'+norm(d.nome),birth=String(d.data_nascita||'');return {cf,name,birth,id:cf?'CF_'+cf:'ANAG_'+name+'|'+birth};}
function canonical(x){if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';if(object(x))return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';return JSON.stringify(x);}
function validate(packet,checkPacket,checkData){
 if(!object(packet)||!['BELTRAMI_BACKUP_COMPLETO_V1','BELTRAMI_BACKUP_LEGGERO_V2'].includes(packet.tipo)||!object(packet.contenuto)||!Array.isArray(packet.contenuto.cartelle))throw Error('Il file non è un backup LUMEN valido.');
 if(packet.tipo==='BELTRAMI_BACKUP_LEGGERO_V2'&&(packet.versione!==2||packet.allegatiSeparati!==true))throw Error('Formato backup leggero non valido.');
 checkPacket(packet);const rows=packet.contenuto.cartelle,ids=new Set();
 if(!rows.length)throw Error('Il backup non contiene cartelle.');
 for(const row of rows){
  if(!object(row)||!object(row.data)||typeof row.id!=='string'||!row.id||ids.has(row.id)||!Array.isArray(row.history))throw Error('Cartella non valida o identificativo duplicato nel backup.');
  const i=identity(row.data);
  if(i.id!==row.id||!norm(row.data.cognome)||!norm(row.data.nome)||norm(row.cognome)!==norm(row.data.cognome)||norm(row.nome)!==norm(row.data.nome)||norm(row.cf)!==i.cf||String(row.dataNascita||'')!==i.birth||(!i.cf&&!i.birth&&!packet.lumen_prova))throw Error('Identità non coerente nel backup. Nessuna cartella modificata.');
  checkData(row.data);
  for(const h of row.history){if(!object(h)||!object(h.data))throw Error('Storico non valido nel backup.');checkData(h.data);}
  ids.add(row.id);
 }
 return rows;
}
function plan(incoming,local){
 const index=new Map(local.map(r=>[r.id,r]));const all=local.concat(incoming);const byName=new Map(),byCF=new Map();
 for(const r of all){if(!object(r.data))continue;const i=identity(r.data);const list=byName.get(i.name)||[];list.push({id:r.id,...i});byName.set(i.name,list);if(i.cf){const list=byCF.get(i.cf)||[];list.push(r.id);byCF.set(i.cf,list);}}
 const add=[],same=[],conflicts=[];
 for(const r of incoming){const old=index.get(r.id),i=identity(r.data);
  if(old){if(canonical(old)===canonical(r))same.push(r.id);else conflicts.push(r.id);continue;}
  const ambiguous=(byCF.get(i.cf)||[]).some(id=>id!==r.id)||(byName.get(i.name)||[]).some(x=>x.id!==r.id&&(!x.cf||!i.cf)&&(!x.birth||!i.birth||x.birth===i.birth));
  if(ambiguous)conflicts.push(r.id);else add.push(r);
 }
 return {add,same,conflicts,before:local.length};
}
function signature(p){return JSON.stringify([p.before,p.add.map(r=>r.id).sort(),p.same.slice().sort(),p.conflicts.slice().sort()]);}
async function read(open,store){const db=await open();try{return await new Promise((ok,no)=>{const tx=db.transaction(store,'readonly'),q=tx.objectStore(store).getAll();q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);tx.onabort=()=>no(tx.error||Error('Lettura archivio interrotta.'));});}finally{db.close();}}
async function integrate(open,store,incoming,preview){const db=await open();try{return await new Promise((ok,no)=>{
 const tx=db.transaction(store,'readwrite'),st=tx.objectStore(store),q=st.getAll();let result,reason;
 q.onsuccess=()=>{try{result=plan(incoming,q.result);if(signature(result)!==signature(preview))throw Error('Archivio cambiato dopo l’anteprima. Riapri il backup.');for(const r of result.add)st.add(r);}catch(e){reason=e;tx.abort();}};
 tx.oncomplete=()=>ok(result);tx.onabort=()=>no(reason||tx.error||Error('Importazione annullata. Nessuna cartella aggiunta.'));tx.onerror=()=>{};
 });}finally{db.close();}}
async function verify(open,store,result){const rows=await read(open,store),index=new Map(rows.map(r=>[r.id,r]));if(rows.length<result.before+result.add.length||result.add.some(r=>!index.has(r.id)||canonical(index.get(r.id))!==canonical(r)))throw Error('Le cartelle aggiunte non coincidono con la rilettura. Non ripetere l’importazione alla cieca.');return rows;}
const api={validate,plan,integrate,read,verify};root.lumenIntegraBackup=api;
if(typeof document==='undefined')return;
const btn=document.getElementById('btnIntegraBackupArchivio'),storage=root.lumenImportCartelleStorage;
if(!btn||!storage)return;
const input=document.getElementById('fileIntegraBackup'),summary=document.getElementById('lumenIntegraBackupStatus');let busy=false;
const visit=r=>r.data.data_giudizio||r.data.data_cartella||'';
function report(message){summary.textContent=message;}
btn.onclick=()=>{if(!busy)input.click();};
input.onchange=async()=>{
 const file=input.files[0];input.value='';if(!file||busy)return;busy=true;btn.disabled=true;let committed=false;
 try{
  report('Lettura del backup in corso…');
  const packet=await root.lumenBackupIO.read(file,(value,type)=>{const [head,raw]=String(value).split(',',2);if(!head.startsWith('data:')||raw===undefined)throw Error('Allegato non valido.');return new Blob([Uint8Array.from(atob(raw),c=>c.charCodeAt(0))],{type:type||'application/octet-stream'});},p=>report('Lettura del backup: '+p+'%'));
  const incoming=validate(packet,root.lumenStorage.checkPacket,root.lumenStorage.checkData),local=await read(storage.open,storage.store),preview=plan(incoming,local);
  const text='Cartelle nel backup: '+incoming.length+'\nCartelle locali: '+preview.before+'\nNuove da aggiungere: '+preview.add.length+'\nIdentiche già presenti: '+preview.same.length+'\nDa verificare (già esistenti ma diverse o identità ambigua): '+preview.conflicts.length;
  const days=[...new Set(preview.add.map(visit).filter(Boolean))].sort().reverse();
  const details=days.slice(0,7).map(d=>d.split('-').reverse().join('/')+': '+preview.add.filter(r=>visit(r)===d).length).join('\n');
  report(text+(details?'\nNuove per data:\n'+details:''));
  if(!preview.add.length){report(summary.textContent+'\nNessuna cartella nuova. Archivio invariato.');return;}
  if(!root.confirm(text+(details?'\n\nNuove per data:\n'+details:'')+'\n\nAggiungere SOLO le nuove cartelle, con storico e firme incluse? Le cartelle già esistenti, PDF, liste e impostazioni locali non verranno modificati.')){report(summary.textContent+'\nAnnullato: nessuna modifica.');return;}
  report('Salvataggio delle sole cartelle nuove…');const result=await integrate(storage.open,storage.store,incoming,preview);committed=true;
  const after=await verify(storage.open,storage.store,result);const today=new Date(),date=[today.getFullYear(),String(today.getMonth()+1).padStart(2,'0'),String(today.getDate()).padStart(2,'0')].join('-');
  report('INTEGRAZIONE VERIFICATA\nNuove cartelle aggiunte: '+result.add.length+'\nTotale archivio riletto: '+after.length+'\nCartelle con visita odierna: '+after.filter(r=>object(r.data)&&visit(r)===date).length+'\nGià presenti e non modificate: '+result.same.length+'\nDa verificare e non modificate: '+result.conflicts.length+'\nStorico e firme incluse nelle nuove cartelle conservati. PDF, liste e impostazioni non importati.');
  document.getElementById('archiveQuery').value='';document.getElementById('archiveClient').value='';document.getElementById('archiveEmployer').value='';document.getElementById('btnTutteArchivio').click();
  document.dispatchEvent(new Event('lumen:precedenti-aggiornati'));
 }catch(e){report((committed?'Salvataggio effettuato, verifica o aggiornamento schermata non concluso.':'Integrazione non eseguita: nessuna cartella aggiunta.')+'\n'+(e.message||String(e)));}
 finally{busy=false;btn.disabled=false;}
};
})(typeof window==='undefined'?globalThis:window);
