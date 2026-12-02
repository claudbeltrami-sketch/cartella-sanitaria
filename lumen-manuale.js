/* Manuale digitale: non legge alcun dato sanitario e non invoca comandi clinici. */
(function(){
'use strict';
const links={fileLista:'seduta',btnManuale:'seduta',v9Avvia:'seduta',btnConfermaImport:'seduta',v9ConteggioVisite:'conteggi',btnBackupCompleto:'backup',btnSalva:'cartella',btnFirmaLavoratore:'firma',btnCert:'certificati',btnElencoVisiteArchivio:'archivio',btnAllegatiCartella:'allegati',btnStoricoCartaceo:'storico',btnArchivioPdfMac:'backup',btnScadenzario:'scadenzario',lumenBackupVerificaFile:'backup'};
// Use only the shipped page markup for command names, never the active chart.
if (document.getElementById('book') && document.getElementById('toc')) {
  async function showCurrentCommands() {
    const response = await fetch('./index.html', {cache:'no-cache'});
    if (!response.ok) return;
    const template = document.createElement('template');
    template.innerHTML = await response.text();
    const commands = new Map();
    for (const [id, chapter] of Object.entries(links)) {
      const element = template.content.getElementById(id);
      if (!element) continue;
      const label = element.matches('input') ? element.closest('label') : element;
      const name = label?.textContent.trim();
      if (!name) continue;
      if (!commands.has(chapter)) commands.set(chapter, new Set());
      commands.get(chapter).add(name);
    }
    for (const [chapter, names] of commands) {
      const section = document.getElementById(chapter);
      if (!section) continue;
      const heading = document.createElement('h3');
      heading.textContent = 'Comandi nella versione in uso';
      const paragraph = document.createElement('p');
      paragraph.textContent = [...names].join(' · ');
      section.append(heading, paragraph);
    }
    const query = document.getElementById('q');
    if (query.value) query.dispatchEvent(new Event('input'));
  }
  showCurrentCommands().catch(() => {});
  return;
}
const manualUrl = 'manuale-lumen.html?v=20261202-4';
let lastField;
document.addEventListener('focusin',event=>{
  if(event.target.matches('input:not([type=button]):not([type=submit]), textarea, select, [contenteditable=true]')) lastField=event.target;
});
function openManual(event){
  event.preventDefault();
  const opener=event.currentTarget;
  const field=lastField?.isConnected && lastField.getClientRects().length ? lastField : opener;
  const dialog=document.createElement('dialog');
  dialog.className='lumen-manual-dialog';
  dialog.setAttribute('aria-label','Manuale operativo');
  const close=document.createElement('button');
  close.type='button';
  close.textContent='CHIUDI MANUALE · RIPRENDI VISITA';
  const frame=document.createElement('iframe');
  frame.title='Manuale operativo LUMEN';
  frame.src=opener.href;
  dialog.append(close,frame);
  document.body.append(dialog);
  const x=window.scrollX,y=window.scrollY;
  close.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{
    dialog.remove();
    field.focus({preventScroll:true});
    window.scrollTo({left:x,top:y,behavior:'instant'});
  },{once:true});
  dialog.showModal();
  close.focus({preventScroll:true});
}
function help(chapter,label){const a=document.createElement('a');a.href=manualUrl+'#'+chapter;a.addEventListener('click',openManual);a.className='lumen-manuale-help no-print';a.setAttribute('data-html2canvas-ignore','true');a.textContent='?';a.title='Istruzioni: '+label;a.setAttribute('aria-label',a.title);return a}
function install(){
 const bar=document.getElementById('mainToolbar');if(!bar)return;
 if(!document.getElementById('lumenManualeHome')){
  const home=document.createElement('div');home.id='lumenManualeHome';home.className='no-print';home.setAttribute('data-html2canvas-ignore','true');
  const a=help('inizio','Manuale operativo');a.textContent='MANUALE';a.classList.add('lumen-manuale-main');a.href=manualUrl;home.append(a);bar.before(home);
 }
 for(const [id,chapter] of Object.entries(links)){const el=document.getElementById(id);if(!el||document.getElementById('manuale-help-'+id))continue;const control=el.matches('input[type=file]')?el.closest('label'):el;if(!control)continue;const a=help(chapter,control.textContent.trim());a.id='manuale-help-'+id;control.after(a)}
}
const style=document.createElement('style');style.textContent='dialog.lumen-manual-dialog[open]{display:flex;flex-direction:column;position:fixed;inset:0;width:min(100%,1000px);max-width:100%;height:94vh;height:94dvh;max-height:100%;padding:0;border:1px solid #8799a0;margin:auto;background:white}.lumen-manual-dialog::backdrop{background:#0008}.lumen-manual-dialog>button{flex:none;align-self:flex-end;margin:5px 10px;min-height:44px;background:#245d38;color:white;padding:8px 14px}.lumen-manual-dialog>iframe{width:100%;min-height:0;flex:1;border:0}#lumenManualeHome{max-width:980px;margin:6px auto;display:flex;justify-content:flex-end}.lumen-manuale-help{display:inline-flex!important;align-items:center;justify-content:center;min-height:36px;min-width:36px;padding:4px 10px;margin:3px;border:1px solid #6c8495;border-radius:7px;background:#fff;color:#245d38!important;text-decoration:none;font:700 15px system-ui;vertical-align:middle;flex:0 0 auto}.lumen-manuale-main{padding:9px 18px;font-size:16px;background:#245d38;color:#fff!important}@media print{#lumenManualeHome,.lumen-manuale-help{display:none!important}}';document.head.append(style);
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(install,0),{once:true});else setTimeout(install,0);
window.addEventListener('load',install,{once:true});
})();