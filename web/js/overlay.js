// Agent Office interface: speech bubbles and name tags over the 3D view.
// Built with h(), which sets text as text, never as HTML.
/* ---------- speech bubbles and name tags in the 3D view ---------- */
let youTag=null,bubW=0;
const nameTags=new Map();
const put=(el,x,y)=>{el.style.left=x.toFixed(1)+'px';el.style.top=y.toFixed(1)+'px';};
// Runs after each drawn frame. Sizes are measured only when a text has changed, because measuring makes the browser lay out the page.
function overlay(){
  if(me.m){if(!youTag){youTag=h('div',{class:'youtag'});tags.append(youTag);}const text=tr(founder().name||'You');if(youTag.textContent!==text)youTag.textContent=text;put(youTag,...project(me.x,1.72+me.m.body.position.y,me.y));}
  const [rw]=roomSize(),seen=new Set(),measure=[];if(rw!==bubW){bubW=rw;for(const el of bub.values())el._w=0;}
  for(const a of agents){
    if(!a.act||a.act.k==='leave')continue;
    const ask=here(a,'ask')&&!a.approved;
    if(!bubbles&&!ask)continue;
    let el=bub.get(a);
    if(!el){el=h('div',{class:'bub'},h('b',null,h('i'),h('em')),h('span'));
      el.addEventListener('click',()=>{const who=a.sub?a.parent:a;select(who.id);const q=openReqs().find(x=>x.employeeId===who.id);if(q)openRequest(q.id);});tags.append(el);bub.set(a,el);}
    seen.add(a);
    [el._x,el._y]=project(a.x,2.06+(a.m?a.m.body.position.y:0),a.y);
    el.style.zIndex=ask?999:Math.round((a.x+a.y)*10);
    const who=empLabel((a.sub?a.parent:a).emp),nm=a.sub?tr('Helper · {who}',{who}):ask?tr('{who} needs you',{who}):who,key=[nm,shownLabel(a),ask,a.tie].join('\n');
    if(el._key!==key){el._key=key;el._w=0;el.querySelector('em').textContent=nm;el.querySelector('span').textContent=shownLabel(a);el.querySelector('i').style.background=a.tie;el.classList.toggle('ask',ask);el.title=ask?tr('Open the request'):'';}
    if(!el._w)measure.push(el);
  }
  for(const [a,el] of bub)if(!seen.has(a)){el.remove();bub.delete(a);}
  for(const [a,el] of nameTags)if(!agents.includes(a)){el.remove();nameTags.delete(a);}
  for(const a of main()){let tg=nameTags.get(a);const show=!bubbles&&SET.names;if(!show){if(tg)tg.hidden=true;continue;}
    if(!tg){tg=h('div',{class:'nametag'});nameTags.set(a,tg);tags.append(tg);}
    tg.hidden=false;const text=empLabel(a.emp);if(tg.textContent!==text)tg.textContent=text;tg.style.background=a.tag;put(tg,...project(a.x,2.0+(a.m?a.m.body.position.y:0),a.y));}
  for(const el of measure){el._w=el.offsetWidth;el._h=el.offsetHeight;}
  // Labels stay inside the picture, and are moved up when they would cover each other.
  const placed=[];
  [...bub.values()].map(el=>{const m=el._w/2+4;return{el,x:Math.max(m,Math.min(rw-m,el._x)),y:el._y,w:el._w,h:el._h};}).sort((p,q)=>q.y-p.y).forEach(b=>{
    for(let n=0;n<8;n++){const hit=placed.find(o=>Math.abs(o.x-b.x)<(o.w+b.w)/2+2&&b.y>o.y-o.h-2&&b.y-b.h<o.y+2);if(!hit)break;b.y=hit.y-hit.h-6;}
    b.y=Math.max(b.h+4,b.y);placed.push(b);put(b.el,b.x,b.y);
  });
}
