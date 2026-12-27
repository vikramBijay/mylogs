import type { PhotoAsset } from "@/types/mylog";

export const IMAGE_WIDTHS = {
  thumb: 480,
  full: 1600,
} as const;

const UPLOAD_MARKER = "/image/upload/";

function injectTransformation(originalUrl: string, transformation: string): string {
  if (!originalUrl || !originalUrl.includes(UPLOAD_MARKER)) {
    return originalUrl;
  }
  const index = originalUrl.indexOf(UPLOAD_MARKER);
  const prefix = originalUrl.slice(0, index + UPLOAD_MARKER.length);
  const suffix = originalUrl.slice(index + UPLOAD_MARKER.length);
  return `${prefix}${transformation}/${suffix}`;
}

// Optimized display URL (never replaces the original stored asset).
export function buildOptimizedImageUrl(photo: PhotoAsset, maxWidth = 960): string {
  if (!photo.originalUrl) {
    return "";
  }
  const safeWidth = Math.max(160, Math.min(2400, Math.round(maxWidth)));
  return injectTransformation(photo.originalUrl, `f_auto,q_auto,w_${safeWidth},c_limit`);
}

// Download URL targeting the exact untouched original image format.
export function buildOriginalDownloadUrl(photo: PhotoAsset): string {
  if (!photo.originalUrl) {
    return "";
  }
  const safeBaseName = photo.originalFilename
    .replace(/\.[^.]+$/, "")
    .replace(/[^A-Za-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);

  const transform = safeBaseName ? `fl_attachment:${safeBaseName}` : "fl_attachment";
  return injectTransformation(photo.originalUrl, transform);
}

export async function readImageDimensions(
  blob: Blob
): Promise<{ width: number; height: number }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob);
      const result = { width: bitmap.width, height: bitmap.height };
      bitmap.close();
      return result;
    } catch {
      // Fall through to HTMLImageElement loader
    }
  }

  return new Promise<{ width: number; height: number }>((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth || 1, height: img.naturalHeight || 1 });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ width: 1, height: 1 });
    };
    img.src = url;
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename || "mylog-photo";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
