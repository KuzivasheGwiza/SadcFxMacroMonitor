import {icon, pair} from './graphics.js?v=2';
import {num, date, regime, spark, drawChart} from './charts.js?v=2';
import {macroPage, healthPage, hedgePage, wireHedge, guide} from './tools.js?v=2';

const $ = sel=>document.querySelector(sel);
const sections = {
  overview:['Overview','Market overview','ZAR reference rates and volatility.'],
  fx:['FX analytics','FX analytics','Explore historical prices, moving averages and trading ranges.'],
  macro:['Macro indicators','Macro indicators','Latest World Bank observations across five SADC economies.'],
  hedge:['Hedge simulator','Hedge simulator','Compare a forward contract with settling at the latest spot rate.'],
  health:['Pipelines','Pipeline health','Ingestion status and data quality over the last 24 hours.']
};
const codes=['USD','EUR','BWP','ZMW','NAD'];
let page, rates={}, statuses=[], countries=[], current='USD', period=180, avg=true, bands=false;
let watchOrder='default';
let sortBy='', descending=false, search='', online=false, busy=false, snapshot='', exportRows=[];
$('#nav').innerHTML=Object.entries(sections).map(([k,[label]])=>
  `<a href="#${k}">${icon(k)}${label}</a>`).join('');
$('#menu').innerHTML=icon('menu');
$('#refresh').innerHTML=icon('refresh');
$('#help').innerHTML=icon('help');

const notify=msg=>{
  $('#toast').textContent=msg;
  clearTimeout(notify.timer);
  notify.timer=setTimeout(()=>$('#toast').textContent='',3500);
};
async function api(path){
  const response=await fetch('/api/v1/'+path,{cache:'no-store',signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw new Error('API '+response.status);
  return response.json();
}
async function load(manual=false){
  if(busy)return;
  busy=true;
  $('#refresh').classList.add('spin');
  try{
    const history=await api('fx/series');
    rates=Object.fromEntries(codes.map(c=>[c,history[c]??[]]));
    online=true;
    snapshot=Object.values(rates).map(h=>h.at(-1)?.observationDate).filter(Boolean).sort().at(-1);
    $('#connection').className='online';
    $('#connection').textContent='Warehouse online';
    if(!manual)render();
    const [macro,health]=await Promise.allSettled([api('macro/corridors'),api('etl/status')]);
    countries=macro.value??null;
    statuses=health.value??null;
    if(manual)notify('Warehouse data refreshed');
  }catch(err){
    online=false;
    if(snapshot)notify('Refresh failed. Showing the last loaded data.');
  }finally{
    busy=false;
    $('#refresh').classList.remove('spin');
    $('#connection').className=online?'online':'offline';
    $('#connection').textContent=online?'Warehouse online':'Warehouse offline';
    if(manual||!online||page==='health'||page==='macro')render();
    clearTimeout(load.timer);
    if(!snapshot||statuses?.some(s=>s.status==='Running'||s.status==='Pending'))
      load.timer=setTimeout(()=>load(),15000);
  }
}

function change(row){
  const r=row?.dailyReturnPct;
  return r==null?'—':`<span class="change ${r<0?'negative':r>0?'positive':'flat'}">${r>0?'+':''}${num(r*100,2)}%</span>`;
}
const currencies={USD:'US dollar',EUR:'Euro',BWP:'Botswana pula',ZMW:'Zambian kwacha',NAD:'Namibian dollar'};
const periods=[[7,'1W'],[30,'1M'],[90,'3M'],[180,'6M'],[365,'1Y']];

function watchlist(){
  return `<section class="card watch">
    <div class="heading"><h2>Watchlist</h2><span class="count">${codes.length}</span><div class="grow"></div>
      <label class="watch-order">${watchOrder==='daily'?'1D change':watchOrder==='risk'?'Volatility':'Sort by'}${icon('down')}
        <select id="order" aria-label="Sort watchlist">${[['default','Original order'],['daily','1D change'],['risk','Volatility']].map(([k,v])=>
          `<option value="${k}" ${k===watchOrder?'selected':''}>${v}</option>`).join('')}</select>
      </label>
    </div>
    <div class="quotes">${orderedPairs().map(c=>{
      const rows=rates[c], d=rows.at(-1);
      return `<button class="quote ${d?.dailyReturnPct<0?'fall':'rise'}" data-code="${c}" aria-pressed="${c===current}" title="${currencies[c]} · ${date(d?.observationDate)}">
        ${pair(c)}${d?spark(rows,c):'<span></span>'}
        <span class="last"><b>${num(d?.spotRate)}</b>${change(d)}</span>
      </button>`;
    }).join('')}</div></section>`;
}
function orderedPairs(){
  if(watchOrder==='default')return codes;
  const key=watchOrder==='daily'?'dailyReturnPct':'annualizedVolatilityPct';
  return codes.toSorted((a,b)=>(rates[b].at(-1)?.[key]??-Infinity)-(rates[a].at(-1)?.[key]??-Infinity));
}
function selection(){
  return `<label class="select">${pair(current)}${icon('down')}<select aria-label="Currency pair" id="pair">${codes.map(c=>`<option value="${c}" ${c===current?'selected':''}>ZAR/${c}</option>`).join('')}</select></label>`;
}
function periodDetails(rows,rangeLabel){
  if(!rows.length)return '<section class="card panel">No rates for this period.</section>';
  const first=rows[0],last=rows.at(-1);
  const move=last.spotRate/first.spotRate-1;
  const days=rows.slice(1).filter(r=>r.dailyReturnPct!=null);
  const up=days.filter(r=>r.dailyReturnPct>0).length;
  const down=days.filter(r=>r.dailyReturnPct<0).length;
  const width=n=>100*n/Math.max(1,days.length);
  return `<section class="card panel detail">
    <div class="heading"><h2>Period summary</h2><span class="small-code">${rangeLabel}</span></div>
    <dl>
      <div><dt>First spot · ${date(first.observationDate,false)}</dt><dd>${num(first.spotRate)}</dd></div>
      <div><dt>Last spot · ${date(last.observationDate,false)}</dt><dd>${num(last.spotRate)}</dd></div>
      <div><dt>Period change</dt><dd>${rows.length>1?change({dailyReturnPct:move}):'—'}</dd></div>
    </dl>
    <div class="direction"><span class="positive">${up} up</span><span>${days.length-up-down} flat</span><span class="negative">${down} down</span></div>
    <div class="balance"><i style="width:${width(up)}%"></i><i style="width:${width(down)}%"></i></div>
    <div class="bounds"><small>20D Bollinger bands</small>
      <div><span>${num(last.bollingerLower20d)}</span><span>${num(last.bollingerUpper20d)}</span></div>
    </div>
  </section>`;
}
function risk(d){
  const v=d?.annualizedVolatilityPct, [label,color]=regime(v);
  return `<section class="card risk">
    <div class="heading"><h2>Volatility risk</h2><button class="icon" data-action="guide" aria-label="About volatility">${icon('info')}</button>
      <div class="grow"></div><span class="small-code">ZAR/${current}</span></div>
    <div class="risk-value"><strong>${v==null?'—':num(v,2)+'%'}</strong><span class="pill ${color}">${label}</span></div>
    <div class="scale" aria-hidden="true">${v==null?'':`<i style="left:${Math.min(100,v/30*100)}%"></i>`}</div>
    <div class="ends"><span>Low</span><span>Extreme</span></div>
    <small>Annualized from 30 daily returns</small>
  </section>`;
}
function subset(){
  const data=rates[current];
  if(!data.length)return [];
  const minDate=Date.parse(data.at(-1).observationDate.slice(0,10))-(period-1)*86400000;
  return data.filter(r=>Date.parse(r.observationDate.slice(0,10))>=minDate);
}
function chart(){
  const rows=subset(),last=rows.at(-1),values=rows.map(r=>r.spotRate);
  const rangeLabel=periods.find(([n])=>n===period)[1];
  const stats=[[rangeLabel+' high',Math.max(...values)],[rangeLabel+' low',Math.min(...values)],
    ['7D average',last?.rolling7DayAvg],['30D average',last?.rolling30DayAvg]];
  const expanded=document.body.classList.contains('expanded');
  return `<div class="market">
    <section class="card chart-panel" aria-label="Currency history">
      <div class="chart-top">
        <div class="identifier">${selection()}<span class="caption">South African rand / ${currencies[current]}</span></div>
        <div class="range-tools">
          <div class="period">${periods.map(([n,label])=>`<button data-period="${n}" aria-pressed="${period===n}">${label}</button>`).join('')}</div>
          <button class="icon" data-action="expand" aria-label="${expanded?'Close expanded chart':'Expand chart'}">${icon(expanded?'close':'expand')}</button>
        </div>
      </div>
      <div class="price"><strong>${num(last?.spotRate)}</strong>${change(last)}<small>1D</small></div>
      <div class="legend"><span><i></i>Spot rate</span>
        <button aria-pressed="${avg}" data-action="avg" title="Toggle 30-day moving average"><i></i>30D average</button>
        <button aria-pressed="${bands}" data-action="bands" title="Toggle 20-day Bollinger bands"><i></i>Bollinger bands</button>
        <div class="grow"></div><small>${date(last?.observationDate)}</small>
      </div>
      <div class="plot" tabindex="0" aria-label="Use left and right keys to inspect daily rates"></div>
      <dl class="statistics">${stats.map(([name,v])=>`<div><dt>${name}</dt><dd>${num(last?v:null)}</dd></div>`).join('')}</dl>
    </section>
    <div class="rail">${page==='fx'?periodDetails(rows,rangeLabel):watchlist()}${risk(last)}</div>
  </div>`;
}
const observation = c=>{
  const d=rates[c].at(-1);
  const status=!d?'—':d.spotRate>d.bollingerUpper20d?'Above upper':d.spotRate<d.bollingerLower20d?'Below lower':'Within bands';
  return {code:c,...d,status};
};
function table(){
  const labels={code:'Currency pair',spotRate:'Spot rate',dailyReturnPct:'1D change',rolling30DayAvg:'30D average',annualizedVolatilityPct:'Volatility',risk:'Risk regime',status:'Band signal'};
  return `<section class="card table">
    <div class="heading"><h2>Market snapshot</h2><div class="grow"></div><label class="search">${icon('search')}<input type="search" aria-label="Search currency pairs" placeholder="Search pairs" id="search"></label></div>
    <div class="scroller"><table><thead><tr>${Object.entries(labels).map(([k,v])=>`<th>${['risk','status'].includes(k)?v:`<button data-sort="${k}">${v}${icon('sort')}</button>`}</th>`).join('')}</tr></thead><tbody id="rows"></tbody></table></div></section>`;
}
function updateTable(){
  const rows=codes.map(observation).filter(r=>('ZAR/'+r.code).includes(search.toUpperCase()));
  if(sortBy)rows.sort((a,b)=>(descending?-1:1)*(sortBy==='code'?a.code.localeCompare(b.code):(a[sortBy]??-Infinity)-(b[sortBy]??-Infinity)));
  exportRows=rows.map(({code,...row})=>({pair:'ZAR/'+code,...row,risk:regime(row.annualizedVolatilityPct)[0]}));
  $('#rows').innerHTML=rows.map(r=>{
    const [label,color]=regime(r.annualizedVolatilityPct);
    return `<tr><td><button data-view="${r.code}">${pair(r.code)}</button></td><td>${num(r.spotRate)}</td><td>${change(r)}</td>
      <td>${num(r.rolling30DayAvg)}</td><td>${r.annualizedVolatilityPct==null?'—':num(r.annualizedVolatilityPct,2)+'%'}</td>
      <td><span class="pill ${color}">${label}</span></td><td>${r.status}</td></tr>`;

  }).join('')||'<tr><td colspan="7">No pairs match your search.</td></tr>';
}
function historyTable(){
  const rows=subset().reverse();
  exportRows=rows.map(r=>({pair:'ZAR/'+current,...r}));
  return `<section class="card table"><div class="heading"><h2>ZAR/${current} observations</h2><span class="meta">${rows.length} records</span></div>
    <div class="scroller"><table><thead><tr><th>Date</th><th>Spot</th><th>Return</th><th>Lower band</th><th>Upper band</th><th>30D average</th><th>Volatility</th></tr></thead>
    <tbody>${rows.map(r=>`<tr><td>${date(r.observationDate)}</td><td>${num(r.spotRate)}</td><td>${change(r)}</td><td>${num(r.bollingerLower20d)}</td>
      <td>${num(r.bollingerUpper20d)}</td><td>${num(r.rolling30DayAvg)}</td><td>${num(r.annualizedVolatilityPct,2)}%</td></tr>`).join('')}</tbody></table></div></section>`;
}

const resize=new ResizeObserver(()=>{
  if($('.plot'))drawChart($('.plot'),subset(),avg,bands);
});
function render(){
  page=Object.hasOwn(sections,location.hash.slice(1))?location.hash.slice(1):'overview';
  const [,title,description]=sections[page];
  document.title=title+' · SADC FX Monitor';
  document.querySelectorAll('nav a').forEach(a=>{
    const active=a.hash==='#'+page;
    a.classList.toggle('active',active);
    if(active)a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  });
  resize.disconnect();
  const main=$('#main');
  if(!Object.keys(rates).length){
    main.innerHTML=busy?'<p>Loading market data…</p>':'<section class="card panel"><h2>Warehouse unavailable</h2><p>Check that SQL Server and the ETL worker are running.</p><button class="primary" data-action="refresh">Retry connection</button></section>';
    return;
  }
  const fx=page==='fx'||page==='overview';
  let body='';
  if((fx||page==='hedge')&&!snapshot){
    body='<section class="card panel"><h2>Waiting for FX observations</h2><p>Rates will appear after the first successful load.</p><a href="#health">View pipeline status</a></section>';
    exportRows=[];
  }else if(fx){
    body=chart()+(page==='overview'?table():historyTable());
  }else if(page==='health'){
    body=statuses?.length?healthPage(statuses):feedMessage(); exportRows=statuses??[];
  }else if(page==='macro'){
    body=countries?.length?macroPage(countries):feedMessage(); exportRows=countries??[];
  }else body=hedgePage(selection());
  main.innerHTML=`<div class="intro"><div><h1>${title}</h1>${page==='overview'?'':`<p>${description}</p>`}</div>
    <div class="actions">${fx&&snapshot?`<span class="asof" title="Most recent observation">${icon('calendar')}${date(snapshot)}</span>`:''}
      <button data-action="export" class="primary">${icon('export')}Export CSV</button></div></div>${body}`;
  if($('#rows')){
    $('#search').value=search;
    $('#search').oninput=e=>{search=e.target.value;updateTable();};
    updateTable();
  }
  if($('.plot'))resize.observe($('.plot'));
  if($('#order'))$('#order').onchange=e=>{watchOrder=e.target.value;render();};
  if($('#pair'))$('#pair').onchange=e=>{current=e.target.value;render();};
  if(page==='hedge'&&snapshot)wireHedge(rates[current],current,rows=>exportRows=rows);
}
function feedMessage(){
  return busy?'<p>Loading observations…</p>':'<p>Feed unavailable. Refresh to try again.</p>';
}
function download(){
  if(!exportRows.length)return notify('No rows available to export');
  const keys=Object.keys(Object.assign({},...exportRows));
  const quote=v=>'"'+String(v??'').replaceAll('"','""')+'"';
  const csv=[keys,...exportRows.map(r=>keys.map(k=>r[k]))].map(row=>row.map(quote).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));
  const a=document.createElement('a');
  a.href=url; a.download=`sadc-${page}-${snapshot?.slice(0,10)??'export'}.csv`;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b)return;
  const {action,code,period:days,view,sort}=b.dataset;
  if(code){current=code;render();$('.chart-panel').scrollIntoView({block:'nearest'});}
  if(view){current=view;location.hash='fx';}
  if(days){period=Number(days);render();}
  if(sort){
    descending=sort===sortBy?!descending:true;sortBy=sort;
    updateTable();
    document.querySelectorAll('th').forEach(th=>th.removeAttribute('aria-sort'));
    b.closest('th').setAttribute('aria-sort',descending?'descending':'ascending');
  }
  if(action==='menu')setMenu(!document.body.classList.contains('menu-open'));
  if(action==='refresh')load(true);
  if(action==='avg'){avg=!avg;render();}
  if(action==='bands'){bands=!bands;render();}
  if(action==='export')download();
  if(action==='expand'){
    const expanded=document.body.classList.toggle('expanded');
    b.setAttribute('aria-label',expanded?'Close expanded chart':'Expand chart');
    b.innerHTML=icon(expanded?'close':'expand');
  }
  if(action==='guide'){
    $('#dialog').innerHTML=guide();
    $('#dialog').showModal();
  }
  if(action==='close')$('#dialog').close();
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    setMenu(false);
    if(document.body.classList.contains('expanded'))$('[data-action="expand"]')?.click();
  }
});
function setMenu(open){
  document.body.classList.toggle('menu-open',open);
  $('#menu').setAttribute('aria-expanded',String(open));
  $('#menu').innerHTML=icon(open?'close':'menu');
}
$('#nav').onclick=()=>setMenu(false);
$('.brand').onclick=()=>setMenu(false);
window.addEventListener('hashchange',()=>{
  setMenu(false);document.body.classList.remove('expanded');search='';window.scrollTo(0,0);render();
});
load();
