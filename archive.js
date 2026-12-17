import { publicModel, images } from './content.js';

// Ship the editor separately from the visitor scripts. Never copy local drafts.
export const files = [
  'index.html', 'resume.html', 'base.css', 'visitor.css', 'resume.css',
  'visitor.js', 'resume.js', 'content.js', 'story.css', 'story.js',
  'admin.html', 'admin.css', 'admin.js', 'store.js', 'editor-policy.js', 'image-info.js', 'archive.js',
  'assets/logo.svg', 'assets/hero.webp', 'fonts/dm-sans-latin.woff2', 'fonts/OFL.txt'
];

export async function publication(source, uploads, read) {
  const model = publicModel(source);
  const paths = new Set([...files, ...Array.from(images(model), path => path.slice(1))]);
  const entries = new Map([
    ['.nojekyll', new Blob()],
    ['portfolio.json', new Blob([JSON.stringify(model, null, 2) + '\n'])]
  ]);
  for (const path of paths) {
    let data = path.startsWith('uploads/') && uploads.get('/' + path);
    if (!data) data = await read(path);
    if (path === 'admin.html') {
      const html = (await data.text())
        .replace(/^.*data-editor-only.*\r?\n/gm, '')
        .replace(/<details id="direct"[\s\S]*?<\/details>/, '')
        .replace(' https://api.github.com', '');
      if (/type="password"|api\.github\.com|github_pat_|local-publish\.js/.test(html)) throw new Error('Unsafe editor export.');
      data = new Blob([html]);
    }
    if (path === 'index.html' || path === 'resume.html') {
      let html = (await data.text()).replace(/^.*data-editor-only.*\r?\n/gm, '');
      if (/store\.js|github\.js|api\.github\.com/.test(html)) throw new Error('Check visitor HTML before publishing.');
      if (path === 'index.html') {
        // Link previews and search crawlers may not run the visitor script.
        const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
          .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
        const { name, headline, bio } = model.profile;
        html = html.replace(/<title>[\s\S]*?<\/title>/, () => '<title>' + escape(name) + ' — Portfolio</title>')
          .replace(/<meta name="description" content="[^"]*">/, () =>
            '<meta name="description" content="' + escape(bio || headline || name) + '">');
      }
      data = new Blob([html]);
    }
    entries.set(path, data);
  }
  return entries;
}

export async function download(model, uploads) {
  const entries = await publication(model, uploads, async path => {
    const response = await fetch('./' + path, { cache: 'no-cache', credentials: 'omit', redirect: 'error' });
    if (!response.ok) throw new Error('Could not include ' + path + ' in the download.');
    return response.blob();
  });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(await zip(entries));
  link.download = 'portfolio.zip';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

// ZIP STORE method. The large files (WebP and WOFF2) are already compressed.
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
  return n;
});

export async function zip(entries) {
  const contents = [], directory = [];
  let offset = 0, size = 0;
  const encoder = new TextEncoder();
  const now = new Date();
  const date = (now.getFullYear() - 1980) << 9 | (now.getMonth() + 1) << 5 | now.getDate();
  const time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1;
  for (const [path, blob] of entries) {
    const name = encoder.encode(path);
    let crc = 0xffffffff;
    for (const byte of new Uint8Array(await blob.arrayBuffer())) {
      crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
    }
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x800, true);
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, ~crc, true);
    local.setUint32(18, blob.size, true);
    local.setUint32(22, blob.size, true);
    local.setUint16(26, name.length, true);
    contents.push(local, name, blob);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    new Uint8Array(central.buffer, 6, 26).set(new Uint8Array(local.buffer, 4));
    central.setUint32(42, offset, true);
    directory.push(central, name);
    offset += 30 + name.length + blob.size;
    size += 46 + name.length;
  }
  if (offset + size >= 0xffffffff || entries.size >= 65535) throw new Error('Site is too large to export.');
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.size, true);
  end.setUint16(10, entries.size, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...contents, ...directory, end], { type: 'application/zip' });
}
