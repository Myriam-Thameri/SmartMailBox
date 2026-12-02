import * as FileSystem from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import { Image } from 'react-native';

/**
 * Les images sont stockées en base64 directement dans Firestore (pas de Storage).
 * Ces limites gardent chaque document très loin de la limite de 1 Mo.
 */
export const FACE_MAX_SIZE = 256;
export const FACE_JPEG_QUALITY = 0.7;
export const MAIL_MAX_WIDTH = 640;
export const MAIL_JPEG_QUALITY = 0.6;

/** ~240 Ko d'image binaire par champ, ~525 Ko pour un document complet. */
export const MAX_IMAGE_BASE64_CHARS = 320_000;
export const MAX_DOCUMENT_BASE64_CHARS = 700_000;

const BASE64_RE = /^[A-Za-z0-9+/=\r\n]+$/;

/** Metro renvoie des URI http pour les assets : on les télécharge en local. */
export async function toLocalFile(uri: string): Promise<string> {
  if (!/^https?:\/\//.test(uri)) return uri;
  const target = `${FileSystem.cacheDirectory}firebase-base64-${Date.now()}.jpg`;
  const result = await FileSystem.downloadAsync(uri, target);
  return result.uri;
}

function getSize(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    Image.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      error => reject(error),
    );
  });
}

async function encodeJpeg(
  uri: string,
  resize: { width?: number; height?: number } | undefined,
  quality: number,
): Promise<string> {
  const result = await ImageManipulator.manipulateAsync(
    uri,
    resize ? [{ resize }] : [],
    {
      compress: quality,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    },
  );
  if (!result.base64) throw new Error('Impossible de encoder l’image en base64.');
  return result.base64;
}

/** Compresse jusqu'à respecter le budget, en réduisant doucement taille et qualité. */
async function encodeWithinBudget(
  uri: string,
  initial: { width?: number; height?: number } | undefined,
  initialQuality: number,
): Promise<string> {
  const attempts = [
    { factor: 1, quality: initialQuality },
    { factor: 0.8, quality: Math.max(0.4, initialQuality - 0.1) },
    { factor: 0.6, quality: 0.45 },
  ];

  let last = '';
  for (const attempt of attempts) {
    const width = initial?.width === undefined
      ? undefined
      : Math.max(1, Math.round(initial.width * attempt.factor));
    const height = initial?.height === undefined
      ? undefined
      : Math.max(1, Math.round(initial.height * attempt.factor));
    last = await encodeJpeg(uri, width ? { width, height } : undefined, attempt.quality);
    if (last.length <= MAX_IMAGE_BASE64_CHARS) return last;
  }

  throw new Error('Image trop volumineuse pour Firestore après compression.');
}

/** Visage / avatar : 256 x 256 max, JPEG qualité 70. */
export async function encodeFaceImage(uri: string): Promise<string> {
  const local = await toLocalFile(uri);
  const { width, height } = await getSize(local);
  const scale = Math.min(1, FACE_MAX_SIZE / width, FACE_MAX_SIZE / height);
  const resize = {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
  return encodeWithinBudget(local, resize, FACE_JPEG_QUALITY);
}

/** Photo du courrier : 640 px de large max, JPEG qualité 60. */
export async function encodeMailImage(uri: string): Promise<string> {
  const local = await toLocalFile(uri);
  const { width, height } = await getSize(local);
  const resize = width > MAIL_MAX_WIDTH
    ? { width: MAIL_MAX_WIDTH, height: Math.max(1, Math.round(height * MAIL_MAX_WIDTH / width)) }
    : { width, height };
  return encodeWithinBudget(local, resize, MAIL_JPEG_QUALITY);
}

/** Vérifie la taille cumulée des champs base64 d'un document avant écriture. */
export function assertDocumentSize(fields: Record<string, string | null | undefined>): void {
  const bytes = Object.values(fields).reduce(
    (sum, value) => sum + (value?.length ?? 0),
    0,
  );
  if (bytes > MAX_DOCUMENT_BASE64_CHARS) {
    throw new Error('Document Firestore trop volumineux (images base64).');
  }
}

/** Transforme le base64 stocké en URI que `<Image>` sait afficher. */
export function decodeBase64Image(value?: string | null): string | null {
  if (!value) return null;
  if (value.startsWith('data:') || /^(file:|content:|https?:)/.test(value)) return value;
  return BASE64_RE.test(value) ? `data:image/jpeg;base64,${value}` : null;
}
