// Search stays in the browser. Only explicitly bookmarked public IDs are saved.
const normal = s => (s || '').normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'').replace(/[-–‑]/g,' ');
export function matches(entries,query) {
  const words=normal(query).trim().split(/\s+/).filter(Boolean);
  const found=[];
  for(const item of entries) {
    if(!item.published) continue;
    const title=normal(item.title);
    const tags=normal([...item.tags,item.category,item.category+'s',item.date].join(' '));
    const body=normal([item.summary,item.description,item.takeaway,item.notes,item.slideTitles,item.process,item.checks].join(' '));
    const scores=words.map(w=>title.includes(w)?8:tags.includes(w)?5:body.includes(w)?1:0);
    if(scores.includes(0)) continue;
    const remaining=words.filter(w=>!title.includes(w)&&!tags.includes(w));
    const chapter=remaining.length ?
      item.notes.split(/^##[ \t]+/m).slice(1).findIndex(section=>remaining.every(w=>normal(section).includes(w))) : -1;
    const heading=chapter<0?'':item.notes.split(/^##[ \t]+/m)[chapter+1].split('\n')[0].trim();
    found.push({item,chapter,heading,score:scores.reduce((a,b)=>a+b,0)});
  }
  return found.sort((a,b)=>b.score-a.score);
}

export function discovery(entries,node,icon,visit,asset) {
  const button=(name,cls='')=>{
    const b=node('button',cls,name);
    b.type='button';
    return b;
  };
  const key='portfolio-reading-list:'+location.pathname.replace(/index\.html$/,'');
  const saved=new Set();
  let persistent=true;
  try {
    const ids=JSON.parse(localStorage.getItem(key)||'[]');
    for(const e of entries) if(e.published && Array.isArray(ids) && ids.includes(e.id)) saved.add(e.id);
  } catch { persistent=false; }
  const recent=[];
  const trigger=button('','find-open');
  trigger.append(icon('search-icon'),node('span','','Search'));
  trigger.setAttribute('aria-label','Search portfolio');
  trigger.title='Search portfolio (/)';
  trigger.setAttribute('aria-haspopup','dialog');
  trigger.setAttribute('aria-keyshortcuts','Control+k Meta+k /');
  document.querySelector('.header-actions').prepend(trigger);
  const dialog=node('dialog','finder');
  dialog.setAttribute('aria-label','Search portfolio');
  const bar=node('div','find-bar');
  const input=node('input');
  input.type='search';
  input.placeholder='Search portfolio';
  input.setAttribute('aria-label','Search projects, skills and highlights');
  input.autocomplete='off';
  input.maxLength=100;
  input.autofocus=true;
  const close=button('','find-close');
  close.setAttribute('aria-label','Close search');
  close.append(icon('close'));
  close.onclick=()=>dialog.close();
  bar.append(icon('search-icon'),input,close);
  const filters=node('div','find-filters');
  const all=button('Explore');
  const savedOnly=button('');
  const count=node('span','find-count');
  count.setAttribute('role','status');
  filters.append(all,savedOnly,count);
  const results=node('div','find-results');
  const footer=node('div','find-footer');
  dialog.append(bar,filters,results,footer);
  document.body.append(dialog);
  let only=false;
  function updateCount(){
    savedOnly.textContent='Saved ('+saved.size+')';
    footer.textContent=persistent?'Bookmarks stay in this browser.':'Bookmarks stay in this tab until you refresh.';
  }
  function bookmark(entry,full=false){
    const b=button('','bookmark');
    const update=()=>{
      const on=saved.has(entry.id);
      b.setAttribute('aria-pressed',String(on));
      b.setAttribute('aria-label',(on?'Remove bookmark for ':'Bookmark ')+entry.title);
      b.replaceChildren(icon('bookmark-icon'));
      if(full) b.append(on?'Saved':'Save');
    };
    update();
    b.onclick=()=>{
      if(saved.has(entry.id)) saved.delete(entry.id);
      else saved.add(entry.id);
      try { localStorage.setItem(key,JSON.stringify([...saved])); } catch { persistent=false; }
      update();
      updateCount();
      if(dialog.open && only){render();savedOnly.focus();}
    };
    return b;
  }
  function render(){
    const query=input.value.trim();
    const items=matches(only?entries.filter(e=>saved.has(e.id)):entries,query);
    all.setAttribute('aria-pressed',String(!only));
    savedOnly.setAttribute('aria-pressed',String(only));
    updateCount();
    results.replaceChildren();
    let total=items.length;
    if(!only && query.length>=2){
      const shortcuts=[
        ['My timeline','.timeline-link','journey'],
        ['Recruiter overview','.overview-open','recruiter overview'],
        ['Resume','.resume-link','cv résumé'],
        ['About me','#main-nav a[href="#about"]','skills'],
        ['Contact','#main-nav a[href="#contact"]','email get in touch']
      ];
      for(const [name,selector,alias] of shortcuts){
        const target=document.querySelector(selector);
        if(!target || target.hidden || !normal(name+' '+alias).includes(normal(query))) continue;
        const jump=button('','find-item find-shortcut');
        jump.append(node('strong','',name),icon('arrow'));
        jump.onclick=()=>{dialog.close();target.click();};
        results.append(jump);
        total++;
      }
    }
    count.textContent=total+(total===1?' result':' results');
    const showRecent=!only && !query && recent.length>0;
    if(showRecent) {
      const section=node('div','find-recent');
      const clear=button('Clear');
      clear.setAttribute('aria-label','Clear recently viewed');
      clear.onclick=()=>{recent.length=0;render();input.focus();};
      section.append(node('strong','','Recently viewed'),clear);
      results.append(section);
      const rank=entry=>recent.includes(entry.item.id)?recent.indexOf(entry.item.id):recent.length;
      items.sort((a,b)=>rank(a)-rank(b));
    } else if(!only && !query) {
      const chips=node('div','find-chips');
      for(const term of ['Cloud','Python','Wazuh','Events']){
        if(!matches(entries,term).length) continue;
        const chip=button(term);
        chip.onclick=()=>{input.value=term;render();input.focus();};
        chips.append(chip);
      }
      results.append(chips);
    }
    if(!total) {
      const empty=node('div','find-empty');
      empty.append(node('strong','',only&&!saved.size?'Your reading list is empty':'No matches found'),
        node('p','',only&&!saved.size?'Choose Explore and tap the bookmark beside a story.':'Try another skill, project or year.'));
      results.append(empty);
    }
    for(const {item,chapter,heading:label} of items){
      if(showRecent && items[recent.length]?.item===item) results.append(node('strong','find-recent','More to explore'));
      const line=node('div','find-result');
      const open=button('','find-item');
      const source=asset(item.images[0]||'');
      const cover=node('span','find-cover');
      if(source){
        const img=node('img');
        img.alt=''; img.src=source;
        cover.append(img);
      }else cover.append(icon('work-icon'));
      const text=node('span');
      text.append(node('strong','',item.title),node('small','',label?'Jump to “'+label+'”':[item.category,item.date].filter(Boolean).join(' · ')));
      open.append(cover,text);
      open.onclick=()=>{
        dialog.close();
        visit(item);
        if(chapter>=0){
          const target=document.querySelectorAll('.detail .chapters h3')[chapter];
          if(target){
            target.focus({preventScroll:true});
            target.scrollIntoView({block:'start',behavior:'instant'});
          }
        }
      };
      line.append(open,bookmark(item));
      results.append(line);
    }
    results.scrollTop=0;
  }
  all.onclick=()=>{only=false;input.value='';render();};
  savedOnly.onclick=()=>{only=true;input.value='';render();};
  input.oninput=render;
  const launch=()=>{
    if(document.querySelector('dialog[open]')) return;
    only=false;input.value='';render();dialog.showModal();input.focus();
  };
  trigger.onclick=launch;
  document.addEventListener('keydown',e=>{
    if(e.isComposing || e.altKey || e.defaultPrevented || e.target.closest('input,textarea,select,[contenteditable],dialog') || document.querySelector('dialog[open]'))return;
    if((e.key==='/'&&!e.ctrlKey&&!e.metaKey)||((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k')){
      e.preventDefault(); launch();
    }
  });
  dialog.onkeydown=e=>{
    if(e.isComposing)return;
    const buttons=[...results.querySelectorAll('.find-item')];
    if(e.key==='Enter'&&e.target===input){e.preventDefault();buttons[0]?.click();}
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();
      const index=buttons.indexOf(e.target)+(e.key==='ArrowDown'?1:-1);
      (index<0?input:buttons[Math.min(index,buttons.length-1)])?.focus();
    }
  };
  return (entry,links)=>{
    if(entry.published){
      const index=recent.indexOf(entry.id);
      if(index!==-1) recent.splice(index,1);
      recent.unshift(entry.id);
      recent.length=Math.min(3,recent.length);
    }
    const copy=button('Copy link','copy-entry');
    copy.onclick=async()=>{
      try {await navigator.clipboard.writeText(location.href);copy.textContent='Link copied';}
      catch {
        const field=node('input','manual-link');
        field.readOnly=true;field.value=location.href;field.setAttribute('aria-label','Copy this link');
        copy.replaceWith(field);field.select();
      }
    };
    links.append(bookmark(entry,true),copy);
  };
}
