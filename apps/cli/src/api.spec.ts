import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mediaOrder } from './api';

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
