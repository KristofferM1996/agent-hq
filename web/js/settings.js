// Agent Office interface: settings and troubleshooting.
// Built with h(), which sets text as text, never as HTML.
/* ---------- troubleshooting ---------- */
async function runDoctor(){
  const body=$('doc-body');body.replaceChildren(h('p',{class:'note',text:tr('Checking…')}));$('doc-note').textContent='';$('dlg-doc').showModal();
  const j=await api('GET','/api/doctor');
  if(!j.ok){body.replaceChildren(h('p',{class:'note',text:tr('The self-check could not run: {why}',{why:j.error||tr('no answer from the connector')})}));return;}
  body.replaceChildren(h('p',{class:'note',text:tr('Your user folder is shown as ~. The report has no prompts, commands, file names or project names, so you can send it for troubleshooting.')}),h('pre',{class:'args docrep',id:'doc-text',tabindex:'0'},LANG==='no'?reportText(j):j.text));
  $('doc-note').textContent=j.problems||j.warnings?tr('{n} problem(s), {m} warning(s)',{n:j.problems,m:j.warnings}):tr('Everything Agent Office needs is in place.');
}
async function exportSamples(btn){
  btn.disabled=true;const j=await api('POST','/api/export-samples',{});btn.disabled=false;
  toast(j.ok?tr('Samples saved'):tr('Not saved'),j.ok?tr('{n} session(s) saved to {file}. {m} confidential or excluded session(s) left out. Open the file to check it before sending it.',{n:j.sessions,file:j.file,m:j.skipped}):(j.message||tr('The connector could not save the file.')));
}

/* ---------- settings ---------- */
let SEDIT=null;
const deletedText=out=>out.ok?tr('Files removed: {n}.',{n:out.deleted}):out.left?tr('{n} file(s) could not be deleted. Another program may be using them.',{n:out.left}):tr('The connector refused the request.');
// The page is loaded again in the new language when Settings closes, so nothing you are editing is lost.
function langField(){
  const el=h('select',{id:'p-lang'},h('option',{value:'en',text:'English'}),h('option',{value:'no',text:'Norsk'}));el.value=SET.lang==='no'?'no':'en';
  el.addEventListener('change',()=>{SET.lang=el.value;savePrefs();});
  return field(tr('Language'),el,tr('Changes when you close Settings. Text from logs stays as it is.'));
}
function openSettings(){
  SEDIT=ORG.clone(CONFIG);
  const pref=(key,label,help,after)=>{const el=h('input',{type:'checkbox',id:'p-'+key});el.checked=!!SET[key];el.addEventListener('change',()=>{SET[key]=el.checked;savePrefs();if(after)after(el);});return h('label',{class:'chk'},el,h('span',null,label,help?h('small',{text:help}):null));};
  const cfgChk=(obj,key,label,help,guard)=>{const el=h('input',{type:'checkbox'});el.checked=!!obj[key];el.addEventListener('change',()=>{if(guard&&el.checked&&!guard(el)){el.checked=false;return;}obj[key]=el.checked;});return h('label',{class:'chk'},el,h('span',null,label,help?h('small',{text:help}):null));};
  const area=(key,label,help)=>{const el=h('textarea',{rows:'3',spellcheck:'false','aria-label':label});el.value=SEDIT.sources[key].join('\n');el.addEventListener('input',()=>{SEDIT.sources[key]=el.value.split('\n').map(s=>s.trim()).filter(Boolean);});return field(label,el,help);};
  const ret=h('input',{type:'number',min:'1',max:'365',value:SEDIT.retentionDays});ret.addEventListener('input',()=>{SEDIT.retentionDays=parseInt(ret.value,10)||0;});
  const dret=h('input',{type:'number',min:'1',max:'3650',value:SEDIT.decisionLogDays});dret.addEventListener('input',()=>{SEDIT.decisionLogDays=parseInt(dret.value,10)||0;});
  const ddel=h('button',{class:'sm ghost',onclick:async ev=>{const b=ev.currentTarget;if(b.dataset.arm!=='1'){b.dataset.arm='1';b.textContent=tr('Click again to delete the decision log');setTimeout(()=>{if(b.isConnected){b.dataset.arm='';b.textContent=tr('Delete decision log now');}},5000);return;}
    if(LIVE){const out=await api('POST','/api/decisions/delete',{});toast(out.ok?tr('Decision log deleted'):tr('Not deleted'),deletedText(out));}else{DEMO_LOG.length=0;toast(tr('Decision log deleted'),tr('The demo log was cleared.'));}
    b.dataset.arm='';b.textContent=tr('Delete decision log now');}},tr('Delete decision log now'));
  const del=h('button',{class:'sm ghost',onclick:async ev=>{const b=ev.currentTarget;if(b.dataset.arm!=='1'){b.dataset.arm='1';b.textContent=tr('Click again to delete all history');setTimeout(()=>{if(b.isConnected){b.dataset.arm='';b.textContent=tr('Delete activity history now');}},5000);return;}
    if(LIVE){const out=await api('POST','/api/history/delete',{});toast(out.ok?tr('History deleted'):tr('Not deleted'),deletedText(out));if(out.ok){HISTORY={employees:{}};HISTORY_DAYS=[];dayCache.clear();histDay='';}}
    else{for(const a of main())a.tl=[];toast(tr('History deleted'),tr('The demo timeline was cleared.'));}
    b.dataset.arm='';b.textContent=tr('Delete activity history now');sigDetail='';}},tr('Delete activity history now'));
  const approveGuard=()=>{const ok=$('ap-ack');if(ok&&ok.checked)return true;$('ap-ackrow').hidden=false;toast(tr('Confirm first'),tr('Tick the box that explains what approving from the office does.'));return false;};
  const excl=SEDIT.sources.excludeSessions;
  $('set-body').replaceChildren(
    h('section',null,h('h3',{text:tr('This browser')}),
      pref('sound',tr('Sound when someone needs you')),pref('doneChime',tr('Sound when a task finishes')),
      pref('desktop',tr('Desktop notifications'),tr('Shown only when this tab is in the background. They say who needs you, never what the request is.'),el=>{if(el.checked&&'Notification' in window&&Notification.permission==='default')Notification.requestPermission();}),
      pref('names',tr('Name tags when speech bubbles are off')),
      langField(),
      pref('lowPower',tr('Low-power mode'),tr('Fewer frames, no shadows and a lower resolution, for laptops on battery.'),()=>applyLow())),
    h('section',null,h('h3',{text:tr('Privacy')}),
      cfgChk(SEDIT.privacy,'mode',tr('Privacy mode'),tr('Hide prompts, commands, file names and folders everywhere. Requests stay hidden until you choose to show one.')),
      cfgChk(SEDIT.privacy,'hideProjects',tr('Hide project names')),
      area('include',tr('Only include these projects'),tr('One per line. Leave empty to include everything. Folder names or paths, * as wildcard.')),
      area('exclude',tr('Never include these projects'),tr('Agent Office ignores these sessions completely.')),
      area('confidential',tr('Treat these projects as confidential'),tr('Shown in the office, but without prompts, commands, files or folders. Use this for quarantined research.')),
      excl.length?h('div',null,h('h4',{text:tr('Hidden sessions')}),...excl.map(k=>h('div',{class:'rule'},h('span',{class:'mono',text:k}),h('button',{class:'sm',onclick:ev=>{excl.splice(excl.indexOf(k),1);ev.currentTarget.parentNode.remove();}},tr('Show again'))))):null),
    h('section',null,h('h3',{text:tr('History')}),field(tr('Keep activity history for (days)'),ret,tr('History is stored only on this PC, in the Agent Office data folder.')),del,
      field(tr('Keep the decision log for (days)'),dret,tr('A record of your approvals and denials, on this PC only. Default 90 days.')),ddel),
    h('section',null,h('h3',{text:tr('Approvals')}),
      LIVE?cfgChk(SEDIT,'approveFromOffice',tr('Approve from your office'),tr('Off by default. When on, Claude Code waits up to 100 seconds for your decision in Agent Office, then asks in its own window as usual.'),approveGuard)
        :h('p',{class:'note',text:tr('In the demo, approvals are simulated. In the live office, this setting lets you answer Claude Code requests from here.')}),
      LIVE?h('label',{class:'chk',id:'ap-ackrow',hidden:!!SEDIT.approveFromOffice},h('input',{type:'checkbox',id:'ap-ack'}),h('span',null,tr('I understand that approving here lets the agent run the exact command shown, on my PC.'))):null,
      h('p',{class:'note',text:tr('Agent Office never approves anything by itself. Every decision needs two clicks, is tied to one session and one exact command, and can only be used once.')})),
    h('section',null,h('h3',{text:tr('Troubleshooting')}),
      LIVE?[h('div',{class:'srow3'},h('button',{class:'sm',onclick:runDoctor},tr('Run self-check')),h('button',{class:'sm',onclick:ev=>exportSamples(ev.currentTarget)},tr('Save anonymised log samples'))),
        h('p',{class:'note',text:tr('The self-check looks at everything Agent Office needs. Log samples keep only the structure of recent logs (no text, names, folders or command arguments), skip confidential and excluded sessions, and are saved in the diagnostics folder next to Agent Office. Nothing is sent anywhere.')})]
        :h('p',{class:'note',text:tr('Available in the live office. You can also double-click Check Agent Office.cmd.')})));
  $('set-errs').replaceChildren();$('dlg-set').showModal();
}
async function saveSettings(){
  const out=await saveConfig(SEDIT);
  if(out.ok){$('dlg-set').close();toast(tr('Settings saved'),LIVE?tr('Saved to the Agent Office connector on this PC.'):tr('Saved in this browser (demo).'));}
  else $('set-errs').replaceChildren(...(out.errors||[out.message||tr('Could not save.')]).map(x=>h('li',{text:tl(x)})));
}
function applyLow(){if(!renderer)return;sun.castShadow=!SET.lowPower;fit();}
