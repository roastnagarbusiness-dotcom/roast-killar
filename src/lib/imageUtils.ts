import { AllowedMimeType, FIELD_LIMITS } from '../types';

export interface CompressedImage {
  dataUrl: string;
  mimeType: AllowedMimeType;
  sizeBytes: number;
}

export interface CompressOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  maxDataUrlLength?: number;
  backgroundColor?: string;
  forceJpeg?: boolean;
}

/**
 * Resizes and compresses an uploaded image file into a compact base64 Data URL
 * strictly under maxDataUrlLength (defaults to 200 KB) so Firestore saves succeed reliably.
 */
export async function compressImageFile(
  file: File,
  options: CompressOptions = {}
): Promise<CompressedImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select a valid image file (PNG, JPG, or WebP).');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Image is too large. Please choose a file smaller than 15 MB.');
  }

  const maxWidth = options.maxWidth ?? 900;
  const maxHeight = options.maxHeight ?? 900;
  const initialQuality = options.quality ?? 0.78;
  const targetMaxLen = Math.min(
    options.maxDataUrlLength ?? 200000,
    FIELD_LIMITS.MEDIA_DATA_URL_MAX
  );
  const bgColor = options.backgroundColor ?? '#0A0C0F';
  const forceJpeg = options.forceJpeg ?? true;

  const dataUrlInput = await readFileAsDataUrl(file);
  const image = await loadImage(dataUrlInput);

  let width = image.width;
  let height = image.height;
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  width = Math.max(1, Math.round(width * scale));
  height = Math.max(1, Math.round(height * scale));

  const renderAt = (w: number, h: number, mime: AllowedMimeType, q: number): string => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w));
    canvas.height = Math.max(1, Math.round(h));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not process image in this browser.');
    }
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL(mime, q);
  };

  let mimeType: AllowedMimeType =
    !forceJpeg && file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  let resultUrl = renderAt(width, height, mimeType, initialQuality);

  // Step down JPEG quality iteratively until under targetMaxLen
  if (resultUrl.length > targetMaxLen) {
    mimeType = 'image/jpeg';
    const qualities = [0.72, 0.62, 0.52, 0.42, 0.34];
    for (const q of qualities) {
      resultUrl = renderAt(width, height, mimeType, q);
      if (resultUrl.length <= targetMaxLen) break;
    }
  }

  // If still above limit, progressively downscale dimensions
  const dimensionFactors = [0.75, 0.55, 0.4];
  for (const factor of dimensionFactors) {
    if (resultUrl.length <= targetMaxLen) break;
    mimeType = 'image/jpeg';
    resultUrl = renderAt(width * factor, height * factor, mimeType, 0.55);
  }

  if (resultUrl.length > targetMaxLen) {
    throw new Error(
      `Compressed image is ${Math.round(resultUrl.length / 1024)} KB (limit is ${Math.round(
        targetMaxLen / 1024
      )} KB). Please crop or upload a smaller image.`
    );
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
