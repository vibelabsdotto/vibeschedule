import test from 'node:test';
import assert from 'node:assert/strict';
import {
  archivePrefix,
  feedMediaKind,
  feedMediaUrls,
  filesKind,
  isVideoUrl,
  mergeFeedMedia,
  postImageUrls,
} from './post.media.ts';

const PHOTO_COVER =
  'https://p16-common-sign.tiktokcdn-eu.com/tos-useast2a-i-photomode-euttp/82e2c9b4~tplv-photomode-image-cover:640:0:q70.webp?x-expires=1797868800';
const VIDEO_COVER =
  'https://p16-common-sign.tiktokcdn-eu.com/tos-useast2a-p-0037-euttp/o4AbC~tplv-tiktokx-cropcenter-q:300:400:q72.jpeg?x-expires=1797868800';

test('a TikTok photo mode cover means a photo post, any other a video', () => {
  assert.equal(feedMediaKind('tiktok', PHOTO_COVER), 'PHOTO');
  assert.equal(feedMediaKind('tiktok_business', PHOTO_COVER), 'PHOTO');
  assert.equal(feedMediaKind('tiktok', VIDEO_COVER), 'VIDEO');
});

test('without a cover or off TikTok the kind is unknown', () => {
  assert.equal(feedMediaKind('tiktok', undefined), null);
  assert.equal(feedMediaKind('instagram', PHOTO_COVER), null);
});

test('the files of a vibeschedule post tell photo from video', () => {
  assert.equal(filesKind([]), null);
  assert.equal(filesKind(['https://m/1.jpg', 'https://m/2.webp']), 'PHOTO');
  assert.equal(filesKind(['https://m/clip.MP4?v=2']), 'VIDEO');
});

test('reads the paths of Post.image in order, skips broken entries', () => {
  assert.deepEqual(
    postImageUrls(
      JSON.stringify([
        { id: 'a', path: 'https://m/1.jpg' },
        { id: 'b' },
        { id: 'c', path: 'https://m/2.jpg' },
      ])
    ),
    ['https://m/1.jpg', 'https://m/2.jpg']
  );
  assert.deepEqual(postImageUrls(null), []);
  assert.deepEqual(postImageUrls('not json'), []);
  assert.deepEqual(postImageUrls('{"path":"x"}'), []);
});

test('the R2 folder is per platform and post, safe as a key', () => {
  assert.equal(
    archivePrefix('tiktok', ' 7701653959865355552 '),
    'archive/tiktok/7701653959865355552'
  );
  assert.equal(
    archivePrefix('linkedin', 'urn:li:share:7/../x'),
    'archive/linkedin/urn_li_share_7____x'
  );
  assert.equal(archivePrefix('tiktok', '  '), null);
});

const empty = { files: [], source: null, cover: null, kind: null };

test('the vibeschedule post fills a post without files, cover and kind once', () => {
  assert.deepEqual(
    mergeFeedMedia(null, {
      files: ['https://m/1.jpg', 'https://m/2.jpg'],
      source: 'POST',
      cover: 'https://m/archive/cover.webp',
      kind: 'PHOTO',
    }),
    {
      files: ['https://m/1.jpg', 'https://m/2.jpg'],
      source: 'POST',
      cover: 'https://m/archive/cover.webp',
      kind: 'PHOTO',
    }
  );
  assert.deepEqual(
    mergeFeedMedia(
      { ...empty, cover: 'https://m/old.webp', kind: 'PHOTO' },
      { cover: 'https://m/new.webp', kind: 'VIDEO' }
    ),
    null
  );
});

test('an upload replaces any files, the post never replaces an upload', () => {
  const uploaded = {
    files: ['https://m/u1.jpg'],
    source: 'UPLOAD',
    cover: null,
    kind: 'PHOTO',
  };
  assert.equal(
    mergeFeedMedia(uploaded, { files: ['https://m/p1.jpg'], source: 'POST' }),
    null
  );
  const fromPost = { ...uploaded, source: 'POST', files: ['https://m/p1.jpg'] };
  assert.deepEqual(
    mergeFeedMedia(fromPost, {
      files: ['https://m/u1.jpg', 'https://m/u2.jpg'],
      source: 'UPLOAD',
    }),
    {
      ...fromPost,
      files: ['https://m/u1.jpg', 'https://m/u2.jpg'],
      source: 'UPLOAD',
    }
  );
});

test('the same upload again changes nothing, files without a source are ignored', () => {
  const uploaded = {
    files: ['https://m/u1.jpg', 'https://m/u2.jpg'],
    source: 'UPLOAD',
    cover: 'https://m/c.webp',
    kind: 'PHOTO',
  };
  assert.equal(
    mergeFeedMedia(uploaded, { files: [...uploaded.files], source: 'UPLOAD' }),
    null
  );
  assert.equal(mergeFeedMedia(empty, { files: ['https://m/x.jpg'] }), null);
});

test('nothing known about a new post writes nothing', () => {
  assert.equal(
    mergeFeedMedia(null, { files: [], cover: null, kind: null }),
    null
  );
});

test('a video is told by its extension, query and hash do not matter', () => {
  assert.equal(isVideoUrl('https://m/clip.mp4'), true);
  assert.equal(isVideoUrl('https://m/clip.MOV?v=2'), true);
  assert.equal(isVideoUrl('https://m/clip.webm#t=1'), true);
  assert.equal(isVideoUrl('https://m/slide.jpg'), false);
  assert.equal(isVideoUrl('https://m/mp4/slide.png'), false);
});

test('a published post shows its slides, else its cover, else the feed cover', () => {
  const files = ['https://r2/archive/tiktok/1/a.jpg', 'https://r2/archive/tiktok/1/b.jpg'];
  const cover = 'https://r2/archive/tiktok/1/cover.jpg';
  assert.deepEqual(
    feedMediaUrls({ files, source: 'UPLOAD', cover, kind: 'PHOTO' }, PHOTO_COVER),
    files
  );
  assert.deepEqual(
    feedMediaUrls({ files: [], source: null, cover, kind: 'PHOTO' }, PHOTO_COVER),
    [cover]
  );
  assert.deepEqual(feedMediaUrls(null, PHOTO_COVER), [PHOTO_COVER]);
  assert.deepEqual(feedMediaUrls(undefined, null), []);
});
