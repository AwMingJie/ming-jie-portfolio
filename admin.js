(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const store = window.portfolioStore;
  const editor = $('editor');
  const form = $('editor-form');
  const field = name => form.elements.namedItem(name);
  const illustration = '/assets/hero.webp';
  let model;
  let editingProfile;
  let editingIndex;
  let images = [];
  let dirty = false;
  let busy = false;
  let toastTimer;
  let connected = false;
  let temporary = false;
  let idleTimer;
  let deadline;

  function expireSession() {
    if (!connected) return;
    connected = false;
    clearTimeout(idleTimer);
    store.request('/api/logout');
    const message = new Error('The GitHub session expired. Copy unsaved text, then reload and connect again.');
    showError(editor.open ? $('editor-error') : $('dashboard-error'), message);
    $('logout').textContent = 'Reload';
  }

  function extendSession() {
    if (!connected) return;
    if (deadline && Date.now() > deadline) return expireSession();
    clearTimeout(idleTimer);
    deadline = Date.now() + 15 * 60000;
    idleTimer = setTimeout(expireSession, 15 * 60000);
  }
  for (const type of ['keydown', 'pointerdown', 'input']) {
    window.addEventListener(type, event => { if (event.isTrusted) extendSession(); }, true);
  }
  window.addEventListener('pagehide', () => { if ($('token')) $('token').value = ''; });
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });

  function notify(message) {
    clearTimeout(toastTimer);
    $('toast').textContent = message;
    $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3000);
  }

  function showError(place, error) {
    place.textContent = error.message || 'Something went wrong. Try again.';
    if (error.status === 409) place.append(' Copy any unsaved changes before reloading.');
    place.hidden = false;
    place.scrollIntoView({ block: 'nearest' });
  }

  // Serialize edits so a second action never writes over an in-flight save.
  async function run(scope, button, label, action) {
    if (busy) return;
    const target = $(scope);
    const error = $(scope + '-error');
    const focus = document.activeElement;
    const previous = [...button.childNodes];
    const progress = document.createTextNode(label);
    error.hidden = true;
    busy = true;
    target.inert = true;
    $('logout').disabled = true;
    document.body.setAttribute('aria-busy', 'true');
    button.replaceChildren(progress);
    try {
      await action();
    } catch (reason) {
      showError(error, reason);
    } finally {
      target.inert = false;
      $('logout').disabled = false;
      document.body.removeAttribute('aria-busy');
      if (progress.parentNode && progress.data === label) button.replaceChildren(...previous);
      busy = false;
      if (focus && document.activeElement === document.body) focus.focus({ preventScroll: true });
    }
  }

  function confirmAction(title, message, action) {
    const dialog = $('confirm');
    $('confirm-title').textContent = title;
    $('confirm-message').textContent = message;
    $('confirm-action').textContent = action;
    dialog.returnValue = 'cancel';
    dialog.showModal();
    return new Promise(resolve => {
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm'), { once: true });
    });
  }

  // Login details are passed directly to the store. Never put a token in a URL or browser storage.
  function connect(local, copyOnly = false) {
    const auth = $('auth')?.elements;
    const repository = auth?.repository.value.trim() || store.defaults().repository;
    const branch = auth?.branch.value.trim() || 'main';
    const token = local || copyOnly ? '' : $('token').value.trim();
    if ($('token')) $('token').value = '';
    run('gate', copyOnly ? $('copy') : local ? $('local') : $('sign-in'), 'Connecting…', async () => {
      await store.request('/api/login', { method: 'POST', body: { repository, branch, token, local, copyOnly } });
      model = await store.request('/api/admin');
      temporary = copyOnly;
      if (temporary && /^[a-z0-9-]+\/[a-z0-9_.-]+$/i.test(repository)) {
        $('publish-link').href = 'https://github.com/' + repository;
        $('publish-link').hidden = false;
      }
      if (!local && !copyOnly) {
        connected = true;
        extendSession();
        const [owner, project] = repository.split('/');
        const host = owner.toLowerCase() + '.github.io';
        if (store.defaults().local) document.querySelector('.bar a').href = 'https://' + host + '/' + (project.toLowerCase() === host ? '' : project + '/');
      }
      $('environment').textContent = copyOnly
        ? 'Temporary copy only · Closing or refreshing this tab clears changes. Download the published items and upload the extracted files on GitHub.'
        : local
        ? 'Local preview · Changes are saved only in this browser. Download a copy for GitHub Pages.'
        : repository + ' · ' + branch + ' · Changes may take a few minutes to appear on GitHub Pages.';
      $('logout').textContent = copyOnly ? 'Discard copy' : local ? 'Exit preview' : 'Sign out';
      $('download').hidden = !local && !copyOnly;
      $('logout').hidden = false;
      $('gate').hidden = true;
      $('dashboard').hidden = false;
      render();
      $('edit-profile').focus({ preventScroll: true });
    });
  }

  $('auth')?.addEventListener('submit', event => {
    event.preventDefault();
    connect(false);
  });
  $('local').addEventListener('click', () => connect(true));
  $('copy').addEventListener('click', () => connect(false, true));
  $('direct')?.addEventListener('toggle', () => { if (!$('direct').open) $('token').value = ''; });
  $('logout').addEventListener('click', async () => {
    if (temporary && !await confirmAction('Discard temporary copy?', 'This clears all changes in this tab. Your live site will stay the same.', 'Discard')) return;
    temporary = false;
    try {
      await store.request('/api/logout', { method: 'POST' });
    } finally {
      location.reload();
    }
  });
  $('download').addEventListener('click', () => {
    run('dashboard', $('download'), 'Preparing…', () => store.downloadSite());
  });

  // Published order is the array order. A filter never changes the underlying array.
  function render() {
    const { profile, entries } = model;
    $('display-name').textContent = profile.name;
    $('headline').textContent = profile.headline;
    $('portrait').src = store.assetUrl(profile.avatar || illustration);
    $('portrait').classList.toggle('illustration', !profile.avatar || profile.avatar === illustration);
    const count = entries.filter(entry => entry.published).length;
    $('counts').textContent = count + ' published · ' + (entries.length - count) + ' hidden';
    renderList();
  }

  function resetFilter() {
    $('filter').value = 'all';
    $('search').value = '';
  }

  function renderList() {
    const query = $('search').value.toLowerCase().trim();
    const status = $('filter').value;
    const filtered = Boolean(query || status !== 'all');
    const entries = model.entries;
    const list = $('entries');
    list.replaceChildren();
    $('list-tip').textContent = (filtered ? 'Clear filters to reorder entries.' : 'Use the arrows to reorder entries.')
      + (temporary ? ' Only published items go in the download. Hidden items disappear when you leave.'
        : ' Hidden entries stay in this browser. Previously published content may remain in Git history.');

    entries.forEach((entry, index) => {
      if (status !== 'all' && entry.published !== (status === 'published')) return;
      const keywords = [entry.title, entry.category, entry.date, ...(entry.tags || [])].join(' ').toLowerCase();
      if (!keywords.includes(query)) return;

      const row = $('entry-row').content.firstElementChild.cloneNode(true);
      const image = row.querySelector('img');
      if (entry.images?.[0]) {
        image.hidden = false;
        image.onerror = () => { image.hidden = true; };
        image.src = store.assetUrl(entry.images[0]);
      }
      row.querySelector('h3').textContent = entry.title;
      row.querySelector('p').textContent = [entry.category, entry.date].filter(Boolean).join(' · ');
      row.querySelector('.state').textContent = entry.published ? 'Published' : 'Hidden';
      row.dataset.index = index;
      const labels = { up: 'Move up', down: 'Move down', edit: 'Edit', delete: 'Delete', visibility: 'Publish' };
      for (const button of row.querySelectorAll('button')) {
        const action = button.dataset.action;
        button.title = labels[action];
        button.setAttribute('aria-label', labels[action] + ' ' + entry.title);
        if (action === 'up' || action === 'down') {
          button.disabled = filtered || (action === 'up' ? index === 0 : index === entries.length - 1);
        }
        if (action === 'visibility') {
          button.title = entry.published ? 'Hide from portfolio' : 'Publish on portfolio';
          button.setAttribute('aria-checked', String(entry.published));
        }
        button.addEventListener('click', () => rowAction(action, index));
      }
      list.append(row);
    });
    $('empty').hidden = list.childElementCount > 0;
    $('empty-heading').textContent = filtered ? 'No matching entries' : 'No entries yet';
    $('empty-message').textContent = filtered
      ? 'Try another search or visibility filter.'
      : 'Add a project, hackathon, internship or award to get started.';
    $('clear-search').hidden = !filtered;
  }

  $('search').addEventListener('input', renderList);
  $('filter').addEventListener('change', renderList);
  $('clear-search').addEventListener('click', () => { resetFilter(); renderList(); });

  async function save(changes) {
    model = await store.request('/api/admin', { method: 'PUT', body: { ...model, ...changes } });
  }

  function updateList(entries, message, focusAfterSave) {
    run('dashboard', $('counts'), 'Saving…', async () => {
      await save({ entries });
      render();
      notify(message);
      if (focusAfterSave) requestAnimationFrame(focusAfterSave);
    });
  }

  async function rowAction(action, index) {
    const entries = [...model.entries];
    const entry = entries[index];
    if (action === 'edit') return openEditor(false, index);
    if (action === 'delete') {
      if (!await confirmAction('Delete entry?', '“' + entry.title + '” will be removed from your portfolio.', 'Delete')) return;
      entries.splice(index, 1);
      return updateList(entries, 'Entry deleted.');
    }

    let next = index;
    let message;
    if (action === 'visibility') {
      entries[index] = { ...entry, published: !entry.published };
      message = entry.published ? 'Entry hidden.' : 'Entry published.';
    } else {
      next += action === 'up' ? -1 : 1;
      if (next < 0 || next >= entries.length) return;
      [entries[index], entries[next]] = [entries[next], entries[index]];
      message = 'Order saved.';
    }
    updateList(entries, message, () => {
      const row = $('entries').querySelector('[data-index="' + next + '"]');
      const control = row?.querySelector('[data-action="' + action + '"]:enabled') || row?.querySelector('.visibility');
      control?.focus({ preventScroll: true });
    });
  }

  function updateStoryFields() {
    $('story-fields').hidden = !['Project','Hackathon','Internship'].includes(field('category').value);
  }
  field('category').addEventListener('change', updateStoryFields);

  // The editor works on a copy until a successful save.
  function updateResume() {
    const custom = $('resume-mode').value === 'custom';
    $('resume-custom').hidden = field('resume').disabled = !custom;
  }

  function openEditor(profile, index = -1) {
    editingProfile = profile;
    editingIndex = index;
    const item = profile ? model.profile : model.entries[index];
    images = profile ? [item.avatar || illustration] : [...(item?.images || [])];
    dirty = false;
    form.reset();
    for (const input of form.querySelectorAll('input, textarea, select')) input.setCustomValidity('');
    for (const group of form.querySelectorAll('fieldset')) {
      group.disabled = group.hidden = group.id.startsWith('profile') !== profile;
    }
    if (item) {
      for (const input of form.querySelectorAll('[name]:enabled')) {
        const value = item[input.name];
        if (typeof value === 'string') input.value = value;
      }
    }
    $('story-fields').open = false;
    updateStoryFields();
    $('publish-control').hidden = field('published').disabled = profile;
    field('published').checked = item?.published ?? false;
    field('tags').value = item?.tags?.join(', ') || '';
    const resume = item?.resume;
    $('resume-mode').value = !resume ? 'off' : resume === '/resume' ? 'auto' : 'custom';
    field('resume').value = resume && resume !== '/resume' ? resume : '';
    updateResume();
    $('editor-title').textContent = profile ? 'Edit profile' : item ? 'Edit entry' : 'Add entry';
    $('save').textContent = item ? 'Save changes' : 'Add entry';
    $('photo-label').textContent = profile ? 'Homepage image' : 'Images';
    $('picker').multiple = !profile;
    $('photo-info').textContent = profile
      ? 'A landscape photo or illustration works best.'
      : 'Add up to 12 images. The first image is the cover.';
    renderPhotos();
    $('editor-error').hidden = true;
    editor.showModal();
    editor.querySelector('.editor-scroll').scrollTop = 0;
    field(profile ? 'name' : 'title').focus({ preventScroll: true });
  }

  $('resume-mode').addEventListener('change', updateResume);
  $('edit-profile').addEventListener('click', () => openEditor(true));
  $('new-entry').addEventListener('click', () => openEditor(false));
  form.addEventListener('input', event => {
    if (event.target === $('picker')) return;
    event.target.setCustomValidity('');
    dirty = true;
  });

  async function closeEditor() {
    if (busy) return;
    if (dirty && !await confirmAction('Discard changes?', 'Your unsaved changes will be lost.', 'Discard')) return;
    await store.request('/api/discard');
    dirty = false;
    editor.close();
  }

  $('close').addEventListener('click', closeEditor);
  $('cancel').addEventListener('click', closeEditor);
  editor.addEventListener('cancel', event => { event.preventDefault(); closeEditor(); });
  window.addEventListener('beforeunload', event => {
    if (dirty || (busy && model) || (temporary && model)) {
      event.preventDefault();
      event.returnValue = true;
    }
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    for (const name in data) data[name] = data[name].trim();
    const required = editingProfile ? 'name' : 'title';
    if (!data[required]) field(required).setCustomValidity('Enter a value.');
    for (const link of form.querySelectorAll('[data-link]:enabled')) {
      const value = link.value.trim();
      if ((link.required || value) && !store.linkUrl(value, link.name)) {
        link.setCustomValidity('Use a public HTTPS link for ' + link.name + ' without credentials or signed parameters.');
      }
    }
    if (!editingProfile) {
      data.tags = data.tags.split(',').map(tag => tag.trim()).filter(Boolean);
      if (data.tags.length > 20 || data.tags.some(tag => tag.length > 50)) {
        field('tags').setCustomValidity('Use up to 20 tags of at most 50 characters each.');
      }
    }
    if (!form.reportValidity()) return;

    run('editor', $('save'), 'Saving…', async () => {
      if (editingProfile) {
        const mode = $('resume-mode').value;
        data.resume = mode === 'auto' ? '/resume' : mode === 'off' ? '' : data.resume;
        await save({ profile: { ...model.profile, ...data, avatar: images[0] } });
      } else {
        const entries = [...model.entries];
        const original = entries[editingIndex];
        const id = original?.id || crypto.randomUUID();
        const entry = { ...original, ...data, id, published: field('published').checked, images };
        if ($('story-fields').hidden) {
          for (const input of $('story-fields').querySelectorAll('[name]')) entry[input.name] = '';
        }
        if (original) entries[editingIndex] = entry;
        else entries.unshift(entry);
        await save({ entries });
        if (!original) resetFilter();
      }
      dirty = false;
      editor.close();
      render();
      notify(temporary ? 'Updated this tab only.' : editingProfile ? 'Profile saved.' : field('published').checked ? 'Entry saved.' : 'Hidden entry saved in this browser.');
    });
  });

  // Uploaded files stay staged until the user saves the entry or profile.
  function changePhotos(next) {
    images = next;
    dirty = true;
    renderPhotos();
  }

  function renderPhotos() {
    const gallery = $('gallery');
    gallery.replaceChildren();
    images.forEach((source, index) => {
      const card = document.createElement('div');
      card.className = editingProfile ? 'photo hero' : 'photo';
      const preview = document.createElement('img');
      preview.src = store.assetUrl(source);
      preview.alt = editingProfile ? 'Homepage image preview' : 'Image ' + (index + 1);
      card.append(preview);
      if (!editingProfile) {
        const actions = document.createElement('div');
        const cover = document.createElement(index ? 'button' : 'span');
        cover.textContent = index ? 'Set cover' : 'Cover';
        if (index) {
          cover.type = 'button';
          cover.className = 'text-link';
          cover.addEventListener('click', () => changePhotos([source, ...images.filter((_, i) => i !== index)]));
        }
        const remove = $('close').cloneNode(true);
        remove.removeAttribute('id');
        remove.classList.add('danger');
        remove.setAttribute('aria-label', 'Remove image ' + (index + 1));
        remove.addEventListener('click', () => changePhotos(images.filter((_, i) => i !== index)));
        actions.append(cover, remove);
        card.append(actions);
      }
      gallery.append(card);
    });
    $('restore').hidden = !editingProfile || images[0] === illustration;
    $('upload').disabled = !editingProfile && images.length >= 12;
    $('upload-label').textContent = editingProfile ? 'Replace image' : 'Choose images or drop them here';
  }

  async function upload(files) {
    if (!files.length || busy) return;
    await run('editor', $('upload-label'), 'Preparing images…', async () => {
      if (editingProfile && files.length !== 1) throw new Error('Select one homepage image.');
      if (!editingProfile && images.length + files.length > 12) throw new Error('Choose up to 12 images per entry.');
      for (const file of files) {
        if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
          throw new Error('Choose JPEG, PNG, WebP or GIF images.');
        }
        if (file.size > 8 * 1024 * 1024) throw new Error(file.name + ' is over 8 MB.');
      }
      for (const file of files) {
        const { url } = await store.request('/api/upload', { method: 'POST', body: file });
        changePhotos(editingProfile ? [url] : [...images, url]);
      }
    });
  }

  $('upload').addEventListener('click', () => $('picker').click());
  $('picker').addEventListener('change', () => {
    const files = [...$('picker').files];
    $('picker').value = '';
    upload(files);
  });
  $('restore').addEventListener('click', () => changePhotos([illustration]));
  $('upload').addEventListener('dragover', event => {
    event.preventDefault();
    $('upload').classList.add('over');
  });
  $('upload').addEventListener('dragleave', () => $('upload').classList.remove('over'));
  $('upload').addEventListener('drop', event => {
    event.preventDefault();
    $('upload').classList.remove('over');
    upload([...event.dataTransfer.files]);
  });

  if (window.top !== window.self) {
    showError($('gate-error'), new Error('Open the editor in its own tab to continue.'));
    return;
  }
  if (location.protocol === 'file:') {
    showError($('gate-error'), new Error('Open the site through GitHub Pages or start the local preview with npm start.'));
    return;
  }
  if (!store) {
    showError($('gate-error'), new Error('The editor could not load. Reload the page and try again.'));
    return;
  }
  const defaults = store.defaults();
  if (!defaults.allowed || !window.isSecureContext) {
    showError($('gate-error'), new Error('Open this site directly over HTTPS to edit your portfolio.'));
    return;
  }
  const localEditor = defaults.local && !!window.connectLocal;
  $('local-access').hidden = !localEditor;
  $('github-intro').hidden = localEditor;
  if (localEditor) $('direct').hidden = false;
})();
