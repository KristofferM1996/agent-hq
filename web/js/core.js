// Agent Office core: helpers, preferences, organisation config and shared state.
const $=id=>document.getElementById(id);
const r=(a,b)=>a+Math.random()*(b-a),ri=(a,b)=>Math.floor(r(a,b+1)),pick=a=>a[Math.floor(Math.random()*a.length)];
const sh=(hex,k)=>{const n=parseInt(hex.slice(1),16),f=v=>Math.max(0,Math.min(255,Math.round(k>1?v+(255-v)*(k-1):v*k)));return'#'+(1<<24|f(n>>16)<<16|f(n>>8&255)<<8|f(n&255)).toString(16).slice(1);};
let seed=11;const srnd=()=>(seed=seed*16807%2147483647)/2147483647;
// Safe DOM building: text is always set as text, never as HTML.
function h(tag,attrs,...kids){const e=document.createElement(tag);if(attrs)for(const[k,v]of Object.entries(attrs)){if(v==null||v===false)continue;if(k==='class')e.className=v;else if(k==='text')e.textContent=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(k==='style')e.style.cssText=v;else e.setAttribute(k,v===true?'':v);}for(const c of kids.flat()){if(c==null||c===false)continue;e.append(c instanceof Node?c:document.createTextNode(String(c)));}return e;}

// Live mode: the Agent Office connector on this PC serves the page. Otherwise it's the demo.
// The connector puts a token in the page it serves, so the token tells the two apart, whatever the address is.
const TOKEN=(document.querySelector('meta[name="agent-office-token"]')||{}).content||'';
const LIVE=!!TOKEN;
// The compact view: only the team and the queue, for a small window. No 3D.
const COMPACT=location.hash==='#compact';
// With reduced motion, the demo starts paused. The live office can't pause, so people change places without walking.
const REDUCED=matchMedia('(prefers-reduced-motion: reduce)').matches,CALM=LIVE&&REDUCED;
const ORG=window.HQOrg,ST=window.HQStatus;
// Desk positions: R = back-right wall, L = back-left wall, then the distance along it. Shown as desks 1 to 5.
const SLOTS=[['R',3],['R',6],['L',2],['L',5],['L',10]];

// Preferences for this browser only.
const SET={sound:true,doneChime:false,desktop:false,names:true,lowPower:false,lang:'en'};
try{Object.assign(SET,JSON.parse(localStorage.getItem('agentOffice.prefs.v1')||'{}'));}catch(e){}
const savePrefs=()=>{try{localStorage.setItem('agentOffice.prefs.v1',JSON.stringify(SET));}catch(e){}};
// The browser stores preferences in the background, and a page that loads again at once can read them too early.
// reloadPage therefore sends them along with the reload.
const reloadPage=()=>{try{history.replaceState({prefs:{...SET}},'');}catch(e){}location.reload();};
if(history.state&&history.state.prefs){Object.assign(SET,history.state.prefs);savePrefs();history.replaceState(null,'');}

// Organisation config: from the connector in live mode, saved in this browser in the demo.
const DEMO_SAMPLE={
  'chatgpt':{provider:'chatgpt',model:'',assignment:'Private planning (confidential)'},
  'claude-code':{provider:'claude-code',model:'claude-opus-5-5',assignment:'Demo API: hardening and billing'},
  'codex':{provider:'codex',model:'gpt-5.5',assignment:'Test coverage and release checks'},
  'antigravity':{provider:'antigravity',model:'',assignment:'Library comparison and landing page'}
};
function demoDefaults(){const c=ORG.normalize(ORG.DEFAULT_CONFIG);for(const e of c.employees)Object.assign(e,DEMO_SAMPLE[e.id]||{});return c;}
let CONFIG=LIVE?ORG.normalize(ORG.DEFAULT_CONFIG):demoDefaults();
if(!LIVE){try{const saved=JSON.parse(localStorage.getItem('agentOffice.demoConfig.v1')||'null');if(saved){const c=ORG.normalize(saved);if(!ORG.validate(c).length)CONFIG=c;}}catch(e){}}
let STATE=null;            // last full state from the connector (live mode)
const stats={done:0,runs:0,fails:0};
let st=0,sel=null,speed=1,bubbles=true,paused=REDUCED&&!LIVE;
let SKY,NIGHT,DAY,skyKey='';
const sky=()=>{const d=new Date(),hr=d.getHours()+d.getMinutes()/60;NIGHT=hr<6.5||hr>=20.5;const dusk=!NIGHT&&(hr<8||hr>=17.5);DAY=!NIGHT&&!dusk;SKY=NIGHT?['#0c1532','#22325e']:dusk?['#e99a78','#f7d6b8']:['#8fbfe6','#dcecf8'];};
sky();

const empById=id=>CONFIG.employees.find(e=>e.id===id);
const founder=()=>CONFIG.employees.find(e=>e.founder)||CONFIG.employees[0];
const dname=e=>ORG.displayName(e);
const providerName=p=>ORG.PROVIDERS[p]||(p?p:tr('Not set'));
// Connector timestamps are shown in this page's clock. SKEW is the connector's clock minus this page's (normally about 0).
let SKEW=0;const pt=t=>t-SKEW;
const two=n=>String(n).padStart(2,'0');
const hm=t=>{const d=new Date(pt(t));return two(d.getHours())+':'+two(d.getMinutes());};
const hms=t=>{const d=new Date(pt(t));return two(d.getHours())+':'+two(d.getMinutes())+':'+two(d.getSeconds());};
const ago=t=>{if(!t)return tr('never');const s=Math.max(0,(Date.now()-pt(t))/1000);return s<45?tr('just now'):s<3600?tr('{n} min ago',{n:Math.round(s/60)}):s<86400?tr('{n} h ago',{n:Math.floor(s/3600)}):tr('{n} d ago',{n:Math.floor(s/86400)});};
const fmtT=s=>s<60?Math.round(s)+'s':s<3600?Math.floor(s/60)+'m':Math.floor(s/3600)+'h '+two(Math.floor(s%3600/60))+'m';
