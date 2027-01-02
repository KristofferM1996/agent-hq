// Agent Office 3D office: the camera, and turning, moving and zooming the view.
function buildCamera(renderer,{WT,WHt}){
const cam=new THREE.OrthographicCamera(-1,1,1,-1,.1,200);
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
  renderer.setPixelRatio(SET.lowPower?1:Math.min(2,window.devicePixelRatio||1));renderer.setSize(w,h);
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
roomSize=()=>[cw,ch];
project=(x,y,z)=>{v3.set(x,y,z).project(cam);return[(v3.x+1)/2*cw,(1-v3.y)/2*ch];};
pickAt=(px,py)=>{let best=null,bd=1e9;for(const a of main()){const [sx,sy]=project(a.x,1.05+(a.m?a.m.body.position.y:0),a.y),dd=Math.hypot(sx-px,(sy-py)*.6);if(dd<Math.max(26,cw*.03)&&dd<bd){bd=dd;best=a;}}return best;};
const ro=new ResizeObserver(()=>fit());ro.observe(room);fit();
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
return{cam,moveCam};
}
