// Agent Office 3D office: desks, seating, shelves, the server cabinet, your office and the globe.
function buildFurniture(scene,kit){
const{M,BASIC,RBG,mk,bx,grp,wallGrp,ctex,cyl,WHITE,GRAPH,BLACK,CHROME,FRAME,LEATHER,NAVY}=kit;
/* ---- furniture ---- */
const chairs=[];
function officeChair(x,z,ry,spot,out){
  const g=grp(x,z,ry);if(spot)chairs.push({g,rest:[x,z],out,ry,c:0,spot});
  for(let i=0;i<5;i++){const a=i/5*Math.PI*2,l=mk(new THREE.BoxGeometry(.04,.03,.28),GRAPH,Math.sin(a)*.14,.06,Math.cos(a)*.14,g);l.rotation.y=a;mk(new THREE.SphereGeometry(.025,8,6),BLACK,Math.sin(a)*.27,.025,Math.cos(a)*.27,g,false);}
  mk(cyl(.025,.03,.32,10),CHROME,0,.24,0,g);
  bx(-.25,.4,-.2,.25,.48,.28,M('#24272e',.8),g,.035);
  const bk=bx(-.23,.55,-.27,.23,1.1,-.22,M('#30343d',.75),g,.03);bk.rotation.x=-.08;
  for(const s of [-1,1]){bx(s*.27-.015,.48,-.05,s*.27+.015,.66,-.02,GRAPH,g);bx(s*.27-.035,.66,-.16,s*.27+.035,.69,.12,BLACK,g,.012);}
  return g;
}
const deskScreens=[],plateMat=[],lampPos=[];
function desk(i){
  const [o,u]=SLOTS[i],g=wallGrp(o,u,2),scr=deskScreens[i]=[];
  bx(.05,.72,.05,1.95,.76,.9,WHITE,g,.012);
  for(const x of [.12,1.88]){bx(x-.03,0,.1,x+.03,.72,.16,GRAPH,g);bx(x-.03,0,.78,x+.03,.72,.84,GRAPH,g);bx(x-.03,.66,.1,x+.03,.72,.84,GRAPH,g);bx(x-.03,0,.1,x+.03,.03,.84,GRAPH,g);}
  bx(.12,.5,.08,1.88,.56,.12,GRAPH,g);
  [[.63,.13],[1.37,-.13]].forEach(([cx,ry])=>{
    const m=grp(cx,.32,ry,g);
    bx(-.12,.76,-.09,.12,.775,.08,GRAPH,m,.01);bx(-.02,.775,-.06,.02,1.0,-.03,GRAPH,m);
    bx(-.32,.89,-.03,.32,1.27,.006,M('#0f1115',.3,.3),m,.008);
    const t=ctex(320,186),s=mk(new THREE.PlaneGeometry(.6,.345),BASIC('#ffffff',{map:t}),0,1.08,.0075,m,false);s.receiveShadow=false;
    scr.push(t);
  });
  bx(.78,.76,.5,1.22,.774,.64,M('#e6e8ec',.5),g,.006);
  bx(1.34,.76,.54,1.4,.782,.64,M('#e6e8ec',.5),g,.012);
  mk(cyl(.04,.036,.1),M('#ffffff',.35),1.74,.81,.3,g);
  bx(.2,.76,.42,.45,.772,.74,M('#1b1e24',.7),g,.004);
  bx(1.45,.76,.80,1.85,.83,.84,GRAPH,g,.004);plateMat[i]=BASIC('#2a3872');bx(1.47,.78,.841,1.83,.81,.843,plateMat[i],g,0,false);
  g.updateMatrixWorld(true);lampPos.push(g.localToWorld(new THREE.Vector3(.2,1.0,.2)));
  // slim desk lamp
  mk(cyl(.06,.06,.015,20),GRAPH,.22,.768,.2,g);const arm=bx(.2,.77,.19,.24,1.15,.21,GRAPH,g);arm.rotation.z=.1;bx(.05,1.13,.15,.34,1.16,.26,GRAPH,g,.01);bx(.07,1.128,.17,.32,1.131,.24,BASIC('#ffffff'),g,0,false);
  officeChair(DESK_SPOTS[i].p[0],DESK_SPOTS[i].p[1],o==='R'?Math.PI:-Math.PI/2,DESK_SPOTS[i],[.45,.45]);
}
// records shelf
{const g=wallGrp('R',8,2),wh=M('#f1f2f4',.5);
  bx(.05,0,.02,1.95,.08,.48,GRAPH,g);bx(.05,.08,.02,1.95,2.15,.06,GRAPH,g);bx(.05,.08,.02,.1,2.15,.48,GRAPH,g);bx(1.9,.08,.02,1.95,2.15,.48,GRAPH,g);bx(.05,2.1,.02,1.95,2.18,.48,GRAPH,g,.01);bx(.98,.08,.06,1.02,2.1,.48,GRAPH,g);
  for(const y of [.78,1.45])bx(.1,y,.06,1.9,y+.03,.47,wh,g);
  const BC=['#15171c','#2a2e36','#24304d','#f1f2f4','#24304d','#15171c'];
  for(const y0 of [.08,.81,1.48]){let x=.13;while(x<1.86){if(x>.95&&x<1.05){x=1.05;continue;}const w=.07+srnd()*.015;if(srnd()<.07){x+=.12;continue;}const hh=.3+srnd()*.06,c=BC[Math.floor(srnd()*BC.length)];
    bx(x,y0,.12,x+w,y0+hh,.42,M(c,.5),g);bx(x+.012,y0+hh-.12,.42,x+w-.012,y0+hh-.06,.423,M(c==='#f1f2f4'?'#24304d':'#f1f2f4',.6),g,0,false);x+=w+.008;}}
}
// server cabinet
const leds=[];const LON=BASIC('#4fc1c6'),LOFF=BASIC('#183238'),LRED=BASIC('#e8452c');
{const g=wallGrp('L',8,1);
  bx(.1,0,.03,.9,2.05,.68,M('#15171c',.4,.3),g,.015);
  for(let i=0;i<7;i++){const y=.14+i*.26;bx(.17,y,.68,.83,y+.2,.69,M('#232731',.5,.3),g,0,false);
    for(let j=0;j<5;j++){leds.push(bx(.22+j*.05,y+.08,.69,.245+j*.05,y+.105,.697,LOFF,g,0,false));}}
  bx(.13,.05,.697,.87,2.0,.702,new THREE.MeshStandardMaterial({color:'#9fb3c6',roughness:.05,metalness:.4,transparent:true,opacity:.18}),g,0,false);
  mk(cyl(.012,.012,.8,8),CHROME,.82,1.05,.72,g);
}
// coffee bar
{const g=wallGrp('R',10,1);
  bx(.05,0,.03,.95,.88,.62,GRAPH,g,.01);bx(.03,.88,.02,.97,.92,.64,M('#f4f5f7',.25),g,.006);bx(.495,.06,.62,.505,.84,.626,BLACK,g,0,false);
  bx(.1,.92,.08,.52,1.28,.42,CHROME,g,.03);bx(.1,1.28,.08,.52,1.3,.42,BLACK,g);bx(.18,.92,.36,.44,.95,.5,BLACK,g);mk(cyl(.04,.04,.06,14),BLACK,.31,1.12,.45,g);bx(.4,1.2,.42,.46,1.24,.43,BASIC('#4fc1c6'),g,0,false);
  mk(cyl(.035,.03,.08,14),M('#ffffff',.35),.68,.96,.32,g);mk(cyl(.035,.03,.08,14),M('#ffffff',.35),.8,.96,.44,g);
  mk(cyl(.07,.07,.26,18),BLACK,.78,1.05,.16,g);
}
// plants
function plant(x,z,s=1){
  const g=grp(x,z,0);let q=x*13+z*7+1;const rn=()=>(q=q*16807%2147483647)/2147483647;
  mk(cyl(.2*s,.17*s,.46*s,28),M('#eef0f2',.5),0,.23*s,0,g);mk(cyl(.18*s,.18*s,.02,28),M('#1c1f25',.95),0,.455*s,0,g,false);
  const sh2=new THREE.Shape();sh2.moveTo(-.045,0);sh2.quadraticCurveTo(-.065,.55,0,1);sh2.quadraticCurveTo(.065,.55,.045,0);sh2.lineTo(-.045,0);
  const lg=new THREE.ShapeGeometry(sh2,8),G=['#2c6a3d','#3a8550','#2f7442','#4a9a5d'];
  for(let i=0;i<11;i++){const a=i/11*Math.PI*2+rn(),l=mk(lg,M(G[i%4],.5,0,{side:THREE.DoubleSide}),Math.cos(a)*.07*s,.45*s,Math.sin(a)*.07*s,g);
    l.rotation.order='YXZ';l.rotation.y=Math.atan2(Math.cos(a),Math.sin(a));l.rotation.x=.12+rn()*.3;l.scale.set(1.3*s,(.75+rn()*.55)*s,1);}
}
plant(.5,.5,1.1);plant(5.5,.45,1);plant(11.5,7.5,1.15);plant(.5,9.5,1.1);
// seating corner: two leather armchairs, side table, floor lamp
{bx(2.9,0,9.75,6.1,.012,11.6,M('#c9cdd4',.95),scene,0,false);bx(3.0,0,9.85,6.0,.016,11.5,M('#2a2e36',.95),scene,0,false);
  for(const x of [3.5,5.5]){
    for(const [dx,dz] of [[-.34,-.3],[.34,-.3],[-.34,.36],[.34,.36]])mk(cyl(.02,.016,.1,8),CHROME,x+dx,.05,10.5+dz);
    bx(x-.4,.1,10.05,x+.4,.3,10.92,LEATHER,scene,.05);bx(x-.3,.3,10.25,x+.3,.46,10.9,LEATHER,scene,.06);
    const bk=bx(x-.38,.3,10.04,x+.38,.95,10.27,LEATHER,scene,.07);bk.rotation.x=-.08;
    bx(x-.42,.1,10.05,x-.28,.62,10.92,LEATHER,scene,.05);bx(x+.28,.1,10.05,x+.42,.62,10.92,LEATHER,scene,.05);
  }
  mk(cyl(.22,.22,.03,28),M('#f2f3f5',.3),4.5,.55,10.55);mk(cyl(.02,.02,.53,8),CHROME,4.5,.27,10.55);mk(cyl(.16,.18,.02,24),CHROME,4.5,.01,10.55);
  bx(4.38,.565,10.45,4.62,.58,10.68,NAVY,scene,.004);mk(cyl(.035,.03,.09,14),M('#ffffff',.4),4.62,.61,10.42);
  mk(cyl(.12,.13,.03,24),BLACK,6.45,.015,10.1);mk(cyl(.012,.012,1.6,8),BLACK,6.45,.8,10.1);
  mk(new THREE.TorusGeometry(.4,.012,8,32,Math.PI),BLACK,6.05,1.6,10.1,scene,false);
  mk(new THREE.SphereGeometry(.12,16,10,0,Math.PI*2,0,Math.PI/2),BLACK,5.65,1.46,10.1);
  mk(new THREE.CircleGeometry(.1,20),BASIC('#ffffff'),5.65,1.455,10.1,scene,false).rotation.x=Math.PI/2;
}
// your corner office: glass walls, door, executive desk and chair
let officeDoor;
function execChair(x,z,ry){
  const g=grp(x,z,ry);
  for(let i=0;i<5;i++){const a=i/5*Math.PI*2,l=mk(new THREE.BoxGeometry(.045,.03,.3),CHROME,Math.sin(a)*.15,.06,Math.cos(a)*.15,g);l.rotation.y=a;mk(new THREE.SphereGeometry(.026,8,6),BLACK,Math.sin(a)*.29,.026,Math.cos(a)*.29,g,false);}
  mk(cyl(.028,.032,.34,10),CHROME,0,.25,0,g);
  bx(-.28,.4,-.22,.28,.5,.3,LEATHER,g,.05);
  const bk=bx(-.27,.52,-.32,.27,1.38,-.2,LEATHER,g,.06);bk.rotation.x=-.1;
  for(const s of [-1,1]){bx(s*.3-.02,.5,-.08,s*.3+.02,.66,-.04,CHROME,g);bx(s*.3-.045,.66,-.2,s*.3+.045,.71,.16,LEATHER,g,.02);}
  return g;
}
{
  const glass=new THREE.MeshStandardMaterial({color:'#cfe0ea',roughness:.05,metalness:.1,transparent:true,opacity:.16,depthWrite:false});
  const frost=new THREE.MeshStandardMaterial({color:'#e8eff3',roughness:.6,transparent:true,opacity:.45,depthWrite:false});
  const PH=2.4;
  bx(9,0,9,W,.008,D,M('#2c313b',.95),scene,0,false);
  const pX=(x1,x2)=>{bx(x1,.05,8.988,x2,PH,9.012,glass,scene,0,false);bx(x1,1.0,8.982,x2,1.3,9.018,frost,scene,0,false);};
  const pZ=(z1,z2)=>{bx(8.988,.05,z1,9.012,PH,z2,glass,scene,0,false);bx(8.982,1.0,z1,9.018,1.3,z2,frost,scene,0,false);};
  pX(9,W);pZ(9,11.1);pZ(11.9,D);
  for(const x of [9,10,11,W-.025])bx(x-.025,0,8.975,x+.025,PH+.05,9.025,FRAME);
  for(const z of [10,11.1,11.9,D-.025])bx(8.975,0,z-.025,9.025,PH+.05,z+.025,FRAME);
  bx(9,PH,8.975,W,PH+.05,9.025,FRAME);bx(8.975,PH,9,9.025,PH+.05,D,FRAME);
  bx(9,0,8.975,W,.05,9.025,FRAME);bx(8.975,0,9,9.025,.05,11.1,FRAME);bx(8.975,0,11.9,9.025,.05,D,FRAME);
  officeDoor=grp(9,11.12,0);
  bx(-.018,.02,0,.018,2.2,.76,glass,officeDoor,0,false);bx(-.022,1.0,.04,.022,1.3,.72,frost,officeDoor,0,false);
  bx(-.024,0,0,.024,2.22,.04,FRAME,officeDoor);bx(-.024,0,.72,.024,2.22,.76,FRAME,officeDoor);bx(-.024,2.18,0,.024,2.22,.76,FRAME,officeDoor);bx(-.024,0,0,.024,.06,.76,FRAME,officeDoor);
  mk(cyl(.012,.012,.6,8),CHROME,.06,1.05,.66,officeDoor);mk(cyl(.012,.012,.6,8),CHROME,-.06,1.05,.66,officeDoor);
  // executive desk with laptop, lamp and nameplate
  bx(9.75,.72,9.95,11.45,.77,10.75,M('#1b1e24',.22,.35),scene,.015);
  bx(9.8,0,10.02,9.86,.72,10.68,CHROME);bx(11.34,0,10.02,11.4,.72,10.68,CHROME);
  bx(9.86,.3,10.56,11.34,.72,10.62,M('#23272e',.4,.2));
  bx(10.38,.77,10.0,10.82,.785,10.26,CHROME,scene,.006);
  const lid=grp(10.6,10.26,0,scene,.785);bx(-.22,0,-.012,.22,.28,0,CHROME,lid,.006);lid.rotation.x=.28;
  const ls=mk(new THREE.PlaneGeometry(.4,.24),BASIC('#22336b'),0,.14,-.014,lid,false);ls.rotation.y=Math.PI;
  mk(cyl(.07,.07,.015,20),BLACK,11.2,.778,10.15);bx(11.18,.78,10.13,11.22,1.15,10.17,BLACK);bx(11.0,1.13,10.08,11.24,1.16,10.22,BLACK,scene,.01);bx(11.02,1.128,10.1,11.22,1.131,10.2,BASIC('#ffffff'),scene,0,false);
  mk(cyl(.035,.035,.1,16),M('#f3f4f6',.4),9.95,.82,10.15);
  bx(10.4,.77,10.6,10.8,.84,10.66,BLACK,scene,.004);bx(10.46,.79,10.662,10.74,.82,10.665,CHROME,scene,0,false);
  execChair(10.6,9.42,0);
  bx(11.25,0,9.1,11.95,.62,9.6,GRAPH,scene,.01);bx(11.3,.62,9.2,11.5,.9,9.4,M('#f3f4f6',.4),scene,.02);
  plant(9.45,9.45,.95);
}

// lounge
bx(5.3,0,5.15,9.7,.012,8.2,M('#c9cdd4',.95),scene,0,false);bx(5.42,0,5.27,9.58,.016,8.08,M('#2a2e36',.95),scene,0,false);
{for(const [x,z] of [[6.05,4.15],[8.95,4.15],[6.05,4.9],[8.95,4.9]])mk(cyl(.025,.02,.09,10),CHROME,x,.045,z);
  bx(5.95,.09,4.04,9.05,.3,4.98,LEATHER,scene,.04);
  for(let i=0;i<3;i++)bx(6.17+i*.893,.3,4.34,6.17+i*.893+.88,.47,4.97,LEATHER,scene,.06);
  for(let i=0;i<3;i++){const c=bx(6.17+i*.893,.32,4.05,6.17+i*.893+.88,.92,4.33,LEATHER,scene,.07);c.rotation.x=-.06;}
  bx(5.95,.09,4.04,6.18,.66,4.98,LEATHER,scene,.06);bx(8.82,.09,4.04,9.05,.66,4.98,LEATHER,scene,.06);
  for(const x of [6.5,8.5]){const c=bx(x-.19,.47,4.36,x+.19,.83,4.48,NAVY,scene,.06);c.rotation.x=-.25;}
  // glass coffee table
  for(const [x,z] of [[7.14,6.14],[7.86,6.14],[7.14,6.86],[7.86,6.86]])mk(cyl(.015,.015,.4,8),CHROME,x,.2,z);
  bx(7.1,.4,6.1,7.9,.425,6.9,new THREE.MeshStandardMaterial({color:'#cfe2ea',roughness:.04,metalness:.2,transparent:true,opacity:.4}),scene,.01,false);
  bx(7.25,.425,6.3,7.52,.437,6.5,BLACK,scene,.004);bx(7.58,.425,6.48,7.8,.43,6.76,M('#f4f5f7',.7),scene,0);bx(7.6,.43,6.5,7.82,.435,6.78,NAVY,scene,0);
}
// meeting table, chairs and pendant light
let pend;
{bx(3.05,.72,7.1,4.95,.77,7.9,M('#f2f3f5',.3),scene,.02);
  for(const x of [3.38,4.62]){bx(x-.03,0,7.25,x+.03,.72,7.75,GRAPH);bx(x-.03,0,7.2,x+.03,.03,7.8,GRAPH);}
  bx(3.3,.77,7.18,3.66,.785,7.42,CHROME,scene,.006);const lid=grp(3.48,7.42,0,scene,.785);const lp=bx(-.18,0,-.012,.18,.25,0,CHROME,lid,.006);lid.rotation.x=-.25;
  bx(4.15,.77,7.25,4.45,.775,7.55,M('#fbfbfc',.7));bx(3.85,.77,7.5,4.0,.776,7.72,BLACK,scene,.004);
  const gl=new THREE.MeshStandardMaterial({color:'#dbe8ef',roughness:.05,metalness:.1,transparent:true,opacity:.5});
  mk(cyl(.035,.03,.12,14),gl,4.65,.83,7.3);mk(cyl(.035,.03,.12,14),gl,3.25,.83,7.72);
  officeChair(3.5,6.5,0,S.meet[0],[0,-.5]);officeChair(4.5,6.5,0,S.meet[1],[0,-.5]);officeChair(3.5,8.5,Math.PI);officeChair(4.5,8.5,Math.PI);
  pend=new THREE.PointLight(0xffffff,.0,4.5,2);pend.position.set(4,2.2,7.5);scene.add(pend);
}
// globe
const globeG=grp(11.5,3.5,0);let globeSpin;
{mk(cyl(.24,.27,.04,32),CHROME,0,.02,0,globeG);mk(cyl(.02,.02,.72,10),CHROME,0,.4,0,globeG);
  const gt=ctex(512,256,(x,w,h)=>{x.fillStyle='#1b2a55';x.fillRect(0,0,w,h);x.strokeStyle='rgba(159,179,214,.25)';x.lineWidth=1;for(let i=1;i<12;i++){x.beginPath();x.moveTo(i*w/12,0);x.lineTo(i*w/12,h);x.stroke();}for(let j=1;j<6;j++){x.beginPath();x.moveTo(0,j*h/6);x.lineTo(w,j*h/6);x.stroke();}
    x.fillStyle='#c9d6ea';const land=[[90,70,60,40],[120,120,30,55],[250,60,40,30],[265,120,35,50],[360,70,90,40],[420,150,35,25],[190,200,60,14]];for(const [cx,cy,rx,ry] of land){x.beginPath();x.ellipse(cx,cy,rx,ry,.3,0,7);x.fill();}});
  globeSpin=grp(0,0,.4,globeG,1.06);globeSpin.rotation.z=.4;
  mk(new THREE.SphereGeometry(.28,40,28),new THREE.MeshStandardMaterial({map:gt,roughness:.35,metalness:.05}),0,0,0,globeSpin);
  const mer=mk(new THREE.TorusGeometry(.33,.012,8,48,Math.PI),CHROME,0,1.06,0,globeG);mer.rotation.z=-Math.PI/2+.4;
}
SLOTS.forEach((_,i)=>desk(i));
return{chairs,deskScreens,plateMat,lampPos,leds,LON,LOFF,LRED,officeDoor,globeSpin,pend};
}
