import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apiError, mediaOrder } from './api';

test('slides from a shell glob go by their number', () => {
  assert.deepEqual(
    mediaOrder([
      's/7701_1.jpg',
      's/7701_10.jpg',
      's/7701_11.jpg',
      's/7701_2.jpg',
    ]),
    ['s/7701_1.jpg', 's/7701_2.jpg', 's/7701_10.jpg', 's/7701_11.jpg']
  );
});

test('a list with URLs keeps the given order', () => {
  const items = ['https://cdn/b.jpeg', 'https://cdn/a.jpeg', 'local_1.jpg'];
  assert.deepEqual(mediaOrder(items), items);
});

test('a 429 says when the next post goes through', () => {
  assert.equal(
    apiError(429, '{"statusCode":429}', '1501').message,
    'API-Fehler 429: Stundenlimit für neue Posts erreicht. Wieder möglich in 26 Min.'
  );
  assert.equal(
    apiError(429, '', null).message,
    'API-Fehler 429: Stundenlimit für neue Posts erreicht.'
  );
  assert.equal(apiError(400, 'bad\n', null).message, 'API-Fehler 400: bad');
});
