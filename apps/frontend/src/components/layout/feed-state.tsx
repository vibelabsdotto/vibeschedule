'use client';

import { useEffect } from 'react';
import { useT } from '@vibeschedule/react/translation/get.transation.service.client';
import type { FeedState } from '@vibeschedule/helpers/utils/analytics.types';
import { Spinner } from '@vibeschedule/frontend/components/ui/spinner';

const POLL_MS = 3000;

/** reloads stored numbers until the backend has refreshed them */
export function useFeedPolling(
  state: FeedState | undefined,
  reload: () => unknown
) {
  const refreshing = !!state?.refreshing;
  useEffect(() => {
    if (!refreshing) return;
    const timer = setInterval(reload, POLL_MS);
    return () => clearInterval(timer);
  }, [refreshing, reload]);
}

const stamp = (iso: string) => {
  const date = new Date(iso);
  const today = date.toDateString() === new Date().toDateString();
  return date.toLocaleString('de-DE', {
    ...(today ? {} : { day: '2-digit', month: '2-digit' }),
    hour: '2-digit',
    minute: '2-digit',
  });
};

/** when the shown numbers are from, and whether newer ones are on the way */
export function FeedStateLine({ state }: { state: FeedState | undefined }) {
  const t = useT();
  if (!state) return null;
  const parts = [
    ...(state.fetchedAt
      ? [t('feed_state_as_of', { time: stamp(state.fetchedAt) })]
      : []),
    ...(state.refreshing ? [t('feed_state_refreshing')] : []),
    ...(state.refreshFailed
      ? [t('feed_state_failed', { count: state.refreshFailed })]
      : []),
  ];
  if (!parts.length) return null;
  return (
    <p
      role="status"
      className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums"
    >
      {state.refreshing ? <Spinner aria-hidden className="size-3" /> : null}
      {parts.join(' · ')}
    </p>
  );
}
