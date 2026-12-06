import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IntegrationService } from './integration.service';
import { PfmClient } from '@vibeschedule/nestjs-libraries/integrations/pfm.client';
import {
  isOfflineChannel,
  isPendingChannel,
  pendingAccountId,
} from '@vibeschedule/helpers/channels/pending.channel';

interface Row {
  id: string;
  internalId: string;
  deletedAt: Date | null;
  disabled: boolean;
  name: string;
  picture: string | null;
  profileSetAt?: Date | null;
}

// the channels of the workspace and the accounts PfM reports as connected
const setup = (
  rows: Row[],
  accounts: { id: string; external_id: string | null; username?: string }[]
) => {
  let next = rows.length;
  const repository = {
    getInternalIds: async () => rows.map((r) => ({ ...r })),
    getIntegrationsList: async () => rows.filter((r) => !r.deletedAt),
    adoptPending: async (_org: string, accountId: string, pfmId: string) => {
      const row = rows.find(
        (r) => r.internalId === `pending:${accountId}` && !r.deletedAt
      );
      if (row) {
        row.internalId = pfmId;
      }
      return !!row;
    },
    upsertFromPfm: async (
      _org: string,
      account: { id: string; username: string | null },
      picture: string | null,
      keepProfile = false
    ) => {
      let row = rows.find((r) => r.internalId === account.id);
      if (!row) {
        row = {
          id: `c${++next}`,
          internalId: account.id,
          deletedAt: null,
          disabled: false,
          name: '',
          picture: null,
        };
        rows.push(row);
      }
      Object.assign(row, {
        ...(keepProfile
          ? {}
          : { name: account.username || 'tiktok', picture }),
        deletedAt: null,
        disabled: false,
      });
      return { id: row.id };
    },
    disableMissing: async (_org: string, ids: string[]) => {
      const missing = rows.filter(
        (r) =>
          !r.deletedAt &&
          !r.disabled &&
          !ids.includes(r.internalId) &&
          !r.internalId.startsWith('pending:')
      );
      missing.forEach((r) => (r.disabled = true));
      return missing.length;
    },
  };
  const pfm = {
    connectedAccounts: async () =>
      accounts.map((a) => ({
        platform: 'tiktok',
        username: a.username ?? null,
        profile_photo_url: null,
        status: 'connected',
        ...a,
      })),
  };
  return new IntegrationService(repository as never, pfm as never);
};

const pending = (accountId: string, id = 'p1'): Row => ({
  id,
  internalId: `pending:${accountId}`,
  deletedAt: null,
  disabled: false,
  name: 'Felix',
  picture: 'https://r2.example/avatar.jpg',
});

test('connecting an onboarding account takes over its pending channel', async () => {
  const rows = [pending('acc1')];
  const service = setup(rows, [
    { id: 'spc_1', external_id: 'org:clipper:acc1', username: 'felix' },
  ]);
  const result = await service.sync('org');
  // the same channel, now with the PfM id: the planned posts stay on it
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 'p1');
  assert.equal(rows[0].internalId, 'spc_1');
  assert.equal(rows[0].name, 'felix');
  assert.deepEqual(result.owned, [
    { channelId: 'p1', userId: 'clipper', accountId: 'acc1' },
  ]);
});

test('a pending channel is never disabled for missing at PfM', async () => {
  const rows = [pending('acc1'), pending('acc2', 'p2')];
  const service = setup(rows, [
    { id: 'spc_1', external_id: 'org:clipper:acc1' },
  ]);
  assert.equal((await service.sync('org')).disabled, 0);
  assert.equal(rows[1].internalId, 'pending:acc2');
  assert.equal(rows[1].disabled, false);
});

test('only the link of that account takes the pending channel', async () => {
  const rows = [pending('acc1')];
  const service = setup(rows, [
    { id: 'spc_9', external_id: 'org:clipper' },
    { id: 'spc_8', external_id: 'org' },
    { id: 'spc_7', external_id: 'other:clipper:acc1' },
  ]);
  await service.sync('org');
  assert.equal(rows[0].internalId, 'pending:acc1');
  assert.equal(rows.length, 4);
});

test('an account we had before comes back instead of taking the pending one', async () => {
  const rows = [
    pending('acc1'),
    {
      id: 'old',
      internalId: 'spc_1',
      deletedAt: new Date(),
      disabled: false,
      name: 'old',
      picture: null,
    },
  ];
  const service = setup(rows, [
    { id: 'spc_1', external_id: 'org:clipper:acc1' },
  ]);
  const { owned } = await service.sync('org');
  assert.equal(rows[0].internalId, 'pending:acc1');
  assert.equal(rows[1].deletedAt, null);
  // channelArrived moves the planned posts over to it
  assert.deepEqual(owned, [
    { channelId: 'old', userId: 'clipper', accountId: 'acc1' },
  ]);
});

test('PfM is never asked about a pending channel', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('no request for a pending channel');
  }) as never;
  try {
    const client = new PfmClient();
    assert.deepEqual(await client.feed('pending:acc1', { limit: 50 }), {
      data: [],
      meta: { next: null },
    });
    await client.disconnectAccount('pending:acc1');
    const post = {
      caption: 'x',
      media: [],
      social_accounts: ['pending:acc1'],
      scheduled_at: null,
      external_id: 'post1',
    };
    assert.throws(() => client.createPost(post), /noch nicht verbunden/);
    assert.throws(() => client.updatePost('p', post), /noch nicht verbunden/);
  } finally {
    globalThis.fetch = original;
  }
});

test('the sync keeps name and picture an admin took from TikTok', async () => {
  const rows: Row[] = [
    {
      id: 'c1',
      internalId: 'spc_1',
      deletedAt: null,
      disabled: false,
      name: 'Lucas',
      picture: 'https://r2.example/lucas.jpg',
      profileSetAt: new Date('2026-11-30T18:00:00Z'),
    },
    {
      id: 'c2',
      internalId: 'spc_2',
      deletedAt: null,
      disabled: false,
      name: 'old',
      picture: null,
    },
  ];
  const service = setup(rows, [
    { id: 'spc_1', external_id: null, username: 'itsliv' },
    { id: 'spc_2', external_id: null, username: 'CoCo' },
  ]);
  await service.sync('org');
  assert.deepEqual(
    [rows[0].name, rows[0].picture],
    ['Lucas', 'https://r2.example/lucas.jpg']
  );
  // without an admin's profile PfM's name still counts
  assert.equal(rows[1].name, 'CoCo');
});

test('PfM is never asked about a channel without a connection', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('no request for an offline channel');
  }) as never;
  try {
    const client = new PfmClient();
    assert.deepEqual(await client.feed('offline:c1', { limit: 50 }), {
      data: [],
      meta: { next: null },
    });
    await client.disconnectAccount('offline:c1');
    const post = {
      caption: 'x',
      media: [],
      social_accounts: ['offline:c1'],
      scheduled_at: null,
      external_id: 'post1',
    };
    assert.throws(() => client.createPost(post), /nicht verbunden/);
    assert.throws(() => client.updatePost('p', post), /nicht verbunden/);
    await assert.rejects(client.tiktokProfile('offline:c1'), /nicht/);
  } finally {
    globalThis.fetch = original;
  }
});

test('taking profiles from TikTok leaves channels without a connection out', async () => {
  const asked: string[] = [];
  const rows = [
    { id: 'c1', internalId: 'spc_1', providerIdentifier: 'tiktok' },
    { id: 'c2', internalId: 'offline:x', providerIdentifier: 'tiktok' },
    { id: 'c3', internalId: 'pending:a1', providerIdentifier: 'tiktok' },
  ];
  const repository = {
    getIntegrationsList: async () => rows,
    setProfile: async (_org: string, id: string) => ({
      id,
      name: 'fresh',
      customName: null,
      picture: null,
    }),
  };
  const pfm = {
    tiktokProfile: async (id: string) => {
      asked.push(id);
      return { name: 'fresh', picture: null };
    },
  };
  const service = new IntegrationService(repository as never, pfm as never);
  const { channels } = await service.refreshProfiles('org');
  assert.deepEqual(asked, ['spc_1']);
  assert.deepEqual(
    channels.map((c) => c.id),
    ['c1']
  );
  await assert.rejects(service.refreshProfiles('org', 'c2'), /Kein verbundener/);
});

// the repository of createOffline: apps a1 exists, every create is recorded
const offlineSetup = () => {
  const created: Record<string, unknown>[] = [];
  const repository = {
    getApp: async (_org: string, id: string) => (id === 'a1' ? { id } : null),
    createOffline: async (_org: string, data: Record<string, unknown>) => {
      created.push(data);
      return { id: `c${created.length}` };
    },
  };
  return {
    created,
    service: new IntegrationService(repository as never, {} as never),
  };
};

test('a channel without a connection keeps the handle without @', async () => {
  const { created, service } = offlineSetup();
  assert.deepEqual(
    await service.createOffline(
      'org',
      {
        platform: 'instagram',
        name: '  Tourform ',
        username: '@tourform.app ',
        appId: 'a1',
      },
      'u1'
    ),
    { id: 'c1' }
  );
  const { internalId, ...fields } = created[0];
  assert.match(String(internalId), /^offline:[0-9a-f-]{36}$/);
  assert.deepEqual(fields, {
    providerIdentifier: 'instagram',
    name: 'Tourform',
    profile: 'tourform.app',
    handle: 'tourform.app',
    picture: null,
    appId: 'a1',
    userId: 'u1',
  });
});

test('a channel without a connection never stands for a clipper account', async () => {
  const { created, service } = offlineSetup();
  await service.createOffline('org', { platform: 'tiktok', name: 'A' }, null);
  await service.createOffline('org', { platform: 'tiktok', name: 'B' }, null);
  const [a, b] = created.map((c) => String(c.internalId));
  assert.notEqual(a, b);
  for (const id of [a, b]) {
    // adoptPending, channelArrived and the clipper pay only take these
    assert.equal(isPendingChannel(id), false);
    assert.equal(pendingAccountId(id), null);
    assert.equal(isOfflineChannel(id), true);
  }
});

test('a channel without a connection takes the handle like PUT /integrations/:id/handle', async () => {
  const { created, service } = offlineSetup();
  await service.createOffline(
    'org',
    {
      platform: 'tiktok',
      name: 'Tour Swing',
      username: 'https://www.tiktok.com/@Tourswing.Breakdown?lang=de',
    },
    null
  );
  assert.equal(created[0].handle, 'tourswing.breakdown');
  assert.equal(created[0].profile, 'tourswing.breakdown');
  // an unusable handle is an error, not a channel without its @
  await assert.rejects(
    service.createOffline(
      'org',
      { platform: 'tiktok', name: 'x', username: 'tour swing!' },
      null
    ),
    /Kein gültiger Handle/
  );
  assert.equal(created.length, 1);
});

test('a channel without a connection keeps only a picture that does not expire', async () => {
  const bucket = process.env.CLOUDFLARE_BUCKET_URL;
  process.env.CLOUDFLARE_BUCKET_URL = 'https://media.example';
  try {
    const { created, service } = offlineSetup();
    await service.createOffline(
      'org',
      {
        platform: 'tiktok',
        name: 'x',
        picture: 'https://media.example/avatars/x.jpg',
      },
      null
    );
    assert.equal(created[0].picture, 'https://media.example/avatars/x.jpg');
    // a link that cannot be copied to the bucket (here: blocked, no request)
    await assert.rejects(
      service.createOffline(
        'org',
        { platform: 'tiktok', name: 'x', picture: 'https://127.0.0.1/x.jpg' },
        null
      ),
      /Bild/
    );
    assert.equal(created.length, 1);
  } finally {
    if (bucket === undefined) {
      delete process.env.CLOUDFLARE_BUCKET_URL;
    } else {
      process.env.CLOUDFLARE_BUCKET_URL = bucket;
    }
  }
});

test('a channel without a connection needs a known platform, a name and an existing app', async () => {
  const { created, service } = offlineSetup();
  await assert.rejects(
    service.createOffline('org', { platform: 'myspace', name: 'x' }, null),
    /Unbekannte Plattform/
  );
  await assert.rejects(
    service.createOffline('org', { platform: 'tiktok', name: '  ' }, null),
    /Namen/
  );
  await assert.rejects(
    service.createOffline(
      'org',
      { platform: 'tiktok', name: 'x', appId: 'gone' },
      null
    ),
    /App nicht gefunden/
  );
  assert.equal(created.length, 0);
});

// a channel without a connection (c1) and a connected one (c2); the profile
// posts a collector sent for c1
const offlineFeedSetup = () => {
  const channels = [
    { id: 'c1', internalId: 'offline:x', providerIdentifier: 'tiktok' },
    { id: 'c2', internalId: 'spc_2', providerIdentifier: 'tiktok' },
  ];
  const saved: { integrationId: string; posts: unknown[] }[] = [];
  const rows = [
    {
      platformPostId: '7714020432835284255',
      postedAt: new Date('2026-11-30T15:12:00Z'),
      url: 'https://www.tiktok.com/@tourform.app/video/7714020432835284255',
      caption: 'This swing breaks every rule.',
      thumbnail: null,
      metrics: { views: 109, likes: 1, comments: 0, shares: 0, saves: 3 },
      integration: { providerIdentifier: 'tiktok' },
    },
  ];
  const asked: unknown[] = [];
  const repository = {
    getIntegrationById: async (_org: string, id: string) =>
      channels.find((c) => c.id === id) || null,
    offlineFeed: async (internalId: string, platformPostId?: string) => {
      asked.push([internalId, platformPostId]);
      return rows.filter(
        (r) => !platformPostId || r.platformPostId === platformPostId
      );
    },
    saveOfflineFeed: async (integrationId: string, posts: unknown[]) => {
      saved.push({ integrationId, posts });
    },
  };
  const pfm = {
    feed: async () => {
      throw new Error('a channel without a connection never asks PfM');
    },
  };
  return {
    saved,
    asked,
    service: new IntegrationService(repository as never, pfm as never),
  };
};

test('a channel without a connection reads its feed from what the collector sent', async () => {
  const { asked, service } = offlineFeedSetup();
  const { data, meta } = await service.feedPage('offline:x', { limit: 50 });
  assert.equal(meta.next, null);
  assert.deepEqual(data, [
    {
      platform_post_id: '7714020432835284255',
      posted_at: '2026-11-30T15:12:00.000Z',
      platform_url:
        'https://www.tiktok.com/@tourform.app/video/7714020432835284255',
      caption: 'This swing breaks every rule.',
      media: [],
      // under the paths of the TikTok feed, TikTok has no saves
      metrics: { view_count: 109, like_count: 1, comment_count: 0, share_count: 0 },
    },
  ]);
  assert.equal(
    (await service.feedPage('offline:x', { platform_post_id: 'nope' })).data
      .length,
    0
  );
  assert.deepEqual(asked[1], ['offline:x', 'nope']);
  // nothing of it went out through PfM
  assert.equal(
    (await service.feedPage('offline:x', { social_post_id: 'sp1' })).data
      .length,
    0
  );
});

test('only a channel without a connection takes a feed from a collector', async () => {
  const { saved, service } = offlineFeedSetup();
  const post = {
    id: ' 7714020432835284255 ',
    postedAt: '2026-11-30T15:12:00Z',
    url: ' https://www.tiktok.com/@tourform.app/video/7714020432835284255 ',
    metrics: { views: 109 },
  };
  assert.deepEqual(await service.saveOfflineFeed('org', 'c1', [post]), {
    saved: 1,
  });
  assert.deepEqual(saved, [
    {
      integrationId: 'c1',
      posts: [
        {
          platformPostId: '7714020432835284255',
          postedAt: new Date('2026-11-30T15:12:00Z'),
          url: 'https://www.tiktok.com/@tourform.app/video/7714020432835284255',
          caption: null,
          thumbnail: null,
          metrics: { views: 109 },
        },
      ],
    },
  ]);
  await assert.rejects(
    service.saveOfflineFeed('org', 'c2', [post]),
    /Nur Kanäle ohne Verbindung/
  );
  await assert.rejects(
    service.saveOfflineFeed('org', 'gone', [post]),
    /Kanal nicht gefunden/
  );
  assert.equal(saved.length, 1);
});
