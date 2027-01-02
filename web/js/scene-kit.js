// Agent Office 3D office: materials and building blocks that the other scene files share.
function sceneKit(scene){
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
return{M,BASIC,RBG,mk,bx,grp,wallGrp,ctex,cyl,WHITE,GRAPH,BLACK,CHROME,FRAME,LEATHER,NAVY};
}
