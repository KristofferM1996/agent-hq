// Agent Office 3D office: what the desk screens, the strategy screen and the sign on your office show.
function buildScreens(scene,kit,{boardTex,deskScreens}){
const{mk,ctex}=kit;
function wrapText(x,text,x0,y0,maxW,lh,maxL){const words=String(text).split(/\s+/);let line='',n=0;for(const w of words){const t=line?line+' '+w:w;if(x.measureText(t).width>maxW&&line){x.fillText(line,x0,y0+n*lh);line=w;if(++n>=maxL)return;}else line=t;}if(line&&n<maxL)x.fillText(line,x0,y0+n*lh);}
const FONT='"Segoe UI",system-ui,sans-serif',MONO='Consolas,ui-monospace,monospace';
function paintScreens(i){
  const a=main().find(x=>x.ds===DESK_SPOTS[i])||null,scr=deskScreens[i];
  const on=!!a&&atDesk(a),k=on?a.act.k:null,typing=k==='edit',lab=a&&a.act?a.act.label:'';
  const priv=!!a&&(CONFIG.privacy.mode||a.emp.confidential||!!(a.primary&&a.primary.visibility!=='visible'));
  const file=priv?'':((/^(?:Editing|Writing|Reading) (\S+)/.exec(lab)||[])[1]||(a&&a.lastFile)||'');
  scr.forEach((t,si)=>{const x=t._x,w=t._w,h=t._h;
    x.textAlign='left';x.fillStyle='#0a1124';x.fillRect(0,0,w,h);
    if(!a){
      x.strokeStyle='#26336a';x.lineWidth=2;x.strokeRect(w/2-20,h/2-40,40,40);
      x.fillStyle='#9ea9cc';x.font='600 16px '+FONT;x.textAlign='center';x.fillText(si?tr('Available'):tr('Desk {n}',{n:i+1}),w/2,h/2+26);x.textAlign='left';
    }else if(!on){
      x.fillStyle=a.tie;x.beginPath();x.arc(w/2,h/2-18,20,0,7);x.fill();
      x.fillStyle='#c9d2e3';x.font='600 15px '+FONT;x.textAlign='center';x.fillText(a.name.slice(0,24),w/2,h/2+22);
      x.fillStyle='#7f8bb0';x.font='13px '+FONT;x.fillText((a.emp.name?roleName(a.role):'').slice(0,30),w/2,h/2+42);x.textAlign='left';
    }else if(si===0){
      x.fillStyle='#141d3a';x.fillRect(0,0,w,24);x.font='13px '+MONO;
      const name=priv?tr('Confidential'):file||(k==='think'?'task.md':'untitled'),tw=Math.min(w-12,x.measureText(name).width+22);
      x.fillStyle='#0a1124';x.fillRect(6,4,tw,20);x.fillStyle=a.tie;x.fillRect(6,4,tw,2);x.fillStyle='#e6ebf7';x.fillText(name,17,19);
      const sp=Math.floor(st*(typing?5:1)),C=priv?['#3a4670']:['#7fb4ff','#4fc1c6','#e6ebf7','#f7e463','#9aa3b5'];
      for(let l=0;l<11;l++){const n=(l+sp)*7.31,len=24+((Math.sin(n)*43758.5)%1+1)%1*190,ind=(Math.floor(n)%3)*18;x.fillStyle='#3a4670';x.fillRect(8,34+l*13.5,12,5);x.fillStyle=C[(l+sp)%C.length];x.fillRect(30+ind,34+l*13.5,Math.min(len,w-36-ind),6);}
      if(typing&&Math.floor(st*4)%2){x.fillStyle='#ffffff';x.fillRect(30,34+10*13.5,3,9);}
    }else if(k==='think'&&!priv&&(a.detail||lab)){
      x.fillStyle='#141d3a';x.fillRect(0,0,w,24);x.fillStyle='#e6ebf7';x.font='600 13px '+FONT;x.fillText(tr('Task'),10,17);
      x.fillStyle='#131e47';x.fillRect(10,34,w-20,h-46);x.fillStyle='#e6ebf7';x.font='14px '+FONT;
      wrapText(x,(a.detail||lab).replace(/^New (task|chat): /,''),20,56,w-40,19,6);
    }else if(a.lastCmd&&!priv){
      x.fillStyle='#05070d';x.fillRect(0,0,w,h);x.fillStyle='#141d3a';x.fillRect(0,0,w,24);x.fillStyle='#9aa3b5';x.font='600 13px '+FONT;x.fillText(tr('Terminal'),10,17);
      x.font='13px '+MONO;x.fillStyle='#4fc1c6';x.fillText('$',10,44);x.fillStyle='#e6ebf7';wrapText(x,a.lastCmd,24,44,w-34,16,2);
      const sp=Math.floor(st*(typing?3:.6));for(let l=0;l<6;l++){const n=(l+sp)*3.7,len=30+((Math.sin(n)*9871.3)%1+1)%1*200;x.fillStyle=l===5&&a.lastFail?'#e8452c':'#5d6b8f';x.fillRect(10,84+l*15,Math.min(len,w-20),5);}
    }else{
      x.fillStyle='#e6ebf7';x.font='600 14px '+FONT;x.fillText(a.name.slice(0,30),12,22);
      for(let b=0;b<8;b++){const hh=22+((Math.sin(st*(typing?2.4:.5)+b*1.3)+1)/2)*84;x.fillStyle=b===7?a.tie:'#3b4fd8';x.fillRect(14+b*37,h-18-hh,24,hh);}
      x.fillStyle='#26336a';x.fillRect(12,h-17,w-24,2);
    }
    t.needsUpdate=true;});
}
const TONE={work:'#7f96ff',wait:'#ff7a5c',alert:'#e05aa6',done:'#4fc1c6',idle:'#9ea9cc',off:'#6b769a'};
function paintBoard(){
  const x=boardTex._x,w=boardTex._w,h=boardTex._h,planning=agents.some(a=>here(a,'plan'));
  x.fillStyle='#0b1433';x.fillRect(0,0,w,h);x.textAlign='left';
  const sx=52,sy=50,R=18;x.fillStyle='#eef1fa';x.beginPath();for(let k=0;k<8;k++){const ang=k*Math.PI/4-Math.PI/2,rr=k%2?R*.3:R;x.lineTo(sx+Math.cos(ang)*rr,sy+Math.sin(ang)*rr);}x.closePath();x.fill();
  x.fillStyle='#eef1fa';x.font='700 30px "Segoe UI Variable Display","Segoe UI",system-ui,sans-serif';x.fillText(planning?tr('Plan'):'Agent Office',84,61);
  x.fillStyle='#4fc1c6';x.fillRect(34,80,56,4);
  if(planning){
    const steps=[tr('Read the relevant code'),tr('Write the change'),tr('Run the tests'),tr('Summarise for review')],n=Math.floor((st*.7)%5);
    steps.forEach((s,i)=>{const y=144+i*74;x.strokeStyle='#4fc1c6';x.lineWidth=3;x.strokeRect(38,y-28,34,34);if(i<n){x.fillStyle='#4fc1c6';x.fillRect(45,y-21,20,20);}x.fillStyle=i<n?'#7f8bb0':'#eef1fa';x.font='500 28px "Segoe UI",system-ui,sans-serif';x.fillText(tr(s),92,y);});
  }else{
    const list=main(),act=list.filter(a=>ST.tone(a.status)==='work').length,wait=list.filter(a=>a.status==='waiting').length;
    [[tr('Active now'),String(act),'#eef1fa'],[tr('Waiting for you'),String(wait),wait?'#ff7a5c':'#eef1fa'],[tr('Finished (seen)'),String(stats.done),'#eef1fa']].forEach(([l,v,c],i)=>{const X=34+i*236;x.fillStyle='#131e47';x.fillRect(X,104,216,104);x.fillStyle='#9ea9cc';x.font='500 19px "Segoe UI",system-ui,sans-serif';x.fillText(tr(l),X+18,136);x.fillStyle=c;x.font='800 44px "Segoe UI Variable Display","Segoe UI",system-ui,sans-serif';x.fillText(v,X+18,190);});
    list.slice(0,5).forEach((a,i)=>{const y=246+i*40;x.fillStyle=a.tie;x.beginPath();x.arc(46,y-7,7,0,7);x.fill();x.fillStyle='#eef1fa';x.font='600 20px "Segoe UI",system-ui,sans-serif';x.fillText(a.name.slice(0,22),62,y);x.fillStyle='#9ea9cc';x.font='17px "Segoe UI",system-ui,sans-serif';x.fillText((a.emp.name?roleName(a.role):'').slice(0,22),300,y);
      x.textAlign='right';x.fillStyle=TONE[ST.tone(a.status)]||'#9ea9cc';x.fillText(tr(ST.label(a.status)),w-34,y);x.textAlign='left';});
  }
  boardTex.needsUpdate=true;
}
function paintSign(){
  const f=founder();const x=officeSignTex._x,w=officeSignTex._w,h=officeSignTex._h;
  x.clearRect(0,0,w,h);x.fillStyle='rgba(11,20,51,.92)';x.fillRect(0,0,w,h);x.fillStyle='#4fc1c6';x.fillRect(0,h-6,w,6);
  x.fillStyle='#eef1fa';x.font='600 38px "Segoe UI",system-ui,sans-serif';x.textAlign='center';x.fillText([f.name&&tr(f.name),roleName(f.role)].filter(Boolean).join(' · ').slice(0,34),w/2,h/2+10);officeSignTex.needsUpdate=true;
}
const officeSignTex=ctex(640,100);
{const p=mk(new THREE.PlaneGeometry(1.5,.234),new THREE.MeshBasicMaterial({map:officeSignTex,toneMapped:false,transparent:true}),10.5,2.14,9.04,scene,false);p.receiveShadow=false;paintSign();}
return{paintScreens,paintBoard,paintSign};
}
