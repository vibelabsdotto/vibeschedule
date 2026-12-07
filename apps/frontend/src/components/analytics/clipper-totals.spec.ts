import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { OverviewChannel } from '@vibeschedule/helpers/utils/analytics.types';
import type { TeamUser } from '@vibeschedule/helpers/channels/channel.filter';
import { clipperTotals } from './clipper-totals';

const views = { key: 'views', label: 'Aufrufe', reach: true };
const impressions = { key: 'impressions', label: 'Impressionen', reach: true };

const channel = (
  id: string,
  posts: [number, number],
  value: [number, number],
  metric = views
): OverviewChannel => ({
  channel: {
    id,
    name: id,
    picture: null,
    identifier: 'tiktok',
    disabled: false,
    app: null,
  },
  metrics: [metric],
  primary: metric.key,
  current: {
    from: '2026-12-01',
    to: '2026-12-07',
    posts: posts[0],
    metrics: { [metric.key]: value[0] },
    avgPerPost: null,
    engagementRate: null,
  },
  previous: {
    from: '2026-11-24',
    to: '2026-11-30',
    posts: posts[1],
    metrics: { [metric.key]: value[1] },
    avgPerPost: null,
    engagementRate: null,
  },
  change: {},
  series: [],
  error: null,
});

const user = (id: string, role: TeamUser['role'], name: string | null = id) =>
  ({ id, name, email: `${id}@x.de`, role }) satisfies TeamUser;

const anna = user('anna', 'CLIPPER', 'Anna');
const ben = user('ben', 'CLIPPER', null);
const max = user('max', 'ADMIN');

test('sums the accounts of each clipper, most views first', () => {
  const users: Record<string, TeamUser[]> = {
    a1: [anna],
    a2: [max, anna],
    b1: [ben],
    team: [max],
  };
  const totals = clipperTotals(
    [
      channel('a1', [3, 2], [1000, 500]),
      channel('a2', [1, 0], [200, 0]),
      channel('b1', [5, 5], [4000, 1000]),
      channel('team', [9, 9], [99999, 99999]),
    ],
    (id) => users[id],
    'Aufrufe'
  );
  assert.deepEqual(
    totals.map(({ clipper, ...rest }) => ({ id: clipper.id, ...rest })),
    [
      { id: 'ben', accounts: 1, posts: 5, previousPosts: 5, value: 4000, previousValue: 1000 },
      { id: 'anna', accounts: 2, posts: 4, previousPosts: 2, value: 1200, previousValue: 500 },
    ]
  );
});

test('a channel with two clippers counts for both', () => {
  const totals = clipperTotals(
    [channel('shared', [2, 1], [300, 100])],
    () => [anna, ben],
    'Aufrufe'
  );
  assert.deepEqual(
    totals.map((t) => [t.clipper.id, t.accounts, t.value]),
    [
      ['anna', 1, 300],
      ['ben', 1, 300],
    ]
  );
});

test('only the primary label is summed, other metrics count as 0', () => {
  const totals = clipperTotals(
    [
      channel('a1', [1, 1], [100, 50]),
      channel('a2', [2, 0], [7000, 0], impressions),
    ],
    () => [anna],
    'Aufrufe'
  );
  assert.equal(totals[0].value, 100);
  assert.equal(totals[0].posts, 3);
  assert.equal(totals[0].accounts, 2);
});

test('an account without a feed still counts as an account', () => {
  const pending = { ...channel('p1', [0, 0], [0, 0]), metrics: [], primary: null };
  const totals = clipperTotals([pending], () => [anna], 'Aufrufe');
  assert.deepEqual(
    totals.map((t) => [t.accounts, t.posts, t.value]),
    [[1, 0, 0]]
  );
});

test('no clippers, no rows; ties go by posts, then name', () => {
  assert.deepEqual(clipperTotals([channel('team', [1, 1], [1, 1])], () => [max], 'Aufrufe'), []);
  const totals = clipperTotals(
    [channel('b1', [1, 0], [0, 0]), channel('a1', [1, 0], [0, 0]), channel('c1', [2, 0], [0, 0])],
    (id) => ({ a1: [anna], b1: [ben], c1: [user('cleo', 'CLIPPER', 'Cleo')] })[id],
    'Aufrufe'
  );
  assert.deepEqual(totals.map((t) => t.clipper.id), ['cleo', 'anna', 'ben']);
});
