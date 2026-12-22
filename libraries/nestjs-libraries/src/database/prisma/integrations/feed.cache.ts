import { Logger } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type { PfmFeedPost } from '@vibeschedule/nestjs-libraries/integrations/pfm.client';
import type { FeedState } from '@vibeschedule/helpers/utils/analytics.types';

dayjs.extend(utc);

// younger than this counts as current
const FEED_TTL = 5 * 60_000;
// feed pages asked for at once, over all requests (PfM rate limits bursts)
const PAGE_CONCURRENCY = 4;
// a failed refresh is not repeated for every reader right away
const RETRY_AFTER = 60_000;
// without a successful refresh for this long the error counts, not the numbers
const MAX_FAILED_AGE = 24 * 3_600_000;
// a range nobody refreshed for this long is dropped with its posts
const KEEP_RANGE = 7 * 24 * 3_600_000;

export interface FeedSnapshot {
  posts: PfmFeedPost[];
  // the ranges fetched so far, newest fetch first: every post since `since`
  // is as of `at`. A later entry always reaches further back.
  coverage: { since: number; at: number }[];
}

export interface FeedRead {
  posts: PfmFeedPost[];
  at: number;
  refreshing: boolean;
  failed: boolean;
}

export interface FeedReadOptions {
  // fetch anew, however young the stored feed is
  fresh?: boolean;
  // answer at once with what is stored and refresh it in the background
  stale?: boolean;
  // with `stale`: how long to wait for a feed that is not stored yet
  maxWait?: number;
}

/** the feed is not stored yet and its first fetch still runs */
export class FeedPending extends Error {
  constructor() {
    super('Zahlen werden noch geladen');
  }
}

// lower runs first: somebody waits, refresh behind shown numbers, warm-up
export enum FeedPriority {
  WAITING,
  REFRESH,
  WARM,
}

type PageSlot = <T>(page: () => Promise<T>) => Promise<T>;

interface Refresh {
  since: number;
  at: number;
  priority: FeedPriority;
  forced: boolean;
  dropped: boolean;
  done: Promise<void>;
}

interface FeedSource {
  fetch(
    internalId: string,
    since: number,
    slot: PageSlot
  ): Promise<PfmFeedPost[]>;
  load(internalId: string): Promise<FeedSnapshot | null>;
  save(internalId: string, snapshot: FeedSnapshot): Promise<unknown>;
}

const postedAt = (post: PfmFeedPost) => dayjs.utc(post.posted_at).valueOf();

/**
 * The feeds of the channels, kept in memory and in the database
 * (FeedSnapshot), so that numbers are there after a restart too. PfM needs
 * over a second per page of 20 posts, one page after another, so a page of
 * the app must not wait for it.
 */
export class FeedCache {
  private readonly _logger = new Logger(FeedCache.name);
  private _snapshots = new Map<string, Promise<FeedSnapshot>>();
  private _running = new Map<string, Refresh>();
  private _failures = new Map<string, { at: number; error: Error }>();
  private _pages = 0;
  private _queue: { refresh: Refresh; start: () => void }[] = [];

  constructor(private _source: FeedSource) {}

  async read(
    internalId: string,
    from: dayjs.Dayjs,
    { fresh = false, stale = false, maxWait }: FeedReadOptions = {}
  ): Promise<FeedRead> {
    const since = from.valueOf();
    const snapshot = await this.snapshot(internalId);
    const age = () => {
      const at = this.fetchedAt(snapshot, since);
      return at === null ? Infinity : Date.now() - at;
    };
    const answer = (refreshing: boolean, failed = false): FeedRead => ({
      posts: snapshot.posts.filter((p) => postedAt(p) >= since),
      at: this.fetchedAt(snapshot, since)!,
      refreshing,
      failed,
    });

    if (!fresh && age() < FEED_TTL) {
      return answer(stale && !!this._running.get(internalId)?.forced);
    }
    if (!stale) {
      // a fresh read must see what went out until now, so it joins nothing
      await this.refresh(internalId, since, FeedPriority.WAITING, fresh, !fresh)
        .done;
      return answer(false);
    }

    const failure = this._failures.get(internalId);
    const paused =
      !fresh && failure && Date.now() - failure.at < RETRY_AFTER
        ? failure.error
        : null;
    if (age() < (failure ? MAX_FAILED_AGE : Infinity)) {
      if (!paused) {
        this.refresh(internalId, since, FeedPriority.REFRESH, fresh);
      }
      return answer(!paused, !!failure);
    }
    if (paused) {
      throw paused;
    }
    const { done } = this.refresh(
      internalId,
      since,
      FeedPriority.WAITING,
      fresh
    );
    await (maxWait === undefined ? done : this.within(done, maxWait));
    return answer(false);
  }

  /** forgets a channel whose posts changed in the database */
  forget(internalId: string) {
    const running = this._running.get(internalId);
    if (running) running.dropped = true;
    this._running.delete(internalId);
    this._snapshots.delete(internalId);
  }

  /** fetches the range in the background unless it is younger than `maxAge` */
  async warm(internalId: string, from: dayjs.Dayjs, maxAge: number) {
    const since = from.valueOf();
    const at = this.fetchedAt(await this.snapshot(internalId), since);
    if (at === null || Date.now() - at >= maxAge) {
      await this.refresh(internalId, since, FeedPriority.WARM).done;
    }
  }

  private fetchedAt({ coverage }: FeedSnapshot, since: number) {
    return coverage.find((c) => c.since <= since)?.at ?? null;
  }

  private snapshot(internalId: string) {
    const known = this._snapshots.get(internalId);
    if (known) return known;
    const loaded: Promise<FeedSnapshot> = this._source
      .load(internalId)
      .catch((err) => {
        this._logger.warn(`Feed of ${internalId} not loaded: ${err}`);
        return null;
      })
      .then((stored) => stored || { posts: [], coverage: [] });
    this._snapshots.set(internalId, loaded);
    return loaded;
  }

  private refresh(
    internalId: string,
    since: number,
    priority: FeedPriority,
    forced = false,
    join = true
  ): Refresh {
    const running = this._running.get(internalId);
    if (join && running && running.since <= since) {
      running.priority = Math.min(running.priority, priority);
      running.forced ||= forced;
      return running;
    }
    const refresh: Refresh = {
      since,
      at: Date.now(),
      priority,
      forced,
      dropped: false,
      done: Promise.resolve(),
    };
    this._running.set(internalId, refresh);
    refresh.done = this.run(internalId, refresh).finally(() => {
      if (this._running.get(internalId) === refresh) {
        this._running.delete(internalId);
      }
    });
    refresh.done.catch((err) =>
      this._logger.warn(`Feed of ${internalId} not refreshed: ${err}`)
    );
    return refresh;
  }

  private async run(internalId: string, refresh: Refresh) {
    try {
      const posts = await this._source.fetch(
        internalId,
        refresh.since,
        (page) => this.slot(refresh, page)
      );
      if (refresh.dropped) return;
      const snapshot = await this.snapshot(internalId);
      this._failures.delete(internalId);
      if (this.merge(snapshot, refresh, posts)) {
        this._source
          .save(internalId, snapshot)
          .catch((err) =>
            this._logger.warn(`Feed of ${internalId} not saved: ${err}`)
          );
      }
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this._failures.set(internalId, { at: Date.now(), error });
      throw error;
    }
  }

  // The fetched posts replace the stored ones of their range, except where a
  // refresh that started later was faster. In place, so two refreshes of a
  // channel that end together both count.
  private merge(
    snapshot: FeedSnapshot,
    { since, at }: Refresh,
    posts: PfmFeedPost[]
  ) {
    const newer = snapshot.coverage.filter((c) => c.at > at);
    if (newer.some((c) => c.since <= since)) {
      return false;
    }
    const older = snapshot.coverage.filter(
      (c) => c.at <= at && c.since < since && at - c.at < KEEP_RANGE
    );
    const until = Math.min(...newer.map((c) => c.since));
    const from = Math.min(since, ...older.map((c) => c.since));
    snapshot.coverage = [...newer, { since, at }, ...older];
    snapshot.posts = [
      ...snapshot.posts.filter((p) => postedAt(p) >= until),
      ...posts.filter((p) => postedAt(p) < until),
      ...snapshot.posts.filter(
        (p) => postedAt(p) < since && postedAt(p) >= from
      ),
    ];
    return true;
  }

  // one of the page slots; whoever waits with the lowest priority is next
  private async slot<T>(refresh: Refresh, page: () => Promise<T>): Promise<T> {
    if (this._pages < PAGE_CONCURRENCY) {
      this._pages++;
    } else {
      await new Promise<void>((start) => this._queue.push({ refresh, start }));
    }
    try {
      return await page();
    } finally {
      const next = this._queue.reduce(
        (best, entry, i) =>
          best < 0 ||
          entry.refresh.priority < this._queue[best].refresh.priority
            ? i
            : best,
        -1
      );
      if (next < 0) this._pages--;
      else this._queue.splice(next, 1)[0].start();
    }
  }

  private async within(done: Promise<void>, ms: number) {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new FeedPending()), ms);
    });
    try {
      await Promise.race([done, late]);
    } finally {
      clearTimeout(timer);
    }
  }
}

/** how current the numbers made of these feeds are, for the page showing them */
export function feedState(feeds: (FeedRead | Error | null)[]): FeedState {
  const reads = feeds.filter(
    (f): f is FeedRead => !!f && !(f instanceof Error)
  );
  const current = reads.filter((f) => !f.failed);
  return {
    // the oldest one; a feed that cannot be refreshed is counted below
    fetchedAt: current.length
      ? new Date(Math.min(...current.map((f) => f.at))).toISOString()
      : null,
    refreshing:
      reads.some((f) => f.refreshing) ||
      feeds.some((f) => f instanceof FeedPending),
    refreshFailed: reads.length - current.length,
  };
}
