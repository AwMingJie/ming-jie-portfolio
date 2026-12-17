// The public site is read-only. Both publication paths share this field allowlist.
export const imagePath = /^\/(?:assets|uploads)\/[\w-]+\.(?:webp|png|jpg|jpeg|gif)$/i;
const profileFields = {
  testimonials: 5000, credentials: 5000,
  name: 100, preferredName: 50, headline: 160, bio: 500, about: 5000, availability: 100,
  education: 1200, skills: 600, foundations: 1800, exploring: 500,
  location: 150, email: 254, github: 2048, linkedin: 2048, resume: 2048, avatar: 2048
};
const entryFields = {
  id: 128, title: 160, category: 24, date: 100, summary: 500,
  description: 10000, link: 2048, repo: 2048, slideTitles: 1200,
  process: 180, checks: 210, takeaway: 400, notes: 5000
};
const socialHosts = { github: 'github.com', linkedin: 'linkedin.com' };
const secretParam = /^(?:(?:access|refresh|id|private)[_-]?token|token|password|(?:client[_-]?)?secret|code[_-]?verifier|api[_-]?key|auth(?:orization)?|signature|sig|x-amz-.+|x-goog-.+)$/i;

export function linkUrl(value, field) {
  if (typeof value !== 'string' || !/^https:\/\/[^/]/i.test(value) || /[\s\\\x00-\x1f\x7f]/.test(value)) return '';
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return '';
    const host = socialHosts[field];
    if (host && (url.port || (url.hostname !== host && !url.hostname.endsWith('.' + host)))) return '';
    // Shared links may include credentials after a client-side route.
    for (const part of [url.search.slice(1), ...url.hash.slice(1).split('?')]) {
      for (const key of new URLSearchParams(part).keys()) {
        if (secretParam.test(key.trim())) return '';
      }
    }
    return url.href;
  } catch { return ''; }
}

export function assetUrl(path) {
  if (path === '/resume') return './resume.html';
  if (typeof path === 'string' && imagePath.test(path)) return '.' + path;
  return linkUrl(path);
}

export function images(model) {
  return new Set([model.profile.avatar, ...model.entries.flatMap(entry => entry.images)].filter(Boolean));
}

function text(value, max) {
  if (typeof value !== 'string' || value.length > max) throw new Error('Check field types and lengths in the portfolio.');
  return value;
}

function fields(source, limits) {
  return Object.fromEntries(Object.entries(limits).map(([key, max]) => [key, text(source?.[key] ?? '', max)]));
}

function list(values, max, length) {
  if (!Array.isArray(values) || values.length > max) throw new Error('Check the image and tag lists.');
  return values.map(value => text(value, length));
}

function checkLinks(source, keys) {
  for (const field of keys) {
    const value = source[field];
    if (!value || (field === 'resume' && value === '/resume')) continue;
    if (!linkUrl(value, field)) throw new Error('Use a public HTTPS link for ' + field + ' without credentials or signed parameters.');
  }
}

export function normalize(source, publicOnly = false) {
  if (!Number.isSafeInteger(source?.revision) || source.revision < 0 || !Array.isArray(source.entries)) {
    throw new Error('Check that portfolio.json belongs to this site.');
  }
  const profile = fields(source.profile, profileFields);
  for (const key of ['credentials','testimonials']) {
    for (const line of profile[key].split('\n').filter(s=>s.trim())) {
      const parts = line.split('|').map(s=>s.trim());
      if (parts.length!==3 || !parts.every(Boolean)) throw new Error(key==='credentials'
        ? 'Use Title | Issuer | HTTPS verification link for each credential.'
        : 'Use Quote | Author | Role for each testimonial.');
      if (key === 'credentials' && !linkUrl(parts[2])) throw new Error('Use a public HTTPS credential link without secrets.');
    }
  }
  if (!profile.name.trim()) throw new Error('Enter your name.');
  if (profile.email && !/^[^\s@]+@[^\s@]+$/.test(profile.email)) throw new Error('Check your contact email.');
  checkLinks(profile, ['github', 'linkedin', 'resume']);
  const entries = [];
  const ids = new Set();
  for (const item of source.entries) {
    if (publicOnly && item?.published !== true) continue;
    const entry = fields(item, entryFields);
    if (!/^[\w-]+$/.test(entry.id) || ids.has(entry.id) || !entry.title.trim() ||
        !['Project', 'Hackathon', 'Internship', 'Award', 'Event', 'Training', 'Community', 'Employment'].includes(entry.category)) {
      throw new Error('Check each entry’s ID, title and category.');
    }
    ids.add(entry.id);
    if (publicOnly && !['Project', 'Internship', 'Hackathon'].includes(entry.category)) {
      entry.process = entry.checks = entry.slideTitles = entry.takeaway = entry.notes = '';
    }
    entry.images = list(item.images ?? [], 12, 2048);
    entry.tags = list(item.tags ?? [], 20, 50);
    entry.published = item.published === true;
    checkLinks(entry, ['link', 'repo']);
    entries.push(entry);
  }
  const model = { revision: source.revision, profile, entries };
  for (const path of images(model)) {
    if (!imagePath.test(path)) throw new Error('Use the image uploader for every picture.');
  }
  return model;
}

export function publicModel(source) {
  const model = normalize(source, true);
  // Guard against accidental pastes. This is not a general secret detector.
  if (/github_pat_[\w]{20,}|gh[pousr]_[a-zA-Z0-9]{25,}|(?:glpat-|sk-proj-)[\w-]{20,}|-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|(?:AKIA|ASIA)[A-Z0-9]{16}/.test(JSON.stringify(model))) {
    throw new Error('Remove the possible secret from public content before publishing.');
  }
  return model;
}

export async function loadPublic() {
  const response = await fetch('./portfolio.json', { cache: 'no-cache', credentials: 'omit', redirect: 'error' });
  if (!response.ok) throw new Error('Could not open portfolio.json.');
  return publicModel(await response.json());
}
