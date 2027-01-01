// Agent Office start-up and the frame loop.
function place(a,act){a.act=act;a.left=act.d;a.approved=false;release(a);const sp=a.spot=claim(a,act.k);a.target=sp;a.mq=[];a.x=sp.p[0];a.y=sp.p[1];a.hd=FA[sp.f];
  if(sp.seat){a.seatSpot=sp;a.lastSeat=sp;a.sitAmt=1;}else{a.seatSpot=null;a.sitAmt=0;}noteAct(a,act.k,act.label);demoSession(a,act);}
// The demo opens with something happening in each part of the office.
function demoStart(){
  for(const a of main()){
    const v=a.vocab;a.q=v.chat?chatTask(a):task(a);
    if(v===VOCAB.engineer){while(a.q[0].k!=='edit')a.q.shift();const ed=a.q.shift();a.q=a.q.filter(x=>x.k!=='ask');a.q.unshift({k:'ask',label:'Wants to use Bash',ask:v.asks[0],d:45});place(a,{...ed,d:8});}
    else if(v===VOCAB.qa){while(a.q[0].k!=='run')a.q.shift();const rn=a.q.shift();rn.fail=true;place(a,rn);}
    else if(v===VOCAB.strategy){while(a.q[0].k!=='edit')a.q.shift();place(a,{k:'web',label:v.web[1]||v.web[0],d:6});}
    else{a.q=[];place(a,{k:'idle',label:'Waiting for the next message',d:9});}
  }
}
let last=performance.now(),lastUI=0,lastBg=0,lastDraw=0,shown=false;
// At most 60 frames a second (24 in low-power mode), whatever the screen's refresh rate. Hidden tabs draw nothing.
function frame(now){
  const raw=Math.min(.1,(now-last)/1000),dt=paused?0:raw*speed;last=now;
  let rem=dt;while(rem>1e-6){const step=Math.min(.033,rem);st+=step;for(const a of agents.slice())update(a,step);rem-=step;}
  if(renderer&&now-lastDraw>=(SET.lowPower?1000/24:1000/60)-2){renderFrame(Math.min(.25,(now-(lastDraw||now))/1000)*(paused?0:speed),now);lastDraw=now;if(!shown){$('load').hidden=true;shown=true;}}
  overlay();
  if(now-lastUI>250){
    refreshPeople();if(LIVE)for(const a of main())drive(a);
    updateRoster();renderDetail();renderQueue();renderUnassigned();renderConn();trackTL();
    const n=openReqs().length,tt=(n?'('+n+') ':'')+'Agent Office';if(document.title!==tt)document.title=tt;
    lastUI=now;
  }
  if(!LIVE&&!paused&&now-lastBg>9000/speed){demoBackground();lastBg=now;}
  requestAnimationFrame(frame);
}
initUI();syncAgents();refreshPeople();
if(LIVE)startLive();else{demoStart();const first=main().find(a=>a.vocab.asks.length);if(first)sel=first.id;}
syncUI();if(renderer)applyLow();
requestAnimationFrame(frame);
