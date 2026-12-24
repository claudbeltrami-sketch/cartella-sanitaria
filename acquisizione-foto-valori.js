/* Lumen - parsing conservativo dei valori da testo OCR.
 * Non salva dati clinici: il chiamante deve mostrare e confermare i valori.
 */
(function(root){
  'use strict';
  function number(s){const n=Number(String(s).replace(',','.'));return Number.isFinite(n)?n:null;}
  function pressure(text){
    const s=String(text||'').replace(/\r/g,'');
    const find=(labels)=>{const m=s.match(new RegExp('(?:'+labels+')\\s*[:=]?\\s*(\\d{2,3})','i'));return m?Number(m[1]):null;};
    let systolic=find('SYS|SYSTOLIC|SISTOLICA|MASSIMA');
    let diastolic=find('DIA|DIASTOLIC|DIASTOLICA|MINIMA');
    let pulse=find('PUL|PULSE|PR|BPM|FC|FREQUENZA');
    if(systolic===null||diastolic===null){
      const m=s.match(/\b(\d{2,3})\s*\/\s*(\d{2,3})\s*(?:mmHg)?\b/i);
      if(m){systolic??=Number(m[1]);diastolic??=Number(m[2]);}
    }
    const valid=(n,min,max)=>n!==null&&n>=min&&n<=max?n:null;
    return {sistolica:valid(systolic,50,300),diastolica:valid(diastolic,30,200),frequenza:valid(pulse,25,240)};
  }
  function spirometry(text){
    const s=String(text||'').replace(/\r/g,'');
    const out={};
    for(const [key,label] of [['fvc','FVC'],['fev1','FEV1'],['pef','PEF']]){
      const m=s.match(new RegExp('\\b'+label+'\\b[^\\n\\r]*','i'));
      const line=m?m[0]:'';
      const v=line.match(/(?:^|\s|:)\s*(\d{1,3}(?:[.,]\d{1,3})?)\b/);
      const p=line.match(/(\d{2,3}(?:[.,]\d+)?)\s*%/);
      out[key]=v?number(v[1]):null;
      out[key+'_percentuale']=p?number(p[1]):null;
    }
    return out;
  }
  const api={pressure,spirometry};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.LumenPhotoValues=api;
})(typeof globalThis!=='undefined'?globalThis:this);
