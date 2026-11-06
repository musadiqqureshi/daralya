"use client";

/** Storage buckets accept JPEG/PNG/WebP up to 5 MB. */
const MAX_BYTES = 5 * 1024 * 1024;
const OK_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_SIDE = 2000;

async function decode(file: File): Promise<{ img: CanvasImageSource; w: number; h: number; close?: () => void }> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { img: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() };
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const el = new Image();
      el.src = url;
      await el.decode();
      return { img: el, w: el.naturalWidth, h: el.naturalHeight };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

const toBlob = (c: HTMLCanvasElement, q: number) => new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", q));

/**
 * Make a picked photo fit the storage bucket: phone photos (often >5 MB, sometimes HEIC)
 * are downscaled and re-encoded as JPEG. Small JPEG/PNG/WebP files pass through untouched.
 */
export async function prepareImage(file: File): Promise<{ blob: Blob; ext: string; type: string }> {
  if (OK_TYPES.includes(file.type) && file.size <= 1.5 * 1024 * 1024) {
    return { blob: file, ext: file.type.split("/")[1].replace("jpeg", "jpg"), type: file.type };
  }
  let src;
  try {
    src = await decode(file);
  } catch {
    throw new Error("This image format is not supported. Please choose a JPG, PNG or WebP photo.");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(src.w, src.h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(src.w * scale);
  canvas.height = Math.round(src.h * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not process this image.");
  ctx.fillStyle = "#fff"; // flatten transparency for JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(src.img, 0, 0, canvas.width, canvas.height);
  src.close?.();
  for (const q of [0.85, 0.75, 0.6, 0.45]) {
    const blob = await toBlob(canvas, q);
    if (blob && blob.size <= MAX_BYTES) return { blob, ext: "jpg", type: "image/jpeg" };
  }
  throw new Error("Image is too large. Please choose a smaller photo.");
}
