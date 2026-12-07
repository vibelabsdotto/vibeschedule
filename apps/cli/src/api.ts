import { readFileSync } from 'fs';
import { basename, extname } from 'path';

const DEFAULT_API_URL = 'https://vibeschedule.vibelabs.to/api';

const MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.m4v': 'video/x-m4v',
  '.webm': 'video/webm',
};

export function apiUrl() {
  return (process.env.VIBESCHEDULE_API_URL || DEFAULT_API_URL).replace(
    /\/+$/,
    ''
  );
}

export async function request(
  path: string,
  init: { method?: string; body?: unknown } = {}
) {
  const apiKey = process.env.VIBESCHEDULE_API_KEY;
  if (!apiKey) {
    throw new Error(
      'VIBESCHEDULE_API_KEY fehlt. Den Schlüssel findest du in vibeschedule unter Einstellungen > API-Schlüssel.'
    );
  }

  const url = `${apiUrl()}/public/v1${path}`;
  const isForm = init.body instanceof FormData;
  const response = await fetch(url, {
    method: init.method || 'GET',
    headers: {
      Authorization: apiKey,
      ...(init.body && !isForm ? { 'Content-Type': 'application/json' } : {}),
    },
    body: isForm
      ? (init.body as FormData)
      : init.body
      ? JSON.stringify(init.body)
      : undefined,
  }).catch((err: Error & { cause?: { code?: string } }) => {
    throw new Error(
      `Keine Verbindung zu ${url} (${err.cause?.code || err.message})`
    );
  });

  const text = await response.text();
  if (!response.ok) {
    throw apiError(response.status, text, response.headers.get('retry-after'));
  }
  return text ? JSON.parse(text) : null;
}

// In the public API only creating posts is throttled, Retry-After says in
// seconds when the next one goes through
export function apiError(
  status: number,
  text: string,
  retryAfter: string | null
) {
  if (status !== 429) {
    return new Error(`API-Fehler ${status}: ${text.trim()}`);
  }
  const minutes = Math.ceil(Number(retryAfter) / 60);
  return new Error(
    `API-Fehler 429: Stundenlimit für neue Posts erreicht.${
      minutes > 0 ? ` Wieder möglich in ${minutes} Min.` : ''
    }`
  );
}

const fileBlob = (file: string) =>
  new Blob([readFileSync(file)], {
    type: MIME_TYPES[extname(file).toLowerCase()] || 'application/octet-stream',
  });

// to the media library, or another upload route such as a clipper avatar
export function uploadFile(file: string, path = '/upload') {
  const form = new FormData();
  form.append('file', fileBlob(file), basename(file));
  return request(path, { method: 'POST', body: form });
}

const isUrl = (value: string) => /^https?:\/\//i.test(value);

// A shell glob puts slide_10 before slide_2, so local files go by their name
// as Finder sorts it; a list with URLs stays as given
export const mediaOrder = (items: string[]) =>
  items.some(isUrl)
    ? items
    : [...items].sort((a, b) =>
        basename(a).localeCompare(basename(b), undefined, { numeric: true })
      );

// a URL (e.g. a TikTok CDN link) is loaded here and sent like a file
async function mediaPart(item: string) {
  if (!isUrl(item)) {
    return { blob: fileBlob(item), name: basename(item) };
  }
  const response = await fetch(item).catch((err: Error) => {
    throw new Error(`${item} nicht erreichbar (${err.message})`);
  });
  if (!response.ok) {
    throw new Error(`${item} nicht geladen (HTTP ${response.status})`);
  }
  return {
    blob: await response.blob(),
    name: basename(new URL(item).pathname) || 'media',
  };
}

// the slides (or other images) of a published post, in order
export async function uploadPostMedia(
  path: string,
  post: string,
  items: string[]
) {
  const form = new FormData();
  form.append('post', post);
  for (const item of mediaOrder(items)) {
    const { blob, name } = await mediaPart(item);
    form.append('files', blob, name);
  }
  return request(path, { method: 'PUT', body: form });
}
