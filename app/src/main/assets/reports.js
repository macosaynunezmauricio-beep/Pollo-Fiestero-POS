'use strict';
const Reports = (() => {
  const dayMs=86400000;
  const iso=date=>date.toISOString().slice(0,10);
  const utc=day=>new Date(day+'T00:00:00Z');
  const dateLabel=(day,options)=>new Intl.DateTimeFormat('es-MX',{timeZone:'UTC',...options}).format(utc(day));
  function period(day,mode){
    const date=utc(day), year=date.getUTCFullYear(), month=date.getUTCMonth();
    let first,last;
    if(mode==='week'){
      first=new Date(date.getTime()-((date.getUTCDay()+6)%7)*dayMs);
      last=new Date(first.getTime()+6*dayMs);
    }else{
      first=new Date(Date.UTC(year,mode==='year'?0:month,1));
      last=new Date(Date.UTC(year,mode==='year'?12:month+1,0));
    }
    return {first:iso(first),last:iso(last),mode};
  }
  function adjacent(range,step){
    const boundary=utc(step<0?range.first:range.last);
    return iso(new Date(boundary.getTime()+step*dayMs));
  }
  function series(range,sales,today){
    const monthly=range.mode==='year';
    const byKey=new Map();
    for(const sale of sales){
      const key=monthly?sale.day.slice(0,7):sale.day;
      byKey.set(key,(byKey.get(key)||0)+sale.total);
    }
    const points=[];
    for(let date=utc(range.first);iso(date)<=range.last;){
      const day=iso(date),key=monthly?day.slice(0,7):day;
      const label=dateLabel(day,monthly?{month:'long',year:'numeric'}:{weekday:'short',day:'numeric',month:'short'});
      const tick=dateLabel(day,monthly?{month:'short'}:range.mode==='week'?{weekday:'short'}:{day:'numeric'}).replace(/\.$/,'');
      points.push({day,label,tick,total:day>today?null:byKey.get(key)||0});
      if(monthly)date.setUTCMonth(date.getUTCMonth()+1);else date.setUTCDate(date.getUTCDate()+1);
    }
    return points;
  }
  function heading(range){
    if(range.mode==='year')return range.first.slice(0,4);
    if(range.mode==='month')return dateLabel(range.first,{month:'long',year:'numeric'});
    const opts={day:'numeric',month:'short',year:'numeric'};
    return dateLabel(range.first,opts)+' – '+dateLabel(range.last,opts);
  }
  function chart(points,formatMoney,mode){
    const W=540,H=206,left=65,right=19,top=14,bottom=35;
    const plotH=H-top-bottom;
    const max=Math.max(100,...points.map(p=>p.total||0));
    const magnitude=10**Math.floor(Math.log10(max/2));
    const ceiling=2*Math.ceil(max/2/magnitude)*magnitude;
    const x=i=>left+(W-left-right)*i/(points.length-1);
    const y=n=>top+plotH*(1-n/ceiling);
    const visible=points.map((p,i)=>({...p,i})).filter(p=>p.total!==null);
    const line=visible.map(p=>`${x(p.i)},${y(p.total)}`).join(' ');
    const step=mode==='month'?5:mode==='year'?2:1;
    const ticks=points.map((p,i)=>i%step===0&&!(mode==='month'&&i>points.length-3)?`<text x="${x(i)}" y="${H-9}" text-anchor="middle">${p.tick}</text>`:'').join('');
    const guides=[0,ceiling/2,ceiling].map(n=>`<line x1="${left}" x2="${W-right}" y1="${y(n)}" y2="${y(n)}"/><text x="${left-8}" y="${y(n)+4}" text-anchor="end">${formatMoney(n)}</text>`).join('');
    return `<svg class="salesChart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Ingresos registrados en pesos mexicanos"><g class="guides">${guides}${ticks}</g><polyline points="${line}"/>${visible.map(p=>`<circle cx="${x(p.i)}" cy="${y(p.total)}" r="3.5"><title>${p.label} · ${formatMoney(p.total)}</title></circle>`).join('')}</svg>`;
  }
  function cashCut(cashSales,opening=0,withdrawals=0,counted=null){
    const amount=n=>Number.isSafeInteger(n)&&n>=0;
    if(![cashSales,opening,withdrawals].every(amount)||(counted!==null&&!amount(counted)))return null;
    const expected=cashSales+opening-withdrawals;
    if(!Number.isSafeInteger(expected)||expected<0)return null;
    return {expected,difference:counted===null?null:counted-expected};
  }
  return {period,adjacent,series,heading,chart,cashCut};
})();
if(typeof module!=='undefined')module.exports=Reports;
