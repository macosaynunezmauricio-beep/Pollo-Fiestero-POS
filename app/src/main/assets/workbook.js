'use strict';
const Workbook=(()=>{
  const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const office='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const pkg='http://schemas.openxmlformats.org/package/2006/relationships';
  const mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const escape=value=>String(value).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const dayNumber=day=>Date.parse(day+'T00:00:00Z')/86400000+25569;
  const localTime=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Merida',hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const clockNumber=time=>localTime.format(new Date(time)).split(':').map(Number).reduce((a,v)=>a*60+v,0)/86400;
  const amounts=['Pollos (equivalentes)','Pollo (MXN)','Poc-chuc (kg)','Poc-chuc (MXN)','Complementos (unidades)','Complementos (MXN)'];
  const baseSheets=[
    {name:'Resumen diario',columns:['Fecha','Ventas',...amounts,'Efectivo (MXN)','Tarjeta (MXN)','Transferencia (MXN)','Total (MXN)','Envíos (pedidos)','Envíos (MXN)']},
    {name:'Ventas',columns:['Fecha','Hora','Folio','Forma de pago',...amounts,'Total (MXN)','Envío (MXN)']},
    {name:'Detalle por producto',columns:['Fecha','Hora','Folio','Forma de pago','Categoría','Producto','Cantidad vendida','Pollos (equivalentes)','Poc-chuc (kg)','Complementos (unidades)','Precio unitario (MXN)','Importe (MXN)','Tortillas (kg)']},
    {name:'Bitácora',columns:['Fecha','Hora','Folio','Movimiento','Motivo','Antes','Después','Devolución registrada (MXN)']},
    {name:'Pedidos por origen',columns:['Fecha de pedido','Hora','Folio','Estado actual','Estado de pago','Importe del pedido (MXN)','Fecha de cobro','Fecha de entrega','Fecha de anulación']}
  ];
  function sheetRows(sales){
    const days=new Map(),tickets=[],detail=[];
    for(const sale of sales){
      const date=dayNumber(sale.day),time=Model.paymentTimeKnown(sale)?clockNumber(sale.time):'';
      const key=sale.notebook?[date,'','','Libreta']:[date,time,sale.id,sale.extraPayments?Model.methods.filter(m=>Model.paidBy(sale,m)).map(m=>m+' $'+(Model.paidBy(sale,m)/100).toFixed(2)).join(' + '):sale.method];
      const values=[0,0,0,0,0,0];
      for(const item of sale.items){
        const amount=item.price*item.qty;
        const units=[item.quarters*item.qty,item.grams*item.qty,item.group===2?item.qty:0];
        values[2*item.group]+=units[item.group];
        values[2*item.group+1]+=amount;
        detail.push([...key,Model.groups[item.group],item.name,item.qty,units[0]/4,item.group===1?units[1]/1000:0,units[2],item.price/100,amount/100,item.id.startsWith('granelt-')?units[1]/1000:0]);
      }
      const convert=v=>[v[0]/4,v[1]/100,v[2]/1000,v[3]/100,v[4],v[5]/100];
      // El envío va en su propia columna: entra en el total cobrado pero no
      // se mezcla con el detalle por producto; es lo del repartidor.
      const fee=Model.feeOf(sale.delivery);
      if(!sale.notebook)tickets.push([...key,...convert(values),sale.total/100,fee/100]);
      if(!days.has(date))days.set(date,{count:0,values:[0,0,0,0,0,0],payments:[0,0,0],total:0,deliveryCount:0,deliveryTotal:0});
      const day=days.get(date);
      if(!sale.notebook)day.count++;
      values.forEach((v,i)=>{day.values[i]+=v;});
      Model.methods.forEach((m,i)=>{day.payments[i]+=Model.paidBy(sale,m);});
      if(sale.notebook)day.deliveryTotal+=sale.fees;
      day.total+=sale.total;
      if(fee){day.deliveryCount++;day.deliveryTotal+=fee;}
    }
    const summary=Array.from(days).sort(([a],[b])=>a-b).map(([date,d])=>
      [date,d.count,d.values[0]/4,d.values[1]/100,d.values[2]/1000,d.values[3]/100,d.values[4],d.values[5]/100,...d.payments.map(v=>v/100),d.total/100,d.deliveryCount,d.deliveryTotal/100]);
    return [summary,tickets,detail];
  }
  function worksheet(columns,rows){
    const letters=columns.map((_,i)=>String.fromCharCode(65+i));
    const styles=columns.map(name=>name.startsWith('Fecha')?2:name==='Hora'?3:name.endsWith('(MXN)')?4:0);
    function row(values,i){
      return `<row r="${i}">${values.map((v,j)=>{
        const ref=letters[j]+i;
        return typeof v==='number'?`<c r="${ref}" s="${styles[j]}"><v>${v}</v></c>`:
          `<c r="${ref}" s="${i===1?1:0}" t="inlineStr"><is><t>${escape(v)}</t></is></c>`;
      }).join('')}</row>`;
    }
    const cols=columns.map((name,i)=>`<col min="${i+1}" max="${i+1}" width="${name==='Producto'?32:Math.max(name.length+3,13)}" customWidth="1"/>`).join('');
    return `<worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${row(columns,1)}${rows.map((r,i)=>row(r,i+2)).join('')}</sheetData><autoFilter ref="A1:${letters.at(-1)}${rows.length+1}"/></worksheet>`;
  }
  function styles(){
    return `<styleSheet xmlns="${ns}"><numFmts count="3"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/><numFmt numFmtId="165" formatCode="hh:mm:ss"/><numFmt numFmtId="166" formatCode="&quot;$&quot;#,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF82361F"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>${[164,165,166].map(n=>`<xf numFmtId="${n}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  }
  async function create(sales,audit=[],placed=[]){
    const zip=new JSZip(),rows=sheetRows(sales),sheets=baseSheets.slice();
    rows.push(audit.slice().sort((a,b)=>a.time.localeCompare(b.time)).map(e=>[
      dayNumber(Model.businessDay(new Date(e.time))),clockNumber(e.time),e.id,eventNames[e.kind],e.reason,
      describeSnapshot(e.before)+(e.before?.paidDay?' · Fecha de cobro '+e.before.paidDay:''),describeSnapshot(e.after)+(e.after?.paidDay?' · Fecha de cobro '+e.after.paidDay:''),
      e.kind==='void'&&Model.methods.includes(e.before?.method)?e.before.total/100:0
    ]));
    const dateCell=d=>d?dayNumber(d):'';
    rows.push(placed.map(t=>{
      const d=Model.orderDates(t);
      const payment=Model.stage(t)==='void'?(d.paid?'Devuelto o revertido':'Sin cobro'):(d.paid?'Cobrado':'Por cobrar');
      return [dateCell(d.placed),clockNumber(t.time),t.id,Model.orderStages[Model.stage(t)],payment,t.total/100,
        dateCell(d.paid),dateCell(d.delivered),dateCell(d.voided)];
    }));
    const books=sales.filter(t=>t.notebook);
    if(books.length){
      sheets[0]={...sheets[0],columns:sheets[0].columns.map((v,i)=>i===1?'Folios cobrados':i===12?'Envíos con folio':v)};
      sheets.push({name:'Libreta',columns:['Fecha','Versión','Efectivo (MXN)','Tarjeta (MXN)','Transferencia (MXN)','Envíos (MXN)','Total (MXN)']});
      rows.push(books.map(t=>[dayNumber(t.day),t.revision,...Model.methods.map(m=>t.split[m]/100),t.fees/100,t.total/100]));
    }
    const rel=(id,type,target)=>`<Relationship Id="rId${id}" Type="${office}/${type}" Target="${target}"/>`;
    const relationships=items=>`<Relationships xmlns="${pkg}">${items}</Relationships>`;
    zip.file('_rels/.rels',relationships(rel(1,'officeDocument','xl/workbook.xml')));
    zip.file('xl/workbook.xml',`<workbook xmlns="${ns}" xmlns:r="${office}"><sheets>${sheets.map((s,i)=>`<sheet name="${s.name}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`);
    zip.file('xl/_rels/workbook.xml.rels',relationships(sheets.map((_,i)=>rel(i+1,'worksheet',`worksheets/sheet${i+1}.xml`)).join('')+rel(sheets.length+1,'styles','styles.xml')));
    zip.file('xl/styles.xml',styles());
    sheets.forEach((s,i)=>zip.file(`xl/worksheets/sheet${i+1}.xml`,worksheet(s.columns,rows[i])));
    const override=(path,type)=>`<Override PartName="/xl/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${type}+xml"/>`;
    zip.file('[Content_Types].xml',`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${override('workbook.xml','sheet.main')}${override('styles.xml','styles')}${sheets.map((_,i)=>override(`worksheets/sheet${i+1}.xml`,'worksheet')).join('')}</Types>`);
    return zip.generateAsync({type:'blob',compression:'DEFLATE',mimeType:mime});
  }
  return {create};
})();
