import test from 'node:test';
import assert from 'node:assert/strict';
import {
  channelPage,
  channelUrl,
  handleFromFeed,
  handleFromPostUrl,
  normalizeHandle,
} from './channel.handle.ts';

test('a handle comes from @name, name or a profile link', () => {
  assert.equal(normalizeHandle('@SJonss'), 'sjonss');
  assert.equal(normalizeHandle(' livia.krft '), 'livia.krft');
  assert.equal(normalizeHandle('https://www.tiktok.com/@johngym01?lang=de'), 'johngym01');
  assert.equal(normalizeHandle('tiktok.com/@deniz.gainz/video/123'), 'deniz.gainz');
  assert.equal(normalizeHandle(''), null);
  assert.equal(normalizeHandle(null), null);
  assert.equal(normalizeHandle('Jonas Müller'), null);
});

test('the handle of a channel is in the links of its posts, not in its PfM name', () => {
  assert.equal(
    handleFromPostUrl('https://www.tiktok.com/@lukasbulkt/video/7714012653298945319?utm_campaign=tt4d_open_api'),
    'lukasbulkt'
  );
  assert.equal(handleFromPostUrl('https://www.instagram.com/reel/abc/'), null);
  assert.equal(handleFromPostUrl(undefined), null);
  assert.equal(
    handleFromFeed([
      { platform_url: null },
      { platform_url: 'https://www.tiktok.com/@jona.bulks/photo/1' },
      { platform_url: 'https://www.tiktok.com/@old.name/video/2' },
    ]),
    'jona.bulks'
  );
  assert.equal(handleFromFeed([]), null);
});

test('a channel links to its page on the platform once the handle is known', () => {
  assert.equal(channelUrl('tiktok', 'sjonss'), 'https://www.tiktok.com/@sjonss');
  assert.equal(channelUrl('tiktok', '@SJonss'), 'https://www.tiktok.com/@sjonss');
  assert.equal(channelUrl('instagram', 'vibe.app'), 'https://www.instagram.com/vibe.app/');
  assert.equal(channelUrl('youtube', 'vibelabs'), 'https://www.youtube.com/@vibelabs');
  assert.equal(channelUrl('tiktok', null), null);
  assert.equal(channelUrl('x', 'vibe'), null);
});

test('the page of a channel names its platform, for the link label', () => {
  assert.deepEqual(channelPage('tiktok_business', '@SJonss'), {
    url: 'https://www.tiktok.com/@sjonss',
    handle: 'sjonss',
    site: 'TikTok',
  });
  assert.equal(channelPage('instagram', 'vibe.app')?.site, 'Instagram');
  assert.equal(channelPage('instagram', null), null);
  assert.equal(channelPage('linkedin', 'vibe'), null);
});
