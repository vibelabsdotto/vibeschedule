import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInline, parseMarkdown, safeHref } from './markdown.parse';

test('headings, paragraphs and rules', () => {
  assert.deepEqual(parseMarkdown('# Hook\n\nErste Zeile\nzweite Zeile\n\n---'), [
    { type: 'heading', level: 1, children: [{ type: 'text', text: 'Hook' }] },
    {
      type: 'paragraph',
      children: [{ type: 'text', text: 'Erste Zeile\nzweite Zeile' }],
    },
    { type: 'rule' },
  ]);
});

test('bold, italic, code and strikethrough inline', () => {
  assert.deepEqual(parseInline('**fett** und *kursiv*, `code` ~~weg~~'), [
    { type: 'strong', children: [{ type: 'text', text: 'fett' }] },
    { type: 'text', text: ' und ' },
    { type: 'em', children: [{ type: 'text', text: 'kursiv' }] },
    { type: 'text', text: ', ' },
    { type: 'code', text: 'code' },
    { type: 'text', text: ' ' },
    { type: 'del', children: [{ type: 'text', text: 'weg' }] },
  ]);
});

test('snake_case words stay text', () => {
  assert.deepEqual(parseInline('hit_threshold und cta_slide'), [
    { type: 'text', text: 'hit_threshold und cta_slide' },
  ]);
});

test('only http(s) and mailto links become links', () => {
  assert.deepEqual(parseInline('[Drive](https://drive.google.com/x)'), [
    {
      type: 'link',
      href: 'https://drive.google.com/x',
      children: [{ type: 'text', text: 'Drive' }],
    },
  ]);
  assert.deepEqual(parseInline('[klick](javascript:void)'), [
    { type: 'text', text: 'klick' },
  ]);
  assert.equal(safeHref('javascript:alert(1)'), null);
  assert.equal(safeHref('data:text/html,hi'), null);
  assert.equal(safeHref('mailto:a@b.de'), 'mailto:a@b.de');
});

test('a bare link ends before trailing punctuation', () => {
  assert.deepEqual(parseInline('Siehe https://vibelabs.to/a.'), [
    { type: 'text', text: 'Siehe ' },
    {
      type: 'link',
      href: 'https://vibelabs.to/a',
      children: [{ type: 'text', text: 'https://vibelabs.to/a' }],
    },
    { type: 'text', text: '.' },
  ]);
});

test('html stays text', () => {
  assert.deepEqual(parseMarkdown('<script>alert(1)</script>'), [
    {
      type: 'paragraph',
      children: [{ type: 'text', text: '<script>alert(1)</script>' }],
    },
  ]);
});

test('bullet, ordered, nested and task lists', () => {
  const [list] = parseMarkdown('1. Hook\n2. Slides\n   - max 7\n3. CTA');
  assert.equal(list.type, 'list');
  if (list.type !== 'list') return;
  assert.equal(list.ordered, true);
  assert.equal(list.items.length, 3);
  assert.deepEqual(list.items[1].children[1], {
    type: 'list',
    ordered: false,
    start: 1,
    items: [
      {
        checked: null,
        children: [
          { type: 'paragraph', children: [{ type: 'text', text: 'max 7' }] },
        ],
      },
    ],
  });

  const [tasks] = parseMarkdown('- [x] Cover\n- [ ] Caption');
  assert.equal(tasks.type, 'list');
  if (tasks.type !== 'list') return;
  assert.deepEqual(
    tasks.items.map((item) => item.checked),
    [true, false]
  );
});

test('code blocks keep their text as it is', () => {
  assert.deepEqual(parseMarkdown('```bash\nnpm run **x**\n```\nDanach'), [
    { type: 'code', lang: 'bash', text: 'npm run **x**' },
    { type: 'paragraph', children: [{ type: 'text', text: 'Danach' }] },
  ]);
});

test('quotes and tables', () => {
  const [quote, table] = parseMarkdown(
    '> Nie Gesichter\n> zeigen\n\n| Slide | Inhalt |\n|---|---|\n| 1 | Hook |'
  );
  assert.deepEqual(quote, {
    type: 'quote',
    children: [
      {
        type: 'paragraph',
        children: [{ type: 'text', text: 'Nie Gesichter\nzeigen' }],
      },
    ],
  });
  assert.deepEqual(table, {
    type: 'table',
    header: [
      [{ type: 'text', text: 'Slide' }],
      [{ type: 'text', text: 'Inhalt' }],
    ],
    rows: [[[{ type: 'text', text: '1' }], [{ type: 'text', text: 'Hook' }]]],
  });
});
