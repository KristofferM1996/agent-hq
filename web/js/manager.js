// Agent Office interface: the agent manager.
// Built with h(), which sets text as text, never as HTML.
/* ---------- agent manager ---------- */
let EDIT=null,mgrSel=null;           // mgrSel: the agent being edited
let owner=new Map();                // assignment rule -> agent. Editing an ID can pass through another agent's ID, so rules follow the agent.
const field=(label,input,help)=>h('label',{class:'fld'},h('span',{text:label}),input,help?h('small',{text:help}):null);
function openManager(){EDIT=ORG.clone(CONFIG);owner=new Map(EDIT.assignments.map(r=>[r,EDIT.employees.find(e=>e.id===r.employeeId)]));mgrSel=EDIT.employees.find(e=>e.id===sel)||EDIT.employees[0];renderMgr();$('dlg-emp').showModal();}
function nextId(){let n=0;for(const e of EDIT.employees){const m=/^employee-(\d+)$/.exec(e.id);if(m)n=Math.max(n,+m[1]);}return 'employee-'+Math.max(n+1,EDIT.employees.length);}
function freeDesk(){for(let i=0;i<ORG.DESKS;i++)if(!EDIT.employees.some(e=>e.desk===i))return i;return null;}
function renderMgr(){
  const e=EDIT.employees.includes(mgrSel)?mgrSel:EDIT.employees[0];mgrSel=e;
  const errs=ORG.validate(ORG.normalize(EDIT));
  const list=h('div',{class:'mlist',role:'listbox','aria-label':tr('Agents')},...EDIT.employees.map(x=>h('button',{class:'mitem'+(x===e?' sel':''),role:'option','aria-selected':String(x===e),'data-k':'mi-'+x.id,onclick:()=>{mgrSel=x;renderMgr();}},
    h('span',{class:'sw',style:'background:'+x.appearance.tie}),h('span',null,h('b',{text:empLabel(x)}),h('small',{text:x.name?roleName(x.role):''})))),
    h('button',{class:'sm','data-k':'m-add',onclick:()=>{const id=nextId();const added={id,name:'',role:tr('New role'),founder:false,provider:'',model:'',assignment:'',desk:freeDesk(),confidential:false,appearance:{...ORG.DEFAULT_CONFIG.employees[2].appearance,tie:'#'+Math.floor(Math.random()*0xffffff).toString(16).padStart(6,'0')}};EDIT.employees.push(added);mgrSel=added;renderMgr();}},tr('+ Add agent')));
  const form=h('div',{class:'mform'});
  if(e){
    const inp=(key,obj,attrs)=>{const el=h('input',{value:obj[key]==null?'':obj[key],'data-k':'f-'+key,...attrs});if(key!=='id'||obj!==e)el.addEventListener('input',()=>{obj[key]=el.type==='checkbox'?el.checked:el.value;refreshMgrErrors();});if(el.type==='checkbox')el.checked=!!obj[key];return el;};
    const sel_=(key,obj,opts,num)=>{const el=h('select',{'data-k':'f-'+key},...opts.map(([v,t])=>h('option',{value:v,text:t})));el.value=obj[key]==null?'':String(obj[key]);el.addEventListener('change',()=>{obj[key]=num?(el.value===''?null:+el.value):el.value;refreshMgrErrors();});return el;};
    const rules=EDIT.assignments.filter(r=>owner.get(r)===e);
    form.append(
      h('h3',{text:e.founder?tr('You'):tr('Agent')}),
      h('div',{class:'grid2'},
        field(tr('Internal ID'),inp('id',e,{maxlength:'20',autocomplete:'off',spellcheck:'false'}),tr('Not shown in the office. It keeps sessions linked when you rename someone.')),
        field(tr('Name'),inp('name',e,{maxlength:'40',autocomplete:'off',placeholder:tr('Optional')})),
        field(tr('Role'),inp('role',e,{maxlength:'60'})),
        e.founder?field(tr('Desk'),h('input',{value:tr('Corner office'),disabled:true})):field(tr('Desk'),sel_('desk',e,[['',tr('No desk (not shown in the office)')],...Array.from({length:ORG.DESKS},(_,i)=>[String(i),tr('Desk {n}',{n:i+1})])],true)),
        e.founder?null:field(tr('AI provider'),sel_('provider',e,[['',tr('Not set')],...Object.entries(ORG.PROVIDERS)]),tr('For display only. Sessions are linked by the rules below, never by provider.')),
        e.founder?null:field(tr('Model'),inp('model',e,{maxlength:'80',placeholder:tr('For example claude-opus-5-5')}),tr('As configured. The model seen in session logs is shown separately.')),
        e.founder?null:field(tr('Current assignment'),inp('assignment',e,{maxlength:'200',placeholder:tr('What they are working on')}))),
      e.founder?null:h('label',{class:'chk'},inp('confidential',e,{type:'checkbox'}),h('span',null,tr('Confidential'),h('small',{text:tr('Hide prompts, commands, files and folders for every session of this agent, for example advisory conversations.')}))),
      h('h4',{text:tr('Appearance')}),
      h('div',{class:'grid4'},
        field(tr('Suit'),inp('suit',e.appearance,{type:'color'})),field(tr('Tie'),inp('tie',e.appearance,{type:'color'})),
        field(tr('Hair'),inp('hair',e.appearance,{type:'color'})),field(tr('Skin'),inp('skin',e.appearance,{type:'color'})),
        field(tr('Hairstyle'),sel_('hairStyle',e.appearance,ORG.HAIR_STYLES.map(s=>[s,tr(s[0].toUpperCase()+s.slice(1))])))),
      h('div',{class:'chks'},h('label',{class:'chk'},inp('beard',e.appearance,{type:'checkbox'}),tr('Beard')),h('label',{class:'chk'},inp('glasses',e.appearance,{type:'checkbox'}),tr('Glasses')),h('label',{class:'chk'},inp('skirt',e.appearance,{type:'checkbox'}),tr('Skirt suit'))),
      e.founder?null:h('h4',{text:tr('Which sessions belong to this agent')}),
      e.founder?null:h('p',{class:'note',text:tr('Add a project folder (a name like demo-api, or a path like C:\\code\\demo) or a single session ID. Use * as a wildcard. You can also assign sessions straight from the Unassigned sessions list.')}),
      e.founder?null:h('div',{class:'rules'},...rules.map(r=>{
        const kind=h('select',{'aria-label':tr('Rule type')},h('option',{value:'project',text:tr('Project')}),h('option',{value:'session',text:tr('Session ID')}));kind.value=r.sessionId?'session':'project';
        const val=h('input',{value:r.sessionId||r.project,'aria-label':tr('Project or session'),'spellcheck':'false',placeholder:'demo-api'});
        const prov=h('select',{'aria-label':tr('Only for provider')},h('option',{value:'',text:tr('Any provider')}),...Object.entries(ORG.PROVIDERS).map(([v,t])=>h('option',{value:v,text:tr('Only {provider}',{provider:t})})));prov.value=r.provider||'';
        const upd=()=>{if(kind.value==='session'){r.sessionId=val.value.trim();r.project='';}else{r.project=val.value.trim();r.sessionId='';}r.provider=prov.value;refreshMgrErrors();};
        kind.addEventListener('change',upd);val.addEventListener('input',upd);prov.addEventListener('change',upd);
        return h('div',{class:'rule'},kind,val,prov,h('button',{class:'sm ghost','aria-label':tr('Remove rule'),onclick:()=>{EDIT.assignments.splice(EDIT.assignments.indexOf(r),1);renderMgr();}},tr('Remove')));
      }),h('button',{class:'sm','data-k':'r-add',onclick:()=>{const r={employeeId:e.id,project:'',sessionId:'',provider:''};owner.set(r,e);EDIT.assignments.push(r);renderMgr();}},tr('+ Add rule'))),
      e.founder?h('p',{class:'note',text:tr('This is you, in the corner office.')}):
        h('div',{class:'danger'},h('button',{class:'sm ghost','data-k':'m-del',onclick:ev=>{const b=ev.currentTarget;if(b.dataset.arm!=='1'){b.dataset.arm='1';b.textContent=tr('Click again to remove {who}',{who:empLabel(e)});setTimeout(()=>{if(b.isConnected){b.dataset.arm='';b.textContent=tr('Remove agent');}},5000);return;}
          EDIT.employees.splice(EDIT.employees.indexOf(e),1);EDIT.assignments=EDIT.assignments.filter(r=>owner.get(r)!==e);mgrSel=null;renderMgr();}},tr('Remove agent')),
          h('small',{class:'note',text:' '+tr('Removes them from Agent Office only. Their sessions become unassigned.')})));
  }
  $('mgr-body').replaceChildren(list,form);
  // keep rule agent IDs in step when the ID field changes
  const idEl=form.querySelector('[data-k="f-id"]');if(idEl)idEl.addEventListener('input',()=>{e.id=idEl.value.toLowerCase();for(const r of EDIT.assignments)if(owner.get(r)===e)r.employeeId=e.id;refreshMgrErrors();});
  refreshMgrErrors(errs);
}
function refreshMgrErrors(errs){
  errs=errs||ORG.validate(ORG.normalize(EDIT));
  $('mgr-errs').replaceChildren(...errs.map(x=>h('li',{text:tl(x)})));$('mgr-save').disabled=!!errs.length;
}
async function saveMgr(){
  const out=await saveConfig(EDIT);
  if(out.ok){$('dlg-emp').close();toast(tr('Agents saved'),LIVE?tr('Saved to the Agent Office connector on this PC.'):tr('Saved in this browser (demo).'));}
  else $('mgr-errs').replaceChildren(...(out.errors||[out.message||tr('Could not save.')]).map(x=>h('li',{text:tl(x)})));
}
