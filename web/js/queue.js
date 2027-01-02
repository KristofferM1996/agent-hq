// Agent Office interface: your queue, and the decision log.
// Built with h(), which sets text as text, never as HTML.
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
  const leftOf=q=>tr('{n}s left',{n:Math.max(0,Math.round((pt(q.expiresAt)-now)/1000))});
  for(const el of $('qlist').querySelectorAll('[data-exp]')){const q=all.find(x=>x.id===el.dataset.exp);if(q&&q.expiresAt){const text=leftOf(q);if(el.textContent!==text)el.textContent=text;}}
  const sig=JSON.stringify([all.map(q=>[q.id,q.state,q.needsReveal,!!q.command,q.deliveredAt,q.confirmedAt,q.note,revealed.has(q.id)]),openReq,cf&&[cf.id,cf.decision],[...results.entries()],approvalsOn(),online,CONFIG.privacy.mode,shown.length]);
  if(sig===sigQueue||ptrDown)return;sigQueue=sig;
  const intro=!LIVE?tr('Demo: approvals are simulated. In the live office, approving from here stays off until you turn it on in Settings.'):approvalsOn()?(FRAMED?tr('Approving from the office is switched off while Agent Office is inside another page.'):tr('Approve from your office is on. Each decision needs two clicks, and the provider still asks in its own window if you do not answer in time.'))
    :tr('Approve from your office is off, so requests are answered in each provider’s own window. Agent Office lists them here so nothing is missed.');
  keepFocus($('qlist'),()=>[
    h('p',{class:'note',text:intro}),
    n?null:h('p',{class:'empty',text:tr('Nothing needs you right now.')}),
    ...shown.map(q=>reqCard(q,cf)),
    closed.length?h('details',{class:'past'},h('summary',{text:tr('Earlier this session ({n})',{n:closed.length})}),...closed.map(q=>reqCard(q,cf))):null
  ]);
}
function reqCard(q,cf){
  const e=empById(q.employeeId),exp=openReq===q.id,now=Date.now(),res=results.get(q.id);
  const shown=LIVE?!q.needsReveal:(!q.needsReveal||revealed.has(q.id));
  const left=q.expiresAt&&q.state==='pending'?Math.max(0,Math.round((pt(q.expiresAt)-now)/1000)):null;
  const head=h('button',{class:'qhead','data-k':'qh-'+q.id,'aria-expanded':String(exp),onclick:()=>{openReq=exp?null:q.id;sigQueue='';renderQueue();}},
    h('span',{class:'sw',style:'background:'+(e?e.appearance.tie:'#6b769a')}),
    h('span',{class:'qwho'},h('b',{text:empLabel(e)}),h('span',{text:`${tl(q.label)} · ${q.providerName}`})),
    h('span',{class:'chip t-'+(stateTone[q.state]||'off'),text:stateText[q.state]||q.state}),
    h('span',{class:'qtime','data-exp':left!=null?q.id:null,text:left!=null?tr('{n}s left',{n:left}):hm(q.createdAt)}));
  if(!exp)return h('div',{class:'req'+(isOpen(q)?' open':''),'data-req':q.id},head);
  const body=[];
  const fact=(k,v,mono)=>v?[h('dt',{text:tr(k)}),h('dd',{class:mono?'mono':'',text:v})]:[];
  body.push(h('dl',{class:'facts'},
    ...fact('Agent',e?(e.name?`${e.name} (${roleName(e.role)})`:roleName(e.role)):tr('Not assigned to an agent')),
    ...fact('Provider',q.providerName),...fact('Project',projectName(q.project)||tr('Unknown')),...fact('Folder',q.cwd,true),
    ...fact('Session',q.sessionId,true),...fact('Request',q.id,true),
    ...fact('Received',hms(q.createdAt)),...fact('Expires',LIVE&&q.expiresAt&&q.state==='pending'?hms(q.expiresAt):''),
    ...fact('Tool',q.tool)));
  if(q.kind==='approval'||q.tool){
    if(!shown)body.push(h('div',{class:'veil'},h('p',{text:tr('Privacy mode or a confidential session hides this request. Show it to review the full command before you decide.')}),h('button',{'data-k':'rev-'+q.id,onclick:()=>reveal(q)},tr('Show full request'))));
    else{
      if(q.command!=null)body.push(h('h5',{text:tr('Command (exactly as received)')}),h('pre',{class:'cmd',tabindex:'0'},q.command));
      if(q.input!=null)body.push(h('h5',{text:tr('All arguments')}),h('pre',{class:'args',tabindex:'0'},JSON.stringify(q.input,null,2)));
      if(q.command==null&&q.input==null&&!isOpen(q))body.push(h('p',{class:'note',text:tr('The details of this request are no longer kept.')}));
    }
  }
  if(q.state==='pending'&&q.answerable){
    const can=approvalsOn()&&!FRAMED&&online&&shown;
    if(!can)body.push(h('p',{class:'note',text:!approvalsOn()?tr('Approve from your office is off. Answer in the provider’s window.'):FRAMED?tr('Decisions are disabled inside another page.'):!online?tr('Not connected to the Agent Office connector.'):tr('Show the full request first.')}));
    else if(cf&&cf.id===q.id)body.push(h('div',{class:'apr confirm'},
      h('p',{class:'warn',text:cf.decision==='allow'?tr('Allow {provider} to run this for {who}?',{provider:q.providerName,who:e?empLabel(e):tr('this session')}):tr('Deny this request?')}),
      h('button',{class:cf.decision==='allow'?'ap':'dn','data-k':'cf-'+q.id,onclick:()=>decide(q,cf.decision)},cf.decision==='allow'?tr('Confirm approval'):tr('Confirm denial')),
      h('button',{'data-k':'cx-'+q.id,onclick:()=>{confirmFor=null;sigQueue='';renderQueue();}},tr('Cancel'))));
    else body.push(h('div',{class:'apr'},
      h('button',{class:'ap','data-k':'ap-'+q.id,onclick:()=>{confirmFor={id:q.id,decision:'allow',until:Date.now()+20000};sigQueue='';renderQueue();}},tr('Approve…')),
      h('button',{class:'dn','data-k':'dn-'+q.id,onclick:()=>{confirmFor={id:q.id,decision:'deny',until:Date.now()+20000};sigQueue='';renderQueue();}},tr('Deny…'))));
  }else if(q.state==='notified')body.push(h('p',{class:'note',text:tr('Answer this in {provider}’s own window.',{provider:q.providerName})+' '+(q.kind==='approval'?tr('Agent Office can’t answer it because Approve from your office was off or no Agent Office window was open when it arrived.'):tr('Agent Office can’t answer it.'))}));
  const outcome=q.state==='approved'||q.state==='denied'?stateText[q.state]+'. '+tr('The provider received your decision at {time}.',{time:hms(q.deliveredAt||q.decidedAt)})+(q.confirmedAt?' '+tr('The session continued at {time}.',{time:hms(q.confirmedAt)}):q.state==='approved'?' '+tr('Waiting to see the session continue.'):''):
    q.state==='expired'?`${tr('Expired')}. ${tl(q.note||'')}`:q.state==='failed'?`${tr('Delivery failed')}. ${tl(q.note||'')} ${tr('The provider will ask in its own window.')}`:q.state==='answered-in-provider'?tr('Answered in the provider.'):'';
  if(outcome)body.push(h('p',{class:'outcome t-'+(stateTone[q.state]||'off'),text:outcome}));
  if(res&&!outcome)body.push(h('p',{class:'outcome '+(res.ok?'t-done':'t-alert'),text:res.text}));
  return h('div',{class:'req expanded'+(isOpen(q)?' open':''),'data-req':q.id},head,h('div',{class:'qbody'},...body));
}
async function reveal(q){
  if(!LIVE){revealed.add(q.id);q.needsReveal=false;sigQueue='';renderQueue();return;}
  const out=await api('POST','/api/reveal',{id:q.id});
  if(out.ok&&out.request){Object.assign(q,out.request);}else results.set(q.id,{ok:false,text:out.message||tr('Could not show the request.')});
  sigQueue='';renderQueue();
}
async function decide(q,decision){
  confirmFor=null;
  if(!LIVE){const a=byId(q.employeeId);const ok=a&&(decision==='allow'?approve(a):deny(a));results.set(q.id,{ok:!!ok,text:ok?tr('Delivered (demo).'):tr('This request is no longer open.')});sigQueue='';renderQueue();
    if(ok)setTimeout(()=>$('guide').scrollIntoView({behavior:'smooth',block:'start'}),1200);   // back to the office, to see what the agent does next
    return;}
  results.set(q.id,{ok:true,text:tr('Sending your decision…')});sigQueue='';renderQueue();
  const out=await api('POST','/api/decide',{id:q.id,sessionKey:q.sessionKey,commandHash:q.commandHash,decision});
  const text=out.ok?tr('Delivered at {time}.',{time:hms(out.deliveredAt||Date.now()+SKEW)}):({expired:tr('Expired before your decision arrived. Answer it in the provider.'),not_pending:tr('Not sent: the request is already closed.'),session_mismatch:tr('Not sent: the request belongs to a different session.'),command_mismatch:tr('Not sent: the command no longer matches what you reviewed.'),delivery_failed:tr('Delivery failed. The provider will ask in its own window.'),not_reviewed:tr('Show the full request before deciding.'),origin:tr('Refused: the decision did not come from the Agent Office page.'),token:tr('Refused: this page is out of date. Reload it.'),network:tr('Not sent: the connector did not answer.')}[out.error]||out.message||tr('Not sent.'));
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
const RESULT_TEXT={delivered:tr('Delivered to the provider'),expired:tr('Expired'),delivery_failed:tr('Delivery failed: the provider had stopped waiting'),not_pending:tr('Not sent: the request was already closed'),session_mismatch:tr('Refused: wrong session'),command_mismatch:tr('Refused: the command had changed'),bad_decision:tr('Refused'),not_reviewed:tr('Refused: not reviewed'),continued:tr('The session continued')};
const dtm=t=>{const d=new Date(pt(t));return d.getFullYear()+'-'+two(d.getMonth()+1)+'-'+two(d.getDate())+' '+hms(t);};
function logEntry(e){
  const title=e.type==='decision'?(e.decision==='allow'?tr('Approved'):e.decision==='deny'?tr('Denied'):tr('Decision')):e.type==='expired'?tr('Expired without a decision'):e.type==='confirmed'?tr('Session continued'):e.type;
  const tone=e.type==='confirmed'?'done':e.type==='expired'?'off':e.result!=='delivered'?'alert':e.decision==='allow'?'done':'alert';
  const emp=empById(e.employeeId);
  const fact=(k,v,mono)=>v==null||v===''?[]:[h('dt',{text:tr(k)}),h('dd',{class:mono?'mono':'',text:String(v)})];
  return h('details',{class:'logrow'},
    h('summary',null,h('span',{class:'qtime',text:dtm(e.at)}),h('span',{class:'chip t-'+tone,text:title}),
      h('span',{class:'logwho',text:[emp?empLabel(emp):(e.employee||tr('Unassigned session')),e.provider&&(ORG.PROVIDERS[e.provider]||e.provider),e.project,e.tool].filter(Boolean).join(' · ')})),
    h('div',{class:'qbody'},
      h('dl',{class:'facts'},...fact('Result',RESULT_TEXT[e.result]||e.result),...fact('Decided by',e.by?empLabel(empById(e.by))||e.by:null),...fact('Requested',e.requestedAt&&dtm(e.requestedAt)),...fact('Delivered',e.deliveredAt&&dtm(e.deliveredAt)),
        ...fact('Folder',e.cwd,true),...fact('Session',e.sessionId,true),...fact('Request',e.requestId,true),...fact('Command hash',e.commandHash,true),...fact('Note',tl(e.note))),
      e.confidential?h('p',{class:'note',text:tr('Confidential session: the command was not recorded. The hash identifies it.')}):e.hidden?h('p',{class:'note',text:tr('Hidden by privacy mode.')}):null,
      e.command!=null?[h('h5',{text:tr('Command (exactly as received)')}),h('pre',{class:'cmd',tabindex:'0'},e.command)]:null,
      e.input!=null&&e.type!=='confirmed'?[h('h5',{text:tr('All arguments')}),h('pre',{class:'args',tabindex:'0'},JSON.stringify(e.input,null,2))]:null));
}
async function openDecisionLog(){
  const body=$('log-body');body.replaceChildren(h('p',{class:'note',text:tr('Loading…')}));$('dlg-log').showModal();
  let entries=DEMO_LOG,days=CONFIG.decisionLogDays,folder='';
  if(LIVE){const j=await api('GET','/api/decisions');if(!j.entries){body.replaceChildren(h('p',{class:'note',text:tr('The decision log could not be loaded.')}));return;}entries=j.entries;days=j.days;folder=j.folder;}
  body.replaceChildren(
    h('p',{class:'note',text:tr('Every decision you make in Agent Office, requests that expired without one, and approvals the session then acted on.')+' '+(folder?tr('Stored only on this PC in {folder}, kept for {n} days.',{folder,n:days}):tr('Stored only on this PC, kept for {n} days.',{n:days}))+' '+tr('Commands from confidential sessions are never recorded.')+(LIVE?'':' '+tr('Demo: entries are kept only while this page is open.'))}),
    entries.length?h('div',{class:'loglist'},...entries.map(logEntry)):h('p',{class:'empty',text:tr('No decisions yet.')}));
}
