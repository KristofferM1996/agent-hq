// Agent Office simulation: the office grid, movement, and what each agent is doing.
// People are agents with permanent identities. Providers and sessions are attributes, never identities.
const W=12,D=12;
const B=Array.from({length:W},()=>Array(D).fill(false));
const blk=(...ts)=>ts.forEach(([x,y])=>{B[x][y]=true;});
blk([0,0],[5,0],[11,7],[0,9],[9,9],[10,9],[11,9],[9,10],[10,10],[11,10],[3,10],[4,10],[5,10],[8,0],[9,0],[10,0],[0,8],[6,4],[7,4],[8,4],[7,6],[11,3],[3,6],[4,6],[3,7],[4,7],[3,8],[4,8]);
// spots: t = tile to walk to, p = where the person ends up, f = facing, seat spots also have so = where they stand before sitting
const S={
  wb:[{t:[1,0],p:[1.45,.62],f:'NE'},{t:[2,0],p:[2.4,.66],f:'NE'}],
  shelf:[{t:[9,1],p:[9.45,1.08],f:'NE'},{t:[8,1],p:[8.55,1.08],f:'NE'}],
  coffee:[{t:[10,1],p:[10.5,1.15],f:'NE'}],
  rack:[{t:[1,8],p:[1.2,8.5],f:'NW'},{t:[1,7],p:[1.35,7.55],f:'NW'}],
  globe:[{t:[10,3],p:[10.78,3.5],f:'SE'},{t:[11,4],p:[11.5,4.2],f:'NE'}],
  couch:[6,7,8].map(x=>({t:[x,5],p:[x+.55,4.45],f:'SW',seat:'couch',so:[0,.36]})),
  meet:[{t:[2,6],p:[3.5,6.5],f:'SW',seat:'meet',so:[0,.32]},{t:[5,6],p:[4.5,6.5],f:'SW',seat:'meet',so:[0,.32]}],
  door:[{t:[11,0],p:[11.5,-1.0],f:'NE'}],
  arm:[3,5].map(x=>({t:[x,11],p:[x+.5,10.45],f:'SW',seat:'couch',so:[0,.36]})),
  boss:[{t:[10,11],p:[10.2,11.38],f:'NE'},{t:[11,11],p:[11.0,11.38],f:'NE'}]
};
const FA={NE:Math.PI,NW:-Math.PI/2,SE:Math.PI/2,SW:0};
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x)),ease=t=>t*t*(3-2*t);
// Desk slots and the chair spot in front of each.
const DESK_SPOTS=SLOTS.map(([o,u])=>{
  if(o==='R')blk([u,0],[u+1,0],[u,1],[u+1,1]);else blk([0,u],[0,u+1],[1,u],[1,u+1]);
  return o==='R'?{t:[u,1],p:[u+1,1.38],f:'NE',seat:'desk',so:[0,-.3],desk:1}:{t:[1,u],p:[1.38,u+1],f:'NW',seat:'desk',so:[-.3,0],desk:1};
});
const body0=()=>({vx:0,vz:1,hd:0,v:0,ph:0,turning:0,sitAmt:0,seatSpot:null,target:null,lastSeat:null,mq:[],act:null,left:0,spot:null,approved:false,seed:Math.random()*10});
function applyEmp(a,e){const ap=e.appearance;a.emp=e;a.name=dname(e);a.role=e.role;a.short=e.id;a.suit=ap.suit;a.tie=ap.tie;a.tag=sh(ap.tie,1.3);a.hair=ap.hair;a.hs=ap.hairStyle;a.skin=ap.skin;a.beard=ap.beard;a.glasses=ap.glasses;a.skirt=ap.skirt;}
// The user, at the desk in the glass office.
const me={id:'founder',sub:false,...body0(),x:10.6,y:9.42,hd:0,sitAmt:1,seatSpot:{seat:'desk',p:[10.6,9.42],so:[0,.3]},act:{k:'boss',label:''},nodUntil:0};
applyEmp(me,founder());me.look=JSON.stringify(founder().appearance);
const agents=[];
// Agents without a desk are not in the office, but they are in the team list with their sessions.
const away=[];
const team=()=>[...main(),...away],person=id=>team().find(a=>a.id===id);
const main=()=>agents.filter(a=>!a.sub),byId=id=>agents.find(a=>a.id===id);
function newAgent(e){
  const a={id:e.id,sub:false,...body0(),q:[],sessions:[],live:LIVE,conn:false,hist:[],files:new Map(),workS:0,idleS:0,acts:0,tl:[],look:JSON.stringify(e.appearance)};
  applyEmp(a,e);a.vocab=vocabFor(e);a.ds=DESK_SPOTS[e.desk]||null;
  if(a.ds){a.x=a.ds.p[0];a.y=a.ds.p[1];a.hd=FA[a.ds.f];a.seatSpot=a.ds;a.lastSeat=a.ds;a.sitAmt=1;a.spot=a.ds;a.target=a.ds;}
  return a;
}
// Sample work for the demo, by role. Live mode never uses this.
const VOCAB={
  engineer:{tasks:['Harden the login flow','Add rate limiting to the API','Write tests for billing'],files:['src/api/routes.ts','src/auth/session.ts','src/db/schema.ts','tests/api.test.ts'],cmds:['npm test','npm run lint','npx tsc --noEmit'],web:['Searching: Express rate limits','Reading the Prisma docs'],asks:[{tool:'Bash',command:'npm install express-rate-limit@7'},{tool:'Bash',command:'git push origin feature/rate-limit'}]},
  qa:{tasks:['Investigate a flaky test','Raise coverage on payments','Check the release build'],files:['tests/payments.test.ts','tests/e2e/checkout.spec.ts','ci/pipeline.yml'],cmds:['npm test -- --runInBand','npx playwright test','npm run build'],web:['Reading the Playwright docs'],asks:[{tool:'Bash',command:'rm -rf node_modules/.cache && npm ci'}]},
  strategy:{tasks:['Compare charting libraries','Collect accessibility notes','Draft the landing page'],files:['research/libraries.md','research/accessibility.md','site/index.html'],cmds:['npm run build'],web:['Searching: accessible chart colours','Browser: library documentation'],asks:[{tool:'Bash',command:'npm run deploy:preview'}]},
  advisor:{chat:true,tasks:['Private planning notes','Review of priorities'],files:[],cmds:[],web:['Private research'],asks:[]},
  generic:{tasks:['Work through the backlog'],files:['notes.md'],cmds:['npm test'],web:['Searching the web'],asks:[]}
};
function vocabFor(e){const r0=e.role||'';return /quality|reliab|test/i.test(r0)?VOCAB.qa:/engineer|developer/i.test(r0)?VOCAB.engineer:/strateg|market|product/i.test(r0)?VOCAB.strategy:/advis/i.test(r0)?VOCAB.advisor:VOCAB.generic;}
const EV={
  'claude-code':{think:'UserPromptSubmit',plan:'PreToolUse TodoWrite',read:'PreToolUse Read',edit:'PreToolUse Edit',run:'PreToolUse Bash',react:'PostToolUse Bash error',web:'PreToolUse WebSearch',ask:'PermissionRequest',done:'Stop',idle:'idle'},
  'codex':{think:'user_message',plan:'update_plan',read:'shell rg',edit:'apply_patch',run:'shell',react:'command failed',web:'web_search',ask:'needs attention',done:'task_complete',idle:'idle'},
  'antigravity':{think:'USER_INPUT',plan:'plan',read:'read_file',edit:'edit',run:'run_command',react:'command failed',web:'browser',ask:'waiting for review',done:'done',idle:'idle'},
  'chatgpt':{think:'prompt',web:'searching',edit:'writing',done:'reply finished',idle:'idle'}
};
// Demo sessions: one agent can have several, even with different providers.
const DEMO_SESSIONS={
  'chatgpt':[{provider:'chatgpt',project:'Advisory',confidential:true}],
  'claude-code':[{provider:'claude-code',project:'demo-api',model:'claude-opus-5-5'},{provider:'claude-code',project:'billing-service',model:'claude-opus-5-5'}],
  'codex':[{provider:'codex',project:'demo-core',model:'gpt-5.5'}],
  'antigravity':[{provider:'antigravity',project:'demo-site',appLabel:'Antigravity app'}]
};
const zoneFor=k=>{if(k==='idle'){const q=Math.random();return q<.3?'couch':q<.5?'meet':q<.75?'arm':'coffee';}return{think:'desk',edit:'desk',ask:'boss',done:'desk',off:'desk',plan:'wb',read:'shelf',run:'rack',react:'rack',web:'globe',leave:'door'}[k];};
const faceTo=(dx,dy)=>Math.abs(dx)>=Math.abs(dy)?(dx>0?'SE':'NW'):(dy>0?'SW':'NE');
function near(t){
  const c=[];
  for(let dx=-2;dx<=2;dx++)for(let dy=-2;dy<=2;dy++){const x=t[0]+dx,y=t[1]+dy;
    if(x<0||y<0||x>=W||y>=D||B[x][y])continue;
    if(agents.some(o=>o.spot&&o.spot.t[0]===x&&o.spot.t[1]===y))continue;c.push([x,y]);}
  return c.length?pick(c):t;
}
function claim(a,k){
  const z=zoneFor(k);if(z==='desk')return a.ds;
  const list=S[z],free=list.filter(s=>!s.by||s.by===a);
  if(free.length){const s=z==='couch'||z==='meet'||z==='arm'?pick(free):free[0];s.by=a;return s;}
  const t=near(list[0].t);
  return{t,p:[t[0]+.5,t[1]+.5],f:faceTo(list[0].t[0]-t[0],list[0].t[1]-t[1])};
}
const release=a=>{for(const z in S)for(const s of S[z])if(s.by===a)s.by=null;};
function path(sx,sy,tx,ty){
  const key=(x,y)=>x*D+y,h=(x,y)=>Math.abs(x-tx)+Math.abs(y-ty);
  const open=[[sx,sy]],came=new Map(),gs=new Map([[key(sx,sy),0]]),fs=new Map([[key(sx,sy),h(sx,sy)]]);
  while(open.length){
    let bi=0;for(let i=1;i<open.length;i++)if(fs.get(key(...open[i]))<fs.get(key(...open[bi])))bi=i;
    const [x,y]=open.splice(bi,1)[0];
    if(x===tx&&y===ty){const res=[];let k=key(x,y);while(came.has(k)){res.unshift([Math.floor(k/D),k%D]);k=came.get(k);}return res;}
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const nx=x+dx,ny=y+dy;
      if(nx<0||ny<0||nx>=W||ny>=D)continue;
      if(B[nx][ny]&&!(nx===tx&&ny===ty))continue;
      const nk=key(nx,ny),ng=gs.get(key(x,y))+1;
      if(ng<(gs.has(nk)?gs.get(nk):1e9)){came.set(nk,key(x,y));gs.set(nk,ng);fs.set(nk,ng+h(nx,ny));if(!open.some(o=>o[0]===nx&&o[1]===ny))open.push([nx,ny]);}
    }
  }
  return null;
}
// smooth route: grid path, then straightened wherever there is clear line of sight
function walkable(x,z,ends){
  if(z<0)return x>11.22&&x<11.78&&z>-1.3;
  for(const e of ends)if(Math.hypot(x-e[0],z-e[1])<.45)return true;
  if(x<0||x>=W||z>=D)return false;
  return!B[Math.floor(x)][Math.floor(z)];
}
function los(p,q,ends){
  const n=Math.max(1,Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/.08));
  for(let i=0;i<=n;i++){const x=p[0]+(q[0]-p[0])*i/n,z=p[1]+(q[1]-p[1])*i/n;
    for(const [ox,oz] of [[0,0],[.21,0],[-.21,0],[0,.21],[0,-.21]])if(!walkable(x+ox,z+oz,ends))return false;}
  return true;
}
function route(from,to,goal){
  const sx=Math.min(W-1,Math.max(0,Math.floor(from[0]))),sz=Math.min(D-1,Math.max(0,Math.floor(from[1])));
  const t=sx===goal[0]&&sz===goal[1]?[]:(path(sx,sz,goal[0],goal[1])||[]);
  const raw=[from,...t.map(([x,y])=>[x+.5,y+.5]),to],ends=[from,to],out=[raw[0]];
  let i=0;while(i<raw.length-1){let j=raw.length-1;while(j>i+1&&!los(raw[i],raw[j],ends))j--;out.push(raw[j]);i=j;}
  return out;
}
const standPt=sp=>sp.seat?[sp.p[0]+sp.so[0],sp.p[1]+sp.so[1]]:sp.p;
function goTo(a,sp){
  a.target=sp;a.mq=[];
  if(a.seatSpot===sp){if(a.sitAmt<.999)a.mq.push({t:'sit',spot:sp});return;}
  let from=[a.x,a.y];
  if(a.seatSpot){a.mq.push({t:'up'});from=standPt(a.seatSpot);}
  const to=standPt(sp);
  if(Math.hypot(from[0]-to[0],from[1]-to[1])>.04)a.mq.push({t:'walk',pts:route(from,to,sp.t)});
  a.mq.push({t:'turn',to:FA[sp.f]});
  if(sp.seat)a.mq.push({t:'sit',spot:sp});
}
// follow the route with a look-ahead point: curves round corners, eases in and out, gives way to others
function walkSeg(a,sg,dt){
  const P=sg.pts;
  if(!sg.cum){sg.cum=[0];for(let i=1;i<P.length;i++)sg.cum.push(sg.cum[i-1]+Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]));sg.tot=sg.cum[sg.cum.length-1];sg.s=0;sg.i=0;sg.pre=1;}
  let best=1e9,bs=sg.s,bi=sg.i;
  for(let i=sg.i;i<Math.min(P.length-1,sg.i+3);i++){const A=P[i],Bq=P[i+1],L=sg.cum[i+1]-sg.cum[i]||1e-6;
    let t=((a.x-A[0])*(Bq[0]-A[0])+(a.y-A[1])*(Bq[1]-A[1]))/(L*L);t=Math.max(0,Math.min(1,t));
    const d=Math.hypot(a.x-A[0]-(Bq[0]-A[0])*t,a.y-A[1]-(Bq[1]-A[1])*t);if(d<best){best=d;bs=sg.cum[i]+t*L;bi=i;}}
  if(bs>=sg.s){sg.s=bs;sg.i=bi;}
  const at=s=>{let i=0;while(i<P.length-2&&sg.cum[i+1]<s)i++;const L=sg.cum[i+1]-sg.cum[i]||1e-6,t=Math.min(1,Math.max(0,(s-sg.cum[i])/L));return[P[i][0]+(P[i+1][0]-P[i][0])*t,P[i][1]+(P[i+1][1]-P[i][1])*t];};
  const end=P[P.length-1],dEnd=Math.hypot(end[0]-a.x,end[1]-a.y),rem=sg.tot-sg.s;
  if(dEnd<.02){a.x=end[0];a.y=end[1];a.v=0;return true;}
  const cp=rem<.5?end:at(Math.min(sg.tot,sg.s+.55));
  let diff=wrap(Math.atan2(cp[0]-a.x,cp[1]-a.y)-a.hd);
  if(sg.pre){if(Math.abs(diff)>.55&&dEnd>.3){const s=2.6*dt,q=Math.sign(diff)*Math.min(s,Math.abs(diff));a.hd+=q;a.ph+=Math.abs(q)*1.1;a.turning=1;a.v=0;return false;}sg.pre=0;}
  let slow=1;
  if(!(a.ghost>st)){
    for(const o of agents){if(o===a)continue;const dx=o.x-a.x,dz=o.y-a.y,dd=Math.hypot(dx,dz);
      if(dd<1.1&&dd>1e-3){const fw=(dx*Math.sin(a.hd)+dz*Math.cos(a.hd))/dd;if(fw>.5){slow=Math.min(slow,Math.max(0,(dd-.5)/.55));if(dd<.9&&dEnd>.6)diff+=.5*(1-dd/.9);}}}
    if(slow<.15){a.blockT=(a.blockT||0)+dt;if(a.blockT>1.3){a.ghost=st+1.8;a.blockT=0;}}else a.blockT=0;
  }
  a.hd+=Math.max(-3*dt,Math.min(3*dt,diff));
  const vDes=Math.min(1.2,Math.sqrt(2*dEnd)+.05)*Math.max(.3,1-Math.abs(diff)/1.5)*(.3+.7*slow);
  a.v+=Math.max(-2.4*dt,Math.min(1.4*dt,vDes-a.v));
  if(dEnd<.3){const k=Math.min(1,a.v*dt/dEnd);a.x+=(end[0]-a.x)*k;a.y+=(end[1]-a.y)*k;}
  else{a.x+=Math.sin(a.hd)*a.v*dt;a.y+=Math.cos(a.hd)*a.v*dt;}
  a.ph+=a.v*dt/Math.max(.45,3.68*Math.sin(.36*Math.min(1,a.v/1.15)))*Math.PI*2;
  return false;
}
function move(a,dt){
  const sg=a.mq[0];let done=false;
  if(sg.t==='walk')done=walkSeg(a,sg,dt);
  else if(sg.t==='turn'){const d=wrap(sg.to-a.hd),s=2.6*dt;a.v=0;if(Math.abs(d)<=s){a.hd=sg.to;done=true;}else{a.hd+=Math.sign(d)*s;a.ph+=s*1.1;a.turning=1;}}
  else if(sg.t==='sit'){const sp=sg.spot;if(sg.k==null){sg.k=0;sg.s0=a.sitAmt;}sg.k+=dt/1.0;a.seatSpot=sp;a.lastSeat=sp;
    a.sitAmt=sg.s0+(1-sg.s0)*ease(Math.min(1,sg.k));a.x=sp.p[0]+sp.so[0]*(1-a.sitAmt);a.y=sp.p[1]+sp.so[1]*(1-a.sitAmt);done=sg.k>=1;}
  else if(sg.t==='up'){const sp=a.seatSpot;if(!sp){done=true;}else{if(sg.k==null){sg.k=0;sg.s0=a.sitAmt;}sg.k+=dt/.9;
    a.sitAmt=sg.s0*(1-ease(Math.min(1,sg.k)));a.x=sp.p[0]+sp.so[0]*(1-a.sitAmt);a.y=sp.p[1]+sp.so[1]*(1-a.sitAmt);if(sg.k>=1){a.sitAmt=0;a.seatSpot=null;done=true;}}}
  if(done){a.mq.shift();if(!a.mq.length)arrive(a);}
}
function task(a){
  const v=a.vocab,L=[{k:'think',label:'New task: '+pick(v.tasks),d:r(2.5,3.5)}];
  if(Math.random()<.5)L.push({k:'plan',label:'Planning the steps',d:r(4,6)});
  for(let i=0,n=ri(1,2);i<n;i++)L.push({k:'read',label:'Reading '+pick(v.files),d:r(4,6.5)});
  if(Math.random()<.4)L.push({k:'web',label:pick(v.web),d:r(3.5,5)});
  L.push({k:'edit',label:'Editing '+pick(v.files),d:r(5,8)});
  if(v.asks.length&&Math.random()<.45){const q=pick(v.asks);L.push({k:'ask',label:'Wants to use '+q.tool,ask:q,d:60});}
  L.push({k:'run',label:'Running '+pick(v.cmds),d:r(3.5,5),fail:Math.random()<.35});
  L.push({k:'done',label:'Finished the task',d:2.6});
  L.push({k:'idle',label:pick(['Coffee break','Waiting for a new task','Between tasks']),d:r(8,14)});
  return L;
}
function chatTask(a){
  const v=a.vocab,L=[{k:'think',label:'New chat: '+pick(v.tasks),d:r(2.5,3.5)}];
  if(Math.random()<.5)L.push({k:'web',label:pick(v.web),d:r(3.5,5)});
  L.push({k:'edit',label:'Writing the reply',d:r(4,6)},{k:'done',label:'Reply finished',d:2.4},{k:'idle',label:'Waiting for the next message',d:r(10,16)});
  return L;
}
let subN=0,hooks={add(){},remove(){},rebuild(){}};
function spawnSub(par,liveLabel){
  const s={id:'sub'+(++subN),sub:true,parent:par,name:'Helper',tie:par.tie,tag:par.tag,hair:pick(['#2b1d14','#c9a46c','#5e3420']),hs:pick(['short','crop']),skin:pick(['#e9b994','#c28a5e','#8a5a3b','#f1d0b2']),
    ...body0(),x:11.5,y:-1.0,
    q:[{k:'read',label:'Helper: '+pick(['searching for usages','exploring the codebase','checking the tests']),d:r(4,5.5)},{k:pick(['read','web']),label:'Helper: '+pick(['reading the docs','reading '+pick(par.vocab.files.length?par.vocab.files:['notes.md'])]),d:r(3.5,5)}]};
  if(liveLabel){s.live=true;s.q=[{k:'read',label:'Helper: '+liveLabel,d:Infinity}];}
  agents.push(s);hooks.add(s);if(!liveLabel)log(par,'helper started','Explore');startAct(s);
}
function startAct(a){
  if(!a.q.length)a.q=a.sub?[{k:'leave',label:'Helper: reporting back',d:0}]:a.live?[{k:'idle',label:a.conn?'Waiting for a new task':'No sessions yet',d:Infinity}]:a.vocab.chat?chatTask(a):task(a);
  const act=a.q.shift();a.act=act;a.left=act.d;a.approved=false;
  noteAct(a,act.k,act.label);
  if(!a.live&&!a.sub)demoSession(a,act);
  if(!muteAlerts&&!a.sub&&!a.live){if(act.k==='ask')alertAsk(a,act);else if(act.k==='done')alertDone(a);}
  if(act.k==='done')stats.done++;
  release(a);a.spot=claim(a,act.k);goTo(a,a.spot);
  if(act.k!=='leave'&&!a.live)log(a,(EV[(a.sub?a.parent:a).sessions[0]?(a.sub?a.parent:a).sessions[0].provider:'claude-code']||{})[act.k]||act.k,act.label);
  if(!a.live&&!a.sub&&act.k==='read'&&!agents.some(x=>x.sub&&x.parent===a)&&a.vocab===VOCAB.engineer&&Math.random()<.5)spawnSub(a);
}
function finish(a){
  const act=a.act;
  if(act.k==='run'){stats.runs++;if(act.fail)stats.fails++;}
  if(act.k==='run'&&act.fail){const n=ri(1,3),t=/test/.test(act.label),l=/lint|ruff|tsc/.test(act.label);
    a.q.unshift({k:'react',label:t?n+(n>1?' tests failed':' test failed'):l?n+(n>1?' errors found':' error found'):'Command failed',d:2.4},{k:'edit',label:t?'Fixing the failing test':'Fixing the errors',d:r(4,6)},{k:'run',label:act.label+' again',d:r(3.5,4.5)});}
  startAct(a);
}
function arrive(a){
  if(a.act&&a.act.k==='leave'){release(a);agents.splice(agents.indexOf(a),1);hooks.remove(a);if(!a.parent.live)log(a.parent,'helper finished','Explore finished');}
}
// Straight to the place they are going, for reduced motion.
function jump(a){const sp=a.target;a.mq=[];a.v=0;if(!sp)return;a.x=sp.p[0];a.y=sp.p[1];a.hd=FA[sp.f];a.seatSpot=sp.seat?sp:null;a.sitAmt=sp.seat?1:0;if(sp.seat)a.lastSeat=sp;arrive(a);}
function update(a,dt){
  a.turning=0;
  if(a.lastSeat&&!a.seatSpot&&Math.hypot(a.x-a.lastSeat.p[0],a.y-a.lastSeat.p[1])>2.5)a.lastSeat=null;
  if(a.mq.length){if(CALM)jump(a);else move(a,dt);return;}
  a.v=0;
  if(!a.act)return;
  a.left-=dt;
  if(a.act.k==='ask'&&!a.approved){if(a.left<=0)demoExpire(a);}
  else if(a.left<=0)finish(a);
}
const here=(a,k)=>a.act&&a.act.k===k&&!a.mq.length;
const atDesk=a=>a.act&&a.spot===a.ds&&!a.mq.length;

/* ---------- demo sessions and requests (simulated; live mode uses the connector) ---------- */
const DEMO_REQ=[];
let reqN=0;
function demoSessionsFor(e){
  return (DEMO_SESSIONS[e.id]||[{provider:e.provider||'other',project:'sample-project'}]).map((s,i)=>{const sid=demoSid(e.id,i);return{key:`${s.provider}:${sid}`,sessionId:sid,provider:s.provider,providerName:providerName(s.provider),
    project:s.project,cwd:'',appLabel:s.appLabel||'',observedModel:s.model||'',employeeId:e.id,visibility:(s.confidential||e.confidential)?'confidential':'visible',
    kind:i?'done':'idle',label:i?'Finished the task':'Idle',ts:Date.now()-(i?4*60e3:0),failure:false,pending:0,completions:i?1:0,failures:0,task:'',command:'',files:[],events:[]};});
}
// Sample session IDs for the demo, shaped like real ones.
const demoSid=(id,i)=>{let n=7;for(const c of id+':'+i)n=(n*31+c.charCodeAt(0))>>>0;const x=n.toString(16).padStart(8,'0');return `${x}-${x.slice(0,4)}-4${x.slice(1,4)}-8${x.slice(4,7)}-${x}${x.slice(0,4)}`;};
function demoSession(a,act){
  if(!a.sessions.length)a.sessions=demoSessionsFor(a.emp);
  const s=a.sessions[0],priv=s.visibility==='confidential'||CONFIG.privacy.mode,now=Date.now();
  if(act.k!=='leave'){s.kind=act.k;s.label=priv?(GENERIC_LABEL[act.k]||'Activity'):act.label;s.ts=now;s.failure=act.k==='react';
    if(act.k==='done')s.completions++;if(act.k==='react')s.failures++;
    if(act.k==='think'&&!priv)s.task=act.label.replace(/^New (task|chat): /,'');
    if(act.k==='run'&&!priv)s.command=act.label.replace(/^Running /,'');
    const f=/^(?:Editing|Reading) (\S+)/.exec(act.label);if(f&&!priv){s.files=[{name:f[1].split('/').pop(),op:act.k==='edit'?'edit':'read',ts:now},...s.files.filter(x=>x.name!==f[1].split('/').pop())].slice(0,12);}
    s.events=[{ts:now,kind:act.k,label:s.label},...s.events].slice(0,25);}
  if(act.k==='ask'&&act.ask){
    const q=act.ask,id='demo-'+(++reqN);
    DEMO_REQ.unshift({id,kind:'approval',state:'pending',answerable:true,sessionKey:s.key,sessionId:s.sessionId,provider:s.provider,providerName:s.providerName,employeeId:a.id,project:s.project,cwd:'C:\\code\\'+s.project,
      tool:q.tool,label:'Wants to use '+q.tool,command:q.command,input:{command:q.command,description:'Sample request (demo)'},commandHash:id,needsReveal:priv,createdAt:now,expiresAt:now+act.d*1000/Math.max(1,speed),note:''});
    s.pending=1;
  }
}
function demoClose(a,state,note){
  const s=a.sessions[0];if(!s)return;
  for(const q of DEMO_REQ)if(q.sessionKey===s.key&&q.state==='pending'){q.state=state;q.closedAt=Date.now();q.note=note;if(state==='approved'||state==='denied'){q.decidedAt=q.deliveredAt=Date.now();q.decision=state==='approved'?'allow':'deny';}if(typeof demoLogged==='function')demoLogged(q);}
  s.pending=0;
}
function demoExpire(a){demoClose(a,'expired','No answer in time. The provider asked in its own window instead.');a.approved=true;a.left=.5;log(a,'request expired',a.act.label);}
function approve(a){
  if(!a.act||a.act.k!=='ask'||a.approved)return false;
  a.approved=true;a.left=.9;me.nodUntil=st+1.4;if(a.act.ask)a.q.unshift({k:'run',label:'Running '+a.act.ask.command,d:5,fail:false});demoClose(a,'approved','Delivered to the provider (demo).');log(a,'approved by you',a.act.label);return true;
}
function deny(a){
  if(!a.act||a.act.k!=='ask'||a.approved)return false;
  a.approved=true;a.left=.6;a.q.unshift({k:'think',label:'Finding another way',d:3});demoClose(a,'denied','Delivered to the provider (demo).');log(a,'denied by you',a.act.label);return true;
}
// Background activity for second sessions in the demo, so one agent visibly has several.
function demoBackground(){
  for(const a of main()){if(a.live)continue;for(const s of a.sessions.slice(1)){if(Math.random()<.35){const k=pick(['edit','run','read','done','plan']);const lab={edit:'Editing invoice.ts',run:'Running npm test',read:'Reading ledger.ts',done:'Finished the task',plan:'Planning the steps'}[k];
    const priv=s.visibility==='confidential'||CONFIG.privacy.mode;s.kind=k;s.label=priv?(GENERIC_LABEL[k]||'Activity'):lab;s.ts=Date.now();if(k==='done')s.completions++;s.events=[{ts:s.ts,kind:k,label:s.label},...s.events].slice(0,25);}}}
}
const GENERIC_LABEL={think:'Started a task',plan:'Planning',read:'Reading code',web:'Researching online',edit:'Editing a file',run:'Running a command',react:'A command failed',ask:'Needs your attention',done:'Finished',idle:'Idle'};

// The time limit of a request follows the demo's own clock: it stands still while the demo is paused.
// It is set in whole seconds, so the number shown can't flicker between two.
function demoDeadlines(){for(const q of DEMO_REQ){if(q.state!=='pending')continue;const a=byId(q.employeeId);if(a&&a.act&&a.act.k==='ask'&&!a.approved)q.expiresAt=Date.now()+Math.round(a.left/speed)*1000;}}

/* ---------- keep the people in the office in step with the agent list ---------- */
function syncAgents(){
  const emps=CONFIG.employees.filter(e=>!e.founder&&e.desk!=null);
  for(const a of main().slice()){
    if(emps.some(e=>e.id===a.id))continue;
    for(const s of agents.filter(x=>x.sub&&x.parent===a)){release(s);hooks.remove(s);agents.splice(agents.indexOf(s),1);}
    release(a);hooks.remove(a);agents.splice(agents.indexOf(a),1);
  }
  for(const e of emps){
    let a=byId(e.id);
    if(!a){a=newAgent(e);agents.push(a);if(!LIVE)a.sessions=demoSessionsFor(e);hooks.add(a);a.q=[];a.act={k:'idle',label:LIVE?'No sessions yet':'Settling in',d:LIVE?Infinity:r(1,4)};a.left=a.act.d;continue;}
    applyEmp(a,e);a.vocab=vocabFor(e);
    const look=JSON.stringify(e.appearance);if(look!==a.look){a.look=look;hooks.rebuild(a);}
    const ds=DESK_SPOTS[e.desk];
    if(a.ds!==ds){a.ds=ds;if(a.act&&(zoneFor(a.act.k)==='desk')){a.q.unshift({...a.act});startAct(a);}}
    if(!LIVE)for(const s of a.sessions)s.visibility=e.confidential?'confidential':(DEMO_SESSIONS[e.id]||[]).some(x=>x.project===s.project&&x.confidential)?'confidential':'visible';
  }
  const off=CONFIG.employees.filter(e=>!e.founder&&e.desk==null);
  for(const a of away.slice())if(!off.some(e=>e.id===a.id))away.splice(away.indexOf(a),1);
  for(const e of off){let a=away.find(x=>x.id===e.id);if(!a){a=newAgent(e);a.away=true;a.act={k:'idle',label:'No desk in the office'};if(!LIVE)a.sessions=demoSessionsFor(e);away.push(a);}applyEmp(a,e);}
  applyEmp(me,founder());const fl=JSON.stringify(founder().appearance);if(fl!==me.look){me.look=fl;hooks.rebuild(me);}
  if(!person(sel))sel=team()[0]?team()[0].id:null;
}
