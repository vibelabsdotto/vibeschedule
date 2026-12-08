// What a format is (spec, resources) and how its posts did. A post is a hit
// when its views reach the format's threshold (spec.hitThreshold, else
// DEFAULT_HIT_THRESHOLD); the hit rate counts only posts with known views.

export const DEFAULT_HIT_THRESHOLD = 15000;

export const AI_IMAGES = ['allowed', 'forbidden', 'only', 'mixed'] as const;
export const RESOURCE_KINDS = [
  'script',
  'folder',
  'prompt',
  'link',
  'asset',
] as const;

export interface FormatSpec {
  minSlides?: number | null;
  maxSlides?: number | null;
  /** what the call-to-action slide says or shows */
  ctaSlide?: string | null;
  aiImages?: (typeof AI_IMAGES)[number] | null;
  captionPattern?: string | null;
  /** views from which a post counts as a hit */
  hitThreshold?: number | null;
  checklist?: string[];
}

export interface FormatResource {
  label: string;
  value: string;
  kind?: (typeof RESOURCE_KINDS)[number];
}

export interface PostMetricValues {
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
}

export interface FormatSummaryStats {
  published: number;
  scheduled: number;
  channelCount: number;
  totalViews: number | null;
  medianViews: number | null;
  avgViews: number | null;
  hitThreshold: number;
  hitCount: number;
  /** percent 0..100 with one decimal, null without posts with views */
  hitRate: number | null;
  totalLikes: number | null;
  totalComments: number | null;
  totalShares: number | null;
  totalSaves: number | null;
}

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

export const computeMedian = (values: number[]): number | null => {
  const sorted = values.filter(isNumber).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** the threshold to use: a positive one given, else the default */
export const hitThresholdOf = (value: number | null | undefined) =>
  isNumber(value) && value >= 1 ? Math.floor(value) : DEFAULT_HIT_THRESHOLD;

export const computeFormatSummary = (
  posts: PostMetricValues[],
  options: {
    hitThreshold?: number | null;
    scheduled?: number;
    channelCount?: number;
  } = {}
): FormatSummaryStats => {
  const hitThreshold = hitThresholdOf(options.hitThreshold);
  const known = (key: keyof PostMetricValues) =>
    posts.map((p) => p[key]).filter(isNumber);
  const total = (key: keyof PostMetricValues) => {
    const values = known(key);
    return values.length ? values.reduce((sum, v) => sum + v, 0) : null;
  };

  const views = known('views');
  const totalViews = total('views');
  const hitCount = views.filter((v) => v >= hitThreshold).length;
  return {
    published: posts.length,
    scheduled: options.scheduled ?? 0,
    channelCount: options.channelCount ?? 0,
    totalViews,
    medianViews: computeMedian(views),
    avgViews:
      totalViews === null ? null : Math.round(totalViews / views.length),
    hitThreshold,
    hitCount,
    hitRate: views.length
      ? Math.round((hitCount / views.length) * 1000) / 10
      : null,
    totalLikes: total('likes'),
    totalComments: total('comments'),
    totalShares: total('shares'),
    totalSaves: total('saves'),
  };
};

const text = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
};

const count = (value: unknown, min: number): number | null => {
  const number = typeof value === 'string' ? Number(value) : value;
  return isNumber(number) && number >= min ? Math.floor(number) : null;
};

/**
 * The spec as it is stored: known fields only, numbers as whole numbers,
 * empty texts dropped; null when nothing is left.
 */
export const normalizeFormatSpec = (input: unknown): FormatSpec | null => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return null;
  }
  const raw = input as Record<string, unknown>;
  const aiImages = AI_IMAGES.find((v) => v === raw.aiImages) ?? null;
  const checklist = Array.isArray(raw.checklist)
    ? raw.checklist.flatMap((item) => text(item, 500) ?? [])
    : [];
  const spec: FormatSpec = {
    minSlides: count(raw.minSlides, 0),
    maxSlides: count(raw.maxSlides, 0),
    ctaSlide: text(raw.ctaSlide, 500),
    aiImages,
    captionPattern: text(raw.captionPattern, 2000),
    hitThreshold: count(raw.hitThreshold, 1),
    checklist,
  };
  const filled = Object.fromEntries(
    Object.entries(spec).filter(([, value]) =>
      Array.isArray(value) ? value.length : value !== null
    )
  ) as FormatSpec;
  return Object.keys(filled).length ? filled : null;
};

/** resources with a label and a value, trimmed; null when none is left */
export const normalizeFormatResources = (
  input: unknown
): FormatResource[] | null => {
  if (!Array.isArray(input)) return null;
  const resources = input.flatMap((item): FormatResource[] => {
    if (!item || typeof item !== 'object') return [];
    const raw = item as Record<string, unknown>;
    const label = text(raw.label, 200);
    const value = text(raw.value, 2000);
    if (!label || !value) return [];
    const kind = RESOURCE_KINDS.find((k) => k === raw.kind);
    return [kind ? { label, value, kind } : { label, value }];
  });
  return resources.length ? resources : null;
};

/** content language as stored: trimmed and lowercase, null when empty */
export const normalizeFormatLanguage = (input: unknown): string | null =>
  text(input, 16)?.toLowerCase() ?? null;
