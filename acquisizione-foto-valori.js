/* LUMEN: interpretazione prudente del testo OCR. Nessun salvataggio automatico. */
(function(root){
'use strict';
const num=s=>{const n=Number(String(s).replace(',','.'));return Number.isFinite(n)?n:null;};
const valid=(n,min,max)=>n!==null&&n>=min&&n<=max?n:null;
function pressure(text){
 const s=String(text||'').replace(/\r/g,'');
 function labeled(pattern){
  const labels=[...s.matchAll(new RegExp('(?:^|\\b)(?:'+pattern+')\\b','gim'))];
  const hits=[...s.matchAll(new RegExp('(?:^|\\b)(?:'+pattern+')\\s*[:=]?\\s*(\\d{2,3})(?![\\d.,])','gim'))];
  return {count:labels.length,value:labels.length===1&&hits.length===1?num(hits[0][1]):null};
 }
 const sys=labeled('SYS|SYSTOLIC|SISTOLICA|MASSIMA'),dia=labeled('DIA|DIASTOLIC|DIASTOLICA|MINIMA'),pul=labeled('PUL|PULSE|PR|BPM|FC|FREQUENZA');
 let systolic=sys.value,diastolic=dia.value;const pulse=pul.value;
 const pairs=[...s.matchAll(/\b(\d{2,3})\s*\/\s*(\d{2,3})(?![\d.,])/g)];
 // A slash pair is a complete measurement, not a way to repair conflicting readings.
 if(pairs.length>1||sys.count>1||dia.count>1){systolic=null;if(pairs.length>1||dia.count>1)diastolic=null;}
 else if(pairs.length===1){
  const sv=num(pairs[0][1]),dv=num(pairs[0][2]);
  if((sys.count&&systolic!==sv)||(dia.count&&diastolic!==dv)){systolic=diastolic=null;}
  else{systolic=sv;diastolic=dv;}
 }
 systolic=valid(systolic,50,300);diastolic=valid(diastolic,30,200);
 // Una lettura incompatibile non deve essere proposta come attendibile.
 if(systolic!==null&&diastolic!==null&&systolic<=diastolic)return {sistolica:null,diastolica:null,frequenza:valid(pulse,25,240)};
 return {sistolica:systolic,diastolica:diastolic,frequenza:valid(pulse,25,240)};
}
function spirometry(text){
 const s=String(text||'').replace(/\r/g,'');
 const out={};
 for(const [key,label] of [['fvc','FVC'],['fev1','FEV1'],['pef','PEF']]){
  const lines=s.split('\n').filter(line=>new RegExp('\\b'+label+'\\b','i').test(line));
  let value=null,percent=null;
  if(lines.length===1){
   const line=lines[0];
   // Un solo numero misurato chiaramente etichettato; non confondere
   // colonne PREDETTO/TEORICO, PRE/POST o percentuali senza intestazione.
   const tail=line.replace(new RegExp('^.*?\\b'+label+'\\b','i'),'').trim();
   const pct=[...tail.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)];
   if(pct.length===1&&!/\b(?:pred|teoric|previst|post|pre\s*bd|best|lln|z.score)\w*/i.test(tail))percent=valid(num(pct[0][1]),1,250);
   const withoutPercent=tail.replace(/\d+(?:[.,]\d+)?\s*%/g,'');
   const candidates=[...withoutPercent.matchAll(/\d+(?:[.,]\d+)?/g)];
   const ambiguous=/\b(?:pred|predetto|teoric|previst|post|pre\s*bd|best|lln|z.score)\w*/i.test(withoutPercent);
   if(!ambiguous&&candidates.length===1)value=valid(num(candidates[0][0]),key==='pef'?0.01:0.1,key==='pef'?1500:12);
  }
  out[key]=value;out[key+'_percentuale']=percent;
 }
 return out;
}
// Non inferire l'unità dal valore numerico. Accettare solo un'unità esplicita nella riga PEF.
function pefUnit(text){
 const lines=String(text||'').split(/\r?\n/).filter(line=>/\bPEF\b/i.test(line));
 if(lines.length!==1)return null;
 const matches=[...lines[0].matchAll(/\bL\s*\/\s*(min(?:ute?|uti)?|s(?:ec(?:ond[is]?)?)?)\b/gi)];
 const units=new Set(matches.map(m=>m[1].toLowerCase().startsWith('min')?'L/min':'L/s'));
 return units.size===1?[...units][0]:null;
}
function checkedNumber(raw,integer=false){
 if(raw==null||String(raw).trim()==='')return null;
 const s=String(raw).trim();
 if(!(integer?/^\d+$/:/^\d+(?:[.,]\d+)?$/).test(s))return NaN;
 return num(s);
}
// Plausibility checks for transcription, not diagnostic criteria. Outliers require
// verification and may be entered separately in the ordinary clinical workflow.
function validate(kind,input,unit){
 const error=message=>({ok:false,error:message});
 const pctKeys=['fvc_percentuale','fev1_percentuale','pef_percentuale'];
 const keys=kind==='pressione'?['sistolica','diastolica','frequenza']:kind==='spirometria'?['fvc','fev1','pef',...pctKeys]:null;
 if(!keys)return error('Esame non riconosciuto.');
 const values=Object.fromEntries(keys.map(k=>[k,checkedNumber(input?.[k],kind==='pressione')]));
 if(Object.values(values).some(Number.isNaN))return error('Controlla il formato numerico di tutti i campi.');
 if(kind==='pressione'){
  const {sistolica:s,diastolica:d,frequenza:f}=values;
  if(s===null||d===null)return error('Inserisci entrambe le pressioni della stessa misurazione.');
  if(s<50||s>300||d<30||d>200||s<=d)return error('PAS/PAD fuori limite o incompatibili: ricontrolla la fotografia.');
  if(f!==null&&(f<25||f>240))return error('Polso fuori limite: ricontrolla la fotografia.');
 }else{
  const {fvc,fev1,pef}=values;
  if([fvc,fev1,pef].some(v=>v===null))return error('Inserisci FVC, FEV1 e PEF dello stesso esame.');
  if(!['L/s','L/min'].includes(unit))return error('Seleziona l’unità PEF indicata sullo strumento.');
  if(fvc<0.1||fvc>12||fev1<0.1||fev1>12||fev1>fvc)return error('FVC/FEV1 fuori limite o incompatibili: ricontrolla il referto.');
  const pefLs=unit==='L/min'?pef/60:pef;
  if(pefLs<0.01||pefLs>25)return error('PEF incompatibile con l’unità selezionata: ricontrolla il valore.');
  if(pctKeys.some(k=>values[k]!==null&&(values[k]<1||values[k]>250)))return error('Percentuale fuori limite: ricontrolla il referto.');
 }
 return {ok:true,values};
}
const api={pressure,spirometry,pefUnit,validate};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.LumenPhotoValues=api;
})(typeof globalThis!=='undefined'?globalThis:this);
