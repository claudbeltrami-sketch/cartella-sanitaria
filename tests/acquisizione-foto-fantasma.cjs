const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
const start=html.lastIndexOf('<script src="acquisizione-foto-preprocess.js"></script>');
assert(start>=0);
const scriptStart=html.indexOf('<script>',start)+8;
const script=html.slice(scriptStart,html.indexOf('</script>',scriptStart));
const values=require('../acquisizione-foto-valori.js');
const nodes=new Map(),events=[];
function node(tag='input'){
 return {tagName:tag,value:'',style:{},children:[],files:[],open:false,disabled:false,
  append(...xs){this.children.push(...xs)},after(x){this.afterNode=x},
  setAttribute(){},addEventListener(){},closest(){return this},dispatchEvent(e){events.push(e.type)},
  showModal(){this.open=true},close(){this.open=false},click(){this.onclick?.()}};
}
for(const id of ['pas','pad','polso','spirometria_fvc','spirometria_fvc_percentuale','spirometria_fev1','spirometria_fev1_percentuale','spirometria_pef','spirometria_pef_percentuale'])nodes.set(id,node());
const dialogs=[];
const document={getElementById:id=>nodes.get(id),createElement:node,body:{append(x){dialogs.push(x)}}};
const ctx={document,window:{LumenPhotoValues:values},Event:class{constructor(type){this.type=type}},alert:()=>{throw Error('Unexpected alert')},console};
vm.runInNewContext(script,ctx);
assert.equal(dialogs.length,4);
const fields=['pas','pad','polso','spirometria_fvc','spirometria_fvc_percentuale','spirometria_fev1','spirometria_fev1_percentuale','spirometria_pef','spirometria_pef_percentuale'];
const test=(dialog,ocrText,expected)=>{
 const [, , , ,ocr,read,grid,confirm,cancel]=dialog.children;
 const before=Object.fromEntries(fields.map(id=>[id,nodes.get(id).value]));
 dialog.showModal();ocr.value=ocrText;read.click();
 assert(fields.every(id=>nodes.get(id).value===before[id]),'Values changed before confirmation');
 cancel.click();assert(!dialog.open);
 assert(fields.every(id=>nodes.get(id).value===before[id]),'Cancel changed clinical fields');
 dialog.showModal();ocr.value=ocrText;read.click();confirm.click();
 assert(!dialog.open);
 for(const [id,value] of Object.entries(expected))assert.equal(nodes.get(id).value,String(value),id);
};
test(dialogs[1],'SYS 120\nDIA 80\nPUL 65',{pas:120,pad:80,polso:65});
assert(events.includes('input')&&events.includes('change'));
test(dialogs[3],'FVC 3,50 95%\nFEV1 2,80 91%\nPEF 420',{spirometria_fvc:3.5,spirometria_fvc_percentuale:95,spirometria_fev1:2.8,spirometria_fev1_percentuale:91,spirometria_pef:420});
console.log('Simulated phantom-form confirmation/cancellation passed');
