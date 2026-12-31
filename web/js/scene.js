// Agent Office 3D office: building, furniture, people, lighting and camera (three.js r147, bundled).
const T3=window.THREE;
let renderer=null;
if(T3){try{renderer=new T3.WebGLRenderer({canvas:cv,antialias:true,alpha:true});}catch(e){renderer=null;}}
if(!renderer){$('camui').hidden=true;$('load').textContent=T3?'This browser could not start 3D graphics.':'The 3D office could not load.';}
let scene,cam,sun,hemi,pend,fit=()=>{},renderFrame=()=>{},project=()=>[0,0],pickAt=()=>null;
if(renderer){
if(THREE.ColorManagement)THREE.ColorManagement.legacyMode=false;
renderer.outputEncoding=THREE.sRGBEncoding;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.setClearColor(0x000000,0);
scene=new THREE.Scene();
if(THREE.RoomEnvironment){const pm=new THREE.PMREMGenerator(renderer);scene.environment=pm.fromScene(new THREE.RoomEnvironment(),.04).texture;}
hemi=new THREE.HemisphereLight(0xffffff,0x9aa2b2,.35);scene.add(hemi);
sun=new THREE.DirectionalLight(0xffffff,1.1);sun.position.set(-6,13,2);sun.target.position.set(6,0,D/2);scene.add(sun,sun.target);
const fill=new THREE.DirectionalLight(0xffffff,.45);fill.position.set(19,16,23);fill.target.position.set(6,0,D/2);scene.add(fill,fill.target);
const lampLights=[];
function sunPos(){const d=new Date(),h=d.getHours()+d.getMinutes()/60,t=Math.min(1,Math.max(0,(h-7)/12)),th=.25+t*1.1;sun.position.set(6-Math.cos(th)*16,13,D/2-Math.sin(th)*16);}
sunPos();
sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
Object.assign(sun.shadow.camera,{left:-12,right:12,top:12,bottom:-12,near:1,far:50});sun.shadow.bias=-.0005;sun.shadow.normalBias=.025;

/* ---- helpers ---- */
const MC={};
const M=(c,ro=.6,me=0,o)=>{const k=c+ro+'|'+me+(o?JSON.stringify(o):'');return MC[k]||(MC[k]=new THREE.MeshStandardMaterial(Object.assign({color:c,roughness:ro,metalness:me},o||{})));};
const BASIC=(c,o)=>new THREE.MeshBasicMaterial(Object.assign({color:c,toneMapped:false},o||{}));
const RBG=(w,h,d,rad=.02)=>{const m=Math.min(w,h,d)/2-.001;return THREE.RoundedBoxGeometry&&rad>0&&m>0?new THREE.RoundedBoxGeometry(w,h,d,3,Math.min(rad,m)):new THREE.BoxGeometry(w,h,d);};
function mk(geo,mat,x=0,y=0,z=0,parent=scene,cast=true){const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=cast;m.receiveShadow=true;parent.add(m);return m;}
function bx(x1,y1,z1,x2,y2,z2,mat,parent=scene,rad=0,cast=true){return mk(rad?RBG(x2-x1,y2-y1,z2-z1,rad):new THREE.BoxGeometry(x2-x1,y2-y1,z2-z1),mat,(x1+x2)/2,(y1+y2)/2,(z1+z2)/2,parent,cast);}
function grp(x,z,ry,parent=scene,y=0){const g=new THREE.Group();g.position.set(x,y,z);g.rotation.y=ry;parent.add(g);return g;}
const wallGrp=(o,u0,len)=>o==='R'?grp(u0,0,0):grp(0,u0+len,Math.PI/2);
function ctex(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');if(draw)draw(x,w,h);const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;t.anisotropy=8;t._x=x;t._w=w;t._h=h;return t;}
const cyl=(rt,rb,h,s=16)=>new THREE.CylinderGeometry(rt,rb,h,s);

/* ---- palette: white, greys, graphite, black, navy, chrome ---- */
const WHITE=M('#f3f4f6',.45),GRAPH=M('#2a2e36',.45,.35),BLACK=M('#15171c',.35,.25),CHROME=M('#d9dde2',.16,1),FRAME=M('#1b1e24',.4,.6),LEATHER=M('#1e2127',.42),NAVY=M('#24304d',.7);

/* ---- floor slab ---- */
const floorTex=ctex(W*100,D*100,(x,w,h)=>{
  x.fillStyle='#8e949d';x.fillRect(0,0,w,h);
  let s=5;const rn=()=>(s=s*16807%2147483647)/2147483647;
  for(let i=0;i<900;i++){x.fillStyle=rn()<.5?'rgba(255,255,255,.03)':'rgba(20,24,32,.035)';const R=10+rn()*60;x.beginPath();x.arc(rn()*w,rn()*h,R,0,7);x.fill();}
  x.strokeStyle='rgba(40,46,58,.35)';x.lineWidth=2;
  for(let i=0;i<=W;i++){x.beginPath();x.moveTo(i*100,0);x.lineTo(i*100,h);x.stroke();}
  for(let j=0;j<=D;j++){x.beginPath();x.moveTo(0,j*100);x.lineTo(w,j*100);x.stroke();}
});
const slabSide=M('#262b35',.6,.1);
mk(new THREE.BoxGeometry(W,.3,D),[slabSide,slabSide,new THREE.MeshStandardMaterial({map:floorTex,roughness:.42,metalness:0}),slabSide,slabSide,slabSide],W/2,-.15,D/2,scene,false);
const shadowTex=ctex(256,256,(x,w,h)=>{const gr=x.createRadialGradient(w/2,h/2,10,w/2,h/2,w/2);gr.addColorStop(0,'rgba(0,0,0,.55)');gr.addColorStop(.6,'rgba(0,0,0,.25)');gr.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=gr;x.fillRect(0,0,w,h);});
const gsh=mk(new THREE.PlaneGeometry(20,19),new THREE.MeshBasicMaterial({map:shadowTex,transparent:true,depthWrite:false}),W/2+.8,-.32,D/2+.8,scene,false);gsh.rotation.x=-Math.PI/2;gsh.receiveShadow=false;
// soft darkening where floor meets walls
const aoTex=ctex(4,64,(x,w,h)=>{const gr=x.createLinearGradient(0,0,0,h);gr.addColorStop(0,'rgba(0,0,0,.32)');gr.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=gr;x.fillRect(0,0,w,h);});
const aoMat=new THREE.MeshBasicMaterial({map:aoTex,transparent:true,depthWrite:false});
{const g1=new THREE.PlaneGeometry(W,.8);g1.rotateX(-Math.PI/2);mk(g1,aoMat,W/2,.003,.4,scene,false).receiveShadow=false;
 const g2=new THREE.PlaneGeometry(D,.8);g2.rotateX(-Math.PI/2);g2.rotateY(Math.PI/2);mk(g2,aoMat,.4,.003,D/2,scene,false).receiveShadow=false;}

/* ---- walls with window and door openings ---- */
const WT=.15,WHt=3,wallR=M('#eceef1',.85),wallL=M('#24304d',.8),cap=M('#f6f7f9',.7);
function wall(o,from,to,holes,mat){
  let u=from;const seg=(u1,u2,y1,y2)=>{if(u2-u1<.001||y2-y1<.001)return;o==='R'?bx(u1,y1,-WT,u2,y2,0,mat):bx(-WT,y1,u1,0,y2,u2,mat);};
  for(const c of holes){seg(u,c[0],0,WHt);seg(c[0],c[1],0,c[2]);seg(c[0],c[1],c[3],WHt);u=c[1];}
  seg(u,to,0,WHt);
}
const WINS=[['R',3.1,4.9],['R',6.1,7.9],['L',2.1,3.9],['L',5.1,6.9],['L',10.1,11.9]],WY=[.55,2.72];
wall('R',-WT,W,[[3.1,4.9,WY[0],WY[1]],[6.1,7.9,WY[0],WY[1]],[11.08,11.92,0,2.25]],wallR);
wall('L',0,D,[[2.1,3.9,WY[0],WY[1]],[5.1,6.9,WY[0],WY[1]],[10.1,11.9,WY[0],WY[1]]],wallL);
bx(-WT,WHt,-WT,W,WHt+.02,0,cap,scene,0,false);bx(-WT,WHt,0,0,WHt+.02,D,cap,scene,0,false);
const skirt=M('#2a2e36',.5);
bx(0,0,0,11.05,.1,.018,skirt,scene,0,false);bx(0,0,0,.018,.1,D,skirt,scene,0,false);

// windows: city view + frame
const skyTex=WINS.map(()=>ctex(300,380));
function paintSky(){
  skyTex.forEach((t,i)=>{const x=t._x,w=t._w,h=t._h;
    const gr=x.createLinearGradient(0,0,0,h);gr.addColorStop(0,SKY[0]);gr.addColorStop(1,SKY[1]);x.fillStyle=gr;x.fillRect(0,0,w,h);
    let s=i*977+31;const rn=()=>(s=s*16807%2147483647)/2147483647;
    const far=NIGHT?'#18213f':DAY?'#b4c3d4':'#b49a9c',near=NIGHT?['#0f1630','#131b39','#172042']:DAY?['#8094ad','#8d9fb6','#7489a4']:['#7a6a78','#86737f','#6d5f6e'];
    for(const layer of [0,1]){let u=-8;while(u<w){const bw=26+rn()*54,bh=(layer?.28:.5)*h+rn()*h*(layer?.42:.3);
      x.fillStyle=layer?near[Math.floor(rn()*3)]:far;x.fillRect(u,h-bh,bw,bh);
      if(layer)for(let yy=h-bh+8;yy<h-4;yy+=10)for(let xx=u+5;xx<u+bw-6;xx+=8){const q=rn();if(NIGHT&&q<.35){x.fillStyle='#ffe2a6';x.fillRect(xx,yy,4,5);}else if(!NIGHT&&q<.7){x.fillStyle='rgba(255,255,255,.16)';x.fillRect(xx,yy,4,5);}}
      u+=bw+3+rn()*10;}}
    t.needsUpdate=true;});
}
paintSky();skyKey=SKY.join();
const glassM=new THREE.MeshStandardMaterial({color:'#ffffff',roughness:.05,metalness:.9,transparent:true,opacity:.1});
WINS.forEach(([o,a1,a2],i)=>{
  const [y1,y2]=WY,mid=-WT/2,pg=new THREE.PlaneGeometry(a2-a1,y2-y1);
  const pane=new THREE.Mesh(pg,BASIC('#ffffff',{map:skyTex[i]})),gl=new THREE.Mesh(pg,glassM);
  if(o==='R'){pane.position.set((a1+a2)/2,(y1+y2)/2,mid);gl.position.set((a1+a2)/2,(y1+y2)/2,mid+.01);}
  else{pane.position.set(mid,(y1+y2)/2,(a1+a2)/2);pane.rotation.y=Math.PI/2;gl.position.set(mid+.01,(y1+y2)/2,(a1+a2)/2);gl.rotation.y=Math.PI/2;}
  scene.add(pane,gl);
  const fr=(u1,u2,yy1,yy2)=>o==='R'?bx(u1,yy1,-WT*.75,u2,yy2,.012,FRAME,scene,0,true):bx(-WT*.75,yy1,u1,.012,yy2,u2,FRAME,scene,0,true);
  const t=.045;fr(a1,a2,y1,y1+t);fr(a1,a2,y2-t,y2);fr(a1,a1+t,y1,y2);fr(a2-t,a2,y1,y2);
  for(let k=1;k<3;k++){const u=a1+(a2-a1)*k/3;fr(u-.014,u+.014,y1,y2);}
  const ty=y1+(y2-y1)*.8;fr(a1,a2,ty-.014,ty+.014);
  o==='R'?bx(a1-.03,y1-.025,-WT,a2+.03,y1,.06,WHITE,scene,0,false):bx(-WT,y1-.025,a1-.03,.06,y1,a2+.03,WHITE,scene,0,false);
});

// door, corridor behind it
bx(11.0,0,-1.1,12.0,2.3,-WT,M('#3b414d',.85));
const dfr=(x1,y1,x2,y2)=>bx(x1,y1,-WT-.01,x2,y2,.015,FRAME,scene,0,false);
dfr(11.04,0,11.1,2.3);dfr(11.9,0,11.96,2.3);dfr(11.04,2.24,11.96,2.3);
const hinge=grp(11.11,-WT/2,0);
bx(0,0,-.02,.78,2.22,.02,new THREE.MeshStandardMaterial({color:'#b9cfdc',roughness:.05,metalness:.3,transparent:true,opacity:.45}),hinge,0,false);
bx(0,0,-.025,.04,2.22,.025,FRAME,hinge);bx(.74,0,-.025,.78,2.22,.025,FRAME,hinge);bx(0,0,-.025,.78,.08,.025,FRAME,hinge);bx(0,2.16,-.025,.78,2.22,.025,FRAME,hinge);
bx(.04,1.0,-.02,.74,1.4,.02,new THREE.MeshStandardMaterial({color:'#eef2f5',roughness:.6,transparent:true,opacity:.7}),hinge,0,false);
mk(cyl(.015,.015,.9,10),CHROME,.64,1.1,.07,hinge);

// dashboard display (planning)
bx(.55,1.15,0,2.72,2.45,.07,M('#111318',.3,.4),scene,.02);
const boardTex=ctex(768,460);
const board=mk(new THREE.PlaneGeometry(2.07,1.2),BASIC('#ffffff',{map:boardTex}),1.635,1.8,.072,scene,false);board.receiveShadow=false;

// world clocks
const clocks=[];
[[.55,-5],[1.15,0],[1.75,9]].forEach(([z,off])=>{
  const g=grp(.02,z,Math.PI/2,scene,2.3);
  mk(new THREE.CircleGeometry(.17,40),M('#fbfbfc',.4),0,0,.005,g,false);
  const rim=mk(new THREE.TorusGeometry(.17,.016,10,40),FRAME,0,0,.01,g,false);
  for(let i=0;i<12;i++){const tk=mk(new THREE.BoxGeometry(.008,.03,.004),BLACK,Math.sin(i/12*Math.PI*2)*.14,Math.cos(i/12*Math.PI*2)*.14,.009,g,false);tk.rotation.z=-i/12*Math.PI*2;}
  const hg=new THREE.BoxGeometry(.014,.09,.004);hg.translate(0,.04,0);const mg=new THREE.BoxGeometry(.009,.13,.004);mg.translate(0,.06,0);
  const hh=mk(hg,BLACK,0,0,.014,g,false),mh=mk(mg,BLACK,0,0,.017,g,false);
  clocks.push({hh,mh,off});
});
function paintClocks(){const n=new Date();for(const c of clocks){const m=n.getUTCMinutes(),h=((n.getUTCHours()+c.off)%12+12)%12+m/60;c.hh.rotation.z=-h/12*Math.PI*2;c.mh.rotation.z=-m/60*Math.PI*2;}}

// art prints
function art(o,u1,u2,y1,y2,draw){
  const t=ctex(Math.round((u2-u1)*300),Math.round((y2-y1)*300),draw),pm=new THREE.MeshStandardMaterial({map:t,roughness:.8});
  const w=u2-u1,h=y2-y1,c=(u1+u2)/2;
  if(o==='R'){bx(u1,y1,0,u2,y2,.035,FRAME,scene,0,false);mk(new THREE.PlaneGeometry(w-.08,h-.08),pm,c,(y1+y2)/2,.036,scene,false);}
  else{bx(0,y1,u1,.035,y2,u2,FRAME,scene,0,false);const p=mk(new THREE.PlaneGeometry(w-.08,h-.08),pm,.036,(y1+y2)/2,c,scene,false);p.rotation.y=Math.PI/2;}
}
art('L',4.08,4.92,1.05,2.35,(x,w,h)=>{x.fillStyle='#f4f5f7';x.fillRect(0,0,w,h);x.fillStyle='#24304d';x.fillRect(w*.12,h*.1,w*.76,h*.55);x.fillStyle='#3b4fd8';x.fillRect(w*.12,h*.68,w*.36,h*.2);x.fillStyle='#15171c';x.beginPath();x.arc(w*.68,h*.78,w*.14,0,7);x.fill();});
art('L',7.4,9.55,2.12,2.82,(x,w,h)=>{x.fillStyle='#f4f5f7';x.fillRect(0,0,w,h);for(let i=0;i<9;i++){x.fillStyle=['#24304d','#3b4fd8','#15171c','#9aa3b5','#4fc1c6'][i%5];x.fillRect(w*.06+i*w*.098,h*(.25+((i*37)%30)/100),w*.07,h*.6);}});
art('R',10.12,10.88,1.5,2.45,(x,w,h)=>{x.fillStyle='#0b1433';x.fillRect(0,0,w,h);const cx=w/2,cy=h*.4,R=w*.27;x.fillStyle='#eef1fa';x.beginPath();for(let k=0;k<8;k++){const ang=k*Math.PI/4-Math.PI/2,rr=k%2?R*.3:R;x.lineTo(cx+Math.cos(ang)*rr,cy+Math.sin(ang)*rr);}x.closePath();x.fill();x.fillStyle='#4fc1c6';x.fillRect(w*.3,h*.66,w*.4,3);x.fillStyle='#eef1fa';x.font='600 '+Math.round(w*.13)+'px "Segoe UI",system-ui,sans-serif';x.textAlign='center';x.fillText('Office',cx,h*.84);});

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
function wrapText(x,text,x0,y0,maxW,lh,maxL){const words=String(text).split(/\s+/);let line='',n=0;for(const w of words){const t=line?line+' '+w:w;if(x.measureText(t).width>maxW&&line){x.fillText(line,x0,y0+n*lh);line=w;if(++n>=maxL)return;}else line=t;}if(line&&n<maxL)x.fillText(line,x0,y0+n*lh);}
function wrapText(x,text,x0,y0,maxW,lh,maxL){const words=String(text).split(/\s+/);let line='',n=0;for(const w of words){const t=line?line+' '+w:w;if(x.measureText(t).width>maxW&&line){x.fillText(line,x0,y0+n*lh);line=w;if(++n>=maxL)return;}else line=t;}if(line&&n<maxL)x.fillText(line,x0,y0+n*lh);}
const FONT='"Segoe UI",system-ui,sans-serif',MONO='Consolas,ui-monospace,monospace';
function paintScreens(i){
  const a=main().find(x=>x.ds===DESK_SPOTS[i])||null,scr=deskScreens[i];
  const on=!!a&&atDesk(a),k=on?a.act.k:null,typing=k==='edit',lab=a&&a.act?a.act.label:'';
  const priv=!!a&&(CONFIG.privacy.mode||a.emp.confidential||!!(a.primary&&a.primary.visibility==='confidential'));
  const file=priv?'':((/^(?:Editing|Writing|Reading) (\S+)/.exec(lab)||[])[1]||(a&&a.lastFile)||'');
  scr.forEach((t,si)=>{const x=t._x,w=t._w,h=t._h;
    x.textAlign='left';x.fillStyle='#0a1124';x.fillRect(0,0,w,h);
    if(!a){
      x.strokeStyle='#26336a';x.lineWidth=2;x.strokeRect(w/2-20,h/2-40,40,40);
      x.fillStyle='#9ea9cc';x.font='600 16px '+FONT;x.textAlign='center';x.fillText(si?'Available':'Desk '+(i+1),w/2,h/2+26);x.textAlign='left';
    }else if(!on){
      x.fillStyle=a.tie;x.beginPath();x.arc(w/2,h/2-18,20,0,7);x.fill();
      x.fillStyle='#c9d2e3';x.font='600 15px '+FONT;x.textAlign='center';x.fillText(a.name.slice(0,24),w/2,h/2+22);
      x.fillStyle='#7f8bb0';x.font='13px '+FONT;x.fillText((a.emp.name?a.role:'').slice(0,30),w/2,h/2+42);x.textAlign='left';
    }else if(si===0){
      x.fillStyle='#141d3a';x.fillRect(0,0,w,24);x.font='13px '+MONO;
      const name=priv?'Confidential':file||(k==='think'?'task.md':'untitled'),tw=Math.min(w-12,x.measureText(name).width+22);
      x.fillStyle='#0a1124';x.fillRect(6,4,tw,20);x.fillStyle=a.tie;x.fillRect(6,4,tw,2);x.fillStyle='#e6ebf7';x.fillText(name,17,19);
      const sp=Math.floor(st*(typing?5:1)),C=priv?['#3a4670']:['#7fb4ff','#4fc1c6','#e6ebf7','#f7e463','#9aa3b5'];
      for(let l=0;l<11;l++){const n=(l+sp)*7.31,len=24+((Math.sin(n)*43758.5)%1+1)%1*190,ind=(Math.floor(n)%3)*18;x.fillStyle='#3a4670';x.fillRect(8,34+l*13.5,12,5);x.fillStyle=C[(l+sp)%C.length];x.fillRect(30+ind,34+l*13.5,Math.min(len,w-36-ind),6);}
      if(typing&&Math.floor(st*4)%2){x.fillStyle='#ffffff';x.fillRect(30,34+10*13.5,3,9);}
    }else if(k==='think'&&!priv&&(a.detail||lab)){
      x.fillStyle='#141d3a';x.fillRect(0,0,w,24);x.fillStyle='#e6ebf7';x.font='600 13px '+FONT;x.fillText('Task',10,17);
      x.fillStyle='#131e47';x.fillRect(10,34,w-20,h-46);x.fillStyle='#e6ebf7';x.font='14px '+FONT;
      wrapText(x,(a.detail||lab).replace(/^New (task|chat): /,''),20,56,w-40,19,6);
    }else if(a.lastCmd&&!priv){
      x.fillStyle='#05070d';x.fillRect(0,0,w,h);x.fillStyle='#141d3a';x.fillRect(0,0,w,24);x.fillStyle='#9aa3b5';x.font='600 13px '+FONT;x.fillText('Terminal',10,17);
      x.font='13px '+MONO;x.fillStyle='#4fc1c6';x.fillText('$',10,44);x.fillStyle='#e6ebf7';wrapText(x,a.lastCmd,24,44,w-34,16,2);
      const sp=Math.floor(st*(typing?3:.6));for(let l=0;l<6;l++){const n=(l+sp)*3.7,len=30+((Math.sin(n)*9871.3)%1+1)%1*200;x.fillStyle=l===5&&a.lastFail?'#e8452c':'#5d6b8f';x.fillRect(10,84+l*15,Math.min(len,w-20),5);}
    }else{
      x.fillStyle='#e6ebf7';x.font='600 14px '+FONT;x.fillText(a.name.slice(0,30),12,22);
      for(let b=0;b<8;b++){const hh=22+((Math.sin(st*(typing?2.4:.5)+b*1.3)+1)/2)*84;x.fillStyle=b===7?a.tie:'#3b4fd8';x.fillRect(14+b*37,h-18-hh,24,hh);}
      x.fillStyle='#26336a';x.fillRect(12,h-17,w-24,2);
    }
    t.needsUpdate=true;});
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

/* ---- people ---- */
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
  if(!sub){const vs=new THREE.Shape();vs.moveTo(-.08,0);vs.lineTo(.08,0);vs.lineTo(0,-.24);vs.lineTo(-.08,0);mk(new THREE.ShapeGeometry(vs),SHIRT,0,.52,.1265,chest,false);
    for(const s of [-1,1]){const l=mk(new THREE.BoxGeometry(.024,.26,.01),dark,s*.047,.405,.128,chest,false);l.rotation.z=-s*.32;}
    mk(new THREE.SphereGeometry(.013,8,6),dark,0,.17,.126,chest,false);
    mk(new THREE.BoxGeometry(.06,.025,.008),tieM,.12,.42,.127,chest,false);
    bx(-.165,.3,.124,-.095,.39,.131,M('#f4f6f8',.5),chest,0,false);bx(-.165,.366,.1315,-.095,.39,.1325,BASIC(a.tie),chest,0,false);}
  mk(new THREE.BoxGeometry(.05,.045,.02),tieM,0,.498,.13,chest,false);
  const ts=new THREE.Shape();ts.moveTo(-.022,0);ts.lineTo(.022,0);ts.lineTo(.034,-.2);ts.lineTo(0,-.24);ts.lineTo(-.034,-.2);ts.lineTo(-.022,0);
  const tie=mk(new THREE.ShapeGeometry(ts),tieM,0,.478,.13,chest,false);tie.scale.y=sub?1.05:.82;
  mk(cyl(.052,.056,.1,12),skinM,0,.585,0,chest);mk(cyl(.064,.07,.05,14),SHIRT,0,.545,0,chest);
  const head=grp(0,0,0,chest,.74);head.rotation.order='YXZ';
  mk(new THREE.SphereGeometry(.115,26,20),skinM,0,0,0,head).scale.set(1,1.1,1.04);
  for(const s of [-1,1]){mk(new THREE.SphereGeometry(.013,8,8),EYE,s*.042,.005,.11,head,false);mk(new THREE.SphereGeometry(.025,10,8),skinM,s*.113,-.005,0,head);}
  const hs=a.hs;
  if(hs==='crop')mk(new THREE.SphereGeometry(.119,24,18),hairM,0,.034,-.024,head).scale.set(1.01,1.05,1.04);
  else mk(new THREE.SphereGeometry(.122,24,18),hairM,0,.03,-.02,head).scale.set(1.03,1.08,1.06);
  if(hs==='bun')mk(new THREE.SphereGeometry(.058,16,12),hairM,0,.09,-.11,head);
  if(hs==='long')mk(RBG(.26,.32,.1,.045),hairM,0,-.12,-.075,head);
  if(a.glasses)mk(new THREE.BoxGeometry(.21,.02,.012),M('#14161b',.3,.4),0,.014,.124,head,false);
  if(a.beard)mk(new THREE.SphereGeometry(.12,24,12,.25,2.64,Math.PI*.56,Math.PI*.36),hairM,0,0,.004,head).scale.set(1.02,1.1,1.06);
  const lipM=M('#4a2a26',.6),browM=M(a.hs==='crop'?'#8a8d96':a.hair,.6),mz=a.beard?.126:.117;
  const mN=mk(new THREE.BoxGeometry(.036,.007,.006),lipM,0,-.052,mz,head,false);
  const mS=mk(new THREE.TorusGeometry(.02,.0045,6,14,Math.PI),lipM,0,-.044,mz-.001,head,false);mS.rotation.z=Math.PI;
  const mF=mk(new THREE.TorusGeometry(.02,.0045,6,14,Math.PI),lipM,0,-.066,mz-.003,head,false);
  const brows=[-1,1].map(s=>mk(new THREE.BoxGeometry(.032,.008,.007),browM,s*.043,.036,.118,head,false));
  const shl=[],elb=[];
  for(const s of [-1,1]){const p=grp(s*.265,0,0,chest,.48);
    mk(new THREE.SphereGeometry(.064,12,10),suitM,0,0,0,p);mk(cyl(.058,.052,.3,12),suitM,0,-.15,0,p);
    const e=grp(0,0,0,p,-.3);mk(cyl(.052,.046,.26,12),suitM,0,-.13,0,e);mk(cyl(.047,.047,.03,12),SHIRT,0,-.275,0,e);mk(new THREE.SphereGeometry(.048,12,10),skinM,0,-.31,0,e);
    shl.push(p);elb.push(e);}
  const cup=mk(cyl(.035,.03,.1,14),M('#ffffff',.4),0,-.34,.05,elb[1]);
  const binder=bx(-.03,-.6,-.12,.03,-.3,.12,NAVY,elb[1]);
  const folder=bx(-.02,-.48,-.1,.02,-.26,.22,M('#dfe6f2',.6),elb[0]);
  const ring=new THREE.Mesh(new THREE.RingGeometry(.34,.41,48),BASIC(a.tie||'#4fc1c6',{transparent:true,opacity:.9}));ring.rotation.x=-Math.PI/2;ring.position.y=.014;root.add(ring);
  const mark=new THREE.Mesh(new THREE.OctahedronGeometry(.08),BASIC('#e8452c'));mark.position.y=2.15;root.add(mark);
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
  m.chest.rotation.x=j.lean;m.chest.rotation.y=j.cy;m.head.rotation.y=j.hy-j.cy*.6;m.head.rotation.x=j.hp+(a.nodUntil>st?.2*Math.sin((a.nodUntil-st)*11):0);
  m.folder.visible=!!a.sub&&!showBinder;m.cup.visible=showCup;m.binder.visible=showBinder;
  if(m.skirt)m.skirt.visible=sit<.35;
  const expr=(k==='done'||(a===me&&a.nodUntil>st)||(k==='ask'&&a.approved)||(k==='idle'&&sit>.9))?'s':k==='react'?'f':'n';
  if(m.face){m.face.mN.visible=expr==='n';m.face.mS.visible=expr==='s';m.face.mF.visible=expr==='f';m.face.brows.forEach((b,i)=>{b.rotation.z=expr==='f'?(i?.32:-.32):0;b.position.y=.036+(expr==='s'?.004:0);});}
  m.ring.visible=a.id===sel;m.mark.visible=k==='ask'&&!a.approved;m.mark.position.y=2.2+by+Math.sin(st*4)*.04;m.mark.rotation.y+=dt*2;
}
hooks={add:makePerson,remove:a=>{if(a.m)scene.remove(a.m.root);},rebuild:a=>{if(a.m)scene.remove(a.m.root);makePerson(a);}};
SLOTS.forEach((_,i)=>desk(i));
agents.forEach(a=>makePerson(a));
makePerson(me);
for(const p of [...lampPos,new THREE.Vector3(11.12,1.0,10.15),new THREE.Vector3(5.65,1.3,10.1)]){const L=new THREE.PointLight(0xfff1dc,0,3.4,2);L.position.copy(p);scene.add(L);lampLights.push(L);}

/* ---- dashboard ---- */
const TONE={work:'#7f96ff',wait:'#ff7a5c',alert:'#e05aa6',done:'#4fc1c6',idle:'#9ea9cc',off:'#6b769a'};
function paintBoard(){
  const x=boardTex._x,w=boardTex._w,h=boardTex._h,planning=agents.some(a=>here(a,'plan'));
  x.fillStyle='#0b1433';x.fillRect(0,0,w,h);x.textAlign='left';
  const sx=52,sy=50,R=18;x.fillStyle='#eef1fa';x.beginPath();for(let k=0;k<8;k++){const ang=k*Math.PI/4-Math.PI/2,rr=k%2?R*.3:R;x.lineTo(sx+Math.cos(ang)*rr,sy+Math.sin(ang)*rr);}x.closePath();x.fill();
  x.fillStyle='#eef1fa';x.font='700 30px "Segoe UI Variable Display","Segoe UI",system-ui,sans-serif';x.fillText(planning?'Plan':'Agent Office',84,61);
  x.fillStyle='#4fc1c6';x.fillRect(34,80,56,4);
  if(planning){
    const steps=['Read the relevant code','Write the change','Run the tests','Summarise for review'],n=Math.floor((st*.7)%5);
    steps.forEach((s,i)=>{const y=144+i*74;x.strokeStyle='#4fc1c6';x.lineWidth=3;x.strokeRect(38,y-28,34,34);if(i<n){x.fillStyle='#4fc1c6';x.fillRect(45,y-21,20,20);}x.fillStyle=i<n?'#7f8bb0':'#eef1fa';x.font='500 28px "Segoe UI",system-ui,sans-serif';x.fillText(s,92,y);});
  }else{
    const list=main(),act=list.filter(a=>ST.tone(a.status)==='work').length,wait=list.filter(a=>a.status==='waiting').length;
    [['Active now',String(act),'#eef1fa'],['Waiting for you',String(wait),wait?'#ff7a5c':'#eef1fa'],['Finished (seen)',String(stats.done),'#eef1fa']].forEach(([l,v,c],i)=>{const X=34+i*236;x.fillStyle='#131e47';x.fillRect(X,104,216,104);x.fillStyle='#9ea9cc';x.font='500 19px "Segoe UI",system-ui,sans-serif';x.fillText(l,X+18,136);x.fillStyle=c;x.font='800 44px "Segoe UI Variable Display","Segoe UI",system-ui,sans-serif';x.fillText(v,X+18,190);});
    list.slice(0,5).forEach((a,i)=>{const y=246+i*40;x.fillStyle=a.tie;x.beginPath();x.arc(46,y-7,7,0,7);x.fill();x.fillStyle='#eef1fa';x.font='600 20px "Segoe UI",system-ui,sans-serif';x.fillText(a.name.slice(0,22),62,y);x.fillStyle='#9ea9cc';x.font='17px "Segoe UI",system-ui,sans-serif';x.fillText((a.emp.name?a.role:'').slice(0,22),300,y);
      x.textAlign='right';x.fillStyle=TONE[ST.tone(a.status)]||'#9ea9cc';x.fillText(ST.label(a.status),w-34,y);x.textAlign='left';});
  }
  boardTex.needsUpdate=true;
}
let officeSignTex=null;
function paintSign(){
  const f=founder();if(!officeSignTex)return;const x=officeSignTex._x,w=officeSignTex._w,h=officeSignTex._h;
  x.clearRect(0,0,w,h);x.fillStyle='rgba(11,20,51,.92)';x.fillRect(0,0,w,h);x.fillStyle='#4fc1c6';x.fillRect(0,h-6,w,6);
  x.fillStyle='#eef1fa';x.font='600 38px "Segoe UI",system-ui,sans-serif';x.textAlign='center';x.fillText([f.name,f.role].filter(Boolean).join(' · ').slice(0,34),w/2,h/2+10);officeSignTex.needsUpdate=true;
}
{officeSignTex=ctex(640,100);const p=mk(new THREE.PlaneGeometry(1.5,.234),new THREE.MeshBasicMaterial({map:officeSignTex,toneMapped:false,transparent:true}),10.5,2.14,9.04,scene,false);p.receiveShadow=false;paintSign();}

/* ---- camera, sizing, picking ---- */
cam=new THREE.OrthographicCamera(-1,1,1,-1,.1,200);
const BASE_AZ=Math.PI/4,BASE_EL=Math.atan2(15.5,Math.hypot(20,20)),RAD=Math.hypot(20,15.5,20),C0=new THREE.Vector3(6,1,D/2),tgt=C0.clone();
const view={yaw:0,pitch:0,zoom:1,zc:1,px:0,pz:0,follow:false};
function placeCam(){const az=BASE_AZ+view.yaw,el=BASE_EL+view.pitch;cam.position.set(tgt.x+RAD*Math.cos(el)*Math.cos(az),tgt.y+RAD*Math.sin(el),tgt.z+RAD*Math.cos(el)*Math.sin(az));cam.lookAt(tgt);cam.zoom=view.zc;cam.updateProjectionMatrix();cam.updateMatrixWorld();}
const corners=[];for(const x of [-WT,W])for(const y of [-.35,WHt+.05])for(const z of [-WT,D])corners.push(new THREE.Vector3(x,y,z));
let cw=1,ch=1;
fit=()=>{
  const w=room.clientWidth||600,sv=[tgt.clone(),view.yaw,view.pitch,view.zc];
  tgt.copy(C0);view.yaw=view.pitch=0;view.zc=1;placeCam();
  let a=1e9,b=-1e9,c=1e9,d=-1e9;
  for(const p of corners){const v=p.clone().applyMatrix4(cam.matrixWorldInverse);a=Math.min(a,v.x);b=Math.max(b,v.x);c=Math.min(c,v.y);d=Math.max(d,v.y);}
  const px=(b-a)*.03;a-=px;b+=px;c-=px;d+=px*2;
  const h=Math.round(w*(d-c)/(b-a));cw=w;ch=h;
  Object.assign(cam,{left:a,right:b,bottom:c,top:d});
  tgt.copy(sv[0]);view.yaw=sv[1];view.pitch=sv[2];view.zc=sv[3];placeCam();
  renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));renderer.setSize(w,h);
};
const clampZ=z=>Math.max(.8,Math.min(3.5,z));
function panBy(dx,dy){
  if(view.follow)return;
  const upp=(cam.right-cam.left)/(view.zc*cw),az=BASE_AZ+view.yaw,el=BASE_EL+view.pitch,k=upp/Math.sin(el);
  view.px=Math.max(-7,Math.min(7,view.px-dx*upp*Math.sin(az)-dy*k*Math.cos(az)));
  view.pz=Math.max(-7,Math.min(7,view.pz+dx*upp*Math.cos(az)-dy*k*Math.sin(az)));
}
let lastCam=0;
function moveCam(now){
  const f=Math.min(1,Math.max(0,(now-(lastCam||now))/1000)*6);lastCam=now;
  let gx=C0.x+view.px,gy=C0.y,gz=C0.z+view.pz;
  if(view.follow){const a=byId(sel);if(a){gx=a.x;gz=a.y;gy=.9;}}
  tgt.x+=(gx-tgt.x)*f;tgt.y+=(gy-tgt.y)*f;tgt.z+=(gz-tgt.z)*f;view.zc+=(view.zoom-view.zc)*f;placeCam();
}
const v3=new THREE.Vector3();
project=(x,y,z)=>{v3.set(x,y,z).project(cam);return[(v3.x+1)/2*cw,(1-v3.y)/2*ch];};
pickAt=(px,py)=>{let best=null,bd=1e9;for(const a of main()){const [sx,sy]=project(a.x,1.05+(a.m?a.m.body.position.y:0),a.y),dd=Math.hypot(sx-px,(sy-py)*.6);if(dd<Math.max(26,cw*.03)&&dd<bd){bd=dd;best=a;}}return best;};
const ro=new ResizeObserver(()=>fit());ro.observe(room);fit();

let tScreens=0,tBoard=-1,tClock=-1,tLed=-1;
renderFrame=(dt,now)=>{
  moveCam(now);
  officeDoor.rotation.y+=((agents.some(a=>Math.hypot(a.x-9,a.y-11.5)<1.5)?1.2:0)-officeDoor.rotation.y)*Math.min(1,dt*4);
  for(const ch of chairs){let o=null;for(const a of agents)if(a.seatSpot===ch.spot||a.target===ch.spot||a.lastSeat===ch.spot){o=a;break;}
    let tgt=0;if(o){if(o.seatSpot===ch.spot)tgt=1-o.sitAmt;else if(Math.hypot(o.x-ch.rest[0],o.y-ch.rest[1])<1.6)tgt=1;}
    if(o&&o.seatSpot===ch.spot)ch.c=tgt;else ch.c+=(tgt-ch.c)*Math.min(1,dt*3.5);
    ch.g.position.set(ch.rest[0]+ch.out[0]*ch.c,0,ch.rest[1]+ch.out[1]*ch.c);ch.g.rotation.y=ch.ry+.4*ch.c;}
  for(const a of agents)if(a.m)pose(a,dt);
  pose(me,dt);
  if(now-tScreens>140){for(let i=0;i<SLOTS.length;i++){paintScreens(i);const o=main().find(x=>x.ds===DESK_SPOTS[i]);plateMat[i].color.set(o?o.tie:'#2a3872');}tScreens=now;}
  if(now-tBoard>400){paintBoard();tBoard=now;}
  if(now-tClock>20000){paintClocks();sky();sunPos();const k=SKY.join();if(k!==skyKey){skyKey=k;paintSky();}tClock=now;}
  const fast=agents.some(a=>(here(a,'run')||here(a,'react'))&&S.rack.includes(a.spot)),tick=Math.floor(st*(fast?9:1.5));
  if(tick!==tLed){tLed=tick;leds.forEach((l,i)=>{const on=(tick+i*7+(i>>2))%4<2;l.material=on?(fast&&i%5===4?LRED:LON):LOFF;});}
  globeSpin.rotation.y+=dt*(agents.some(a=>here(a,'web')&&S.globe.includes(a.spot))?2.2:.12);
  const dOpen=agents.some(a=>a.sub&&Math.hypot(a.x-11.5,a.y)<1.8);hinge.rotation.y+=((dOpen?-1.25:0)-hinge.rotation.y)*Math.min(1,dt*4);
  sun.intensity=NIGHT?0:DAY?1.45:.9;fill.intensity=NIGHT?.32:.42;hemi.intensity=NIGHT?.16:.3;pend.intensity=NIGHT?1.4:.5;for(const L of lampLights)L.intensity=NIGHT&&!SET.lowPower?.9:0;renderer.toneMappingExposure=NIGHT?.92:1;
  renderer.render(scene,cam);
};
const ptrs=new Map();let drag=null;
cv.style.touchAction='pan-y';
cv.addEventListener('contextmenu',e=>e.preventDefault());
cv.addEventListener('pointerdown',e=>{
  try{cv.setPointerCapture(e.pointerId);}catch(err){}
  ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(ptrs.size===1)drag={x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,mode:e.button===2||e.shiftKey?'pan':'rot',moved:false};
  else if(ptrs.size===2){const [p,q]=[...ptrs.values()];drag={pinch:Math.hypot(p.x-q.x,p.y-q.y),mx:(p.x+q.x)/2,my:(p.y+q.y)/2,moved:true};}
});
cv.addEventListener('pointermove',e=>{
  if(!ptrs.has(e.pointerId))return;ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});if(!drag)return;
  if(drag.pinch){if(ptrs.size<2)return;const [p,q]=[...ptrs.values()],dd=Math.hypot(p.x-q.x,p.y-q.y),mx=(p.x+q.x)/2,my=(p.y+q.y)/2;view.zoom=clampZ(view.zoom*dd/(drag.pinch||dd));panBy(mx-drag.mx,my-drag.my);Object.assign(drag,{pinch:dd,mx,my});return;}
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;
  if(!drag.moved&&Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)>5)drag.moved=true;
  if(!drag.moved)return;
  if(drag.mode==='pan')panBy(dx,dy);else{view.yaw=Math.max(-.7,Math.min(.7,view.yaw-dx*.005));view.pitch=Math.max(-.22,Math.min(.38,view.pitch+dy*.004));}
});
const ptrUp=e=>{
  if(!ptrs.has(e.pointerId))return;ptrs.delete(e.pointerId);
  if(e.type==='pointerup'&&drag&&!drag.moved&&!drag.pinch&&ptrs.size===0){const rc=cv.getBoundingClientRect(),a=pickAt(e.clientX-rc.left,e.clientY-rc.top);if(a)select(a.id);}
  if(!ptrs.size)drag=null;
};
cv.addEventListener('pointerup',ptrUp);cv.addEventListener('pointercancel',ptrUp);
cv.addEventListener('wheel',e=>{if(!(e.ctrlKey||e.metaKey))return;e.preventDefault();view.zoom=clampZ(view.zoom*Math.exp(-e.deltaY*.0025));},{passive:false});
const syncCam=()=>$('cfollow').setAttribute('aria-pressed',String(view.follow));
$('zin').addEventListener('click',()=>{view.zoom=clampZ(view.zoom*1.3);});
$('zout').addEventListener('click',()=>{view.zoom=clampZ(view.zoom/1.3);});
$('cfollow').addEventListener('click',()=>{view.follow=!view.follow;if(view.follow&&view.zoom<1.8)view.zoom=1.8;syncCam();});
$('creset').addEventListener('click',()=>{Object.assign(view,{yaw:0,pitch:0,zoom:1,px:0,pz:0,follow:false});syncCam();});

}