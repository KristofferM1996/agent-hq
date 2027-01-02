// Agent Office interface: shared helpers, alerts, the activity stream, and saving settings.
// Everything shown here is built with h(), which sets text as text, never as HTML.
const cv=$('cv'),room=$('room'),tags=$('tags'),bub=new Map();
let muteAlerts=false,online=!LIVE;
// Defence in depth against clickjacking: the connector already forbids framing, and approvals stay off inside a frame.
const FRAMED=(()=>{try{return window.top!==window.self;}catch(e){return true;}})();
const OPEN_STATES=['pending','notified'];
const isOpen=q=>OPEN_STATES.includes(q.state);
const REQS=()=>LIVE?(STATE?STATE.requests:[]):DEMO_REQ;
const openReqs=()=>REQS().filter(isOpen);
const approvalsOn=()=>LIVE?!!CONFIG.approveFromOffice:true;   // the demo simulates approvals
// What a person is doing, as it may be shown. Live labels are already redacted by the connector.
function shownLabel(a){
  if(!a.act)return'';const w=a.sub?a.parent:a;
  if(!LIVE&&(CONFIG.privacy.mode||w.emp.confidential||(w.sessions[0]&&w.sessions[0].visibility==='confidential')))return a.sub?tr('Helper: working'):tl(GENERIC_LABEL[a.act.k]||tr('Working'));
  return tl(a.act.label);
}
let openReq=null;                 // request id expanded in the queue
let confirmFor=null;              // {id, decision, until}: the first click of a two-step decision
const results=new Map();          // request id -> {ok, text, at}: what happened when the user decided
let revealed=new Set();           // demo only: requests the user chose to show in privacy mode

/* ---------- small helpers ---------- */
// Agents are shown by name (or role). Their internal IDs only keep settings linked and are never shown.
const empLabel=e=>e?dname(e):tr('Unassigned');
const shortId=id=>String(id||'').length>12?String(id).slice(0,8)+'…':String(id||'');
function chip(status,extra){return h('span',{class:'chip t-'+ST.tone(status)+(extra?' '+extra:''),text:tr(ST.label(status))});}
// How sure the status is. Only a doubt is marked, so the usual case stays quiet.
const SURE={assumed:tr('Assumed from older log lines'),missing:tr('No recent log lines to go by'),confirmed:tr('Confirmed by the log or a request')};
function sureChip(status,sure){const c=chip(status,sure&&sure!=='confirmed'&&status!=='disconnected'?'unsure':'');if(sure&&status!=='disconnected')c.title=tr(SURE[sure]);return c;}
const sureOf=s=>s?(s.certainty||ST.certainty({...s,pending:s.pending||0},Date.now())):'';
// Never rebuild a panel while a mouse button or finger is down, or the click would be lost.
let ptrDown=false;
document.addEventListener('pointerdown',()=>{ptrDown=true;},true);
for(const t of ['pointerup','pointercancel'])document.addEventListener(t,()=>setTimeout(()=>{ptrDown=false;},0),true);
function keepFocus(container,build){
  const ae=document.activeElement,key=ae&&container.contains(ae)?ae.getAttribute('data-k'):null;
  container.replaceChildren(...[].concat(build()).filter(x=>x!=null&&x!==false));
  if(key){const el=container.querySelector(`[data-k="${CSS.escape(key)}"]`);if(el)el.focus();}
}
const stateText={pending:tr('Waiting for your decision'),notified:tr('Answer it in the provider'),approved:tr('Approved'),denied:tr('Denied'),expired:tr('Expired'),'answered-in-provider':tr('Answered in the provider'),failed:tr('Delivery failed')};
const stateTone={pending:'wait',notified:'wait',approved:'done',denied:'alert',expired:'off','answered-in-provider':'idle',failed:'alert'};

/* ---------- agent status and sessions (shared by demo and live) ---------- */
function sessionsOf(a){return LIVE?(STATE?STATE.sessions.filter(s=>s.employeeId===a.id):[]):a.sessions;}
function primaryOf(a){const ss=sessionsOf(a).slice().sort((p,q)=>(q.pending>0)-(p.pending>0)||(q.ts||0)-(p.ts||0));return ss[0]||null;}
function statusOf(a){
  if(LIVE){if(!online)return'disconnected';const e=STATE&&STATE.employees[a.id];return e?e.status:'disconnected';}
  return ST.combine(a.sessions.map(s=>ST.sessionStatus(s,Date.now())));
}
function refreshPeople(){for(const a of team()){a.status=statusOf(a);a.primary=primaryOf(a);}}

/* ---------- alerts: toasts, sound and desktop notifications, always with safe text ---------- */
let actx=null;
function chime(soft){
  if(!SET.sound&&!soft)return;try{actx=actx||new AudioContext();const t=actx.currentTime;
  [[soft?660:880,0],[soft?880:1175,.14]].forEach(([f,d])=>{const o=actx.createOscillator(),g=actx.createGain();o.frequency.value=f;o.type='sine';g.gain.setValueAtTime(0,t+d);g.gain.linearRampToValueAtTime(soft?.05:.09,t+d+.02);g.gain.exponentialRampToValueAtTime(.0001,t+d+.5);o.connect(g).connect(actx.destination);o.start(t+d);o.stop(t+d+.55);});}catch(e){}
}
function toast(title,body,onClick){
  const t=h('button',{class:'toast',type:'button',onclick:()=>{t.remove();if(onClick)onClick();}},h('b',{text:title}),h('span',{text:body}));
  // An open dialog covers everything outside it, so messages are shown inside it.
  const top=[...document.querySelectorAll('dialog[open]')].pop()||document.body;if($('toasts').parentNode!==top)top.append($('toasts'));
  $('toasts').append(t);setTimeout(()=>t.remove(),9000);
}
function desktopNote(title,body){
  if(!SET.desktop||!document.hidden||!('Notification' in window)||Notification.permission!=='granted')return;
  try{const n=new Notification(title,{body,tag:'agent-office'});n.onclick=()=>{window.focus();n.close();};}catch(e){}
}
// A request for the user. Text never includes the command, prompt, project or file names.
function notifyAttention(empId,title,body,reqId){
  toast(title,body,()=>{select(empId);if(reqId)openRequest(reqId);});
  chime(false);desktopNote(title,body);
}
function alertAsk(a){
  const q=DEMO_REQ.find(x=>x.employeeId===a.id&&isOpen(x));
  notifyAttention(a.id,tr('{who} needs your approval',{who:empLabel(a.emp)}),tr('Open Agent Office to review it.'),q&&q.id);
}
function alertDone(a){if(SET.doneChime)chime(true);}

/* ---------- activity stream and per-employee history ---------- */
const FEED_MAX=60;
function log(a,ev,label){
  const who=a.sub?a.parent:a;if(!LIVE&&(CONFIG.privacy.mode||who.emp.confidential))label=tr('Activity hidden');else label=tl(label);
  const li=h('li',null,h('time',{text:hms(Date.now())}),h('b',{text:empLabel(who.emp),style:'color:'+who.tag}),h('i',{text:ev}),h('span',{text:label}));
  const f=$('feed');f.prepend(li);while(f.children.length>FEED_MAX)f.lastChild.remove();
}
function noteAct(a,k,label){
  if(a.sub||a.live)return;
  a.acts++;a.hist.unshift({ts:Date.now(),k,label});a.hist.length=Math.min(a.hist.length,12);
  const m=/^(?:Editing|Reading) (\S+)/.exec(label);if(m)a.lastFile=m[1];
  if(k==='run')a.lastCmd=label.replace(/^Running /,'');if(k==='think')a.detail=label;a.lastFail=k==='react';
}
function trackTL(){
  if(LIVE)return;const now=Date.now();
  for(const a of team()){const b=ST.BUCKET[a.status]||'off',last=a.tl[a.tl.length-1];if(last&&last[0]===b){last[2]=now;}else a.tl.push([b,now,now]);if(a.tl.length>400)a.tl.splice(0,a.tl.length-400);}
}
let HISTORY={employees:{}},HISTORY_DAYS=[];
// The compact window was opened from a full one that is still open: that one plays the sound and shows the message.
const openerHasIt=()=>{try{return COMPACT&&!!window.opener&&!window.opener.closed;}catch(e){return false;}};

/* ---------- saving the organisation config ---------- */
function applyConfig(c){
  const n=ORG.normalize(c);CONFIG=n;
  if(!LIVE){try{localStorage.setItem('agentOffice.demoConfig.v1',JSON.stringify(n));}catch(e){}}
  syncAgents();refreshPeople();if(LIVE)for(const a of team())drive(a);sigRoster=sigDetail=sigQueue=sigUn='';updateRoster();renderDetail();renderQueue();renderUnassigned();paintSign();
}
async function saveConfig(next){
  const cfg=ORG.normalize(next),errors=ORG.validate(cfg);
  if(errors.length)return{ok:false,errors};
  if(!LIVE){applyConfig(cfg);return{ok:true};}
  const out=await api('PUT','/api/config',{config:cfg});
  if(out.ok)applyConfig(out.config);
  return out;
}
async function api(method,url,body){
  try{const r=await fetch(url,{method,headers:{'Content-Type':'application/json','X-Agent-Office-Token':TOKEN},body:body?JSON.stringify(body):undefined,credentials:'same-origin',cache:'no-store'});
    const j=await r.json().catch(()=>({ok:false,error:'bad_reply'}));return j;}catch(e){return{ok:false,error:'network'};}
}
