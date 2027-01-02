// Agent Office 3D office: floor, walls, windows, door, strategy screen, clocks and pictures.
function buildRoom(scene,kit){
const{M,BASIC,RBG,mk,bx,grp,wallGrp,ctex,cyl,WHITE,GRAPH,BLACK,CHROME,FRAME,LEATHER,NAVY}=kit;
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
return{WT,WHt,hinge,boardTex,paintSky,paintClocks};
}
