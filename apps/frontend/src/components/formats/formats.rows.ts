import type { FormatSummaryStats } from '@vibeschedule/helpers/formats/format.metrics';
import type {
  Format,
  FormatKind,
  FormatLifecycle,
  FormatStatus,
  OverviewChannel,
} from '@vibeschedule/frontend/components/formats/formats.data';

/* --------------------------------------------------------------- filters */

/** the lifecycle filter: `current` (default) is ACTIVE and TESTING only */
export type LifecycleFilter = 'current' | 'all' | FormatLifecycle;
const CURRENT: FormatLifecycle[] = ['ACTIVE', 'TESTING'];

export const lifecycleMatches = (filter: LifecycleFilter, format: Format) =>
  filter === 'all' ||
  (filter === 'current'
    ? CURRENT.includes(format.lifecycle)
    : format.lifecycle === filter);

export interface FormatFilters {
  kind: FormatKind | null;
  lang: string | null;
  life: LifecycleFilter;
}

export const formatMatches = (filters: FormatFilters, format: Format) =>
  (!filters.kind || format.kind === filters.kind) &&
  (!filters.lang || format.language === filters.lang) &&
  lifecycleMatches(filters.life, format);

/**
 * Which formats the page lists. With an app or person filter only the ones
 * that run on an account of it (or were made for the app); the others of the
 * same app come back as `idle`. `hidden` counts what kind, language and
 * lifecycle leave out.
 */
export const scopeFormats = ({
  formats,
  channels,
  app,
  narrowed,
  filters,
  noApp,
}: {
  formats: Format[];
  channels: OverviewChannel[];
  app: string | null;
  /** an app or person filter is set */
  narrowed: boolean;
  filters: FormatFilters;
  /** the value of the "without app" filter */
  noApp: string;
}) => {
  const runsHere = (id: string) =>
    channels.some((c) => c.formats.some((f) => f.formatId === id));
  // a format made for the app belongs to it even before it runs anywhere
  const belongsHere = (format: Format) =>
    runsHere(format.id) || (!!app && format.appId === app);
  const matching = formats.filter((f) => formatMatches(filters, f));
  const shown = narrowed ? matching.filter(belongsHere) : matching;
  // idle: could run here but does not; formats of another app stay out
  const idle = narrowed
    ? matching.filter(
        (f) =>
          !belongsHere(f) &&
          (!app || app === noApp || !f.appId || f.appId === app)
      )
    : [];
  return { shown, idle, hidden: formats.length - matching.length };
};

/* ------------------------------------------------------------------ rows */

export interface AccountEntry {
  channel: OverviewChannel;
  /** null: posted with the format, but not assigned to the account */
  status: FormatStatus | null;
  note: string | null;
}

export interface RowMetrics {
  published: number;
  scheduled: number;
  medianViews: number | null;
  /** percent 0..100 */
  hitRate: number | null;
  hitCount: number;
  /** null when no summary told it */
  hitThreshold: number | null;
  views: number | null;
  lastPostAt: string | null;
}

export interface FormatTableRow {
  /** unique within the table: the format, or account and format */
  key: string;
  formatId: string;
  name: string;
  description: string | null;
  /** null for a format the list does not know (deleted meanwhile) */
  format: Format | null;
  /** grouped by account: the numbers and status are of that one account */
  perAccount: boolean;
  /** the accounts it runs on; per account only that one */
  accounts: AccountEntry[];
  metrics: RowMetrics;
}

const emptyMetrics: RowMetrics = {
  published: 0,
  scheduled: 0,
  medianViews: null,
  hitRate: null,
  hitCount: 0,
  hitThreshold: null,
  views: null,
  lastPostAt: null,
};

const latest = (dates: (string | null)[]) =>
  dates.reduce<string | null>(
    (max, d) => (d && (!max || d > max) ? d : max),
    null
  );

/** one row per format, the numbers over all accounts of the filter */
export const formatRows = (
  formats: Format[],
  channels: OverviewChannel[],
  summaries: Record<string, FormatSummaryStats> | undefined
): FormatTableRow[] =>
  formats.map((format) => {
    const accounts = channels.flatMap((channel) => {
      const entry = channel.formats.find((f) => f.formatId === format.id);
      return entry
        ? [{ channel, status: entry.status, note: entry.note, entry }]
        : [];
    });
    const summary = summaries?.[format.id];
    return {
      key: format.id,
      formatId: format.id,
      name: format.name,
      description: format.description,
      format,
      perAccount: false,
      accounts: accounts.map(({ channel, status, note }) => ({
        channel,
        status,
        note,
      })),
      metrics: {
        ...emptyMetrics,
        ...(summary
          ? {
              published: summary.published,
              scheduled: summary.scheduled,
              medianViews: summary.medianViews,
              hitRate: summary.hitRate,
              hitCount: summary.hitCount,
              hitThreshold: summary.hitThreshold,
              views: summary.totalViews,
            }
          : {}),
        lastPostAt: latest(accounts.map((a) => a.entry.stats.lastPostAt)),
      },
    };
  });

/** the formats of one account, the numbers on that account only */
export const accountRows = (
  channel: OverviewChannel,
  formatsById: Map<string, Format>,
  summaries: Record<string, FormatSummaryStats> | undefined,
  include: (format: Format | null) => boolean
): FormatTableRow[] =>
  channel.formats.flatMap((entry) => {
    const format = formatsById.get(entry.formatId) || null;
    if (!include(format)) return [];
    const { stats } = entry;
    return [
      {
        key: `${channel.id}:${entry.formatId}`,
        formatId: entry.formatId,
        name: format?.name || entry.name,
        // the note says how it runs here, that beats the general description
        description: entry.note || format?.description || entry.description,
        format,
        perAccount: true,
        accounts: [{ channel, status: entry.status, note: entry.note }],
        metrics: {
          published: stats.published,
          scheduled: stats.scheduled,
          medianViews: stats.medianViews,
          hitRate: stats.hitRate,
          hitCount: stats.hitCount,
          hitThreshold: summaries?.[entry.formatId]?.hitThreshold ?? null,
          // no posts here yet: no numbers, not zero views
          views: stats.published ? stats.views : null,
          lastPostAt: stats.lastPostAt,
        },
      },
    ];
  });

/* ---------------------------------------------------------------- search */

const fold = (value: string) =>
  value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** every word of the query in name, description or note */
export const searchMatches = (row: FormatTableRow, query: string) => {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = fold(
    [row.name, row.description, row.format?.description]
      .filter(Boolean)
      .join(' ')
  );
  return words.every((w) => text.includes(w));
};

/* --------------------------------------------------------------- sorting */

export const SORT_KEYS = [
  'name',
  'app',
  'lifecycle',
  'accounts',
  'posts',
  'median',
  'hitRate',
  'views',
  'lastPost',
] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type SortDir = 'asc' | 'desc';
export interface Sort {
  key: SortKey;
  dir: SortDir;
}

export const DEFAULT_SORT: Sort = { key: 'lifecycle', dir: 'asc' };

/** text and the lifecycle start ascending, numbers and dates descending */
export const firstDir = (key: SortKey): SortDir =>
  key === 'name' || key === 'app' || key === 'lifecycle' ? 'asc' : 'desc';

/** `views:desc` from the URL; anything else is the default */
export const parseSort = (value: string | null): Sort => {
  const [key, dir] = (value || '').split(':');
  const known = SORT_KEYS.find((k) => k === key);
  return known && (dir === 'asc' || dir === 'desc')
    ? { key: known, dir }
    : DEFAULT_SORT;
};

/** null for the default, so the URL stays clean */
export const serializeSort = (sort: Sort) =>
  sort.key === DEFAULT_SORT.key && sort.dir === DEFAULT_SORT.dir
    ? null
    : `${sort.key}:${sort.dir}`;

/** a click on a column: first its natural direction, then the other one */
export const nextSort = (current: Sort, key: SortKey): Sort =>
  current.key === key
    ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
    : { key, dir: firstDir(key) };

/** what is running first, then what is coming, then what is over */
const lifecycleRank: Record<FormatLifecycle, number> = {
  ACTIVE: 0,
  TESTING: 1,
  IDEA: 2,
  PAUSED: 3,
  RETIRED: 4,
};
/** more is more running: active, test, paused, posted without assignment */
const statusWeight = (status: FormatStatus | null) =>
  status === 'ACTIVE' ? 3 : status === 'TESTING' ? 2 : status ? 1 : 0;

const collator = new Intl.Collator('de', {
  sensitivity: 'base',
  numeric: true,
});

type SortValue = string | number | null;

const sortValue = (row: FormatTableRow, key: SortKey): SortValue => {
  const m = row.metrics;
  switch (key) {
    case 'name':
      return row.name;
    case 'app':
      return row.format?.app?.name ?? null;
    case 'lifecycle':
      return row.format ? lifecycleRank[row.format.lifecycle] : null;
    case 'accounts':
      // per account the status there, else how many accounts run it actively
      return row.perAccount
        ? statusWeight(row.accounts[0]?.status ?? null)
        : row.accounts.filter((a) => a.status === 'ACTIVE').length * 1000 +
            row.accounts.length;
    case 'posts':
      return m.published + m.scheduled ? m.published : null;
    case 'median':
      return m.medianViews;
    case 'hitRate':
      return m.hitRate;
    case 'views':
      return m.views;
    case 'lastPost':
      return m.lastPostAt;
  }
};

const compareValues = (a: SortValue, b: SortValue) =>
  typeof a === 'number' && typeof b === 'number'
    ? a - b
    : collator.compare(String(a), String(b));

/**
 * Sorts by the key, rows without a value always last whatever the direction,
 * ties by name. The lifecycle sort shows the biggest reach first per stage.
 */
export const sortRows = (rows: FormatTableRow[], sort: Sort) => {
  const sign = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = sortValue(a, sort.key);
    const vb = sortValue(b, sort.key);
    if (va === null || vb === null) {
      if (va !== vb) return va === null ? 1 : -1;
    } else {
      const diff = compareValues(va, vb) * sign;
      if (diff) return diff;
    }
    if (sort.key === 'lifecycle') {
      const views = (b.metrics.views ?? -1) - (a.metrics.views ?? -1);
      if (views) return views;
    }
    return collator.compare(a.name, b.name);
  });
};

/* -------------------------------------------------------------- grouping */

export type GroupBy = 'none' | 'app' | 'account';
export const GROUP_BYS: GroupBy[] = ['none', 'app', 'account'];

export const parseGroupBy = (value: string | null): GroupBy =>
  GROUP_BYS.find((g) => g === value) || 'none';

/** rows by the app of the format, in the order of `apps`, no app last */
export const groupByApp = (
  rows: FormatTableRow[],
  apps: { id: string; name: string }[],
  noApp: string
) =>
  [
    ...apps.map((app) => ({
      key: app.id,
      title: app.name as string | null,
      rows: rows.filter((r) => r.format?.app?.id === app.id),
    })),
    {
      key: noApp,
      title: null,
      rows: rows.filter(
        (r) => !r.format?.app || !apps.some((a) => a.id === r.format?.app?.id)
      ),
    },
  ].filter((g) => g.rows.length);
