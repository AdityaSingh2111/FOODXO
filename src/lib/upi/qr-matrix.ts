// src/lib/upi/qr-matrix.ts
// Pure TypeScript ISO/IEC 18004 byte-mode QR matrix encoder (Versions 1-10, ECC M).
// Coordinates matrix layout, BCH format/version encoding, data interleaving, and masking locally.
import { buildReedSolomonEcc, QR_VERSION_SPECS_M, scoreQrMask } from "@/lib/upi/qr-ecc";

import type { QrVersionSpec } from "@/lib/upi/qr-ecc";

export interface QrMatrix {
  readonly size: number;
  readonly modules: readonly (readonly boolean[])[];
}

function selectVersion(byteLen: number): number {
  for (let v = 1; v <= 10; v += 1) {
    const spec = QR_VERSION_SPECS_M[v];
    if (!spec) continue;
    const totalDataCw = spec.g1Blocks * spec.g1Data + spec.g2Blocks * spec.g2Data;
    const headerBits = v >= 10 ? 20 : 12;
    if (headerBits + byteLen * 8 <= totalDataCw * 8) return v;
  }
  throw new Error("Input exceeds QR Version 10 ECC-M byte capacity (213 bytes).");
}

function buildEncodedCodewords(bytes: Uint8Array, version: number, spec: QrVersionSpec): number[] {
  const totalDataCw = spec.g1Blocks * spec.g1Data + spec.g2Blocks * spec.g2Data;
  const bits: number[] = [0, 1, 0, 0];
  const countBits = version >= 10 ? 16 : 8;
  for (let i = countBits - 1; i >= 0; i -= 1) bits.push((bytes.length >> i) & 1);
  for (const b of bytes) {
    for (let i = 7; i >= 0; i -= 1) bits.push((b >> i) & 1);
  }
  const maxBits = totalDataCw * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCw: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let b = 0; b < 8; b += 1) val = (val << 1) | (bits[i + b] ?? 0);
    dataCw.push(val);
  }
  const pads = [0xec, 0x11];
  for (let p = 0; dataCw.length < totalDataCw; p = (p + 1) % 2) dataCw.push(pads[p] ?? 0xec);

  const dataBlocks: number[][] = [];
  const eccBlocks: number[][] = [];
  let offset = 0;
  for (let i = 0; i < spec.g1Blocks + spec.g2Blocks; i += 1) {
    const len = i < spec.g1Blocks ? spec.g1Data : spec.g2Data;
    const block = dataCw.slice(offset, offset + len);
    offset += len;
    dataBlocks.push(block);
    eccBlocks.push(buildReedSolomonEcc(block, spec.ecPerBlock));
  }

  const out: number[] = [];
  const maxBlockLen = Math.max(spec.g1Data, spec.g2Data);
  for (let i = 0; i < maxBlockLen; i += 1) {
    for (const b of dataBlocks) if (i < b.length) out.push(b[i] ?? 0);
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (const e of eccBlocks) out.push(e[i] ?? 0);
  }
  return out;
}

function buildFormatBits(mask: number): number {
  const data = (0b00 << 3) | mask; // ECC Level M = 00
  let d = data << 10;
  for (let i = 14; i >= 10; i -= 1) {
    if ((d >> i) & 1) d ^= 0x537 << (i - 10);
  }
  return ((data << 10) | d) ^ 0x5412;
}

function buildVersionBits(version: number): number {
  let d = version << 12;
  for (let i = 17; i >= 12; i -= 1) {
    if ((d >> i) & 1) d ^= 0x1f25 << (i - 12);
  }
  return (version << 12) | d;
}

function applyMaskRule(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function initFunctionGrid(version: number, spec: QrVersionSpec) {
  const size = 4 * version + 17;
  const modules = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const isFunc = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const setFn = (r: number, c: number, dark: boolean) => {
    const mRow = modules[r];
    const fRow = isFunc[r];
    if (mRow && fRow && c >= 0 && c < size) {
      mRow[c] = dark;
      fRow[c] = true;
    }
  };

  for (const [tr, tc] of [
    [0, 0],
    [0, size - 7],
    [size - 7, 0],
  ] as const) {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const dark =
          dr >= 0 &&
          dr <= 6 &&
          dc >= 0 &&
          dc <= 6 &&
          (dr === 0 ||
            dr === 6 ||
            dc === 0 ||
            dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFn(tr + dr, tc + dc, dark);
      }
    }
  }
  for (let i = 8; i < size - 8; i += 1) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }
  for (const r of spec.alignCenters) {
    for (const c of spec.alignCenters) {
      if ((r <= 8 && c <= 8) || (r <= 8 && c >= size - 8) || (r >= size - 8 && c <= 8)) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          setFn(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      setFn(8, i, false);
      setFn(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i += 1) {
    setFn(8, size - 1 - i, false);
    if (i < 7) setFn(size - 1 - i, 8, false);
  }
  setFn(size - 8, 8, true);
  if (version >= 7) {
    const vBits = buildVersionBits(version);
    for (let a = 0; a < 6; a += 1) {
      for (let b = 0; b < 3; b += 1) {
        const bit = ((vBits >> (a * 3 + b)) & 1) === 1;
        setFn(a, size - 11 + b, bit);
        setFn(size - 11 + b, a, bit);
      }
    }
  }
  return { modules, isFunc, size };
}

function writeFormatInfo(modules: boolean[][], size: number, mask: number): void {
  const fBits = buildFormatBits(mask);
  const setM = (r: number, c: number, dark: boolean) => {
    const row = modules[r];
    if (row) row[c] = dark;
  };
  for (let i = 0; i < 15; i += 1) {
    const bit = ((fBits >> i) & 1) === 1;
    // Copy 1: vertical (row 0..5,7,8, col 8) for i=0..7, horizontal (row 8, col 7,5..0) for i=8..14.
    if (i < 6) setM(i, 8, bit);
    else if (i < 8) setM(i + 1, 8, bit);
    else if (i === 8) setM(8, 7, bit);
    else setM(8, 14 - i, bit);
    // Copy 2: top-right horizontal (row 8, col size-1..size-8) for i=0..7, bottom-left (row size-7..size-1, col 8) for i=8..14.
    if (i < 8) setM(8, size - 1 - i, bit);
    else setM(size - 15 + i, 8, bit);
  }
}

/**
 * Encodes an arbitrary UTF-8 string into an ISO/IEC 18004 QR boolean matrix (`modules[row][col]`).
 */
export function encodeQrMatrix(text: string): QrMatrix {
  const bytes = new TextEncoder().encode(text);
  const version = selectVersion(bytes.length);
  const spec = QR_VERSION_SPECS_M[version];
  if (!spec) throw new Error("Unsupported QR version.");

  const codewords = buildEncodedCodewords(bytes, version, spec);
  const { modules, isFunc, size } = initFunctionGrid(version, spec);

  let bitIdx = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      const r = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j += 1) {
        const c = right - j;
        if (isFunc[r]?.[c]) continue;
        const cw = codewords[bitIdx >> 3] ?? 0;
        const bit = ((cw >>> (7 - (bitIdx & 7))) & 1) === 1;
        const mRow = modules[r];
        if (mRow) mRow[c] = bit;
        bitIdx += 1;
      }
    }
  }

  let bestScore = Number.POSITIVE_INFINITY;
  let bestGrid: boolean[][] = modules;
  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = modules.map((row, r) =>
      row.map((val, c) => (isFunc[r]?.[c] ? val : applyMaskRule(mask, r, c) ? !val : val))
    );
    writeFormatInfo(candidate, size, mask);
    const score = scoreQrMask(candidate, size);
    if (score < bestScore) {
      bestScore = score;
      bestGrid = candidate;
    }
  }
  return { size, modules: bestGrid };
}
