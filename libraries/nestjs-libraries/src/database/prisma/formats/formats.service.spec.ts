import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { FormatsService } from './formats.service';
import { FormatsRepository } from './formats.repository';

const ORG = 'org';
const F = 'fmt_f';

const listRow = (data: Record<string, unknown>) => ({
  id: 'new',
  name: 'Format',
  description: null,
  appId: null,
  app: null,
  kind: null,
  language: null,
  lifecycle: 'ACTIVE',
  retiredReason: null,
  playbook: null,
  playbookUpdatedAt: null,
  spec: null,
  resources: null,
  _count: { logs: 0, assets: 0, inspiration: 0, referencePosts: 0 },
  integrations: [],
  ...data,
});

// a repository that records writes, around one format with a playbook
const crudSetup = (playbook: string | null = 'Alte Regeln') => {
  const current = { id: F, name: 'Lockscreen', playbook };
  const created: Record<string, unknown>[] = [];
  const updates: Record<string, unknown>[] = [];
  const logs: Record<string, unknown>[] = [];
  const assets: Record<string, unknown>[] = [];
  const repository = {
    get: async (_org: string, id: string) => (id === F ? { ...current } : null),
    getByName: async (_org: string, name: string) =>
      name.toLowerCase() === 'vergeben' ? { id: 'other' } : null,
    appExists: async (_org: string, id: string) =>
      id === 'app_1' ? { id } : null,
    create: async (_org: string, data: Record<string, unknown>) => {
      created.push(data);
      return listRow({ ...data, id: 'new' });
    },
    // the log of a playbook change is written together with the update
    update: async (
      id: string,
      data: Record<string, unknown>,
      log?: Record<string, unknown> | null
    ) => {
      updates.push(data);
      if (log) logs.push(log);
      return listRow({ ...current, ...data, id });
    },
    createLog: async (data: Record<string, unknown>) => {
      logs.push(data);
      return { id: `log${logs.length}`, ...data };
    },
    deleteLog: async (_org: string, _format: string, id: string) => ({
      count: id === 'log1' ? 1 : 0,
    }),
    nextAssetPosition: async () => 3,
    createAsset: async (data: Record<string, unknown>) => {
      assets.push(data);
      return { id: 'a1', ...data };
    },
    deleteAsset: async () => ({ count: 0 }),
  };
  const service = new FormatsService(repository as never, {} as never);
  return { service, created, updates, logs, assets };
};

test('create normalizes language, spec and resources and stamps the playbook', async () => {
  const { service, created } = crudSetup();
  const format = await service.create(ORG, {
    name: '  Lockscreen-Story ',
    description: ' ',
    appId: 'app_1',
    kind: 'PHOTO',
    language: ' DE ',
    playbook: '  1. Hook  ',
    spec: { minSlides: '5', aiImages: 'mixed', bogus: 1 } as never,
    resources: [
      { label: 'Skript', value: 'scripts/a.py', kind: 'script' },
      { label: '', value: 'x' },
    ],
  });
  const data = created[0];
  assert.equal(data.name, 'Lockscreen-Story');
  assert.equal(data.description, null);
  assert.equal(data.appId, 'app_1');
  assert.equal(data.kind, 'PHOTO');
  assert.equal(data.language, 'de');
  assert.equal(data.playbook, '1. Hook');
  assert.ok(data.playbookUpdatedAt instanceof Date);
  assert.deepEqual(data.spec, { minSlides: 5, aiImages: 'mixed' });
  assert.deepEqual(data.resources, [
    { label: 'Skript', value: 'scripts/a.py', kind: 'script' },
  ]);
  // the list shape: no playbook text, only whether there is one
  assert.equal(format.hasPlaybook, true);
  assert.equal('playbook' in format, false);
});

test('create rejects a taken name and an app of another workspace', async () => {
  const { service, created } = crudSetup();
  await assert.rejects(
    service.create(ORG, { name: 'Vergeben' }),
    BadRequestException
  );
  await assert.rejects(
    service.create(ORG, { name: 'Neu', appId: 'app_fremd' }),
    NotFoundException
  );
  assert.equal(created.length, 0);
});

test('a format without playbook has no playbook date, empty spec is stored as DB null', async () => {
  const { service, created } = crudSetup();
  await service.create(ORG, { name: 'Neu', spec: {}, resources: [] });
  assert.equal(created[0].playbookUpdatedAt, null);
  assert.equal(created[0].spec, Prisma.DbNull);
  assert.equal(created[0].resources, Prisma.DbNull);
  // nothing sent, nothing set
  assert.equal('appId' in created[0], false);
});

test('a partial update only touches what was sent', async () => {
  const { service, updates, logs } = crudSetup();
  await service.update(ORG, F, { description: 'Neu' }, 'u1');
  assert.deepEqual(updates[0], { description: 'Neu' });
  assert.equal(logs.length, 0);
});

test('changing a playbook stamps it and logs a rule change by the author', async () => {
  const { service, updates, logs } = crudSetup('Alte Regeln');
  await service.update(ORG, F, { playbook: 'Neue Regeln' }, 'u1');
  assert.equal(updates[0].playbook, 'Neue Regeln');
  assert.ok(updates[0].playbookUpdatedAt instanceof Date);
  assert.deepEqual(logs, [
    {
      orgId: ORG,
      formatId: F,
      kind: 'RULE_CHANGE',
      body: 'Playbook aktualisiert',
      authorId: 'u1',
    },
  ]);
});

test('the change note becomes the log entry, the public API has no author', async () => {
  const { service, logs } = crudSetup('Alt');
  await service.update(ORG, F, {
    playbook: 'Neu',
    changeNote: '  Hook jetzt in Slide 1 ',
  });
  assert.equal(logs[0].body, 'Hook jetzt in Slide 1');
  assert.equal(logs[0].authorId, null);
});

test('the first playbook is no rule change unless a note says why', async () => {
  const first = crudSetup(null);
  await first.service.update(ORG, F, { playbook: 'Erste Regeln' }, 'u1');
  assert.ok(first.updates[0].playbookUpdatedAt instanceof Date);
  assert.equal(first.logs.length, 0);

  const noted = crudSetup('   ');
  await noted.service.update(
    ORG,
    F,
    { playbook: 'Erste Regeln', changeNote: 'Aus dem Test übernommen' },
    'u1'
  );
  assert.equal(noted.logs.length, 1);
  assert.equal(noted.logs[0].body, 'Aus dem Test übernommen');
});

test('saving the same playbook again changes nothing', async () => {
  const { service, updates, logs } = crudSetup('Regeln');
  await service.update(ORG, F, { playbook: ' Regeln \n' }, 'u1');
  assert.equal('playbookUpdatedAt' in updates[0], false);
  assert.equal(logs.length, 0);
});

test('leaving RETIRED drops the reason, renaming checks the name', async () => {
  const { service, updates } = crudSetup();
  await service.update(ORG, F, { lifecycle: 'ACTIVE' });
  assert.deepEqual(updates[0], { lifecycle: 'ACTIVE', retiredReason: null });
  await service.update(ORG, F, {
    lifecycle: 'RETIRED',
    retiredReason: ' läuft nicht ',
  });
  assert.deepEqual(updates[1], {
    lifecycle: 'RETIRED',
    retiredReason: 'läuft nicht',
  });
  await assert.rejects(
    service.update(ORG, F, { name: 'vergeben' }),
    BadRequestException
  );
  await assert.rejects(
    service.update(ORG, 'missing', { name: 'x' }),
    NotFoundException
  );
});

test('log entries: trimmed, LEARNING by default, with author; unknown ids are 404', async () => {
  const { service, logs } = crudSetup();
  await service.addLog(
    ORG,
    F,
    { body: '  Grüne Slides laufen besser ', postUrl: ' ' },
    'u1'
  );
  assert.deepEqual(logs[0], {
    orgId: ORG,
    formatId: F,
    kind: 'LEARNING',
    body: 'Grüne Slides laufen besser',
    postUrl: null,
    authorId: 'u1',
  });
  await service.addLog(
    ORG,
    F,
    { kind: 'TEST_RESULT', body: 'B gewinnt' },
    null
  );
  assert.equal(logs[1].kind, 'TEST_RESULT');
  await assert.rejects(
    service.addLog(ORG, F, { body: '   ' }, null),
    BadRequestException
  );
  await assert.rejects(
    service.addLog(ORG, 'missing', { body: 'x' }, null),
    NotFoundException
  );
  assert.deepEqual(await service.removeLog(ORG, F, 'log1'), { ok: true });
  await assert.rejects(service.removeLog(ORG, F, 'log9'), NotFoundException);
});

test('assets go to the end unless a position is given', async () => {
  const { service, assets } = crudSetup();
  await service.addAsset(ORG, F, {
    label: ' Vorlage ',
    path: ' https://r2.test/a.psd ',
  });
  await service.addAsset(ORG, F, {
    label: 'Font',
    path: 'fonts/x.ttf',
    kind: 'font',
    position: 0,
  });
  assert.deepEqual(assets, [
    {
      orgId: ORG,
      formatId: F,
      label: 'Vorlage',
      path: 'https://r2.test/a.psd',
      kind: null,
      position: 3,
    },
    {
      orgId: ORG,
      formatId: F,
      label: 'Font',
      path: 'fonts/x.ttf',
      kind: 'font',
      position: 0,
    },
  ]);
  await assert.rejects(service.removeAsset(ORG, F, 'a9'), NotFoundException);
});

// --- feeds: two TikTok channels and one whose feed fails ---------------------

const fmt = (id: string, name = id) => ({ id, name, description: null });

const channelA = {
  id: 'chA',
  internalId: 'spc_a',
  name: 'bulk.app',
  customName: null,
  picture: null,
  handle: 'bulkapp',
  profile: null,
  providerIdentifier: 'tiktok_business',
  disabled: false,
  app: { id: 'app_1', name: 'UBulk', deletedAt: null },
};
const channelB = {
  ...channelA,
  id: 'chB',
  internalId: 'spc_b',
  name: 'b',
  handle: 'b',
  providerIdentifier: 'tiktok',
  app: null,
};
const channelC = { ...channelB, id: 'chC', internalId: 'spc_c', name: 'c' };

const feeds: Record<string, unknown[]> = {
  spc_a: [
    {
      platform_post_id: 'v1',
      posted_at: '2026-12-05T10:00:00Z',
      platform_url: 'https://www.tiktok.com/@bulkapp/photo/v1',
      caption: 'Lockscreen 1',
      metrics: {
        video_views: 5000,
        likes: 10,
        comments: 2,
        shares: 1,
        favorites: 3,
      },
    },
    {
      platform_post_id: 'v3',
      posted_at: '2026-12-06T10:00:00Z',
      metrics: { video_views: 100 },
    },
    {
      platform_post_id: 'v4',
      posted_at: '2026-12-07T10:00:00Z',
      platform_url: 'https://www.tiktok.com/@bulkapp/photo/v4',
      media: [
        {
          thumbnail_url:
            'https://p16.tiktokcdn.com/x~tplv-photomode-image-cover:640.webp',
        },
      ],
      metrics: {
        video_views: 500,
        likes: 1,
        comments: 0,
        shares: 0,
        favorites: 1,
      },
    },
    // posted with another format in vibeschedule, a FeedPostFormat row for
    // F from before does not count
    {
      platform_post_id: 'v5',
      posted_at: '2026-12-04T10:00:00Z',
      metrics: { video_views: 99999 },
    },
  ],
  spc_b: [
    {
      platform_post_id: 'w1',
      posted_at: '2026-12-03T10:00:00Z',
      metrics: {
        view_count: 2000,
        like_count: 5,
        comment_count: 1,
        share_count: 0,
      },
    },
  ],
};

const posts = [
  {
    id: 'p1',
    integrationId: 'chA',
    formatId: F,
    format: fmt(F, 'Lockscreen'),
    state: 'PUBLISHED',
    publishDate: new Date('2026-12-05T09:59:00Z'),
    releaseId: 'v1',
    releaseURL: 'https://www.tiktok.com/@bulkapp/photo/v1',
    pfmPostId: 'sp_1',
    image: JSON.stringify([{ path: 'https://r2.test/p1-a.jpg' }]),
    content: '<p>Lockscreen 1</p>',
    manual: false,
  },
  {
    id: 'p2',
    integrationId: 'chA',
    formatId: F,
    format: fmt(F, 'Lockscreen'),
    state: 'QUEUE',
    publishDate: new Date('2026-12-10T16:00:00Z'),
    releaseId: null,
    releaseURL: null,
    pfmPostId: null,
    image: JSON.stringify([
      { path: 'https://r2.test/p2-a.jpg' },
      { path: 'https://r2.test/p2-b.jpg' },
    ]),
    content: '<p>Bald</p>',
    manual: true,
  },
  {
    id: 'p3',
    integrationId: 'chA',
    formatId: null,
    format: null,
    state: 'PUBLISHED',
    publishDate: new Date('2026-12-06T10:00:00Z'),
    releaseId: 'v3',
    releaseURL: null,
    pfmPostId: null,
    image: '[]',
    content: '',
    manual: false,
  },
  {
    id: 'p5',
    integrationId: 'chA',
    formatId: 'fmt_g',
    format: fmt('fmt_g', 'Andere'),
    state: 'PUBLISHED',
    publishDate: new Date('2026-12-04T10:00:00Z'),
    releaseId: 'v5',
    releaseURL: null,
    pfmPostId: null,
    image: '[]',
    content: '',
    manual: false,
  },
  {
    id: 'p4',
    integrationId: 'chB',
    formatId: F,
    format: fmt(F, 'Lockscreen'),
    state: 'PUBLISHED',
    publishDate: new Date('2026-12-03T10:00:00Z'),
    releaseId: 'w1',
    releaseURL: 'https://www.tiktok.com/@b/video/w1',
    pfmPostId: null,
    image: JSON.stringify([{ path: 'https://r2.test/p4.mp4' }]),
    content: '<p>Video</p>',
    manual: false,
  },
];

const feedFormats = [
  { integrationId: 'chA', platformPostId: 'v4', format: fmt(F, 'Lockscreen') },
  { integrationId: 'chA', platformPostId: 'v5', format: fmt(F, 'Lockscreen') },
];

const feedSetup = () => {
  const fetched: string[] = [];
  const integrations = {
    readFeed: async (internalId: string) => {
      fetched.push(internalId);
      if (internalId === 'spc_c') throw new Error('PfM 500');
      return {
        posts: feeds[internalId] || [],
        at: Date.now(),
        refreshing: false,
        failed: false,
      };
    },
  };
  const assignment = (integrationId: string) => ({
    integrationId,
    status: 'ACTIVE',
    note: null,
    position: 0,
  });
  const repository = {
    channelsWithFormats: async () => [
      {
        ...channelA,
        formats: [{ ...assignment('chA'), format: fmt(F, 'Lockscreen') }],
      },
      { ...channelB, formats: [] },
      {
        ...channelC,
        formats: [{ ...assignment('chC'), format: fmt(F, 'Lockscreen') }],
      },
    ],
    postsSince: async (_org: string, ids: string[]) =>
      posts.filter((p) => ids.includes(p.integrationId)),
    postsWithMedia: async (_org: string, ids: string[]) =>
      posts.filter((p) => ids.includes(p.integrationId)),
    feedFormats: async (ids: string[]) =>
      feedFormats.filter((f) => ids.includes(f.integrationId)),
    specs: async () => [
      { id: F, spec: { hitThreshold: 1000 } },
      { id: 'fmt_g', spec: null },
    ],
    detail: async (_org: string, id: string) =>
      id === F
        ? {
            ...listRow({ id: F, name: 'Lockscreen' }),
            playbook: '# Regeln',
            spec: { hitThreshold: 1000 },
            app: { id: 'app_1', name: 'UBulk', deletedAt: null },
            integrations: [assignment('chA'), assignment('chC')],
            inspiration: [],
            logs: [],
            assets: [],
            referencePosts: [
              {
                id: 'ref1',
                integrationId: 'chA',
                platformPostId: 'v4',
                note: 'Bestes Beispiel',
                createdAt: new Date(),
              },
            ],
          }
        : null,
    formatChannels: async () => [channelA, channelB, channelC],
    feedMedia: async (integrationId: string, ids: string[]) =>
      [
        {
          integrationId: 'chA',
          platformPostId: 'v1',
          files: ['https://r2.test/archive/v1-1.jpg'],
          cover: 'https://r2.test/archive/v1-cover.webp',
          kind: 'PHOTO',
        },
        {
          integrationId: 'chA',
          platformPostId: 'v4',
          files: [],
          cover: 'https://r2.test/archive/v4-cover.webp',
          kind: 'PHOTO',
        },
      ].filter(
        (row) =>
          row.integrationId === integrationId &&
          ids.includes(row.platformPostId)
      ),
  };
  return {
    fetched,
    service: new FormatsService(repository as never, integrations as never),
  };
};

test('overview: per channel comments, shares, saves, median and hit rate', async () => {
  const { service } = feedSetup();
  const overview = await service.overview(ORG, {}, 30);
  const [a, b, c] = overview.channels;

  const onA = a.formats.find((f) => f.formatId === F)!;
  assert.equal(onA.assigned, true);
  assert.deepEqual(
    { ...onA.stats, lastPostAt: null, nextPostAt: null },
    {
      published: 2,
      scheduled: 1,
      lastPostAt: null,
      nextPostAt: null,
      views: 5500,
      likes: 11,
      comments: 2,
      shares: 1,
      saves: 4,
      medianViews: 2750,
      hitCount: 1,
      hitRate: 50,
    }
  );
  assert.equal(onA.stats.nextPostAt, '2026-12-10T16:00:00.000Z');
  // the post with another format keeps it, its old feed row does not count
  const onG = a.formats.find((f) => f.formatId === 'fmt_g')!;
  assert.equal(onG.stats.views, 99999);
  assert.equal(a.feed!.withoutFormat.posts, 1);

  // posted on B without the format being assigned there; TikTok has no saves
  const onB = b.formats.find((f) => f.formatId === F)!;
  assert.equal(onB.assigned, false);
  assert.equal(onB.stats.views, 2000);
  assert.equal(onB.stats.saves, null);
  assert.equal(onB.stats.comments, 1);
  assert.equal(onB.stats.hitRate, 100);

  // a failed feed knows nothing
  assert.equal(c.feedError, 'PfM 500');
  assert.equal(c.formats[0].stats.views, null);
  assert.equal(c.formats[0].stats.hitRate, null);
});

test('overview: formatSummaries add up every channel of the filter', async () => {
  const { service } = feedSetup();
  const { formatSummaries } = await service.overview(ORG, {}, 30);
  assert.deepEqual(formatSummaries[F], {
    published: 3,
    scheduled: 1,
    channelCount: 3,
    totalViews: 7500,
    medianViews: 2000,
    avgViews: 2500,
    hitThreshold: 1000,
    hitCount: 2,
    hitRate: 66.7,
    totalLikes: 16,
    totalComments: 3,
    totalShares: 1,
    totalSaves: 4,
  });
  assert.equal(formatSummaries.fmt_g.hitThreshold, 15000);
  assert.equal(formatSummaries[''], undefined);
});

test('detail: posts of the format with metrics, media and the pinned reference', async () => {
  const { service, fetched } = feedSetup();
  const detail = await service.detail(ORG, F, { days: 30 });
  assert.deepEqual(fetched.sort(), ['spc_a', 'spc_b', 'spc_c']);
  assert.equal(detail.hitThreshold, 1000);
  assert.equal(detail.hasPlaybook, true);
  assert.deepEqual(detail.app, { id: 'app_1', name: 'UBulk' });

  // newest first; v3 has no format, v5 belongs to a post of another format
  assert.deepEqual(
    detail.posts.map((p) => p.platformPostId),
    ['v4', 'v1', 'w1']
  );
  const [hand, own, video] = detail.posts;
  assert.deepEqual(hand, {
    integrationId: 'chA',
    postId: null,
    platformPostId: 'v4',
    state: 'PUBLISHED',
    manual: false,
    url: 'https://www.tiktok.com/@bulkapp/photo/v4',
    caption: null,
    content: null,
    date: '2026-12-07T10:00:00Z',
    metrics: { views: 500, likes: 1, comments: 0, shares: 0, saves: 1 },
    media: {
      files: [],
      cover: 'https://r2.test/archive/v4-cover.webp',
      kind: 'PHOTO',
    },
    reference: { id: 'ref1', note: 'Bestes Beispiel' },
  });
  // the archive wins over the post's own files
  assert.equal(own.postId, 'p1');
  assert.equal(own.caption, 'Lockscreen 1');
  assert.deepEqual(own.media.files, ['https://r2.test/archive/v1-1.jpg']);
  assert.equal(own.reference, null);
  // nothing archived yet: the post's files, kind by file name
  assert.deepEqual(video.media, {
    files: ['https://r2.test/p4.mp4'],
    cover: null,
    kind: 'VIDEO',
  });
  assert.deepEqual(video.metrics, {
    views: 2000,
    likes: 5,
    comments: 1,
    shares: 0,
    saves: null,
  });

  assert.equal(detail.upcoming.length, 1);
  assert.equal(detail.upcoming[0].postId, 'p2');
  assert.equal(detail.upcoming[0].state, 'SCHEDULED');
  assert.equal(detail.upcoming[0].manual, true);
  assert.equal(detail.upcoming[0].media.kind, 'PHOTO');
  assert.equal(detail.upcoming[0].media.files.length, 2);

  assert.equal(detail.referencePosts[0].post?.platformPostId, 'v4');
  assert.deepEqual(detail.summary, {
    published: 3,
    scheduled: 1,
    channelCount: 3,
    totalViews: 7500,
    medianViews: 2000,
    avgViews: 2500,
    hitThreshold: 1000,
    hitCount: 2,
    hitRate: 66.7,
    totalLikes: 16,
    totalComments: 3,
    totalShares: 1,
    totalSaves: 4,
  });

  const [a, b, c] = detail.integrations;
  assert.equal(a.assigned, true);
  assert.equal(a.stats.published, 2);
  assert.equal(a.stats.scheduled, 1);
  assert.equal(a.stats.hitCount, 1);
  assert.equal(b.assigned, false);
  assert.equal(b.stats.published, 1);
  assert.equal(c.feedError, 'PfM 500');
  assert.equal(c.stats.published, 0);
  assert.equal(c.stats.channelCount, 1);
});

test('detail: a threshold in the query wins over the spec', async () => {
  const { service } = feedSetup();
  const detail = await service.detail(ORG, F, { hitThreshold: 100 });
  assert.equal(detail.days, 30);
  assert.equal(detail.summary.hitThreshold, 100);
  assert.equal(detail.summary.hitCount, 3);
  assert.equal(detail.summary.hitRate, 100);
  await assert.rejects(service.detail(ORG, 'missing'), NotFoundException);
});

// --- reference posts --------------------------------------------------------

const referenceSetup = (found: string | null) => {
  const upserts: unknown[][] = [];
  const lookups: string[] = [];
  const repository = {
    get: async (_org: string, id: string) => (id === F ? { id } : null),
    channel: async (_org: string, id: string) =>
      id === 'chA' ? { id, internalId: 'spc_a' } : null,
    upsertReference: async (...args: unknown[]) => {
      upserts.push(args);
      return { id: 'ref1' };
    },
    deleteReference: async () => ({ count: 1 }),
  };
  const integrations = {
    findPublished: async (_internalId: string, ref: string) => {
      lookups.push(ref);
      if (!found) throw new NotFoundException('nicht im Feed');
      return { platform_post_id: found };
    },
  };
  return {
    upserts,
    lookups,
    service: new FormatsService(repository as never, integrations as never),
  };
};

test('a link is looked up in the feed, an id is taken as it is', async () => {
  const link = 'https://www.tiktok.com/@bulkapp/photo/7581234567890';
  const viaFeed = referenceSetup('7581234567890');
  await viaFeed.service.setReference(ORG, F, {
    integrationId: 'chA',
    post: link,
    note: ' Hook ',
  });
  assert.deepEqual(viaFeed.lookups, [link]);
  assert.deepEqual(viaFeed.upserts, [[ORG, F, 'chA', '7581234567890', 'Hook']]);

  const byId = referenceSetup(null);
  await byId.service.setReference(ORG, F, {
    integrationId: 'chA',
    post: ' 7581234567890 ',
  });
  assert.deepEqual(byId.lookups, []);
  assert.deepEqual(byId.upserts, [[ORG, F, 'chA', '7581234567890', null]]);
});

test('a link older than the feed falls back to the id inside it', async () => {
  const { service, upserts } = referenceSetup(null);
  await service.setReference(ORG, F, {
    integrationId: 'chA',
    post: 'https://www.tiktok.com/@bulkapp/video/7581234567891?lang=de',
  });
  assert.deepEqual(upserts, [[ORG, F, 'chA', '7581234567891', null]]);
  await assert.rejects(
    service.setReference(ORG, F, {
      integrationId: 'chA',
      post: 'https://example.com/unknown',
    }),
    NotFoundException
  );
  await assert.rejects(
    service.setReference(ORG, F, { integrationId: 'chX', post: '1' }),
    NotFoundException
  );
});

// --- merge, through the real repository on an in-memory database -----------

type Row = Record<string, unknown>;

const matches = (row: Row, where: Row = {}) =>
  Object.entries(where).every(([key, value]) =>
    value && typeof value === 'object' && 'in' in value
      ? (value.in as unknown[]).includes(row[key])
      : row[key] === value
  );

const memoryDb = (tables: Record<string, Row[]>) => {
  const model = (name: string) => ({
    findMany: async ({ where }: { where?: Row }) =>
      tables[name].filter((r) => matches(r, where)).map((r) => ({ ...r })),
    findFirst: async ({ where }: { where?: Row }) =>
      tables[name].find((r) => matches(r, where)) || null,
    updateMany: async ({ where, data }: { where: Row; data: Row }) => {
      const hit = tables[name].filter((r) => matches(r, where));
      hit.forEach((r) => Object.assign(r, data));
      return { count: hit.length };
    },
    deleteMany: async ({ where }: { where: Row }) => {
      const before = tables[name].length;
      tables[name] = tables[name].filter((r) => !matches(r, where));
      return { count: before - tables[name].length };
    },
    create: async ({ data }: { data: Row }) => {
      const row = { id: `${name}_${tables[name].length + 1}`, ...data };
      tables[name].push(row);
      return row;
    },
    update: async ({ where, data }: { where: Row; data: Row }) => {
      const row = tables[name].find((r) => matches(r, where))!;
      return Object.assign(row, data);
    },
  });
  const db: Row = Object.fromEntries(
    Object.keys(tables).map((name) => [name, model(name)])
  );
  let transactions = 0;
  db.$transaction = async (fn: (tx: unknown) => Promise<unknown>) => {
    transactions++;
    const snapshot = JSON.stringify(tables);
    try {
      return await fn(db);
    } catch (err) {
      Object.assign(tables, JSON.parse(snapshot));
      throw err;
    }
  };
  return { db, tables, transactions: () => transactions };
};

const mergeSetup = () => {
  const S = 'fmt_s';
  const memory = memoryDb({
    format: [
      { id: F, orgId: ORG, name: 'Lockscreen', deletedAt: null },
      { id: S, orgId: ORG, name: 'Lockscreen alt', deletedAt: null },
      { id: 'fmt_x', orgId: 'other', name: 'Fremd', deletedAt: null },
    ],
    post: [
      { id: 'p1', organizationId: ORG, formatId: S },
      { id: 'p2', organizationId: ORG, formatId: F },
    ],
    feedPostFormat: [
      { integrationId: 'chA', platformPostId: 'v4', formatId: S },
      { integrationId: 'chA', platformPostId: 'v9', formatId: F },
    ],
    inspirationLink: [{ id: 'i1', orgId: ORG, formatId: S }],
    integrationFormat: [
      { integrationId: 'chA', formatId: F, status: 'ACTIVE' },
      { integrationId: 'chA', formatId: S, status: 'PAUSED' },
      { integrationId: 'chB', formatId: S, status: 'TESTING' },
    ],
    formatLog: [{ id: 'l1', orgId: ORG, formatId: S, body: 'alt' }],
    formatAsset: [{ id: 'a1', orgId: ORG, formatId: S }],
    formatReferencePost: [
      { id: 'r1', formatId: F, integrationId: 'chA', platformPostId: 'v1' },
      { id: 'r2', formatId: S, integrationId: 'chA', platformPostId: 'v1' },
      { id: 'r3', formatId: S, integrationId: 'chB', platformPostId: 'w1' },
    ],
  });
  const prisma = { model: memory.db };
  const repository = new FormatsRepository(
    ...(Array.from(
      { length: 11 },
      () => prisma
    ) as unknown as ConstructorParameters<typeof FormatsRepository>)
  );
  return {
    S,
    memory,
    service: new FormatsService(repository, {} as never),
  };
};

test('merge moves everything of the source in one transaction and hides it', async () => {
  const { S, memory, service } = mergeSetup();
  const result = await service.merge(ORG, F, S, 'u1');
  const { tables } = memory;
  assert.equal(memory.transactions(), 1);
  assert.deepEqual(result, {
    id: F,
    sourceFormatId: S,
    moved: {
      posts: 1,
      feedPosts: 1,
      inspiration: 1,
      assignments: 1,
      logs: 1,
      assets: 1,
      references: 1,
    },
  });

  assert.ok(tables.post.every((p) => p.formatId === F));
  assert.ok(tables.feedPostFormat.every((p) => p.formatId === F));
  assert.equal(tables.inspirationLink[0].formatId, F);
  assert.equal(tables.formatAsset[0].formatId, F);

  // the channel running both keeps the target's assignment
  assert.deepEqual(
    tables.integrationFormat.map((a) => [
      a.integrationId,
      a.formatId,
      a.status,
    ]),
    [
      ['chA', F, 'ACTIVE'],
      ['chB', F, 'TESTING'],
    ]
  );
  // the same reference post is kept once
  assert.deepEqual(
    tables.formatReferencePost.map((r) => [r.id, r.formatId]),
    [
      ['r1', F],
      ['r3', F],
    ]
  );
  // the old log moves over, the merge is logged as a decision
  assert.deepEqual(
    tables.formatLog.map((l) => [
      l.formatId,
      l.kind ?? null,
      l.body,
      l.authorId ?? null,
    ]),
    [
      [F, null, 'alt', null],
      [F, 'DECISION', 'Format „Lockscreen alt“ zusammengeführt', 'u1'],
    ]
  );
  const source = tables.format.find((f) => f.id === S)!;
  assert.ok(source.deletedAt instanceof Date);
  assert.equal(tables.format.find((f) => f.id === F)!.deletedAt, null);
});

test('merge refuses itself, unknown and foreign formats without touching anything', async () => {
  const { S, memory, service } = mergeSetup();
  await assert.rejects(service.merge(ORG, F, F, null), BadRequestException);
  await assert.rejects(service.merge(ORG, F, 'fmt_x', null), NotFoundException);
  await assert.rejects(
    service.merge(ORG, 'missing', S, null),
    NotFoundException
  );
  assert.equal(memory.transactions(), 0);
  assert.equal(memory.tables.post[0].formatId, S);
});
