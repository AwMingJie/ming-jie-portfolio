import { traceLab, investigate } from './lab.js';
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
  } else if (entry.id === 'sundrop-farm') {
    title('Try Sundrop Farm');
    root.append(node('p', '', 'A mini version of my Python game. Finish day 20 with $100. Pick a seed, then tap a plot to plant or harvest. Each action costs one energy, plus one per square travelled.'));
    const game = node('div', 'farm');
    root.append(game);
    farmGame(game, node);
  } else return;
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
  const pi = Math.PI, navy = '#172956', blue = '#295bff', white = '#fff';
  const limit = x => Math.min(1,Math.max(0,x));
  const ramp = (t,a,b) => limit((t-a)/(b-a));
  function ease(t,a,b) {
    const u = ramp(t,a,b);
    return u*u*(3-2*u);
  }
  function shade(a,b,y,h) {
    const g = c.createLinearGradient(0,y,0,y+h);
    g.addColorStop(0,a); g.addColorStop(1,b);
    return g;
  }
  function group(x,y,angle,draw) {
    c.save(); c.translate(x,y); c.rotate(angle); draw(); c.restore();
  }
  function finish(fill,stroke,w) {
    if (fill) { c.fillStyle=fill; c.fill(); }
    if (stroke) { c.lineWidth=w; c.strokeStyle=stroke; c.stroke(); }
  }
  function box(x,y,w,h,r,fill,stroke,line=2) {
    c.beginPath(); c.roundRect(x,y,w,h,r); finish(fill,stroke,line);
  }
  function oval(x,y,rx,ry,fill,stroke,w=2) {
    c.beginPath(); c.ellipse(x,y,rx,ry,0,0,2*pi); finish(fill,stroke,w);
  }
  function lines(points,color,width=3,fill) {
    c.beginPath();
    for (let i=0;i<points.length;i+=2) c.lineTo(points[i],points[i+1]);
    finish(fill,color,width);
  }
  function burst(x,y,u,color=blue,n=9) {
    if (u<=0 || u>=1) return;
    group(x,y,0,()=>{
      c.globalAlpha *= 1-u*u;
      for(let i=0;i<n;i++) {
        c.rotate(2*pi/n);
        const r=18+u*(i%2?70:105);
        lines([r,0,r+24*(1-u),0],i%3?color:'#ffa51c',5);
      }
    });
  }
  function star(x,y,r) {
    const points=[];
    for(let i=0;i<=10;i++){
      const a=i*pi/5-pi/2, d=i%2?r*.52:r;
      points.push(x+d*Math.cos(a),y+d*Math.sin(a));
    }
    lines(points,'#ac580a',3,shade('#fff9ad','#ffab16',y-r,r*2));
  }
  function racket(angle,color) {
    group(-122,148,angle,()=>{
      lines([0,0,0,-136],navy,10);
      box(-11,-56,22,78,8,shade('#475682',navy,-56,78));
      for(let i=0;i<6;i++) lines([-9,-48+i*11,9,-40+i*11],'#7c8bad',3);
      oval(0,-206,69,85,'#effbff',navy,14);
      c.save(); c.clip();
      for(let i=-80;i<=80;i+=10){
        lines([i,-300,i,-110],'#a6bada',1.6);
        lines([-80,i-206,80,i-206],'#a6bada',1.6);
      }
      c.restore();
      oval(0,-206,69,85,null,color,8);
      oval(0,-206,65,81,null,white,2);
    });
  }
  function rally(t,second) {
    if(second) c.scale(-1,1);
    const hit = .435;
    const angle = -.42-.4*ease(t,0,.2)+1.20*ease(t,.2,hit)+.99*ease(t,hit,.69);
    racket(angle,second?'#ff6076':blue);
    const u=ramp(t,hit,1), v=ramp(t,0,hit);
    const x= -17+305*(1-v)+378*u;
    const y= -42-119*(1-v*v)-500*u+620*u*u;
    if(u>0) {
      for(let j=1;j<=3;j++){
        const k=Math.max(0,u-.06*j);
        lines([-17+378*k,-42-500*k+620*k*k,x,y],'#fff9',4);
      }
    }
    group(x,y,u ? Math.atan2(-500+1240*u,378) : Math.atan2(238*v,-305),()=>{
      lines([0,-11,-58,-27,-58,27,0,11,0,-11],'#869bc3',2,white);
      for(let j=-2;j<=2;j++) lines([-56,j*11,-5,j*4],'#a0b8ce',2);
      oval(-58,0,6,27,'#e9f4ff','#8594b0');
      oval(0,0,15,14,'#fff7e1',navy);
      box(-10,-14,8,28,3,'#ed5261');
    });
    burst(-17,-42,ramp(t,hit,.68));
  }
  function medal(t) {
    const lift=ease(t,.04,.32), fall=ramp(t,.59,1);
    const hover=6*Math.sin(2*pi*ease(t,.32,.59));
    const y=63-43*lift-hover+415*fall*fall;
    const shadow=(1-ease(t,.58,.75))*(1-.32*lift);
    oval(0,171,84*shadow,9*shadow,'#853d151c');
    group(0,y,.055*Math.sin(t*11)+.36*fall*fall,()=>{
      for (const side of [-1,1]){
        lines([0,-72,side*61,-193],side===1?'#244cc8':'#db3456',35);
        lines([0,-72,side*61,-193],white,5);
      }
      box(-20,-89,40,23,8,'#d68440','#934621',4);
      oval(0,7,85,85,'#8f4622');
      oval(0,0,85,85,shade('#ffdf9f','#ba5924',-85,170),'#fcbb78',4);
      oval(0,0,70,70,null,'#9d471f',4);
      oval(0,2,66,66,null,'#ffd7a0',2);
      c.font='900 90px system-ui'; c.textAlign='center';
      c.fillStyle='#9d471f'; c.fillText('3',0,34);
      c.fillStyle='#ffdc9a'; c.fillText('3',0,30);
    });
  }
  function warehouse(t) {
    const x=-96+113*ease(t,0,.29)-246*ease(t,.68,1);
    const down=ease(t,.26,.63);
    const forkY=-37+143*down+10*ease(t,.63,.71);
    const gold=shade('#ffe166','#f59a0a',0,120);
    oval(0,143,252,13,'#72390b18');
    group(x,0,0,()=>{
      box(-148,-73,133,130,16,'#bfe6fa',navy,13);
      box(-164,-90,169,18,8,gold);
      box(-195,11,189,97,20,gold,'#d78014',4);
      box(-181,34,66,10,4,navy);
      box(-181,51,55,9,4,navy);
      box(-15,-144,18,266,7,navy);
      box(4,-118,9,231,4,'#526886');
      lines([16,forkY-45,16,forkY,161,forkY],navy,13);
      for(const cx of [-143,-21]) group(cx,105,x/37,()=>{
        oval(0,0,38,38,navy); oval(0,0,22,22,'#95a7be'); oval(0,0,11,11,white);
        oval(0,-16,3,3,navy);
      });
    });
    group(92+(t<.63?x:17),-49+143*down,0,()=>{
      box(-66,-98,132,98,6,shade('#ffdb99','#db8e4c',-98,98),'#bb7435',3);
      box(-13,-97,26,44,1,'#fff1c6');
      box(17,-40,36,27,3,white);
      for(let j=0;j<5;j++) lines([22+j*6,-34,22+j*6,-20],navy,2);
      box(-78,0,156,11,2,'#b27540');
      for(const cx of [-68,-7,54]) box(cx,11,16,38,2,'#95552c');
    });
    burst(132,135,ramp(t,.61,.82),'#e49128');
  }
  function books(t) {
    const colors=['#305be2','#ef5376','#00a58c','#f19e11'];
    for(let i=3;i>=0;i--){
      const delay=(3-i)*.105;
      const u=ramp(t,.04+delay,.61+delay);
      group((i%2?1:-1)*(8+116*u),-104+i*58+545*u*u,(i%2?1:-1)*(.014+u*1.42),()=>{
        box(-132,-27,264,54,12,colors[i]);
        box(-116,-20,246,40,6,shade('#fffcf1','#d8cdb9',-20,40));
        for(let j=-1;j<=1;j++) lines([-98,j*9,122,j*9],'#ccbfab',1.3);
        lines([67,-18,67,30,79,21,91,30,91,-18],colors[i],1,colors[i]);
      });
    }
  }
  function kindness(t) {
    for(const s of [-1,1]){
      const u=ease(t,s<0?0:.17,s<0?.32:.49);
      group(s*(216-122*u),s*41,0,()=>{
        const color=s===1?'#fc6682':blue;
        box(-92,-58,184,116,38,color);
        lines([s*29,52,s*61,82,s*57,50],color,4,color);
        for(let i=-1;i<=1;i++) oval(i*30,7*Math.sin(t*12+i),8,8,white);
      });
    }
    group(0,80-280*ease(t,.34,.94),-.16,()=>{
      const k=ease(t,.28,.45);c.scale(k,k);
      c.beginPath();c.moveTo(0,49);c.bezierCurveTo(-118,-24,-32,-75,0,-32);c.bezierCurveTo(32,-75,118,-24,0,49);
      finish('#ff4765',white,7);
    });
    burst(0,-48,ramp(t,.53,.82),'#ff4765');
  }
  function graduation(t) {
    const u=ramp(t,.13,.96);
    group(-63+157*u,63-790*u+905*u*u,5.8*ease(t,.16,.96)-.15,()=>{
      box(-78,0,156,77,22,shade(navy,'#3959b8',0,77));
      lines([-150,0,0,-68,150,0,0,61,-150,0],navy,5,shade('#4965c8',navy,-68,125));
      lines([0,0,100,27,107,109],'#ffc13c',6);
      box(98,88,18,38,8,'#ffa91a');oval(0,0,13,10,'#ffdd72');
    });
    burst(0,-112,ramp(t,.4,.76),'#9154ed',13);
  }
  function cloud(t,champion) {
    const lift=ease(t,.44,.94);
    group(0,-210*lift,0,()=>{
      if(!champion) {
        oval(-79,30,66,66,white);oval(5,-9,91,91,white);oval(92,29,67,67,white);
        box(-92,12,194,84,32,white);
      }
      const size=champion?1.24:.83;
      c.scale(size,size);
      lines([-92,-73,0,-113,92,-73,85,27,58,75,0,116,-58,75,-85,27,-92,-73],white,7,shade('#6799ff','#1133ac',-113,235));
      if(champion) {
        group(0,-4,2*pi*ease(t,0,.55),()=>{
          const k=.3+.7*ease(t,0,.48);c.scale(k,k);star(0,0,66);
        });
      } else {
        const y=-5-42*(1-ease(t,.04,.43));
        box(-28,y-36,56,69,25,null,white,12);
        box(-48,-15,96,76,12,'#ffbe2c');oval(0,14,9,9,navy);box(-4,14,8,19,3,navy);
      }
      burst(0,0,ramp(t,.42,.88),'#ffae00',14);
    });
  }
  function train(t) {
    const x=-530+485*ease(t,0,.36)+600*ease(t,.52,.96);
    for(let i=-5;i<6;i++) lines([i*54,105,i*54-20,129],'#859bb1',11);
    lines([-291,106,291,106],navy,6);lines([-291,130,291,130],navy,6);
    group(x,0,0,()=>{
      for(const i of [-165,-96,82,150]) oval(i,81,23,23,navy);
      box(-228,-83,456,170,42,shade(white,'#cbd6e7',-83,170),navy,4);
      box(-228,30,456,23,4,'#f24745');
      for(let i=0;i<6;i++) box(-205+70*i,-58,58,66,12,shade('#467898',navy,-58,66));
      const gap=19*Math.sin(pi*ramp(t,.28,.6));
      for(let i=0;i<2;i++) box(-66+i*48+(2*i-1)*gap,-62,47,144,5,'#a5bad1',navy,3);
      oval(203,65,10,10,'#ffe299');
    });
  }
  function radar(t) {
    for(let i=1;i<=3;i++) oval(0,0,i*56,i*56,null,'#2b63cd65',3);
    const angle=t*2*pi-pi;
    group(0,0,angle,()=>{
      c.beginPath();c.moveTo(0,0);c.arc(0,0,167,-1,0);finish('#2c5cf636');
      lines([0,0,166,0],blue,5);
    });
    for(const [x,y,a] of [[-88,-43,.08],[55,-76,.35],[84,68,.61]]) {
      if(t<a) continue;
      oval(x,y,14,14,'#05aa80',white,4);
      burst(x,y,ramp(t,a,a+.24),'#05aa80',6);
    }
  }
  function event(t,id) {
    if(id==='intelligence-summit') {
      const sweep=-206+412*ease(t,.05,.78);
      lines([sweep,-138,sweep,138],'#49ecff',4);
      const points=[-182,56,-106,-31,-26,23,80,-71,156,46];
      for(let i=0;i<points.length;i+=2) {
        if(points[i]>sweep) break;
        if(i) lines(points.slice(i-2,i+2),'#4dbaf7',4);
        oval(points[i],points[i+1],8,8,white,blue,3);
      }
    } else if(id==='aisdc') {
      for(const s of [-1,1]) {
        const x=s*(180-100*ease(t,0,.48));
        lines([x,-51,x+s*57,0,x,51],navy,20);
        lines([x,-51,x+s*57,0,x,51],white,12);
      }
      lines([-28,79,28,-79],'#64eacf',13);
      burst(0,0,ramp(t,.4,.82),'#64eacf');
    } else {
      const k=1-.3*ease(t,0,.36);
      for(const x of [-1,1]) for(const y of [-1,1]){
        const a=145*k*x,b=150*k*y;
        lines([a,b-51*y,a,b,a-51*x,b],white,7);
      }
      const flash=Math.sin(pi*ramp(t,.34,.55));
      oval(0,0,15,15,null,white,3);
      c.globalAlpha=flash*.85;
      box(-165,-210,330,420,12,white);
    }
  }
  function factory(t) {
    for(let i=0;i<3;i++){
      const x=-125+i*125;
      const y=90-173*ease(t,.02+i*.08,.34+i*.08);
      box(x-42,y-59,84,187,14,shade('#add7f9','#4482c6',y-59,190));
      for(let j=0;j<3;j++)box(x-27,y-28+j*42,54,19,6,t>.38?'#6cfed8':navy);
    }
    if(t>.35) group(0,71-90*ease(t,.35,.7),0,()=>{
      oval(0,0,72,72,'#00a47f',white,6);
      lines([-32,0,-7,23,35,-26],white,13);
      burst(0,0,ramp(t,.46,.9),'#00a47f');
    });
  }
  const scenes = new Map([
    ['whitley-open-house',['#e3f2ff',t=>rally(t,false)]],
    ['badminton-club',['#d9faec',t=>rally(t,true)]],
    ['badminton',['#fff0d8',medal]], ['esg',['#e1f1ff',warehouse]],
    ['linkedin-learning',['#ffedce',books]], ['pathlight',['#ffdeeb',kindness]],
    ['scholarship',['#fff1bd',graduation]], ['revenue-radar',['#e0eeff',radar]],
    ['aws-academy',['#d9eeff',t=>cloud(t,false)]],
    ['security-champion',['#ffebcc',t=>cloud(t,true)]],
    ['lta',['#e2efff',train]], ['ot-training',['#d7f7f4',factory]],
    ...['aisdc','govware','intelligence-summit'].map(id=>[id,[null,t=>event(t,id)]])
  ]);
  let previous;
  return (item,progress) => {
    const scene = scenes.get(item?.id);
    const t = ramp(progress,.015,.76);
    if (previous && (previous!==item || t===0 || t===1)) {
      previous.photo.style.opacity='';
      previous.photo.parentElement.style.background='';
      canvas.remove();
      previous=null;
    }
    if (!scene || t===0 || t===1) return;
    if (!previous) item.slot.append(canvas);
    previous=item;
    const [background,draw]=scene;
    const alpha=ease(t,0,.16)*(1-ease(t,.82,1));
    if (background) {
      item.photo.style.opacity=1-alpha;
      item.photo.parentElement.style.background=background;
    }
    c.clearRect(-420,-400,840,800);
    c.save();
    c.globalAlpha=alpha;
    draw(t);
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
