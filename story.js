import { traceLab, investigate } from './lab.js';
import { renderDemo } from './demos.js';
import { drawRally } from './rally.js';
// Trim two seconds from the original reading estimate, with a short minimum.
export function slideDuration(text) {
  const words = text.match(/\S+/gu)?.length || 0;
  return Math.max(1500, Math.min(13000, words * 240 - 1100));
}

// A swipe must start and finish at the same boundary of the project.
export function projectSwipe(start, end, atTop, atBottom) {
  const dx = start.x - end.clientX;
  const dy = start.y - end.clientY;
  if (Math.abs(dy) <= Math.max(44, Math.abs(dx)*1.4)) return 0;
  if (dy < 0) return start.top && atTop ? -1 : 0;
  return start.bottom && atBottom ? 1 : 0;
}

// A native scroll-snap track also works without animation support.
export function storyReader(detail, node, icon) {
  const find = selector => detail.querySelector(selector);
  const story = find('.story');
  const track = find('.slides');
  const dots = find('.slide-dots');
  const controls = find('.slide-controls');
  const status = find('.slide-status');
  const play = find('.slide-play');
  const progress = find('progress');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let active = -1, playing = false, timer, frame, fill;
  let auto = !reduced.matches, fade, nextAction, previousAction, gesture;
  let preparedCover;
  const body = find('.detail-body');
  const more = find('.next-story');
  const slides = track.children;

  function buttonIcon(selector, name) {
    find(selector).replaceChildren(icon(name));
  }
  buttonIcon('.slide-prev', 'prev');
  buttonIcon('.slide-next', 'next');

  function stop() {
    playing = false;
    clearTimeout(timer);
    fill?.cancel();
    story.classList.remove('playing');
    play.setAttribute('aria-label', 'Play slideshow');
    status.setAttribute('aria-live', 'polite');
    buttonIcon('.slide-play', 'play');
  }

  function pause() {
    auto = false;
    stop();
  }

  function go(index) {
    if (!slides.length) return;
    const target = slides[(index + slides.length) % slides.length];
    // Don't play every intermediate slide while looping back to the first.
    const jump = Math.abs(active - Array.prototype.indexOf.call(slides, target)) > 1;
    track.scrollTo({ left: target.offsetLeft - slides[0].offsetLeft, behavior: reduced.matches || jump ? 'instant' : 'smooth' });
  }

  function frameStory() {
    const top = find('.reader-bar').getBoundingClientRect().bottom + 12;
    const rect = story.getBoundingClientRect();
    const room = detail.clientHeight - top;
    // If the controls were reached from below, bring the caption back into view.
    if (rect.height <= room && (rect.top < top || rect.bottom > detail.clientHeight)) {
      detail.scrollBy({ top: rect.top - top - (room - rect.height) / 2,
        behavior: reduced.matches ? 'instant' : 'smooth' });
    }
  }

  function step(direction) {
    pause();
    frameStory();
    go(active + direction);
  }

  function schedule() {
    clearTimeout(timer);
    fill?.cancel();
    if (!playing || !slides[active]) return;
    const text = Array.from(slides[active].querySelectorAll('h3,p,li > span:last-child,.slide-art'), el => el.textContent).join(' ');
    const duration = slideDuration(text);
    fill = dots.children[active].firstChild.animate(
      [{ backgroundPosition: 'right' }, { backgroundPosition: 'left' }],
      { duration, fill: 'forwards' }
    );
    timer = setTimeout(() => go(active + 1), duration);
  }

  function start() {
    if (playing || slides.length < 2 || document.hidden) return;
    playing = true;
    play.setAttribute('aria-label', 'Pause slideshow');
    status.setAttribute('aria-live', 'off');
    buttonIcon('.slide-play', 'pause');
    story.classList.add('playing');
    schedule();
  }

  play.addEventListener('click', () => {
    if (playing) return pause();
    auto = true;
    frameStory();
    start();
  });
  find('.slide-prev').addEventListener('click', () => step(-1));
  find('.slide-next').addEventListener('click', () => step(1));
  // A vertical drag across the slideshow is still a reading gesture.
  track.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') pause(); });
  track.addEventListener('wheel', event => {
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) pause();
  }, { passive: true });
  controls.addEventListener('focusin', e => { if (e.target !== play && playing) pause(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else update();
  });
  detail.addEventListener('close', () => {
    stop();
    previousAction = null;
    preparedCover = null;
    nextAction = null;
    if (location.hash !== '#work') cancelTransition();
  });
  detail.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.target.closest('.experience, input, textarea, select, [contenteditable]')) return;
    if (story.hidden || slides.length < 2 || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      step(e.key === 'ArrowRight' ? 1 : -1);
    }
  });

  function select(index) {
    if (active === index || !slides[index]) return;
    active = index;
    for (let i = 0; i < slides.length; i++) {
      slides[i].classList.toggle('current', i === active);
      dots.children[i].setAttribute('aria-pressed', String(i === active));
    }
    const heading = slides[index].querySelector('h3')?.textContent;
    status.textContent = 'Slide ' + (index + 1) + ' of ' + slides.length + (heading ? ', ' + heading : '');
    schedule();
  }

  function cancelTransition() {
    fade?.skipTransition?.();
    fade?.cancel?.();
    fade = null;
    delete document.documentElement.dataset.reel;
  }

  function transition(direction = 1) {
    const action = direction < 0 ? previousAction : nextAction;
    if (fade || !action || !detail.open || document.hidden) return;
    stop();
    gesture = null;
    if (reduced.matches) return action();
    const root = document.documentElement;
    root.dataset.reel = direction < 0 ? 'back' : 'forward';
    let effect;
    if (document.startViewTransition) {
      effect = document.startViewTransition(() => {
        if (fade === effect && detail.open) action();
      });
    } else {
      action();
      effect = body.animate([{transform:'translateY(' + direction * detail.clientHeight + 'px)'}, {transform:'none'}],
        {duration: 360, easing: 'cubic-bezier(.22,.7,.25,1)'});
    }
    fade = effect;
    const release = () => {
      if (fade !== effect) return;
      fade = null;
      delete root.dataset.reel;
      update();
    };
    effect.finished.then(release, release);
  }

  // Only a fresh outward gesture turns the page. Inertia cannot skip a project.
  function edge(direction) {
    return direction < 0 ? detail.scrollTop <= 2 :
      detail.scrollHeight - detail.clientHeight - detail.scrollTop <= 2;
  }
  detail.addEventListener('touchstart', e => {
    const finger = e.touches[0];
    gesture = !fade && detail.classList.contains('reading') && e.touches.length === 1
      ? {x:finger.clientX, y:finger.clientY, top:edge(-1), bottom:edge(1)} : null;
  }, {passive:true});
  detail.addEventListener('touchmove', e => {
    if (!gesture || !e.touches.length) return;
    const dx = Math.abs(gesture.x - e.touches[0].clientX);
    const dy = Math.abs(gesture.y - e.touches[0].clientY);
    if (dx > 10 && dx > dy && track.contains(e.target)) {
      pause();
      gesture = null;
    }
  }, {passive:true});
  detail.addEventListener('touchcancel', () => { gesture = null; });
  detail.addEventListener('touchend', e => {
    if (!gesture) return;
    const start = gesture;
    gesture = null;
    const dir = projectSwipe(start, e.changedTouches[0], edge(-1), edge(1));
    if (dir) transition(dir);
  }, {passive:true});
  let wheelTime = -Infinity, distance = 0;
  detail.addEventListener('wheel', e => {
    if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    const dir = Math.sign(e.deltaY);
    const fresh = e.timeStamp - wheelTime > 150;
    wheelTime = e.timeStamp;
    if (fresh || dir !== Math.sign(distance)) distance = 0;
    if (!detail.classList.contains('reading') || fade || !edge(dir)) return;
    distance += e.deltaY * (e.deltaMode ? 30 : 1);
    if (Math.abs(distance) >= 42) {
      distance = 0;
      transition(dir);
    }
  }, {passive:true});

  function sync() {
    frame = 0;
    if (!detail.open || !detail.classList.contains('reading')) return;
    progress.value = detail.scrollTop / Math.max(1, detail.scrollHeight - detail.clientHeight);
    if (story.hidden) return;
    const gap = slides[1]?.offsetLeft - slides[0]?.offsetLeft;
    if (gap > 0) select(Math.max(0, Math.min(slides.length - 1, Math.round(track.scrollLeft / gap))));
    const bounds = story.getBoundingClientRect();
    const visible = bounds.bottom > 90 && bounds.top < innerHeight && !document.hidden;
    if (playing && !visible) stop();
    if (visible && auto && !fade) start();
  }
  const update = () => { if (!frame) frame = requestAnimationFrame(sync); };
  for (const el of [track, detail]) el.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  reduced.addEventListener('change', () => {
    stop();
    cancelTransition();
    auto = !reduced.matches;
    update();
  });

  function graphic(value, type) {
    const list = node('ol', type);
    const items = value.split(',').map(s => s.trim()).filter(Boolean);
    for (const [i, text] of items.entries()) {
      const row = node('li');
      const marker = node('span', 'marker');
      marker.append(type === 'flow' ? String(i + 1).padStart(2, '0') : icon('check'));
      row.append(marker, node('span', '', text));
      list.append(row);
    }
    return list;
  }

  return function render(entry, images, next, onNext, nextCover, onPrevious) {
    auto = !reduced.matches;
    previousAction = onPrevious;
    const cover = preparedCover;
    preparedCover = null;
    if (nextCover && !navigator.connection?.saveData) {
      preparedCover = new Image();
      preparedCover.fetchPriority = 'low';
      preparedCover.src = nextCover;
      // Never block navigation on the network or on image decoding.
      preparedCover.decode?.().catch(() => {});
    }
    nextAction = entry ? onNext : null;
    stop();
    active = -1;
    track.replaceChildren();
    dots.replaceChildren();
    progress.value = 0;
    detail.classList.toggle('reading', !!entry);
    story.hidden = !entry;
    renderExperience(find('.experience'), entry, node, icon);
    const demo=find('.experience'), jump=find('.try-demo');
    jump.hidden=demo.hidden;
    jump.onclick=()=>{
      demo.tabIndex=-1;
      demo.focus({preventScroll:true});
      demo.scrollIntoView({block:'start'});
    };
    find('.reader-label').textContent = entry?.title || '';
    const end = find('.takeaway');
    end.textContent = entry?.takeaway || '';
    end.hidden = !end.textContent;
    const notes = find('.project-notes');
    notes.hidden = !entry?.notes;
    notes.open = !notes.hidden;
    const chapters = notes.querySelector('.chapters');
    chapters.replaceChildren();
    let section = chapters;
    for (const part of (entry?.notes || '').split(/(^##[ \t]+[^\r\n]+)/m)) {
      if (part.startsWith('##')) {
        section = node('section');
        section.append(node('h3', '', part.slice(2).trim()));
        chapters.append(section);
      } else {
        for (const paragraph of part.trim().split(/\r?\n\s*\r?\n/)) {
          if (paragraph) section.append(node('p', '', paragraph));
        }
      }
    }
    const headings = [...chapters.querySelectorAll('h3')];
    notes.querySelector('summary').hidden = headings.length >= 2;
    if (headings.length >= 2) {
      const picker = node('details','chapter-guide');
      const cover = node('summary');
      const mark = node('span','chapter-book');
      mark.setAttribute('aria-hidden','true');
      const label = node('span');
      const minutes = Math.ceil(entry.notes.trim().split(/\s+/).length / 220);
      label.append(node('strong','','Browse chapters'),node('small','',headings.length + ' stories · ' + minutes + ' min read'));
      const toggle = node('span','chapter-toggle');
      toggle.setAttribute('aria-hidden','true');
      cover.append(mark,label,toggle);
      const links = node('nav');
      links.setAttribute('aria-label','Jump to a chapter');
      picker.append(cover,links);
      headings.forEach((h,i) => {
        h.tabIndex = -1;
        const link = node('button');
        link.type = 'button';
        link.append(node('span','',String(i+1).padStart(2,'0')),node('span','',h.textContent));
        link.onclick = () => {
          picker.open = false;
          h.focus({preventScroll:true});
          h.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
        };
        links.append(link);
      });
      picker.onkeydown = e => {
        if (e.key !== 'Escape' || !picker.open) return;
        e.preventDefault();
        e.stopPropagation();
        picker.open = false;
        cover.focus();
      };
      chapters.prepend(picker);
    }
    more.hidden = !entry;
    more.onclick = null;
    more.replaceChildren();
    if (!entry) return;
    if (next) {
      more.append(node('span', '', 'Next up'), node('strong', '', next.title), icon('next'));
      more.onclick = () => transition();
    } else {
      more.append(node('strong', '', 'Back to work'), icon('prev'));
      more.onclick = () => transition();
    }
    const paragraphs = entry.description.trim().split(/\n\s*\n/).filter(Boolean);
    const titles = entry.slideTitles.split('\n').map(t => t.trim());
    const count = Math.max(paragraphs.length, images.length, entry.slideTitles.trim() ? titles.length : 0,
      entry.checks ? 3 : entry.process ? 2 : 0);
    story.hidden = !count;
    story.dataset.project = entry.id;
    play.hidden = false;
    for (let i = 0; i < count; i++) {
      const panel = node('article', 'slide');
      panel.setAttribute('aria-roledescription', 'slide');
      const copy = node('div', 'slide-copy');
      if (titles[i]) copy.append(node('h3', '', titles[i]));
      if (paragraphs[i]) copy.append(node('p', '', paragraphs[i]));
      if (copy.childElementCount) panel.append(copy);
      if (images[i]) {
        const img = i === 0 && cover?.getAttribute('src') === images[i] && cover.naturalWidth
          ? cover : node('img');
        if (img !== cover) img.src = images[i];
        img.alt = titles[i] ? '' : entry.title + ' — image ' + (i + 1);
        img.addEventListener('error', () => img.replaceWith(node('span', 'missing', 'Image unavailable')));
        const art = /^\/assets\/(lab|radar|transit|soc|audit|cloud|farm)\.webp$/.exec(entry.images[i]);
        if (art) panel.classList.add('illustrated', art[1]);
        panel.append(img);
      } else if (i === 1 && entry.process) panel.append(graphic(entry.process, 'flow'));
      else if (i === 2 && entry.checks) panel.append(graphic(entry.checks, 'checks'));
      else if (i > 2) addScene(panel, entry.id, titles[i], node);
      if (!panel.childElementCount) continue;
      const index = slides.length;
      const dot = node('button');
      dot.append(node('span'));
      dot.setAttribute('aria-label', 'Go to slide ' + (index + 1));
      dot.addEventListener('click', () => { pause(); frameStory(); go(index); });
      dots.append(dot);
      track.append(panel);
    }
    controls.hidden = slides.length < 2;
    for (const [n, slide] of Array.from(slides).entries()) slide.setAttribute('aria-label', (n+1) + ' of ' + slides.length);
    track.scrollLeft = 0;
    select(0);
    update();
  };
}

// Each demonstration runs only in the current reader. No live systems or accounts.
function renderExperience(root, entry, node, icon) {
  root.replaceChildren();
  root.hidden = true;
  if (!entry) return;
  const title = text => root.append(node('h3', '', text));
  function choices(parent, names, describe, kind) {
    const bar = node('div', kind);
    const answer = node('div', 'explanation');
    answer.setAttribute('aria-live', 'polite');
    function pick(i) {
      [...bar.querySelectorAll('button')].forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
      const [heading, body] = describe(i);
      answer.replaceChildren(node('strong', '', heading), node('p', '', body));
    }
    names.forEach((name, i) => {
      const b = node('button', '', name);
      b.onclick = () => pick(i);
      bar.append(b);
    });
    parent.replaceChildren(bar, answer);
    pick(0);
  }
  if (entry.id === 'homelab') {
    title('Inside my homelab');
    root.append(node('p', '', 'Replay a lab test, then select a node to inspect its role.'));
    const map = node('div', 'lab-map');
    root.append(map);
    const parts = [
      ['A device with two routes', 'My laptop can use home Wi-Fi or an authorised remote connection. I tested both routes separately to see which one could reach the practice apps.'],
      ['Access to a specific service', 'Twingate lets me grant access to the lab applications individually. I checked that I could open them through the remote connection.'],
      ['A disposable practice environment', 'I ran Juice Shop and DVWA in Docker inside an isolated virtual machine. Restoring a snapshot let me return to a known state. This machine was separate from my monitoring setup.'],
      ['Two sources of activity', 'My Windows laptop runs a Wazuh agent. On Ubuntu, I configured collection for sign-ins, firewall activity and Docker events.'],
      ['A place to investigate', 'Wazuh on Ubuntu collects events and evaluates rules. I kept the response in alert-only mode so I could review the results myself.'],
      ['Two storage decisions', 'I set a 30-day policy on indexed alerts. Raw events go to a separate local drive as JSON files, with their own storage needs.']
    ];
    choices(map, ['Laptop', 'Twingate', 'Lab VM', 'Windows + Linux', 'Wazuh', 'Logs + alerts'], i => parts[i], 'paths');
    const paths = map.firstChild;
    ['laptop', 'access', 'cube', 'devices', 'pulse', 'archive'].forEach((name, i) => {
      paths.children[i].prepend(icon(name));
    });
    paths.children[3].before(node('small', '', 'Monitoring'));
    paths.prepend(node('small', '', 'Remote access'));
    traceLab(map,node);
  } else if (entry.id === 'soc') {
    title('Would you escalate?');
    investigate(root,node);
  } else if (entry.id === 'lta') {
    title('From AWS to a diagram');
    root.append(node('p','','Follow the steps I used to turn cloud records into a map my team could review.'));
    const view = node('div');
    root.append(view);
    choices(view, ['Collect', 'Model', 'Review'], i => [
      ['Start with a system I know', 'I built a small AWS environment with a database, queue, notifications and logging. I ran a read-only Python collector and checked its output against what I had created.'],
      ['Leave unknowns visible', 'I organised the records into a structured inventory. My prompts required the AI to flag missing evidence. A database missing from the results might simply be outside the collector’s permissions.'],
      ['Try a real project account', 'With permission, I ran the script on one AWS project account and generated a second diagram. The next check was for the project team to compare it with its own architecture records.']
    ][i], 'switches');
  } else if (entry.id === 'security-lab') {
    title('Who can edit the worksheet?');
    root.append(node('p','','A fictional classroom exercise. Students need to read the worksheet. Only teachers should be able to change it.'));
    const roles = ['Student','Teacher','Guest'];
    const access = ['Edit','Edit','Read'];
    const feedback = node('div','explanation');
    feedback.setAttribute('role','status');
    const options = ['No access','Read','Edit'];
    const controls = [];
    function assess() {
      const issue = access.findIndex((value,i)=>value!==['Read','Edit','No access'][i]);
      const advice = [
        access[0]==='Edit'?'A student could change instructions for everyone. Keep the worksheet readable.':'Students still need to open the worksheet.',
        'A teacher needs to update the instructions as well as read them.',
        'Guests are outside the class. Should they be able to open this document?'
      ];
      feedback.replaceChildren(node('strong','',issue<0?'Least privilege achieved':'Review '+roles[issue].toLowerCase()+' access'),
        node('p','',issue<0?'Each person can do their job. A follow-up test should confirm a student can read the file but cannot edit it.':advice[issue]));
    }
    roles.forEach((role,i)=>{
      const row=node('label','permission-row',role);
      const choice=node('select');
      for (const value of options) choice.append(node('option','',value));
      choice.value=access[i];
      choice.onchange=()=>{access[i]=choice.value;assess();};
      controls.push(choice);
      row.append(choice);
      root.append(row);
    });
    const reset=node('button','permission-reset','Reset exercise');
    reset.onclick=()=>{controls.forEach((el,i)=>{access[i]=el.value=['Edit','Edit','Read'][i];});assess();};
    root.append(feedback,reset);
    assess();
  } else if (entry.id === 'sundrop-farm') {
    title('Try Sundrop Farm');
    root.append(node('p', '', 'A mini version of my Python game. Finish day 20 with $100. Pick a seed, then tap a plot to plant or harvest. Each action costs one energy, plus one per square travelled.'));
    const game = node('div', 'farm');
    root.append(game);
    farmGame(game, node);
  } else { renderDemo(root,entry,node); return; }
  root.hidden = false;
}

export const crops = [
  { name: 'Radish', sign: '🥬', cost: 2, days: 1, sale: 4 },
  { name: 'Carrot', sign: '🥕', cost: 4, days: 2, sale: 10 },
  { name: 'Corn', sign: '🌽', cost: 7, days: 4, sale: 20 }
];

export function newFarm() {
  return { day: 1, cash: 20, energy: 10, position: 12, plots: Array(25).fill(null), finished: false };
}

export function farmTurn(state, index, seed) {
  if (state.finished) return 'Start a new game to play again.';
  if (index === 'end') {
    if (state.day === 20) {
      state.finished = true;
      return state.cash >= 100 ? 'You repaid the loan! You finished with $' + state.cash + '.' : 'Season over. You were $' + (100 - state.cash) + ' short.';
    }
    state.day++;
    state.energy = 10;
    return 'A new day. Harvest any ripe crops.';
  }
  const plot = state.plots[index];
  const cost = 1 + Math.abs(index % 5 - state.position % 5) + Math.abs(Math.floor(index / 5) - Math.floor(state.position / 5));
  if (plot && plot.ready > state.day) return 'Ready on day ' + plot.ready + '.';
  if (cost > state.energy) return 'Too far for today. Try a closer plot or end the day.';
  if (!plot && state.cash < seed.cost) return 'Choose a cheaper seed or harvest a crop.';
  if (!plot && state.day + seed.days > 20) return 'That crop would ripen after day 20.';
  state.position = index;
  state.energy -= cost;
  state.cash += plot ? plot.sale : -seed.cost;
  state.plots[index] = plot ? null : { ...seed, ready: state.day + seed.days };
  return plot ? plot.name + ' sold for $' + plot.sale + '.' : seed.name + ' planted. Ready on day ' + state.plots[index].ready + '.';
}

function farmGame(game, node) {
  let state = newFarm(), selected = crops[0];
  const stats = node('strong'), seeds = node('div', 'switches'), board = node('div', 'plots');
  const hint = node('p'), message = node('p'), buttons = node('div', 'switches');
  message.setAttribute('role', 'status');
  const end = node('button'), reset = node('button', '', 'Restart');
  buttons.append(end, reset);
  game.append(stats, seeds, hint, board, message, buttons);
  function paint(text) {
    stats.textContent = 'Day ' + state.day + ' / 20   ·   $' + state.cash + '   ·   ' + state.energy + ' energy';
    hint.textContent = '$' + selected.cost + ' per seed   ·   ' + selected.days + (selected.days === 1 ? ' day' : ' days') + ' to grow   ·   sells for $' + selected.sale;
    [...seeds.children].forEach((b,i) => b.setAttribute('aria-pressed', String(selected === crops[i])));
    [...board.children].forEach((b,i) => {
      const plot = state.plots[i], here = i === state.position;
      const ripe = plot && state.day >= plot.ready;
      b.textContent = plot ? ripe ? plot.sign : '🌱' : '';
      b.classList.toggle('here', here);
      b.setAttribute('aria-label', 'Plot ' + (i+1) + (here ? ', you are here' : '') + (plot ? ', ' + plot.name + (ripe ? ', harvest' : ', ready day ' + plot.ready) : ', plant ' + selected.name));
      b.disabled = state.finished;
    });
    end.textContent = state.day === 20 ? 'Finish season' : 'End day';
    end.disabled = state.finished;
    message.textContent = text;
  }
  for (const crop of crops) {
    const b = node('button', '', crop.name);
    b.onclick = () => { selected = crop; paint('Select an empty square to plant.'); };
    seeds.append(b);
  }
  for (let i = 0; i < 25; i++) {
    const plot = node('button');
    plot.onclick = () => paint(farmTurn(state, i, selected));
    board.append(plot);
  }
  end.onclick = () => paint(farmTurn(state, 'end'));
  reset.onclick = () => { state = newFarm(); selected = crops[0]; paint('New season. You start in the centre.'); };
  paint('The blue outline marks your position.');
}

// One shared, transparent drawing surface. No clocks or random numbers: reversing
// the scroll reproduces the exact same poses, trajectories and particles.
export function timelineArt() {
  const canvas = document.createElement('canvas');
  canvas.width = 1344;
  canvas.height = 1280;
  canvas.setAttribute('aria-hidden','true');
  const c = canvas.getContext('2d');
  if (!c) return () => {};
  c.setTransform(1.6,0,0,1.6,672,640);
  c.lineJoin = c.lineCap = 'round';
  const ramp=(t,a,b)=>Math.max(0,Math.min(1,(t-a)/(b-a)));
  function ease(t,a,b){
    const u=ramp(t,a,b);
    return u*u*(3-2*u);
  }
  let previous;
  return (item,progress,last) => {
    const t=ramp(progress,.015,.79);
    if(previous && (previous!==item || t===0 || t===1)){
      previous.photo.style.opacity='';
      previous.photo.parentElement.style.background='';
      canvas.remove();
      previous=null;
    }
    if(!item || !['whitley-open-house','badminton-club'].includes(item.id) || t===0)return;
    if(t===1 && !previous)return;
    if(!previous)item.slot.append(canvas);
    previous=item;
    const alpha=ease(t,0,.16)*(1-ease(t,.79,1));
    item.photo.style.opacity=1-(last?alpha:ease(t,0,.16));
    item.photo.parentElement.style.background=item.id==='badminton-club'?'#d9faec':'#e3f2ff';
    c.clearRect(-420,-400,840,800);
    if(!alpha)return;
    c.save();
    c.globalAlpha=alpha;
    if(innerHeight<=540 && innerHeight<innerWidth)c.scale(.82,.82);
    drawRally(c,t,item.id==='badminton-club');
    c.restore();
  };
}

// Match the story rather than the slide position so edits and reordering
// never pair a new topic with the previous slide’s illustration.
const scenesByProject = new Map([
  ['homelab',new Map([
    ['Could I undo a change?', ['terminal','Snapshot test','Baseline','Saved','Test file','Created','After reset','File absent']],
    ['What could I see?', ['','Wazuh · Collection','Windows','Laptop agent','Ubuntu','Host events','Lab VM','Separate']],
    ['Two kinds of history.', ['metric','Days of indexed alerts','30']]
  ])],
  ['lta',new Map([
    ['Would the disk boot?', ['terminal caution','Cross-cloud test','Disk export','Complete','Transfer','Complete','Kernel check','Failed']],
    ['Eight checks passed.', ['metric','Azure recovery checks','8/8']],
    ['What needed fixing first?', ['','Review plan','Assess','Likelihood × impact','Prioritise','Risk and effort','Propose','Three phases']],
    ['A finding disappeared.', ['','Check coverage','First export','Finding present','Second export','Rule omitted','Resolution','Unconfirmed']]
  ])],
  ['revenue-radar',new Map([
    ['Two amounts. One bill.', ['receipt','Example invoice','Invoice total','$800','Already paid','−$500','Balance due','$300']],
    ['Three actions for today.', ['','Example priorities','01','Follow up on payment','02','Reply to a client','03','Confirm a deadline']]
  ])],
  ['aws',new Map([
    ['A shopper asks.', ['terminal','Product lookup','API Gateway','Request','Lambda','Read record','DynamoDB','Product data']],
    ['A photo arrives.', ['','Image workflow','S3','Photo uploaded','Lambda','Watermark applied','Output','Marked image']],
    ['What did the user feel?', ['chat','Future test','CloudWatch','When did health change?','Browser','When did requests slow down?']]
  ])],
  ['soc',new Map([
    ['Was that really you?', ['chat','Simulated exchange','Analyst','Did you just sign in?','Account owner','No, that wasn’t me.']],
    ['Pass the evidence on.', ['terminal caution','Sample handover','Sign-in','New device','Owner','Denied','Decision','Escalate']]
  ])],
  ['security-lab',new Map([
    ['A classroom example.', ['','Worksheet permissions','Student','Read only','Teacher','Read and edit']]
  ])],
  ['sundrop-farm',new Map([
    ['Centre or corner?', ['field','Energy to plant']],
    ['The last day for corn.', ['','Growing corn','Day 16','Plant','Four days','Grow','Day 20','Harvest']],
    ['One radish can save you.', ['receipt','Farm ledger','Day 19','$98','After planting','$96','Day 20','$100']]
  ])]
]);

function addScene(panel, id, title, node) {
  const scene = scenesByProject.get(id)?.get(title);
  if (!scene) return;
  const [kind, label, ...lines] = scene;
  const art = node('div','slide-art '+kind);
  if (kind==='metric') art.append(node('strong','art-value',lines[0]));
  art.append(node('small','',label));
  if (kind==='field') {
    const grid = node('div','field-grid');
    grid.setAttribute('aria-hidden','true');
    for(let i=0;i<25;i++) grid.append(node('span','',i===0?'5':i===12?'1':''));
    art.append(grid);
  }
  for(let i=0; i+1<lines.length; i+=2) {
    const row = node('div','art-line');
    row.append(node('span','',lines[i]),node('strong','',lines[i+1]));
    art.append(row);
  }
  panel.append(art);
}
