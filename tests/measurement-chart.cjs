'use strict';
const {crc32,deflateSync} = require('node:zlib');

// Indexed PNG with fixed bitmap labels so the reviewed bytes need no system font.
function chart() {
  const width = 416, height = 288;
  const pixels = Buffer.alloc((width + 1) * height);
  function fill(x,y,w,h,color) {
    for (let row = y; row < y+h; row++) {
      const start = row*(width+1) + 1 + x;
      pixels.fill(color,start,start+w);
    }
  }
  const glyphs = {
    '0':[14,17,17,17,17,17,14], '1':[4,12,4,4,4,4,14], '2':[14,17,1,2,4,8,31],
    '4':[2,6,10,18,31,2,2], '6':[6,8,16,30,17,17,14], '³':[14,2,6,2,14],
    '(': [2,4,8,8,8,4,2], ')':[8,4,2,2,2,4,8],
    M:[17,27,21,21,17,17,17], a:[0,0,14,1,15,17,15], s:[0,0,15,16,14,1,30],
    g:[0,0,15,17,15,1,14], V:[17,17,17,17,17,10,4], o:[0,0,14,17,17,17,14],
    l:[12,4,4,4,4,4,14], u:[0,0,17,17,17,17,15], m:[0,0,26,21,21,21,21],
    e:[0,0,14,17,31,16,14], c:[0,0,15,16,16,16,15]
  };
  function label(x,y,value) {
    for (const character of value) {
      const rows = glyphs[character] || [];
      rows.forEach((bits,row) => {
        for (let i=0; i<5; i++) if (bits & (16>>i)) fill(x+i*3,y+row*3,3,3,2);
      });
      x += 18;
    }
  }
  label(12,8,'Mass (g)');
  label(124,254,'Volume (cm³)');
  for (let i=0; i<3; i++) {
    const x = 58+i*164, y = 210-i*82;
    fill(52,y,335,2,i ? 1 : 2);
    fill(x,46,2,171,i ? 1 : 2);
    label(x-6,222,String(2*i));
    label(i === 2 ? 10 : 28,y-10,String(6*i));
  }
  for (let i=0; i<=328; i++) fill(58+i,209-Math.round(i/2),2,4,3);
  for (let i=0; i<3; i++) fill(53+i*164,205-i*82,12,12,3);

  function chunk(name, data) {
    const out = Buffer.alloc(data.length+12);
    out.writeUInt32BE(data.length);
    out.write(name,4);
    data.copy(out,8);
    out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4);
    return out;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height,4);
  header[8] = 8;
  header[9] = 3;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('PLTE',Buffer.from('ffffffcedad620332e037966','hex')),
    chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}

module.exports = {chart};
