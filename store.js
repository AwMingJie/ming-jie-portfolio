import { assetUrl as publicUrl, linkUrl, images, normalize, publicModel } from './content.js';
import { checkLogin, settingsFor } from './editor-policy.js';
// This module belongs to the editor and local preview only.
window.portfolioStore = (() => {
  'use strict';
  const isLocal = settingsFor(location).local;
  const previews = new Map();
  const pending = new Map();
  let session;

  function defaults() {
    return settingsFor(location, window.top === window.self);
  }

  function assetUrl(path) {
    return previews.get(path) || publicUrl(path);
  }

  function remember(path, blob) {
    if (!previews.has(path)) previews.set(path, URL.createObjectURL(blob));
  }

  function clearSession() {
    session?.remote?.close();
    session = null;
    for (const url of previews.values()) URL.revokeObjectURL(url);
    previews.clear();
    pending.clear();
  }

  async function published() {
    const response = await fetch('./portfolio.json', { cache: 'no-cache', credentials: 'omit', redirect: 'error' });
    if (!response.ok) throw new Error('Could not open portfolio.json.');
    return normalize(await response.json());
  }

  // A local preview lives in IndexedDB under this origin and folder. One
  // transaction stores both the document and its image blobs, never credentials.
  // Keep the personalised preview separate from the previous sample site's drafts.
  async function localData(next, key = 'site:aw-ming-jie') {
    const folder = new URL('.', location.href).pathname;
    return new Promise((resolve, reject) => {
      const open = indexedDB.open('portfolio:' + folder, 1);
      open.onupgradeneeded = () => open.result.createObjectStore('preview');
      open.onerror = () => reject(new Error('Allow site storage to edit the local preview.'));
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('preview', next ? 'readwrite' : 'readonly');
        const store = tx.objectStore('preview');
        const get = store.get(key);
        get.onsuccess = () => {
          if (!next) return;
          const previous = get.result?.model?.revision ?? get.result?.revision;
          const revision = next.model?.revision ?? next.revision;
          if (previous !== undefined && previous !== revision - 1) {
            reject(conflict());
            tx.abort();
          } else store.put(next, key);
        };
        tx.oncomplete = () => { db.close(); resolve(get.result); };
        tx.onabort = () => {
          db.close();
          reject(new Error('Could not store changes. Check browser storage space.'));
        };
      };
    });
  }

  function conflict() {
    return Object.assign(new Error('This portfolio has changed. Reload to get the latest version.'), { status: 409 });
  }

  async function loadPublic() {
    const local = isLocal && await localData().catch(() => null);
    const model = publicModel(local ? local.model : await published());
    if (local) for (const path of images(model)) {
      if (local.files.has(path)) remember(path, local.files.get(path));
    }
    return model;
  }

  async function login(options) {
    clearSession();
    checkLogin(options, defaults());
    if (options.copyOnly) {
      // Public copy mode has no GitHub connection or persistent browser state.
      session = { files: new Map(), model: await published(), temporary: true };
    } else if (options.local) {
      const copy = await localData();
      const files = copy?.files || new Map();
      for (const [path, blob] of files) remember(path, blob);
      session = { files, model: copy ? normalize(copy.model) : await published() };
    } else {
      if (!window.connectLocal) throw new Error('Use the local development editor for direct publishing.');
      const remote = await window.connectLocal(options);
      const model = normalize(await remote.read());
      const draftKey = JSON.stringify([remote.account, options.repository.toLowerCase(), options.branch]);
      const drafts = await localData(null, draftKey);
      const saved = new Set(model.entries.map(entry => entry.id));
      for (const { index, entry } of drafts?.items || []) {
        if (!saved.has(entry.id)) model.entries.splice(index, 0, { ...entry, published: false });
      }
      const files = drafts?.files || new Map();
      const editorModel = normalize(model);
      for (const path of images(editorModel)) {
        if (!path.startsWith('/uploads/')) continue;
        if (!files.has(path)) files.set(path, await remote.image(path));
        remember(path, files.get(path));
      }
      session = { remote, files, model: editorModel, draftKey, draftRevision: drafts?.revision ?? 0 };
    }
    return { authenticated: true };
  }

  async function upload(file) {
    const { checkImage } = await import('./image-info.js');
    await checkImage(file);
    let bitmap;
    try { bitmap = await createImageBitmap(file); }
    catch { throw new Error('Could not read that image. Try a different file.'); }
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.88));
    if (!blob) throw new Error('Could not prepare the image.');
    const path = '/uploads/' + crypto.randomUUID() + (blob.type === 'image/webp' ? '.webp' : '.png');
    pending.set(path, blob);
    remember(path, blob);
    return { url: path };
  }

  async function save(body) {
    if (body.revision !== session.model.revision) throw conflict();
    const model = normalize({ revision: body.revision + 1, profile: body.profile, entries: body.entries });
    publicModel(model);
    const used = images(model);
    const files = new Map([...session.files, ...pending].filter(([path]) => used.has(path)));
    if (session.remote) {
      // Keep hidden entries and their pictures on this browser. Save a local
      // copy before removing any public item, including legacy hidden ones.
      const items = model.entries.map((entry, index) => ({ index, entry })).filter(item => !item.entry.published);
      const hidden = new Set(items.flatMap(item => item.entry.images));
      const drafts = { items, files: new Map([...files].filter(([path]) => hidden.has(path))),
        revision: session.draftRevision + 1 };
      const prior = await localData(drafts, session.draftKey);
      const current = session;
      current.draftRevision = drafts.revision;
      try {
        await current.remote.save(model, files);
      } catch (error) {
        // Restore the old drafts if the GitHub write failed, so a failed
        // publication or branch conflict cannot discard a draft.
        const restore = { items: prior?.items || [], files: prior?.files || new Map(), revision: drafts.revision + 1 };
        await localData(restore, current.draftKey);
        current.draftRevision = restore.revision;
        throw error;
      }
    } else if (!session.temporary) {
      await localData({ model, files });
    }
    session.files = files;
    session.model = model;
    pending.clear();
    for (const [path, url] of previews) {
      if (used.has(path)) continue;
      URL.revokeObjectURL(url);
      previews.delete(path);
    }
    return structuredClone(model);
  }

  async function request(path, { method = 'GET', body } = {}) {
    if (path === '/api/login') return login(body);
    if (path === '/api/logout') { clearSession(); return {}; }
    if (!session) throw Object.assign(new Error('Please sign in again.'), { status: 401 });
    if (path === '/api/discard') {
      for (const key of pending.keys()) {
        URL.revokeObjectURL(previews.get(key));
        previews.delete(key);
      }
      pending.clear();
      return {};
    }
    if (path === '/api/upload') return upload(body);
    if (path === '/api/admin' && method === 'PUT') return save(body);
    if (path === '/api/admin') return structuredClone(session.model);
    throw new Error('Unknown editor operation.');
  }

  async function downloadSite() {
    if (!session?.files || session.remote) throw new Error('Open the local preview first.');
    const { download } = await import('./archive.js');
    await download(session.model, session.files);
  }

  window.addEventListener('pagehide', clearSession);
  return { assetUrl, linkUrl, defaults, loadPublic, request, downloadSite };
})();
