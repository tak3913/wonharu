import { limits } from '../public/js/daylog/config.js';

export function validWebp(body) {
  if (!Buffer.isBuffer(body) || body.length < 26 || body.toString('ascii', 0, 4) !== 'RIFF'
    || body.readUInt32LE(4) !== body.length - 8 || body.toString('ascii', 8, 12) !== 'WEBP') return false;
  let imageChunks = 0;
  for (let offset = 12; offset < body.length;) {
    if (offset + 8 > body.length) return false;
    const type = body.toString('ascii', offset, offset + 4);
    const size = body.readUInt32LE(offset + 4);
    const start = offset + 8;
    offset = start + size + (size % 2);
    if (offset > body.length) return false;
    let width, height;
    if (type === 'VP8X') {
      if (size !== 10 || body[start] & 0x0e) return false;
      width = body.readUIntLE(start + 4, 3) + 1;
      height = body.readUIntLE(start + 7, 3) + 1;
    } else if (type === 'VP8 ') {
      if (size < 10 || body.readUIntLE(start + 3, 3) !== 0x2a019d) return false;
      width = body.readUInt16LE(start + 6) & 0x3fff;
      height = body.readUInt16LE(start + 8) & 0x3fff;
      imageChunks++;
    } else if (type === 'VP8L') {
      if (size < 5 || body[start] !== 0x2f) return false;
      const dimensions = body.readUInt32LE(start + 1);
      width = (dimensions & 0x3fff) + 1;
      height = ((dimensions >>> 14) & 0x3fff) + 1;
      imageChunks++;
    } else if (type !== 'ALPH' && type !== 'ICCP') return false;
    if (width !== undefined && (!width || !height || width > limits.imageEdge || height > limits.imageEdge)) return false;
  }
  return imageChunks === 1;
}

