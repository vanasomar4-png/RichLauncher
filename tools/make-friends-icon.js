'use strict';

// Draws assets/ui/items/friends.png: two pixel player heads (16x16), in the style of the other item icons.
// Run: node tools/make-friends-icon.js
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const SIZE = 16;
const PALETTE = {
  '.': null,
  K: [18, 14, 12, 255], // outline
  H: [92, 58, 30, 255], // Steve hair
  h: [66, 40, 20, 255],
  S: [198, 134, 99, 255], // skin
  s: [170, 108, 78, 255],
  W: [236, 236, 244, 255], // eye white
  B: [62, 76, 158, 255], // eye blue
  M: [120, 70, 52, 255], // mouth
  O: [214, 110, 34, 255], // Alex hair
  o: [168, 80, 22, 255],
  G: [248, 178, 140, 255], // Alex skin
  g: [214, 146, 108, 255],
  E: [56, 150, 84, 255], // Alex eyes
};

const BACK_HEAD = [
  'KKKKKKKKKK',
  'KOOOOOOOOK',
  'KOooOOooOK',
  'KOGGGGGGOK',
  'KGWEGGEWGK',
  'KGGGGGGGGK',
  'KGGgMMgGGK',
  'KGGGGGGGGK',
  'KKKKKKKKKK',
];
const FRONT_HEAD = [
  'KKKKKKKKKK',
  'KHHHHHHHHK',
  'KHhHHHHhHK',
  'KHSSSSSSHK',
  'KSWBSSBWSK',
  'KSSSSSSSSK',
  'KSSsMMsSSK',
  'KSSSSSSSSK',
  'KKKKKKKKKK',
];

const pixels = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
function stamp(rows, left, top) {
  rows.forEach((row, y) => {
    [...row].forEach((cell, x) => {
      const color = PALETTE[cell];
      if (color && top + y < SIZE && left + x < SIZE) pixels[top + y][left + x] = color;
    });
  });
}
stamp(BACK_HEAD, 6, 0);
stamp(FRONT_HEAD, 0, 6);

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body) >>> 0);
  return Buffer.concat([length, body, crc]);
}

const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
pixels.forEach((row, y) => {
  const offset = y * (SIZE * 4 + 1);
  raw[offset] = 0;
  row.forEach((color, x) => {
    const [r, g, b, a] = color ?? [0, 0, 0, 0];
    raw.set([r, g, b, a], offset + 1 + x * 4);
  });
});

const header = Buffer.alloc(13);
header.writeUInt32BE(SIZE, 0);
header.writeUInt32BE(SIZE, 4);
header.set([8, 6, 0, 0, 0], 8);
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', header),
  chunk('IDAT', zlib.deflateSync(raw)),
  chunk('IEND', Buffer.alloc(0)),
]);
const target = path.join(__dirname, '..', 'assets', 'ui', 'items', 'friends.png');
fs.writeFileSync(target, png);
console.log(`written ${target} (${png.length} bytes)`);
