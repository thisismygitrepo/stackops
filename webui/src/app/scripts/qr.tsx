// QR codes drawn by the page itself, so a link or a command can be handed to a phone without the network or another program. Text is stored as
// bytes, at the "medium" level of error correction where it fits and the "low" one where it does not, in a code of up to MAX_VERSION (97 modules a side).
const MAX_VERSION = 20;
const QUIET_MODULES = 4;
// For versions 1 to 20, by error correction level: [codewords of correction per block, number of blocks, the level's bits in the format word].
const LEVELS = {
  medium: {
    perBlock: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26],
    blocks: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16],
    bits: 0,
  },
  low: {
    perBlock: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28],
    blocks: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8],
    bits: 1,
  },
};
type Level = typeof LEVELS.medium;
const MASKS: Array<(x: number, y: number) => boolean> = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  x => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

// Multiplication in the field the error correction is worked out in.
function multiply(first: number, second: number) {
  let product = 0;
  for (let bit = 7; bit >= 0; bit -= 1) product = (product << 1) ^ ((product >>> 7) * 0x11d) ^ (((second >>> bit) & 1) * first);
  return product;
}

function correctionOf(data: number[], degree: number) {
  const divisor = new Array<number>(degree).fill(0);
  divisor[degree - 1] = 1;
  for (let step = 0, root = 1; step < degree; step += 1, root = multiply(root, 2))
    for (let at = 0; at < degree; at += 1) divisor[at] = multiply(divisor[at], root) ^ (divisor[at + 1] ?? 0);
  const rest = new Array<number>(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ rest.shift()!;
    rest.push(0);
    divisor.forEach((value, at) => (rest[at] ^= multiply(value, factor)));
  }
  return rest;
}

function alignmentCentres(version: number) {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  const centres = [6];
  for (let position = version * 4 + 10; centres.length < count; position -= step) centres.splice(1, 0, position);
  return centres;
}

function capacityOf(version: number, level: Level) {
  const count = Math.floor(version / 7) + 2;
  const modules = (16 * version + 128) * version + 64 - (version >= 2 ? (25 * count - 10) * count - 55 : 0) - (version >= 7 ? 36 : 0);
  const total = Math.floor(modules / 8);
  return { total, data: total - level.perBlock[version - 1] * level.blocks[version - 1] };
}

// The text as codewords: its bytes behind a header, padded to the code's size, cut into blocks that each get their correction, then dealt out in turn.
function codewordsOf(bytes: Uint8Array, version: number, level: Level) {
  const { total, data } = capacityOf(version, level);
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let bit = length - 1; bit >= 0; bit -= 1) bits.push((value >>> bit) & 1);
  };
  push(4, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  for (const byte of bytes) push(byte, 8);
  push(0, Math.min(4, data * 8 - bits.length));
  push(0, (8 - (bits.length % 8)) % 8);
  const words = [];
  for (let at = 0; at < bits.length; at += 8) words.push(bits.slice(at, at + 8).reduce((value, bit) => (value << 1) | bit, 0));
  for (let pad = 0xec; words.length < data; pad ^= 0xec ^ 0x11) words.push(pad);
  const blockCount = level.blocks[version - 1];
  const correction = level.perBlock[version - 1];
  const shortBlocks = blockCount - (total % blockCount);
  const shortLength = Math.floor(total / blockCount) - correction;
  const blocks = [];
  for (let block = 0, at = 0; block < blockCount; block += 1) {
    const part = words.slice(at, at + shortLength + (block < shortBlocks ? 0 : 1));
    at += part.length;
    blocks.push({ part, correction: correctionOf(part, correction) });
  }
  const dealt = [];
  for (let at = 0; at <= shortLength; at += 1) for (const block of blocks) if (at < block.part.length) dealt.push(block.part[at]);
  for (let at = 0; at < correction; at += 1) for (const block of blocks) dealt.push(block.correction[at]);
  return dealt;
}

// How far a pattern is from one a scanner reads well: long runs, solid blocks, shapes that look like a corner mark, and too much of one colour.
function penaltyOf(grid: boolean[][], size: number) {
  let penalty = 0;
  let dark = 0;
  for (let line = 0; line < size; line += 1) {
    for (const across of [true, false]) {
      let run = 0;
      let last = null;
      let history = 0;
      for (let at = 0; at < size; at += 1) {
        const module = across ? grid[line][at] : grid[at][line];
        run = module === last ? run + 1 : 1;
        last = module;
        if (run === 5) penalty += 3;
        else if (run > 5) penalty += 1;
        history = ((history << 1) | (module ? 1 : 0)) & 0x7ff;
        if (at >= 10 && (history === 0x5d0 || history === 0x05d)) penalty += 40;
      }
    }
    for (let at = 0; at < size; at += 1) {
      if (grid[line][at]) dark += 1;
      if (
        line + 1 < size &&
        at + 1 < size &&
        grid[line][at] === grid[line][at + 1] &&
        grid[line][at] === grid[line + 1][at] &&
        grid[line][at] === grid[line + 1][at + 1]
      )
        penalty += 3;
    }
  }
  return penalty + Math.floor(Math.abs((dark * 20) / (size * size) - 10)) * 10;
}

// The modules of the code for a text, as rows of true (dark) and false, or null for a text too long for a code of this size.
export function qrModules(text: string) {
  const bytes = new TextEncoder().encode(text);
  const fits = (level: Level) =>
    Array.from({ length: MAX_VERSION }, (_, index) => index + 1).find(
      version => capacityOf(version, level).data * 8 >= 4 + (version < 10 ? 8 : 16) + bytes.length * 8,
    );
  const level = fits(LEVELS.medium) ? LEVELS.medium : LEVELS.low;
  const version = fits(level);
  if (!version) return null;
  const size = version * 4 + 17;
  const grid = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const fixed = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const set = (x: number, y: number, dark: boolean) => {
    if (x >= 0 && x < size && y >= 0 && y < size) {
      grid[y][x] = dark;
      fixed[y][x] = true;
    }
  };
  for (let at = 0; at < size; at += 1) {
    set(6, at, at % 2 === 0);
    set(at, 6, at % 2 === 0);
  }
  for (const [centreX, centreY] of [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ])
    for (let dy = -4; dy <= 4; dy += 1)
      for (let dx = -4; dx <= 4; dx += 1) {
        const reach = Math.max(Math.abs(dx), Math.abs(dy));
        set(centreX + dx, centreY + dy, reach !== 2 && reach !== 4);
      }
  const centres = alignmentCentres(version);
  // Everywhere two centres cross, but for the three crossings that fall on a corner mark.
  const last = centres.length - 1;
  for (const [column, centreX] of centres.entries())
    for (const [row, centreY] of centres.entries()) {
      if ((column === 0 && row === 0) || (column === 0 && row === last) || (column === last && row === 0)) continue;
      for (let dy = -2; dy <= 2; dy += 1)
        for (let dx = -2; dx <= 2; dx += 1) set(centreX + dx, centreY + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  function drawFormat(mask: number) {
    const data = (level.bits << 3) | mask;
    let rest = data;
    for (let step = 0; step < 10; step += 1) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    const word = ((data << 10) | rest) ^ 0x5412;
    const bit = (at: number) => ((word >>> at) & 1) === 1;
    for (let at = 0; at <= 5; at += 1) set(8, at, bit(at));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let at = 9; at < 15; at += 1) set(14 - at, 8, bit(at));
    for (let at = 0; at < 8; at += 1) set(size - 1 - at, 8, bit(at));
    for (let at = 8; at < 15; at += 1) set(8, size - 15 + at, bit(at));
    set(8, size - 8, true);
  }
  drawFormat(0);
  if (version >= 7) {
    let rest = version;
    for (let step = 0; step < 12; step += 1) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
    const word = (version << 12) | rest;
    for (let at = 0; at < 18; at += 1) {
      const dark = ((word >>> at) & 1) === 1;
      set(size - 11 + (at % 3), Math.floor(at / 3), dark);
      set(Math.floor(at / 3), size - 11 + (at % 3), dark);
    }
  }
  const words = codewordsOf(bytes, version, level);
  let placed = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step += 1)
      for (let side = 0; side < 2; side += 1) {
        const x = right - side;
        const y = ((right + 1) & 2) === 0 ? size - 1 - step : step;
        if (fixed[y][x] || placed >= words.length * 8) continue;
        grid[y][x] = ((words[placed >>> 3] >>> (7 - (placed & 7))) & 1) === 1;
        placed += 1;
      }
  }
  const flip = (mask: number) => {
    for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) if (!fixed[y][x] && MASKS[mask](x, y)) grid[y][x] = !grid[y][x];
  };
  let best = { mask: 0, penalty: Infinity };
  for (let mask = 0; mask < 8; mask += 1) {
    flip(mask);
    drawFormat(mask);
    const penalty = penaltyOf(grid, size);
    if (penalty < best.penalty) best = { mask, penalty };
    flip(mask);
  }
  flip(best.mask);
  drawFormat(best.mask);
  return grid;
}

// The code as a picture: always dark on white with a clear margin, whatever the page's colours are, since that is what a camera reads.
export function qrImage(text: string, { pixels = 168, label = "QR code" } = {}) {
  const grid = qrModules(text);
  if (grid === null) return null;
  const side = grid.length + QUIET_MODULES * 2;
  const runs: string[] = [];
  grid.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      if (!row[x]) continue;
      let length = 1;
      while (row[x + length]) length += 1;
      runs.push(`M${x + QUIET_MODULES} ${y + QUIET_MODULES}h${length}v1h-${length}z`);
      x += length;
    }
  });
  return (
    <svg
      className="qr"
      viewBox={["0", "0", side, side].join(" ")}
      width={pixels}
      height={pixels}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect width={side} height={side} fill="#fff" />
      <path d={runs.join("")} fill="#000" />
    </svg>
  );
}
