const icons = {
  overview: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  fx: '<path d="M3 3v18h18M6 15l5-6 4 3 6-8"/>',
  macro: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3q-8 9 0 18 8-9 0-18"/>',
  hedge: '<path d="M12 2L3.5 5.5V11Q4 18 12 22Q20 18 20.5 11V5.5ZM8.5 12l2.5 2.5 5-5"/>',
  health: '<path d="M2 12h5l3-9 4 18 3-9h5"/>',
  api: '<path d="M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4 2.85q-1 .4-1 2M12 17h.01"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  watch: '<path d="M4 5h16M4 12h9M4 19h6M19 10l1.6 3.4 3.4.5-2.5 2.5.6 3.6-3.1-1.7-3.2 1.7.6-3.6-2.5-2.5 3.5-.5z"/>',
  activity: '<path d="M2 12h5l3-9 4 18 3-9h5"/>',
  check: '<path d="M5 12l4 4 10-10"/>',
  refresh: '<path d="M20 10a8 8 0 0 0-14-4l-2 3m0-5v5h5m-5 5a8 8 0 0 0 14 4l2-3m0 5v-5h-5"/>',
  export: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  expand: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5"/>',
  search: '<circle cx="10" cy="10" r="7"/><path d="M15 15l6 6"/>',
  sort: '<path d="M8 19V5l-4 4m12-4v14l4-4"/>',
  db: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14a8 3 0 0 0 16 0V5M4 12a8 3 0 0 0 16 0"/>'
};
export const icon = name => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;

const paint = (color, path) => `<path fill="${color}" d="${path}"/>`;
const field = c => paint(c,'M0 0h30v30H0z');
const stars = (n,point) => Array.from({length:n},(_,i)=>`<circle ${point(i)}/>`).join('');
const flags = {
  ZAR: field('#093397')+paint('#df352d','M0 0h30v15H0z')+paint('white','M0 0h4l13 10h13v10H17L4 30H0z')+paint('#00875a','M0 0l16 12h14v6H16L0 30z')+paint('#ffbe28','M0 6l12 9L0 24z')+paint('#101a22','M0 8.5L9 15 0 21.5z'),
  USD: field('white')+Array.from({length:7},(_,i)=>paint('#ce263e',`M0 ${i*4.615}h30v2.31H0z`)).join('')+paint('#243e8e','M0 0h15v16H0z')+stars(20,i=>`cx="${i%4*3.5+2}" cy="${Math.floor(i/4)*3+2}" r=".8" fill="white"`),
  EUR: field('#1544aa')+stars(12,i=>`cx="${15+9*Math.cos(i*Math.PI/6)}" cy="${15+9*Math.sin(i*Math.PI/6)}" r="1.15" fill="#ffda45"`),
  BWP: field('#71bfea')+paint('#fff','M0 10h30v10H0z')+paint('#141b29','M0 11.5h30v7H0z'),
  NAD: field('#08438b')+paint('#009753','M0 30L30 0v30z')+paint('#fff','M0 23L26 0h4v7L4 30H0z')+paint('#d11f3e','M0 25L29 0h1v5L1 30H0z')+'<circle cx="9" cy="9" r="3" fill="#ffcf29"/>',
  ZMW: field('#178344')+paint('#e92d27','M12 15h6v15h-6z')+paint('#101828','M18 15h6v15h-6z')+paint('#ff922f','M24 15h6v15h-6zM13 7l6 2 6-2-5 5h-2z'),
  ZWL: field('#098051')+paint('#ffc62b','M0 4h30v22H0z')+paint('#d32e30','M0 8h30v14H0z')+paint('#1e1519','M0 13h30v4H0z')+paint('#fff','M0 0l14 15L0 30z')
};
export const flag = code => `<svg aria-hidden="true" class="flag" viewBox="0 0 30 30">${flags[code]}</svg>`;
export const pair = code => `<span class="pair"><span class="flags">${flag('ZAR')}${flag(code)}</span>ZAR/${code}</span>`;
