'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { useFetch } from '@vibeschedule/helpers/utils/custom.fetch';
import { expandPosts } from '@vibeschedule/helpers/utils/posts.list.minify';
import { isInboxUpload } from '@vibeschedule/helpers/posts/tiktok.inbox';
import { useT } from '@vibeschedule/react/translation/get.transation.service.client';
import type { CalendarPost } from '../launches/calendar.context';
import { newDayjs, fromUtc } from '../layout/set.timezone';
import { Button } from '../ui/button';
import { Card, CardContent } from '../ui/card';
import { Input } from '../ui/input';

const phones = new Map([
  ['cmxc15q6900r1s81gw2ooiwgj', 'Phone 1'],
  ['cmxc1a37900r3s81ggf7jdeq6', 'Phone 2'],
  ['cmxc1e6e500r5s81g3vh53lqy', 'Phone 3'],
  ['cmxc1h9ng00r7s81ggbxrwlcd', 'Phone 4'],
  ['cmxoidi8d0001qo24guplov8r', 'Phone 5'],
]);

const labels = new Map([
  ['SEND_TO_USER_INBOX', 'tt_sent'],
  ['PUBLISH_COMPLETE', 'tt_live'],
  ['PROCESSING_UPLOAD', 'tt_processing'],
  ['PROCESSING_DOWNLOAD', 'tt_processing'],
  ['FAILED', 'tt_failed'],
]);

async function check(post: CalendarPost, request: ReturnType<typeof useFetch>) {
  if (post.state === 'ERROR') return 'tt_failed';
  if (post.state === 'QUEUE') {
    if (newDayjs(post.publishDate).isAfter(newDayjs())) return 'tt_later';
    return post.manual ? 'tt_manual' : 'tt_wait';
  }
  if (post.manual) return 'tt_marked';
  if (!isInboxUpload(post))
    return post.releaseURL?.startsWith('https://') ? 'tt_link' : 'tt_unknown';
  if (!post.releaseId?.startsWith('p_inbox_')) return 'tt_unknown';
  try {
    const response = await request('/posts/' + post.id + '/inbox-status', {
      method: 'POST',
    });
    if (response.ok)
      return labels.get((await response.json()).status) || 'tt_unknown';
  } catch {
    // A single unavailable account must not hide the rest of the day.
  }
  return 'tt_unknown';
}

const done = (status: string) =>
  ['tt_live', 'tt_marked', 'tt_link'].includes(status);
const pending = (status: string) => !done(status) && status !== 'tt_later';

export function TikTokToday({ userId }: { userId: string }) {
  const t = useT();
  const request = useFetch();
  const [onlyOpen, setOnlyOpen] = useState(true);
  const { data, error, isValidating, mutate } = useSWR(
    ['tiktok-today', userId],
    async () => {
      const now = newDayjs();
      const params = new URLSearchParams({
        user: 'me',
        startDate: now.startOf('day').utc().format(),
        endDate: now.endOf('day').utc().format(),
      });
      const response = await request('/posts?' + params);
      if (!response.ok) throw new Error();
      const posts: CalendarPost[] = expandPosts(await response.json()).posts;
      const rows = posts
        .filter(
          (p) =>
            p.integration.providerIdentifier === 'tiktok' && p.state !== 'DRAFT'
        )
        .sort((a, b) => +new Date(a.publishDate) - +new Date(b.publishDate));
      const groups = new Map<
        string,
        { post: CalendarPost; status: string }[]
      >();
      for (const post of rows) {
        const id = post.integration.id;
        if (!groups.has(id)) groups.set(id, []);
        groups.get(id)!.push({ post, status: '' });
      }
      const accounts = [...groups.values()];
      for (let i = 0; i < accounts.length; i += 4) {
        await Promise.all(
          accounts.slice(i, i + 4).map(async (account) => {
            for (const row of account)
              row.status = await check(row.post, request);
          })
        );
      }
      return { accounts, time: now.format('DD.MM. HH:mm') };
    },
    {
      refreshInterval: 3600000,
      focusThrottleInterval: 60000,
      shouldRetryOnError: false,
    }
  );
  const accounts = data?.accounts || [];
  const count = accounts.flat().filter((row) => pending(row.status)).length;
  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{t('tt_title')}</h2>
          <Button size="sm" disabled={isValidating} onClick={() => mutate()}>
            {t(isValidating ? 'tt_busy' : 'tt_check')}
          </Button>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {t('tt_error')}
          </p>
        )}
        {data && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Button
                size="sm"
                variant={onlyOpen ? 'default' : 'outline'}
                aria-pressed={onlyOpen}
                onClick={() => setOnlyOpen(!onlyOpen)}
              >
                {t('tt_open')} ({count})
              </Button>
              {data.time} · {t('tt_refresh')}
            </div>
            {!accounts.length && <p>{t('tt_empty')}</p>}
            {onlyOpen && !count && !!accounts.length && <p>{t('tt_clear')}</p>}
            {accounts.map((rows) => {
              const channel = rows[0].post.integration;
              const key = 'tt-device-' + userId + '-' + channel.id;
              const visible = rows.filter(
                (row) => !onlyOpen || pending(row.status)
              );
              if (!visible.length) return null;
              return (
                <div key={key} className="space-y-1 border-t pt-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="break-all">
                      {channel.handle ? '@' + channel.handle : channel.name}
                    </strong>
                    <Input
                      className="w-32"
                      aria-label={t('tt_phone') + ' ' + channel.name}
                      placeholder={t('tt_phone')}
                      defaultValue={
                        localStorage.getItem(key) ??
                        phones.get(channel.id) ??
                        ''
                      }
                      onChange={(event) =>
                        localStorage.setItem(key, event.target.value)
                      }
                    />
                  </div>
                  {visible.map(({ post, status }) => (
                    <div
                      key={post.id}
                      className="flex flex-wrap items-center justify-between gap-1"
                    >
                      <span className="tabular-nums">
                        {fromUtc(post.publishDate).format('HH:mm')}
                      </span>
                      <span
                        className={
                          status === 'tt_failed'
                            ? 'text-destructive'
                            : pending(status)
                            ? 'font-semibold'
                            : 'text-muted-foreground'
                        }
                      >
                        {t(status)}
                      </span>
                    </div>
                  ))}
                </div>
              );
            })}
            <p className="text-xs text-muted-foreground">{t('tt_note')}</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
