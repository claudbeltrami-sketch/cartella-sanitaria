/* All identity and examination data are fictional. Peer and OCR engines are mocked. */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto').webcrypto;
const values=require('../acquisizione-foto-valori.js');
const nodes=new Map(),events=[],alerts=[],dialogs=[],peers=[],qrs=[];
function node(tag='input'){
 return {tagName:tag,value:'',style:{},dataset:{},children:[],files:[],open:false,disabled:false,listeners:{},
 append(...xs){this.children.push(...xs)},after(...xs){this.afterNodes=xs},replaceChildren(...xs){this.children=xs},
 setAttribute(){},removeAttribute(){},addEventListener(e,fn){(this.listeners[e]??=[]).push(fn)},closest(){return this},dispatchEvent(e){for(const f of this.listeners[e.type]||[])f(e);events.push(e.type)},
 showModal(){this.open=true},close(){this.open=false;this.dispatchEvent({type:'close'})},click(){return this.onclick?.()}};
}
const ids=['cartellaForm','pas','pad','polso','spirometria_fvc','spirometria_fvc_percentuale','spirometria_fev1','spirometria_fev1_percentuale','spirometria_pef','spirometria_pef_percentuale','cognome','nome','data_cartella','codice_fiscale','data_nascita','data_giudizio','spirometria_pef_unita','spirometria_calcolo','datore_lavoro','committente'];
for(const id of ids)nodes.set(id,node());
function elem(id,val){const n=nodes.get(id);if(val!==undefined)n.value=val;return n.value}
class Peer{constructor(){this.handlers={};peers.push(this)}on(k,fn){this.handlers[k]=fn}destroy(){this.destroyed=true}}
class QRCode{static CorrectLevel={M:0};constructor(_,opts){qrs.push(new URL(opts.text))}}
const window={LumenPhotoValues:values,Peer,QRCode,crypto,lumenStorage:{isTest:true}};
const document=node('document');document.getElementById=id=>nodes.get(id);document.createElement=node;document.body={append(x){dialogs.push(x)}};
const ctx={document,window,location:{href:'https://example.invalid/index.html?prova=fantasma'},URL:class extends URL{static createObjectURL(){return 'blob:test'}static revokeObjectURL(){}},URLSearchParams,fetch:async()=>({blob:async()=>new Blob(['fake'],{type:'image/jpeg'})}),File:class{constructor(b,n,o){this.name=n;this.type=o.type;this.size=100;}},Event:class{constructor(type){this.type=type}},alert:m=>alerts.push(m),console,setTimeout:(fn,ms)=>setTimeout(fn,Math.min(ms,100000)),clearTimeout};
vm.runInNewContext(fs.readFileSync('acquisizione-foto-ui.js','utf8'),ctx);
assert.equal(dialogs.length,4);
const p=dialogs[1],s=dialogs[3],pQR=dialogs[0],sQR=dialogs[2];
const [pbtn,pqr]=nodes.get('pas').afterNodes,[sbtn,sqr]=nodes.get('spirometria_fvc').afterNodes;
const input=(dialog,key)=>dialog.children[7].children.flatMap(x=>x.children).find(x=>x.dataset.ocrField===key);
const unit=dialog=>dialog.children[7].children.flatMap(x=>x.children).find(x=>x.dataset.ocrUnit);
function parse(dialog,str){dialog.children[5].value=str;dialog.children[6].click();}
const confirm=d=>d.children[10].click(),cancel=d=>d.children[11].click(),photo=d=>d.children[3];
function receive(peer,packet){const conn={handlers:{},sent:[],on(k,fn){this.handlers[k]=fn},send(v){this.sent.push(v)}};peer.handlers.connection(conn);return Promise.resolve(conn.handlers.data(packet)).then(()=>conn.sent[0])}
const fields=ids.slice(1,10);
const snapshot=()=>JSON.stringify(fields.map(id=>elem(id)));
const openQR=(btn,peerId)=>{btn.click();let peer=peers.at(-1);peer.handlers.open(peerId);let url=qrs.at(-1);const token=new URLSearchParams(url.hash.slice(1)).get('token');return {peer,url,packet:{type:'LUMEN_PHOTO_V1',token,kind:url.searchParams.get('tipo'),data:'data:image/jpeg;base64,ZmFrZQ=='}}};
(async()=>{
 elem('cognome','PROVA');elem('nome','FANTASMA');elem('data_cartella','2026-12-27');elem('data_giudizio','2026-12-27');
 elem('pas','120');elem('pad','80');elem('polso','65');
 let before=snapshot();pbtn.click();parse(p,'SYS 125 DIA 82 PUL 67');assert.equal(snapshot(),before);cancel(p);assert.equal(snapshot(),before);
 pbtn.click();input(p,'sistolica').value='999';input(p,'diastolica').value='110';confirm(p);assert(p.open);assert.equal(snapshot(),before);
 parse(p,'DIA 145');confirm(p);assert(p.open);assert.equal(snapshot(),before);
 parse(p,'SYS 125 DIA 82');confirm(p);assert(!p.open);assert.deepEqual([elem('pas'),elem('pad'),elem('polso')],['125','82','']);
 assert(events.includes('input')&&events.includes('change'));
 elem('spirometria_pef_unita','L/s');elem('spirometria_pef_percentuale','88');
 before=snapshot();sbtn.click();parse(s,'FVC 3,50 95%\nFEV1 2,80 91%\nPEF 420 L/min');unit(s).value='L/s';confirm(s);assert(s.open);assert.equal(snapshot(),before);
 unit(s).value='L/min';confirm(s);assert(!s.open);assert.equal(elem('spirometria_pef_unita'),'L/min');assert.equal(elem('spirometria_pef_percentuale'),'');assert.equal(JSON.parse(elem('spirometria_calcolo')).fields.pef.mode,'manual');
 before=snapshot();pbtn.click();parse(p,'SYS 130 DIA 85');photo(p).files=[{type:'text/plain',size:10}];await photo(p).onchange();confirm(p);assert.equal(snapshot(),before);cancel(p);
 // Late result from an earlier request cannot replace a new proposal.
 let resolve;window.Tesseract={recognize:()=>new Promise(r=>resolve=r)};
 pbtn.click();photo(p).files=[{type:'image/jpeg',size:100}];const old=photo(p).onchange();await new Promise(r=>setImmediate(r));cancel(p);
 pbtn.click();parse(p,'SYS 130 DIA 85');resolve({data:{text:'SYS 190 DIA 100'}});await old;
 assert.equal(input(p,'sistolica').value,'130');cancel(p);delete window.Tesseract;
 // Token and route are distinct; not transmitted in query string.
 let a=openQR(pqr,'pressure');assert.equal(a.url.searchParams.get('tipo'),'pressione');assert.equal(a.url.searchParams.get('token'),null);
 assert.equal((await receive(a.peer,{...a.packet,kind:'spirometria'})).ok,false);
 assert.equal((await receive(a.peer,{...a.packet,token:'incorrect'})).ok,false);
 elem('codice_fiscale','DIFFERENT_TEST_CF');assert.equal((await receive(a.peer,a.packet)).ok,false);pQR.children[3].click();elem('codice_fiscale','');
 let b=openQR(sqr,'spirometry');assert.equal(b.url.searchParams.get('tipo'),'spirometria');assert.notEqual(b.packet.token,a.packet.token);
 sQR.children[3].click();assert.equal((await receive(b.peer,b.packet)).ok,false);
 let c=openQR(pqr,'pressure2');assert.equal((await receive(c.peer,c.packet)).ok,true);assert(p.open);assert.equal((await receive(c.peer,c.packet)).ok,false);
 parse(p,'SYS 130 DIA 85');elem('nome','FANTASMA 2');document.dispatchEvent({type:'lumen:cartella-applied'});assert(!p.open);assert.equal(snapshot(),before);
 pbtn.click();parse(p,'SYS 130 DIA 85');elem('nome','FANTASMA 3');confirm(p);assert.equal(snapshot(),before);
 elem('nome','FANTASMA 2');nodes.get('pas').readOnly=true;pbtn.click();parse(p,'SYS 130 DIA 85');confirm(p);assert(p.open);assert.equal(snapshot(),before);nodes.get('pas').readOnly=false;cancel(p);
 pbtn.click();parse(p,'SYS 130 DIA 85');confirm(p);assert.equal(elem('pas'),'130');assert.equal(elem('pad'),'85');
 console.log('PASS: due cartelle fantasma, QR separati, token monouso, identità, conferma atomica, rifiuto campi parziali/errati, PEF, annullamento, foto invalida, OCR tardivo, campi protetti');
})().catch(e=>{console.error(e);process.exitCode=1;});
