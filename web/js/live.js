// Agent Office live mode: follows the connector on this PC over server-sent events.
// The connector does all reading, privacy filtering and approval checks; this page only shows and asks.
let es=null;
const seenEv=new Map();           // session key -> number of the newest event already in the activity stream
const LIVE_D=1e9;                 // live activities last until the logs say otherwise
function startLive(){
  for(const a of team()){a.q=[];a.act=null;}
  connect();loadHistory();setInterval(()=>{if(!document.hidden)loadHistory();},60000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)loadHistory();});
}
function connect(){
  es=new EventSource('/api/events?t='+encodeURIComponent(TOKEN));
  es.onopen=()=>{online=true;sigConn='';sessionStorage.removeItem('agentOffice.reloads');};   // it works: a later restart may reload again
  es.onerror=()=>{online=false;sigConn='';refreshPeople();checkToken();};   // EventSource reconnects by itself
  es.onmessage=e=>{let m;try{m=JSON.parse(e.data);}catch(err){return;}
    if(m.type==='state')applyState(m.state);
    else if(m.type==='alert'&&!muteAlerts&&!openerHasIt())notifyAttention(m.employeeId,tl(m.title||'Someone needs you'),tl(m.body||'Open Agent Office to review it.'),m.id);
  };
}
// The connector makes a new page token each time it starts. An old page reloads once to get the new one.
async function checkToken(){
  try{const hr=await fetch('/health',{cache:'no-store'});if(!hr.ok)return;
    const sr=await fetch('/api/state',{headers:{'X-Agent-Office-Token':TOKEN},cache:'no-store'});
    if(sr.status===403){const n=+(sessionStorage.getItem('agentOffice.reloads')||0);if(n<2){sessionStorage.setItem('agentOffice.reloads',String(n+1));location.reload();}}
  }catch(e){}
}
async function loadHistory(){
  const [j,d]=await Promise.all([api('GET','/api/history'),api('GET','/api/history/days')]);
  if(j&&j.employees)HISTORY=j;if(d&&d.days)HISTORY_DAYS=d.days;sigDetail='';
}
function applyState(s){
  STATE=s;online=true;if(typeof s.now==='number')SKEW=s.now-Date.now();
  if(JSON.stringify(ORG.normalize(s.config))!==JSON.stringify(CONFIG))applyConfig(s.config);
  refreshPeople();for(const a of team())drive(a);
  feedFrom(s.sessions);
  updateTitle();                 // also while the tab is in the background, where nothing is drawn
  for(const id of results.keys())if(!s.requests.some(q=>q.id===id))results.delete(id);
}
// Move each person to match their most relevant session: an open request first, then the most recent activity.
function drive(a){
  a.live=true;
  const p=a.primary,status=a.status;a.conn=!!p;
  let k,label;
  if(!online){k='off';label='Connector offline';}
  else if(!p){k='off';label='No active sessions';}
  else if(status==='waiting'){const q=openReqs().find(x=>x.employeeId===a.id);k='ask';label=q?q.label:'Needs your attention';}
  else if(status==='unknown'){k='idle';label='No recent activity';}
  else if(status==='idle'){k='idle';label=p.kind==='done'?'Finished · ready for a new task':'Idle';}
  else if(status==='completed'){k='done';label=p.label||'Finished';}
  else if(status==='blocked'){k='think';label='Blocked · '+(p.label||'a command failed');}
  else{k=['think','plan','read','edit','run','react','web'].includes(p.kind)?p.kind:'think';label=p.label||ST.label(status);
    if(k==='react'&&Date.now()-pt(p.ts)>6000){k='think';label='Working after: '+label;}}
  a.detail=p&&p.task?p.task:'';a.lastCmd=p&&p.command?p.command:'';a.lastFile=p&&p.files&&p.files[0]?p.files[0].name:'';a.lastFail=!!(p&&p.failure);
  if(a.away){a.act={k,label};return;}
  if(!(a.act&&a.act.k===k)){a.q=[{k,label,d:LIVE_D}];startAct(a);}
  else if(a.act.label!==label)a.act.label=label;
  // helpers (subagents) walk in while a session reports them, and leave when it stops
  const want=online?Math.min(2,sessionsOf(a).filter(s=>s.status&&ST.tone(s.status)==='work').reduce((n,s)=>n+(s.helpers||0),0)):0;
  const have=agents.filter(x=>x.sub&&x.parent===a&&!(x.act&&x.act.k==='leave'));
  if(want>have.length)spawnSub(a,'working on a subtask');
  else if(want<have.length){const s=have[0];s.q=[];s.left=0;s.act.d=0;}
}
function feedFrom(sessions){
  const fresh=[];
  for(const s of sessions){
    const top=s.events[0]?s.events[0].seq:0,prev=seenEv.get(s.key);
    if(prev==null){seenEv.set(s.key,top);for(const ev of s.events.slice(0,2))fresh.push([ev,s]);continue;}
    for(const ev of s.events)if(ev.seq>prev)fresh.push([ev,s]);
    if(top>prev)seenEv.set(s.key,top);
  }
  for(const k of seenEv.keys())if(!sessions.some(s=>s.key===k))seenEv.delete(k);
  fresh.sort((x,y)=>x[0].ts-y[0].ts||x[0].seq-y[0].seq);
  for(const [ev,s] of fresh){
    const e=empById(s.employeeId);
    const li=h('li',null,h('time',{text:hms(ev.ts)}),h('b',{text:empLabel(e),style:e?'color:'+sh(e.appearance.tie,1.3):''}),h('i',{text:s.providerName}),h('span',{text:tl(ev.label)}));
    const f=$('feed');f.prepend(li);while(f.children.length>FEED_MAX)f.lastChild.remove();
  }
}
