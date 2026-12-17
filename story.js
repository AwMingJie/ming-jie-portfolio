// Allow a short orientation pause, then about 250 words per minute.
export function slideDuration(text) {
  const words = text.match(/\S+/gu)?.length || 0;
  return Math.max(3200, Math.min(15000, 900 + words * 240));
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
  let auto = true, pending, fade, nextAction, previousTop = 0;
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
    track.scrollTo({ left: target.offsetLeft - slides[0].offsetLeft, behavior: reduced.matches ? 'instant' : 'smooth' });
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
    const text = Array.from(slides[active].querySelectorAll('h3,p,li > span:last-child'), el => el.textContent).join(' ');
    const duration = slideDuration(text);
    fill = dots.children[active].firstChild.animate(
      [{ backgroundPosition: 'right' }, { backgroundPosition: 'left' }],
      { duration, fill: 'forwards' }
    );
    timer = setTimeout(() => go(active + 1), duration);
  }

  function start() {
    if (playing || slides.length < 2 || reduced.matches || document.hidden) return;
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
  track.addEventListener('pointerdown', pause);
  track.addEventListener('wheel', event => {
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) pause();
  }, { passive: true });
  controls.addEventListener('focusin', e => { if (e.target !== play && playing) pause(); });
  document.addEventListener('visibilitychange', () => {
    clearTimeout(pending);
    if (document.hidden) stop();
    else update();
  });
  detail.addEventListener('close', () => {
    stop();
    auto = true;
    preparedCover = null;
    nextAction = null;
    cancelTransition();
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
    clearTimeout(pending);
    fade?.skipTransition?.();
    fade?.cancel?.();
    fade = null;
  }

  function transition() {
    clearTimeout(pending);
    if (fade || !nextAction || !detail.open) return;
    const action = nextAction;
    stop();
    if (reduced.matches) return action();
    // Replace the project under the old frame so there's no blank interval.
    let effect;
    if (document.startViewTransition) {
      effect = document.startViewTransition(() => {
        if (fade !== effect || !detail.open || nextAction !== action) return;
        action();
      });
    } else {
      action();
      if (!body.animate) return;
      effect = body.animate([{opacity: .68, transform: 'translateY(8px)'}, {opacity: 1, transform: 'none'}],
        {duration: 180, easing: 'ease-out'});
    }
    fade = effect;
    const release = () => {
      if (fade !== effect) return;
      fade = null;
      update();
    };
    effect.finished.then(release, release);
  }

  function atEnd() {
    return detail.scrollTop > 0 && detail.scrollHeight - detail.clientHeight - detail.scrollTop <= 2;
  }

  // Coalesce the final scroll events without holding the page at the bottom.
  detail.addEventListener('scroll', () => {
    const down = detail.scrollTop > previousTop;
    previousTop = detail.scrollTop;
    if (!atEnd()) {
      clearTimeout(pending);
      return;
    }
    if (down && nextAction && !fade && !reduced.matches && document.activeElement !== more) {
      clearTimeout(pending);
      pending = setTimeout(() => {
        if (atEnd() && !document.hidden && document.activeElement !== more) transition();
      }, 60);
    }
  }, { passive: true });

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
    play.hidden = reduced.matches;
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

  return function render(entry, images, next, onNext, nextCover) {
    clearTimeout(pending);
    const cover = preparedCover;
    preparedCover = null;
    if (nextCover && !navigator.connection?.saveData) {
      preparedCover = new Image();
      preparedCover.fetchPriority = 'low';
      preparedCover.src = nextCover;
      // Never block navigation on the network or on image decoding.
      preparedCover.decode?.().catch(() => {});
    }
    previousTop = 0;
    nextAction = next ? onNext : null;
    stop();
    active = -1;
    track.replaceChildren();
    dots.replaceChildren();
    progress.value = 0;
    detail.classList.toggle('reading', !!entry);
    story.hidden = !entry;
    find('.reader-label').textContent = entry?.title || '';
    const end = find('.takeaway');
    end.textContent = entry?.takeaway || '';
    end.hidden = !end.textContent;
    const notes = find('.project-notes');
    notes.hidden = !entry?.notes;
    notes.open = false;
    notes.querySelector('p').textContent = entry?.notes || '';
    more.hidden = !entry;
    more.onclick = null;
    more.replaceChildren();
    if (!entry) return;
    if (next) {
      more.append(node('span', '', 'Next up'), node('strong', '', next.title), icon('next'));
      more.onclick = transition;
    } else {
      more.append(node('strong', '', 'Back to work'), icon('prev'));
      more.onclick = () => detail.close();
    }
    const paragraphs = entry.description.trim().split(/\n\s*\n/).filter(Boolean);
    const titles = entry.slideTitles.split('\n').map(t => t.trim());
    const count = Math.max(paragraphs.length, images.length, entry.slideTitles.trim() ? titles.length : 0,
      entry.checks ? 3 : entry.process ? 2 : 0);
    story.hidden = !count;
    play.hidden = reduced.matches;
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
