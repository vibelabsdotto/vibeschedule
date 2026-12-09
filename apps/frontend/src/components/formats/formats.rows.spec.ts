import { test } from 'node:test';
import assert from 'node:assert/strict';
import type {
  Format,
  OverviewChannel,
  OverviewFormat,
} from '@vibeschedule/frontend/components/formats/formats.data';
import {
  accountRows,
  DEFAULT_SORT,
  formatRows,
  groupByApp,
  nextSort,
  parseGroupBy,
  parseSort,
  scopeFormats,
  searchMatches,
  serializeSort,
  sortRows,
} from './formats.rows';

const format = (id: string, over: Partial<Format> = {}): Format => ({
  id,
  name: id,
  description: null,
  appId: null,
  app: null,
  kind: null,
  language: null,
  lifecycle: 'ACTIVE',
  retiredReason: null,
  playbookUpdatedAt: null,
  hasPlaybook: false,
  spec: null,
  resources: null,
  _count: { logs: 0, assets: 0, inspiration: 0, referencePosts: 0 },
  integrations: [],
  ...over,
});

const entry = (
  formatId: string,
  over: Partial<OverviewFormat> & { views?: number | null; last?: string } = {}
): OverviewFormat => ({
  formatId,
  name: formatId,
  description: null,
  assigned: true,
  status: 'ACTIVE',
  note: null,
  position: 0,
  ...over,
  stats: {
    published: 1,
    scheduled: 0,
    lastPostAt: over.last ?? null,
    nextPostAt: null,
    views: over.views ?? null,
    likes: null,
    comments: null,
    shares: null,
    saves: null,
    medianViews: over.views ?? null,
    hitCount: 0,
    hitRate: null,
  },
});

const channel = (
  id: string,
  formats: OverviewFormat[],
  app: { id: string; name: string } | null = null
): OverviewChannel => ({
  id,
  name: id,
  picture: null,
  handle: null,
  profile: null,
  identifier: 'tiktok',
  platform: 'TikTok',
  disabled: false,
  app,
  formats,
  feed: null,
  feedError: null,
});

const summary = (views: number | null, published = 2) => ({
  published,
  scheduled: 0,
  channelCount: 1,
  totalViews: views,
  medianViews: views,
  avgViews: views,
  hitThreshold: 10000,
  hitCount: 0,
  hitRate: views === null ? null : 50,
  totalLikes: null,
  totalComments: null,
  totalShares: null,
  totalSaves: null,
});

const all = { kind: null, lang: null, life: 'all' as const };

test('format rows take the summary and the latest post over all accounts', () => {
  const channels = [
    channel('a', [entry('f1', { last: '2026-12-01' })]),
    channel('b', [entry('f1', { last: '2026-12-05', status: 'TESTING' })]),
  ];
  const [row] = formatRows([format('f1')], channels, { f1: summary(5000) });
  assert.equal(row.perAccount, false);
  assert.deepEqual(
    row.accounts.map((a) => [a.channel.id, a.status]),
    [
      ['a', 'ACTIVE'],
      ['b', 'TESTING'],
    ]
  );
  assert.equal(row.metrics.views, 5000);
  assert.equal(row.metrics.hitThreshold, 10000);
  assert.equal(row.metrics.lastPostAt, '2026-12-05');
});

test('a format without posts has no numbers, not zero views', () => {
  const [row] = formatRows([format('f1')], [], undefined);
  assert.equal(row.metrics.published, 0);
  assert.equal(row.metrics.views, null);
  assert.equal(row.metrics.lastPostAt, null);
});

test('account rows use the numbers and the note of that account', () => {
  const c = channel('a', [
    entry('f1', { views: 900, note: 'Hook auf Englisch' }),
    entry('gone', { views: 10 }),
  ]);
  const byId = new Map([['f1', format('f1', { description: 'allgemein' })]]);
  const rows = accountRows(c, byId, undefined, () => true);
  assert.deepEqual(
    rows.map((r) => [r.key, r.description, r.metrics.views, r.perAccount]),
    [
      ['a:f1', 'Hook auf Englisch', 900, true],
      ['a:gone', null, 10, true],
    ]
  );
  const fresh = channel('b', [
    {
      ...entry('f1', { views: 0 }),
      stats: { ...entry('f1', { views: 0 }).stats, published: 0 },
    },
  ]);
  assert.equal(
    accountRows(fresh, byId, undefined, () => true)[0].metrics.views,
    null
  );
  // filters see the format, a deleted one is null
  assert.equal(accountRows(c, byId, undefined, (f) => !!f).length, 1);
});

test('search finds every word in name or description, ignoring accents', () => {
  const [row] = formatRows(
    [format('Boys vs Men', { description: 'Vergleich mit Überschrift' })],
    [],
    undefined
  );
  assert.ok(searchMatches(row, 'boys uberschrift'));
  assert.ok(searchMatches(row, '  '));
  assert.ok(!searchMatches(row, 'boys girls'));
});

test('sorting puts missing values last in both directions, ties by name', () => {
  const rows = formatRows([format('c'), format('a'), format('b')], [], {
    a: summary(100),
    b: summary(300),
  });
  const desc = sortRows(rows, { key: 'views', dir: 'desc' });
  assert.deepEqual(
    desc.map((r) => r.name),
    ['b', 'a', 'c']
  );
  const asc = sortRows(rows, { key: 'views', dir: 'asc' });
  assert.deepEqual(
    asc.map((r) => r.name),
    ['a', 'b', 'c']
  );
  const byName = sortRows(rows, { key: 'name', dir: 'desc' });
  assert.deepEqual(
    byName.map((r) => r.name),
    ['c', 'b', 'a']
  );
});

test('the lifecycle sort shows running formats first, the biggest on top', () => {
  const rows = formatRows(
    [
      format('retired', { lifecycle: 'RETIRED' }),
      format('small'),
      format('test', { lifecycle: 'TESTING' }),
      format('big'),
    ],
    [],
    { small: summary(10), big: summary(1000) }
  );
  assert.deepEqual(
    sortRows(rows, DEFAULT_SORT).map((r) => r.name),
    ['big', 'small', 'test', 'retired']
  );
});

test('the accounts sort counts active accounts before all others', () => {
  const channels = [
    channel('a', [entry('two', { status: 'PAUSED' }), entry('one')]),
    channel('b', [entry('two', { status: 'PAUSED' })]),
  ];
  const rows = formatRows([format('two'), format('one')], channels, {});
  assert.deepEqual(
    sortRows(rows, { key: 'accounts', dir: 'desc' }).map((r) => r.name),
    ['one', 'two']
  );
});

test('sort state round-trips through the URL, the default stays out', () => {
  assert.deepEqual(parseSort('views:desc'), { key: 'views', dir: 'desc' });
  assert.deepEqual(parseSort('nope:desc'), DEFAULT_SORT);
  assert.deepEqual(parseSort(null), DEFAULT_SORT);
  assert.equal(serializeSort(DEFAULT_SORT), null);
  assert.equal(serializeSort({ key: 'name', dir: 'asc' }), 'name:asc');
  // numbers start high, text starts at A, a second click flips
  assert.deepEqual(nextSort(DEFAULT_SORT, 'views'), {
    key: 'views',
    dir: 'desc',
  });
  assert.deepEqual(nextSort(DEFAULT_SORT, 'name'), { key: 'name', dir: 'asc' });
  assert.deepEqual(nextSort({ key: 'views', dir: 'desc' }, 'views'), {
    key: 'views',
    dir: 'asc',
  });
  assert.equal(parseGroupBy('account'), 'account');
  assert.equal(parseGroupBy('x'), 'none');
});

test('scope: an app filter lists what runs there and names the idle ones', () => {
  const ubulk = { id: 'u', name: 'UBulk' };
  const formats = [
    format('runs'),
    format('made-for-app', { appId: 'u', app: ubulk }),
    format('idle'),
    format('other-app', { appId: 'x', app: { id: 'x', name: 'X' } }),
    format('retired', { lifecycle: 'RETIRED' }),
  ];
  const channels = [channel('a', [entry('runs')], ubulk)];
  const scoped = scopeFormats({
    formats,
    channels,
    app: 'u',
    narrowed: true,
    filters: { kind: null, lang: null, life: 'current' },
    noApp: 'none',
  });
  assert.deepEqual(
    scoped.shown.map((f) => f.id),
    ['runs', 'made-for-app']
  );
  assert.deepEqual(
    scoped.idle.map((f) => f.id),
    ['idle']
  );
  assert.equal(scoped.hidden, 1);

  const unfiltered = scopeFormats({
    formats,
    channels,
    app: null,
    narrowed: false,
    filters: all,
    noApp: 'none',
  });
  assert.equal(unfiltered.shown.length, 5);
  assert.equal(unfiltered.idle.length, 0);
});

test('grouping by app follows the app order, formats without app last', () => {
  const apps = [
    { id: 'b', name: 'Beta' },
    { id: 'a', name: 'Alpha' },
  ];
  const rows = formatRows(
    [
      format('x', { app: { id: 'a', name: 'Alpha' } }),
      format('y'),
      format('z', { app: { id: 'b', name: 'Beta' } }),
    ],
    [],
    {}
  );
  assert.deepEqual(
    groupByApp(rows, apps, 'none').map((g) => [
      g.key,
      g.rows.map((r) => r.name),
    ]),
    [
      ['b', ['z']],
      ['a', ['x']],
      ['none', ['y']],
    ]
  );
});
