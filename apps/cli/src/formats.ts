import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { resolveId } from './resolve';

// The format commands get the API passed in, so the specs can record the
// requests without a server
export interface Api {
  request: (
    path: string,
    init?: { method?: string; body?: unknown }
  ) => Promise<any>;
  uploadFile: (file: string) => Promise<{ path: string }>;
  apiUrl: () => string;
}

const enc = encodeURIComponent;
const isNone = (value: string) =>
  !value.trim() || value.trim().toLowerCase() === 'none';
const isUrl = (value: string) => /^https?:\/\//i.test(value);

export const FORMAT_KINDS = ['photo', 'video', 'ugc'] as const;
export const LIFECYCLES = [
  'idea',
  'testing',
  'active',
  'paused',
  'retired',
] as const;
export const LOG_KINDS = [
  'learning',
  'rule_change',
  'test_result',
  'decision',
  'note',
] as const;
export const ASSET_KINDS = ['reference', 'overlay', 'template', 'other'] as const;

const either = (choices: readonly string[]) =>
  `${choices.slice(0, -1).join(', ')} oder ${choices[choices.length - 1]}`;

// case-insensitive, "rule-change" works like "rule_change"
export function pick(value: string, choices: readonly string[], flag: string) {
  const wanted = value.trim().toLowerCase().replace(/-/g, '_');
  if (!choices.includes(wanted)) {
    throw new Error(`${flag} muss ${either(choices)} sein, nicht "${value}"`);
  }
  return wanted;
}

// `none` clears the field (null), anything else has to be the given shape
export function parseJsonFlag(
  text: string,
  flag: string,
  shape: 'object' | 'array'
) {
  if (isNone(text)) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (err) {
    throw new Error(`${flag} ist kein gültiges JSON: ${(err as Error).message}`);
  }
  if (shape === 'array' && !Array.isArray(value)) {
    throw new Error(
      `${flag} muss ein JSON-Array sein, z. B. '[{"label": "Skript", "value": "https://…"}]'`
    );
  }
  if (
    shape === 'object' &&
    (typeof value !== 'object' || value === null || Array.isArray(value))
  ) {
    throw new Error(
      `${flag} muss ein JSON-Objekt sein, z. B. '{"hitThreshold": 10000}'`
    );
  }
  return value;
}

/** The options of formats:create and formats:update as yargs parses them */
export interface FormatFieldArgs {
  name?: string;
  description?: string;
  app?: string;
  kind?: string;
  language?: string;
  lifecycle?: string;
  retiredReason?: string;
  playbook?: string;
  playbookFile?: string;
  spec?: string;
  resources?: string;
  changeNote?: string;
}

function readPlaybook(file: string) {
  try {
    return readFileSync(file, 'utf8');
  } catch (err) {
    throw new Error(
      `--playbook-file ${file} nicht lesbar (${
        (err as NodeJS.ErrnoException).code || (err as Error).message
      })`
    );
  }
}

// Only what was passed goes into the body: the API keeps every missing field
// as it is, `null` clears one
export async function formatFields(
  args: FormatFieldArgs,
  resolveApp: (value: string) => Promise<string>
) {
  if (args.playbook !== undefined && args.playbookFile !== undefined) {
    throw new Error('--playbook und --playbook-file schließen sich aus');
  }
  const body: Record<string, unknown> = {};
  if (args.name !== undefined) body.name = args.name;
  if (args.description !== undefined) {
    body.description = args.description || null;
  }
  if (args.app !== undefined) {
    body.appId = isNone(args.app) ? null : await resolveApp(args.app);
  }
  if (args.kind !== undefined) {
    body.kind = isNone(args.kind)
      ? null
      : pick(args.kind, FORMAT_KINDS, '--kind').toUpperCase();
  }
  if (args.language !== undefined) {
    body.language = isNone(args.language) ? null : args.language.trim();
  }
  if (args.lifecycle !== undefined) {
    body.lifecycle = pick(args.lifecycle, LIFECYCLES, '--lifecycle').toUpperCase();
  }
  if (args.retiredReason !== undefined) {
    body.retiredReason = args.retiredReason || null;
  }
  if (args.playbook !== undefined) body.playbook = args.playbook || null;
  if (args.playbookFile !== undefined) {
    body.playbook = readPlaybook(args.playbookFile) || null;
  }
  if (args.spec !== undefined) {
    body.spec = parseJsonFlag(args.spec, '--spec', 'object');
  }
  if (args.resources !== undefined) {
    body.resources = parseJsonFlag(args.resources, '--resources', 'array');
  }
  if (args.changeNote !== undefined) {
    if (!('playbook' in body)) {
      throw new Error(
        '--change-note gehört zu --playbook oder --playbook-file (es landet als Regeländerung im Log)'
      );
    }
    body.changeNote = args.changeNote;
  }
  return body;
}

export function detailQuery(args: { days?: number; hitThreshold?: number }) {
  const query = new URLSearchParams();
  if (args.days !== undefined) {
    if (!Number.isInteger(args.days) || args.days < 1 || args.days > 365) {
      throw new Error('--days muss eine ganze Zahl von 1 bis 365 sein');
    }
    query.set('days', String(args.days));
  }
  if (args.hitThreshold !== undefined) {
    if (!Number.isInteger(args.hitThreshold) || args.hitThreshold < 1) {
      throw new Error('--hit-threshold muss eine ganze Zahl ab 1 sein');
    }
    query.set('hitThreshold', String(args.hitThreshold));
  }
  return query;
}

export async function formatId(api: Api, value: string) {
  return resolveId(value, await api.request('/formats'), 'Format');
}

const formatPath = async (api: Api, format: string) =>
  `/formats/${enc(await formatId(api, format))}`;

export async function showFormat(
  api: Api,
  format: string,
  args: { days?: number; hitThreshold?: number }
) {
  const query = detailQuery(args);
  return api.request(
    `${await formatPath(api, format)}${query.size ? `?${query}` : ''}`
  );
}

export async function createFormat(
  api: Api,
  args: FormatFieldArgs & { name: string },
  resolveApp: (value: string) => Promise<string>
) {
  return api.request('/formats', {
    method: 'POST',
    body: await formatFields(args, resolveApp),
  });
}

export async function updateFormat(
  api: Api,
  format: string,
  args: FormatFieldArgs,
  resolveApp: (value: string) => Promise<string>
) {
  const body = await formatFields(args, resolveApp);
  if (!Object.keys(body).length) {
    throw new Error(
      'Nichts zu ändern: --name, -d, --app, --kind, --language, --lifecycle, --retired-reason, --playbook(-file), --spec oder --resources angeben.'
    );
  }
  return api.request(await formatPath(api, format), { method: 'PUT', body });
}

export async function addLog(
  api: Api,
  format: string,
  args: { body: string; kind?: string; postUrl?: string }
) {
  if (!args.body.trim()) throw new Error('Text des Eintrags fehlt');
  return api.request(`${await formatPath(api, format)}/logs`, {
    method: 'POST',
    body: {
      kind: pick(args.kind || 'learning', LOG_KINDS, '--kind').toUpperCase(),
      body: args.body,
      ...(args.postUrl ? { postUrl: args.postUrl } : {}),
    },
  });
}

export async function deleteLog(api: Api, format: string, logId: string) {
  return api.request(`${await formatPath(api, format)}/logs/${enc(logId)}`, {
    method: 'DELETE',
  });
}

// A file on R2 (our media bucket or the API's own host) is kept as it is,
// other URLs and local files get uploaded first, since links of other sites
// can expire
export function isOwnMedia(url: string, apiBase: string) {
  const host = new URL(url).hostname;
  return (
    host.startsWith('vibeschedule-media.') || host === new URL(apiBase).hostname
  );
}

export function assetLabel(source: string) {
  if (!isUrl(source)) return basename(source);
  const url = new URL(source);
  return decodeURIComponent(basename(url.pathname)) || url.hostname;
}

export async function assetPath(api: Api, source: string, upload: boolean) {
  if (!isUrl(source)) {
    if (!upload) {
      throw new Error('--no-upload geht nur mit einer URL, nicht mit einer Datei');
    }
    return (await api.uploadFile(source)).path;
  }
  if (!upload || isOwnMedia(source, api.apiUrl())) return source;
  const uploaded: { path: string } = await api.request('/upload-from-url', {
    method: 'POST',
    body: { url: source },
  });
  return uploaded.path;
}

export async function addAsset(
  api: Api,
  format: string,
  source: string,
  args: { label?: string; kind?: string; upload?: boolean }
) {
  const path = await formatPath(api, format);
  const kind = args.kind ? pick(args.kind, ASSET_KINDS, '--kind') : undefined;
  return api.request(`${path}/assets`, {
    method: 'POST',
    body: {
      label: args.label?.trim() || assetLabel(source),
      path: await assetPath(api, source, args.upload !== false),
      ...(kind ? { kind } : {}),
    },
  });
}

export async function deleteAsset(api: Api, format: string, assetId: string) {
  return api.request(
    `${await formatPath(api, format)}/assets/${enc(assetId)}`,
    { method: 'DELETE' }
  );
}

export async function pinReference(
  api: Api,
  format: string,
  channelId: string,
  post: string,
  note?: string
) {
  return api.request(`${await formatPath(api, format)}/references`, {
    method: 'PUT',
    body: {
      integrationId: channelId,
      post,
      ...(note !== undefined ? { note: note || null } : {}),
    },
  });
}

export async function unpinReference(api: Api, format: string, refId: string) {
  return api.request(
    `${await formatPath(api, format)}/references/${enc(refId)}`,
    { method: 'DELETE' }
  );
}

// everything of `source` moves to `target`, then `source` is deleted
export async function mergeFormats(api: Api, source: string, target: string) {
  const formats = await api.request('/formats');
  const sourceFormatId = resolveId(source, formats, 'Format');
  const targetId = resolveId(target, formats, 'Format');
  if (sourceFormatId === targetId) {
    throw new Error('Quelle und Ziel sind dasselbe Format');
  }
  return api.request(`/formats/${enc(targetId)}/merge`, {
    method: 'POST',
    body: { sourceFormatId },
  });
}
