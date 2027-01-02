// Agent Office 3D office: the people, how they are built and how they move.
function buildPeople(scene,kit){
const{M,grp,mk,NAVY}=kit;
// Each shape and plain colour is made once and shared by everyone: helpers come and go all day.
const made=new Map(),once=(k,f)=>{if(!made.has(k))made.set(k,f());return made.get(k);};
const geo=(type,...n)=>once(type+n,()=>new THREE[type](...n));
const cyl=(a,b,c,d)=>geo('CylinderGeometry',a,b,c,d),RBG=(...n)=>once('rounded'+n,()=>kit.RBG(...n));
const BASIC=(c,o)=>once('basic'+c+(o?JSON.stringify(o):''),()=>kit.BASIC(c,o));
const bx=(x1,y1,z1,x2,y2,z2,mat,parent,rad=0,cast=true)=>mk(geo('BoxGeometry',+(x2-x1).toFixed(5),+(y2-y1).toFixed(5),+(z2-z1).toFixed(5)),mat,(x1+x2)/2,(y1+y2)/2,(z1+z2)/2,parent,cast);
const flat=(name,pts)=>once(name,()=>{const s=new THREE.Shape();pts.forEach(([x,y],i)=>i?s.lineTo(x,y):s.moveTo(x,y));return new THREE.ShapeGeometry(s);});
const SHIRT=M('#f6f7fa',.6),SHOE=M('#111216',.28,.1),TIGHTS=M('#23202a',.6),EYE=M('#14161b',.3);
function makePerson(a){
  const sub=a.sub,suitC=sub?'#eef1f5':a.suit,suitM=M(suitC,sub?.6:.72),dark=M(sh(suitC,.7),.72),trM=M(sub?'#3a3f4b':sh(a.suit,.92),.72),skinM=M(a.skin,.55),hairM=M(a.hair,.5),tieM=M(a.tie,.4,.05);
  const root=new THREE.Group(),body=new THREE.Group();root.add(body);scene.add(root);
  const pelv=grp(0,0,0,body,.95),chest=grp(0,0,0,body,.95);
  // legs: hip > knee > ankle, so feet can stay flat on the floor
  const hips=[],knees=[],ankles=[];
  for(const s of [-1,1]){const hp=grp(s*.095,0,0,pelv,-.03);
    mk(cyl(.085,.072,.46,14),a.skirt?suitM:trM,0,-.23,0,hp);
    const kn=grp(0,0,0,hp,-.46);mk(cyl(.07,.058,.4,14),a.skirt?TIGHTS:trM,0,-.2,0,kn);
    const an=grp(0,0,0,kn,-.4);mk(RBG(.11,.08,.27,.035),SHOE,0,-.02,.05,an);
    hips.push(hp);knees.push(kn);ankles.push(an);}
  const skirt=a.skirt?mk(cyl(.2,.25,.46,24),suitM,0,-.23,0,pelv):null;
  mk(RBG(.34,.2,.22,.06),a.skirt?suitM:trM,0,-.03,0,pelv);
  // upper body pivots at the waist so it can lean and twist
  const torso=mk(RBG(.42,.58,.25,.08),suitM,0,.25,0,chest);
  if(!sub){mk(flat('collar',[[-.08,0],[.08,0],[0,-.24],[-.08,0]]),SHIRT,0,.52,.1265,chest,false);
    for(const s of [-1,1]){const l=mk(geo('BoxGeometry',.024,.26,.01),dark,s*.047,.405,.128,chest,false);l.rotation.z=-s*.32;}
    mk(geo('SphereGeometry',.013,8,6),dark,0,.17,.126,chest,false);
    mk(geo('BoxGeometry',.06,.025,.008),tieM,.12,.42,.127,chest,false);
    bx(-.165,.3,.124,-.095,.39,.131,M('#f4f6f8',.5),chest,0,false);bx(-.165,.366,.1315,-.095,.39,.1325,BASIC(a.tie),chest,0,false);}
  mk(geo('BoxGeometry',.05,.045,.02),tieM,0,.498,.13,chest,false);
  const tie=mk(flat('tie',[[-.022,0],[.022,0],[.034,-.2],[0,-.24],[-.034,-.2],[-.022,0]]),tieM,0,.478,.13,chest,false);tie.scale.y=sub?1.05:.82;
  mk(cyl(.052,.056,.1,12),skinM,0,.585,0,chest);mk(cyl(.064,.07,.05,14),SHIRT,0,.545,0,chest);
  const head=grp(0,0,0,chest,.74);head.rotation.order='YXZ';
  mk(geo('SphereGeometry',.115,26,20),skinM,0,0,0,head).scale.set(1,1.1,1.04);
  for(const s of [-1,1]){mk(geo('SphereGeometry',.013,8,8),EYE,s*.042,.005,.11,head,false);mk(geo('SphereGeometry',.025,10,8),skinM,s*.113,-.005,0,head);}
  const hs=a.hs;
  if(hs==='crop')mk(geo('SphereGeometry',.119,24,18),hairM,0,.034,-.024,head).scale.set(1.01,1.05,1.04);
  else mk(geo('SphereGeometry',.122,24,18),hairM,0,.03,-.02,head).scale.set(1.03,1.08,1.06);
  if(hs==='bun')mk(geo('SphereGeometry',.058,16,12),hairM,0,.09,-.11,head);
  if(hs==='long')mk(RBG(.26,.32,.1,.045),hairM,0,-.12,-.075,head);
  if(a.glasses)mk(geo('BoxGeometry',.21,.02,.012),M('#14161b',.3,.4),0,.014,.124,head,false);
  if(a.beard)mk(geo('SphereGeometry',.12,24,12,.25,2.64,Math.PI*.56,Math.PI*.36),hairM,0,0,.004,head).scale.set(1.02,1.1,1.06);
  const lipM=M('#4a2a26',.6),browM=M(a.hs==='crop'?'#8a8d96':a.hair,.6),mz=a.beard?.126:.117;
  const mN=mk(geo('BoxGeometry',.036,.007,.006),lipM,0,-.052,mz,head,false);
  const mS=mk(geo('TorusGeometry',.02,.0045,6,14,Math.PI),lipM,0,-.044,mz-.001,head,false);mS.rotation.z=Math.PI;
  const mF=mk(geo('TorusGeometry',.02,.0045,6,14,Math.PI),lipM,0,-.066,mz-.003,head,false);
  const brows=[-1,1].map(s=>mk(geo('BoxGeometry',.032,.008,.007),browM,s*.043,.036,.118,head,false));
  const shl=[],elb=[];
  for(const s of [-1,1]){const p=grp(s*.265,0,0,chest,.48);
    mk(geo('SphereGeometry',.064,12,10),suitM,0,0,0,p);mk(cyl(.058,.052,.3,12),suitM,0,-.15,0,p);
    const e=grp(0,0,0,p,-.3);mk(cyl(.052,.046,.26,12),suitM,0,-.13,0,e);mk(cyl(.047,.047,.03,12),SHIRT,0,-.275,0,e);mk(geo('SphereGeometry',.048,12,10),skinM,0,-.31,0,e);
    shl.push(p);elb.push(e);}
  const cup=mk(cyl(.035,.03,.1,14),M('#ffffff',.4),0,-.34,.05,elb[1]);
  const binder=bx(-.03,-.6,-.12,.03,-.3,.12,NAVY,elb[1]);
  const folder=bx(-.02,-.48,-.1,.02,-.26,.22,M('#dfe6f2',.6),elb[0]);
  const ring=new THREE.Mesh(geo('RingGeometry',.34,.41,48),BASIC(a.tie||'#4fc1c6',{transparent:true,opacity:.9}));ring.rotation.x=-Math.PI/2;ring.position.y=.014;root.add(ring);
  const mark=new THREE.Mesh(geo('OctahedronGeometry',.08),BASIC('#e8452c'));mark.position.y=2.15;root.add(mark);
  a.m={face:{mN,mS,mF,brows},root,body,pelv,chest,torso,hips,knees,ankles,shl,elb,head,cup,binder,folder,ring,mark,skirt,j:{shL:0,shR:0,shLz:.07,shRz:-.07,elL:-.14,elR:-.14,hy:0,hp:0,lean:0,cy:0}};
  root.position.set(a.x,0,a.y);root.rotation.y=a.hd;
}
// gait: one leg's hip and knee angle for a phase in the stride
function legAt(phi,G){
  const pm=((phi%6.2832)+6.2832)%6.2832;
  const hip=-.36*G*Math.sin(phi);
  const kn=G*(.95*Math.max(0,Math.cos(phi+.35))**2+(pm>1.5708&&pm<3.1416?.14*Math.sin(2*(pm-1.5708)):0));
  return[hip,kn,pm>=1.5708&&pm<=4.7124];
}
const ext=(h,q)=>.46*Math.cos(h)+.46*Math.cos(h+q);
const nodding=a=>!CALM&&a.nodUntil>st;
function pose(a,dt){
  const m=a.m,j=m.j,moving=a.mq.length>0,k=moving?null:(a.act&&a.act.k),sit=a.sitAmt,seatT=a.seatSpot&&a.seatSpot.seat;
  m.root.position.set(a.x,0,a.y);m.root.rotation.y=a.hd;
  const G=Math.max(Math.min(1,a.v/1.15),a.turning?.3:0),ph=a.ph,t=st+a.seed*10;
  // legs, straight from the gait so feet don't slide
  let [hL,kL,sL]=legAt(ph,G),[hR,kR,sR]=legAt(ph+Math.PI,G);
  const still=(1-G)*(1-sit),w=Math.sin(t*.45)*still;
  kL+=.12*Math.max(0,w);kR+=.12*Math.max(0,-w);
  hL+=(-1.5-hL)*sit;hR+=(-1.5-hR)*sit;kL+=(1.5-kL)*sit;kR+=(1.5-kR)*sit;
  if(seatT==='couch'&&sit>.5){const s=(sit-.5)*2;kL-=.35*s;kR-=.2*s;}
  let by=Math.max(ext(hL,kL),ext(hR,kR))-.92;if(sit<.01)by*=.75;
  if(a.seatSpot)by=Math.max(by,seatT==='couch'?-.39:-.37);
  m.hips[0].rotation.x=hL;m.hips[1].rotation.x=hR;m.knees[0].rotation.x=kL;m.knees[1].rotation.x=kR;
  m.ankles[0].rotation.x=-(hL+kL)*(sL||sit>.5?1:.55)-(sL?0:.12*G);
  m.ankles[1].rotation.x=-(hR+kR)*(sR||sit>.5?1:.55)-(sR?0:.12*G);
  m.body.position.y=by;m.body.position.x=.02*G*Math.cos(ph)+.018*w;
  m.pelv.rotation.y=.09*G*Math.sin(ph);m.pelv.rotation.z=-.03*w;
  const br=Math.sin(t*1.6);m.torso.scale.set(1+.008*br,1+.01*br,1+.02*br);
  // arms, lean and head: targets, then eased toward
  const T={shL:0,shR:0,shLz:.07,shRz:-.07,elL:-.14,elR:-.14,hy:0,hp:.03,lean:0,cy:0};
  const as=Math.sin(ph-.3);
  T.shL=.3*G*as;T.shR=-.3*G*as;T.elL-=.32*G*Math.max(0,-as);T.elR-=.32*G*Math.max(0,as);T.lean=.05*G;T.cy=-.07*G*Math.sin(ph);T.hp=.04+.04*G;
  if(a.sub){T.shL=-.2;T.elL=-1.4;T.shLz=.12;}
  if(sit>0){T.shL+=(-.32-T.shL)*sit;T.shR+=(-.32-T.shR)*sit;T.elL+=(-1.1-T.elL)*sit;T.elR+=(-1.1-T.elR)*sit;if(sit<.99)T.lean+=.38*Math.sin(Math.PI*sit);}
  if(seatT==='couch'&&sit>.99){T.lean=-.12;T.shL=-.12;T.elL=-.75;T.shR=-.25;T.elR=-.9;}
  const tc=p=>((t%p)+p)%p;let showBinder=false,showCup=false;
  if(k)switch(k){
    case 'edit':case 'run':{const burst=.35+.65*Math.max(0,Math.sin(t*.42)),base=sit>.5?-.55:-.75;
      T.shL=T.shR=base;T.elL=-1.02+.07*burst*Math.sin(t*11.3);T.elR=-1.02+.07*burst*Math.sin(t*13.9+1.3);T.shLz=-.04;T.shRz=.04;
      if(sit>.5&&Math.sin(t*.29)>.82){T.shR=-.42;T.shRz=-.26;T.elR=-1.2;}
      T.hp=sit>.5?.12:.25;T.hy=.16*Math.sin(t*.23);T.lean+=sit>.5?.05:.1;break;}
    case 'think':T.shR=-.6;T.elR=-2.25;T.shRz=.05;T.hp=-.1;T.hy=.25*Math.sin(t*.35);T.lean+=.04;break;
    case 'plan':if(tc(5)<2.6){T.shR=-1.4+.12*Math.sin(t*1.7);T.elR=-.18;T.shRz=-.18;}else{T.shL=T.shR=-.35;T.elL=T.elR=-.95;T.shLz=-.08;T.shRz=.08;}T.hp=-.22;T.hy=.15*Math.sin(t*.6);break;
    case 'read':{const c=tc(6.5);if(c<1.1||c>5.4){T.shR=-1.95;T.elR=-.45;T.hp=-.15;showBinder=c>.8&&c<5.7;}else{T.shL=T.shR=-.62;T.elL=T.elR=-1.45;T.shLz=-.08;T.shRz=.08;T.hp=.34;T.hy=.06*Math.sin(t*.8);showBinder=true;}break;}
    case 'web':T.shR=-1.0;T.elR=-.5;T.shRz=-.12;T.hp=.14;break;
    case 'idle':if(sit<.5){showCup=true;T.shR=-.3;T.elR=-1.6;if(tc(7)<1.3){T.shR=-.72;T.elR=-2.35;T.hp=-.15;}}break;
    case 'ask':if(!a.approved){T.shL=T.shR=-.78;T.elL=T.elR=-1.28;T.shLz=-.06;T.shRz=.06;T.hp=.05+.08*Math.sin(t*.4);showBinder=true;}break;
    case 'boss':{const v=agents.find(x=>here(x,'ask')&&!x.approved&&S.boss.includes(x.spot));
      if(v){T.hy=Math.max(-.8,Math.min(.8,wrap(Math.atan2(v.x-a.x,v.y-a.y)-a.hd)));T.hp=-.08;T.shL=T.shR=-.55;T.elL=T.elR=-1.05;}
      else{const burst=.35+.65*Math.max(0,Math.sin(t*.4));T.shL=T.shR=-.55;T.elL=-1.02+.06*burst*Math.sin(t*11.3);T.elR=-1.02+.06*burst*Math.sin(t*13.9+1.3);T.hp=.2;T.hy=.1*Math.sin(t*.2);}break;}
    case 'done':{const c=a.act.d-a.left;if(c<1.8){const s=Math.sin(Math.min(1,c/1.8)*Math.PI);T.shL+=(-2.8-T.shL)*s;T.shR+=(-2.8-T.shR)*s;T.elL+=(-.35-T.elL)*s;T.elR+=(-.35-T.elR)*s;T.lean-=.12*s;T.shLz=.15*s;T.shRz=-.15*s;}break;}
    case 'react':T.shR=-1.25;T.elR=-2.45;T.shRz=-.15;T.hy=.3*Math.sin(t*11);T.hp=.18;break;
  }
  if(!moving&&(k==='idle'||k==='done'||(k==='ask'&&a.approved))){if(!(a.lookN>st)){a.lookN=st+2.5+Math.random()*4;a.lookY=(Math.random()-.5)*1.1;a.lookP=(Math.random()-.5)*.2;}T.hy+=a.lookY;T.hp+=a.lookP;}
  const f=Math.min(1,dt*7);for(const q in T)j[q]+=(T[q]-j[q])*f;
  m.shl[0].rotation.x=j.shL;m.shl[1].rotation.x=j.shR;m.shl[0].rotation.z=-j.shLz;m.shl[1].rotation.z=-j.shRz;
  m.elb[0].rotation.x=j.elL;m.elb[1].rotation.x=j.elR;
  m.chest.rotation.x=j.lean;m.chest.rotation.y=j.cy;m.head.rotation.y=j.hy-j.cy*.6;m.head.rotation.x=j.hp+(nodding(a)?.2*Math.sin((a.nodUntil-st)*11):0);
  m.folder.visible=!!a.sub&&!showBinder;m.cup.visible=showCup;m.binder.visible=showBinder;
  if(m.skirt)m.skirt.visible=sit<.35;
  const expr=(k==='done'||(a===me&&nodding(a))||(k==='ask'&&a.approved)||(k==='idle'&&sit>.9))?'s':k==='react'?'f':'n';
  if(m.face){m.face.mN.visible=expr==='n';m.face.mS.visible=expr==='s';m.face.mF.visible=expr==='f';m.face.brows.forEach((b,i)=>{b.rotation.z=expr==='f'?(i?.32:-.32):0;b.position.y=.036+(expr==='s'?.004:0);});}
  m.ring.visible=a.id===sel;m.mark.visible=k==='ask'&&!a.approved;m.mark.position.y=2.2+by+Math.sin(st*4)*.04;m.mark.rotation.y+=dt*2;
}
return{makePerson,pose};
}
