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
let last=performance.now(),lastUI=0,lastBg=0,lastDraw=0,shown=false,inView=true;
if('IntersectionObserver' in window)new IntersectionObserver(es=>{inView=es[es.length-1].isIntersecting;}).observe(room);
// Frames a second, whatever the screen's refresh rate: 60, or 24 in low-power mode, or 30 while you work in another window.
// Nothing is drawn while the office is scrolled out of view, and browsers stop the loop for hidden tabs and minimised windows.
const frameTime=()=>SET.lowPower?1000/24:document.hasFocus()?1000/60:1000/30;
// Without a graphics card, drawing can take all the time there is, and buttons stop answering. When the page falls
// behind, drawing therefore rests for three times as long as the delay, at most two seconds.
let restUntil=0;
function updateTitle(){const n=openReqs().length,tt=(n?'('+n+') ':'')+'Agent Office';if(document.title!==tt)document.title=tt;}
const nextFrame=()=>COMPACT?setTimeout(()=>frame(performance.now()),100):requestAnimationFrame(frame);
function frame(now){
  if(now-last>150)restUntil=now+Math.min(2000,(now-last)*3);
  const raw=Math.min(.1,(now-last)/1000),dt=paused?0:raw*speed;last=now;
  let rem=dt;while(rem>1e-6){const step=Math.min(.033,rem);if(!CALM)st+=step;for(const a of agents.slice())update(a,step);rem-=step;}
  if(renderer&&(inView||!shown)&&(now>=restUntil||!shown)&&now-lastDraw>=frameTime()-2){renderFrame(Math.min(.25,(now-(lastDraw||now))/1000)*(paused?0:speed),now);overlay();lastDraw=now;if(!shown){$('load').hidden=true;shown=true;}}
  if(now-lastUI>250){
    if(!LIVE)demoDeadlines();
    refreshPeople();if(LIVE)for(const a of team())drive(a);
    updateRoster();renderDetail();renderQueue();renderUnassigned();renderConn();trackTL();updateTitle();
    lastUI=now;
  }
  if(!LIVE&&!paused&&now-lastBg>9000/speed){demoBackground();lastBg=now;}
  nextFrame();
}
initUI();syncAgents();refreshPeople();
if(LIVE)startLive();else{demoStart();const first=main().find(a=>a.vocab.asks.length);if(first)sel=first.id;}
syncUI();if(renderer)applyLow();
nextFrame();
