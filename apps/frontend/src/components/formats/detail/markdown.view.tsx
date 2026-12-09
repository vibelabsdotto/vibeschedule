'use client';

import { Fragment, ReactNode, useMemo } from 'react';
import { CheckSquareIcon, SquareIcon } from 'lucide-react';
import { cn } from '@vibeschedule/frontend/lib/utils';
import {
  MdBlock,
  MdInline,
  parseMarkdown,
} from '@vibeschedule/frontend/components/formats/detail/markdown.parse';

const inline = (nodes: MdInline[]): ReactNode =>
  nodes.map((node, i) => {
    switch (node.type) {
      case 'text':
        return <Fragment key={i}>{node.text}</Fragment>;
      case 'code':
        return (
          <code
            key={i}
            className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]"
          >
            {node.text}
          </code>
        );
      case 'strong':
        return (
          <strong key={i} className="font-semibold">
            {inline(node.children)}
          </strong>
        );
      case 'em':
        return <em key={i}>{inline(node.children)}</em>;
      case 'del':
        return (
          <del key={i} className="text-muted-foreground">
            {inline(node.children)}
          </del>
        );
      case 'link':
        return (
          <a
            key={i}
            href={node.href}
            target="_blank"
            rel="noreferrer noopener"
            className="font-medium text-primary underline underline-offset-2 hover:opacity-80"
          >
            {inline(node.children)}
          </a>
        );
      case 'break':
        return <br key={i} />;
    }
  });

const headingClass: Record<number, string> = {
  1: 'text-lg font-semibold tracking-tight',
  2: 'text-base font-semibold tracking-tight',
  3: 'text-sm font-semibold',
  4: 'text-sm font-semibold text-muted-foreground',
  5: 'text-xs font-semibold uppercase tracking-wide text-muted-foreground',
  6: 'text-xs font-semibold uppercase tracking-wide text-muted-foreground',
};

// a list item of one paragraph renders as plain text, without the gap of a <p>
const itemBody = (blocks: MdBlock[]) =>
  blocks.length === 1 && blocks[0].type === 'paragraph'
    ? inline(blocks[0].children)
    : render(blocks);

const render = (blocks: MdBlock[]): ReactNode =>
  blocks.map((block, i) => {
    switch (block.type) {
      case 'heading': {
        const Tag = `h${Math.min(block.level + 1, 6)}` as 'h2';
        return (
          <Tag key={i} className={cn('mt-2 first:mt-0', headingClass[block.level])}>
            {inline(block.children)}
          </Tag>
        );
      }
      case 'paragraph':
        return (
          <p key={i} className="whitespace-pre-line">
            {inline(block.children)}
          </p>
        );
      case 'code':
        return (
          <pre
            key={i}
            className="overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs leading-relaxed"
          >
            <code>{block.text}</code>
          </pre>
        );
      case 'quote':
        return (
          <blockquote
            key={i}
            className="flex flex-col gap-2 border-s-2 border-primary/40 ps-3 text-muted-foreground"
          >
            {render(block.children)}
          </blockquote>
        );
      case 'list': {
        const tasks = block.items.some((item) => item.checked !== null);
        const className = cn(
          'flex flex-col gap-1 ps-5',
          block.ordered ? 'list-decimal' : 'list-disc',
          tasks && 'list-none ps-0'
        );
        const items = block.items.map((item, j) => (
          <li key={j} className="ps-0.5 marker:text-muted-foreground">
            {item.checked === null ? (
              itemBody(item.children)
            ) : (
              <span className="flex items-start gap-2">
                {item.checked ? (
                  <CheckSquareIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                ) : (
                  <SquareIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                )}
                <span className="min-w-0 flex-1">{itemBody(item.children)}</span>
              </span>
            )}
          </li>
        ));
        return block.ordered ? (
          <ol key={i} start={block.start} className={className}>
            {items}
          </ol>
        ) : (
          <ul key={i} className={className}>
            {items}
          </ul>
        );
      }
      case 'table':
        return (
          <div key={i} className="overflow-x-auto rounded-lg border">
            <table className="w-full text-start text-sm">
              <thead className="bg-muted/50">
                <tr>
                  {block.header.map((cell, j) => (
                    <th key={j} className="px-3 py-2 text-start font-medium">
                      {inline(cell)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, j) => (
                  <tr key={j} className="border-t">
                    {row.map((cell, k) => (
                      <td key={k} className="px-3 py-2 align-top">
                        {inline(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      case 'rule':
        return <hr key={i} className="border-border" />;
    }
  });

/** Markdown as React elements; no HTML from the text reaches the page */
export const MarkdownView = ({
  source,
  className,
}: {
  source: string;
  className?: string;
}) => {
  const blocks = useMemo(() => parseMarkdown(source), [source]);
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-3 text-sm leading-relaxed break-words',
        className
      )}
    >
      {render(blocks)}
    </div>
  );
};
