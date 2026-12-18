// Locally rendered Cycles frames, six columns by six rows per sequence.
// Only a timeline visit loads the images. No rendering engine ships to visitors.
export const reelIds=['badminton','esg','linkedin-learning','scholarship','pathlight',
  'lta','ot-training','aws-academy','security-champion','revenue-radar'];
export const reelName=id=>id==='badminton'?'bronze':id;
const ease=(t,a,b)=>{
  const u=Math.min(1,Math.max(0,(t-a)/(b-a)));
  return u*u*(3-2*u);
};

export function preparePrint(item,asset){
  const {photo,slot,id}=item;
  if(reelIds.includes(id)){
    const fallback=photo.src;
    photo.onerror=()=>{photo.onerror=null;photo.src=fallback;};
    photo.src='./assets/still-'+reelName(id)+'.webp';
    slot.classList.add('product-print');
    item.reel=true;
  }else if(['govware','aisdc','intelligence-summit'].includes(id)){
    item.extras=item.images.slice(1,3).map(path=>{
      const img=document.createElement('img');
      img.alt='';
      img.className='event-print';
      img.src=asset(path);
      img.onerror=()=>img.hidden=true;
      slot.append(img);
      return img;
    });
  }
}

// Each cut is keyed by both neighbours. Reordering a story falls back to the
// same vertical camera move without carrying over a mismatched visual cue.
const cuts=new Map([
  ['whitley-open-house/badminton-club','return'],
  ['badminton-club/badminton','drop'],
  ['badminton/esg','drop'],
  ['esg/linkedin-learning','stack'],
  ['linkedin-learning/pathlight','open'],
  ['pathlight/scholarship','rise'],
  ['scholarship/revenue-radar','dial'],
  ['revenue-radar/intelligence-summit','iris'],
  ['intelligence-summit/aisdc','album'],
  ['aisdc/aws-academy','stack'],
  ['aws-academy/lta','track'],
  ['lta/security-champion','track'],
  ['security-champion/govware','iris'],
  ['govware/ot-training','album']
]);

export function handoff(from,to,p,compact){
  const kind=cuts.get(from+'/'+to)||'rise';
  const horizontal=kind==='track',down=kind==='drop',radial=kind==='iris'||kind==='dial';
  const pass=ease(p,.44,.84);
  const drift=ease(p,.46,.99);
  const lateral=compact ? .54 : 1;
  const direction=horizontal||kind==='return'?1:-1;
  const reach=horizontal?62:kind==='stack'?34:radial?5:18;
  const dx=lateral*direction*reach;
  const dy=horizontal?-12:down?56:radial?-12:-55;
  const roll=radial?22:horizontal?0:direction*10;
  return {
    kind,pass,
    outX:dx*pass,outY:dy*pass,roll:roll*pass,
    outScale:1-(radial ? .32 : .24)*pass,
    opacity:1-ease(p,.585,.79),
    inX:-dx*(1-drift),inY:(down?-30:horizontal?12:radial?10:49)*(1-drift),
    inRoll:-roll*(1-drift),inScale:1-(radial ? .42 : .24)*(1-drift),
    reveal:ease(p,.43,.675),
    iris:kind==='iris'?ease(p,.43,.82):1
  };
}

// Native scroll picks a destination. A clock plays one pair at a time, with
// an extra stop for the final model's animation. Never queue missed stops.
export function timelineClock(count){
  let goal,rest,pair;
  return (distance,now)=>{
    const end=count-1;
    const d=Math.max(0,Math.min(end+.68,distance));
    const nearest=Math.min(end,Math.round(d));
    if(goal===undefined){
      rest=goal=d>=end+.34 ? count : nearest;
    }
    // A small dead band prevents tiny direction changes retriggering a cut.
    if(d>=end+.38 || (goal===count && d>end+.24))goal=count;
    else if(Math.abs(d-goal)>=.55 || goal===count)goal=nearest;
    if(!pair && rest!==goal){
      const dest=rest===count ? end : Math.min(goal,end);
      const to=rest===end && goal===count ? count : dest;
      pair={a:Math.min(rest,to),b:Math.max(rest,to),u:rest<to?0:1,time:now};
    }
    if(pair){
      const {a,b,u,time}=pair;
      // While the other print is invisible, a fling may change its destination.
      if(u<.4 && goal>a && b<count)pair.b=Math.min(goal,end);
      if(u>.94 && goal<b && b<count)pair.a=goal;
      const forward=goal>=pair.b || (goal>pair.a && rest===pair.a);
      const duration=pair.b===count ? 900 : pair.b-pair.a>1 ? 680 : 1050;
      const dt=Math.max(0,Math.min(64,now-time));
      pair.time=now;
      pair.u=Math.min(1,Math.max(0,u+(forward?1:-1)*dt/duration));
      if(forward ? pair.u>=1-1e-9 : pair.u<=1e-9){
        rest=forward?pair.b:pair.a;
        pair=null;
      }
    }
    if(!pair)return {index:Math.min(rest,end),next:null,p:rest===count?1:0,moving:rest!==goal};
    const {a,b,u}=pair;
    // Ease into the first frame and decelerate into the reading position.
    const p=u<.1 ? 5*u*u/.9 : u>.9 ? 1-5*(1-u)**2/.9 : (u-.05)/.9;
    return {index:a,next:b===count?null:b,p,moving:true};
  };
}

export function projection(redraw){
  const bank=new Map();
  const screen=document.createElement('canvas');
  screen.width=640;
  screen.height=480;
  screen.className='reel-screen';
  screen.setAttribute('aria-hidden','true');
  const ctx=screen.getContext('2d');
  let current,painted=-1;
  function warm(item){
    if(!item?.reel || bank.has(item.id))return;
    const sheet=new Image();
    bank.set(item.id,sheet);
    sheet.decoding='async';
    sheet.src='./assets/journey-'+reelName(item.id)+'.webp';
    sheet.decode().then(()=>{
      if(bank.get(item.id)===sheet)redraw();
    }).catch(()=>{ /* Keep the still if the network is unavailable. */ });
  }
  function close(){
    if(current){
      current.photo.style.opacity='';
      current.extras?.forEach(img=>img.removeAttribute('style'));
    }
    current=null;
    screen.remove();
    painted=-1;
  }
  function draw(scenes,index,progress,last,cut,next){
    const item=scenes[index];
    if(!item){ close();bank.clear();return; }
    for(const id of bank.keys()){
      if(![scenes[index-1],item,scenes[next??index+1]].some(s=>s?.id===id))bank.delete(id);
    }
    warm(item);
    warm(scenes[next??index+1]);
    warm(scenes[index-1]);
    if(current && current!==item)close();
    if(!item.reel && !item.extras)return;
    const t=Math.min(1,Math.max(0,(progress-.018)/.762));
    if(t===0){if(current)close();return;}
    current=item;
    const compact=innerWidth<=760 && innerHeight>innerWidth;
    const lift=ease(t,.06,.63);
    const settle=last?ease(t,.62,1):0;
    if(item.extras){
      // A succession of physical prints keeps the real photographs in view.
      item.extras.forEach((img,i)=>{
        const reveal=ease(progress,.035+i*.18,.24+i*.18);
        const side=i===0?-1:1;
        const peel=last?0:ease(progress,.45+i*.055,.76+i*.04);
        const x=side*(compact?4:9)*reveal+cut.outX;
        const y=(i?7:-7)*reveal+38*(1-reveal)-57*peel;
        img.style.opacity=reveal*(1-ease(peel,.35,1));
        img.style.transform='perspective(1000px) translate3d('+x+'%,'+y+'%,'+(65*reveal+12*i)+'px) rotateY('+(side*35*(1-reveal))+'deg) rotateZ('+(side*5-12*peel)+'deg) scale('+(.75+.26*reveal-.22*peel)+')';
      });
      return;
    }
    const sheet=bank.get(item.id);
    if(!ctx || !sheet?.complete || sheet.naturalWidth!==3840 || sheet.naturalHeight!==2880)return;
    if(!screen.isConnected)item.slot.append(screen);
    const frame=Math.round(last?29*t:35*t);
    if(frame!==painted){
      ctx.clearRect(0,0,640,480);
      ctx.drawImage(sheet,(frame%6)*640,Math.floor(frame/6)*480,640,480,0,0,640,480);
      painted=frame;
    }
    // The matte folds away independently. The render sits above its physical edge.
    const wide=['lta','esg','ot-training','aws-academy'].includes(item.id);
    const room=innerHeight<550 ? .26 : compact ? .41 : .55;
    const zoom=(1+(lift-settle)*(room+(wide?0:.16)))*cut.outScale;
    const y=-(compact&&!last?18:10)*(lift-settle)+cut.outY;
    const x=(compact?0:-7*(lift-settle))+cut.outX;
    const take=ease(t,0,.055);
    item.photo.style.opacity=1-take;
    screen.style.opacity=take*cut.opacity;
    screen.style.transform='translate3d('+x+'%,'+y+'%,0) rotateZ('+cut.roll+'deg) scale('+zoom+')';
  }
  return draw;
}
