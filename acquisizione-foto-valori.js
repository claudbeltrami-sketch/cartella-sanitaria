/* LUMEN: interpretazione prudente del testo OCR. Nessun salvataggio automatico. */
(function(root){
'use strict';
const num=s=>{const n=Number(String(s).replace(',','.'));return Number.isFinite(n)?n:null;};
const valid=(n,min,max)=>n!==null&&n>=min&&n<=max?n:null;
function pressure(text){
 const s=String(text||'').replace(/\r/g,'');
 function labeled(pattern){const hits=[...s.matchAll(new RegExp('(?:^|\\b)(?:'+pattern+')\\s*[:=]?\\s*(\\d{2,3})(?!\\d)','gim'))];return hits.length===1?num(hits[0][1]):null;}
 let systolic=labeled('SYS|SYSTOLIC|SISTOLICA|MASSIMA');
 let diastolic=labeled('DIA|DIASTOLIC|DIASTOLICA|MINIMA');
 const pulse=labeled('PUL|PULSE|PR|BPM|FC|FREQUENZA');
 if(systolic===null||diastolic===null){
  const m=s.match(/\b(\d{2,3})\s*\/\s*(\d{2,3})(?!\d)/);
  if(m){systolic??=num(m[1]);diastolic??=num(m[2]);}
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
   const pct=[...tail.matchAll(/(\d{1,3}(?:[.,]\d+)?)\s*%/g)];
   if(pct.length===1&&!/\\b(?:pred|teoric|previst|post|pre\\s*bd|best|lln|z.score)\\w*/i.test(tail))percent=valid(num(pct[0][1]),1,250);
   const withoutPercent=tail.replace(/\d{1,3}(?:[.,]\d+)?\s*%/g,'');
   const candidates=[...withoutPercent.matchAll(/\d{1,3}(?:[.,]\d{1,3})?/g)];
   const ambiguous=/\b(?:pred|predetto|teoric|previst|post|pre\s*bd|best|lln|z.score)\w*/i.test(withoutPercent);
   if(!ambiguous&&candidates.length===1)value=valid(num(candidates[0][0]),key==='pef'?0.01:0.1,key==='pef'?900:12);
  }
  out[key]=value;out[key+'_percentuale']=percent;
 }
 return out;
}
const api={pressure,spirometry};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.LumenPhotoValues=api;
})(typeof globalThis!=='undefined'?globalThis:this);
