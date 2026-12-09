'use client';

import { FormEvent, useState } from 'react';
import {
  ExternalLinkIcon,
  HistoryIcon,
  SendIcon,
  Trash2Icon,
} from 'lucide-react';
import { useT } from '@vibeschedule/react/translation/get.transation.service.client';
import { cn } from '@vibeschedule/frontend/lib/utils';
import { Badge } from '@vibeschedule/frontend/components/ui/badge';
import { Button } from '@vibeschedule/frontend/components/ui/button';
import { Input } from '@vibeschedule/frontend/components/ui/input';
import { Textarea } from '@vibeschedule/frontend/components/ui/textarea';
import { Spinner } from '@vibeschedule/frontend/components/ui/spinner';
import { Card, CardContent } from '@vibeschedule/frontend/components/ui/card';
import {
  Field,
  FieldLabel,
} from '@vibeschedule/frontend/components/ui/field';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@vibeschedule/frontend/components/ui/empty';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@vibeschedule/frontend/components/ui/toggle-group';
import { ConfirmDelete } from '@vibeschedule/frontend/components/formats/formats.sheets';
import {
  FormatDetail,
  FormatDetailApi,
  FormatLogKind,
  isHttpUrl,
  LOG_KINDS,
  logKindLabelKey,
} from '@vibeschedule/frontend/components/formats/detail/detail.data';
import {
  ChoiceSelect,
  formatDateTime,
  useAction,
} from '@vibeschedule/frontend/components/formats/detail/detail.ui';

const ALL = 'all';

const kindClass: Record<FormatLogKind, string> = {
  LEARNING: 'border-primary/40 text-primary',
  RULE_CHANGE: 'border-warning/50 text-warning-foreground dark:text-warning',
  TEST_RESULT: '',
  DECISION: 'bg-secondary',
  NOTE: 'text-muted-foreground',
};

/** Tab "Chronik & Learnings": what the team learned and decided */
export const LogsSection = ({
  format,
  api,
}: {
  format: FormatDetail;
  api: FormatDetailApi;
}) => {
  const t = useT();
  const { busy, run } = useAction();
  const [kind, setKind] = useState<FormatLogKind>('LEARNING');
  const [body, setBody] = useState('');
  const [postUrl, setPostUrl] = useState('');
  const [filter, setFilter] = useState<FormatLogKind | typeof ALL>(ALL);

  const counts = new Map<string, number>();
  for (const log of format.logs) {
    counts.set(log.kind, (counts.get(log.kind) || 0) + 1);
  }
  const logs =
    filter === ALL ? format.logs : format.logs.filter((l) => l.kind === filter);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await run(
      () =>
        api.addLog({
          kind,
          body: body.trim(),
          postUrl: postUrl.trim() || null,
        }),
      t('format_detail_log_added')
    );
    if (ok) {
      setBody('');
      setPostUrl('');
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Card size="sm">
        <CardContent>
          <form onSubmit={submit} className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[12rem_1fr]">
              <Field>
                <FieldLabel htmlFor="log-kind">
                  {t('format_detail_log_kind')}
                </FieldLabel>
                <ChoiceSelect
                  id="log-kind"
                  value={kind}
                  onChange={(v) => setKind(v as FormatLogKind)}
                  items={LOG_KINDS.map((k) => ({
                    value: k,
                    label: t(logKindLabelKey[k]),
                  }))}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="log-url">
                  {t('format_detail_log_post_url')}
                </FieldLabel>
                <Input
                  id="log-url"
                  type="url"
                  value={postUrl}
                  onChange={(e) => setPostUrl(e.target.value)}
                  placeholder={t('format_detail_log_post_url_placeholder')}
                  maxLength={500}
                  className="h-10 md:h-8"
                />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="log-body" className="sr-only">
                {t('format_detail_log_body')}
              </FieldLabel>
              <Textarea
                id="log-body"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={t('format_detail_log_body_placeholder')}
                maxLength={4000}
                rows={3}
                required
              />
            </Field>
            <div className="flex justify-end">
              <Button
                type="submit"
                className="h-10 md:h-8"
                disabled={busy || !body.trim()}
              >
                {busy ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <SendIcon data-icon="inline-start" />
                )}
                {t('format_detail_log_submit')}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {format.logs.length ? (
        <>
          <div className="-mx-3 -my-1 overflow-x-auto overflow-y-hidden px-3 py-1 sm:mx-0 sm:px-0">
            <ToggleGroup
              value={[filter]}
              onValueChange={(v) =>
                v.length && setFilter(v[0] as FormatLogKind | typeof ALL)
              }
              spacing={1}
              aria-label={t('format_detail_log_filter')}
              className="w-max"
            >
              {[ALL, ...LOG_KINDS].map((value) => {
                const count =
                  value === ALL ? format.logs.length : counts.get(value) || 0;
                return (
                  <ToggleGroupItem
                    key={value}
                    value={value}
                    disabled={!count}
                    className="h-8 rounded-full border px-3 text-muted-foreground aria-pressed:border-foreground/20 aria-pressed:bg-muted aria-pressed:text-foreground"
                  >
                    {value === ALL
                      ? t('format_detail_log_all')
                      : t(logKindLabelKey[value as FormatLogKind])}
                    <span className="text-xs tabular-nums opacity-70">
                      {count}
                    </span>
                  </ToggleGroupItem>
                );
              })}
            </ToggleGroup>
          </div>
          <ol className="relative flex flex-col gap-3 border-s ps-4 ms-1.5">
            {logs.map((log) => (
              <li key={log.id} className="relative">
                <span className="absolute -start-[1.3rem] top-2 size-2.5 rounded-full border-2 border-background bg-muted-foreground/60" />
                <div className="group/log flex flex-col gap-1.5 rounded-lg border bg-card px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className={cn(kindClass[log.kind])}>
                      {t(logKindLabelKey[log.kind])}
                    </Badge>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {formatDateTime(log.createdAt)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      ·{' '}
                      {log.author?.name ||
                        log.author?.email ||
                        t('format_detail_log_system')}
                    </span>
                    <span className="flex-1" />
                    <ConfirmDelete
                      trigger={
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          className="text-muted-foreground hover:text-destructive"
                          aria-label={t('format_detail_log_delete')}
                          title={t('format_detail_log_delete')}
                        >
                          <Trash2Icon />
                        </Button>
                      }
                      title={t('format_detail_log_delete_title')}
                      description={t('format_detail_log_delete_description')}
                      confirm={t('delete')}
                      onConfirm={() =>
                        run(
                          () => api.removeLog(log.id),
                          t('format_detail_log_deleted')
                        )
                      }
                    />
                  </div>
                  <p className="text-sm break-words whitespace-pre-line">
                    {log.body}
                  </p>
                  {log.postUrl ? (
                    isHttpUrl(log.postUrl) ? (
                      <a
                        href={log.postUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex w-fit max-w-full items-center gap-1 text-xs text-primary underline-offset-2 hover:underline"
                      >
                        <ExternalLinkIcon className="size-3 shrink-0" />
                        <span className="truncate">{log.postUrl}</span>
                      </a>
                    ) : (
                      <span className="truncate text-xs text-muted-foreground">
                        {log.postUrl}
                      </span>
                    )
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <HistoryIcon />
            </EmptyMedia>
            <EmptyTitle>{t('format_detail_logs_empty_title')}</EmptyTitle>
            <EmptyDescription>
              {t('format_detail_logs_empty_description')}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </div>
  );
};
