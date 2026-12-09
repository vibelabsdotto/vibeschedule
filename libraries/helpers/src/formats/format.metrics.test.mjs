import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFormatSummary,
  computeMedian,
  DEFAULT_HIT_THRESHOLD,
  hitThresholdOf,
  normalizeFormatLanguage,
  normalizeFormatResources,
  normalizeFormatSpec,
} from './format.metrics.ts';

const post = (views, extra = {}) => ({
  views,
  likes: null,
  comments: null,
  shares: null,
  saves: null,
  ...extra,
});

test('median of an odd and an even number of values, unsorted', () => {
  assert.equal(computeMedian([30, 10, 20]), 20);
  assert.equal(computeMedian([40, 10, 30, 20]), 25);
  assert.equal(computeMedian([7]), 7);
  assert.equal(computeMedian([]), null);
  assert.equal(computeMedian([NaN, Infinity]), null);
});

test('median leaves the input alone', () => {
  const values = [3, 1, 2];
  computeMedian(values);
  assert.deepEqual(values, [3, 1, 2]);
});

test('summary of posts with views, likes, comments, shares and saves', () => {
  const summary = computeFormatSummary(
    [
      post(20000, { likes: 100, comments: 5, shares: 2, saves: 9 }),
      post(1000, { likes: 10, comments: 1, shares: 0, saves: 1 }),
      post(15000, { likes: 50, comments: 0, shares: 1, saves: null }),
      post(4000, { likes: 20 }),
    ],
    { scheduled: 3, channelCount: 2 }
  );
  assert.deepEqual(summary, {
    published: 4,
    scheduled: 3,
    channelCount: 2,
    totalViews: 40000,
    medianViews: 9500,
    avgViews: 10000,
    hitThreshold: DEFAULT_HIT_THRESHOLD,
    // the threshold itself counts as a hit
    hitCount: 2,
    hitRate: 50,
    totalLikes: 180,
    totalComments: 6,
    totalShares: 3,
    totalSaves: 10,
  });
});

test('hit rate counts only posts with known views, one decimal', () => {
  const summary = computeFormatSummary(
    [post(500), post(600), post(700), post(null)],
    { hitThreshold: 600 }
  );
  assert.equal(summary.published, 4);
  assert.equal(summary.hitThreshold, 600);
  assert.equal(summary.hitCount, 2);
  assert.equal(summary.hitRate, 66.7);
  assert.equal(summary.avgViews, 600);
});

test('without views there is no rate, median or total, only counts', () => {
  const summary = computeFormatSummary([post(null), post(null)]);
  assert.equal(summary.published, 2);
  assert.equal(summary.scheduled, 0);
  assert.equal(summary.channelCount, 0);
  assert.equal(summary.totalViews, null);
  assert.equal(summary.medianViews, null);
  assert.equal(summary.avgViews, null);
  assert.equal(summary.hitCount, 0);
  assert.equal(summary.hitRate, null);
  assert.equal(summary.totalLikes, null);
});

test('no posts at all', () => {
  const summary = computeFormatSummary([], { scheduled: 1 });
  assert.equal(summary.published, 0);
  assert.equal(summary.scheduled, 1);
  assert.equal(summary.hitRate, null);
});

test('a missing or unusable threshold falls back to the default', () => {
  assert.equal(hitThresholdOf(null), DEFAULT_HIT_THRESHOLD);
  assert.equal(hitThresholdOf(undefined), DEFAULT_HIT_THRESHOLD);
  assert.equal(hitThresholdOf(0), DEFAULT_HIT_THRESHOLD);
  assert.equal(hitThresholdOf(-5), DEFAULT_HIT_THRESHOLD);
  assert.equal(hitThresholdOf(2500.7), 2500);
  assert.equal(
    computeFormatSummary([post(1)], { hitThreshold: 0 }).hitThreshold,
    DEFAULT_HIT_THRESHOLD
  );
});

test('spec keeps known fields, whole numbers and trimmed texts', () => {
  assert.deepEqual(
    normalizeFormatSpec({
      minSlides: 4,
      maxSlides: '7',
      ctaSlide: '  App-Screenshot mit Pfeil ',
      aiImages: 'mixed',
      captionPattern: '',
      hitThreshold: 20000.4,
      checklist: [' Hook in Slide 1 ', '', 3, 'CTA zuletzt'],
      unknown: 'drop me',
    }),
    {
      minSlides: 4,
      maxSlides: 7,
      ctaSlide: 'App-Screenshot mit Pfeil',
      aiImages: 'mixed',
      hitThreshold: 20000,
      checklist: ['Hook in Slide 1', 'CTA zuletzt'],
    }
  );
});

test('spec drops invalid values and is null when empty', () => {
  assert.deepEqual(
    normalizeFormatSpec({
      aiImages: 'sometimes',
      minSlides: -1,
      hitThreshold: 0,
      maxSlides: 2,
    }),
    { maxSlides: 2 }
  );
  assert.equal(normalizeFormatSpec({}), null);
  assert.equal(normalizeFormatSpec({ checklist: [] }), null);
  assert.equal(normalizeFormatSpec(null), null);
  assert.equal(normalizeFormatSpec([1, 2]), null);
  assert.equal(normalizeFormatSpec('spec'), null);
});

test('resources need a label and a value, kind only when known', () => {
  assert.deepEqual(
    normalizeFormatResources([
      { label: ' Skript ', value: ' scripts/slides.py ', kind: 'script' },
      { label: 'Ordner', value: 'https://drive.example/x', kind: 'drive' },
      { label: '', value: 'x' },
      { label: 'Leer', value: '   ' },
      null,
      'text',
    ]),
    [
      { label: 'Skript', value: 'scripts/slides.py', kind: 'script' },
      { label: 'Ordner', value: 'https://drive.example/x' },
    ]
  );
  assert.equal(normalizeFormatResources([]), null);
  assert.equal(normalizeFormatResources([{ label: 'a' }]), null);
  assert.equal(normalizeFormatResources({ label: 'a', value: 'b' }), null);
});

test('language is trimmed and lowercase', () => {
  assert.equal(normalizeFormatLanguage(' DE '), 'de');
  assert.equal(normalizeFormatLanguage('en-US'), 'en-us');
  assert.equal(normalizeFormatLanguage('  '), null);
  assert.equal(normalizeFormatLanguage(null), null);
  assert.equal(normalizeFormatLanguage(undefined), null);
});
