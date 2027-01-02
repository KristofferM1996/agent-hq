// Agent Office interface: buttons that are always on the page.
// Built with h(), which sets text as text, never as HTML.
/* ---------- static controls ---------- */
function initUI(){
  $('b-emp').addEventListener('click',openManager);$('b-set').addEventListener('click',openSettings);
  $('b-queue').addEventListener('click',()=>{const q=openReqs()[0];if(q)openRequest(q.id);$('queue').scrollIntoView({behavior:'smooth',block:'start'});});
  $('mgr-save').addEventListener('click',saveMgr);$('doc-copy').addEventListener('click',async()=>{const t=$('doc-text');if(!t)return;try{await navigator.clipboard.writeText(t.textContent);toast(tr('Copied'),tr('The self-check report is on the clipboard.'));}catch(e){const r=document.createRange();r.selectNodeContents(t);const s=getSelection();s.removeAllRanges();s.addRange(r);toast(tr('Select and copy'),tr('The report is selected. Press Ctrl+C.'));}});$('b-log').addEventListener('click',openDecisionLog);$('set-save').addEventListener('click',saveSettings);
  for(const d of document.querySelectorAll('dialog'))d.addEventListener('click',ev=>{if(ev.target===d)d.close();});
  for(const b of document.querySelectorAll('[data-close]'))b.addEventListener('click',()=>b.closest('dialog').close());
  $('bubs').addEventListener('click',()=>{bubbles=!bubbles;syncUI();});
  $('play').addEventListener('click',()=>{paused=!paused;syncUI();});
  $('speed').addEventListener('click',ev=>{const b=ev.target.closest('button');if(!b)return;speed=+b.dataset.s;syncUI();});
  $('acts').addEventListener('click',ev=>{const b=ev.target.closest('button');if(!b)return;const a=byId(sel);if(!a||a.live)return;const k=b.dataset.k,v=a.vocab;
    const lab={think:'New task: '+pick(v.tasks),plan:tr('Planning the steps'),read:'Reading '+pick(v.files.length?v.files:['notes.md']),edit:'Editing '+pick(v.files.length?v.files:['notes.md']),run:'Running '+pick(v.cmds.length?v.cmds:['npm test']),web:pick(v.web),idle:tr('Coffee break')}[k];
    if(k==='ask'){const q=pick(v.asks.length?v.asks:VOCAB.engineer.asks);a.q=[{k:'ask',label:'Wants to use '+q.tool,ask:q,d:60}];}else a.q=[{k,label:lab,d:k==='idle'?12:6}];
    for(const q of DEMO_REQ)if(q.employeeId===a.id&&isOpen(q)){q.state='expired';q.note=tr('Replaced by a new demo action.');}if(a.sessions[0])a.sessions[0].pending=0;
    startAct(a);});
  // Messages move back out when their dialog closes, and a new language takes effect.
  for(const d of document.querySelectorAll('dialog'))d.addEventListener('close',()=>{if(d.contains($('toasts')))document.body.append($('toasts'));if(d.id==='dlg-set'&&(SET.lang==='no'?'no':'en')!==LANG)location.reload();});
  $('b-compact').addEventListener('click',()=>{
    if(COMPACT){history.replaceState(null,'',location.pathname+location.search);location.reload();return;}
    const w=window.open(location.href.split('#')[0]+'#compact','agent-office-compact','popup,width=400,height=640');
    if(!w)toast(tr('Window blocked'),tr('Your browser blocked the small window. Allow pop-ups for this page and try again.'));});
  $('b-compact').textContent=COMPACT?tr('Full view'):tr('Compact view');document.body.classList.toggle('compact',COMPACT);
  $('demo').hidden=LIVE;$('play').hidden=LIVE;$('speed').hidden=LIVE;
  $('mode').textContent=LIVE?tr('Live · connected to this PC'):tr('Demo · simulated activity');
  $('guide').hidden=LIVE;$('conn').hidden=!LIVE;$('g-go').addEventListener('click',guideClick);
  if(!LIVE)$('org').textContent=tr('Online demo');
}
function syncUI(){
  $('bubs').setAttribute('aria-pressed',String(bubbles));
  $('play').setAttribute('aria-pressed',String(paused));$('play').textContent=paused?tr('Resume'):tr('Pause');
  for(const b of $('speed').querySelectorAll('button'))b.setAttribute('aria-pressed',String(+b.dataset.s===speed));
}
