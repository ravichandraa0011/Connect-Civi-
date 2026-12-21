import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

export const PUBLIC_PROJECT_STORAGE_DIR = path.resolve(process.cwd(), 'storage', 'public', 'projects');
export const PUBLIC_AVATAR_STORAGE_DIR = path.resolve(process.cwd(), 'storage', 'public', 'avatars');
export const PRIVATE_LICENSE_STORAGE_DIR = path.resolve(process.cwd(), 'storage', 'private', 'licenses');

let dirsEnsured = false;

export function ensureStorageDirectories(): void {
  if (dirsEnsured) return;
  fs.mkdirSync(PUBLIC_PROJECT_STORAGE_DIR, { recursive: true });
  fs.mkdirSync(PUBLIC_AVATAR_STORAGE_DIR, { recursive: true });
  fs.mkdirSync(PRIVATE_LICENSE_STORAGE_DIR, { recursive: true });
  dirsEnsured = true;
}

export function resolveSafeStoragePath(baseDir: string, storageKey: string): string | null {
  const cleanKey = path.basename(storageKey);
  if (!cleanKey || cleanKey !== storageKey) {
    return null;
  }
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, cleanKey);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}

export type DetectedMimeType = 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';

export function detectFileMimeType(buffer: Buffer): DetectedMimeType | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  // PDF: %PDF-
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }
  return null;
}

export async function computeDHash(buffer: Buffer): Promise<string> {
  const { data } = await sharp(buffer)
    .grayscale()
    .resize(9, 8, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  let bits = '';
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const left = data[row * 9 + col];
      const right = data[row * 9 + col + 1];
      bits += left > right ? '1' : '0';
    }
  }

  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return hex;
}

export async function processAndSaveProjectPhoto(buffer: Buffer): Promise<{
  storageKey: string;
  width: number;
  height: number;
  dHash: string;
}> {
  ensureStorageDirectories();

  const mime = detectFileMimeType(buffer);
  if (mime !== 'image/jpeg' && mime !== 'image/png' && mime !== 'image/webp') {
    throw new Error('Photo must be a valid JPG, PNG, or WEBP image.');
  }

  const meta = await sharp(buffer).metadata();
  const longestSide = Math.max(meta.width ?? 0, meta.height ?? 0);
  if (longestSide < 800) {
    throw new Error('Photo longest side must be at least 800 pixels.');
  }

  const processed = await sharp(buffer)
    .rotate()
    .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });

  const dHash = await computeDHash(processed.data);
  const storageKey = `${crypto.randomUUID()}.webp`;
  const targetPath = resolveSafeStoragePath(PUBLIC_PROJECT_STORAGE_DIR, storageKey);
  if (!targetPath) {
    throw new Error('Invalid storage path.');
  }

  await fs.promises.writeFile(targetPath, processed.data);

  return {
    storageKey,
    width: processed.info.width,
    height: processed.info.height,
    dHash,
  };
}

export async function processAndSaveAvatar(buffer: Buffer): Promise<{
  avatarUrl: string;
}> {
  ensureStorageDirectories();

  const mime = detectFileMimeType(buffer);
  if (mime !== 'image/jpeg' && mime !== 'image/png' && mime !== 'image/webp') {
    throw new Error('Profile photo must be a valid JPG, PNG, or WEBP image.');
  }

  const processed = await sharp(buffer)
    .rotate()
    .resize(400, 400, { fit: 'cover', position: 'attention' })
    .webp({ quality: 84 })
    .toBuffer();

  const fileName = `avatar-${crypto.randomUUID()}.webp`;
  const targetPath = resolveSafeStoragePath(PUBLIC_AVATAR_STORAGE_DIR, fileName);
  if (!targetPath) {
    throw new Error('Invalid avatar storage path.');
  }

  await fs.promises.writeFile(targetPath, processed);
  return {
    avatarUrl: `/api/media/avatars/${fileName}`,
  };
}

export async function savePrivateLicenseDocument(
  buffer: Buffer,
  originalFileName: string
): Promise<{ storageKey: string; mimeType: DetectedMimeType; sizeBytes: number }> {
  ensureStorageDirectories();

  const mime = detectFileMimeType(buffer);
  if (mime !== 'application/pdf' && mime !== 'image/jpeg' && mime !== 'image/png') {
    throw new Error('License file must be a valid PDF, JPG, or PNG file.');
  }
  if (buffer.length > 10 * 1024 * 1024) {
    throw new Error('License file must be at most 10 MB.');
  }

  const ext = mime === 'application/pdf' ? 'pdf' : mime === 'image/png' ? 'png' : 'jpg';
  const storageKey = `lic-${crypto.randomUUID()}.${ext}`;
  const targetPath = resolveSafeStoragePath(PRIVATE_LICENSE_STORAGE_DIR, storageKey);
  if (!targetPath) {
    throw new Error('Invalid license storage path.');
  }
  await fs.promises.writeFile(targetPath, buffer);

  return {
    storageKey,
    mimeType: mime,
    sizeBytes: buffer.length,
  };
}

export async function generateDemoArchitecturalPhoto(params: {
  fileName: string;
  title: string;
  subtitle: string;
  variant: 'bridge' | 'tower' | 'residence' | 'water' | 'plan';
}): Promise<{ storageKey: string; width: number; height: number; dHash: string }> {
  ensureStorageDirectories();
  const targetPath = resolveSafeStoragePath(PUBLIC_PROJECT_STORAGE_DIR, params.fileName);
  if (!targetPath) {
    throw new Error('Invalid demo photo filename.');
  }

  if (fs.existsSync(targetPath)) {
    const existing = await fs.promises.readFile(targetPath);
    const meta = await sharp(existing).metadata();
    const dHash = await computeDHash(existing);
    return {
      storageKey: params.fileName,
      width: meta.width ?? 1200,
      height: meta.height ?? 800,
      dHash,
    };
  }

  const escapedTitle = params.title.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const escapedSub = params.subtitle.replace(/&/g, '&amp;').replace(/</g, '&lt;');

  let geometry = '';
  if (params.variant === 'bridge') {
    geometry = `
      <line x1="100" y1="540" x2="1100" y2="540" stroke="#1E2A32" stroke-width="6"/>
      <rect x="280" y="240" width="24" height="360" fill="#1D5C63"/>
      <rect x="896" y="240" width="24" height="360" fill="#1D5C63"/>
      <path d="M100 540 Q292 260 292 250 Q600 480 908 250 Q908 260 1100 540" fill="none" stroke="#1D5C63" stroke-width="3"/>
      <line x1="400" y1="360" x2="400" y2="540" stroke="#5C6770" stroke-width="2"/>
      <line x1="500" y1="415" x2="500" y2="540" stroke="#5C6770" stroke-width="2"/>
      <line x1="600" y1="435" x2="600" y2="540" stroke="#5C6770" stroke-width="2"/>
      <line x1="700" y1="415" x2="700" y2="540" stroke="#5C6770" stroke-width="2"/>
      <line x1="800" y1="360" x2="800" y2="540" stroke="#5C6770" stroke-width="2"/>
    `;
  } else if (params.variant === 'tower') {
    geometry = `
      <rect x="340" y="160" width="240" height="440" fill="none" stroke="#1E2A32" stroke-width="4"/>
      <rect x="620" y="240" width="220" height="360" fill="none" stroke="#1D5C63" stroke-width="4"/>
      <line x1="340" y1="240" x2="580" y2="240" stroke="#5C6770" stroke-width="2"/>
      <line x1="340" y1="320" x2="580" y2="320" stroke="#5C6770" stroke-width="2"/>
      <line x1="340" y1="400" x2="580" y2="400" stroke="#5C6770" stroke-width="2"/>
      <line x1="340" y1="480" x2="580" y2="480" stroke="#5C6770" stroke-width="2"/>
      <line x1="340" y1="160" x2="580" y2="600" stroke="#D5D9DD" stroke-width="2"/>
      <line x1="580" y1="160" x2="340" y2="600" stroke="#D5D9DD" stroke-width="2"/>
    `;
  } else if (params.variant === 'water') {
    geometry = `
      <rect x="180" y="280" width="380" height="220" fill="none" stroke="#1D5C63" stroke-width="4"/>
      <circle cx="820" cy="390" r="110" fill="none" stroke="#1E2A32" stroke-width="4"/>
      <circle cx="820" cy="390" r="70" fill="none" stroke="#5C6770" stroke-width="2"/>
      <line x1="560" y1="390" x2="710" y2="390" stroke="#1D5C63" stroke-width="5"/>
      <line x1="220" y1="340" x2="520" y2="340" stroke="#5C6770" stroke-width="2"/>
      <line x1="220" y1="440" x2="520" y2="440" stroke="#5C6770" stroke-width="2"/>
    `;
  } else if (params.variant === 'plan') {
    geometry = `
      <rect x="200" y="180" width="800" height="400" fill="none" stroke="#1D5C63" stroke-width="3"/>
      <line x1="200" y1="340" x2="1000" y2="340" stroke="#1D5C63" stroke-width="2"/>
      <line x1="520" y1="180" x2="520" y2="580" stroke="#1D5C63" stroke-width="2"/>
      <line x1="780" y1="180" x2="780" y2="580" stroke="#1D5C63" stroke-width="2"/>
      <rect x="260" y="220" width="180" height="80" fill="#E4EEEF" stroke="#1D5C63" stroke-width="1.5"/>
      <rect x="560" y="380" width="180" height="140" fill="#E4EEEF" stroke="#1D5C63" stroke-width="1.5"/>
    `;
  } else {
    geometry = `
      <polygon points="240,340 600,180 960,340" fill="none" stroke="#1D5C63" stroke-width="4"/>
      <rect x="280" y="340" width="640" height="250" fill="none" stroke="#1E2A32" stroke-width="4"/>
      <rect x="350" y="400" width="140" height="190" fill="none" stroke="#5C6770" stroke-width="2"/>
      <rect x="560" y="400" width="280" height="120" fill="#E4EEEF" stroke="#1D5C63" stroke-width="2"/>
    `;
  }

  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
    <rect width="1200" height="800" fill="#FAFAF8"/>
    <g stroke="#E4E7EA" stroke-width="1">
      <line x1="0" y1="160" x2="1200" y2="160"/>
      <line x1="0" y1="320" x2="1200" y2="320"/>
      <line x1="0" y1="480" x2="1200" y2="480"/>
      <line x1="0" y1="640" x2="1200" y2="640"/>
      <line x1="200" y1="0" x2="200" y2="800"/>
      <line x1="400" y1="0" x2="400" y2="800"/>
      <line x1="600" y1="0" x2="600" y2="800"/>
      <line x1="800" y1="0" x2="800" y2="800"/>
      <line x1="1000" y1="0" x2="1000" y2="800"/>
    </g>
    <rect x="48" y="48" width="1104" height="704" fill="none" stroke="#D5D9DD" stroke-width="2"/>
    ${geometry}
    <rect x="48" y="652" width="1104" height="100" fill="#F3F3F1" stroke="#D5D9DD" stroke-width="1"/>
    <text x="80" y="698" font-family="sans-serif" font-size="26" font-weight="600" fill="#1E2A32">${escapedTitle}</text>
    <text x="80" y="730" font-family="sans-serif" font-size="18" fill="#5C6770">${escapedSub}</text>
  </svg>`;

  const processed = await sharp(Buffer.from(svg))
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });

  await fs.promises.writeFile(targetPath, processed.data);
  const dHash = await computeDHash(processed.data);

  return {
    storageKey: params.fileName,
    width: processed.info.width,
    height: processed.info.height,
    dHash,
  };
}
