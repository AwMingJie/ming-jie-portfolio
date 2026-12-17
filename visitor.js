import * as reader from './content.js';
import { storyReader } from './story.js';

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
    const about = Boolean(profile.headline || profile.about || profile.location || skills.length);
    $('#about').hidden = $('.site-nav a[href="#about"]').hidden = !about;
    showText('.about h3', profile.headline);
    showText('.about-copy', profile.about);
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
    const open = node('button', 'card-open');
    open.type = 'button';
    open.setAttribute('aria-haspopup', 'dialog');
    open.setAttribute('aria-label', `View ${entry.title}`);
    open.addEventListener('click', () => {
      history.pushState({ fromPortfolio: true }, '', route(entry));
      openDetail(entry);
    });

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

  function renderCollection(filters, container, items) {
    function selectCategory(category) {
      for (const button of filters.children) {
        button.setAttribute('aria-pressed', String(button.value === category));
      }
      const visible = items.filter(entry => !category || entry.category === category);
      container.replaceChildren(...visible.map(workCard));
    }
    const categories = Object.keys(categoryNames).filter(key =>
      items.some(entry => entry.category === key)
    );
    filters.hidden = categories.length < 2;
    filters.replaceChildren();
    for (const category of ['', ...categories]) {
      const button = node('button', '', categoryNames[category] || 'All');
      button.type = 'button';
      button.value = category;
      button.addEventListener('click', () => selectCategory(category));
      filters.append(button);
    }
    selectCategory('');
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
  $('.gallery-prev').addEventListener('click', () => showImage(photoIndex - 1));
  $('.gallery-next').addEventListener('click', () => showImage(photoIndex + 1));
  detail.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || galleryImages.length < 2) return;
    if (event.key === 'ArrowLeft') showImage(photoIndex - 1);
    if (event.key === 'ArrowRight') showImage(photoIndex + 1);
  });

  function showImage(index) {
    const total = galleryImages.length;
    gallery.hidden = total === 0;
    if (!total) {
      photo.removeAttribute('src');
      return;
    }
    photoIndex = (index + total) % total;
    const position = `${photoIndex + 1} / ${total}`;
    photo.alt = `${$('#detail-title').textContent} — ${position}`;
    photo.src = galleryImages[photoIndex];
    $('.gallery-count').textContent = position;
    for (const control of gallery.querySelectorAll('button, .gallery-count')) {
      control.hidden = total < 2;
    }
  }

  photo.addEventListener('error', () => {
    galleryImages.splice(photoIndex, 1);
    showImage(photoIndex);
  });

  function openDetail(entry) {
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
    links.hidden = !links.childElementCount;

    const images = (entry?.images || []).map(path => store.assetUrl(path)).filter(Boolean);
    const work = entries.filter(item => !highlights.has(item.category));
    const next = isStory ? work[work.indexOf(entry) + 1] : null;
    renderStory(isStory ? entry : null, images, next, () => {
      history.replaceState(history.state, '', route(next));
      openDetail(next);
    }, store.assetUrl(next?.images?.[0] || ''));
    galleryImages = isStory ? [] : images;
    showImage(0);
    if (!detail.open) detail.showModal();
    else $('.close-detail').focus({ preventScroll: true });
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
      renderProfile(data.profile);
      renderWork();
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
