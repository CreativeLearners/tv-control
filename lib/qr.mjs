// Dependency-free QR Code generator (Byte mode, ECL L, versions 1-9) -> SVG.
// Used by the LAN web console so a phone can scan and open the TV control page.
const SPEC = [
  null,
  { size: 21, ec: 7, blocks: 1, data: 19, align: [] },
  { size: 25, ec: 10, blocks: 1, data: 34, align: [6, 18] },
  { size: 29, ec: 15, blocks: 1, data: 55, align: [6, 22] },
  { size: 33, ec: 20, blocks: 1, data: 80, align: [6, 26] },
  { size: 37, ec: 26, blocks: 1, data: 108, align: [6, 30] },
  { size: 41, ec: 18, blocks: 2, data: 68, align: [6, 34] },
  { size: 45, ec: 20, blocks: 2, data: 78, align: [6, 22, 38] },
  { size: 49, ec: 24, blocks: 2, data: 97, align: [6, 24, 42] },
  { size: 53, ec: 30, blocks: 2, data: 116, align: [6, 26, 46] }
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) { GF_EXP[i] = x; GF_LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();
const gfMul = (a, b) => (a === 0 || b === 0) ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];

function rsGenPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, degree) {
  const gen = rsGenPoly(degree);
  const res = new Uint8Array(degree);
  for (const byte of data) {
    const factor = byte ^ res[0];
    res.copyWithin(0, 1);
    res[degree - 1] = 0;
    for (let i = 0; i < degree; i++) res[i] ^= gfMul(gen[i + 1], factor);
  }
  return Array.from(res);
}

function maskFn(mask, x, y) {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
    case 5: return (x * y) % 2 + (x * y) % 3 === 0;
    case 6: return ((x * y) % 2 + (x * y) % 3) % 2 === 0;
    case 7: return ((x + y) % 2 + (x * y) % 3) % 2 === 0;
    default: return false;
  }
}

function formatBits(mask) {
  const d = (1 << 3) | mask; // ECL L = 01
  let rem = d;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((d << 10) | rem) ^ 0x5412;
}

function versionBits(version) {
  let rem = version;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (version << 12) | rem;
}

function buildMatrix(version, codewords) {
  const spec = SPEC[version];
  const size = spec.size;
  const modules = Array.from({ length: size }, () => new Uint8Array(size));
  const func = Array.from({ length: size }, () => new Uint8Array(size));
  const set = (x, y, dark) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    modules[y][x] = dark ? 1 : 0;
    func[y][x] = 1;
  };

  // Finder patterns + separators
  for (const [fx, fy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        set(fx + dx, fy + dy, dist !== 2 && dist !== 4);
      }
    }
  }
  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  // Alignment patterns
  const coords = spec.align;
  for (let i = 0; i < coords.length; i++) {
    for (let j = 0; j < coords.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === coords.length - 1) || (i === coords.length - 1 && j === 0)) continue;
      const cx = coords[i], cy = coords[j];
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
  }
  // Format info
  const fb = formatBits(0);
  const fbBit = i => (fb >>> i) & 1;
  for (let i = 0; i <= 5; i++) set(8, i, fbBit(i));
  set(8, 7, fbBit(6));
  set(8, 8, fbBit(7));
  set(7, 8, fbBit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, fbBit(i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, fbBit(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, fbBit(i));
  set(8, size - 8, true);
  // Version info (v >= 7)
  if (version >= 7) {
    const vb = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = (vb >>> i) & 1;
      const a = size - 11 + (i % 3), b = Math.floor(i / 3);
      set(a, b, bit);
      set(b, a, bit);
    }
  }

  // Reserve dark module at (8, size-8) already; now place data bits
  const bits = [];
  for (const byte of codewords) for (let i = 7; i >= 0; i--) bits.push((byte >>> i) & 1);
  let idx = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const upward = ((right + 1) & 2) === 0;
      const y = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        if (!func[y][x]) {
          const bit = idx < bits.length ? bits[idx++] : 0;
          modules[y][x] = bit; // XOR applied later by mask selection
        }
      }
    }
  }
  return { modules, func, size };
}

function applyMask(base, mask) {
  const m = base.modules.map(row => Uint8Array.from(row));
  for (let y = 0; y < base.size; y++) {
    for (let x = 0; x < base.size; x++) {
      if (!base.func[y][x]) m[y][x] ^= maskFn(mask, x, y) ? 1 : 0;
    }
  }
  return m;
}

function writeFormat(modules, size, mask) {
  const fb = formatBits(mask);
  const bit = i => (fb >>> i) & 1;
  const put = (x, y, b) => { modules[y][x] = b; };
  for (let i = 0; i <= 5; i++) put(8, i, bit(i));
  put(8, 7, bit(6)); put(8, 8, bit(7)); put(7, 8, bit(8));
  for (let i = 9; i < 15; i++) put(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) put(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) put(8, size - 15 + i, bit(i));
  put(8, size - 8, 1);
}

function penalty(modules, size) {
  let score = 0;
  // Rule 1: runs of 5+
  for (let y = 0; y < size; y++) {
    let run = 1;
    for (let x = 1; x < size; x++) {
      if (modules[y][x] === modules[y][x - 1]) run++;
      else { if (run >= 5) score += run - 2; run = 1; }
    }
    if (run >= 5) score += run - 2;
  }
  for (let x = 0; x < size; x++) {
    let run = 1;
    for (let y = 1; y < size; y++) {
      if (modules[y][x] === modules[y - 1][x]) run++;
      else { if (run >= 5) score += run - 2; run = 1; }
    }
    if (run >= 5) score += run - 2;
  }
  // Rule 2: 2x2 blocks
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const v = modules[y][x];
      if (v === modules[y][x + 1] && v === modules[y + 1][x] && v === modules[y + 1][x + 1]) score += 3;
    }
  }
  // Rule 3: finder-like patterns
  const pat = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
  const pat2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
  const match = (get, len, offset) => {
    const a = pat.every((v, i) => get(offset + i) === v);
    const b = pat2.every((v, i) => get(offset + i) === v);
    return a || b;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x <= size - 11; x++) if (match(i => modules[y][x + i], size, 0)) score += 40;
  }
  for (let x = 0; x < size; x++) {
    for (let y = 0; y <= size - 11; y++) if (match(i => modules[y + i][x], size, 0)) score += 40;
  }
  // Rule 4: dark ratio
  let dark = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) dark += modules[y][x];
  const ratio = Math.abs(dark * 20 - size * size * 10) / (size * size);
  score += Math.floor(ratio) * 10;
  return score;
}

export function encodeQR(text) {
  const bytes = Array.from(Buffer.from(String(text), 'utf8'));
  let version = 0;
  for (let v = 1; v <= 9; v++) {
    const capacityBits = SPEC[v].data * 8;
    if (bytes.length * 8 + 4 + 8 <= capacityBits) { version = v; break; }
  }
  if (!version) throw new Error('QR_TOO_LONG');

  const spec = SPEC[version];
  const data = [];
  const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) data.push((val >>> i) & 1); };
  pushBits(4, 4); // byte mode
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);
  const capacityBits = spec.data * 8;
  for (let i = 0; i < 4 && data.length < capacityBits; i++) data.push(0);
  while (data.length % 8 !== 0) data.push(0);
  const dataBytes = [];
  for (let i = 0; i < data.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | data[i + j];
    dataBytes.push(b);
  }
  const pads = [0xec, 0x11];
  for (let i = 0; dataBytes.length < spec.data; i++) dataBytes.push(pads[i % 2]);

  const chunk = Math.floor(spec.data / spec.blocks);
  const dataBlocks = [], ecBlocks = [];
  for (let b = 0; b < spec.blocks; b++) dataBlocks.push(dataBytes.slice(b * chunk, (b + 1) * chunk));
  for (const block of dataBlocks) ecBlocks.push(rsEncode(block, spec.ec));

  const codewords = [];
  for (let i = 0; i < chunk; i++) for (const block of dataBlocks) codewords.push(block[i]);
  for (let i = 0; i < spec.ec; i++) for (const block of ecBlocks) codewords.push(block[i]);

  const base = buildMatrix(version, codewords);
  let best = null, bestMask = 0, bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const m = applyMask(base, mask);
    writeFormat(m, base.size, mask);
    const s = penalty(m, base.size);
    if (s < bestScore) { bestScore = s; best = m; bestMask = mask; }
  }
  return { version, mask: bestMask, size: base.size, modules: best };
}

export function qrSvg(text, opts = {}) {
  const { version, size, modules } = encodeQR(text);
  const quiet = opts.quiet ?? 4;
  const total = size + quiet * 2;
  const rects = [];
  for (let y = 0; y < size; y++) {
    let x = 0;
    while (x < size) {
      if (!modules[y][x]) { x++; continue; }
      let start = x;
      while (x < size && modules[y][x]) x++;
      rects.push(`<rect x="${start + quiet}" y="${y + quiet}" width="${x - start}" height="1"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="QR Code v${version}"${opts.width ? ` width="${opts.width}" height="${opts.width}"` : ''}><rect width="${total}" height="${total}" fill="#fff"/><g fill="#000">${rects.join('')}</g></svg>`;
}
