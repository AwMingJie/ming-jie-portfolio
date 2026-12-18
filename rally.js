// Scroll is the clock. Keep the camera and every pose deterministic on rewind.
const {sin,cos,PI,hypot} = Math;
const tau = PI * 2;
const ramp = (x,a,b) => Math.max(0,Math.min(1,(x-a)/(b-a)));
function smooth(x,a,b) {
  const k=ramp(x,a,b);
  return k*k*(3-2*k);
}
function project([x,y,z]) {
  const k=720/(720-z);
  return [x*k,y*k,k];
}
const ring=(count,point)=>Array.from({length:count+1},(_,i)=>point(i*tau/count));

// The racquet rolls around the shaft while its whole length swings from the grip.
const shaftRoll=t=>.24+1.96*smooth(t,.24,.78);
function swing(t) {
  const a=-.36-.38*smooth(t,0,.19)+2.26*smooth(t,.2,.68);
  const roll=shaftRoll(t);
  const pitch=-.37+.86*smooth(t,.19,.72);
  return (x,y,z=0)=>{
    const side=x*cos(roll)+z*sin(roll);
    const depth=z*cos(roll)-x*sin(roll);
    const down=y*cos(pitch)+depth*sin(pitch);
    return [-116+side*cos(a)-down*sin(a),129+side*sin(a)+down*cos(a),depth*cos(pitch)-y*sin(pitch)];
  };
}
const hit=.44;
const [cx,cy,cz]=swing(hit)(0,-228);
function flight(t) {
  const v=ramp(t,0,hit), u=ramp(t,hit,1);
  // A drive towards the lens, then a cork-first plunge as drag slows the shuttle.
  return [cx+340*(1-v)+121*u,cy-147*(1-v*v)-151*u+329*u*u,cz-240*(1-v)+472*sin(u*2.48)];
}

export function drawRally(c,t,reverse) {
  if(reverse)c.scale(-1,1);
  const ink='#0e1d3d', accent=reverse?'#ff4561':'#295bff', light=reverse?'#ffbd86':'#69eeff';
  const global=c.globalAlpha;
  function path(points,stroke,w=1,fill) {
    c.beginPath();
    for(const [x,y] of points)c.lineTo(x,y);
    if(fill){ c.fillStyle=fill; c.fill(); }
    if(stroke){ c.lineWidth=w; c.strokeStyle=stroke; c.stroke(); }
  }
  function disc(x,y,r,fill) {
    c.beginPath(); c.arc(x,y,r,0,tau); c.fillStyle=fill; c.fill();
  }
  function shadow(x,width,opacity) {
    c.save();
    c.translate(x,166); c.scale(width,13);
    const g=c.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,'#183a6c'); g.addColorStop(1,'#183a6c00');
    c.globalAlpha*=opacity;
    disc(0,0,1,g);
    c.restore();
  }
  const pose=swing(t);
  const bat=(...p)=>project(pose(...p));
  const [bx]=bat(0,-228);
  const [x,y,k]=project(flight(t));
  shadow((bx-116)/2,115,.22*(1-smooth(t,.56,.82)));
  shadow(x,47*k,.12*(1-smooth(t,.56,.82)));

  // Carbon shaft, bevelled butt, diagonal overgrip and ferrule.
  function tube(y1,y2,r,colors) {
    const start=bat(0,y1),end=bat(0,y2);
    const vx=end[0]-start[0], vy=end[1]-start[1];
    const d=r/hypot(vx,vy),dx=-vy*d,dy=vx*d;
    const g=c.createLinearGradient(start[0]-dx,start[1]-dy,start[0]+dx,start[1]+dy);
    colors.forEach((col,i)=>g.addColorStop(i/(colors.length-1),col));
    path([start,end],g,2*r);
  }
  tube(-63,-135,5,[ink,'#6893ba','#22366b',ink]);
  tube(-68,-97,3.7,[ink,light,accent]);
  tube(-61,-73,8,[ink,light,accent,ink]);
  tube(14,-59,11,[ink,'#4c6390','#293b66',ink]);
  for(let i=0;i<8;i++){
    const d=10-i*9;
    path(ring(20,a=>bat(10.8*cos(a),d+3*cos(a),10.8*sin(a))),'#0c183999',1.4);
  }
  tube(16,14,12,[ink,accent,light,accent,ink]);
  tube(-131,-139,8,[ink,light,accent,ink]);

  // String ends share the rim's actual 3D ellipse. Stroke successive projected
  // slices of the frame for a rounded edge even on the edge-on follow-through.
  const rx=74,ry=94;
  for(let i=-9;i<=9;i++){
    const h=i/10,f=Math.sqrt(1-h*h);
    const flex=-11*(1-Math.abs(h))*Math.exp(-((t-hit)**2)/.0008);
    path([bat(rx*h,-228-ry*f),bat(rx*h,-228,flex),bat(rx*h,-228+ry*f)],'#314f8299',1.45);
    path([bat(-rx*f,-228+ry*h),bat(0,-228+ry*h,flex),bat(rx*f,-228+ry*h)],'#314f8285',1.4);
  }
  // Blend the visible bevel through edge-on rather than swapping faces in one frame.
  const front=Math.tanh(6*cos(shaftRoll(t)));
  const rim=(a,z=0)=>bat(rx*cos(a),-228+ry*sin(a),z*front);
  for(const [z,col,w] of [[-5,ink,12],[0,ink,13],[3,accent,10],[5,light,3]]){
    path(ring(72,a=>rim(a,z)),col,w);
  }
  for(const a of [.28,2.56,3.63,5.47]){
    const segment=Array.from({length:10},(_,i)=>rim(a+i*.03,4));
    path(segment,ink,10);
    path(segment,'#6986ac',2);
  }
  for(let i=0;i<48;i++){
    const [gx,gy,s]=rim(i*tau/48,5);
    disc(gx,gy,s*1.3,ink);
  }

  // The cork leads the flight. At contact the feather skirt tumbles around it,
  // then spins about the tangent to the outgoing arc as the shuttle approaches.
  const u=ramp(t,hit,1),v=ramp(t,0,hit);
  const turn=smooth(t,hit,hit+.095);
  const angle=(Math.atan2(294*v,-340)-tau)*(1-turn)+turn*Math.atan2(-151+658*u,121);
  const tilt=.26+.91*turn-1.02*smooth(u,.35,.91);
  const [px,py,pz]=flight(t);
  const feather=(d,r,a)=>{
    const side=r*cos(a),depth=r*sin(a);
    const axial=-d*cos(tilt)-depth*sin(tilt);
    return [px+axial*cos(angle)-side*sin(angle),
      py+axial*sin(angle)+side*cos(angle),pz-d*sin(tilt)+depth*cos(tilt)];
  };
  const tip=(...args)=>project(feather(...args));
  const blades=Array.from({length:16},(_,i)=>i*tau/16+t*6+u*11);
  blades.sort((a,b)=>sin(a)-sin(b));
  for(const a of blades) {
    const root=tip(21,13,a),end=tip(73,31,a);
    const featherColor=c.createLinearGradient(root[0],root[1],end[0],end[1]);
    featherColor.addColorStop(0,'#a7b8cf');
    featherColor.addColorStop(.68,sin(a)<0?'#c6d7ed':'#f5f8ff');
    featherColor.addColorStop(1,'#fff');
    path([tip(21,13,a),tip(47,23,a-.19),tip(68,30,a-.21),tip(73,31,a),
      tip(70,31,a+.21),tip(46,22,a+.19),tip(21,13,a)],'#829bbc',.55*k,featherColor);
    path([tip(6,10,a),tip(67,29,a)],'#95abca',.8*k);
    for(let d=42;d<65;d+=4) for(const side of [-1,1])
      path([tip(d,d*.35+6,a),tip(d+4,d*.35+7,a+.17*side)],'#718ab54d',.38*k);
  }
  for(const d of [20,26]) path(ring(32,a=>tip(d,d*.35+6,a)),'#eaf4ff',2*k);
  const r=14*k;
  const cork=c.createRadialGradient(x-r*.39,y-r*.5,0,x,y,r);
  cork.addColorStop(0,'#fff'); cork.addColorStop(.64,'#fff4d9'); cork.addColorStop(1,'#b69873');
  path([tip(11,0,0),tip(8,0,0)],ink,29*k);
  path([tip(9,0,0),tip(6,0,0)],accent,28*k);
  disc(x,y,r,cork);
  c.globalAlpha=global*.16;
  for(let i=1;i<110;i++){
    const d=r*Math.sqrt(i/111);
    disc(x+d*cos(i*2.4),y+d*sin(i*2.4),k*.38,i%3?'#74523a':'#fff');
  }
  c.globalAlpha=global;
}
