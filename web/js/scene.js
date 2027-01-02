// Agent Office 3D office: building, furniture, people, lighting and camera (three.js r147, bundled).
const T3=window.THREE;
let renderer=null;
if(T3&&!COMPACT){try{renderer=new T3.WebGLRenderer({canvas:cv,antialias:true,alpha:true});}catch(e){renderer=null;}}
if(!renderer){$('camui').hidden=true;$('load').textContent=T3?tr('This browser could not start 3D graphics.'):tr('The 3D office could not load.');}
let sun,fit=()=>{},renderFrame=()=>{},project=()=>[0,0],pickAt=()=>null,paintSign=()=>{},roomSize=()=>[1,1];
if(renderer){
if(THREE.ColorManagement)THREE.ColorManagement.legacyMode=false;
renderer.outputEncoding=THREE.sRGBEncoding;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.setClearColor(0x000000,0);
const scene=new THREE.Scene();
if(THREE.RoomEnvironment){const pm=new THREE.PMREMGenerator(renderer),env=new THREE.RoomEnvironment();scene.environment=pm.fromScene(env,.04).texture;pm.dispose();env.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose();});}
const hemi=new THREE.HemisphereLight(0xffffff,0x9aa2b2,.35);scene.add(hemi);
sun=new THREE.DirectionalLight(0xffffff,1.1);sun.position.set(-6,13,2);sun.target.position.set(6,0,D/2);scene.add(sun,sun.target);
const fill=new THREE.DirectionalLight(0xffffff,.45);fill.position.set(19,16,23);fill.target.position.set(6,0,D/2);scene.add(fill,fill.target);
const lampLights=[];
function sunPos(){const d=new Date(),h=d.getHours()+d.getMinutes()/60,t=Math.min(1,Math.max(0,(h-7)/12)),th=.25+t*1.1;sun.position.set(6-Math.cos(th)*16,13,D/2-Math.sin(th)*16);}
sunPos();
sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
Object.assign(sun.shadow.camera,{left:-12,right:12,top:12,bottom:-12,near:1,far:50});sun.shadow.bias=-.0005;sun.shadow.normalBias=.025;

const kit=sceneKit(scene),{WT,WHt,hinge,boardTex,paintSky,paintClocks}=buildRoom(scene,kit);
const{chairs,deskScreens,plateMat,lampPos,leds,LON,LOFF,LRED,officeDoor,globeSpin,pend}=buildFurniture(scene,kit);
const screens=buildScreens(scene,kit,{boardTex,deskScreens}),{makePerson,pose}=buildPeople(scene,kit),{cam,moveCam}=buildCamera(renderer,{WT,WHt});
paintSign=screens.paintSign;
// People share their geometry and materials (see scene-people.js), so removing one leaves nothing behind on the graphics card.
hooks={add:makePerson,remove:a=>{if(a.m)scene.remove(a.m.root);},rebuild:a=>{if(a.m)scene.remove(a.m.root);makePerson(a);}};
agents.forEach(a=>makePerson(a));
makePerson(me);
for(const p of [...lampPos,new THREE.Vector3(11.12,1.0,10.15),new THREE.Vector3(5.65,1.3,10.1)]){const L=new THREE.PointLight(0xfff1dc,0,3.4,2);L.position.copy(p);scene.add(L);lampLights.push(L);}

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
  if(now-tScreens>140){for(let i=0;i<SLOTS.length;i++){screens.paintScreens(i);const o=main().find(x=>x.ds===DESK_SPOTS[i]);plateMat[i].color.set(o?o.tie:'#2a3872');}tScreens=now;}
  if(now-tBoard>400){screens.paintBoard();tBoard=now;}
  if(now-tClock>20000){paintClocks();sky();sunPos();const k=SKY.join();if(k!==skyKey){skyKey=k;paintSky();}tClock=now;}
  const fast=agents.some(a=>(here(a,'run')||here(a,'react'))&&S.rack.includes(a.spot)),tick=Math.floor(st*(fast?9:1.5));
  if(tick!==tLed){tLed=tick;leds.forEach((l,i)=>{const on=(tick+i*7+(i>>2))%4<2;l.material=on?(fast&&i%5===4?LRED:LON):LOFF;});}
  if(!CALM)globeSpin.rotation.y+=dt*(agents.some(a=>here(a,'web')&&S.globe.includes(a.spot))?2.2:.12);
  const dOpen=agents.some(a=>a.sub&&Math.hypot(a.x-11.5,a.y)<1.8);hinge.rotation.y+=((dOpen?-1.25:0)-hinge.rotation.y)*Math.min(1,dt*4);
  sun.intensity=NIGHT?0:DAY?1.45:.9;fill.intensity=NIGHT?.32:.42;hemi.intensity=NIGHT?.16:.3;pend.intensity=NIGHT?1.4:.5;for(const L of lampLights)L.intensity=NIGHT&&!SET.lowPower?.9:0;renderer.toneMappingExposure=NIGHT?.92:1;
  renderer.render(scene,cam);
};
}
