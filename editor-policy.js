// GitHub Pages project URLs share the owner's origin. Pin the expected
// repository on github.io and require a top-level secure page to edit.
export function settingsFor(url, topLevel = true) {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    && ['http:', 'https:'].includes(url.protocol);
  const user = url.hostname.match(/^([a-z\d-]+)\.github\.io$/i)?.[1];
  const parts = url.pathname.split('/').filter(Boolean);
  const project = parts.length > 1 ? parts[0] : url.hostname;
  const repository = user ? user + '/' + project : '';
  const allowed = topLevel && (local || url.protocol === 'https:');
  return { repository, branch: 'main', local, allowed };
}

export function checkLogin(options, settings) {
  if (!settings.allowed) throw new Error('Open the editor directly over HTTPS.');
  if (options.local) {
    if (!settings.local) throw new Error('Local previews require localhost.');
    return;
  }
  if (!options.copyOnly && !settings.local) throw new Error('Direct publishing is restricted to the local editor.');
}
