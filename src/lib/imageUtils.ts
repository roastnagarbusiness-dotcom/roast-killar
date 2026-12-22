import { AllowedMimeType, FIELD_LIMITS } from '../types';

export interface CompressedImage {
  dataUrl: string;
  mimeType: AllowedMimeType;
  sizeBytes: number;
}

/**
 * Resizes and compresses an uploaded image file so it fits comfortably
 * inside an isolated Firestore media document (< 300 KB).
 */
export async function compressImageFile(
  file: File,
  options: { maxWidth?: number; maxHeight?: number; quality?: number } = {}
): Promise<CompressedImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select a valid image file (PNG, JPG, or WebP).');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('Image is too large. Please choose a file smaller than 12 MB.');
  }

  const maxWidth = options.maxWidth ?? 900;
  const maxHeight = options.maxHeight ?? 900;
  const initialQuality = options.quality ?? 0.72;

  const dataUrlInput = await readFileAsDataUrl(file);
  const image = await loadImage(dataUrlInput);

  let width = image.width;
  let height = image.height;
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  width = Math.max(1, Math.round(width * scale));
  height = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not process image in this browser.');
  }

  ctx.fillStyle = '#0A0C0F';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);

  // Use image/jpeg for compact compression (or png for very crisp QR codes if small enough)
  let mimeType: AllowedMimeType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  let resultUrl = canvas.toDataURL(mimeType, initialQuality);

  if (resultUrl.length > FIELD_LIMITS.MEDIA_DATA_URL_MAX * 0.85) {
    mimeType = 'image/jpeg';
    let q = initialQuality;
    while (resultUrl.length > FIELD_LIMITS.MEDIA_DATA_URL_MAX * 0.85 && q >= 0.35) {
      resultUrl = canvas.toDataURL(mimeType, q);
      q -= 0.1;
    }
  }

  if (resultUrl.length > FIELD_LIMITS.MEDIA_DATA_URL_MAX * 0.92) {
    // Second resize pass
    const reducedCanvas = document.createElement('canvas');
    reducedCanvas.width = Math.max(1, Math.round(width * 0.65));
    reducedCanvas.height = Math.max(1, Math.round(height * 0.65));
    const rctx = reducedCanvas.getContext('2d');
    if (rctx) {
      rctx.fillStyle = '#0A0C0F';
      rctx.fillRect(0, 0, reducedCanvas.width, reducedCanvas.height);
      rctx.drawImage(image, 0, 0, reducedCanvas.width, reducedCanvas.height);
      mimeType = 'image/jpeg';
      resultUrl = reducedCanvas.toDataURL(mimeType, 0.58);
    }
  }

  if (resultUrl.length > FIELD_LIMITS.MEDIA_DATA_URL_MAX) {
    throw new Error('Compressed image still exceeds size limit. Please upload a smaller screenshot.');
  }

  return {
    dataUrl: resultUrl,
    mimeType,
    sizeBytes: Math.round((resultUrl.length * 3) / 4),
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
    img.src = src;
  });
}
