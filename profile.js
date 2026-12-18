import {linkUrl} from './content.js';

const $ = selector => document.querySelector(selector);
function el(tag, cls = '', text = '') {
  const item = document.createElement(tag);
  item.className = cls;
  item.textContent = text;
  return item;
}
function action(text, cls) {
  const button = el('button', cls, text);
  button.type = 'button';
  return button;
}
function entryLink(item, cls = '', text = item.title) {
  const link = el('a', cls, text);
  link.href = '#work/' + encodeURIComponent(item.id);
  // Existing work cards record the reader's place for Back and Close.
  link.addEventListener('click',event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
    link.closest('dialog')?.close();
    const card = $('.work-card[data-entry-id="' + CSS.escape(item.id) + '"] .card-open');
    if (!card) return; // A filter may have hidden this entry. Its URL still works.
    event.preventDefault();
    card.click();
  });
  return link;
}
const lines = text => (text || '').split('\n').map(row => row.split('|').map(s => s.trim()));

// Specific observations only appear alongside their source material.
function evidenceFor(entry) {
  const notes = entry.notes || '';
  if (entry.id === 'homelab' && notes.includes('Neither app was reachable') && notes.includes('It was gone.')) {
    return [
      ['Home Wi-Fi alone', 'Neither practice app opened'],
      ['Through Twingate', 'Both apps opened'],
      ['After restoring a snapshot', 'The test file was gone']
    ];
  }
  if (entry.id === 'lta') {
    const rows = [];
    if (notes.includes('one authorised project account') && notes.includes('second diagram'))
      rows.push(['AWS architecture', 'Python collector tested in a sample environment and one authorised project account']);
    if (notes.includes('All eight checks I defined for the exercise passed'))
      rows.push(['Azure VM recovery', '8 of 8 checks passed across subscriptions']);
    if (notes.includes('monthly AWS security review') && notes.includes('three phases of work'))
      rows.push(['Monthly AWS review', 'Proposed three phases of remediation based on risk and effort']);
    return rows;
  }
  if (entry.id === 'revenue-radar' && notes.includes('offline benchmark') && notes.includes('four-stage Python backend')) {
    return [
      ['My contribution', 'Python backend with FastAPI and Pydantic'],
      ['Processing steps', 'Validate → extract → rank → draft'],
      ['Accuracy check', 'Compared replies with the original messages']
    ];
  }
  return [];
}

function featureWork(entries) {
  const grid = $('.work-grid');
  const featured = entries.slice(0,3).map(item=>item.id);
  function decorate() {
    const cards = [...grid.children];
    // Filtering or changing the published order must not reorder keyboard focus.
    grid.classList.toggle('curated', cards.length===1 || (featured.length===3 && featured.every((id,i) => cards[i]?.dataset.entryId === id)));
  }
  decorate();
  new MutationObserver(decorate).observe(grid,{childList:true});

  const record = el('section','project-record');
  record.hidden = true;
  record.setAttribute('aria-label','Project evidence');
  $('.project-notes').before(record);
  function showRecord() {
    const entry = entries.find(e => '#work/' + encodeURIComponent(e.id) === location.hash);
    const rows = entry ? evidenceFor(entry) : [];
    record.replaceChildren();
    record.hidden = !rows.length;
    if (!rows.length) return;
    const table = el('dl');
    for (const [label,result] of rows) table.append(el('dt','',label),el('dd','',result));
    record.append(el('h3','',entry.id === 'homelab' ? 'What the tests showed' : 'Build notes'), table);
  }
  new MutationObserver(showRecord).observe($('#detail-title'),{childList:true});
  showRecord();
}

function snapshot(profile,work) {
  const trigger = action('Recruiter overview ↗','overview-open');
  trigger.setAttribute('aria-haspopup','dialog');
  $('.hero .socials').append(trigger);
  const dialog = el('dialog','overview-dialog');
  dialog.setAttribute('aria-labelledby','overview-title');
  const close = action('Close ×','overview-close');
  const name = el('h2','',profile.name);
  name.id = 'overview-title';
  dialog.append(close,el('p','overview-label','Recruiter overview'),name,
    el('p','',[profile.headline,profile.location].filter(Boolean).join(' · ')));
  const school = profile.education?.split('\n').slice(0,2).join(' · ');
  if (school) dialog.append(el('p','overview-school',school));
  const links = el('div','overview-links');
  for (const selector of ['.resume-link:not([hidden])','.contact .email-link[href]','.contact .socials a']) {
    for (const link of document.querySelectorAll(selector)) {
      const clone = link.cloneNode(false);
      clone.className = '';
      clone.textContent = link.getAttribute('aria-label') || link.textContent || 'Résumé';
      links.append(clone);
    }
  }
  dialog.append(links);
  for (const item of work.slice(0,3)) {
    const link = entryLink(item,'overview-work','');
    const rows = evidenceFor(item);
    const result = rows.length ? rows[0][0] + ' · ' + rows[0][1] : item.summary;
    link.append(el('strong','',item.title+' ↗'),el('span','',result),el('small','',item.tags.join(' · ')));
    dialog.append(link);
  }
  document.body.append(dialog);
  trigger.onclick = () => { dialog.showModal(); dialog.scrollTop = 0; };
  close.onclick = () => dialog.close();
  dialog.onclick = event => {
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
  };
}

function labPreview(profile) {
  if (!/log/i.test(profile.exploring) || !/storage/i.test(profile.exploring)) return;
  const panel = el('details','log-estimate');
  panel.append(el('summary','','Try the storage calculator'));
  const label = el('label','','Daily log volume');
  const input = el('input');
  input.type = 'range';
  input.min = '100';
  input.max = '2000';
  input.step = '100';
  input.value = '500';
  const out = el('output');
  function update() {
    input.setAttribute('aria-valuetext',input.value + ' MB per day');
    out.textContent = input.value + ' MB/day × 30 days = ' + Number(input.value)*.03 + ' GB';
  }
  input.oninput = update;
  update();
  label.append(input);
  panel.append(label,out,el('small','','Example volumes for raw logs before compression. Move the slider to estimate a month of storage.'));
  $('.now').append(panel);
}

function exploreSkills(entries) {
  const skills = $('.skills');
  const matches = el('div','skill-matches');
  matches.setAttribute('aria-live','polite');
  matches.id = 'skill-matches';
  const buttons = [];
  for (const tag of skills.children) {
    const term = tag.textContent;
    const escaped = term.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&');
    const match = new RegExp('(?:^|[^a-z0-9])'+escaped+'(?=$|[^a-z0-9])','i');
    const relevant = entries.filter(e => match.test([e.title,e.summary,e.description,e.notes,...e.tags].join(' ')));
    if (!relevant.length) continue;
    const button = action(term);
    buttons.push(button);
    button.setAttribute('aria-pressed','false');
    button.setAttribute('aria-controls',matches.id);
    tag.replaceChildren(button);
    button.onclick = () => {
      const show = button.getAttribute('aria-pressed') !== 'true';
      buttons.forEach(b => b.setAttribute('aria-pressed',String(show && b===button)));
      matches.replaceChildren();
      if (show) {
        matches.append(el('strong','',term+' in my portfolio'));
        for (const item of relevant) matches.append(entryLink(item,'',item.title+' ↗'));
      }
    };
  }
  if (!buttons.length) return;
  skills.before(el('h3','skill-heading','Explore my skills'),el('p','skill-help','Select a blue skill to see where I used it.'));
  skills.after(matches);
}

function endorsements(profile, entries) {
  const about = $('#about .section-content');
  const badges = el('div','profile-badges');
  const seen = new Set();
  function badge(link,title,issuer,label) {
    if (!title || !issuer || seen.has(title.toLowerCase())) return;
    seen.add(title.toLowerCase());
    const seal = el('span','profile-seal','✦');
    seal.setAttribute('aria-hidden','true');
    link.append(seal,el('strong','',title),el('small','',issuer),el('span','badge-action',label+' ↗'));
    badges.append(link);
  }
  for (const [name,issuer,url] of lines(profile.credentials)) {
    const href = linkUrl(url);
    if (!href) continue;
    const a = el('a');
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    badge(a,name,issuer,'Verify');
  }
  for (const item of entries.filter(e => e.tags.includes('Training badge'))) {
    badge(entryLink(item,'',''),item.title,[item.date,'Training badge'].filter(Boolean).join(' · '),'Read more');
  }
  if (badges.childElementCount) about.append(el('h3','','Badges & credentials'),badges);
  const quotes = el('div','profile-quotes');
  for (const [quote,author,role] of lines(profile.testimonials)) {
    if (!quote || !author) continue;
    const figure = el('figure');
    figure.append(el('blockquote','','“'+quote+'”'),el('figcaption','',[author,role].filter(Boolean).join(' · ')));
    quotes.append(figure);
  }
  if (quotes.childElementCount) about.append(el('h3','','Recommendations'),quotes);
}

export function enhanceProfile({profile,entries}) {
  const published = entries.filter(e => e.published === true);
  const work = published.filter(e => ['Internship','Project','Hackathon'].includes(e.category));
  featureWork(work);

  snapshot(profile,work);
  labPreview(profile);
  exploreSkills(published);
  endorsements(profile,published);
}
