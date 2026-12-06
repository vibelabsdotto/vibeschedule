import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FeedMediaService } from './feed.media.service';
import type { FeedMedia } from '@vibeschedule/helpers/posts/post.media';

const BUCKET = 'https://media.test';
const PHOTO_COVER =
  'https://p16.tiktokcdn-eu.com/tos-i-photomode-euttp/a~tplv-photomode-image-cover:640:0:q70.webp?x-expires=1';
const VIDEO_COVER =
  'https://p16.tiktokcdn-eu.com/tos-p-0037-euttp/b~tplv-tiktokx-cropcenter-q:300:400.jpeg?x-expires=1';

const channel = {
  id: 'c1',
  organizationId: 'org',
  providerIdentifier: 'tiktok',
};

// the archive table, the vibeschedule posts of the channel and a bucket
const setup = (
  posts: {
    id: string;
    pfmPostId?: string;
    releaseId?: string;
    image: string;
  }[] = []
) => {
  const rows = new Map<string, FeedMedia>();
  const copied: string[] = [];
  const stored: string[] = [];
  const repository = {
    channelByInternalId: async () => channel,
    feedMediaFor: async (_id: string, ids: string[]) =>
      ids.flatMap((id) => {
        const row = rows.get(id);
        return row ? [{ platformPostId: id, ...row }] : [];
      }),
    saveFeedMedia: async (
      _id: string,
      platformPostId: string,
      media: FeedMedia
    ) => {
      rows.set(platformPostId, media);
    },
    postsForFeed: async (
      _org: string,
      _id: string,
      pfmPostIds: string[],
      releaseIds: string[]
    ) =>
      posts
        .filter(
          (p) =>
            (p.pfmPostId && pfmPostIds.includes(p.pfmPostId)) ||
            (p.releaseId && releaseIds.includes(p.releaseId))
        )
        .map((p) => ({ pfmPostId: null, releaseId: null, ...p })),
  };
  const storage = {
    imageType: async (body: Buffer) =>
      body.toString().startsWith('img')
        ? { mime: 'image/jpeg', ext: 'jpg' }
        : null,
    put: async (prefix: string, body: Buffer) => {
      stored.push(`${prefix}/${body.toString()}`);
      return `${BUCKET}/${prefix}/${body.toString()}.jpg`;
    },
    copy: async (prefix: string, url: string) => {
      copied.push(url);
      return `${BUCKET}/${prefix}/cover.webp`;
    },
  };
  return {
    rows,
    copied,
    stored,
    service: new FeedMediaService(repository as never, storage as never),
  };
};

const image = (...paths: string[]) =>
  JSON.stringify(paths.map((path, i) => ({ id: `m${i}`, path })));

test('a post published from vibeschedule keeps its files, the cover is copied once', async () => {
  const { rows, copied, service } = setup([
    {
      id: 'p1',
      pfmPostId: 'sp_1',
      image: image(`${BUCKET}/a.jpg`, `${BUCKET}/b.jpg`),
    },
  ]);
  const feed = [
    {
      social_post_id: 'sp_1',
      platform_post_id: '7701',
      media: [
        {
          url: 'https://www.tiktok.com/player/v1/7701',
          thumbnail_url: PHOTO_COVER,
        },
      ],
    },
  ];
  await service.archive(channel, feed);
  await service.archive(channel, feed);
  assert.deepEqual(rows.get('7701'), {
    files: [`${BUCKET}/a.jpg`, `${BUCKET}/b.jpg`],
    source: 'POST',
    cover: `${BUCKET}/archive/tiktok/7701/cover.webp`,
    kind: 'PHOTO',
  });
  assert.deepEqual(copied, [PHOTO_COVER]);
});

test('a post published by hand gets its cover, its slides come by upload in order', async () => {
  const { rows, stored, service } = setup();
  const post = {
    platform_post_id: '7702',
    platform_url: 'https://www.tiktok.com/@bulk108/video/7702',
    media: [{ thumbnail_url: PHOTO_COVER }],
  };
  const video = {
    platform_post_id: '7703',
    media: [{ thumbnail_url: VIDEO_COVER }],
  };
  await service.archive(channel, [post, video]);
  assert.deepEqual(rows.get('7702'), {
    files: [],
    source: null,
    cover: `${BUCKET}/archive/tiktok/7702/cover.webp`,
    kind: 'PHOTO',
  });
  assert.equal(rows.get('7703')?.kind, 'VIDEO');

  const media = await service.upload(channel, post, [
    { buffer: Buffer.from('img-1'), originalname: '7702_1.jpg' },
    { buffer: Buffer.from('img-2'), originalname: '7702_2.jpg' },
  ]);
  assert.deepEqual(media?.files, [
    `${BUCKET}/archive/tiktok/7702/img-1.jpg`,
    `${BUCKET}/archive/tiktok/7702/img-2.jpg`,
  ]);
  assert.equal(media?.source, 'UPLOAD');
  assert.equal(media?.cover, `${BUCKET}/archive/tiktok/7702/cover.webp`);
  assert.deepEqual(stored, [
    'archive/tiktok/7702/img-1',
    'archive/tiktok/7702/img-2',
  ]);
});

test('an upload stays when the vibeschedule post turns up later', async () => {
  const posts: { id: string; releaseId?: string; image: string }[] = [];
  const { rows, service } = setup(posts);
  const post = {
    platform_post_id: '7704',
    media: [{ thumbnail_url: PHOTO_COVER }],
  };
  await service.upload(channel, post, [
    { buffer: Buffer.from('img-x'), originalname: 'x.jpg' },
  ]);
  posts.push({
    id: 'p4',
    releaseId: '7704',
    image: image(`${BUCKET}/planned.jpg`),
  });
  await service.archive(channel, [post]);
  assert.deepEqual(rows.get('7704')?.files, [
    `${BUCKET}/archive/tiktok/7704/img-x.jpg`,
  ]);
});

test('an upload takes only images and at most 35', async () => {
  const { rows, stored, service } = setup();
  const post = { platform_post_id: '7705', media: [] };
  await assert.rejects(
    service.upload(channel, post, [
      { buffer: Buffer.from('img-1'), originalname: 'a.jpg' },
      { buffer: Buffer.from('%PDF'), originalname: 'b.pdf' },
    ]),
    /Nur JPEG, PNG oder WebP: b\.pdf/
  );
  const many = Array.from({ length: 36 }, (_, i) => ({
    buffer: Buffer.from(`img-${i}`),
    originalname: `${i}.jpg`,
  }));
  await assert.rejects(service.upload(channel, post, many), /1 bis 35 Dateien/);
  await assert.rejects(service.upload(channel, post, []), /1 bis 35 Dateien/);
  assert.equal(rows.size, 0);
  assert.deepEqual(stored, []);
});
