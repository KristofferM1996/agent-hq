// Agent Office interface: team roster, agent details, your queue, notifications, settings and the agent manager.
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
  if(!LIVE&&(CONFIG.privacy.mode||w.emp.confidential||(w.sessions[0]&&w.sessions[0].visibility==='confidential')))return a.sub?'Helper: working':(GENERIC_LABEL[a.act.k]||'Working');
  return a.act.label;
}
let openReq=null;                 // request id expanded in the queue
let confirmFor=null;              // {id, decision, until}: the first click of a two-step decision
const results=new Map();          // request id -> {ok, text, at}: what happened when the user decided
let revealed=new Set();           // demo only: requests the user chose to show in privacy mode

/* ---------- small helpers ---------- */
// Agents are shown by name (or role). Their internal IDs only keep settings linked and are never shown.
const empLabel=e=>e?dname(e):'Unassigned';
const roleLine=e=>e?(e.name?e.role:''):'';
const shortId=id=>String(id||'').length>12?String(id).slice(0,8)+'…':String(id||'');
function chip(status,extra){return h('span',{class:'chip t-'+ST.tone(status)+(extra?' '+extra:''),text:ST.label(status)});}
// Never rebuild a panel while a mouse button or finger is down, or the click would be lost.
let ptrDown=false;
document.addEventListener('pointerdown',()=>{ptrDown=true;},true);
for(const t of ['pointerup','pointercancel'])document.addEventListener(t,()=>setTimeout(()=>{ptrDown=false;},0),true);
function keepFocus(container,build){
  const ae=document.activeElement,key=ae&&container.contains(ae)?ae.getAttribute('data-k'):null;
  container.replaceChildren(...[].concat(build()).filter(x=>x!=null&&x!==false));
  if(key){const el=container.querySelector(`[data-k="${CSS.escape(key)}"]`);if(el)el.focus();}
}
const stateText={pending:'Waiting for your decision',notified:'Answer it in the provider',approved:'Approved',denied:'Denied',expired:'Expired','answered-in-provider':'Answered in the provider',failed:'Delivery failed'};
const stateTone={pending:'wait',notified:'wait',approved:'done',denied:'alert',expired:'off','answered-in-provider':'idle',failed:'alert'};

/* ---------- agent status and sessions (shared by demo and live) ---------- */
function sessionsOf(a){return LIVE?(STATE?STATE.sessions.filter(s=>s.employeeId===a.id):[]):a.sessions;}
function primaryOf(a){const ss=sessionsOf(a).slice().sort((p,q)=>(q.pending>0)-(p.pending>0)||(q.ts||0)-(p.ts||0));return ss[0]||null;}
function statusOf(a){
  if(LIVE){if(!online)return'disconnected';const e=STATE&&STATE.employees[a.id];return e?e.status:'disconnected';}
  return ST.combine(a.sessions.map(s=>ST.sessionStatus(s,Date.now())));
}
function refreshPeople(){for(const a of main()){a.status=statusOf(a);a.primary=primaryOf(a);}}

/* ---------- alerts: toasts, sound and desktop notifications, always with safe text ---------- */
let actx=null;
function chime(soft){
  if(!SET.sound&&!soft)return;try{actx=actx||new AudioContext();const t=actx.currentTime;
  [[soft?660:880,0],[soft?880:1175,.14]].forEach(([f,d])=>{const o=actx.createOscillator(),g=actx.createGain();o.frequency.value=f;o.type='sine';g.gain.setValueAtTime(0,t+d);g.gain.linearRampToValueAtTime(soft?.05:.09,t+d+.02);g.gain.exponentialRampToValueAtTime(.0001,t+d+.5);o.connect(g).connect(actx.destination);o.start(t+d);o.stop(t+d+.55);});}catch(e){}
}
function toast(title,body,onClick){
  const t=h('button',{class:'toast',type:'button',onclick:()=>{t.remove();if(onClick)onClick();}},h('b',{text:title}),h('span',{text:body}));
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
  notifyAttention(a.id,`${empLabel(a.emp)} needs your approval`,'Open Agent Office to review it.',q&&q.id);
}
function alertDone(a){if(SET.doneChime)chime(true);}

/* ---------- activity stream and per-employee history ---------- */
const FEED_MAX=60;
function log(a,ev,label){
  const who=a.sub?a.parent:a;if(!LIVE&&(CONFIG.privacy.mode||who.emp.confidential))label='Activity hidden';
  const li=h('li',null,h('time',{text:hms(Date.now())}),h('b',{text:empLabel(who.emp),style:'color:'+who.tag}),h('i',{text:ev}),h('span',{text:label}));
  const f=$('feed');f.prepend(li);while(f.children.length>FEED_MAX)f.lastChild.remove();
}
function noteAct(a,k,label){
  if(a.sub||a.live)return;
  a.acts++;a.hist.unshift({ts:Date.now(),k,label});a.hist.length=Math.min(a.hist.length,12);
  const m=/^(?:Editing|Reading) (\S+)/.exec(label);if(m)a.lastFile=m[1];
  if(k==='run')a.lastCmd=label.replace(/^Running /,'');if(k==='think')a.detail=label;a.lastFail=k==='react';
}
const BUCKET={working:'active',planning:'active',researching:'active',implementing:'active',testing:'active',waiting:'waiting',blocked:'blocked',completed:'idle',idle:'idle',disconnected:'off',unknown:'off'};
function trackTL(){
  if(LIVE)return;const now=Date.now();
  for(const a of main()){const b=BUCKET[a.status]||'off',last=a.tl[a.tl.length-1];if(last&&last[0]===b){last[2]=now;}else a.tl.push([b,now,now]);if(a.tl.length>400)a.tl.splice(0,a.tl.length-400);}
}
let HISTORY={employees:{}};

/* ---------- team roster ---------- */
let sigRoster='';
function updateRoster(){
  const list=main(),sig=JSON.stringify(list.map(a=>[a.id,a.name,a.role,a.tag,a.status,shownLabel(a),a.emp.provider,a.emp.model,a.emp.assignment,sessionsOf(a).length,openReqs().filter(q=>q.employeeId===a.id).length,sel===a.id,a.primary&&a.primary.observedModel]));
  if(sig===sigRoster||ptrDown)return;sigRoster=sig;
  keepFocus($('roster'),()=>list.map(a=>{
    const e=a.emp,n=sessionsOf(a).length,open=openReqs().filter(q=>q.employeeId===a.id).length,p=a.primary;
    const model=(p&&p.observedModel)||e.model;
    return h('div',{class:'card'+(sel===a.id?' sel':''),role:'button',tabindex:'0','data-k':'card-'+a.id,'aria-pressed':String(sel===a.id),
      onclick:()=>select(a.id),onkeydown:ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();select(a.id);}}},
      h('span',{class:'sw',style:'background:'+a.tie}),
      h('div',{class:'who'},h('span',{class:'nm',text:empLabel(e)}),e.confidential?h('span',{class:'eid',text:'Confidential'}):null),
      chip(a.status),
      h('div',{class:'lb',text:shownLabel(a)}),
      h('div',{class:'src',text:[e.name?e.role:'',(pn=>e.name&&pn.includes(e.name)?'':pn)(providerName((p&&p.provider)||e.provider)),model,n?(n+(n>1?' sessions':' session')):'No sessions'].filter(Boolean).join(' · ')}),
      open?h('button',{class:'rv','data-k':'rv-'+a.id,onclick:ev=>{ev.stopPropagation();select(a.id);const q=openReqs().find(x=>x.employeeId===a.id);if(q)openRequest(q.id);}},`Review request${open>1?'s ('+open+')':''}`):null);
  }));
}
function select(id){
  if(!byId(id))return;sel=id;sigRoster='';sigDetail='';updateRoster();renderDetail();
  if(matchMedia('(max-width:980px)').matches)$('detail').scrollIntoView({behavior:'smooth',block:'nearest'});
}

/* ---------- agent detail ---------- */
let sigDetail='';
function renderDetail(){
  const a=byId(sel),box=$('detail');
  if(!a){box.replaceChildren(h('p',{class:'note',text:'Select an agent to see their details.'}));return;}
  const e=a.emp,ss=sessionsOf(a),p=a.primary,open=REQS().filter(q=>q.employeeId===a.id),priv=CONFIG.privacy.mode||e.confidential;
  const tl=LIVE?((HISTORY.employees||{})[a.id]||[]):a.tl;
  const sig=JSON.stringify([a.id,e,a.status,shownLabel(a),ss.map(s=>[s.key,s.status||ST.sessionStatus(s,Date.now()),s.label,s.ts,s.pending,s.project,s.cwd,s.completions,s.failures,s.files.length,s.events.length&&s.events[0].ts,s.observedModel,s.visibility]),open.map(q=>[q.id,q.state]),tl.length,priv,Math.floor(Date.now()/30000),a.hist.length]);
  if(sig===sigDetail||ptrDown)return;sigDetail=sig;
  const last=Math.max(0,...ss.map(s=>s.ts||0));
  const completions=ss.reduce((n,s)=>n+(s.completions||0),0),failures=ss.reduce((n,s)=>n+(s.failures||0),0);
  const models=[...new Set(ss.map(s=>s.observedModel).filter(Boolean))];
  const files=priv?[]:ss.flatMap(s=>s.files.map(f=>({...f,proj:s.project}))).sort((x,y)=>y.ts-x.ts).slice(0,12);
  const events=ss.flatMap(s=>s.events.map(ev=>({...ev,prov:s.providerName,proj:s.project}))).sort((x,y)=>y.ts-x.ts).slice(0,12);
  const row=(k,...v)=>[h('dt',{text:k}),h('dd',null,...v)];
  keepFocus(box,()=>[
    h('div',{class:'dhead'},h('span',{class:'sw',style:'background:'+a.tie}),h('div',null,e.confidential?h('p',{class:'eid',text:'Confidential'}):null,h('h3',{text:empLabel(e)}),e.name?h('p',{class:'role',text:e.role}):null),chip(a.status)),
    h('p',{class:'dnow',text:shownLabel(a)}),
    h('dl',{class:'facts'},
      row('Provider',(p?p.providerName:providerName(e.provider))+(p&&e.provider&&p.provider!==e.provider?` (configured: ${providerName(e.provider)})`:'')),
      row('Model',models.length?h('span',null,models.join(', '),h('small',{text:' from session logs'})):e.model?h('span',null,e.model,h('small',{text:' as configured, not verified'})):h('span',{class:'mute',text:'Not reported'})),
      row('Assignment',e.assignment||h('span',{class:'mute',text:'None set'})),
      row('Project',p?(p.project||'Unknown'):h('span',{class:'mute',text:'—'}),p&&p.cwd&&!priv?h('small',{class:'path',text:p.cwd}):null),
      row('Last activity',last?`${hm(last)} · ${ago(last)}`:h('span',{class:'mute',text:'None yet'})),
      row('Outcomes',`${completions} completed · ${failures} failed`,h('small',{text:' seen in logs since Agent Office started'}))),
    open.filter(isOpen).length?h('div',{class:'dreqs'},h('h4',{text:'Waiting for you'}),...open.filter(isOpen).map(q=>h('button',{class:'rq','data-k':'dq-'+q.id,onclick:()=>openRequest(q.id)},h('b',{text:q.label}),h('span',{text:`${q.providerName} · ${q.project||'unknown project'} · ${hm(q.createdAt)}`})))):null,
    h('h4',{text:`Sessions (${ss.length})`}),
    ss.length?h('ul',{class:'sess'},...ss.map(s=>{const stt=s.status||ST.sessionStatus(s,Date.now());return h('li',null,
      h('div',{class:'srow1'},h('b',{text:s.providerName+(s.appLabel&&s.appLabel!==s.providerName?' · '+s.appLabel:'')}),chip(stt)),
      h('div',{class:'srow2',text:[s.project||'unknown project',s.observedModel,s.ts?ago(s.ts):'',s.pending?s.pending+' open':''].filter(Boolean).join(' · ')}),
      h('div',{class:'srow2 mono',text:'Session '+shortId(s.sessionId),title:s.sessionId}),
      LIVE?h('div',{class:'srow3'},h('button',{class:'sm','data-k':'ra-'+s.key,onclick:()=>openAssign(s)},'Reassign'),h('button',{class:'sm','data-k':'hx-'+s.key,onclick:()=>hideSession(s)},'Hide this session')):null);})):h('p',{class:'note',text:e.provider==='chatgpt'?'ChatGPT has no supported way to connect to Agent Office yet, so this agent shows as disconnected. You can switch them to another tool in Agents.':LIVE?'No sessions are assigned to this agent yet. Assign one from Unassigned sessions, or add a project rule in Agents.':'No sessions.'}),
    h('h4',{text:'Recent files'}),
    priv?h('p',{class:'note',text:e.confidential?'Hidden: this agent is confidential.':'Hidden by privacy mode.'}):files.length?h('div',{class:'chips'},...files.map(f=>h('span',{title:`${f.op==='edit'?'Edited':'Read'} at ${hm(f.ts)}${f.proj?' in '+f.proj:''}`},h('em',{text:f.op==='edit'?'✎ ':''}),f.name))):h('p',{class:'note',text:'None yet.'}),
    h('h4',{text:'Estimated activity today'}),
    timeline(tl),
    h('p',{class:'note',text:'Estimated from log timestamps and sampled every 15 seconds. It is not a measure of productivity.'}),
    h('h4',{text:'Recent activity'}),
    events.length?h('ol',{class:'dlog'},...events.map(ev=>h('li',null,h('time',{text:hm(ev.ts)}),h('span',{text:ev.label}),ss.length>1?h('small',{text:ev.prov}):null))):h('p',{class:'note',text:'Nothing yet.'})
  ]);
}
function timeline(list){
  const d=new Date();d.setHours(0,0,0,0);const t0=Math.max(d.getTime(),Date.now()-10*3600e3),span=Math.max(1,Date.now()-t0);
  const bar=h('div',{class:'tl',role:'img','aria-label':'Estimated activity timeline for today'});
  for(let [b,s,e] of list){s=pt(s);e=pt(e);if(e<t0)continue;const x=Math.max(0,(s-t0)/span),w=Math.max(.004,(Math.min(Date.now(),e)-Math.max(s,t0))/span);if(b==='off')continue;bar.append(h('span',{class:'b-'+b,style:`left:${(x*100).toFixed(2)}%;width:${(w*100).toFixed(2)}%`}));}
  return h('div',null,bar,h('div',{class:'tlx'},h('span',{text:hm(t0)}),h('span',{text:'now'})),
    h('div',{class:'tlk'},h('span',null,h('i',{class:'b-active'}),'Active'),h('span',null,h('i',{class:'b-waiting'}),'Waiting for you'),h('span',null,h('i',{class:'b-blocked'}),'Blocked'),h('span',null,h('i',{class:'b-idle'}),'Idle')));
}

/* ---------- your queue: notifications and approvals ---------- */
function openRequest(id){openReq=id;sigQueue='';renderQueue();const el=document.querySelector(`[data-req="${CSS.escape(id)}"]`);if(el)el.scrollIntoView({behavior:'smooth',block:'nearest'});}
let sigQueue='';
function renderQueue(){
  const now=Date.now(),all=REQS(),open=all.filter(isOpen);
  // a request you just decided stays in view for two minutes, so you can see whether it arrived
  const recent=q=>!isOpen(q)&&(q.id===openReq||results.has(q.id))&&now-pt(q.closedAt||q.decidedAt||pt(now))<120000;
  const shown=all.filter(q=>isOpen(q)||recent(q)),closed=all.filter(q=>!isOpen(q)&&!recent(q)).slice(0,12);
  const n=open.length;$('qcount').textContent=n;$('qcount').hidden=!n;
  const cf=confirmFor&&confirmFor.until>now?confirmFor:null;if(!cf)confirmFor=null;
  for(const el of $('qlist').querySelectorAll('[data-exp]')){const left=Math.max(0,Math.round((pt(+el.dataset.exp)-now)/1000));el.textContent=left+'s left';}
  const sig=JSON.stringify([all.map(q=>[q.id,q.state,q.needsReveal,!!q.command,q.deliveredAt,q.confirmedAt,q.note,revealed.has(q.id)]),openReq,cf&&[cf.id,cf.decision],[...results.entries()],approvalsOn(),online,CONFIG.privacy.mode,shown.length]);
  if(sig===sigQueue||ptrDown)return;sigQueue=sig;
  const intro=!LIVE?'Demo: approvals are simulated. In the live office, approving from here stays off until you turn it on in Settings.':approvalsOn()?(FRAMED?'Approving from the office is switched off while Agent Office is inside another page.':'Approve from your office is on. Each decision needs two clicks, and the provider still asks in its own window if you do not answer in time.')
    :'Approve from your office is off, so requests are answered in each provider\u2019s own window. Agent Office lists them here so nothing is missed.';
  keepFocus($('qlist'),()=>[
    h('p',{class:'note',text:intro}),
    n?null:h('p',{class:'empty',text:'Nothing needs you right now.'}),
    ...shown.map(q=>reqCard(q,cf)),
    closed.length?h('details',{class:'past'},h('summary',{text:`Earlier this session (${closed.length})`}),...closed.map(q=>reqCard(q,cf))):null
  ]);
}
function reqCard(q,cf){
  const e=empById(q.employeeId),exp=openReq===q.id,now=Date.now(),res=results.get(q.id);
  const shown=LIVE?!q.needsReveal:(!q.needsReveal||revealed.has(q.id));
  const left=q.expiresAt&&q.state==='pending'?Math.max(0,Math.round((pt(q.expiresAt)-now)/1000)):null;
  const head=h('button',{class:'qhead','data-k':'qh-'+q.id,'aria-expanded':String(exp),onclick:()=>{openReq=exp?null:q.id;sigQueue='';renderQueue();}},
    h('span',{class:'sw',style:'background:'+(e?e.appearance.tie:'#6b769a')}),
    h('span',{class:'qwho'},h('b',{text:empLabel(e)}),h('span',{text:`${q.label} · ${q.providerName}`})),
    h('span',{class:'chip t-'+(stateTone[q.state]||'off'),text:stateText[q.state]||q.state}),
    h('span',{class:'qtime','data-exp':left!=null?String(q.expiresAt):null,text:left!=null?`${left}s left`:hm(q.createdAt)}));
  if(!exp)return h('div',{class:'req'+(isOpen(q)?' open':''),'data-req':q.id},head);
  const body=[];
  const fact=(k,v,mono)=>v?[h('dt',{text:k}),h('dd',{class:mono?'mono':'',text:v})]:[];
  body.push(h('dl',{class:'facts'},
    ...fact('Agent',e?(e.name?`${e.name} (${e.role})`:e.role):'Not assigned to an agent'),
    ...fact('Provider',q.providerName),...fact('Project',q.project||'Unknown'),...fact('Folder',q.cwd,true),
    ...fact('Session',q.sessionId,true),...fact('Request',q.id,true),
    ...fact('Received',hms(q.createdAt)),...fact('Expires',q.expiresAt&&q.state==='pending'?hms(q.expiresAt):''),
    ...fact('Tool',q.tool)));
  if(q.kind==='approval'||q.tool){
    if(!shown)body.push(h('div',{class:'veil'},h('p',{text:'Privacy mode or a confidential session hides this request. Show it to review the full command before you decide.'}),h('button',{'data-k':'rev-'+q.id,onclick:()=>reveal(q)},'Show full request')));
    else{
      if(q.command!=null)body.push(h('h5',{text:'Command (exactly as received)'}),h('pre',{class:'cmd',tabindex:'0'},q.command));
      if(q.input!=null)body.push(h('h5',{text:'All arguments'}),h('pre',{class:'args',tabindex:'0'},JSON.stringify(q.input,null,2)));
      if(q.command==null&&q.input==null&&!isOpen(q))body.push(h('p',{class:'note',text:'The details of this request are no longer kept.'}));
    }
  }
  if(q.state==='pending'&&q.answerable){
    const can=approvalsOn()&&!FRAMED&&online&&shown;
    if(!can)body.push(h('p',{class:'note',text:!approvalsOn()?'Approve from your office is off. Answer in the provider\u2019s window.':FRAMED?'Decisions are disabled inside another page.':!online?'Not connected to the Agent Office connector.':'Show the full request first.'}));
    else if(cf&&cf.id===q.id)body.push(h('div',{class:'apr confirm'},
      h('p',{class:'warn',text:cf.decision==='allow'?`Allow ${q.providerName} to run this for ${e?empLabel(e):'this session'}?`:'Deny this request?'}),
      h('button',{class:cf.decision==='allow'?'ap':'dn','data-k':'cf-'+q.id,onclick:()=>decide(q,cf.decision)},cf.decision==='allow'?'Confirm approval':'Confirm denial'),
      h('button',{'data-k':'cx-'+q.id,onclick:()=>{confirmFor=null;sigQueue='';renderQueue();}},'Cancel')));
    else body.push(h('div',{class:'apr'},
      h('button',{class:'ap','data-k':'ap-'+q.id,onclick:()=>{confirmFor={id:q.id,decision:'allow',until:Date.now()+20000};sigQueue='';renderQueue();}},'Approve…'),
      h('button',{class:'dn','data-k':'dn-'+q.id,onclick:()=>{confirmFor={id:q.id,decision:'deny',until:Date.now()+20000};sigQueue='';renderQueue();}},'Deny…')));
  }else if(q.state==='notified')body.push(h('p',{class:'note',text:`Answer this in ${q.providerName}\u2019s own window. Agent Office can\u2019t answer it${q.kind==='approval'?' because Approve from your office was off or no Agent Office window was open when it arrived':''}.`}));
  const outcome=q.state==='approved'||q.state==='denied'?`${q.state==='approved'?'Approved':'Denied'}. The provider received your decision at ${hms(q.deliveredAt||q.decidedAt)}.`+(q.confirmedAt?` The session continued at ${hms(q.confirmedAt)}.`:q.state==='approved'?' Waiting to see the session continue.':''):
    q.state==='expired'?`Expired. ${q.note||''}`:q.state==='failed'?`Delivery failed. ${q.note||''} The provider will ask in its own window.`:q.state==='answered-in-provider'?'Answered in the provider.':'';
  if(outcome)body.push(h('p',{class:'outcome t-'+(stateTone[q.state]||'off'),text:outcome}));
  if(res&&!outcome)body.push(h('p',{class:'outcome '+(res.ok?'t-done':'t-alert'),text:res.text}));
  return h('div',{class:'req expanded'+(isOpen(q)?' open':''),'data-req':q.id},head,h('div',{class:'qbody'},...body));
}
async function reveal(q){
  if(!LIVE){revealed.add(q.id);q.needsReveal=false;sigQueue='';renderQueue();return;}
  const out=await api('POST','/api/reveal',{id:q.id});
  if(out.ok&&out.request){Object.assign(q,out.request);}else results.set(q.id,{ok:false,text:out.message||'Could not show the request.'});
  sigQueue='';renderQueue();
}
async function decide(q,decision){
  confirmFor=null;
  if(!LIVE){const a=byId(q.employeeId);const ok=a&&(decision==='allow'?approve(a):deny(a));results.set(q.id,{ok:!!ok,text:ok?'Delivered (demo).':'This request is no longer open.'});sigQueue='';renderQueue();
    if(ok)setTimeout(()=>$('guide').scrollIntoView({behavior:'smooth',block:'start'}),1200);   // back to the office, to see what the agent does next
    return;}
  results.set(q.id,{ok:true,text:'Sending your decision…'});sigQueue='';renderQueue();
  const out=await api('POST','/api/decide',{id:q.id,sessionKey:q.sessionKey,commandHash:q.commandHash,decision});
  const text=out.ok?`Delivered at ${hms(out.deliveredAt||Date.now()+SKEW)}.`:({expired:'Expired before your decision arrived. Answer it in the provider.',not_pending:`Not sent: the request is already ${out.state||'closed'}.`,session_mismatch:'Not sent: the request belongs to a different session.',command_mismatch:'Not sent: the command no longer matches what you reviewed.',delivery_failed:'Delivery failed. The provider will ask in its own window.',not_reviewed:'Show the full request before deciding.',origin:'Refused: the decision did not come from the Agent Office page.',token:'Refused: this page is out of date. Reload it.',network:'Not sent: the connector did not answer.'}[out.error]||out.message||'Not sent.');
  results.set(q.id,{ok:!!out.ok,text});sigQueue='';renderQueue();
  if(out.ok){const a=byId(q.employeeId);if(a&&decision==='allow')me.nodUntil=st+1.4;}
}

/* ---------- decision log ---------- */
const DEMO_LOG=[];
function demoLogged(q){
  const e=empById(q.employeeId),conf=!!(e&&e.confidential);
  const base={requestId:q.id,employeeId:q.employeeId,employee:e?(e.name?`${e.name} (${e.role})`:e.role):null,provider:q.provider,sessionId:q.sessionId,project:conf?null:q.project,tool:q.tool,confidential:conf,command:conf?null:q.command,input:conf?null:q.input,commandHash:conf?'(demo)':null,requestedAt:q.createdAt};
  if(q.state==='expired')DEMO_LOG.unshift({at:Date.now(),type:'expired',result:'expired',note:q.note,...base});
  else DEMO_LOG.unshift({at:Date.now(),type:'decision',decision:q.decision,result:'delivered',by:founder().id,...base});
}
const RESULT_TEXT={delivered:'Delivered to the provider',expired:'Expired',delivery_failed:'Delivery failed: the provider had stopped waiting',not_pending:'Not sent: the request was already closed',session_mismatch:'Refused: wrong session',command_mismatch:'Refused: the command had changed',bad_decision:'Refused',not_reviewed:'Refused: not reviewed',continued:'The session continued'};
const dtm=t=>{const d=new Date(pt(t));return d.getFullYear()+'-'+two(d.getMonth()+1)+'-'+two(d.getDate())+' '+hms(t);};
function logEntry(e){
  const title=e.type==='decision'?(e.decision==='allow'?'Approved':e.decision==='deny'?'Denied':'Decision'):e.type==='expired'?'Expired without a decision':e.type==='confirmed'?'Session continued':e.type;
  const tone=e.type==='confirmed'?'done':e.type==='expired'?'off':e.result!=='delivered'?'alert':e.decision==='allow'?'done':'alert';
  const emp=empById(e.employeeId);
  const fact=(k,v,mono)=>v==null||v===''?[]:[h('dt',{text:k}),h('dd',{class:mono?'mono':'',text:String(v)})];
  return h('details',{class:'logrow'},
    h('summary',null,h('span',{class:'qtime',text:dtm(e.at)}),h('span',{class:'chip t-'+tone,text:title}),
      h('span',{class:'logwho',text:[emp?empLabel(emp):(e.employee||'Unassigned session'),e.provider&&(ORG.PROVIDERS[e.provider]||e.provider),e.project,e.tool].filter(Boolean).join(' · ')})),
    h('div',{class:'qbody'},
      h('dl',{class:'facts'},...fact('Result',RESULT_TEXT[e.result]||e.result),...fact('Decided by',e.by?empLabel(empById(e.by))||e.by:null),...fact('Requested',e.requestedAt&&dtm(e.requestedAt)),...fact('Delivered',e.deliveredAt&&dtm(e.deliveredAt)),
        ...fact('Folder',e.cwd,true),...fact('Session',e.sessionId,true),...fact('Request',e.requestId,true),...fact('Command hash',e.commandHash,true),...fact('Note',e.note)),
      e.confidential?h('p',{class:'note',text:'Confidential session: the command was not recorded. The hash identifies it.'}):e.hidden?h('p',{class:'note',text:'Hidden by privacy mode.'}):null,
      e.command!=null?[h('h5',{text:'Command (exactly as received)'}),h('pre',{class:'cmd',tabindex:'0'},e.command)]:null,
      e.input!=null&&e.type!=='confirmed'?[h('h5',{text:'All arguments'}),h('pre',{class:'args',tabindex:'0'},JSON.stringify(e.input,null,2))]:null));
}
async function openDecisionLog(){
  const body=$('log-body');body.replaceChildren(h('p',{class:'note',text:'Loading…'}));$('dlg-log').showModal();
  let entries=DEMO_LOG,days=CONFIG.decisionLogDays,folder='';
  if(LIVE){const j=await api('GET','/api/decisions');if(!j.entries){body.replaceChildren(h('p',{class:'note',text:'The decision log could not be loaded.'}));return;}entries=j.entries;days=j.days;folder=j.folder;}
  body.replaceChildren(
    h('p',{class:'note',text:`Every decision you make in Agent Office, requests that expired without one, and approvals the session then acted on. Stored only on this PC${folder?' in '+folder:''}, kept for ${days} days. Commands from confidential sessions are never recorded.`+(LIVE?'':' Demo: entries are kept only while this page is open.')}),
    entries.length?h('div',{class:'loglist'},...entries.map(logEntry)):h('p',{class:'empty',text:'No decisions yet.'}));
}

/* ---------- troubleshooting ---------- */
async function runDoctor(){
  const body=$('doc-body');body.replaceChildren(h('p',{class:'note',text:'Checking…'}));$('doc-note').textContent='';$('dlg-doc').showModal();
  const j=await api('GET','/api/doctor');
  if(!j.ok){body.replaceChildren(h('p',{class:'note',text:'The self-check could not run: '+(j.error||'no answer from the connector')}));return;}
  body.replaceChildren(h('p',{class:'note',text:'Your user folder is shown as ~. The report has no prompts, commands, file names or project names, so you can send it for troubleshooting.'}),h('pre',{class:'args docrep',id:'doc-text',tabindex:'0'},j.text));
  $('doc-note').textContent=j.problems||j.warnings?`${j.problems} problem(s), ${j.warnings} warning(s)`:'Everything Agent Office needs is in place.';
}
async function exportSamples(btn){
  btn.disabled=true;const j=await api('POST','/api/export-samples',{});btn.disabled=false;
  toast(j.ok?'Samples saved':'Not saved',j.ok?`${j.sessions} session(s) saved to ${j.file}. ${j.skipped} confidential or excluded session(s) left out. Open the file to check it before sending it.`:(j.message||'The connector could not save the file.'));
}

/* ---------- unassigned sessions (live) ---------- */
let sigUn='',assignFor=null;
function renderUnassigned(){
  const list=LIVE&&STATE?STATE.sessions.filter(s=>!s.employeeId):[];
  $('unassigned').hidden=!LIVE;
  const sig=JSON.stringify([list.map(s=>[s.key,s.project,s.ts&&Math.floor(s.ts/30000),s.label]),assignFor&&assignFor.key,CONFIG.employees.map(e=>e.id+e.name)]);
  if(sig===sigUn||ptrDown)return;sigUn=sig;
  keepFocus($('ulist'),()=>[
    h('p',{class:'note',text:'Agent Office never guesses who a session belongs to. Assign each session, or a whole project, to an agent. Sessions stay here until you do.'}),
    list.length?null:h('p',{class:'empty',text:'No unassigned sessions.'}),
    ...list.map(s=>h('div',{class:'un'},
      h('div',{class:'unhead'},h('b',{text:s.providerName+(s.appLabel&&s.appLabel!==s.providerName?' · '+s.appLabel:'')}),h('span',{text:s.project||'unknown project'}),chip(s.status||'unknown')),
      h('p',{class:'srow2',text:[s.label,s.ts?ago(s.ts):'',s.observedModel].filter(Boolean).join(' · ')}),
      s.cwd?h('p',{class:'srow2 mono',text:s.cwd}):null,
      assignForm(s)))
  ]);
}
function assignForm(s){
  // A suggestion only: if exactly one agent is set to use this session's provider, pre-select them.
  // Nothing is assigned until the user clicks, so identity is never decided by the provider alone.
  const staff=CONFIG.employees.filter(e=>!e.founder),match=staff.filter(e=>e.provider&&e.provider===s.provider),hint=!s.employeeId&&match.length===1?match[0]:null;
  const opts=staff.map(e=>h('option',{value:e.id,text:empLabel(e)+(e.name?' ('+e.role+')':'')+(e===hint?' (suggested)':'')}));
  const selEl=h('select',{'data-k':'as-'+s.key,'aria-label':'Agent'},h('option',{value:'',text:'Choose an agent…'}),...opts);
  if(s.employeeId)selEl.value=s.employeeId;else if(hint)selEl.value=hint.id;
  const go=scope=>{if(!selEl.value){selEl.focus();return;}assign(s,selEl.value,scope);};
  return h('div',{class:'asg'},selEl,
    h('button',{class:'sm','data-k':'a1-'+s.key,onclick:()=>go('session')},'Assign this session'),
    h('button',{class:'sm','data-k':'a2-'+s.key,onclick:()=>go('project'),title:'Future sessions in the same folder go to this agent too'},'Assign this project'),
    h('button',{class:'sm ghost','data-k':'a3-'+s.key,onclick:()=>hideSession(s)},'Hide'),
    hint?h('p',{class:'note hint',text:`Suggested because ${empLabel(hint)} is the agent set to use ${providerName(s.provider)}. Nothing is assigned until you click.`}):null);
}
function openAssign(s){
  const d=$('dlg-assign');$('as-body').replaceChildren(h('p',{text:`${s.providerName} · ${s.project||'unknown project'}`}),h('p',{class:'note mono',text:'Session '+s.sessionId}),assignForm(s),
    h('button',{class:'sm ghost',onclick:()=>{assign(s,'','session');}},'Unassign'));
  d.showModal();
}
async function assign(s,employeeId,scope){
  const out=await api('POST','/api/assign',{sessionKey:s.key,employeeId,scope});
  if(out.ok){applyConfig(out.config);toast(employeeId?'Assigned':'Unassigned',employeeId?`${scope==='project'?'Project':'Session'} assigned to ${dname(empById(employeeId))}.`:'The session is unassigned.');const d=$('dlg-assign');if(d.open)d.close();}
  else toast('Not assigned',(out.errors||[out.message||'The connector refused the change.']).join(' '));
}
async function hideSession(s){
  if(!LIVE)return;const out=await api('POST','/api/exclude-session',{sessionKey:s.key});
  if(out.ok){applyConfig(out.config);toast('Session hidden','It is excluded until you show it again in Settings.');const d=$('dlg-assign');if(d.open)d.close();}
}

/* ---------- connections ---------- */
let sigConn='';
function renderConn(){
  const box=$('conn');
  if(!LIVE){renderGuide();return;}
  const src=STATE?STATE.sources:{},hk=STATE?STATE.hooks:null;
  const sig=JSON.stringify([online,src,hk,Math.floor(Date.now()/30000)]);if(sig===sigConn)return;sigConn=sig;
  const item=(name,ok,text)=>h('span',{class:'pill',title:text},h('i',{class:'dot '+(ok===true?'ok':ok===false?'no':'')}),h('b',{text:name}),h('span',{text}));
  const row=(p,name)=>{const s=src[p];if(!s)return item(name,null,'Unknown');return item(name,s.found,s.found?(s.sessions?`${s.sessions} session${s.sessions>1?'s':''}`:'Logs found')+(s.last?' · '+ago(s.last):''):'No logs found');};
  box.replaceChildren(...[
    item('Connector',online,online?'Connected on this PC':'Not connected. Is the Agent Office window still open?'),
    row('claude-code','Claude Code'),row('codex','Codex'),row('antigravity','Antigravity'),
    item('ChatGPT',null,'Not connected: no supported local interface'),
    hk?item('Claude Code hooks',hk.installed?(hk.current?true:false):null,hk.installed?(hk.current?'Installed':'Set up for another folder or an older version. Run Setup again.'):'Not installed (optional)'):null].filter(Boolean));
}

/* ---------- the demo's guide: what this is, and one request to answer ---------- */
function guideState(){
  const q=openReqs()[0];
  if(q){const a=byId(q.employeeId),who=empLabel(empById(q.employeeId));return{button:'Review the request',status:a&&here(a,'ask')?`${who} is at your desk and needs an answer.`:`${who} is walking to your office.`,open:q};}
  const last=DEMO_REQ.find(x=>x.decision&&Date.now()-x.decidedAt<20000);
  if(last)return{button:'Send me another',status:`You ${last.decision==='allow'?'approved':'denied'} it, so ${empLabel(empById(last.employeeId))} ${last.decision==='allow'?'runs the command':'looks for another way'}.`};
  return{button:'Send me a request',status:'Ask for a request to see how approval works.'};
}
function renderGuide(){
  const g=guideState();
  if($('g-go').textContent!==g.button)$('g-go').textContent=g.button;
  if($('g-status').textContent!==g.status)$('g-status').textContent=g.status;
}
function guideClick(){
  const g=guideState();if(g.open){select(g.open.employeeId);openRequest(g.open.id);return;}
  const a=main().find(x=>x.vocab.asks.length);if(!a)return;
  if(paused){paused=false;syncUI();}
  const q=pick(a.vocab.asks);a.q=[{k:'ask',label:'Wants to use '+q.tool,ask:q,d:60}];sel=a.id;startAct(a);renderGuide();$('guide').scrollIntoView({behavior:'smooth',block:'start'});
}

/* ---------- speech bubbles and name tags in the 3D view ---------- */
let youTag=null;
function overlay(){
  if(renderer&&me.m){if(!youTag){youTag=h('div',{class:'youtag'});tags.append(youTag);}const f=founder(),t=f.name||'You';if(youTag.textContent!==t)youTag.textContent=t;const [yx,yy]=project(me.x,1.72+me.m.body.position.y,me.y);youTag.style.left=yx+'px';youTag.style.top=yy+'px';}
  const seen=new Set();
  for(const a of agents){
    if(!a.act||a.act.k==='leave'||!renderer)continue;
    const ask=here(a,'ask')&&!a.approved;
    if(!bubbles&&!ask)continue;
    let el=bub.get(a);
    if(!el){el=h('div',{class:'bub'},h('b',null,h('i',{style:'background:'+a.tie}),h('em')),h('span'));
      el.addEventListener('click',()=>{const who=a.sub?a.parent:a;select(who.id);const q=openReqs().find(x=>x.employeeId===who.id);if(q)openRequest(q.id);});tags.append(el);bub.set(a,el);}
    seen.add(a);
    const [sx,sy]=project(a.x,2.06+(a.m?a.m.body.position.y:0),a.y);
    el._x=sx;el._y=sy;el.style.zIndex=ask?999:Math.round((a.x+a.y)*10);
    const nm=a.sub?'Helper · '+empLabel(a.parent.emp):empLabel(a.emp)+(ask?' needs you':''),lb=shownLabel(a);
    if(el._n!==nm){el.querySelector('em').textContent=nm;el._n=nm;}
    if(el._l!==lb){el.querySelector('span').textContent=lb;el._l=lb;}
    el.classList.toggle('ask',ask);el.title=ask?'Open the request':'';
  }
  for(const [a,el] of bub)if(!seen.has(a)){el.remove();bub.delete(a);}
  for(const a of main()){let tg=a.tagEl;const show=!bubbles&&SET.names&&!!renderer;if(!show){if(tg)tg.hidden=true;continue;}
    if(!tg){tg=a.tagEl=h('div',{class:'nametag'});tags.append(tg);}
    tg.hidden=false;const t=empLabel(a.emp);if(tg.textContent!==t)tg.textContent=t;tg.style.background=a.tag;const [nx,ny]=project(a.x,2.0+(a.m?a.m.body.position.y:0),a.y);tg.style.left=nx+'px';tg.style.top=ny+'px';}
  const placed=[],rw=$('room').clientWidth,inside=el=>{const m=el.offsetWidth/2+4;return Math.max(m,Math.min(rw-m,el._x));};   // labels stay inside the picture
  [...bub.values()].map(el=>({el,x:inside(el),y:el._y,w:el.offsetWidth,h:el.offsetHeight})).sort((p,q)=>q.y-p.y).forEach(b=>{
    for(let n=0;n<8;n++){const hit=placed.find(o=>Math.abs(o.x-b.x)<(o.w+b.w)/2+2&&b.y>o.y-o.h-2&&b.y-b.h<o.y+2);if(!hit)break;b.y=hit.y-hit.h-6;}
    placed.push(b);b.el.style.left=b.x+'px';b.el.style.top=b.y+'px';
  });
}

/* ---------- saving the organisation config ---------- */
function applyConfig(c){
  const n=ORG.normalize(c);CONFIG=n;
  if(!LIVE){try{localStorage.setItem('agentOffice.demoConfig.v1',JSON.stringify(n));}catch(e){}}
  syncAgents();refreshPeople();sigRoster=sigDetail=sigQueue=sigUn='';updateRoster();renderDetail();renderQueue();renderUnassigned();if(typeof paintSign==='function')paintSign();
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

/* ---------- agent manager ---------- */
let EDIT=null,mgrSel=null;
const field=(label,input,help)=>h('label',{class:'fld'},h('span',{text:label}),input,help?h('small',{text:help}):null);
function openManager(){EDIT=ORG.clone(CONFIG);mgrSel=(byId(sel)&&sel)||EDIT.employees[0].id;renderMgr();$('dlg-emp').showModal();}
function nextId(){let n=0;for(const e of EDIT.employees){const m=/^employee-(\d+)$/.exec(e.id);if(m)n=Math.max(n,+m[1]);}return 'employee-'+Math.max(n+1,EDIT.employees.length);}
function freeDesk(){for(let i=0;i<ORG.DESKS;i++)if(!EDIT.employees.some(e=>e.desk===i))return i;return null;}
function renderMgr(){
  const e=EDIT.employees.find(x=>x.id===mgrSel)||EDIT.employees[0];mgrSel=e&&e.id;
  const errs=ORG.validate(ORG.normalize(EDIT));
  const list=h('div',{class:'mlist',role:'listbox','aria-label':'Agents'},...EDIT.employees.map(x=>h('button',{class:'mitem'+(x===e?' sel':''),role:'option','aria-selected':String(x===e),'data-k':'mi-'+x.id,onclick:()=>{mgrSel=x.id;renderMgr();}},
    h('span',{class:'sw',style:'background:'+x.appearance.tie}),h('span',null,h('b',{text:empLabel(x)}),h('small',{text:x.name?x.role:''})))),
    h('button',{class:'sm','data-k':'m-add',onclick:()=>{const id=nextId();EDIT.employees.push({id,name:'',role:'New role',founder:false,provider:'',model:'',assignment:'',desk:freeDesk(),confidential:false,appearance:{...ORG.DEFAULT_CONFIG.employees[2].appearance,tie:'#'+Math.floor(Math.random()*0xffffff).toString(16).padStart(6,'0')}});mgrSel=id;renderMgr();}},'+ Add agent'));
  const form=h('div',{class:'mform'});
  if(e){
    const inp=(key,obj,attrs)=>{const el=h('input',{value:obj[key]==null?'':obj[key],'data-k':'f-'+key,...attrs});if(key!=='id'||obj!==e)el.addEventListener('input',()=>{obj[key]=el.type==='checkbox'?el.checked:el.value;refreshMgrErrors();});if(el.type==='checkbox')el.checked=!!obj[key];return el;};
    const sel_=(key,obj,opts,num)=>{const el=h('select',{'data-k':'f-'+key},...opts.map(([v,t])=>h('option',{value:v,text:t})));el.value=obj[key]==null?'':String(obj[key]);el.addEventListener('change',()=>{obj[key]=num?(el.value===''?null:+el.value):el.value;refreshMgrErrors();});return el;};
    const rules=EDIT.assignments.filter(r=>r.employeeId===e.id);
    form.append(
      h('h3',{text:e.founder?'You':'Agent'}),
      h('div',{class:'grid2'},
        field('Internal ID',inp('id',e,{maxlength:'20',autocomplete:'off',spellcheck:'false'}),'Not shown in the office. It keeps sessions linked when you rename someone.'),
        field('Name',inp('name',e,{maxlength:'40',autocomplete:'off',placeholder:'Optional'})),
        field('Role',inp('role',e,{maxlength:'60'})),
        e.founder?field('Desk',h('input',{value:'Corner office',disabled:true})):field('Desk',sel_('desk',e,[['','No desk (not shown in the office)'],...Array.from({length:ORG.DESKS},(_,i)=>[String(i),'Desk '+(i+1)])],true)),
        e.founder?null:field('AI provider',sel_('provider',e,[['','Not set'],...Object.entries(ORG.PROVIDERS)]),'For display only. Sessions are linked by the rules below, never by provider.'),
        e.founder?null:field('Model',inp('model',e,{maxlength:'80',placeholder:'For example claude-opus-5-5'}),'As configured. The model seen in session logs is shown separately.'),
        e.founder?null:field('Current assignment',inp('assignment',e,{maxlength:'200',placeholder:'What they are working on'}))),
      e.founder?null:h('label',{class:'chk'},inp('confidential',e,{type:'checkbox'}),h('span',null,'Confidential',h('small',{text:'Hide prompts, commands, files and folders for every session of this agent, for example advisory conversations.'}))),
      h('h4',{text:'Appearance'}),
      h('div',{class:'grid4'},
        field('Suit',inp('suit',e.appearance,{type:'color'})),field('Tie',inp('tie',e.appearance,{type:'color'})),
        field('Hair',inp('hair',e.appearance,{type:'color'})),field('Skin',inp('skin',e.appearance,{type:'color'})),
        field('Hairstyle',sel_('hairStyle',e.appearance,ORG.HAIR_STYLES.map(s=>[s,s[0].toUpperCase()+s.slice(1)])))),
      h('div',{class:'chks'},h('label',{class:'chk'},inp('beard',e.appearance,{type:'checkbox'}),'Beard'),h('label',{class:'chk'},inp('glasses',e.appearance,{type:'checkbox'}),'Glasses'),h('label',{class:'chk'},inp('skirt',e.appearance,{type:'checkbox'}),'Skirt suit')),
      e.founder?null:h('h4',{text:'Which sessions belong to this agent'}),
      e.founder?null:h('p',{class:'note',text:'Add a project folder (a name like demo-api, or a path like C:\\code\\demo) or a single session ID. Use * as a wildcard. You can also assign sessions straight from the Unassigned sessions list.'}),
      e.founder?null:h('div',{class:'rules'},...rules.map(r=>{
        const kind=h('select',{'aria-label':'Rule type'},h('option',{value:'project',text:'Project'}),h('option',{value:'session',text:'Session ID'}));kind.value=r.sessionId?'session':'project';
        const val=h('input',{value:r.sessionId||r.project,'aria-label':'Project or session','spellcheck':'false',placeholder:'demo-api'});
        const prov=h('select',{'aria-label':'Only for provider'},h('option',{value:'',text:'Any provider'}),...Object.entries(ORG.PROVIDERS).map(([v,t])=>h('option',{value:v,text:'Only '+t})));prov.value=r.provider||'';
        const upd=()=>{if(kind.value==='session'){r.sessionId=val.value.trim();r.project='';}else{r.project=val.value.trim();r.sessionId='';}r.provider=prov.value;refreshMgrErrors();};
        kind.addEventListener('change',upd);val.addEventListener('input',upd);prov.addEventListener('change',upd);
        return h('div',{class:'rule'},kind,val,prov,h('button',{class:'sm ghost','aria-label':'Remove rule',onclick:()=>{EDIT.assignments.splice(EDIT.assignments.indexOf(r),1);renderMgr();}},'Remove'));
      }),h('button',{class:'sm','data-k':'r-add',onclick:()=>{EDIT.assignments.push({employeeId:e.id,project:'',sessionId:'',provider:''});renderMgr();}},'+ Add rule')),
      e.founder?h('p',{class:'note',text:'This is you, in the corner office.'}):
        h('div',{class:'danger'},h('button',{class:'sm ghost','data-k':'m-del',onclick:ev=>{const b=ev.currentTarget;if(b.dataset.arm!=='1'){b.dataset.arm='1';b.textContent=`Click again to remove ${e.id}`;setTimeout(()=>{if(b.isConnected){b.dataset.arm='';b.textContent='Remove agent';}},5000);return;}
          EDIT.employees.splice(EDIT.employees.indexOf(e),1);EDIT.assignments=EDIT.assignments.filter(r=>r.employeeId!==e.id);mgrSel=null;renderMgr();}},'Remove agent'),
          h('small',{class:'note',text:' Removes them from Agent Office only. Their sessions become unassigned.'})));
  }
  $('mgr-body').replaceChildren(list,form);
  // keep rule agent IDs in step when the ID field changes
  const idEl=form.querySelector('[data-k="f-id"]');if(idEl){let prev=e.id;idEl.addEventListener('input',()=>{const nv=idEl.value.toLowerCase();for(const r of EDIT.assignments)if(r.employeeId===prev)r.employeeId=nv;e.id=nv;mgrSel=nv;prev=nv;refreshMgrErrors();});}
  refreshMgrErrors(errs);
}
function refreshMgrErrors(errs){
  errs=errs||ORG.validate(ORG.normalize(EDIT));
  $('mgr-errs').replaceChildren(...errs.map(t=>h('li',{text:t})));$('mgr-save').disabled=!!errs.length;
}
async function saveMgr(){
  const out=await saveConfig(EDIT);
  if(out.ok){$('dlg-emp').close();toast('Agents saved',LIVE?'Saved to the Agent Office connector on this PC.':'Saved in this browser (demo).');}
  else $('mgr-errs').replaceChildren(...(out.errors||[out.message||'Could not save.']).map(t=>h('li',{text:t})));
}

/* ---------- settings ---------- */
let SEDIT=null;
function openSettings(){
  SEDIT=ORG.clone(CONFIG);
  const pref=(key,label,help,after)=>{const el=h('input',{type:'checkbox',id:'p-'+key});el.checked=!!SET[key];el.addEventListener('change',()=>{SET[key]=el.checked;savePrefs();if(after)after(el);});return h('label',{class:'chk'},el,h('span',null,label,help?h('small',{text:help}):null));};
  const cfgChk=(obj,key,label,help,guard)=>{const el=h('input',{type:'checkbox'});el.checked=!!obj[key];el.addEventListener('change',()=>{if(guard&&el.checked&&!guard(el)){el.checked=false;return;}obj[key]=el.checked;});return h('label',{class:'chk'},el,h('span',null,label,help?h('small',{text:help}):null));};
  const area=(key,label,help)=>{const el=h('textarea',{rows:'3',spellcheck:'false','aria-label':label});el.value=SEDIT.sources[key].join('\n');el.addEventListener('input',()=>{SEDIT.sources[key]=el.value.split('\n').map(s=>s.trim()).filter(Boolean);});return field(label,el,help);};
  const ret=h('input',{type:'number',min:'1',max:'365',value:SEDIT.retentionDays});ret.addEventListener('input',()=>{SEDIT.retentionDays=parseInt(ret.value,10)||0;});
  const dret=h('input',{type:'number',min:'1',max:'3650',value:SEDIT.decisionLogDays});dret.addEventListener('input',()=>{SEDIT.decisionLogDays=parseInt(dret.value,10)||0;});
  const ddel=h('button',{class:'sm ghost',onclick:async ev=>{const b=ev.currentTarget;if(b.dataset.arm!=='1'){b.dataset.arm='1';b.textContent='Click again to delete the decision log';setTimeout(()=>{if(b.isConnected){b.dataset.arm='';b.textContent='Delete decision log now';}},5000);return;}
    if(LIVE){const out=await api('POST','/api/decisions/delete',{});toast(out.ok?'Decision log deleted':'Not deleted',out.ok?`${out.deleted} file${out.deleted===1?'':'s'} removed.`:'The connector refused the request.');}else{DEMO_LOG.length=0;toast('Decision log deleted','The demo log was cleared.');}
    b.dataset.arm='';b.textContent='Delete decision log now';}},'Delete decision log now');
  const del=h('button',{class:'sm ghost',onclick:async ev=>{const b=ev.currentTarget;if(b.dataset.arm!=='1'){b.dataset.arm='1';b.textContent='Click again to delete all history';setTimeout(()=>{if(b.isConnected){b.dataset.arm='';b.textContent='Delete activity history now';}},5000);return;}
    if(LIVE){const out=await api('POST','/api/history/delete',{});toast(out.ok?'History deleted':'Not deleted',out.ok?`${out.deleted} file${out.deleted===1?'':'s'} removed.`:'The connector refused the request.');HISTORY={employees:{}};}
    else{for(const a of main())a.tl=[];toast('History deleted','The demo timeline was cleared.');}
    b.dataset.arm='';b.textContent='Delete activity history now';sigDetail='';}},'Delete activity history now');
  const approveGuard=()=>{const ok=$('ap-ack');if(ok&&ok.checked)return true;$('ap-ackrow').hidden=false;toast('Confirm first','Tick the box that explains what approving from the office does.');return false;};
  const excl=SEDIT.sources.excludeSessions;
  $('set-body').replaceChildren(
    h('section',null,h('h3',{text:'This browser'}),
      pref('sound','Sound when someone needs you'),pref('doneChime','Sound when a task finishes'),
      pref('desktop','Desktop notifications','Shown only when this tab is in the background. They say who needs you, never what the request is.',el=>{if(el.checked&&'Notification' in window&&Notification.permission==='default')Notification.requestPermission();}),
      pref('names','Name tags when speech bubbles are off'),
      pref('lowPower','Low-power mode','Fewer frames, no shadows and a lower resolution, for laptops on battery.',()=>applyLow())),
    h('section',null,h('h3',{text:'Privacy'}),
      cfgChk(SEDIT.privacy,'mode','Privacy mode','Hide prompts, commands, file names and folders everywhere. Requests stay hidden until you choose to show one.'),
      cfgChk(SEDIT.privacy,'hideProjects','Hide project names'),
      area('include','Only include these projects','One per line. Leave empty to include everything. Folder names or paths, * as wildcard.'),
      area('exclude','Never include these projects','Agent Office ignores these sessions completely.'),
      area('confidential','Treat these projects as confidential','Shown in the office, but without prompts, commands, files or folders. Use this for quarantined research.'),
      excl.length?h('div',null,h('h4',{text:'Hidden sessions'}),...excl.map(k=>h('div',{class:'rule'},h('span',{class:'mono',text:k}),h('button',{class:'sm',onclick:ev=>{excl.splice(excl.indexOf(k),1);ev.currentTarget.parentNode.remove();}},'Show again')))):null),
    h('section',null,h('h3',{text:'History'}),field('Keep activity history for (days)',ret,'History is stored only on this PC, in the Agent Office data folder.'),del,
      field('Keep the decision log for (days)',dret,'A record of your approvals and denials, on this PC only. Default 90 days.'),ddel),
    h('section',null,h('h3',{text:'Approvals'}),
      LIVE?cfgChk(SEDIT,'approveFromOffice','Approve from your office','Off by default. When on, Claude Code waits up to 100 seconds for your decision in Agent Office, then asks in its own window as usual.',approveGuard)
        :h('p',{class:'note',text:'In the demo, approvals are simulated. In the live office, this setting lets you answer Claude Code requests from here.'}),
      LIVE?h('label',{class:'chk',id:'ap-ackrow',hidden:!!SEDIT.approveFromOffice},h('input',{type:'checkbox',id:'ap-ack'}),h('span',null,'I understand that approving here lets the agent run the exact command shown, on my PC.')):null,
      h('p',{class:'note',text:'Agent Office never approves anything by itself. Every decision needs two clicks, is tied to one session and one exact command, and can only be used once.'})),
    h('section',null,h('h3',{text:'Troubleshooting'}),
      LIVE?[h('div',{class:'srow3'},h('button',{class:'sm',onclick:runDoctor},'Run self-check'),h('button',{class:'sm',onclick:ev=>exportSamples(ev.currentTarget)},'Save anonymised log samples')),
        h('p',{class:'note',text:'The self-check looks at everything Agent Office needs. Log samples keep only the structure of recent logs (no text, names, folders or command arguments), skip confidential and excluded sessions, and are saved in the diagnostics folder next to Agent Office. Nothing is sent anywhere.'})]
        :h('p',{class:'note',text:'Available in the live office. You can also double-click Check Agent Office.cmd.'})));
  $('set-errs').replaceChildren();$('dlg-set').showModal();
}
async function saveSettings(){
  const out=await saveConfig(SEDIT);
  if(out.ok){$('dlg-set').close();toast('Settings saved',LIVE?'Saved to the Agent Office connector on this PC.':'Saved in this browser (demo).');}
  else $('set-errs').replaceChildren(...(out.errors||[out.message||'Could not save.']).map(t=>h('li',{text:t})));
}
function applyLow(){if(!renderer)return;renderer.setPixelRatio(SET.lowPower?1:Math.min(2,window.devicePixelRatio||1));sun.castShadow=!SET.lowPower;fit();}

/* ---------- static controls ---------- */
function initUI(){
  $('b-emp').addEventListener('click',openManager);$('b-set').addEventListener('click',openSettings);
  $('b-queue').addEventListener('click',()=>{const q=openReqs()[0];if(q)openRequest(q.id);$('queue').scrollIntoView({behavior:'smooth',block:'start'});});
  $('mgr-save').addEventListener('click',saveMgr);$('doc-copy').addEventListener('click',async()=>{const t=$('doc-text');if(!t)return;try{await navigator.clipboard.writeText(t.textContent);toast('Copied','The self-check report is on the clipboard.');}catch(e){const r=document.createRange();r.selectNodeContents(t);const s=getSelection();s.removeAllRanges();s.addRange(r);toast('Select and copy','The report is selected. Press Ctrl+C.');}});$('b-log').addEventListener('click',openDecisionLog);$('set-save').addEventListener('click',saveSettings);
  for(const d of document.querySelectorAll('dialog'))d.addEventListener('click',ev=>{if(ev.target===d)d.close();});
  for(const b of document.querySelectorAll('[data-close]'))b.addEventListener('click',()=>b.closest('dialog').close());
  $('bubs').addEventListener('click',()=>{bubbles=!bubbles;syncUI();});
  $('play').addEventListener('click',()=>{paused=!paused;syncUI();});
  $('speed').addEventListener('click',ev=>{const b=ev.target.closest('button');if(!b)return;speed=+b.dataset.s;syncUI();});
  $('acts').addEventListener('click',ev=>{const b=ev.target.closest('button');if(!b)return;const a=byId(sel);if(!a||a.live)return;const k=b.dataset.k,v=a.vocab;
    const lab={think:'New task: '+pick(v.tasks),plan:'Planning the steps',read:'Reading '+pick(v.files.length?v.files:['notes.md']),edit:'Editing '+pick(v.files.length?v.files:['notes.md']),run:'Running '+pick(v.cmds.length?v.cmds:['npm test']),web:pick(v.web),idle:'Coffee break'}[k];
    if(k==='ask'){const q=pick(v.asks.length?v.asks:VOCAB.engineer.asks);a.q=[{k:'ask',label:'Wants to use '+q.tool,ask:q,d:60}];}else a.q=[{k,label:lab,d:k==='idle'?12:6}];
    for(const q of DEMO_REQ)if(q.employeeId===a.id&&isOpen(q)){q.state='expired';q.note='Replaced by a new demo action.';}if(a.sessions[0])a.sessions[0].pending=0;
    startAct(a);});
  $('demo').hidden=LIVE;$('play').hidden=LIVE;$('speed').hidden=LIVE;
  $('mode').textContent=LIVE?'Live · connected to this PC':'Demo · simulated activity';
  $('guide').hidden=LIVE;$('conn').hidden=!LIVE;$('g-go').addEventListener('click',guideClick);
  if(!LIVE)$('org').textContent='Online demo';
}
function syncUI(){
  $('bubs').setAttribute('aria-pressed',String(bubbles));
  $('play').setAttribute('aria-pressed',String(paused));$('play').textContent=paused?'Resume':'Pause';
  for(const b of $('speed').querySelectorAll('button'))b.setAttribute('aria-pressed',String(+b.dataset.s===speed));
}
