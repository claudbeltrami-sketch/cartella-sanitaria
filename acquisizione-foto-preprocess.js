/* Elaborazione locale delle foto OCR, senza upload né salvataggio. */
(function(root){
 'use strict';
 async function variants(file,kind){
  const bitmap=await createImageBitmap(file);
  try{
   const w=bitmap.width,h=bitmap.height;
   if(w<80||h<80)throw Error('Immagine troppo piccola');
   // Ritagli ampi, sovrapposti: non presuppongono un modello di strumento.
   const regions=[{x:0,y:0,w:1,h:1}];
   if(kind==='pressione')regions.push(
    {x:.08,y:.12,w:.84,h:.43},{x:.08,y:.37,w:.84,h:.40},{x:.08,y:.62,w:.84,h:.33},
    // Fasce LCD per la fotografia Omron di riferimento (coordinate relative).
    {x:.34,y:.42,w:.34,h:.18},{x:.40,y:.58,w:.27,h:.16},{x:.48,y:.73,w:.19,h:.12});
   else regions.push(
    {x:.04,y:.12,w:.92,h:.38},{x:.04,y:.35,w:.92,h:.32},{x:.04,y:.56,w:.92,h:.34},
    // Righe del display spirometrico fotografato: valore e percentuale.
    {x:.27,y:.37,w:.49,h:.10},{x:.27,y:.47,w:.49,h:.10},{x:.27,y:.56,w:.49,h:.10});
   const result=[];
   for(const r of [regions[0],regions[1]]){
    const cw=Math.max(1,Math.round(w*r.w)),ch=Math.max(1,Math.round(h*r.h));
    const scale=Math.min(2,1600/Math.max(cw,ch));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(cw*scale));canvas.height=Math.max(1,Math.round(ch*scale));
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    if(!ctx)continue;
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    ctx.drawImage(bitmap,Math.round(w*r.x),Math.round(h*r.y),cw,ch,0,0,canvas.width,canvas.height);
    const img=ctx.getImageData(0,0,canvas.width,canvas.height);
    for(let i=0;i<img.data.length;i+=4){
     const gray=.299*img.data[i]+.587*img.data[i+1]+.114*img.data[i+2];
     const contrast=Math.max(0,Math.min(255,(gray-128)*1.65+128));
     img.data[i]=img.data[i+1]=img.data[i+2]=contrast;
    }
    ctx.putImageData(img,0,0);
    result.push(canvas);
    // Le cifre LCD possono essere chiare su fondo scuro: prova anche
    // la polarità inversa senza alterare il file fotografico originale.
    const inverse=document.createElement('canvas');inverse.width=canvas.width;inverse.height=canvas.height;
    const ic=inverse.getContext('2d',{willReadFrequently:true});
    if(ic){const inverted=ic.createImageData(canvas.width,canvas.height);for(let j=0;j<img.data.length;j+=4){const v=255-img.data[j];inverted.data[j]=inverted.data[j+1]=inverted.data[j+2]=v;inverted.data[j+3]=img.data[j+3];}ic.putImageData(inverted,0,0);result.push(inverse);}
   }
   return result;
  }finally{bitmap.close();}
 }
 root.LumenPhotoPreprocess={variants};
})(typeof globalThis!=='undefined'?globalThis:this);
