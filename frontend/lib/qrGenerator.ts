/**
 * Pure TypeScript offline QR Code generator (ISO/IEC 18004, Versions 1–6, Byte Mode, EC Level L).
 * Produces crisp SVG strings and SVG data URIs without calling external QR APIs.
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecCount: number): number[] {
  let poly = [1];
  for (let i = 0; i < ecCount; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: number[], ecCount: number): number[] {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Array(data.length + ecCount).fill(0);
  for (let i = 0; i < data.length; i++) res[i] = data[i];
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

interface VersionSpec {
  version: number;
  size: number;
  maxBytes: number;
  totalData: number;
  blocks: number;
  ecPerBlock: number;
  align: number[];
}

const VERSIONS: VersionSpec[] = [
  { version: 1, size: 21, maxBytes: 17, totalData: 19, blocks: 1, ecPerBlock: 7, align: [] },
  { version: 2, size: 25, maxBytes: 32, totalData: 34, blocks: 1, ecPerBlock: 10, align: [6, 18] },
  { version: 3, size: 29, maxBytes: 53, totalData: 55, blocks: 1, ecPerBlock: 15, align: [6, 22] },
  { version: 4, size: 33, maxBytes: 78, totalData: 80, blocks: 1, ecPerBlock: 20, align: [6, 26] },
  { version: 5, size: 37, maxBytes: 106, totalData: 108, blocks: 1, ecPerBlock: 26, align: [6, 30] },
  { version: 6, size: 41, maxBytes: 134, totalData: 136, blocks: 2, ecPerBlock: 18, align: [6, 34] },
];

function encodeUtf8Bytes(input: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    let code = input.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(++i);
      const cp = 0x10000 + (((code - 0xd800) << 10) | (next - 0xdc00));
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return bytes;
}

function buildCodewords(bytes: number[], spec: VersionSpec): number[] {
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8); // Char count indicator (8 bits for V1-V9)
  bytes.forEach((b) => pushBits(b, 8));

  const maxBits = spec.totalData * 8;
  const terminator = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < terminator; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    data.push(byte);
  }
  let padToggle = true;
  while (data.length < spec.totalData) {
    data.push(padToggle ? 0xec : 0x11);
    padToggle = !padToggle;
  }

  const blockSize = Math.floor(spec.totalData / spec.blocks);
  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  for (let b = 0; b < spec.blocks; b++) {
    const slice = data.slice(b * blockSize, (b + 1) * blockSize);
    dataBlocks.push(slice);
    ecBlocks.push(rsEncode(slice, spec.ecPerBlock));
  }

  const interleaved: number[] = [];
  for (let i = 0; i < blockSize; i++) {
    for (let b = 0; b < spec.blocks; b++) interleaved.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) interleaved.push(ecBlocks[b][i]);
  }
  return interleaved;
}

function placeFinder(grid: number[][], reserved: boolean[][], row: number, col: number) {
  for (let r = -1; r <= 7; r++) {
    for (let c = -1; c <= 7; c++) {
      const rr = row + r;
      const cc = col + c;
      if (rr < 0 || cc < 0 || rr >= grid.length || cc >= grid.length) continue;
      reserved[rr][cc] = true;
      const onBorder = r === 0 || r === 6 || c === 0 || c === 6;
      const inCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      const isSep = r === -1 || r === 7 || c === -1 || c === 7;
      grid[rr][cc] = !isSep && (onBorder || inCenter) ? 1 : 0;
    }
  }
}

function placeAlignment(grid: number[][], reserved: boolean[][], row: number, col: number) {
  for (let r = -2; r <= 2; r++) {
    for (let c = -2; c <= 2; c++) {
      const rr = row + r;
      const cc = col + c;
      if (reserved[rr]?.[cc]) return;
    }
  }
  for (let r = -2; r <= 2; r++) {
    for (let c = -2; c <= 2; c++) {
      const rr = row + r;
      const cc = col + c;
      reserved[rr][cc] = true;
      grid[rr][cc] = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0) ? 1 : 0;
    }
  }
}

function writeFormatInfo(grid: number[][], reserved: boolean[][], mask: number) {
  // EC Level L = 01; BCH(15,5) with mask 0x5412
  const data = (0b01 << 3) | (mask & 0x7);
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
  }
  const bits = ((data << 10) | rem) ^ 0x5412;
  const n = grid.length;

  for (let i = 0; i < 15; i++) {
    const bit = (bits >> i) & 1;
    // Horizontal
    if (i < 6) {
      grid[8][i] = bit;
      reserved[8][i] = true;
    } else if (i < 8) {
      grid[8][i + 1] = bit;
      reserved[8][i + 1] = true;
    } else {
      grid[8][n - 15 + i] = bit;
      reserved[8][n - 15 + i] = true;
    }
    // Vertical
    if (i < 8) {
      grid[n - 1 - i][8] = bit;
      reserved[n - 1 - i][8] = true;
    } else if (i === 8) {
      grid[7][8] = bit;
      reserved[7][8] = true;
    } else {
      grid[14 - i][8] = bit;
      reserved[14 - i][8] = true;
    }
  }
}

export function generateQrMatrix(text: string): boolean[][] {
  let bytes = encodeUtf8Bytes(text || 'https://suffahmadrasa.org');
  let spec = VERSIONS.find((v) => bytes.length <= v.maxBytes);
  if (!spec) {
    spec = VERSIONS[VERSIONS.length - 1];
    bytes = bytes.slice(0, spec.maxBytes);
  }

  const size = spec.size;
  const grid: number[][] = Array.from({ length: size }, () => Array(size).fill(0));
  const reserved: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  placeFinder(grid, reserved, 0, 0);
  placeFinder(grid, reserved, 0, size - 7);
  placeFinder(grid, reserved, size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    const bit = i % 2 === 0 ? 1 : 0;
    grid[6][i] = bit;
    grid[i][6] = bit;
    reserved[6][i] = true;
    reserved[i][6] = true;
  }

  // Dark module
  grid[4 * spec.version + 9][8] = 1;
  reserved[4 * spec.version + 9][8] = true;

  // Alignment patterns
  for (const r of spec.align) {
    for (const c of spec.align) {
      placeAlignment(grid, reserved, r, c);
    }
  }

  // Reserve format cells before placing data
  const mask = 0; // (r + c) % 2 === 0
  writeFormatInfo(grid, reserved, mask);

  const codewords = buildCodewords(bytes, spec);
  const bitStream: number[] = [];
  codewords.forEach((cw) => {
    for (let i = 7; i >= 0; i--) bitStream.push((cw >> i) & 1);
  });

  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (reserved[r][c]) continue;
        const rawBit = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
        const maskBit = (r + c) % 2 === 0 ? 1 : 0;
        grid[r][c] = rawBit ^ maskBit;
      }
    }
    upward = !upward;
  }

  writeFormatInfo(grid, reserved, mask);
  return grid.map((row) => row.map((v) => v === 1));
}

export function generateQrSvg(
  text: string,
  pixelSize = 180,
  fgColor = '#005F46',
  bgColor = '#FFFFFF',
): string {
  const matrix = generateQrMatrix(text);
  const count = matrix.length;
  const quiet = 2;
  const total = count + quiet * 2;
  const paths: string[] = [];
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (matrix[r][c]) {
        paths.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${pixelSize}" height="${pixelSize}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${bgColor}"/><path d="${paths.join('')}" fill="${fgColor}"/></svg>`;
}

export function generateQrSvgDataUri(
  text: string,
  pixelSize = 180,
  fgColor = '#005F46',
  bgColor = '#FFFFFF',
): string {
  const svg = generateQrSvg(text, pixelSize, fgColor, bgColor);
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
