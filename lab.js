// The reader uses illustrative activity only. It never contacts the lab.
export const routes = [
  {label:'Trace an alert', state:'Review', tone:'review', nodes:['Endpoints','Wazuh','Alert index'],
    steps:['Windows records repeated sign-in failures','Wazuh matches a detection rule','Alert indexed for review'],
    result:'This simulated sign-in alert would wait for my review. I keep searchable alerts for 30 days and archive raw events separately.'},
  {label:'Remote access', state:'Allowed', tone:'allow', nodes:['Laptop','Twingate','Lab VM'],
    steps:['Laptop requests a practice app','Twingate checks access to that service','The app responds'],
    result:'I opened each practice app through Twingate. I granted access to individual services rather than the whole lab network.'},
  {label:'Wi-Fi alone', state:'Blocked', tone:'deny', nodes:['Laptop','Home Wi-Fi','Lab VM'],
    steps:['Twingate disconnected','Laptop tries the direct Wi-Fi route','Neither practice app responds'],
    result:'I repeated the check with Twingate off. From this laptop, Wi-Fi alone could reach neither app. The two tests used the same device.'}
];

export function traceLab(map,node) {
  const parts = [...map.querySelectorAll('.paths button')];
  const inspector = map.querySelector('.explanation');
  inspector.className='soc-detail';
  inspector.setAttribute('aria-live','polite');
  const head=node('div','soc-head');
  head.append(node('strong','','SOC console'),node('span','','Simulation'));
  const controls=node('div','soc-tabs');
  controls.setAttribute('role','group');
  controls.setAttribute('aria-label','Replay a lab test');
  const stage=node('div','soc-stage');
  const log=node('div','soc-log');
  const title=node('div','soc-title');
  const status=node('span');
  title.append(node('strong','','Event trace'),status);
  const rows=node('ol');
  const result=node('p');
  result.setAttribute('aria-live','polite');
  log.append(title,rows,result);
  map.classList.add('soc-panel');
  map.replaceChildren(head,controls,stage,inspector,log);

  // Reuse the reader's icon buttons and descriptions, except for the Wi-Fi hop.
  const wifi=node('button');
  const signal=document.createElementNS('http://www.w3.org/2000/svg','svg');
  signal.setAttribute('viewBox','0 0 24 24');
  signal.setAttribute('aria-hidden','true');
  const arcs=document.createElementNS(signal.namespaceURI,'path');
  arcs.setAttribute('d','M2 8Q12 -1 22 8M5 12Q12 5 19 12M8.5 16Q12 12.5 15.5 16M12 20h.1');
  arcs.setAttribute('fill','none');
  arcs.setAttribute('stroke','currentColor');
  arcs.setAttribute('stroke-linecap','round');
  signal.append(arcs);
  wifi.append(signal);
  const groups=[parts.slice(3),parts.slice(0,3),[parts[0],wifi,parts[2]]];
  function select(button) {
    for (const item of [...parts,wifi]) item.setAttribute('aria-pressed',String(item===button));
    inspector.hidden=!button;
    if (button===wifi) inspector.replaceChildren(node('strong','','Testing direct access'),
      node('p','','I disconnected Twingate before repeating the test. Otherwise, a successful connection could have used either route.'));
  }
  for (const item of [...parts,wifi]) {
    item.type='button';
    item.addEventListener('click',()=>select(item));
  }
  function replay(route,index) {
    select(null);
    [...controls.children].forEach((btn,i)=>btn.setAttribute('aria-pressed',String(index===i)));
    map.dataset.trace=route.tone;
    const hops=groups[index];
    stage.replaceChildren();
    rows.replaceChildren();
    status.textContent=route.state;
    result.textContent=route.result;
    route.steps.forEach((text,i)=>{
      const part=hops[i];
      const circle=node('span','soc-icon');
      circle.append(part.querySelector('svg'));
      part.replaceChildren(circle,node('span','',route.nodes[i]));
      if (i) stage.append(node('span','soc-wire'));
      stage.append(part);
      const row=node('li');
      row.append(node('span','','0'+(i+1)),node('span','',text));
      rows.append(row);
    });
  }
  routes.forEach((route,i)=>{
    const button=node('button','',route.label);
    button.type='button';
    button.onclick=()=>replay(route,i);
    controls.append(button);
  });
  replay(routes[0],0);
}

export const incident = [
  {time:'09:14',source:'Identity log',fact:'Six failed sign-ins for the same account in two minutes.',question:'What would you check first?',
    options:['Close it as a typo','Look for a successful sign-in','Declare an account takeover'],answer:1,
    why:'Failed attempts alone leave several possibilities open. A successful sign-in would change the urgency.'},
  {time:'09:16',source:'Session log',fact:'A sign-in succeeds on a device the account has never used.',question:'Which check adds independent evidence?',
    options:['Contact the owner through a trusted channel','Count the failed attempts again','Assume the new device is malicious'],answer:0,
    why:'A new device could be legitimate. Checking with the account owner helps distinguish a routine change from unauthorised activity.'},
  {time:'09:19',source:'Verified call',fact:'The owner says they did not sign in and still have their usual device.',question:'What belongs in your handover?',
    options:['A guess about who did it','Only the failed attempts','The timeline, the owner’s reply and a request to investigate'],answer:2,
    why:'Escalate the suspected compromise with the evidence and times. The identity of the person who signed in is still unknown.'}
];

export function investigate(root,node) {
  root.append(node('p','','A fictional sign-in alert. Review three pieces of evidence and make the call.'));
  const box=node('div','incident');
  root.append(box);
  let score=0;
  function show(i) {
    const item=incident[i];
    box.replaceChildren();
    const heading=node('h4');
    heading.tabIndex=-1;
    if (!item) {
      const replay=node('button','incident-next','Try again');
      replay.onclick=()=>{score=0;show(0);box.querySelector('h4').focus({preventScroll:true});};
      heading.textContent=score+' of 3 decisions matched the review';
      box.append(node('small','','Handover'),heading,
        node('p','','A new device signed in after repeated failures. The owner denied the activity. Escalate for review and preserve the session records.'), replay);
      heading.focus({preventScroll:true});
      return;
    }
    const feed=node('ol','event-log');
    for (const record of incident.slice(0,i+1)) {
      const li=node('li');
      li.append(node('time','',record.time),node('span','',record.fact));
      feed.append(li);
    }
    heading.textContent=item.question;
    const answers=node('div','decisions');
    const feedback=node('div','finding');
    feedback.setAttribute('role','status');
    box.append(node('small','',item.source+'  ·  '+(i+1)+' / 3'),feed,heading,answers,feedback);
    item.options.forEach((text,index)=>{
      const button=node('button','',text);
      button.onclick=()=>{
        const right=index===item.answer;
        if (right) score++;
        for (const choice of answers.children) choice.disabled=true;
        answers.children[item.answer].classList.add('recommended');
        button.setAttribute('aria-pressed','true');
        const next=node('button','incident-next',i===incident.length-1?'See handover':'Next record →');
        next.onclick=()=>show(i+1);
        feedback.append(node('strong','',right?'Good call.':'Review the highlighted choice.'),node('p','',item.why));
        box.append(next);
        next.focus({preventScroll:true});
      };
      answers.append(button);
    });
    if (i) heading.focus({preventScroll:true});
  }
  show(0);
}
