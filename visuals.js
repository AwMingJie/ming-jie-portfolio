// Optional enhancements. The reader, photo strip and full timeline still work independently.
const root = document.documentElement;
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const $ = selector => document.querySelector(selector);
function element(tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  if (text) el.textContent = text;
  if (tag === 'button') el.type = 'button';
  return el;
}

// Only the chosen appearance is stored. The default matches the original light artwork.
const preference = 'ming-jie:night';
try { root.toggleAttribute('data-night', localStorage.getItem(preference) === 'yes'); } catch {}
function themeButton(container) {
  const toggle = element('button','night-switch');
  const icon = element('span','night-icon');
  icon.setAttribute('aria-hidden','true');
  const label = element('span','','Night mode');
  if(container.closest('.hero')){
    label.className='sr-only';
    toggle.title='Toggle night mode';
  }
  toggle.append(icon,label);
  const sync = () => toggle.setAttribute('aria-pressed', String(root.hasAttribute('data-night')));
  toggle.onclick = () => {
    const night = root.toggleAttribute('data-night');
    sync();
    try { localStorage.setItem(preference,night?'yes':'no'); } catch {}
  };
  sync();
  container.insertBefore(toggle,container.querySelector('.overview-open'));
}

function albumStack() {
  const launch = element('button','stack-open');
  launch.setAttribute('aria-label','Open photo stack');
  launch.setAttribute('aria-haspopup','dialog');
  launch.title = 'Open photo stack';
  launch.append(element('span','stack-glyph'));
  $('.album-bar h3').after(launch);
  const dialog = element('dialog','photo-deck');
  dialog.setAttribute('aria-label','Photo stack');
  const close = element('button','stack-close','×');
  close.setAttribute('aria-label','Close photo stack');
  const stage = element('div','stack-stage');
  const nav = element('div','stack-nav');
  const prev = element('button','','←'), next = element('button','','→');
  prev.setAttribute('aria-label','Previous photo');
  next.setAttribute('aria-label','Next photo');
  const position = element('span','');
  position.setAttribute('aria-live','polite');
  nav.append(prev,position,next);
  dialog.append(close,stage,nav,element('p','stack-hint','Swipe or drag to browse. Tap a photo to expand.'));
  document.body.append(dialog);
  let tiles=[], index=0, drag, moving=false;
  function paint() {
    stage.replaceChildren();
    for (let i=Math.min(tiles.length,3)-1;i>=0;i--) {
      const tile=tiles[(index+i)%tiles.length];
      const card=element(i?'div':'button','stack-print');
      const photo=tile.querySelector('img').cloneNode();
      photo.loading='eager';
      photo.draggable=false;
      const title=tile.querySelector('span').textContent;
      card.append(photo,element('span','',title));
      if (i) {
        card.setAttribute('aria-hidden','true');
        card.style.transform='rotate('+(i===1?-5:6)+'deg)';
      } else {
        card.setAttribute('aria-label','Expand '+title);
        card.onclick=e=>{
          if (moving || (e.detail && drag?.moved)) return;
          dialog.close();
          tile.click();
        };
      }
      stage.append(card);
    }
    position.textContent=(index+1)+' / '+tiles.length;
    prev.disabled=next.disabled=tiles.length<2;
  }
  async function step(direction) {
    if (moving || tiles.length<2) return;
    moving=true;
    const card=stage.lastElementChild;
    const refocus=document.activeElement===card;
    if (!motion.matches && card.animate) {
      await card.animate([{transform:card.style.transform||'none'},{
        transform:'translateX('+(-95*direction)+'%) rotate('+(-17*direction)+'deg)',opacity:0
      }],{duration:230,easing:'ease-out'}).finished.catch(()=>{});
    }
    index=(index+direction+tiles.length)%tiles.length;
    paint();
    if (refocus && dialog.open) stage.lastElementChild.focus();
    moving=false;
  }
  launch.onclick=()=>{
    tiles=[...document.querySelectorAll('.album-photo:not([data-copy])')];
    if (!tiles.length || moving) return;
    index=0;
    drag=null;
    paint();
    dialog.showModal();
  };
  prev.onclick=()=>step(-1);
  next.onclick=()=>step(1);
  close.onclick=()=>dialog.close();
  dialog.onkeydown=e=>{
    if (e.key==='ArrowLeft' || e.key==='ArrowRight') {
      e.preventDefault();
      step(e.key==='ArrowLeft'?-1:1);
    }
  };
  stage.onpointerdown=e=>{
    if (moving || !e.isPrimary || e.button!==0 || tiles.length<2) return;
    const card=stage.lastElementChild;
    card.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,moved:false};
  };
  stage.onpointermove=e=>{
    if (moving || drag?.id!==e.pointerId) return;
    const dx=e.clientX-drag.x;
    if (Math.abs(dx)>6) drag.moved=true;
    if (drag.moved) stage.lastElementChild.style.transform='translateX('+dx+'px) rotate('+dx*.042+'deg)';
  };
  stage.onpointerup=stage.onpointercancel=e=>{
    if (drag?.id!==e.pointerId) return;
    drag.id=null;
    const dx=e.clientX-drag.x;
    if (e.type==='pointerup' && Math.abs(dx)>38) step(-Math.sign(dx));
    else stage.lastElementChild.style.transform='';
  };
}

function timeline() {
  themeButton($('.journey-intro'));
  const meter=$('.journey-nav progress');
  const stage=$('.journey-stage');
  const scenes=[...stage.querySelectorAll('.milestone')];
  const palette=['#e6efff','#fae6dd','#eee5ff','#dff6f0','#fff0cb'];
  let current=-1;
  function update() {
    const pinned=stage.parentElement.classList.contains('pinned');
    if(pinned && meter.dataset.blend){
      const [i,u,next]=meter.dataset.blend.split(':').map(Number);
      const a=palette[i%palette.length],b=palette[next%palette.length];
      document.body.style.setProperty('--moment-tint','color-mix(in srgb,'+a+' '+(100-u*100)+'%,'+b+')');
    }
    const active = pinned ? scenes.findIndex(el=>!el.inert) :
      scenes.findIndex(el=>el.getBoundingClientRect().bottom>innerHeight*.45);
    if(active<0)return;
    if(!pinned)document.body.style.setProperty('--moment-tint',palette[active%palette.length]);
    if(current===active)return;
    current=active;
    meter.setAttribute('aria-valuetext','Milestone '+(active+1)+' of '+scenes.length);
  }
  new MutationObserver(update).observe(meter,{attributes:true,attributeFilter:['value','data-blend']});
  update();
}

// Each drawing uses the native 1536 × 1024 cover coordinates. Keep the
// underlying photo in place so the reader can reuse it when a card opens.
const tau = Math.PI*2;
function glow(c,x,y,r,color) {
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color);
  g.addColorStop(1,'transparent');
  c.save();
  c.globalCompositeOperation='lighter';
  c.fillStyle=g;
  c.fillRect(x-r,y-r,2*r,2*r);
  c.restore();
}
function circle(c,x,y,r,color) {
  c.fillStyle=color;
  c.beginPath(); c.arc(x,y,r,0,tau); c.fill();
}
// The overlay is in the same coordinate system as the original covers.
const trainOutline=new Path2D('M114 491 L113 455 L120 399 Q114 397 123 386 Q139 365 199 357 L353 340 Q381 335 403 338 Q444 316 477 314 L537 296 L560 293 Q588 278 638 267 Q661 259 692 260 L706 249 Q894 178 1016 221 Q1150 233 1188 335 Q1252 555 1243 620 Q1237 706 1193 714 L1130 721 L1099 712 L1096 731 L1071 745 L990 754 L952 742 L890 748 Q790 758 690 702 L352 560 L120 501Z');
const scenery = new WeakMap();
function behindTrain(img) {
  if(scenery.has(img))return scenery.get(img);
  const layer=document.createElement('canvas');
  layer.width=980; layer.height=520;
  const ctx=layer.getContext('2d');
  // Continue each building and tree along its own column at native scale.
  // Mirroring at the roofline keeps the distant skyline fixed.
  const roof=[[153,359],[198,352],[343,335],[395,332],[430,320],
    [480,309],[540,289],[557,289],[582,277],[642,261],[689,255],
    [706,244],[746,231],[814,212],[876,201],[976,198]];
  ctx.save();
  ctx.scale(1,-1);
  for(let i=1;i<roof.length;i++){
    const [left,y0]=roof[i-1], [right,y1]=roof[i];
    for(let x=left;x<right;x++){
      const y=Math.floor(y0+(y1-y0)*(x-left)/(right-left));
      ctx.drawImage(img,x,y-48,1,48,x,-y-48,1,48);
    }
  }
  ctx.restore();
  ctx.drawImage(img,69,343,43,168,110,338,43,168);
  scenery.set(img,layer);
  return layer;
}
function train(c,img,t) {
  const d=(1-Math.cos(Math.PI*t))/2;
  const scale=1+.146*d;
  const shift=37*d;
  // Only fill pixels hidden by the parked train. Use adjacent full-resolution
  // foliage and rail at 1:1 scale, never stretch a strip of the skyline.
  c.save();
  c.clip(trainOutline);
  c.drawImage(behindTrain(img),0,0);
  c.restore();
  c.save();
  c.translate(114+shift,444+5*d);
  c.scale(scale,scale);
  c.translate(-114,-444);
  c.clip(trainOutline);
  c.drawImage(img,0,0);
  glow(c,889,568,120,'rgba(255,182,65,'+d*.85+')');
  glow(c,1176,565,105,'rgba(255,212,123,'+d*.85+')');
  c.restore();
}
function radar(c,img,t) {
  // Keep the original glass, rings, reflections and blips. Only the printed
  // beam's sector needs a clean patch, sampled a quarter turn clockwise.
  const frame=c.getTransform();
  c.translate(687,379);
  const axes=new DOMMatrix([.955,.095,-.147,.99,0,0]);
  c.transform(axes.a,axes.b,axes.c,axes.d,0,0);
  c.save();
  c.beginPath();
  c.arc(0,0,289,-1.35,-.38);
  c.arc(0,0,17,-.38,-1.35,true);
  c.closePath(); c.clip();
  c.rotate(-Math.PI/2);
  const inv=axes.inverse();
  c.transform(inv.a,inv.b,inv.c,inv.d,0,0);
  c.drawImage(img,-687,-379);
  c.fillStyle='rgba(0,16,16,.13)';
  c.fillRect(-687,-379,1536,1024);
  c.restore();
  const feather=c.createConicGradient(-1.35,0,0);
  feather.addColorStop(0,'transparent');
  feather.addColorStop(.052,'white');
  feather.addColorStop(.125,'white');
  feather.addColorStop(.154,'transparent');
  c.globalCompositeOperation='destination-in';
  c.fillStyle=feather;c.fillRect(-310,-310,620,620);
  c.save();
  c.globalCompositeOperation='destination-over';
  c.setTransform(frame);
  c.drawImage(img,0,0);
  c.restore();
  c.beginPath(); c.arc(0,0,283,0,tau); c.clip();
  const a=tau*t-.64;
  const beam=c.createConicGradient(a,0,0);
  beam.addColorStop(0,'transparent');beam.addColorStop(.88,'transparent');
  beam.addColorStop(.995,'#27ff6df0');beam.addColorStop(1,'#eaffb3');
  c.globalCompositeOperation='screen';
  c.fillStyle=beam;c.fillRect(-285,-285,570,570);
  for(const [x,y] of [[-122,-122],[191,-18],[-94,179]]){
    const age=(a-Math.atan2(y,x)+tau*2)%tau;
    const ping=Math.exp(-age*2);
    glow(c,x,y,69*ping+1,'#6aff90');
  }
}
// RJ45 dimensions in local coordinates. The plug pulls toward the viewer
// before turning, keeping the latch on top and contacts on the underside.
function patchPlug(c,x,y,turn) {
  const yaw=turn*1.41-.08, cs=Math.cos(yaw), sn=Math.sin(yaw);
  const point=(length,width,height)=>[
    x+sn*length+cs*width,
    y-(.32*cs+.145*turn)*length+.32*sn*width-.94*height
  ];
  function face(points,fill,edge='#13306f',thickness=1.25){
    c.beginPath();
    points.forEach((p,i)=>c[i?'lineTo':'moveTo'](...point(...p)));
    c.closePath(); c.fillStyle=fill; c.fill();
    if(edge){ c.strokeStyle=edge; c.lineWidth=thickness; c.stroke(); }
  }
  function gloss(length,lo,hi,colors){
    const g=c.createLinearGradient(...point(length,0,hi),...point(length,0,lo));
    colors.forEach((s,i)=>g.addColorStop(i/(colors.length-1),s));
    return g;
  }
  c.save();
  c.lineJoin='round';
  const glass=gloss(150,-25,26,['#e5f7ffde','#a0c2df9e','#d3efffb0','#708eb8c9']);
  const blue=gloss(60,-29,30,['#45c6ff','#168bff','#0760df','#043ea6','#05277a']);
  const pale='#daefff', edge='#456490';
  // Far wall and bottom of the clear shell.
  face([[87,-32,-24],[199,-32,-24],[199,-32,24],[87,-32,24]],glass,edge);
  face([[87,-32,-24],[199,-32,-24],[199,32,-24],[87,32,-24]],'#9cb4ca',edge);
  for(let i=0;i<8;i++){
    const w=-26+i*7;
    const color=['#fff5db','#ef8739','#efffff','#236fc7','#fff','#39a56e','#fff','#85542a'][i];
    face([[100,w,0],[178,w,-10],[178,w+4,-10],[100,w+4,0]],color,null);
    face([[175,w,-19],[198,w,-19],[198,w+4,-19],[175,w+4,-19]],'#ffbf49','#9d5d27',.8);
  }
  // Clear side, cable jacket and the stepped leading edge.
  face([[88,32,-23],[198,32,-23],[198,32,23],[88,32,23]],'#b0d8fa99',pale,2);
  face([[91,30,-16],[125,30,-16],[142,30,-7],[142,30,6],[91,30,13]],'#2278d0',edge);
  face([[140,31,-5],[190,31,-12],[190,31,-6],[140,31,1]],'#e9bb6f',null);
  face([[173,32,-23],[198,32,-23],[198,32,-8],[173,32,-8]],'#6b512d',edge);
  face([[176,32,-14],[197,32,-14],[197,32,-9],[176,32,-9]],'#ffdb80',null);
  face([[89,-32,24],[198,-32,24],[198,32,24],[89,32,24]],'#bbdeff9c','#f1fbff',2);
  face([[94,26,20],[195,26,20],[195,26,15],[94,26,15]],'#ffffffbd',null);
  // Spring latch and a flexible snagless guard over its free end.
  face([[186,10,24],[183,10,33],[114,10,53],[112,10,47],[175,10,25]],'#b2cee4',edge);
  face([[183,-10,33],[183,10,33],[114,10,53],[114,-10,53]],'#eefaff',pale);
  // Neck and individual strain relief ribs, all rigidly aligned with the plug.
  for(const [a,b,r] of [[-6,63,21],[0,10,25],[17,27,26],[34,44,27],[51,61,28],[65,99,32]]){
    const w=r+2;
    face([[a,-w,-r+5],[a,-w,r-6],[a,-w+7,r],[a,w-7,r],[a,w,r-6],[a,w,-r+5],[a,w-7,-r],[a,-w+7,-r]],'#0957c6','#073791');
    face([[a,w,-r+5],[b,w,-r+5],[b,w,r-6],[a,w,r-6]],blue,'#063994');
    face([[a,-w+7,r],[b,-w+7,r],[b,w-7,r],[a,w-7,r]],'#249fff','#1761db');
    face([[a,w-7,r],[b,w-7,r],[b,w,r-6],[a,w,r-6]],'#65d5ff',null);
  }
  face([[58,13,27],[81,13,49],[100,13,55],[132,13,55],[132,13,48],[103,13,47],[87,13,42],[76,13,28]],blue,'#0748ae');
  face([[58,-13,27],[81,-13,49],[100,-13,55],[132,-13,55],[132,13,55],[100,13,55],[81,13,49],[58,13,27]],'#299fff','#60c6ff');
  c.restore();
}
function ethernet(c,img,t) {
  const smooth=n=>n*n*(3-2*n);
  const pull=smooth(Math.min(1,t/.55));
  const turn=smooth(Math.max(0,(t-.32)/.68));
  const d=smooth(t);
  // Clear the original lead back to a point on its horizontal tangent.
  c.save();
  c.clip(new Path2D('M635 771 L742 762 L744 853 L735 877 Q707 938 477 942 L477 895 Q641 900 635 850Z'));
  // Follow the actual bevel of the bottom enclosure behind the moving lead.
  c.transform(1,-.085,0,1,0,64);
  c.drawImage(img,752,840,4,105,470,840,288,105);
  c.restore();
  c.save();
  c.clip(new Path2D('M635 771 L742 762 L743 855 L635 864Z'));
  c.drawImage(img,636,540,120,101,636,764,120,101);
  c.restore();
  const x=703+14*pull+76*turn, y=866+82*pull-14*turn;
  c.save();
  c.translate(x+105*turn,y+33);
  c.scale(1,.18);
  const shadow=c.createRadialGradient(0,0,0,0,0,150);
  shadow.addColorStop(0,'rgba(30,11,66,'+.55*turn+')');
  shadow.addColorStop(1,'rgba(30,11,66,0)');
  c.fillStyle=shadow;c.fillRect(-150,-150,300,300);
  c.restore();
  patchPlug(c,x,y,turn);
  c.save();
  c.lineCap='round';
  const curve=new Path2D();
  curve.moveTo(420,913);
  curve.bezierCurveTo(557,929,622,913+41*pull,665+35*turn,894+61*pull);
  curve.bezierCurveTo(x-49+17*turn,y+28,x-35*turn,y+13-6*turn,x,y+2);
  for(let i=0;i<16;i++){
    const f=i/15;
    c.lineWidth=40-36*f;
    const shade='hsl('+(218-12*f)+' 96% '+(36+29*f)+'%)';
    const blend=c.createLinearGradient(418,0,481,0);
    blend.addColorStop(0,shade.replace(')',' / 0)'));
    blend.addColorStop(1,shade);
    c.strokeStyle=blend;
    c.stroke(curve);
    c.translate(0,-.64);
  }
  c.restore();
  for(let i=0;i<3;i++){
    const lx=564+43*i,ly=744-4*i;
    circle(c,lx,ly,17,'rgba(20,42,61,'+Math.min(1,d*4)+')');
    glow(c,lx,ly-231,50,'rgba(58,250,95,'+(.5+.48*Math.cos(16*t+i*2))+')');
  }
}
function monitor(c,img,t) {
  const x=670+t*385;
  const band=c.createLinearGradient(x-125,0,x,0);
  band.addColorStop(0,'transparent'); band.addColorStop(1,'#57fff755');
  c.fillStyle=band;c.fillRect(x-125,140,125,264);
  c.fillStyle='#8affef'; c.fillRect(x,140,4,264);
  if(t>.63)glow(c,985,252,135,'#ff9d16');
}
function audit(c,img,t) {
  c.translate(750,621);
  c.beginPath();c.ellipse(0,0,162,175,.46,0,tau);c.clip();
  const r=1+.48*Math.sin(Math.PI*t);
  c.scale(r,r);c.drawImage(img,-750,-621);
  const y=-156+310*t;
  glow(c,0,y,170,'#4adfff');
  c.fillStyle='#ccffff'; c.fillRect(-170,y,340,4);
}
function cloud(c,img,t) {
  const p=(t*2)%1;
  const rise=Math.min(1,p*3);
  glow(c,761,495+186*rise,115,'#ffedab');
  const d=Math.max(0,(p-.33)/.67);
  for(const side of [-1,1]) {
    for(const row of [-1,1]){
      const x=762+side*(215+250*d);
      const y=745+row*(38+72/(1+Math.exp(-19*(d-.47))));
      glow(c,x,y,d>.9?175:76,'#ffcd6b');
      circle(c,x,y,13,'#fffcd2');
    }
  }
}
function water(c,img,t) {
  for(let i=0;i<30;i++){
    const a=t*3-i*.095;
    if(a<0 || a>1)continue;
    const speed=220+(i%5)*85;
    const x=1100-speed*a,y=434-i%4*10-250*a+515*a*a;
    c.save();c.translate(x,y);c.rotate(Math.atan2(1030*a-250,-speed));
    c.scale(1.5,1);circle(c,0,0,10,'#319cff');circle(c,-2,-4,5,'#dbffff');
    c.restore();
  }
}

function cards() {
  const grid=$('.work-grid');
  const scenes={lab:ethernet,transit:train,radar,cloud,soc:monitor,audit,farm:water};
  const mobile=matchMedia('(hover:none), (pointer:coarse), (max-width:760px)');
  const visibleCards=new Set();
  const preview=box=>{
    if (mobile.matches && !motion.matches && !document.hidden && !document.querySelector('dialog[open]'))
      box.dispatchEvent(new Event('art-preview'));
  };
  const observer=window.IntersectionObserver && new IntersectionObserver(entries=>{
    for (const {target,isIntersecting,intersectionRatio,intersectionRect,rootBounds} of entries) {
      if(!target.isConnected || !isIntersecting || intersectionRatio<.08){
        visibleCards.delete(target);
      } else if(!visibleCards.has(target) && (intersectionRatio>=.64 ||
          (rootBounds && intersectionRect.height>=rootBounds.height*.75))){
        visibleCards.add(target);
        preview(target);
      }
    }
  },{threshold:[0,.08,.25,.4,.5,.64,.8,1]});
  function replayVisible(){ visibleCards.forEach(preview); }
  mobile.addEventListener('change',replayVisible);
  motion.addEventListener('change',replayVisible);
  document.addEventListener('visibilitychange',replayVisible);
  document.addEventListener('close',replayVisible,true);
  function decorate() {
    grid.querySelectorAll('.card-image img').forEach(img=>{
      const art=img.src.match(/\/assets\/(\w+)\.webp$/)?.[1];
      const box=img.parentElement;
      if (!Object.hasOwn(scenes,art) || box.dataset.motif) return;
      box.dataset.motif=art;
      const card=box.closest('.card-open');
      let running=false;
      function play(){
        if(motion.matches || running || img.naturalWidth!==1536 || img.naturalHeight!==1024)return;
        const canvas=element('canvas','card-scene');
        const scale=mobile.matches ? Math.min(1,Math.max(.5,Math.ceil(box.clientWidth*devicePixelRatio/192)/8)) : 1;
        canvas.width=1536*scale;canvas.height=1024*scale;
        canvas.setAttribute('aria-hidden','true');
        const c=canvas.getContext('2d');
        if(!c || (art==='radar' && !c.createConicGradient))return;
        c.scale(scale,scale);
        running=true;
        box.append(canvas);
        const poses=art==='lab'||art==='transit';
        const start=performance.now();
        let last=start,position=0,held=false;
        function render(now) {
          const elapsed=Math.max(0,now-start);
          const engaged=!mobile.matches && (card.matches(':hover') || card.matches(':focus-visible'));
          const dt=Math.max(0,Math.min(90,now-last));
          last=now;
          let t=elapsed/2450,finished=t>=1;
          if(poses){
            const forward=engaged || elapsed<(art==='lab'?1660:1640);
            position=Math.max(0,Math.min(1,position+dt*(forward?1/(art==='lab'?900:1400):-1/650)));
            t=position;
            finished=!forward && position===0;
          } else if(art==='radar'){
            t%=1;
            finished=elapsed>=2450 && !engaged;
          }
          if(finished || motion.matches || !box.isConnected || !img.naturalWidth || document.hidden ||
              (mobile.matches && observer && !visibleCards.has(box)) || document.querySelector('dialog[open]')){
            canvas.remove();
            running=false;
            return;
          }
          if(!held || position<1){
            held=poses && position===1;
            c.clearRect(0,0,1536,1024);
            c.save();
            scenes[art](c,img,t);
            c.restore();
            canvas.style.opacity=poses ? Math.min(1,t*(art==='lab'?4:10)) : Math.min(1,elapsed/160,art==='radar'&&engaged ? 1 : (1-t)*6);
          }
          requestAnimationFrame(render);
        }
        requestAnimationFrame(render);
      }
      card.addEventListener('pointerenter',e=>{ if(!mobile.matches && e.pointerType!=='touch')play(); });
      card.addEventListener('focus',()=>{if(card.matches(':focus-visible'))play();});
      if(observer){
        box.addEventListener('art-preview',play);
        if(img.complete)observer.observe(box);
        else img.addEventListener('load',()=>{ if(box.isConnected)observer.observe(box); },{once:true});
      }
    });
  }
  new MutationObserver(records=>{
    for(const record of records)for(const el of record.removedNodes)
      el.querySelectorAll?.('.card-image').forEach(box=>{
        if(box.isConnected)return;
        visibleCards.delete(box);
        observer?.unobserve(box);
      });
    decorate();
  }).observe(grid,{childList:true});
  decorate();
}

function init() {
  if ($('.journey-stage')) timeline();
  else if ($('.hero:not([hidden])')) {
    const links=$('.hero .socials');
    themeButton(links);
    links.hidden=false;
    if ($('.album-bar h3')) albumStack();
    cards();
  } else return;
  ready.disconnect();
}
const ready=new MutationObserver(init);
ready.observe($('main'),{childList:true,subtree:true});
init();
