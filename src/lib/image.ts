export interface ProcessedImage {
  dataUrl: string;
  width: number;
  height: number;
}

const MAX_SIDE = 2048;

export async function processReferenceImage(file: File): Promise<ProcessedImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Not an image');
  }
  const dataUrl = await readAsDataUrl(file);
  const image = await loadImage(dataUrl);
  let width = image.naturalWidth;
  let height = image.naturalHeight;
  if (!width || !height) throw new Error('Empty image');
  const ratio = Math.min(1, MAX_SIDE / Math.max(width, height));
  if (ratio < 1) {
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, width, height);
  const keepPng = file.type === 'image/png' || file.type === 'image/webp';
  const output = canvas.toDataURL(keepPng ? 'image/png' : 'image/jpeg', 0.9);
  return { dataUrl: output, width, height };
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not decode the image'));
    image.src = src;
  });
}

export function fittedImageSize(
  imageWidth: number,
  imageHeight: number,
  areaWidth: number,
  areaHeight: number,
  scale = 1,
): { width: number; height: number } {
  if (imageWidth <= 0 || imageHeight <= 0 || areaWidth <= 0 || areaHeight <= 0) {
    return { width: 0, height: 0 };
  }
  const aspect = imageWidth / imageHeight;
  let width = areaWidth;
  let height = areaWidth / aspect;
  if (height > areaHeight) {
    height = areaHeight;
    width = areaHeight * aspect;
  }
  return { width: width * scale, height: height * scale };
}
