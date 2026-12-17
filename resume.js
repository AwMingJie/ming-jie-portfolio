import * as reader from './content.js';

const main = document.querySelector('main');
const store = window.portfolioStore || reader;

function append(parent, tag, text, href) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (href) element.href = href;
  parent.append(element);
  return element;
}

store.loadPublic().then(({ profile, entries }) => {
  if (profile.resume !== '/resume') {
    main.textContent = 'The automatic résumé is unavailable.';
    return;
  }
  main.replaceChildren();
  document.title = profile.name + ' — Resume';
  const header = append(main, 'header');
  append(header, 'h1', profile.name);
  if (profile.headline) append(header, 'strong', profile.headline);
  const address = append(header, 'address');
  if (profile.location) append(address, 'span', profile.location);
  if (profile.email) append(address, 'a', profile.email, 'mailto:' + encodeURIComponent(profile.email).replace('%40', '@'));
  for (const [key, title] of [['github', 'GitHub'], ['linkedin', 'LinkedIn']]) {
    const url = store.assetUrl(profile[key]);
    if (url) append(address, 'a', title, url);
  }
  if (profile.bio) append(header, 'p', profile.bio);

  for (const [field, label] of [['education', 'Education'], ['skills', 'Technical skills']]) {
    const lines = [profile[field], field === 'skills' && profile.foundations].filter(Boolean).join('\n');
    if (!lines) continue;
    const section = append(main, 'section');
    append(section, 'h2', label);
    for (const line of lines.split('\n').filter(Boolean)) append(section, 'p', line);
  }
  const sections = { Internship: 'Experience', Project: 'Projects', Hackathon: 'Hackathons',
    Award: 'Awards', Training: 'Training', Community: 'Community', Employment: 'Other experience', Event: 'Industry events' };
  for (const [category, title] of Object.entries(sections)) {
    const items = entries.filter(e => e.category === category);
    if (!items.length) continue;
    const section = append(main, 'section');
    append(section, 'h2', title);
    for (const entry of items) {
      const article = append(section, 'article');
      const row = append(article, 'div');
      row.className = 'item-title';
      append(append(row, 'h3'), 'a', entry.title, './index.html#work/' + encodeURIComponent(entry.id));
      if (entry.date) append(row, 'span', entry.date);
      const text = entry.summary || entry.description;
      if (text) append(article, 'p', text);
      if (entry.tags.length) append(article, 'small', entry.tags.join(' · '));
    }
  }
  const button = document.querySelector('button');
  button.hidden = false;
  button.addEventListener('click', () => window.print());
}).catch(() => { main.textContent = 'Could not load the resume. Please refresh the page.'; });
