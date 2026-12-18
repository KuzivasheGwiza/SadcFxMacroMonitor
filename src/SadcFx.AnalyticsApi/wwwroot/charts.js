export const num = (value, digits = 6) => value == null ? '—' : value.toFixed(digits);
export const date = (d, year = true) => d ? new Date(d.slice(0,10)+'T12:00:00Z').toLocaleDateString('en-GB',
    { day:'numeric', month:'short', year:year?'numeric':undefined, timeZone:'UTC' }) : '—';
export const regime = v => v == null ? ['Unavailable','gray'] : v>20 ? ['Extreme risk','red'] : v>=14 ? ['High volatility','orange'] : v>=8 ? ['Moderate','amber'] : ['Low / pegged','green'];

export function spark(data, code) {
    const values = data.slice(-38).map(row=>row.spotRate);
    const min=Math.min(...values), range=Math.max(...values)-min;
    const line = values.map((v,i)=>[i*100/Math.max(1,values.length-1),range?32-29*(v-min)/range:18].join(',')).join(' ');
    return `<svg class="spark" viewBox="0 0 100 38" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="s${code}" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".16"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
      <polygon points="0,38 ${line} 100,38" fill="url(#s${code})"/>
      <polyline points="${line}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}

export function drawChart(el, data, avg, bands) {
    if(!data.length){ el.textContent='No rates for this date range.'; return; }
    const width=el.clientWidth, height=el.clientHeight, left=5, right=width<440?72:81, bottom=35, top=14;
    const plot=width-left-right;
    const points=data.flatMap(d=>[d.spotRate,avg?d.rolling30DayAvg:null,...(bands?[d.bollingerLower20d,d.bollingerUpper20d]:[])]).filter(v=>v!=null);
    let lo=Math.min(...points), hi=Math.max(...points);
    const margin=(hi-lo)*.12 || .001;
    lo-=margin; hi+=margin;
    const x=i=>left+plot*i/Math.max(1,data.length-1);
    const y=v=>top+(hi-v)*(height-bottom-top)/(hi-lo);
    const path=key=>data.map((d,i)=>x(i)+','+y(d[key]??d.spotRate));
    const last=data.length-1;
    let grid='';
    const levels=height>295?5:4;
    for(let i=0;i<=levels;i++){
        const v=hi-i*(hi-lo)/levels;
        const covered=Math.abs(y(v)-y(data[last].spotRate))<25;
        grid+=`<path d="M${left} ${y(v)}H${width-right}" class="gridline"/>${covered?'':`<text x="${width-2}" y="${y(v)+4}" text-anchor="end">${num(v,hi-lo<.01?5:4)}</text>`}`;
    }
    const ticks=Math.min(Math.floor(plot/91)+1,9,data.length);
    for(let i=0;i<ticks;i++){
        const k=Math.round(i*last/Math.max(1,ticks-1));
        grid+=`<path d="M${x(k)} ${top}V${height-bottom}" class="gridline vertical"/><text x="${x(k)}" y="${height-5}" text-anchor="${!i?'start':i===ticks-1?'end':'middle'}">${date(data[k].observationDate,false)}</text>`;
    }
    const line=(key,color,attr='')=>`<polyline points="${path(key).join(' ')}" stroke="${color}" stroke-width="2" stroke-linejoin="round" fill="none" ${attr}/>`;
    el.innerHTML=`<svg width="100%" height="100%" role="img" aria-label="Daily spot rates from ${date(data[0].observationDate)} to ${date(data[last].observationDate)}">
       <defs><linearGradient id="areaFill" x2="0" y2="1"><stop stop-color="#9075ff" stop-opacity=".42"/><stop offset="1" stop-color="#9075ff" stop-opacity=".01"/></linearGradient></defs>
       ${grid}
       ${bands?`<polygon points="${[...path('bollingerUpper20d'),...path('bollingerLower20d').reverse()].join(' ')}" fill="#9aaac7" opacity=".14"/>
          ${['bollingerUpper20d','bollingerLower20d'].map(k=>line(k,'#799ac4','stroke-dasharray="3 4" style="stroke-width:1.2"')).join('')}`:''}
       <polygon points="${left},${height-bottom} ${path('spotRate').join(' ')} ${x(last)},${height-bottom}" fill="url(#areaFill)"/>
       ${avg?line('rolling30DayAvg','#43d6d1','stroke-dasharray="6 5"'):''}
       ${line('spotRate','#a790ff','style="stroke-width:2.4"')}
       <g class="last-price" transform="translate(0 ${y(data[last].spotRate)})">
         <path d="M${left} 0H${width-right}" stroke="#a18bff" stroke-dasharray="4 5" opacity=".57"/>
         <rect x="${width-right+7}" y="-12" width="${right-7}" height="24" rx="5" fill="#9478ff"/>
         <text x="${width-(right-7)/2}" y="4" text-anchor="middle">${num(data[last].spotRate)}</text>
       </g>
       <g class="marker"><path stroke="#aaaeca" stroke-dasharray="4 4" opacity="0" d="M0 ${top}V${height-bottom}"/>
       <circle r="8" fill="#9a7fff" opacity=".32"/><circle r="4.6" stroke="#e4dcff" stroke-width="1.6" fill="#a790ff"/></g>
    </svg><div class="tip" hidden></div>`;
    const marker=el.querySelector('.marker'), tip=el.querySelector('.tip');
    let index=last;
    function show(i,active){
        index=Math.max(0,Math.min(last,i));
        const d=data[index], px=x(index);
        marker.setAttribute('transform',`translate(${px} 0)`);
        marker.firstElementChild.setAttribute('opacity',active?'1':'0');
        marker.querySelectorAll('circle').forEach(c=>c.setAttribute('cy',y(d.spotRate)));
        tip.hidden=!active;
        if(!active)return;
        tip.style.left=Math.max(0,px>width-202?px-188:px+12)+'px';
        tip.innerHTML=`<strong>${date(d.observationDate)}</strong><div>Spot <b>${num(d.spotRate)}</b></div>
          ${avg?`<div>30D avg <b>${num(d.rolling30DayAvg)}</b></div>`:''}
          ${bands?`<div>Upper <b>${num(d.bollingerUpper20d)}</b></div><div>Lower <b>${num(d.bollingerLower20d)}</b></div>`:''}`;
    }
    show(last,false);
    el.onpointerdown=el.onpointermove=e=>show(Math.round((e.clientX-el.getBoundingClientRect().left-left)*last/plot),true);
    el.onpointerleave=el.onblur=()=>show(last,false);
    el.onkeydown=e=>{
        if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();show(index+(e.key==='ArrowLeft'?-1:1),true);}
        if(e.key==='Escape')show(last,false);
    };
}
