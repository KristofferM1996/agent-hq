// Agent Office interface: unassigned sessions, the connection bar and the demo's guide.
// Built with h(), which sets text as text, never as HTML.
/* ---------- unassigned sessions (live) ---------- */
let sigUn='',assignFor=null;
function renderUnassigned(){
  const list=LIVE&&STATE?STATE.sessions.filter(s=>!s.employeeId):[];
  $('unassigned').hidden=!LIVE;
  const sig=JSON.stringify([list.map(s=>[s.key,s.project,s.ts&&Math.floor(s.ts/30000),s.label]),assignFor&&assignFor.key,CONFIG.employees.map(e=>e.id+e.name)]);
  if(sig===sigUn||ptrDown)return;sigUn=sig;
  keepFocus($('ulist'),()=>[
    h('p',{class:'note',text:tr('Agent Office never guesses who a session belongs to. Assign each session, or a whole project, to an agent. Sessions stay here until you do.')}),
    list.length?null:h('p',{class:'empty',text:tr('No unassigned sessions.')}),
    ...list.map(s=>h('div',{class:'un'},
      h('div',{class:'unhead'},h('b',{text:s.providerName+(s.appLabel&&s.appLabel!==s.providerName?' · '+s.appLabel:'')}),h('span',{text:projectName(s.project)||tr('unknown project')}),sureChip(s.status||'unknown',sureOf(s))),
      h('p',{class:'srow2',text:[tl(s.label),s.ts?ago(s.ts):'',s.observedModel].filter(Boolean).join(' · ')}),
      s.cwd?h('p',{class:'srow2 mono',text:s.cwd}):null,
      assignForm(s)))
  ]);
}
function assignForm(s){
  // A suggestion only: if exactly one agent is set to use this session's provider, pre-select them.
  // Nothing is assigned until the user clicks, so identity is never decided by the provider alone.
  const staff=CONFIG.employees.filter(e=>!e.founder),match=staff.filter(e=>e.provider&&e.provider===s.provider),hint=!s.employeeId&&match.length===1?match[0]:null;
  const opts=staff.map(e=>h('option',{value:e.id,text:empLabel(e)+(e.name?' ('+roleName(e.role)+')':'')+(e===hint?' '+tr('(suggested)'):'')}));
  const selEl=h('select',{'data-k':'as-'+s.key,'aria-label':tr('Agent')},h('option',{value:'',text:tr('Choose an agent…')}),...opts);
  if(s.employeeId)selEl.value=s.employeeId;else if(hint)selEl.value=hint.id;
  const go=scope=>{if(!selEl.value){selEl.focus();return;}assign(s,selEl.value,scope);};
  return h('div',{class:'asg'},selEl,
    h('button',{class:'sm','data-k':'a1-'+s.key,onclick:()=>go('session')},tr('Assign this session')),
    h('button',{class:'sm','data-k':'a2-'+s.key,disabled:s.hasFolder===false,onclick:()=>go('project'),title:s.hasFolder===false?tr('The folder of this session is not known yet'):tr('Future sessions in the same folder go to this agent too')},tr('Assign this project')),
    h('button',{class:'sm ghost','data-k':'a3-'+s.key,onclick:()=>hideSession(s)},tr('Hide')),
    hint?h('p',{class:'note hint',text:tr('Suggested because {who} is the agent set to use {provider}. Nothing is assigned until you click.',{who:empLabel(hint),provider:providerName(s.provider)})}):null);
}
function openAssign(s){
  const d=$('dlg-assign');$('as-body').replaceChildren(h('p',{text:`${s.providerName} · ${projectName(s.project)||tr('unknown project')}`}),h('p',{class:'note mono',text:tr('Session')+' '+s.sessionId}),assignForm(s),
    h('button',{class:'sm ghost',onclick:()=>{assign(s,'','session');}},tr('Unassign')));
  d.showModal();
}
async function assign(s,employeeId,scope){
  const out=await api('POST','/api/assign',{sessionKey:s.key,employeeId,scope});
  if(out.ok){applyConfig(out.config);toast(employeeId?tr('Assigned'):tr('Unassigned'),employeeId?tr(scope==='project'?'The project is assigned to {who}.':'The session is assigned to {who}.',{who:dname(empById(employeeId))}):tr('The session is unassigned.'));const d=$('dlg-assign');if(d.open)d.close();}
  else toast(tr('Not assigned'),(out.errors||[out.message||tr('The connector refused the change.')]).map(tl).join(' '));
}
async function hideSession(s){
  if(!LIVE)return;const out=await api('POST','/api/exclude-session',{sessionKey:s.key});
  if(out.ok){applyConfig(out.config);toast(tr('Session hidden'),tr('It is excluded until you show it again in Settings.'));const d=$('dlg-assign');if(d.open)d.close();}
  else toast(tr('Not hidden'),(out.errors||[out.message||tr('The connector refused the change.')]).map(tl).join(' '));
}

/* ---------- connections ---------- */
let sigConn='';
function renderConn(){
  const box=$('conn');
  if(!LIVE){renderGuide();return;}
  const src=STATE?STATE.sources:{},hk=STATE?STATE.hooks:null;
  const problems=online&&STATE&&STATE.problems||[];
  const sig=JSON.stringify([online,src,hk,problems,Math.floor(Date.now()/30000)]);if(sig===sigConn)return;sigConn=sig;
  $('problems').hidden=!problems.length;$('problems').replaceChildren(...problems.map(p=>h('p',{text:tl(p.text)})));
  const item=(name,ok,text)=>h('span',{class:'pill',title:text},h('i',{class:'dot '+(ok===true?'ok':ok===false?'no':'')}),h('b',{text:name}),h('span',{text}));
  const row=(p,name)=>{const s=src[p];if(!s)return item(name,null,tr('Unknown'));return item(name,s.found,s.found?(s.sessions?(s.sessions>1?tr('{n} sessions',{n:s.sessions}):tr('1 session')):tr('Logs found'))+(s.last?' · '+ago(s.last):''):tr('No logs found'));};
  box.replaceChildren(...[
    item(tr('Connector'),online,online?tr('Connected on this PC'):tr('Not connected. Is the Agent Office window still open?')),
    row('claude-code','Claude Code'),row('codex','Codex'),row('antigravity','Antigravity'),
    item('ChatGPT',null,tr('Not connected: no supported local interface')),
    hk?item(tr('Claude Code hooks'),hk.installed?(hk.current?true:false):null,hk.installed?(hk.current?tr('Installed'):tr('Set up for another folder or an older version. Run Setup again.')):tr('Not installed (optional)')):null].filter(Boolean));
}

/* ---------- the demo's guide: what this is, and one request to answer ---------- */
function guideState(){
  const q=openReqs()[0];
  if(q){const a=byId(q.employeeId),who=empLabel(empById(q.employeeId));return{button:tr('Review the request'),status:a&&here(a,'ask')?tr('{who} is at your desk and needs an answer.',{who}):tr('{who} is walking to your office.',{who}),open:q};}
  const last=DEMO_REQ.find(x=>x.decision&&Date.now()-x.decidedAt<20000);
  if(last)return{button:tr('Send me another'),status:tr(last.decision==='allow'?'You approved it, so {who} runs the command.':'You denied it, so {who} looks for another way.',{who:empLabel(empById(last.employeeId))})};
  return{button:tr('Send me a request'),status:tr('Ask for a request to see how approval works.')};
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
