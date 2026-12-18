import {date,num} from './charts.js?v=2';
import {icon,flag} from './graphics.js?v=2';
const names = {FRANKFURTER_FX:'Frankfurter · USD and EUR',FRANKFURTER_SADC:'Frankfurter · SADC',EXCHANGERATE_SADC:'ExchangeRate API',WORLDBANK_MACRO:'World Bank'};
const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

export function healthPage(items){
  const totals=[['Successful feeds',items.filter(i=>i.status==='Succeeded').length+' / '+items.length],
    ['Rows processed',items.reduce((n,i)=>n+i.rowsProcessed,0).toLocaleString('en-US')],
    ['Quarantined · 24h',items.reduce((n,i)=>n+i.recentQuarantineCount,0)]];
  return `<div class="three">${totals.map(([label,n])=>`<div class="card panel"><span class="meta">${label}</span><div class="big">${n}</div></div>`).join('')}</div>
  <section class="card table"><div class="heading"><h2>Ingestion pipelines</h2><span class="meta">Every 6 hours</span></div>
  <div class="scroller"><table><thead><tr><th>Pipeline</th><th>Status</th><th>Last run (UTC)</th><th>Watermark</th><th>Rows</th><th>Rejected · 24h</th></tr></thead>
  <tbody>${items.map(i=>`<tr><td>${esc(names[i.pipelineName]??i.pipelineName)}</td>
    <td><span class="pill ${({Succeeded:'green',Failed:'red',Quarantined:'orange',Running:'amber'}[i.status]??'gray')}">${esc(i.status)}</span></td>
    <td>${i.lastRunUtc?date(i.lastRunUtc)+' · '+i.lastRunUtc.slice(11,16):'—'}</td>
    <td>${date(i.lastIngestedDate)}</td><td>${i.rowsProcessed}</td><td>${i.recentQuarantineCount}</td></tr>`).join('')}</tbody></table></div></section>
    <section class="card panel"><h2>Feed coverage</h2><p>Frankfurter supplies historical reference rates. The optional ExchangeRate API supplies additional daily snapshots when a key is configured. Skipped feeds retain their previous watermark.</p>
    <p>World Bank data is annual. The macro watermark records when the series were ingested, not the reporting year.</p></section>`;
}
const currencies={ZAF:'ZAR',ZWE:'ZWL',NAM:'NAD',ZMB:'ZMW',BWA:'BWP'};
const measures=[['CPI inflation','cpiInflationPct','cpiYear'],['GDP growth','gdpGrowthPct','gdpYear'],['Trade / GDP','tradeToGdpPct','tradeYear']];
export function macroPage(items){
  return `<div class="three">${measures.map(([label,key])=>{
    const max=Math.max(1,...items.map(i=>Math.abs(i[key])));
    return `<section class="card panel"><h2>${label}</h2>${items.toSorted((a,b)=>b[key]-a[key]).map(i=>
      `<div class="bar"><span>${esc(i.iso3Code)}</span><div><i style="width:${Math.abs(i[key]??0)*100/max}%;background:${i[key]<0?'#ff7388':'#a08aff'}"></i></div>
       <b>${i[key]!=null?num(i[key],1)+'%':'—'}</b></div>`).join('')}</section>`;
  }).join('')}</div>
  <section class="card table"><div class="heading"><h2>Country comparison</h2></div><div class="scroller"><table>
  <thead><tr><th>Economy</th>${measures.map(([l])=>`<th>${l}</th>`).join('')}</tr></thead><tbody>
  ${items.map(i=>`<tr><td><span class="pair">${flag(currencies[i.iso3Code])}${esc(i.countryName)}</span></td>
    ${measures.map(([,k,y])=>`<td>${i[k]!=null?num(i[k],2)+'% <small>'+i[y]+'</small>':'—'}</td>`).join('')}</tr>`).join('')}
  </tbody></table></div></section><p>Source: World Bank · Latest available year per indicator. Bar length represents magnitude within each indicator; negative values are red.</p>`;
}

let exposure=10, cover=2;
export function hedgePage(selector){
  return `<div class="columns"><section class="card panel"><div class="heading"><h2>Invoice terms</h2>${selector}</div>
    <label class="input">Invoice exposure (ZAR millions)<input id="exposure" type="number" value="${exposure}" min="0" max="1000" step="any" required></label>
    <label class="input">Forward cover cost (%)<input id="cover" type="number" value="${cover}" min="0" max="20" step="any" required></label>
    <p>Assumes full forward cover on an invoice priced 30 calendar days before the latest observation. Uses the last available rate on or before that date.</p>
    </section><section class="card panel" id="settlement" aria-live="polite"></section></div>`;
}
export function wireHedge(rows,code,onChange){
  const latest=rows.at(-1);
  const prior=latest&&rows.findLast(r=>Date.parse(r.observationDate.slice(0,10))<=Date.parse(latest.observationDate.slice(0,10))-30*86400000);
  const amount=document.getElementById('exposure'), cost=document.getElementById('cover'), el=document.getElementById('settlement');
  const money=n=>new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR'}).format(n);
  function recalc(){
    onChange([]);
    if(!prior){el.textContent='At least 30 days of rate history are required.';return;}
    if(!amount.validity.valid||!cost.validity.valid){el.textContent='Enter an exposure of 0–1,000 million and cover cost of 0–20%.';return;}
    exposure=amount.valueAsNumber; cover=cost.valueAsNumber;
    const principal=exposure*1e6, unhedged=principal*prior.spotRate/latest.spotRate, hedged=principal*(1+cover/100), net=unhedged-hedged;
    el.innerHTML=`<h2>Net hedging ${net<0?'loss':'gain'}</h2><div class="big ${net<0?'negative':'positive'}">${money(net)}</div>
      <dl><div><dt>${date(prior.observationDate)} spot</dt><dd>${num(prior.spotRate)}</dd></div>
      <div><dt>${date(latest.observationDate)} spot</dt><dd>${num(latest.spotRate)}</dd></div>
      <div><dt>Unhedged liability</dt><dd>${money(unhedged)}</dd></div>
      <div><dt>Hedged settlement</dt><dd>${money(hedged)}</dd></div></dl>
      <p>The invoice fixes ${code} ${(principal*prior.spotRate).toLocaleString('en-US',{maximumFractionDigits:2})}. A positive result means forward cover would have cost less.</p>`;
    onChange([{pair:'ZAR/'+code,priorDate:prior.observationDate,latestDate:latest.observationDate,exposureZar:principal,coverPct:cover,unhedgedZar:unhedged,hedgedZar:hedged,netZar:net}]);
  }
  amount.oninput=cost.oninput=recalc;recalc();
}
export function guide(){
  return `<div class="heading"><h2 id="dialog-title">Methodology</h2><button data-action="close" class="icon" aria-label="Close">${icon('close')}</button></div>
    <h4>Exchange rates</h4><p>Each spot is the amount of quote currency for one rand. A positive change means the rand strengthened since the previous observation. The overview date is the newest observation across pairs. Different markets may report on different dates.</p>
    <h4>Chart and risk</h4><p>Select a pair to update the chart and risk scale. The 30-day average uses the last 30 observations. Bollinger bands show the 20-observation average plus or minus two sample standard deviations.</p>
    <p>Annualized volatility is the sample standard deviation of the last 30 daily returns multiplied by √252. Below 8% is low, 8% to below 14% moderate, 14% to 20% high and above 20% extreme.</p>
    <h4>Sources</h4><p>Frankfurter reference rates, optional ExchangeRate API snapshots and World Bank annual indicators. The worker checks every six hours. Refresh reads the latest warehouse data.</p>`;
}
