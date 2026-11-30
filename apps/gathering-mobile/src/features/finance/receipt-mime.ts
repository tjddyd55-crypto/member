import { File } from 'expo-file-system';

export function fileName(uri: string) {
  const part = uri.split('/').pop() ?? 'receipt';
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

function extensionOf(name: string) {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot) : '';
}

export function receiptMime(file: File) {
  const fromType = allowedReceiptMime(file.type);
  if (fromType) return fromType;
  const fromName = mimeFromExtension(file.extension || extensionOf(file.name));
  if (fromName) return fromName;
  throw new Error('영수증은 JPEG, PNG, WebP, PDF만 첨부할 수 있습니다.');
}

export function allowedReceiptMime(mimeType: string) {
  if (mimeType === 'image/jpg') return 'image/jpeg';
  if (
    mimeType === 'application/pdf' ||
    mimeType === 'image/jpeg' ||
    mimeType === 'image/png' ||
    mimeType === 'image/webp'
  ) {
    return mimeType;
  }
  return null;
}

function mimeFromExtension(extension: string) {
  const normalized = extension.toLowerCase();
  if (normalized === '.pdf') return 'application/pdf';
  if (normalized === '.png') return 'image/png';
  if (normalized === '.webp') return 'image/webp';
  if (normalized === '.jpg' || normalized === '.jpeg') return 'image/jpeg';
  return null;
}