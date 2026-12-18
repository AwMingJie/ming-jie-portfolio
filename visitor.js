import * as reader from './content.js';
import { enhanceProfile } from './profile.js';
import { discovery } from './discover.js';
import { storyReader, timelineArt } from './story.js';
import { preparePrint, projection, handoff, timelineClock } from './reels.js';

(function () {
  'use strict';

  const $ = selector => document.querySelector(selector);
  const store = window.portfolioStore || reader;
  const header = $('.site-header');
  const menu = $('.menu-toggle');
  const grid = $('.work-grid');
  const highlights = new Set(['Event', 'Award', 'Training', 'Community', 'Employment']);
  const detail = $('.detail');
  const gallery = $('.gallery');
  const photo = $('.gallery img');
  const categoryNames = {
    Project: 'Projects',
    Hackathon: 'Hackathons',
    Internship: 'Internships',
    Event: 'Events',
    Award: 'Awards',
    Training: 'Training',
    Community: 'Community',
    Employment: 'Employment'
  };

  let entries = [];
  let toolsForEntry;
  let galleryImages = [];
  let photoIndex = 0;

  function node(tag, className, value) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (value) el.textContent = value;
    return el;
  }

  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS(svg.namespaceURI, 'use');
    use.setAttribute('href', `#${name}`);
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.append(use);
    return svg;
  }

  function showText(selector, value) {
    const el = $(selector);
    el.textContent = value || '';
    el.hidden = !value;
  }

  function externalLink(url, label, symbol = 'arrow') {
    const a = node('a', '', label);
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.append(icon(symbol));
    return a;
  }

  // Navigation
  function setMenu(open) {
    header.classList.toggle('is-open', open);
    menu.setAttribute('aria-expanded', String(open));
    menu.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    menu.replaceChildren(icon(open ? 'close' : 'menu'));
    if (open) $('.site-nav a').focus();
  }

  setMenu(false);
  menu.addEventListener('click', () => setMenu(!header.classList.contains('is-open')));
  document.addEventListener('click', event => {
    if (!event.composedPath().includes(menu) && header.classList.contains('is-open')) setMenu(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && header.classList.contains('is-open')) {
      setMenu(false);
      menu.focus();
    }
  });
  header.addEventListener('focusout', event => {
    if (event.relatedTarget && !header.contains(event.relatedTarget)) setMenu(false);
  });

  function trackSections() {
    const links = Array.from(document.querySelectorAll('.site-nav a:not([hidden])'));
    const sections = links.map(link => $(link.hash));
    let current;
    function refresh() {
      const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      const index = atBottom ? links.length - 1 :
        sections.findLastIndex(section => section.getBoundingClientRect().top <= innerHeight * 0.35);
      if (index === current) return;
      current = index;
      for (const link of links) link.removeAttribute('aria-current');
      if (links[index]) links[index].setAttribute('aria-current', 'location');
    }
    refresh();
    window.addEventListener('scroll', refresh, { passive: true });
    window.addEventListener('resize', refresh);
  }

  // Profile and contact links
  function renderProfile(profile) {
    const name = profile.name.trim();
    const firstName = profile.preferredName?.trim() || name.split(/\s+/)[0];
    document.title = `${name} — Portfolio`;
    $('meta[name="description"]').content = profile.bio || profile.headline || document.title;
    $('.brand span').textContent = name;
    $('.hero-name').textContent = firstName;
    $('#greeting').classList.toggle('long', firstName.length > 5);
    showText('.availability', profile.availability);
    showText('.bio', profile.bio);
    $('.site-footer span').textContent = `© ${new Date().getFullYear()} ${name}`;

    const art = $('.hero-art');
    const fallback = './assets/hero.webp';
    const src = store.assetUrl(profile.avatar || '') || fallback;
    art.classList.toggle('is-photo', new URL(src, document.baseURI).href !== new URL(fallback, document.baseURI).href);
    art.onerror = () => {
      art.onerror = null;
      art.classList.remove('is-photo');
      art.src = fallback;
    };
    art.addEventListener('load', () => {
      if (!art.classList.contains('is-photo')) animateDesk(art);
    }, {once:true});
    art.src = src;
    $('.hero').hidden = false;

    const resume = store.assetUrl(profile.resume);
    if (resume) {
      const link = $('.resume-link');
      link.href = resume;
      link.replaceChildren('Resume', icon('arrow'));
      link.hidden = false;
    }

    const skills = (profile.skills || '').split(',').map(s => s.trim()).filter(Boolean);
    $('.skills').replaceChildren(...skills.map(skill => node('li', '', skill)));
    $('.skills').hidden = !skills.length;
    const about = Boolean(profile.headline || profile.about || profile.location || profile.exploring || skills.length);
    $('#about').hidden = $('.site-nav a[href="#about"]').hidden = !about;
    showText('.about h3', profile.headline);
    showText('.about-copy', profile.about);
    $('.now').hidden = !profile.exploring;
    showText('.now p', profile.exploring);
    showText('.location', profile.location);
    if (profile.location) $('.location').prepend(icon('pin'));

    const heroLinks = $('.hero .socials');
    const contactLinks = $('.contact .socials');
    heroLinks.replaceChildren();
    contactLinks.replaceChildren();
    for (const [key, label] of [['github', 'GitHub'], ['linkedin', 'LinkedIn']]) {
      const url = store.assetUrl(profile[key]);
      if (!url) continue;
      const link = externalLink(url, '', key);
      link.setAttribute('aria-label', label);
      link.title = label;
      heroLinks.append(link);
      contactLinks.append(link.cloneNode(true));
    }

    showText('.email-link', profile.email);
    if (profile.email) {
      const email = $('.email-link');
      email.href = `mailto:${encodeURIComponent(profile.email).replace('%40', '@')}`;
      email.append(icon('arrow'));
      const link = node('a');
      link.href = email.href;
      link.title = `Email ${firstName}`;
      link.setAttribute('aria-label', link.title);
      link.append(icon('mail'));
      heroLinks.append(link);
    }
    contactLinks.hidden = !contactLinks.childElementCount;
    heroLinks.hidden = !heroLinks.childElementCount;
    $('#contact').hidden = $('.site-nav a[href="#contact"]').hidden = heroLinks.hidden;
  }

  // Work cards and filters
  function metadata(entry) {
    const parts = [node('span', 'category', entry.category)];
    if (entry.date) parts.push(node('span', 'card-date', entry.date));
    return parts;
  }

  function workCard(entry, index) {
    const card = node('article', 'work-card');
    card.dataset.entryId = entry.id;
    const open = node('button', 'card-open');
    open.type = 'button';
    open.setAttribute('aria-haspopup', 'dialog');
    open.setAttribute('aria-label', `View ${entry.title}`);
    open.addEventListener('click', () => visit(entry));

    const image = node('span', 'card-image');
    const cover = store.assetUrl(entry.images?.[0] || '');
    if (cover) {
      const img = node('img');
      img.alt = '';
      img.loading = index < 3 ? 'eager' : 'lazy';
      img.addEventListener('error', () => img.replaceWith(icon('work-icon')));
      img.src = cover;
      image.append(img);
    } else {
      image.append(icon('work-icon'));
    }

    const meta = node('span', 'card-meta');
    meta.append(...metadata(entry));
    const title = node('span', 'card-title', entry.title);
    title.append(icon('arrow'));
    if (!highlights.has(entry.category)) open.append(image);
    open.append(meta, title);
    if (entry.summary && !highlights.has(entry.category)) open.append(node('span', 'card-description', entry.summary));
    card.append(open);
    return card;
  }

  const album = $('.album');
  const strip = $('.album-track');
  const viewport = $('.album-window');
  const [albumPlay, back, forward] = album.querySelectorAll('button');
  back.append(icon('prev'));
  forward.append(icon('next'));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let loop, distance = 0, paused = false, onscreen = false;
  const speed = 44; // CSS pixels per second, independent of frame rate

  function freezeAlbum() {
    if (!loop) return;
    const position = (loop.currentTime * speed / 1000) % distance;
    loop.cancel();
    loop = null;
    viewport.scrollLeft = position;
  }
  function syncAlbum() {
    const active = !paused && !reduced.matches;
    albumPlay.hidden = reduced.matches || !distance;
    back.hidden = forward.hidden = !distance;
    albumPlay.setAttribute('aria-label', active ? 'Pause photos' : 'Play photos');
    albumPlay.replaceChildren(icon(active ? 'pause' : 'play'));
    if (!active || !distance) return freezeAlbum();
    if (!onscreen || document.hidden || detail.open) return loop?.pause();
    if (loop) return loop.play();
    const position = viewport.scrollLeft % distance;
    viewport.scrollLeft = 0;
    loop = strip.animate([{transform:'translateX(0)'}, {transform:'translateX(-' + distance + 'px)'}],
      { duration: distance / speed * 1000, iterations: Infinity, easing: 'linear' });
    loop.currentTime = position / speed * 1000;
  }
  function updateAlbum() {
    freezeAlbum();
    strip.querySelectorAll('[data-copy]').forEach(el => el.remove());
    const tiles = [...strip.children];
    distance = 0;
    if (tiles.length > 1 && viewport.clientWidth && strip.scrollWidth > viewport.clientWidth) {
      // A second run of the same tiles makes the final frame match the first.
      for (const tile of tiles) {
        const copy = tile.cloneNode(true);
        copy.dataset.copy = '';
        copy.tabIndex = -1;
        copy.setAttribute('aria-hidden', 'true');
        copy.onclick = tile.onclick;
        strip.append(copy);
      }
      distance = strip.children[tiles.length].getBoundingClientRect().left - tiles[0].getBoundingClientRect().left;
    }
    syncAlbum();
  }
  function pauseAlbum() { paused = true; syncAlbum(); }
  function turnPage(direction) {
    pauseAlbum();
    if (!distance) return;
    const step = strip.children[1].offsetLeft - strip.firstChild.offsetLeft;
    let x = viewport.scrollLeft;
    if (x < step && direction < 0) x += distance;
    if (x >= distance && direction > 0) x -= distance;
    viewport.scrollLeft = x;
    viewport.scrollTo({ left: x + direction * step, behavior: reduced.matches ? 'instant' : 'smooth' });
  }
  albumPlay.onclick = () => { paused = !paused; syncAlbum(); };
  back.onclick = () => turnPage(-1);
  forward.onclick = () => turnPage(1);
  new ResizeObserver(updateAlbum).observe(viewport);
  new IntersectionObserver(([e]) => { onscreen = e.isIntersecting; syncAlbum(); }).observe(viewport);
  document.addEventListener('visibilitychange', syncAlbum);
  detail.addEventListener('close', syncAlbum);
  reduced.addEventListener('change', syncAlbum);
  let touchOrigin;
  viewport.addEventListener('touchstart', e => { touchOrigin = e.touches[0]; }, { passive: true });
  viewport.addEventListener('touchmove', e => {
    if (!touchOrigin || paused) return;
    const dx = Math.abs(e.touches[0].clientX - touchOrigin.clientX);
    const dy = Math.abs(e.touches[0].clientY - touchOrigin.clientY);
    if (dx > Math.max(6,dy)) pauseAlbum();
  }, { passive: true });
  viewport.addEventListener('focusin', e => {
    if (!e.target.matches(':focus-visible')) return;
    pauseAlbum();
    e.target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
  });
  viewport.addEventListener('wheel', e => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) pauseAlbum(); }, { passive: true });

  function renderAlbum(items) {
    freezeAlbum();
    strip.replaceChildren();
    const events = items.filter(item => item.category === 'Event');
    // Show one photo from each event before moving to the next round.
    const count = events.reduce((max, item) => Math.max(max, item.images.length), 0);
    for (let i = 0; i < count; i++) {
      for (const entry of events) {
        const path = entry.images[i];
        if (!path || path.startsWith('/assets/highlight-')) continue;
        const tile = node('button', 'album-photo');
        tile.type = 'button';
        tile.setAttribute('aria-haspopup', 'dialog');
        tile.setAttribute('aria-label', `View ${entry.title}, photo ${i + 1} of ${entry.images.length}`);
        const img = node('img');
        img.loading = 'lazy';
        img.alt = '';
        img.onerror = () => {
          tile.remove();
          album.hidden = !strip.childElementCount;
          updateAlbum();
        };
        img.src = store.assetUrl(path);
        tile.append(img, node('span', '', entry.title));
        tile.onclick = () => {
          history.pushState({ fromPortfolio: true }, '', route(entry));
          openDetail(entry, i);
        };
        strip.append(tile);
      }
    }
    album.hidden = !strip.childElementCount;
    strip.scrollLeft = 0;
    updateAlbum();
  }

  function yearOf(entry) {
    return entry.date.match(/\b(?:19|20)\d{2}\b/)?.[0];
  }
  function renderJourney(profile) {
    document.title = 'My timeline — ' + profile.name;
    document.body.classList.add('timeline-page');
    header.hidden = true;
    $('.site-footer').hidden = true;
    const main = $('main');
    const bar = node('nav','journey-nav');
    bar.setAttribute('aria-label','Timeline navigation');
    const home = node('a','journey-home','Portfolio');
    home.href = './index.html#highlights';
    home.prepend(icon('prev'));
    const years = node('div','journey-years');
    const meter = node('progress');
    meter.max = 1;
    meter.setAttribute('aria-label','Timeline progress');
    bar.append(home,years,meter);
    const intro = node('section','journey-intro');
    intro.append(node('p','',profile.name),node('h1','','My timeline'),node('span','','From school badminton to cloud security at LTA.'));

    const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
    function order(entry) {
      const month = months.findIndex(m => entry.date.includes(m));
      const day = Number(entry.date.match(/^(\d{1,2})\s+[A-Za-z]/)?.[1] || 0);
      return Number(yearOf(entry))*10000 + (month + 1)*100 + day;
    }
    const items = entries.filter(yearOf).sort((a,b) => order(a)-order(b));
    const links = new Map();
    const scenes = [];
    const journey = node('div','journey');
    const stage = node('div','journey-stage');
    const art = timelineArt();
    const drawReel = projection(schedule);
    journey.append(stage);
    for (const [i, item] of items.entries()) {
      const year = yearOf(item);
      const scene = node('article','milestone');
      let marker;
      if (!links.has(year)) {
        marker = node('div','year-anchor');
        marker.id = 'year-' + year;
        const a = node('a','',year);
        a.href = '#' + marker.id;
        years.append(a);
        links.set(year,a);
      }
      const panel = node('div','moment');
      const copy = node('div','moment-copy');
      const photo = node('img','moment-image');
      photo.src = store.assetUrl(item.images[0] || '/assets/hero.webp');
      photo.loading = 'eager';
      photo.alt = '';
      photo.onerror = () => { photo.hidden = true; };
      const read = node('a','moment-read','Read more');
      read.setAttribute('aria-label','Read more about ' + item.title);
      read.href = './index.html' + route(item);
      read.append(icon('arrow'));
      copy.append(node('p','moment-date',item.date + '  ·  ' + item.category),
        node('h2','',item.title),node('p','moment-text',item.summary),read);
      const print = node('figure','photo-print');
      const caption = node('figcaption');
      caption.append(node('span','',year),node('span','',String(i+1).padStart(2,'0') + ' / ' + items.length));
      const matte = node('div','photo-matte');
      matte.append(photo);
      print.append(matte,caption);
      const slot = node('div','photo-slot');
      slot.append(print);
      panel.append(copy,slot);
      scene.append(panel);
      stage.append(scene);
      const milestone={scene,panel,copy,print,marker,year,slot,photo,id:item.id,images:item.images};
      preparePrint(milestone,store.assetUrl);
      scenes.push(milestone);
    }
    const end = node('a','journey-end','Explore my work');
    end.href = './index.html#work';
    end.append(icon('arrow'));
    main.replaceChildren(bar,intro,journey,end);
    const motionToggle = node('button','journey-start','Enable timeline animations');
    motionToggle.type = 'button';
    motionToggle.hidden = !reduced.matches;
    motionToggle.setAttribute('aria-pressed','false');
    let optIn = false;
    motionToggle.onclick = () => {
      optIn = !optIn;
      motionToggle.textContent = optIn ? 'Use still pictures' : 'Enable timeline animations';
      motionToggle.setAttribute('aria-pressed',String(optIn));
      layout();
    };
    intro.append(motionToggle);
    if (links.size) {
      const start = node('a','journey-start','Scroll to explore');
      start.href = links.values().next().value.href;
      start.append(icon('next'));
      intro.append(start);
    }
    // A single pinned stage keeps both frames in the same perspective.
    // Scroll selects the scene and the clock controls the transition.
    const compact = matchMedia('(max-width:760px) and (orientation:portrait)');
    const clamp = x => Math.min(1,Math.max(0,x));
    function ease(x) {
      const p = clamp(x);
      return p*p*(3 - 2*p);
    }
    let frame, active, step, motion, tick;
    function layout() {
      if(frame)cancelAnimationFrame(frame);
      const wasPinned=motion;
      // Measure in the pinned layout so static reading margins do not count as content.
      journey.classList.add('pinned');
      const available = stage.clientHeight;
      // Reserve the actual copy height first, then fit the print in the space left.
      const room = scenes.map(({copy}) => available - copy.offsetHeight - 44);
      scenes.forEach(({slot,photo},i) => {
        const portrait = photo.src.includes('govware');
        const height = compact.matches ? room[i] : available - 36;
        const width = (height - 60) * (portrait ? .75 : scenes[i].reel ? 4/3 : 1.48) + 20;
        slot.style.maxWidth = Math.max(140,width) + 'px';
      });
      motion = (!reduced.matches || optIn) && scenes.every(({panel}) => panel.offsetHeight <= available);
      if(!tick || wasPinned!==motion)tick=timelineClock(scenes.length);
      journey.classList.toggle('pinned',motion);
      if (!motion) for (const {slot} of scenes) slot.style.maxWidth = '';
      step = Math.round(available * 1.12);
      journey.style.height = motion ? (stage.offsetHeight + step * Math.max(0, scenes.length - .32)) + 'px' : '';
      scenes.forEach(({scene,marker,copy,print},i) => {
        if (marker) {
          marker.style.top = motion ? i * step + 'px' : '';
          if (motion) journey.append(marker);
          else scene.before(marker);
        }
        if (!motion) {
          scene.inert = false;
          for (const el of [scene,copy,print]) el.removeAttribute('style');
        }
      });
      paint();
    }
    function pose(item,delta,cut,selected,introSlide){
      const {scene,copy,print}=item;
      const hidden=Math.abs(delta)>=1;
      if(hidden && scene.style.visibility==='hidden')return;
      scene.style.visibility=hidden?'hidden':'visible';
      if(scene.inert===selected)scene.inert=!selected;
      if(hidden)return;
      const incoming=delta<0;
      const p=incoming?delta+1:delta;
      const trackEntry=cut.kind==='track' && !compact.matches;
      const fade=introSlide || (incoming
        ? 1-ease((p-(trackEntry ? .76 : compact.matches ? .67 : .52))/(trackEntry ? .20 : compact.matches ? .22 : .32))
        : ease((p-.205)/.29));
      scene.style.zIndex=incoming?'1':'2';
      copy.style.opacity=1-fade;
      copy.style.transform='translateY('+((incoming||introSlide?32:-38)*fade)+'px)';
      copy.style.visibility=fade>.99?'hidden':'inherit';
      // As the model rises the empty mount tilts away. Its successor follows
      // the same orbit, with the incoming still already visible behind the model.
      const fold=ease((p-.23)/.39);
      const x=incoming ? cut.inX*(trackEntry ? .68 : 1) : cut.outX*.5;
      const y=introSlide?introSlide*29:incoming?cut.inY:fold*22;
      const roll=incoming?cut.inRoll:(cut.kind==='track'?6:-10)*fold;
      const tilt=incoming?-18*(1-cut.pass):fold*53;
      const scale=introSlide?1-.2*introSlide:incoming?cut.inScale:1-.19*fold;
      const fallback=item.reel && !incoming && !item.slot.querySelector('.reel-screen');
      print.style.opacity=incoming ? cut.reveal : fallback ? 1-ease((p-.49)/.27) : 1-ease((p-.30)/.30);
      print.style.clipPath=incoming&&cut.iris<1?'circle('+(cut.iris*84)+'% at 43% 51%)':'';
      print.style.transform='perspective(1400px) translate3d('+x+'%,'+y+'%,0) rotateZ('+roll+
        'deg) rotateY('+(incoming?roll*.6:fold*14)+'deg) rotateX('+tilt+'deg) scale('+scale+')';
    }
    function paint(now=performance.now()) {
      frame = 0;
      const top = journey.getBoundingClientRect().top;
      const offset = bar.offsetHeight - top;
      const target = Math.max(0,Math.min(scenes.length-.32, offset/step));
      let year;
      if (motion) {
        const start = ease(1 + offset / (innerHeight * .65));
        intro.style.opacity = 1 - ease((scrollY - 10) / Math.max(1,intro.offsetHeight*.85));
        const {index,next,p,moving}=tick(target,now);
        if(moving)schedule();
        const selected=next!==null && p>=.5 ? next : index;
        year=scenes[selected]?.year;
        const last=index===scenes.length-1;
        const cut=handoff(scenes[index]?.id,scenes[next]?.id,last?0:p,compact.matches);
        const progress=last?p*.78:p;
        art(scenes[index],progress,last);
        drawReel(scenes,index,progress,last,cut,next);
        meter.dataset.blend=[index,cut.pass.toFixed(3),next??index].join(':');
        for (const [i,item] of scenes.entries()) {
          const delta=i===index ? (last?0:p) : i===next ? p-1 : 2;
          pose(item,delta,cut,i===selected,i===0&&offset<0?1-start:0);
        }
      } else {
        art(null,0);
        drawReel(scenes,-1,0,false);
        intro.style.opacity = '';
        for (const item of scenes) {
          if (item.scene.getBoundingClientRect().top < innerHeight*.55) year = item.year;
        }
      }
      meter.value = scrollY / Math.max(1,document.documentElement.scrollHeight - innerHeight);
      if (active !== year) {
        links.get(active)?.removeAttribute('aria-current');
        links.get(year)?.setAttribute('aria-current','location');
        active = year;
      }
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(paint); }
    window.addEventListener('scroll',schedule,{passive:true});
    window.addEventListener('pageshow',schedule);
    window.addEventListener('resize',layout);
    reduced.addEventListener('change',() => {
      optIn = false;
      motionToggle.hidden = !reduced.matches;
      motionToggle.textContent = 'Enable timeline animations';
      motionToggle.setAttribute('aria-pressed','false');
      layout();
    });
    document.fonts.ready.then(layout);
    layout();
    document.getElementById(location.hash.slice(1))?.scrollIntoView({behavior:'instant'});
    paint();
  }

  function renderCollection(filters, container, items) {
    const news = container === $('.highlight-list');
    const featuredCount = 3;
    let moreWork;
    if (!news && items.length > featuredCount) {
      moreWork = node('button','work-toggle');
      moreWork.type = 'button';
      container.id = 'work-cards';
      moreWork.setAttribute('aria-controls',container.id);
      moreWork.onclick = () => {
        const expand = moreWork.getAttribute('aria-expanded') !== 'true';
        chooseCategory(expand ? '' : 'featured');
        const target = expand ? container.children[featuredCount].querySelector('.card-open') : moreWork;
        target.focus({preventScroll:true});
        target.scrollIntoView({block:'nearest',behavior:'instant'});
      };
      container.after(moreWork);
    }
    const limit = 4;
    let toggle;
    function setExpanded(expanded) {
      const cards = [...container.children];
      for (const card of cards.slice(limit)) card.hidden = !expanded;
      toggle.hidden = cards.length <= limit;
      toggle.setAttribute('aria-expanded', String(expanded));
      toggle.textContent = expanded ? 'Show fewer highlights' : `Show all ${cards.length} highlights`;
    }
    function selectCategory(category) {
      const featured = category === 'featured';
      const visible = featured ? items.slice(0,featuredCount) : items.filter(entry => !category || entry.category === category);
      if (moreWork) {
        moreWork.hidden = !!category && !featured;
        moreWork.setAttribute('aria-expanded',String(!featured));
        moreWork.replaceChildren(featured ? 'View all work (' + items.length + ')' : 'Show featured only',icon('next'));
      }
      if (news) renderAlbum(visible);
      container.replaceChildren(...visible.map(workCard));
      if (news) setExpanded(false);
    }
    const categories = Object.keys(categoryNames).filter(key =>
      items.some(entry => entry.category === key)
    );
    if (news) {
      container.id = 'highlight-list';
      toggle = node('button', 'highlight-toggle');
      toggle.type = 'button';
      toggle.setAttribute('aria-controls', container.id);
      toggle.addEventListener('click', () => {
        const expand = toggle.getAttribute('aria-expanded') !== 'true';
        setExpanded(expand);
        // Follow the first revealed story rather than skipping to the end.
        const target = expand ? container.children[limit].querySelector('.card-open') : toggle;
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      });
      container.after(toggle);
      $('.timeline-link').hidden = !entries.some(yearOf);
      const covers = items.filter(item => item.category === 'Event' && item.images.length).slice(0,2);
      $('.timeline-stack').replaceChildren(...covers.map(item => {
        const img = node('img');
        img.alt = '';
        img.src = store.assetUrl(item.images[0]);
        return img;
      }));
    }
    const hasFeatured = !news && items.length > featuredCount;
    filters.hidden = !hasFeatured && categories.length < 2;
    filters.replaceChildren();
    const picker = node('button', 'category-picker');
    const label = node('span');
    const list = node('div', 'category-menu');
    list.hidden = true;
    list.id = news ? 'highlight-categories' : 'work-categories';
    list.setAttribute('role', 'menu');
    list.setAttribute('aria-label', filters.getAttribute('aria-label'));
    picker.type = 'button';
    picker.setAttribute('aria-haspopup', 'menu');
    picker.setAttribute('aria-controls', list.id);
    picker.setAttribute('aria-expanded', 'false');
    picker.append(label, icon('next'));
    filters.append(picker, list);

    const choices = hasFeatured ? ['featured', '', ...categories] : ['', ...categories];
    const names = { ...categoryNames, featured: 'Featured', '': news ? 'All highlights' : 'All work' };
    const options = choices.map(category => {
      const option = node('button', 'category-option');
      option.type = 'button';
      option.tabIndex = -1;
      option.value = category;
      option.setAttribute('role', 'menuitemradio');
      const count = category === 'featured' ? featuredCount
        : category ? items.filter(item => item.category === category).length : items.length;
      option.append(icon('check'), node('span', '', names[category]), node('small', '', String(count)));
      option.onclick = () => {
        dismiss(true);
        chooseCategory(category);
      };
      list.append(option);
      return option;
    });
    function chooseCategory(category) {
      label.textContent = names[category];
      for (const option of options) option.setAttribute('aria-checked', String(option.value === category));
      selectCategory(category);
    }
    function dismiss(restore) {
      list.hidden = true;
      picker.setAttribute('aria-expanded', 'false');
      if (restore) picker.focus({ preventScroll: true });
    }
    function positionMenu() {
      if (list.hidden) return;
      const { top, bottom } = picker.getBoundingClientRect();
      const below = window.innerHeight - bottom;
      const above = below < list.scrollHeight + 24 && top > below;
      list.classList.toggle('above', above);
      list.style.maxHeight = Math.max(100, (above ? top : below) - 24) + 'px';
    }
    function showMenu(option) {
      list.hidden = false;
      picker.setAttribute('aria-expanded', 'true');
      positionMenu();
      option.focus({ preventScroll: true });
      list.scrollTop = option.offsetTop - (list.clientHeight - option.offsetHeight) / 2;
    }
    picker.onclick = () => list.hidden ? showMenu(list.querySelector('[aria-checked=true]')) : dismiss(true);
    filters.onkeydown = event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const index = options.indexOf(event.target);
      const last = options.length - 1;
      switch (event.key) {
        case 'ArrowDown': showMenu(options[index === last ? 0 : index + 1]); break;
        case 'ArrowUp': showMenu(options[index <= 0 ? last : index - 1]); break;
        case 'Home': showMenu(options[0]); break;
        case 'End': showMenu(options[last]); break;
        case 'Escape': if (list.hidden) return; dismiss(true); break;
        case 'Tab': if (!list.hidden) dismiss(true); return;
        default: return;
      }
      event.preventDefault();
    };
    function dismissOutside(event) {
      if (!list.hidden && !filters.contains(event.target)) dismiss(false);
    }
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('focusin', dismissOutside);
    window.addEventListener('resize', positionMenu);
    chooseCategory(choices[0]);
  }

  function renderWork() {
    const work = entries.filter(entry => !highlights.has(entry.category));
    const news = entries.filter(entry => highlights.has(entry.category));
    renderCollection($('#work .filters'), grid, work);
    renderCollection($('#highlights .filters'), $('.highlight-list'), news);
    $('#highlights').hidden = $('.site-nav a[href="#highlights"]').hidden = !news.length;
    $('.empty-state').hidden = work.length > 0;
    $('.empty-state p').textContent = 'No work published yet.';
  }

  // Details and gallery
  const renderStory = storyReader(detail, node, icon);
  $('.close-detail').append(icon('close'));
  $('.gallery-prev').append(icon('prev'));
  $('.gallery-next').append(icon('next'));
  $('.close-detail').addEventListener('click', () => detail.close());
  detail.addEventListener('click', event => {
    if (event.target === detail) detail.close();
  });
  function player(button, area, label, ready, advance) {
    let timer, visible = false, paused = false;
    function sync() {
      clearTimeout(timer);
      const active = !paused && !reduced.matches;
      button.hidden = reduced.matches || !ready();
      button.setAttribute('aria-label', (active ? 'Pause ' : 'Play ') + label);
      button.replaceChildren(icon(active ? 'pause' : 'play'));
      if (active && visible && !document.hidden && ready()) {
        timer = setTimeout(() => { if (ready()) advance(); sync(); }, 3900);
      }
    }
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); },
      { threshold: .2 }).observe(area);
    reduced.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    detail.addEventListener('close', sync);
    button.onclick = () => { paused = !paused; sync(); };
    return { sync, pause() { paused = true; sync(); } };
  }
  const galleryPlayer = player($('.gallery-play'), gallery, 'gallery',
    () => detail.open && galleryImages.length > 1, () => showImage(photoIndex + 1));
  function stepPhoto(direction) {
    galleryPlayer.pause();
    showImage(photoIndex + direction);
  }
  $('.gallery-prev').onclick = () => stepPhoto(-1);
  $('.gallery-next').onclick = () => stepPhoto(1);
  let touch;
  gallery.addEventListener('touchstart', e => { touch = e.touches[0]; }, { passive: true });
  gallery.addEventListener('touchend', e => {
    if (!touch || galleryImages.length < 2) return;
    const end = e.changedTouches[0], dx = end.clientX - touch.clientX;
    if (Math.abs(dx) > Math.max(40, Math.abs(end.clientY - touch.clientY))) stepPhoto(dx < 0 ? 1 : -1);
    touch = null;
  });
  detail.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || galleryImages.length < 2 || event.target.closest('input,textarea,select,[contenteditable]')) return;
    if (event.key === 'ArrowLeft') stepPhoto(-1);
    if (event.key === 'ArrowRight') stepPhoto(1);
  });

  function showImage(index) {
    const total = galleryImages.length;
    gallery.hidden = total === 0;
    if (!total) {
      photo.removeAttribute('src');
      return;
    }
    const direction = index < photoIndex ? -1 : 1;
    photoIndex = (index + total) % total;
    const position = `${photoIndex + 1} / ${total}`;
    photo.alt = `${$('#detail-title').textContent} — ${position}`;
    const previous = photo.complete && photo.naturalWidth && detail.open && total > 1 && !reduced.matches
      ? photo.cloneNode() : null;
    photo.src = galleryImages[photoIndex];
    if (previous) {
      previous.alt = '';
      previous.className = 'outgoing';
      gallery.append(previous);
      previous.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateX(' + (-direction * 6) + '%)' }],
        { duration: 350 }).finished.finally(() => previous.remove());
      photo.animate([{ opacity: .15, transform: 'translateX(' + (direction * 8) + '%) scale(.98)' },
        { opacity: 1, transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.22,.61,.36,1)' });
    }
    $('.gallery-count').textContent = position;
    for (const control of gallery.querySelectorAll('.gallery-prev, .gallery-next, .gallery-count')) {
      control.hidden = total < 2;
    }
  }

  photo.addEventListener('error', () => {
    galleryImages.splice(photoIndex, 1);
    showImage(photoIndex);
    galleryPlayer.sync();
  });

  function visit(entry) {
    history.pushState({ fromPortfolio: true }, '', route(entry));
    openDetail(entry);
  }

  function openDetail(entry, initialPhoto = 0) {
    const meta = $('.detail .card-meta');
    meta.replaceChildren(...(entry ? metadata(entry) : []));
    meta.hidden = !entry;
    $('#detail-title').textContent = entry?.title || 'Work unavailable';
    showText('.detail-summary', entry ? entry.summary : 'This item may have been moved or unpublished.');
    const isStory = entry && !highlights.has(entry.category);
    showText('.detail-description', isStory ? '' : entry?.description);

    const tags = $('.detail .tags');
    tags.replaceChildren(...(entry?.tags || []).map(tag => node('li', '', tag)));
    tags.hidden = !tags.childElementCount;

    const links = $('.detail-links');
    links.replaceChildren();
    const url = store.assetUrl(entry?.link || '');
    const repo = store.assetUrl(entry?.repo || '');
    if (url) links.append(externalLink(url, entry.category === 'Project' ? 'Visit project' : 'Learn more'));
    if (repo) links.append(externalLink(repo, 'Source code', 'github'));
    if (entry) toolsForEntry?.(entry,links);
    links.hidden = !links.childElementCount;

    const images = (entry?.images || []).map(path => store.assetUrl(path)).filter(Boolean);
    const work = entries.filter(item => !highlights.has(item.category));
    const index = work.indexOf(entry);
    const next = isStory ? work[index + 1] : null;
    const previous = isStory ? work[index - 1] : null;
    function navigate(target) {
      if (!target) {
        history.replaceState(null, '', '#work');
        detail.close();
        $('#work').scrollIntoView({behavior:'instant'});
        return;
      }
      history.replaceState(history.state, '', route(target));
      openDetail(target);
    }
    renderStory(isStory ? entry : null, images, next, () => navigate(next),
      store.assetUrl(next?.images?.[0] || ''), previous ? () => navigate(previous) : null);
    galleryImages = isStory ? [] : images;
    showImage(initialPhoto);
    if (!detail.open) detail.showModal();
    else $('.close-detail').focus({ preventScroll: true });
    galleryPlayer.sync();
    syncAlbum();
    detail.scrollTop = 0;
    $('.slides').scrollLeft = 0;
    $('.detail-body').scrollTop = 0;
  }

  // Support sharing work by URL, including browser Back and Forward.
  function route(entry) {
    return `#work/${encodeURIComponent(entry.id)}`;
  }

  function followRoute() {
    if (location.hash.startsWith('#work/')) {
      openDetail(entries.find(entry => route(entry) === location.hash));
    } else if (detail.open) {
      detail.close();
    }
  }

  detail.addEventListener('close', () => {
    if (!location.hash.startsWith('#work/')) return;
    if (history.state?.fromPortfolio) history.back();
    else {
      const entry = entries.find(item => route(item) === location.hash);
      const section = highlights.has(entry?.category) ? '#highlights' : '#work';
      history.replaceState(null, '', section);
      $(section).scrollIntoView();
    }
  });

  async function load() {
    const retry = $('.empty-state button');
    retry.hidden = true;
    $('.empty-state p').textContent = 'Loading portfolio…';
    grid.setAttribute('aria-busy', 'true');
    try {
      const data = await store.loadPublic();
      entries = data.entries;
      if (new URLSearchParams(location.search).get('view') === 'timeline') return renderJourney(data.profile);
      renderProfile(data.profile);
      renderWork();
      enhanceProfile(data);
      toolsForEntry = discovery(entries, node, icon, visit, store.assetUrl);
      trackSections();
      window.addEventListener('hashchange', followRoute);
      followRoute();
      if (['#work', '#highlights', '#contact', '#about'].includes(location.hash)) {
        $(location.hash).scrollIntoView({ behavior: 'instant' });
      }
    } catch (error) {
      console.error(error);
      $('.empty-state p').textContent = location.protocol === 'file:'
        ? 'Open the site through GitHub Pages or run npm start in the project folder to preview it.'
        : 'The portfolio could not be loaded.';
      retry.hidden = false;
    } finally {
      grid.setAttribute('aria-busy', 'false');
    }
  }

  $('.empty-state button').addEventListener('click', load);
  load();
})();

// Coordinates match the original 1536 × 1024 desk drawing. Custom portraits stay static.
function animateDesk(image) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 1024;
  const c = canvas.getContext('2d');
  if (!c) return;
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'hero-art desk-motion';
  image.after(toggle);
  toggle.append(canvas);
  c.lineJoin = c.lineCap = 'round';
  const ink = '#101012';
  function stroke(path, width, color=ink, fill) {
    const shape = new Path2D(path);
    if (fill) { c.fillStyle=fill; c.fill(shape); }
    c.strokeStyle=color;
    c.lineWidth=width;
    c.stroke(shape);
  }
  function fan(t) {
    const blue = '#1246f5';
    // The stand curves behind the mug, leaving space for the steam.
    c.save();
    const stand = 'M125 559 C12 603 56 719 61 802';
    stroke(stand,34,ink);
    stroke(stand,15,blue);
    stroke('M60 800 L76 800 L90 840 L72 850 Z',8,ink,blue);
    stroke('M35 919 Q36 897 72 897 L95 897 L95 920Z',9,ink,blue);
    c.translate(119,488);
    c.scale(-1,1);
    c.rotate(.44);
    stroke('M-12 -103 L16 -103 C127 -100 128 101 18 104 L-12 104Z',11,ink,blue);
    c.translate(-14,0);
    c.scale(.84,1);
    function ring(radius, width, color, fill) {
      c.beginPath();
      c.arc(0,0,radius,0,Math.PI*2);
      if (fill) { c.fillStyle=fill; c.fill(); }
      c.lineWidth=width;
      c.strokeStyle=color;
      c.stroke();
    }
    ring(104,11,ink,'#f9fbff');
    c.save();
    c.rotate(t*5.4 + .22*Math.sin(2*t));
    for (let i=0;i<3;i++) {
      stroke('M-9 -7 C-70 -50 -31 -98 14 -87 C57 -77 22 -45 9 -4Z',5,ink,blue);
      c.rotate(Math.PI*2/3);
    }
    c.restore();
    ring(90,4,'#192349');
    for (let i=0;i<8;i++) {
      c.rotate(Math.PI/4);
      stroke('M0 20 V90',4,'#182447a0');
    }
    ring(20,7,ink,'white');
    c.restore();
    // The airflow passes above the sparkle towards the loose curls.
    for (let i=0;i<3;i++) {
      const u=(t*.86+i*.36)%1;
      c.save();
      c.translate(222+147*u,446+31*i-148*u);
      c.scale(-1,1);
      c.globalAlpha=.55*Math.sin(Math.PI*u)**2;
      stroke('M0 0 Q-50 -12 -91 -68',7,'#5584ff');
      c.restore();
    }
  }
  function hair(t) {
    // Keep the roots fixed. The ends lift in sequence as the breeze passes.
    const wave = phase => 12*Math.sin(5.4*t-phase)+5*Math.sin(9*t-phase);
    const right=wave(2), crown=wave(1), left=wave(0);
    c.fillStyle='#fdfdfd';
    c.fillRect(858,90,66,63);
    c.fillRect(585,30,103,53);
    c.fillRect(383,245,59,55);
    const black='#070707';
    stroke(`M826 150 Q894 ${150+right} ${887-right} ${103+right} Q919 ${145+right} 836 176Z`,5,black,black);
    stroke(`M731 111 C711 ${31+crown} 641 ${29+crown} ${604-crown} ${72+crown} Q669 ${34+crown} 691 96Z`,5,black,black);
    stroke(`M501 237 Q439 ${294+left} ${396+left*.4} ${257+left} Q412 ${329+left} 512 291Z`,6,black,black);
    stroke(`M480 254 Q429 ${292+left} 390 ${237+left}`,4,black);
  }
  function draw(t) {
    c.drawImage(image,0,0);
    fan(wind);
    hair(wind);
    c.fillStyle = '#fdfdfd';
    c.fillRect(94,604,112,157);
    for (let i=0;i<2;i++) {
      const u = t*2.35 + i*1.6;
      const x = 135 + 41*i, y = 626 + i*28 + Math.sin(u)*11;
      const sway = Math.sin(u)*14;
      const gradient = c.createLinearGradient(0,750,0,y);
      gradient.addColorStop(0,'#161619');
      gradient.addColorStop(.62,'#242429dc');
      gradient.addColorStop(1,'#38383918');
      stroke('M'+x+' 746 C'+(x+40+sway)+' 690 '+(x-53-sway)+' '+(y+48)+' '+(x+6+sway)+' '+y, 11-i*2, gradient);
    }
    // The back rises on the inhale while the chin, paws and books stay still.
    const lift = 9 - 9*Math.cos(t*1.9);
    stroke('M1058 765 Q'+(1129-lift*.25)+' '+(717-lift*2)+' 1202 789 L1176 813 L1091 818 Z',4,'#fcfcfc','#fcfcfc');
    stroke('M1058 765 C1090 '+(743-lift)+' 1162 '+(742-lift)+' 1198 786 Q1156 '+(828-lift)+' 1098 '+(795-lift)+' L1081 '+(754-lift),5,ink,ink);
    stroke('M1057 765 C1113 '+(733-lift)+' 1186 '+(749-lift)+' 1219 808',13);
    // Three alternating fingertip contacts, with a short rest between phrases.
    const pace = Math.min(1,Math.max(0,Math.sin(t*1.45)+.75)*2);
    const tap = i => pace*(1-Math.cos(t*14+i*2.1))*6;
    const a=tap(0), b=tap(1), d=tap(2);
    stroke('M671 823 Q718 727 803 784 Q844 789 850 842 L772 831 L679 839 Z',5,'white','white');
    stroke('M676 848 L671 824 Q724 '+(726-a)+' 800 784 Q838 783 854 831',14);
    stroke('M672 847 Q671 '+(865-a)+' 690 '+(859-a)+' Q705 '+(809-a)+' 733 795',14,ink,'white');
    stroke('M732 795 Q701 807 689 '+(846-b)+' Q692 '+(872-b)+' 716 '+(858-b)+' Q735 817 762 809',12,ink,'white');
    stroke('M762 809 Q737 814 715 '+(849-d)+' Q715 '+(877-d)+' 745 '+(859-d)+' L775 836 Q822 876 848 850',13,ink,'white');
    // A quick blink behind the glasses.
    const blink = Math.max(0,1-Math.abs(t%4.7-4.45)*10);
    for (const [x,y] of [[619,402],[719,380]]) {
      c.fillStyle='#fff';
      c.fillRect(x-18,y-20,36,41);
      c.beginPath();
      c.ellipse(x+lookX,y+lookY,11+blink*3,16-13*blink,-.36,0,Math.PI*2);
      c.fillStyle=ink;
      c.fill();
    }
    if (t < awakeUntil) {
      const open = Math.min(1,(awakeUntil-t)*4);
      for (const [x,y] of [[983,878],[1047,867]]) {
        c.fillStyle='white';
        c.beginPath(); c.ellipse(x,y,23,15,0,0,Math.PI*2); c.fill();
        c.fillStyle=ink;
        c.beginPath(); c.ellipse(x,y,11,4+open*10,0,0,Math.PI*2); c.fill();
        c.fillStyle='white';
        c.beginPath(); c.arc(x-3,y-5,3,0,Math.PI*2); c.fill();
      }
      c.save();
      c.translate(1160,655+15*Math.sin(6*t));
      stroke('M0 40 Q-65 -4 -28 -26 Q-11 -35 0 -10 Q18 -40 37 -21 Q62 3 0 40',5,ink,'#ff8099');
      c.restore();
    }
    if (t<refillUntil) {
      const fill=Math.min(1,(t+2.6-refillUntil)*1.4);
      c.fillStyle='#fcfcfd';
      c.beginPath(); c.ellipse(164,801,54,14,0,0,Math.PI*2); c.fill();
      c.beginPath(); c.ellipse(164,804-fill*3,45+fill*6,5+fill*7,0,0,Math.PI*2);
      c.fillStyle='#552b1d'; c.fill();
      c.save();
      c.translate(161,848);
      c.scale(1,Math.min(1,(refillUntil-t)*3,(t+2.6-refillUntil)*3));
      stroke('M0 39 Q-56 -9 -22 -23 Q-9 -29 0 -10 Q21 -40 33 -15 Q46 1 0 39',4,'#244df5','#244df5');
      c.restore();
    }
    if (t<flightUntil) {
      const u=1-(flightUntil-t)/1.8;
      c.fillStyle='#fdfdfd';
      c.fillRect(1221,145,224,174);
      c.save();
      c.translate(1332+660*Math.sin(u*Math.PI*2),240-158*Math.sin(u*Math.PI));
      c.rotate(-Math.sin(u*Math.PI)*.35);
      stroke('M-96 -3 L93 -65 L27 63 L-6 38 L-36 65 L-45 19 Z M-45 19 L93 -65 L-6 38 L-36 65',14,'#174bfb','#fff');
      c.restore();
    }
    if (document.documentElement.hasAttribute('data-night')) evening(t);
  }
  function evening(t) {
    c.save();
    c.globalCompositeOperation='multiply';
    const sky=c.createLinearGradient(0,0,0,1024);
    sky.addColorStop(0,'#8996d6'); sky.addColorStop(.85,'#ffd9b9'); sky.addColorStop(1,'#ddbaab');
    c.fillStyle=sky; c.fillRect(0,0,1536,1024);
    c.globalCompositeOperation='source-over';
    // A miniature skyline in the negative space above the books.
    for (let i=0;i<7;i++) {
      const x=1130+60*i, h=[104,139,88,180,161,97,206][i];
      c.fillStyle='#3b498f88'; c.fillRect(x,716-h,54,h);
      for (let w=0;w<2;w++) for (let y=728-h;y<705;y+=27) {
        if ((x+y+2*w)%4<2) { c.fillStyle='#fff3cb'; c.fillRect(x+w*21+9,y,12,14); }
      }
    }
    c.fillStyle='#626ba4'; c.fillRect(1128,715,408,12);
    stroke('M1356 752 L1463 625 L1378 520',21,ink);
    stroke('M1297 761 L1310 743 L1414 743 L1427 761Z',9,ink,'#ffbb6b');
    stroke('M1240 588 L1318 491 Q1348 470 1389 520 L1401 568 L1362 630 Z',10,ink,'#ffbb6b');
    c.globalCompositeOperation='screen';
    function glow(x,y,r,color) {
      const g=c.createRadialGradient(x,y,0,x,y,r);
      g.addColorStop(0,color); g.addColorStop(1,'transparent');
      c.fillStyle=g; c.fillRect(x-r,y-r,r*2,r*2);
    }
    glow(1270,633,340,'#ffb848ba');
    glow(600,573,310,'#86caff65');
    glow(545,663,104,'#fffabb99');
    for (let i=0;i<8;i++) glow(45+198*i,55+(i%3)*39,9+3*Math.sin(i+t*2),'white');
    c.restore();
  }
  let wind=0, speed=1, lookX=0, lookY=0, awakeUntil=0, refillUntil=0, flightUntil=0;
  let frame, visible=false, paused=false, time=0, last=0;
  function tick(now) {
    if (now-last>=32) {
      const delta=Math.min(60,now-last)/1000;
      time+=delta;
      wind+=delta*speed;
      last=now;
      draw(time);
    }
    frame=requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    image.hidden=true;
    toggle.disabled=motion.matches;
    toggle.setAttribute('aria-label',motion.matches ? 'Desk illustration' : paused ? 'Play desk animation' : 'Pause desk animation');
    toggle.title=motion.matches ? 'Desk illustration' : paused ? 'Play desk animation' : 'Pause desk animation, or try the cat (C), fan (F), mug (M) or plane (P)';
    if (visible && !paused && !document.hidden && !motion.matches && !document.querySelector('dialog[open]')) {
      last=performance.now();
      frame=requestAnimationFrame(tick);
    }
  }
  draw(0);
  function point(e) {
    const rect=canvas.getBoundingClientRect();
    const scale=Math.min(rect.width/1536,rect.height/1024);
    return [768+(e.clientX-rect.left-rect.width/2)/scale,512+(e.clientY-rect.top-rect.height/2)/scale];
  }
  const clamp=n=>Math.max(-1,Math.min(1,n));
  window.addEventListener('pointermove', e=>{
    if (!visible || paused || motion.matches) return;
    const [x,y]=point(e);
    lookX=clamp((x-700)/500)*10;
    lookY=clamp((y-400)/390)*9;
  },{passive:true});
  toggle.onclick=e=>{
    const [x,y]=point(e);
    if (motion.matches) return;
    if (!paused && e.detail && x<275 && y>325 && y<680) speed=speed===1 ? 1.8 : speed===1.8 ? .4 : 1;
    else if (!paused && e.detail && x<280 && y>=680) refillUntil=time+2.6;
    else if (!paused && e.detail && x>875 && x<1255 && y>685) awakeUntil=time+2.4;
    else if (!paused && e.detail && x>1120 && y<419) flightUntil=time+1.8;
    else { paused=!paused; sync(); }
  };
  toggle.setAttribute('aria-keyshortcuts','C F M P');
  toggle.addEventListener('keydown',event=>{
    if (paused || motion.matches || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    switch (event.key.toLowerCase()) {
      case 'f': speed=speed===1 ? 1.8 : speed===1.8 ? .4 : 1; break;
      case 'm': refillUntil=time+2.6; break;
      case 'c': awakeUntil=time+2.4; break;
      case 'p': flightUntil=time+1.8; break;
    }
  });
  new MutationObserver(()=>draw(time)).observe(document.documentElement,{attributes:true,attributeFilter:['data-night']});
  new IntersectionObserver(([entry])=>{ visible=entry.isIntersecting; sync(); }).observe(toggle);
  const dialogs=new MutationObserver(sync);
  for (const dialog of document.querySelectorAll('dialog')) dialogs.observe(dialog,{attributes:true,attributeFilter:['open']});
  document.addEventListener('visibilitychange',sync);
  motion.addEventListener('change',sync);
  sync();
}
