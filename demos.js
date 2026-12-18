// Standalone walkthroughs using invented examples. No cloud or AI calls.
const tasks = [
  {title:'Confirm a delivery',value:120,due:'In 1 hour',urgency:1,
    source:'Could you confirm by 10 am whether our $120 order can arrive on Friday?',
    reply:'I’ll check the schedule and confirm by 10 am whether Friday works.',
    reason:'The first deadline is for a reply. Friday is still tentative.'},
  {title:'Follow up on payment',value:300,due:'Overdue',urgency:2,
    source:'We paid $500 towards the $800 invoice. The balance was due yesterday.',
    reply:'Thanks for the $500 payment. When can we expect the remaining $300?',
    reason:'The invoice is already overdue. Only $300 is outstanding.'},
  {title:'Send a proposal',value:1200,due:'Tomorrow',urgency:3,
    source:'Please send the proposal for the $1,200 package by tomorrow.',
    reply:'I’ll send the proposal for the $1,200 package by tomorrow.',
    reason:'The largest opportunity has the most time left. It’s still a potential sale.'}
];
const modes=['Overdue','Upcoming','Value'];

function pressable(node,label,action){
  const button=node('button','',label);
  button.type='button';
  button.onclick=action;
  return button;
}
function group(node,name,cls){
  const box=node('div',cls);
  box.setAttribute('role','group');
  box.setAttribute('aria-label',name);
  return box;
}
function radar(root,node){
  root.append(node('h3','','What would you tackle first?'),
    node('p','','It’s 9 am. Change the priority, then pick an action to compare a fictional client message with a sample reply.'));
  const panel=node('div','demo-radar');
  const controls=group(node,'Rank tasks by','demo-switches');
  const queue=group(node,'Ranked tasks','demo-queue');
  const review=node('div','demo-review');
  review.setAttribute('aria-live','polite');
  review.setAttribute('aria-atomic','true');
  function select(index){
    [...queue.children].forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
    const task=ranked[index];
    const incoming=node('div','demo-incoming'), outgoing=node('div','demo-outgoing');
    incoming.append(node('small','','Client message'),node('p','',task.source));
    outgoing.append(node('small','','Draft reply'),node('p','',task.reply));
    review.replaceChildren(node('p','sr-only','Selected '+task.title),incoming,outgoing,node('p','demo-note',task.reason));
  }
  let ranked;
  function rank(mode){
    [...controls.children].forEach((button,i)=>button.setAttribute('aria-pressed',String(i===mode)));
    // One view handles overdue balances first. Another looks ahead.
    ranked=[...tasks].sort((a,b)=>{
      if(mode===2)return b.value-a.value;
      if(!mode && a.due!==b.due){
        if(a.due==='Overdue')return -1;
        if(b.due==='Overdue')return 1;
      }
      if(mode===1)return (a.due==='Overdue'?4:a.urgency)-(b.due==='Overdue'?4:b.urgency);
      return a.urgency-b.urgency;
    });
    queue.replaceChildren(...ranked.map((task,i)=>{
      const row=pressable(node,'',()=>select(i));
      const copy=node('span');
      copy.append(node('strong','',task.title),node('small','',task.due+' · $'+task.value.toLocaleString('en-US')));
      row.append(node('span','demo-number','0'+(i+1)),copy,node('span','demo-arrow','→'));
      return row;
    }));
    select(0);
  }
  modes.forEach((name,i)=>controls.append(pressable(node,name,()=>rank(i))));
  panel.append(controls,queue,review);
  root.append(panel);
  rank(0);
}

function aws(root,node){
  root.append(node('h3','','Can the app keep up?'),
    node('p','','Simulate a traffic spike or take one server offline. Try Auto Scaling to see how added capacity changes the result.'));
  const panel=node('div','demo-aws');
  const controls=group(node,'Simulation settings','demo-switches');
  const state=[false,false,false];
  const display=node('div','demo-display');
  const metrics=node('div','demo-metrics');
  const route=node('div','demo-balancer','Load balancer');
  const hosts=node('div','demo-hosts');
  const answer=node('p','demo-answer');
  answer.setAttribute('role','status');
  const caption=node('p','demo-assumptions','Illustration only. Each server handles up to 100 requests per second. Scaling shows the result after new servers become healthy. Actual EC2 startup takes time.');
  display.append(metrics,route,hosts);
  panel.append(controls,display,answer,caption);
  root.append(panel);
  function metric(label,value){
    const box=node('div');
    box.append(node('small','',label),node('strong','',String(value)));
    return box;
  }
  function render(){
    const [surge,failure,scale]=state;
    [...controls.children].forEach((button,i)=>button.setAttribute('aria-pressed',String(state[i])));
    const demand=surge?270:120;
    const baseline=failure?1:2;
    const count=scale?Math.max(baseline,Math.ceil(demand/100)):baseline;
    const served=Math.min(demand,count*100);
    const shortfall=demand-served;
    const perHost=served/count;
    metrics.replaceChildren(metric('Requests/s',demand),metric('Capacity/s',count*100),metric('Excess/s',shortfall));
    panel.dataset.status=shortfall?'busy':'ready';
    const instances=[];
    for(let i=0;i<count+Number(failure);i++){
      const offline=i===1&&failure;
      const host=node('div','demo-host');
      if(offline)host.classList.add('offline');
      const bar=node('meter');
      bar.max=100;
      bar.value=offline?0:perHost;
      bar.setAttribute('aria-label','Server '+(i+1)+' utilisation');
      host.append(node('small','','EC2 · 0'+(i+1)),bar,node('strong','',offline?'Offline':perHost+'%'));
      instances.push(host);
    }
    hosts.replaceChildren(...instances);
    const added=count-baseline;
    let note='Two healthy servers split the traffic evenly. Try taking one offline.';
    if(shortfall) note='Demand exceeds capacity by '+shortfall+' requests per second. The load balancer can redistribute requests, but only healthy servers can serve them.';
    else if(added) note='Adding '+added+(added===1?' healthy server':' healthy servers')+' restores enough capacity. Each of the '+count+' healthy servers now handles '+perHost+' requests per second.';
    else if(scale) note='The two original servers can handle the traffic. No extra capacity is needed in this model.';
    answer.textContent=note;
  }
  ['Traffic surge','Server failure','Auto Scaling'].forEach((name,i)=>{
    controls.append(pressable(node,name,()=>{state[i]=!state[i];render();}));
  });
  render();
}

export function renderDemo(root,entry,node){
  if(entry.id==='revenue-radar')radar(root,node);
  else if(entry.id==='aws')aws(root,node);
  else return false;
  root.hidden=false;
  return true;
}
