// A small Markdown parser for playbooks. It returns a tree that
// markdown.view.tsx renders as React elements, so no HTML from the text ever
// reaches the page. Links only keep http(s) and mailto targets.

export type MdInline =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'strong'; children: MdInline[] }
  | { type: 'em'; children: MdInline[] }
  | { type: 'del'; children: MdInline[] }
  | { type: 'link'; href: string; children: MdInline[] }
  | { type: 'break' };

export type MdBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; children: MdInline[] }
  | { type: 'paragraph'; children: MdInline[] }
  | { type: 'code'; lang: string | null; text: string }
  | { type: 'quote'; children: MdBlock[] }
  | {
      type: 'list';
      ordered: boolean;
      start: number;
      items: { checked: boolean | null; children: MdBlock[] }[];
    }
  | { type: 'table'; header: MdInline[][]; rows: MdInline[][][] }
  | { type: 'rule' };

const SAFE_PROTOCOLS = ['http:', 'https:', 'mailto:'];

/** the link target when it is safe to open, else null */
export const safeHref = (value: string): string | null => {
  const href = value.trim();
  try {
    const url = new URL(href);
    return SAFE_PROTOCOLS.includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
};

const INLINE = new RegExp(
  [
    // 1 `code`
    '`([^`\\n]+)`',
    // 2, 3 [text](url)
    '\\[([^\\]\\n]+)\\]\\(\\s*([^)\\s]+)(?:\\s+"[^"]*")?\\s*\\)',
    // 4 **strong**, 5 __strong__
    '\\*\\*(?=\\S)([\\s\\S]*?\\S)\\*\\*',
    '(?<![\\w])__(?=\\S)([\\s\\S]*?\\S)__(?![\\w])',
    // 6 ~~del~~
    '~~(?=\\S)([\\s\\S]*?\\S)~~',
    // 7 *em*, 8 _em_
    '\\*(?=[^\\s*])([^*\\n]*?[^\\s*])\\*',
    '(?<![\\w])_(?=[^\\s_])([^_\\n]*?[^\\s_])_(?![\\w])',
    // 9 bare https:// link
    '(https?:\\/\\/[^\\s<>()]*[^\\s<>().,;:!?\'"])',
    // 10 hard line break
    '( {2,}\\n|\\\\\\n)',
  ].join('|'),
  'g'
);

const pushText = (out: MdInline[], text: string) => {
  if (!text) return;
  const last = out[out.length - 1];
  if (last?.type === 'text') last.text += text;
  else out.push({ type: 'text', text });
};

export const parseInline = (text: string): MdInline[] => {
  const out: MdInline[] = [];
  const re = new RegExp(INLINE.source, 'g');
  let at = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    pushText(out, text.slice(at, match.index));
    at = match.index + match[0].length;
    const [, code, label, url, strong, strong2, del, em, em2, bare, br] = match;
    if (code !== undefined) {
      out.push({ type: 'code', text: code });
    } else if (label !== undefined) {
      const href = safeHref(url);
      if (href) {
        out.push({ type: 'link', href, children: parseInline(label) });
      } else {
        pushText(out, label);
      }
    } else if (strong !== undefined || strong2 !== undefined) {
      out.push({ type: 'strong', children: parseInline(strong ?? strong2) });
    } else if (del !== undefined) {
      out.push({ type: 'del', children: parseInline(del) });
    } else if (em !== undefined || em2 !== undefined) {
      out.push({ type: 'em', children: parseInline(em ?? em2) });
    } else if (bare !== undefined) {
      const href = safeHref(bare);
      if (href) {
        out.push({ type: 'link', href, children: [{ type: 'text', text: bare }] });
      } else {
        pushText(out, bare);
      }
    } else if (br !== undefined) {
      out.push({ type: 'break' });
    }
  }
  pushText(out, text.slice(at));
  return out;
};

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([\w+-]*)/;
const HEADING = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^ {0,3}>\s?/;
const BULLET = /^( {0,3})([-*+])\s+(.*)$/;
const ORDERED = /^( {0,3})(\d{1,9})[.)]\s+(.*)$/;
const TASK = /^\[([ xX])\]\s+/;
const TABLE_DIVIDER = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

const isBlank = (line: string) => !line.trim();

const listMarker = (line: string) => {
  const bullet = BULLET.exec(line);
  if (bullet) {
    return {
      ordered: false,
      start: 1,
      indent: bullet[1].length + bullet[2].length + 1,
      text: bullet[3],
    };
  }
  const ordered = ORDERED.exec(line);
  if (ordered) {
    return {
      ordered: true,
      start: Number(ordered[2]),
      indent: ordered[1].length + ordered[2].length + 2,
      text: ordered[3],
    };
  }
  return null;
};

const tableCells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => parseInline(cell.trim()));

// a line that ends a paragraph because another block starts there
const startsBlock = (line: string) =>
  FENCE.test(line) ||
  HEADING.test(line) ||
  RULE.test(line) ||
  QUOTE.test(line) ||
  !!listMarker(line);

const dedent = (line: string, by: number) =>
  line.slice(Math.min(by, line.length - line.trimStart().length));

const parseLines = (lines: string[]): MdBlock[] => {
  const blocks: MdBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) {
      i++;
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence) {
      const close = fence[1];
      const body: string[] = [];
      i++;
      while (
        i < lines.length &&
        !lines[i].trim().startsWith(close)
      ) {
        body.push(lines[i]);
        i++;
      }
      i++;
      blocks.push({ type: 'code', lang: fence[2] || null, text: body.join('\n') });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({
        type: 'heading',
        level: heading[1].length as 1 | 2 | 3 | 4 | 5 | 6,
        children: parseInline(heading[2]),
      });
      i++;
      continue;
    }

    if (RULE.test(line)) {
      blocks.push({ type: 'rule' });
      i++;
      continue;
    }

    if (QUOTE.test(line)) {
      const inner: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) {
        inner.push(lines[i].replace(QUOTE, ''));
        i++;
      }
      blocks.push({ type: 'quote', children: parseLines(inner) });
      continue;
    }

    const marker = listMarker(line);
    if (marker) {
      const items: { checked: boolean | null; children: MdBlock[] }[] = [];
      while (i < lines.length) {
        const item = listMarker(lines[i]);
        if (!item || item.ordered !== marker.ordered) break;
        const body = [item.text];
        i++;
        // the item goes on while lines are indented under it; one blank line
        // inside is fine when the item goes on after it
        while (i < lines.length) {
          const next = lines[i];
          const indent = next.length - next.trimStart().length;
          if (isBlank(next)) {
            const after = lines[i + 1];
            if (
              after !== undefined &&
              !isBlank(after) &&
              after.length - after.trimStart().length >= item.indent
            ) {
              body.push('');
              i++;
              continue;
            }
            break;
          }
          if (indent >= Math.min(item.indent, 2) && !listMarker(next)) {
            body.push(dedent(next, item.indent));
            i++;
            continue;
          }
          if (indent >= 2 && listMarker(next)) {
            body.push(dedent(next, item.indent));
            i++;
            continue;
          }
          break;
        }
        const task = TASK.exec(body[0]);
        if (task) body[0] = body[0].slice(task[0].length);
        items.push({
          checked: task ? task[1].toLowerCase() === 'x' : null,
          children: parseLines(body),
        });
        // a blank line between two items of the same list keeps the list
        if (
          i < lines.length - 1 &&
          isBlank(lines[i]) &&
          listMarker(lines[i + 1])?.ordered === marker.ordered
        ) {
          i++;
        }
      }
      blocks.push({
        type: 'list',
        ordered: marker.ordered,
        start: marker.start,
        items,
      });
      continue;
    }

    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      TABLE_DIVIDER.test(lines[i + 1])
    ) {
      const header = tableCells(line);
      const rows: MdInline[][][] = [];
      i += 2;
      while (i < lines.length && !isBlank(lines[i]) && lines[i].includes('|')) {
        rows.push(tableCells(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', header, rows });
      continue;
    }

    const paragraph: string[] = [line.trimStart()];
    i++;
    while (i < lines.length && !isBlank(lines[i]) && !startsBlock(lines[i])) {
      paragraph.push(lines[i].trimStart());
      i++;
    }
    blocks.push({
      type: 'paragraph',
      children: parseInline(paragraph.join('\n').trimEnd()),
    });
  }
  return blocks;
};

export const parseMarkdown = (source: string): MdBlock[] =>
  parseLines(source.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n'));
