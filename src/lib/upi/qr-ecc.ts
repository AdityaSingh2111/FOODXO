// src/lib/upi/qr-ecc.ts
// ISO/IEC 18004 GF(256) Reed-Solomon ECC, version specs (V1-V10 M), and mask penalty scoring.

export interface QrVersionSpec {
  readonly ecPerBlock: number;
  readonly g1Blocks: number;
  readonly g1Data: number;
  readonly g2Blocks: number;
  readonly g2Data: number;
  readonly alignCenters: readonly number[];
}

export const QR_VERSION_SPECS_M: Readonly<Record<number, QrVersionSpec>> = {
  1: { ecPerBlock: 10, g1Blocks: 1, g1Data: 16, g2Blocks: 0, g2Data: 0, alignCenters: [] },
  2: { ecPerBlock: 16, g1Blocks: 1, g1Data: 28, g2Blocks: 0, g2Data: 0, alignCenters: [6, 18] },
  3: { ecPerBlock: 26, g1Blocks: 1, g1Data: 44, g2Blocks: 0, g2Data: 0, alignCenters: [6, 22] },
  4: { ecPerBlock: 18, g1Blocks: 2, g1Data: 32, g2Blocks: 0, g2Data: 0, alignCenters: [6, 26] },
  5: { ecPerBlock: 24, g1Blocks: 2, g1Data: 43, g2Blocks: 0, g2Data: 0, alignCenters: [6, 30] },
  6: { ecPerBlock: 16, g1Blocks: 4, g1Data: 27, g2Blocks: 0, g2Data: 0, alignCenters: [6, 34] },
  7: { ecPerBlock: 18, g1Blocks: 4, g1Data: 31, g2Blocks: 0, g2Data: 0, alignCenters: [6, 22, 38] },
  8: {
    ecPerBlock: 22,
    g1Blocks: 2,
    g1Data: 38,
    g2Blocks: 2,
    g2Data: 39,
    alignCenters: [6, 24, 42],
  },
  9: {
    ecPerBlock: 22,
    g1Blocks: 3,
    g1Data: 36,
    g2Blocks: 2,
    g2Data: 37,
    alignCenters: [6, 26, 46],
  },
  10: {
    ecPerBlock: 26,
    g1Blocks: 4,
    g1Data: 43,
    g2Blocks: 1,
    g2Data: 44,
    alignCenters: [6, 28, 50],
  },
};

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255] ?? 0;
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[(GF_LOG[a] ?? 0) + (GF_LOG[b] ?? 0)] ?? 0;
}

/** Computes Reed-Solomon error-correction remainder bytes over GF(2^8). */
export function buildReedSolomonEcc(data: readonly number[], eccLen: number): number[] {
  let poly: number[] = [1];
  for (let i = 0; i < eccLen; i += 1) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const factor = GF_EXP[i] ?? 1;
    for (let j = 0; j < poly.length; j += 1) {
      next[j] = (next[j] ?? 0) ^ (poly[j] ?? 0);
      next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(poly[j] ?? 0, factor);
    }
    poly = next;
  }

  const res = new Array<number>(eccLen).fill(0);
  for (const byteVal of data) {
    const factor = byteVal ^ (res.shift() ?? 0);
    res.push(0);
    if (factor !== 0) {
      for (let i = 0; i < eccLen; i += 1) {
        res[i] = (res[i] ?? 0) ^ gfMul(poly[i + 1] ?? 0, factor);
      }
    }
  }
  return res;
}

/** Evaluates ISO/IEC 18004 mask penalty rules (runs, 2x2 blocks, dark balance). */
export function scoreQrMask(modules: readonly (readonly boolean[])[], size: number): number {
  let darkCount = 0;
  let score = 0;
  for (let r = 0; r < size; r += 1) {
    let rowRun = 1;
    let colRun = 1;
    for (let c = 0; c < size; c += 1) {
      const val = modules[r]?.[c] ?? false;
      if (val) darkCount += 1;
      if (c > 0 && val === (modules[r]?.[c - 1] ?? false)) rowRun += 1;
      else {
        if (rowRun >= 5) score += 3 + (rowRun - 5);
        rowRun = 1;
      }
      const cVal = modules[c]?.[r] ?? false;
      if (c > 0 && cVal === (modules[c - 1]?.[r] ?? false)) colRun += 1;
      else {
        if (colRun >= 5) score += 3 + (colRun - 5);
        colRun = 1;
      }
      if (r < size - 1 && c < size - 1) {
        if (
          val === (modules[r]?.[c + 1] ?? false) &&
          val === (modules[r + 1]?.[c] ?? false) &&
          val === (modules[r + 1]?.[c + 1] ?? false)
        ) {
          score += 3;
        }
      }
    }
    if (rowRun >= 5) score += 3 + (rowRun - 5);
    if (colRun >= 5) score += 3 + (colRun - 5);
  }
  const pctDiff = Math.abs((darkCount * 100) / (size * size) - 50);
  return score + Math.floor(pctDiff / 5) * 10;
}
