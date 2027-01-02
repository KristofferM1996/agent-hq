// Agent Office interface: the team list and the details of one agent.
// Built with h(), which sets text as text, never as HTML.
/* ---------- team roster ---------- */
let sigRoster='';
function updateRoster(){
  const list=team(),sig=JSON.stringify(list.map(a=>[a.id,a.name,a.role,a.tag,a.status,sureOf(a.primary),shownLabel(a),a.emp.provider,a.emp.model,a.emp.assignment,sessionsOf(a).length,openReqs().filter(q=>q.employeeId===a.id).length,sel===a.id,a.primary&&a.primary.observedModel]));
  if(sig===sigRoster||ptrDown)return;sigRoster=sig;
  keepFocus($('roster'),()=>list.map(a=>{
    const e=a.emp,n=sessionsOf(a).length,open=openReqs().filter(q=>q.employeeId===a.id),p=a.primary;
    const model=(p&&p.observedModel)||e.model,provider=providerName((p&&p.provider)||e.provider);
    const about=[e.name?roleName(e.role):'',e.name&&provider.includes(e.name)?'':provider,model,a.away?tr('no desk'):'',n>1?tr('{n} sessions',{n}):n?tr('1 session'):tr('No sessions')];
    return h('div',{class:'card'+(sel===a.id?' sel':'')},
      h('button',{class:'pick',type:'button','data-k':'card-'+a.id,'aria-pressed':String(sel===a.id),onclick:()=>select(a.id)},
        h('span',{class:'sw',style:'background:'+a.tie}),
        h('span',{class:'who'},h('span',{class:'nm',text:empLabel(e)}),e.confidential?h('span',{class:'eid',text:tr('Confidential')}):null),
        sureChip(a.status,sureOf(p)),
        h('span',{class:'lb',text:shownLabel(a)}),
        h('span',{class:'src',text:about.filter(Boolean).join(' · ')})),
      open.length?h('button',{class:'rv',type:'button','data-k':'rv-'+a.id,onclick:()=>{select(a.id);openRequest(open[0].id);}},open.length>1?tr('Review requests ({n})',{n:open.length}):tr('Review request')):null);
  }));
}
function select(id){
  if(!person(id))return;if(sel!==id)histDay='';sel=id;sigRoster='';sigDetail='';updateRoster();renderDetail();
  if(matchMedia('(max-width:1080px)').matches)$('detail').scrollIntoView({behavior:'smooth',block:'nearest'});
}

/* ---------- agent detail ---------- */
let sigDetail='',histDay='';         // the earlier day shown in the timeline; empty means today
const dayCache=new Map();
function renderDetail(){
  if(COMPACT)return;
  const a=person(sel),box=$('detail');
  if(!a){box.replaceChildren(h('p',{class:'note',text:tr('Select an agent to see their details.')}));return;}
  const e=a.emp,ss=sessionsOf(a),p=a.primary,open=REQS().filter(q=>q.employeeId===a.id),priv=CONFIG.privacy.mode||e.confidential;
  const day=histDay,today=LIVE?((HISTORY.employees||{})[a.id]||[]):a.tl,bars=day?(LIVE?((dayCache.get(day)||{}).employees||{})[a.id]||[]:demoDay(a,day).bars):today;
  const sig=JSON.stringify([a.id,e,a.status,shownLabel(a),ss.map(s=>[s.key,s.status||ST.sessionStatus(s,Date.now()),s.label,s.ts,s.pending,s.project,s.cwd,s.completions,s.failures,s.files.length,s.events.length&&s.events[0].seq,s.observedModel,s.visibility,sureOf(s)]),open.map(q=>[q.id,q.state]),bars.length,day,HISTORY_DAYS.length,priv,Math.floor(Date.now()/30000),a.hist.length]);
  if(sig===sigDetail||ptrDown)return;sigDetail=sig;
  const last=Math.max(0,...ss.map(s=>s.ts||0));
  const completions=ss.reduce((n,s)=>n+(s.completions||0),0),failures=ss.reduce((n,s)=>n+(s.failures||0),0);
  const models=[...new Set(ss.map(s=>s.observedModel).filter(Boolean))];
  const files=priv?[]:ss.flatMap(s=>s.files.map(f=>({...f,proj:s.project}))).sort((x,y)=>y.ts-x.ts).slice(0,12);
  const events=ss.flatMap(s=>s.events.map(ev=>({...ev,prov:s.providerName,proj:s.project}))).sort((x,y)=>y.ts-x.ts).slice(0,12);
  const row=(k,...v)=>[h('dt',{text:tr(k)}),h('dd',null,...v)];
  keepFocus(box,()=>[
    h('div',{class:'dhead'},h('span',{class:'sw',style:'background:'+a.tie}),h('div',null,e.confidential?h('p',{class:'eid',text:tr('Confidential')}):null,h('h3',{text:empLabel(e)}),e.name?h('p',{class:'role',text:roleName(e.role)}):null),sureChip(a.status,sureOf(p))),
    h('p',{class:'dnow',text:shownLabel(a)}),
    h('dl',{class:'facts'},
      row('Provider',(p?p.providerName:providerName(e.provider))+(p&&e.provider&&p.provider!==e.provider?' '+tr('(configured: {name})',{name:providerName(e.provider)}):'')),
      row('Model',models.length?h('span',null,models.join(', '),h('small',{text:' '+tr('from session logs')})):e.model?h('span',null,e.model,h('small',{text:' '+tr('as configured, not verified')})):h('span',{class:'mute',text:tr('Not reported')})),
      row('Assignment',e.assignment||h('span',{class:'mute',text:tr('None set')})),
      p?row('How sure',h('span',{text:tr(SURE[sureOf(p)])})):[],
      row('Project',p?(projectName(p.project)||tr('Unknown')):h('span',{class:'mute',text:'—'}),p&&p.cwd&&!priv?h('small',{class:'path',text:p.cwd}):null),
      row('Last activity',last?`${hm(last)} · ${ago(last)}`:h('span',{class:'mute',text:tr('None yet')})),
      row('Outcomes',tr('{done} completed · {failed} failed',{done:completions,failed:failures}),h('small',{text:' '+tr('seen in logs since Agent Office started')}))),
    open.filter(isOpen).length?h('div',{class:'dreqs'},h('h4',{text:tr('Waiting for you')}),...open.filter(isOpen).map(q=>h('button',{class:'rq','data-k':'dq-'+q.id,onclick:()=>openRequest(q.id)},h('b',{text:tl(q.label)}),h('span',{text:`${q.providerName} · ${projectName(q.project)||tr('unknown project')} · ${hm(q.createdAt)}`})))):null,
    h('h4',{text:tr('Sessions ({n})',{n:ss.length})}),
    ss.length?h('ul',{class:'sess'},...ss.map(s=>{const stt=s.status||ST.sessionStatus(s,Date.now());return h('li',null,
      h('div',{class:'srow1'},h('b',{text:s.providerName+(s.appLabel&&s.appLabel!==s.providerName?' · '+s.appLabel:'')}),sureChip(stt,sureOf(s))),
      h('div',{class:'srow2',text:[projectName(s.project)||tr('unknown project'),s.observedModel,s.ts?ago(s.ts):'',s.pending?tr('{n} open',{n:s.pending}):''].filter(Boolean).join(' · ')}),
      h('div',{class:'srow2 mono',text:tr('Session')+' '+shortId(s.sessionId),title:s.sessionId}),
      s.visibility==='unverified'?h('p',{class:'note',text:tr('The folder is not known yet, so the content stays hidden until your privacy rules can be checked.')}):null,
      LIVE?h('div',{class:'srow3'},h('button',{class:'sm','data-k':'ra-'+s.key,onclick:()=>openAssign(s)},tr('Reassign')),h('button',{class:'sm','data-k':'hx-'+s.key,onclick:()=>hideSession(s)},tr('Hide this session'))):null);})):h('p',{class:'note',text:e.provider==='chatgpt'?tr('ChatGPT has no supported way to connect to Agent Office yet, so this agent shows as disconnected. You can switch them to another tool in Agents.'):LIVE?tr('No sessions are assigned to this agent yet. Assign one from Unassigned sessions, or add a project rule in Agents.'):tr('No sessions.')}),
    h('h4',{text:tr('Recent files')}),
    priv?h('p',{class:'note',text:e.confidential?tr('Hidden: this agent is confidential.'):tr('Hidden by privacy mode.')}):files.length?h('div',{class:'chips'},...files.map(f=>h('span',{title:tr(f.op==='edit'?'Edited at {time}':'Read at {time}',{time:hm(f.ts)})+(f.proj?' · '+f.proj:'')},h('em',{text:f.op==='edit'?'✎ ':''}),f.name))):h('p',{class:'note',text:tr('None yet.')}),
    h('div',{class:'phead'},h('h4',{text:tr('Estimated activity')}),dayPicker()),
    timeline(bars,day),
    compareDays(a),
    h('p',{class:'note',text:tr('Estimated from log timestamps and sampled every 15 seconds. It is not a measure of productivity.')}),
    h('h4',{text:tr('Recent activity')}),
    events.length?h('ol',{class:'dlog'},...events.map(ev=>h('li',null,h('time',{text:hm(ev.ts)}),h('span',{text:tl(ev.label)}),ss.length>1?h('small',{text:ev.prov}):null))):h('p',{class:'note',text:tr('Nothing yet.')})
  ]);
}
// The last ten hours of today, or the part of an earlier day that had activity.
function timeline(list,day){
  const seen=list.filter(x=>x[0]!=='off'),now=Date.now(),midnight=new Date();midnight.setHours(0,0,0,0);
  let t0=Math.max(midnight.getTime(),now-10*3600e3),t1=now;
  if(day&&seen.length){t0=pt(seen[0][1]);t1=Math.max(t0+60e3,pt(seen[seen.length-1][2]));}
  const span=Math.max(1,t1-t0),bar=h('div',{class:'tl',role:'img','aria-label':day?tr('Estimated activity on {day}',{day:dayName(day)}):tr('Estimated activity today')});
  for(const [b,from,to] of seen){const s=pt(from),e=Math.min(t1,pt(to));if(e<t0)continue;const x=Math.max(0,(s-t0)/span),w=Math.max(.004,(e-Math.max(s,t0))/span);bar.append(h('span',{class:'b-'+b,style:`left:${(x*100).toFixed(2)}%;width:${(w*100).toFixed(2)}%`}));}
  return h('div',null,bar,h('div',{class:'tlx'},h('span',{text:hm(t0+SKEW)}),day&&!seen.length?h('span',{text:tr('Nothing was recorded.')}):null,h('span',{text:day?hm(t1+SKEW):tr('now')})),
    h('div',{class:'tlk'},h('span',null,h('i',{class:'b-active'}),tr('Active')),h('span',null,h('i',{class:'b-waiting'}),tr('Waiting for you')),h('span',null,h('i',{class:'b-blocked'}),tr('Blocked')),h('span',null,h('i',{class:'b-idle'}),tr('Idle'))));
}

/* ---------- earlier days ---------- */
const dayName=d=>new Date(d+'T12:00').toLocaleDateString(LANG==='no'?'nb-NO':'en-GB',{weekday:'short',day:'numeric',month:'short'});
const dayKey=t=>{const d=new Date(t);return d.getFullYear()+'-'+two(d.getMonth()+1)+'-'+two(d.getDate());};
// Made-up days for the demo, the same every time the page is open.
const DEMO_DAYS=Array.from({length:5},(_,i)=>dayKey(Date.now()-(i+1)*864e5));
function demoDay(a,day){
  let n=7;for(const c of a.id+day)n=(n*31+c.charCodeAt(0))%2147483647||7;
  const rnd=()=>(n=n*16807%2147483647)/2147483647,bars=[],end=new Date(day+'T16:30').getTime();
  for(let at=new Date(day+'T08:00').getTime()+rnd()*36e5;at<end;){const q=rnd(),to=Math.min(end,at+(q<.55?10+rnd()*45:3+rnd()*22)*60e3);bars.push([q<.55?'active':q<.68?'waiting':q<.76?'blocked':'idle',at,to]);at=to;}
  return{bars,sum:{...ST.sumDay(bars),completions:2+Math.floor(rnd()*6),failures:Math.floor(rnd()*4)}};
}
const historyDays=()=>LIVE?HISTORY_DAYS.map(d=>d.day).filter(d=>d!==HISTORY.day):DEMO_DAYS;
function dayPicker(){
  const el=h('select',{'data-k':'hist-day','aria-label':tr('Day')},h('option',{value:'',text:tr('Today')}),...historyDays().map(d=>h('option',{value:d,text:dayName(d)})));
  el.value=histDay;if(el.selectedIndex<0)el.value=histDay='';
  el.addEventListener('change',()=>showDay(el.value));
  return el;
}
async function showDay(day){
  if(LIVE&&day&&!dayCache.has(day)){
    const j=await api('GET','/api/history?day='+encodeURIComponent(day));
    if(!j.employees){toast(tr('Not loaded'),tr('The history for that day could not be read.'));return;}
    dayCache.set(day,j);
  }
  histDay=day;sigDetail='';renderDetail();
}
let compareOpen=false;
function compareDays(a){
  const rows=LIVE?HISTORY_DAYS.map(d=>[d.day,d.agents[a.id]]):[[dayKey(Date.now()),{...ST.sumDay(a.tl),completions:a.sessions.reduce((n,s)=>n+s.completions,0),failures:a.sessions.reduce((n,s)=>n+s.failures,0)}],...DEMO_DAYS.map(d=>[d,demoDay(a,d).sum])];
  const list=rows.filter(r=>r[1]).slice(0,14);if(list.length<2)return null;
  const time=ms=>ms>=60e3?fmtT(ms/1000):ms>0?'<1m':'–',most=Math.max(1,...list.map(r=>r[1].active));
  return h('details',{class:'cmp',open:compareOpen,ontoggle:ev=>{compareOpen=ev.currentTarget.open;}},h('summary',{'data-k':'cmp',text:tr('Compare days')}),
    h('table',null,h('thead',null,h('tr',null,...['Day',tr('Active'),tr('Waiting for you'),tr('Blocked'),tr('Finished'),tr('Failed')].map(x=>h('th',{scope:'col',text:tr(x)})))),
      h('tbody',null,...list.map(([d,x])=>h('tr',null,h('th',{scope:'row',text:dayName(d)}),h('td',null,h('i',{class:'meter',style:`width:${Math.round(x.active/most*40)}px`}),time(x.active)),h('td',{text:time(x.waiting)}),h('td',{text:time(x.blocked)}),h('td',{text:x.completions}),h('td',{text:x.failures}))))));
}
