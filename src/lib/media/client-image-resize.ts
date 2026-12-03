// src/lib/media/client-image-resize.ts
// Browser-side <canvas> downscaler bounding uploaded image dimensions and byte size below Vercel limits.
export interface ClientImageResizeOptions {
  /** Maximum width/height edge in pixels (defaults to 1200). */
  readonly maxEdge?: number | undefined;
  /** Target maximum payload size in bytes before client downscaling (defaults to 1.5 MB). */
  readonly maxTargetBytes?: number | undefined;
  /** Initial WebP/JPEG encoder quality [0..1] (defaults to 0.84). */
  readonly quality?: number | undefined;
}

const DEFAULT_MAX_EDGE = 1200;
const DEFAULT_MAX_TARGET_BYTES = 1_500_000;
const DEFAULT_QUALITY = 0.84;
const RESIZABLE_IMAGE_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mimeType, quality);
    } catch {
      resolve(null);
    }
  });
}

async function decodeImageDimensions(file: File): Promise<{
  readonly source: CanvasImageSource;
  readonly width: number;
  readonly height: number;
  readonly cleanup: () => void;
} | null> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below when createImageBitmap rejects or is stubbed.
    }
  }

  if (typeof Image === "undefined" || typeof URL.createObjectURL !== "function") {
    return null;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = setTimeout(() => reject(new Error("Image decode timeout.")), 1500);
      el.onload = () => {
        clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        clearTimeout(timer);
        reject(new Error("Image decode failed."));
      };
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch {
    URL.revokeObjectURL(objectUrl);
    return null;
  }
}

/**
 * Downscales JPEG/PNG/WebP images via `<canvas>` to fit within `maxEdge` and stay under `maxTargetBytes`
 * so mobile camera photos avoid HTTP 413 serverless limits. Passes PDFs and non-canvas test envs through untouched.
 */
export async function downscaleImageFileForUpload(
  file: File,
  options?: ClientImageResizeOptions
): Promise<File> {
  const mime = file.type.trim().toLowerCase();
  if (!RESIZABLE_IMAGE_MIMES.has(mime) || typeof document === "undefined") {
    return file;
  }

  const probeCanvas = document.createElement("canvas");
  if (typeof probeCanvas.getContext !== "function" || !probeCanvas.getContext("2d")) {
    return file;
  }

  const maxEdge = Math.max(64, options?.maxEdge ?? DEFAULT_MAX_EDGE);
  const maxTargetBytes = Math.max(64_000, options?.maxTargetBytes ?? DEFAULT_MAX_TARGET_BYTES);
  const quality = options?.quality ?? DEFAULT_QUALITY;

  const decoded = await decodeImageDimensions(file);
  if (!decoded || decoded.width <= 0 || decoded.height <= 0) {
    decoded?.cleanup();
    return file;
  }

  try {
    const longestEdge = Math.max(decoded.width, decoded.height);
    if (longestEdge <= maxEdge && file.size <= maxTargetBytes) {
      return file;
    }

    const scale = longestEdge > maxEdge ? maxEdge / longestEdge : 1;
    const targetWidth = Math.max(1, Math.round(decoded.width * scale));
    const targetHeight = Math.max(1, Math.round(decoded.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return file;
    }

    ctx.drawImage(decoded.source, 0, 0, targetWidth, targetHeight);
    let blob =
      (await canvasToBlob(canvas, "image/webp", quality)) ??
      (await canvasToBlob(canvas, "image/jpeg", quality));
    if (blob && blob.size > maxTargetBytes) {
      blob =
        (await canvasToBlob(canvas, "image/webp", 0.72)) ??
        (await canvasToBlob(canvas, "image/jpeg", 0.72));
    }
    if (!blob || (blob.size >= file.size && longestEdge <= maxEdge)) {
      return file;
    }

    const ext = blob.type === "image/jpeg" ? "jpg" : "webp";
    const stem = file.name.replace(/\.[^.]+$/, "") || "upload";
    return new File([blob], `${stem}.${ext}`, { type: blob.type || "image/webp" });
  } catch {
    return file;
  } finally {
    decoded.cleanup();
  }
}
