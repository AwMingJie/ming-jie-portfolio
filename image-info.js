// Bound the input before asking the browser to allocate a full-resolution bitmap.
// These headers are a size check only. The browser still has to decode the file,
// and only the re-encoded canvas is retained.
export function imageSize(buffer, type) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const ascii = (offset, length) => String.fromCharCode(...bytes.subarray(offset, offset + length));
  const u16 = offset => view.getUint16(offset, true);
  const u24 = offset => u16(offset) + bytes[offset + 2] * 65536;
  if (bytes.length < 20) return [];
  if (type === 'image/png' && bytes.length >= 24 && bytes[0] === 137 && ascii(1, 3) === 'PNG' && ascii(12, 4) === 'IHDR') {
    return [view.getUint32(16), view.getUint32(20)];
  }
  if (type === 'image/gif' && /^GIF8[79]a$/.test(ascii(0, 6))) return [u16(6), u16(8)];
  if (type === 'image/webp' && bytes.length >= 30 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    switch (ascii(12, 4)) {
      case 'VP8X': return [1 + u24(24), 1 + u24(27)];
      case 'VP8L': return [1 + (u16(21) & 16383), 1 + ((u24(22) >> 6) & 16383)];
      case 'VP8 ': return [u16(26) & 16383, u16(28) & 16383];
    }
  }
  if (type === 'image/jpeg' && view.getUint16(0) === 0xffd8) {
    let offset = 2;
    while (offset + 9 <= bytes.length && bytes[offset] === 255) {
      if (bytes[offset + 1] === 255) { offset++; continue; }
      const marker = bytes[offset + 1];
      const length = view.getUint16(offset + 2);
      if (length < 2 || offset + length + 2 > bytes.length || marker === 218) break;
      if ([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207].includes(marker)) {
        return [view.getUint16(offset + 7), view.getUint16(offset + 5)];
      }
      offset += 2 + length;
    }
  }
  return [];
}

export async function checkImage(file) {
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type) ||
      !file.size || file.size > 8 * 1024 * 1024) {
    throw new Error('Choose a JPEG, PNG, WebP or GIF up to 8 MB.');
  }
  const [width, height] = imageSize(await file.arrayBuffer(), file.type);
  if (!width || !height) throw new Error('Could not verify the picture format. Export it as JPEG or PNG and try again.');
  if (width > 12000 || height > 12000 || width * height > 40000000) {
    throw new Error('Resize the picture to 40 megapixels or less, up to 12,000 pixels per side.');
  }
}
