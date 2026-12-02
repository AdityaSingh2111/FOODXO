// src/server/adapters/storage/kyc-upload-security.ts
// Server-side magic-byte verification and lossless EXIF/GPS metadata stripping for KYC uploads.
import "server-only";

import type { KycUploadMimeType } from "@/lib/validation";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const PNG_METADATA_CHUNKS = new Set(["eXIf", "tEXt", "zTXt", "iTXt"]);
const WEBP_METADATA_CHUNKS = new Set(["EXIF", "XMP "]);

function matchesAscii(bytes: Uint8Array, offset: number, text: string): boolean {
  if (offset + text.length > bytes.length) return false;
  for (let i = 0; i < text.length; i += 1) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

/** Verifies file magic bytes directly from binary payload instead of trusting client headers. */
export function verifyKycMagicBytes(bytes: Uint8Array): KycUploadMimeType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (bytes.length >= PNG_SIGNATURE.length && PNG_SIGNATURE.every((b, idx) => bytes[idx] === b)) {
    return "image/png";
  }
  if (bytes.length >= 12 && matchesAscii(bytes, 0, "RIFF") && matchesAscii(bytes, 8, "WEBP")) {
    return "image/webp";
  }
  if (bytes.length >= 5 && matchesAscii(bytes, 0, "%PDF-")) {
    return "application/pdf";
  }
  return null;
}

function concatSegments(chunks: readonly Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of chunks) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function stripJpegMetadata(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes;
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let pos = 2;

  while (pos < bytes.length) {
    if (bytes[pos] !== 0xff) return bytes;
    const markerStart = pos;
    while (pos < bytes.length && bytes[pos] === 0xff) pos += 1;
    if (pos >= bytes.length) break;
    const marker = bytes[pos++] ?? 0;

    if (marker === 0xda || marker === 0xd9) {
      kept.push(bytes.subarray(markerStart));
      return concatSegments(kept);
    }
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      kept.push(bytes.subarray(markerStart, pos));
      continue;
    }
    if (pos + 2 > bytes.length) return bytes;
    const segLen = ((bytes[pos] ?? 0) << 8) | (bytes[pos + 1] ?? 0);
    if (segLen < 2 || pos + segLen > bytes.length) return bytes;

    const segEnd = pos + segLen;
    const isStrippedMeta = (marker >= 0xe1 && marker <= 0xef && marker !== 0xee) || marker === 0xfe;
    if (!isStrippedMeta) kept.push(bytes.subarray(markerStart, segEnd));
    pos = segEnd;
  }
  return concatSegments(kept);
}

function stripPngMetadata(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 8) return bytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept: Uint8Array[] = [bytes.subarray(0, 8)];
  let pos = 8;

  while (pos + 12 <= bytes.length) {
    const len = view.getUint32(pos);
    const total = 12 + len;
    if (pos + total > bytes.length) return bytes;
    const type = String.fromCharCode(
      bytes[pos + 4] ?? 0,
      bytes[pos + 5] ?? 0,
      bytes[pos + 6] ?? 0,
      bytes[pos + 7] ?? 0
    );
    if (!PNG_METADATA_CHUNKS.has(type)) kept.push(bytes.subarray(pos, pos + total));
    pos += total;
    if (type === "IEND") break;
  }
  return concatSegments(kept);
}

function stripWebpMetadata(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 12) return bytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept: Uint8Array[] = [bytes.subarray(0, 12)];
  let pos = 12;

  while (pos + 8 <= bytes.length) {
    const fourCc = String.fromCharCode(
      bytes[pos] ?? 0,
      bytes[pos + 1] ?? 0,
      bytes[pos + 2] ?? 0,
      bytes[pos + 3] ?? 0
    );
    const size = view.getUint32(pos + 4, true);
    const padded = 8 + size + (size & 1);
    if (pos + padded > bytes.length) return bytes;

    if (!WEBP_METADATA_CHUNKS.has(fourCc)) {
      const slice = bytes.slice(pos, pos + padded);
      if (fourCc === "VP8X" && slice.length >= 12) {
        slice[8] = (slice[8] ?? 0) & ~0x0c;
      }
      kept.push(slice);
    }
    pos += padded;
  }

  const out = concatSegments(kept);
  new DataView(out.buffer, out.byteOffset, out.byteLength).setUint32(4, out.length - 8, true);
  return out;
}

/** Strips EXIF, XMP, and GPS metadata from verified JPEG, PNG, and WebP images server-side. */
export function stripImageMetadata(bytes: Uint8Array, mime: KycUploadMimeType): Uint8Array {
  if (mime === "image/jpeg") return stripJpegMetadata(bytes);
  if (mime === "image/png") return stripPngMetadata(bytes);
  if (mime === "image/webp") return stripWebpMetadata(bytes);
  return bytes;
}
