import { test } from 'node:test';
import assert from 'node:assert/strict';
import { channelQuery } from './filter';

const params = (argv: Parameters<typeof channelQuery>[0]) =>
  Object.fromEntries(channelQuery(argv));

test('no filter sends nothing, clippers count by default', () => {
  assert.deepEqual(params({}), {});
  assert.deepEqual(params({ clippers: true, onlyClippers: false }), {});
});

test('--no-clippers and --only-clippers set the clippers param', () => {
  assert.deepEqual(params({ clippers: false }), { clippers: 'no' });
  assert.deepEqual(params({ clippers: true, onlyClippers: true }), {
    clippers: 'only',
  });
});

test('--only-clippers with --user: the clippers that user looks after', () => {
  assert.deepEqual(params({ user: 'u1', app: 'a1', onlyClippers: true }), {
    app: 'a1',
    user: 'u1',
    clippers: 'only',
  });
});

test('--only-clippers and --no-clippers together are rejected', () => {
  assert.throws(
    () => channelQuery({ clippers: false, onlyClippers: true }),
    /schließen sich aus/
  );
});

test('keeps the params already in the query', () => {
  const query = new URLSearchParams({ days: '7' });
  channelQuery({ onlyClippers: true }, query);
  assert.equal(query.toString(), 'days=7&clippers=only');
});
