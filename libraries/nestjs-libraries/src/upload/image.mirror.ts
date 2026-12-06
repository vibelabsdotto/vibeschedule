import { putObject } from '@vibeschedule/nestjs-libraries/upload/r2.uploader';
import { ssrfSafeFetch } from '@vibeschedule/nestjs-libraries/upload/ssrf.guard';

export const IMAGE_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export interface FetchedImage {
  body: Buffer;
  mime: string;
  ext: string;
}

/** a jpeg, png or webp up to maxSize, null when it cannot be loaded */
export async function fetchImage(
  url: string,
  maxSize: number,
  signal?: AbortSignal
): Promise<FetchedImage | null> {
  try {
    const response = await ssrfSafeFetch(url, { signal });
    const mime = (response.headers.get('content-type') || '').split(';')[0];
    const ext = IMAGE_MIME[mime];
    if (!response.ok || !ext) {
      await response.body?.cancel();
      return null;
    }
    const body = Buffer.from(await response.arrayBuffer());
    return body.length > maxSize ? null : { body, mime, ext };
  } catch {
    return null;
  }
}

/**
 * Copies an image to the bucket under `<key>.<ext>` and returns its public
 * URL. Signed platform CDN URLs (TikTok, Instagram) expire or refuse other
 * sites, the bucket copy does not. Null when it cannot be loaded.
 */
export async function mirrorImage(
  key: string,
  url: string,
  maxSize: number,
  signal?: AbortSignal
): Promise<string | null> {
  const image = await fetchImage(url, maxSize, signal);
  if (!image) {
    return null;
  }
  try {
    return `${await putObject(
      `${key}.${image.ext}`,
      image.body,
      image.mime
    )}?v=${Date.now()}`;
  } catch {
    return null;
  }
}
