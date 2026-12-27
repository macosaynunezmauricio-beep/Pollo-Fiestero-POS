'use strict';
const Receipts=((model)=>{
  const address='Calle 59 entre 14 y 16, Colonia Esperanza';
  const city='Mérida, Yucatán';
  const folio=t=>String(t.id).padStart(4,'0');
  function dateTime(t){
    return new Intl.DateTimeFormat('es-MX',{dateStyle:'long',timeStyle:'short',timeZone:'America/Merida'}).format(new Date(t.time));
  }
  function paymentStamp(t){
    return model.paymentTimeKnown(t)?dateTime(t):'Cobrado el '+model.saleDay(t)+' · Hora de cobro no registrada';
  }
  const itemNote=p=>`${p.qty} × ${money(p.price)}${Model.isBulk(p.id)?' · '+p.grams+' g por porción':''}`;
  function lines(t){
    const rows=[['El Pollo Fiestero','','brand'],[address], [city],
      [`Recibo de venta · Folio ${folio(t)}`,'','heading'],[paymentStamp(t)],['','','rule']];
    for(const p of t.items)rows.push([p.name,money(p.price*p.qty),'bold'],[itemNote(p),'','small']);
    if(t.delivery&&t.delivery.type==='delivery'&&t.delivery.fee)rows.push([`Envío a domicilio — ${t.delivery.colonia||'Otra colonia'}`,money(t.delivery.fee),'bold']);
    rows.push(['','','rule'],['Total MXN',money(t.total),'heading']);
    for(const [i,p] of model.payments(t).entries()){
      rows.push(t.extraPayments?[(i?'Extra':'Inicial')+' · '+p.method,money(p.amount)]:['Forma de pago',p.method]);
      if(p.method==='Efectivo')rows.push(['Recibido',money(p.received)],['Cambio',money(p.change)]);
    }
    rows.push(['Recibo sin valor fiscal','','footer']);
    return rows;
  }
  const kitchenClock=new Intl.DateTimeFormat('es-MX',{hour:'2-digit',minute:'2-digit',timeZone:'America/Merida'});
  function comandaLines(t){
    const rows=[[`Comanda · Folio ${folio(t)}`,'','heading'],
      ['Hora: '+kitchenClock.format(new Date(t.time))],['','','rule']];
    for(const p of t.items){
      const weight=model.isBulk(p.id)&&Number.isFinite(p.grams)?` · ${p.grams} g por porción`:'';
      rows.push([`${p.qty} × ${p.name}${weight}`,'','bold']);
      if(model.inHand(p))rows.push([model.inHand(p)+' en mano · no volver a surtir','','small']);
    }
    const note=model.kitchenNote(t.kitchenNote);
    if(note)rows.push(['','','rule'],['Nota de cocina','','bold'],[note,'','small']);
    return rows;
  }
  const sizes={brand:26,heading:17,bold:13,small:11,footer:11,rule:0,normal:13};
  const heights={brand:40,heading:32,bold:22,small:23,footer:34,rule:16,normal:23};
  const heavy=t=>['brand','heading','bold'].includes(t);
  async function png(t){
    const rows=lines(t),width=440;
    const height=rows.reduce((h,r)=>h+heights[r[2]||'normal'],36);
    const scale=Math.min(2,16000/height);
    if(scale<0.75)throw new Error('Para este recibo largo, usa Descargar PDF.');
    const canvas=document.createElement('canvas');
    canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale);
    const ctx=canvas.getContext('2d');
    ctx.scale(scale,scale);
    ctx.fillStyle='#fffdf7';ctx.fillRect(0,0,width,height);
    let y=20;
    for(const [left,right,kind='normal'] of rows){
      const h=heights[kind];
      ctx.fillStyle=kind==='brand'||kind==='heading'?'#943c24':'#342b24';
      if(kind==='rule'){ctx.fillStyle='#d5c9b5';ctx.fillRect(18,y+7,width-36,1);}
      else{
        ctx.font=`${heavy(kind)?'bold ':''}${sizes[kind]}px ${kind==='brand'?'Georgia, serif':'sans-serif'}`;
        ctx.textAlign='left';const available=width-36-(right?ctx.measureText(right).width+16:0);
        ctx.fillText(left,18,y+sizes[kind]+4,available);
        if(right){ctx.textAlign='right';ctx.fillText(right,width-18,y+sizes[kind]+4);}
      }
      y+=h;
    }
    return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('No se pudo generar la imagen.')),'image/png'));
  }
  async function pdfRows(t,rows,title,kitchen=false){
    const {PDFDocument,StandardFonts,rgb}=PDFLib;
    const document=await PDFDocument.create();
    document.setTitle(title);
    const regular=await document.embedFont(StandardFonts.Helvetica);
    const bold=await document.embedFont(StandardFonts.HelveticaBold);
    const width=440,height=650,margin=22;
    let page=document.addPage([width,height]),y=height-margin;
    // Standard Android PDF fonts cover Spanish text but not every Unicode
    // character. Replace only unsupported glyphs so arbitrary notes export.
    const kitchenText=(value,font)=>[...value.replace(/[\s\p{Cc}]+/gu,' ')].map(ch=>{
      try{font.encodeText(ch);return ch;}catch{return '?';}
    }).join('');
    let rendered=rows;
    if(kitchen){
      rendered=rows.flatMap(([left,right,kind='normal'])=>{
        const font=heavy(kind)?bold:regular,size=sizes[kind]||13;
        let line='';
        const fragments=[];
        for(const ch of kitchenText(left,font)){
          if(line&&font.widthOfTextAtSize(line+ch,size)>width-2*margin){
            let split=line.lastIndexOf(' ');
            if(split<1)split=line.length;
            fragments.push([line.slice(0,split),'',kind]);
            line=(line.slice(split)+ch).trimStart();
          }else line+=ch;
        }
        return [...fragments,[line,right,kind]];
      });
    }
    for(const [left,right,kind='normal'] of rendered){
      const h=heights[kind];
      if(y-h-(kind==='bold'?heights.small:0)<margin){
        page=document.addPage([width,height]);y=height-margin;
        page.drawText(kitchen?`Comanda · Folio ${folio(t)}`:`El Pollo Fiestero · Folio ${folio(t)}`,{x:margin,y:y-14,font:bold,size:13});y-=32;
      }
      if(kind==='rule'){
        page.drawLine({start:{x:margin,y:y-7},end:{x:width-margin,y:y-7},color:rgb(.8,.77,.72),thickness:1});
      }else{
        const font=heavy(kind)?bold:regular,size=sizes[kind];
        const clean=s=>s.replace(/[\u202f\u00a0]/g,' ').replace(/\u2212/g,'-');
        const rhs=clean(right||''),lhs=clean(left),rightW=font.widthOfTextAtSize(rhs,size);
        const maxW=width-2*margin-(rhs?rightW+14:0);
        const leftSize=Math.min(size,size*maxW/Math.max(1,font.widthOfTextAtSize(lhs,size)));
        page.drawText(lhs,{x:margin,y:y-size-3,font,size:leftSize,color:kind==='brand'?rgb(.58,.23,.14):rgb(.2,.16,.13)});
        if(rhs)page.drawText(rhs,{x:width-margin-rightW,y:y-size-3,font,size});
      }
      y-=h;
    }
    return new Blob([await document.save()],{type:'application/pdf'});
  }
  const pdf=t=>pdfRows(t,lines(t),'El Pollo Fiestero · Recibo '+folio(t));
  const comanda=t=>pdfRows(t,comandaLines(t),'Comanda · Folio '+folio(t),true);
  return {address,city,folio,dateTime,paymentStamp,itemNote,png,pdf,comanda,comandaLines};
})(typeof module==='undefined'?Model:require('./model.js'));
if(typeof module!=='undefined')module.exports=Receipts;
async function outputFile(blob,name,share=false){
  if(window.Archivos){
    if(!Archivos.begin(name))throw new Error('Termina la descarga anterior y vuelve a intentar.');
    try{
      const chunkSize=48*1024;
      for(let i=0;i<blob.size;i+=chunkSize){
        const buffer=new Uint8Array(await blob.slice(i,i+chunkSize).arrayBuffer());
        if(!Archivos.append(btoa(String.fromCharCode(...buffer))))throw new Error('No se pudo preparar el archivo.');
      }
      if(!Archivos.finish(share))throw new Error('No se pudo abrir el archivo.');
    }catch(error){Archivos.cancel();throw error;}
    return;
  }
  const file=new File([blob],name,{type:blob.type});
  if(share&&navigator.canShare?.({files:[file]})){
    try{await navigator.share({files:[file]});}catch(e){if(e.name!=='AbortError')throw e;}return;
  }
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
