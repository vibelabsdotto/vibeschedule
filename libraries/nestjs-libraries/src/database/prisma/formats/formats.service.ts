import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  FormatLifecycle,
  FormatLogKind,
  FormatStatus,
  Prisma,
  State,
} from '@prisma/client';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { get } from 'lodash';
import {
  FormatFields,
  FormatRow,
  FormatsRepository,
} from '@vibeschedule/nestjs-libraries/database/prisma/formats/formats.repository';
import {
  FEED_MAX_WAIT,
  IntegrationService,
} from '@vibeschedule/nestjs-libraries/database/prisma/integrations/integration.service';
import { feedState } from '@vibeschedule/nestjs-libraries/database/prisma/integrations/feed.cache';
import {
  FeedPostFormatDto,
  FormatAssetDto,
  FormatDto,
  FormatLogDto,
  FormatReferencePostDto,
  IntegrationFormatDto,
  UpdateFormatDto,
} from '@vibeschedule/nestjs-libraries/dtos/formats/format.dto';
import {
  getPfmPlatform,
  PfmPlatform,
} from '@vibeschedule/nestjs-libraries/integrations/pfm.platforms';
import { PfmFeedPost } from '@vibeschedule/nestjs-libraries/integrations/pfm.client';
import { mapLimit } from '@vibeschedule/nestjs-libraries/integrations/analytics.compute';
import { ChannelFilter } from '@vibeschedule/nestjs-libraries/database/prisma/integrations/channel.filter';
import {
  computeFormatSummary,
  FormatSummaryStats,
  hitThresholdOf,
  normalizeFormatLanguage,
  normalizeFormatResources,
  normalizeFormatSpec,
  PostMetricValues,
} from '@vibeschedule/helpers/formats/format.metrics';
import { feedPostKey } from '@vibeschedule/helpers/formats/feed.post.ref';
import {
  FeedMediaKind,
  feedMediaKind,
  filesKind,
  postImageUrls,
} from '@vibeschedule/helpers/posts/post.media';

dayjs.extend(utc);

export interface FormatStats {
  published: number;
  scheduled: number;
  lastPostAt: string | null;
  nextPostAt: string | null;
  /** null when the platform reports no such metric or the feed failed */
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  medianViews: number | null;
  hitCount: number;
  /** percent of the published posts with views that reached the threshold */
  hitRate: number | null;
}

export interface FormatPostMedia {
  files: string[];
  cover: string | null;
  kind: FeedMediaKind | null;
}

/** a post of a format in the detail view, published or still to come */
export interface FormatDetailPost {
  integrationId: string;
  /** the vibeschedule post, null for a post published by hand */
  postId: string | null;
  platformPostId: string | null;
  state: 'PUBLISHED' | 'SCHEDULED';
  manual: boolean;
  url: string | null;
  /** caption from the feed */
  caption: string | null;
  /** HTML of the vibeschedule post */
  content: string | null;
  /** when it was published, or is due */
  date: string | null;
  metrics: PostMetricValues;
  media: FormatPostMedia;
  reference: { id: string; note: string | null } | null;
}

const FEED_CONCURRENCY = 3;

const METRIC_LABELS: Record<keyof PostMetricValues, string[]> = {
  views: ['Aufrufe', 'Impressionen'],
  likes: ['Likes', 'Reaktionen'],
  comments: ['Kommentare'],
  shares: ['Geteilt'],
  saves: ['Favoriten', 'Gespeichert'],
};
const METRIC_KEYS = Object.keys(METRIC_LABELS) as (keyof PostMetricValues)[];

type MetricPaths = Record<keyof PostMetricValues, string | undefined>;

const metricPath = (platform: PfmPlatform | undefined, labels: string[]) =>
  labels
    .map((label) => platform?.metrics.find((m) => m.label === label)?.path)
    .find(Boolean);

const metricPaths = (platform: PfmPlatform | undefined) =>
  Object.fromEntries(
    METRIC_KEYS.map((key) => [key, metricPath(platform, METRIC_LABELS[key])])
  ) as MetricPaths;

const NO_METRICS: PostMetricValues = {
  views: null,
  likes: null,
  comments: null,
  shares: null,
  saves: null,
};

// what the platform reports counts 0 when the feed post lacks it, what it
// does not report stays null
const feedMetrics = (
  item: PfmFeedPost | undefined,
  paths: MetricPaths
): PostMetricValues =>
  item
    ? (Object.fromEntries(
        METRIC_KEYS.map((key) => [
          key,
          paths[key] ? Number(get(item.metrics, paths[key]!)) || 0 : null,
        ])
      ) as unknown as PostMetricValues)
    : NO_METRICS;

const emptyStats = (): FormatStats => ({
  published: 0,
  scheduled: 0,
  lastPostAt: null,
  nextPostAt: null,
  ...NO_METRICS,
  medianViews: null,
  hitCount: 0,
  hitRate: null,
});

const later = (a: string | null, b: Date) =>
  !a || dayjs(b).isAfter(a) ? b.toISOString() : a;
const earlier = (a: string | null, b: Date) =>
  !a || dayjs(b).isBefore(a) ? b.toISOString() : a;

const thumbnailOf = (item: PfmFeedPost | undefined) =>
  item?.media?.find((m) => m.thumbnail_url)?.thumbnail_url || null;

const channelName = (channel: { customName: string | null; name: string }) =>
  channel.customName || channel.name;

const liveApp = (
  app: { id: string; name: string; deletedAt: Date | null } | null
) => (app && !app.deletedAt ? { id: app.id, name: app.name } : null);

const jsonOrNull = <T>(value: T | null) =>
  value === null ? Prisma.DbNull : (value as Prisma.InputJsonValue);

// the list shape: whether there is a playbook, not the text itself
const toListItem = ({ playbook, app, ...format }: FormatRow) => ({
  ...format,
  app: liveApp(app),
  hasPlaybook: !!playbook?.trim(),
});

export type FormatListItem = ReturnType<typeof toListItem>;

@Injectable()
export class FormatsService {
  private _logger = new Logger(FormatsService.name);

  constructor(
    private _formatsRepository: FormatsRepository,
    private _integrationService: IntegrationService
  ) {}

  async list(orgId: string) {
    return (await this._formatsRepository.list(orgId)).map(toListItem);
  }

  async create(orgId: string, body: FormatDto) {
    const name = this.name(body.name);
    if (await this._formatsRepository.getByName(orgId, name)) {
      throw new BadRequestException('Dieses Format gibt es schon');
    }
    const fields = await this.fields(orgId, body);
    return toListItem(
      await this._formatsRepository.create(orgId, {
        ...fields,
        name,
        description: body.description?.trim() || null,
        playbookUpdatedAt: fields.playbook ? new Date() : null,
      })
    );
  }

  async update(
    orgId: string,
    id: string,
    body: UpdateFormatDto,
    userId: string | null = null
  ) {
    const current = await this.getOrThrow(orgId, id);
    const data = await this.fields(orgId, body);
    if (body.name !== undefined) {
      data.name = this.name(body.name);
      const exists = await this._formatsRepository.getByName(orgId, data.name);
      if (exists && exists.id !== id) {
        throw new BadRequestException('Dieses Format gibt es schon');
      }
    }
    // a reason only belongs to a retired format
    if (
      body.lifecycle &&
      body.lifecycle !== FormatLifecycle.RETIRED &&
      body.retiredReason === undefined
    ) {
      data.retiredReason = null;
    }
    const playbookChanged =
      body.playbook !== undefined &&
      data.playbook !== (current.playbook?.trim() || null);
    if (playbookChanged) {
      data.playbookUpdatedAt = new Date();
    }

    // the first playbook is no rule change, unless somebody says why
    const changeNote = body.changeNote?.trim();
    const log =
      playbookChanged && (current.playbook?.trim() || changeNote)
        ? {
            orgId,
            formatId: id,
            kind: FormatLogKind.RULE_CHANGE,
            body: changeNote || 'Playbook aktualisiert',
            authorId: userId ?? null,
          }
        : null;
    return toListItem(await this._formatsRepository.update(id, data, log));
  }

  async remove(orgId: string, id: string) {
    await this.getOrThrow(orgId, id);
    return this._formatsRepository.softDelete(id);
  }

  async assign(
    orgId: string,
    formatId: string,
    integrationId: string,
    body: IntegrationFormatDto
  ) {
    await this.getOrThrow(orgId, formatId);
    if (
      !(await this._formatsRepository.integrationExists(orgId, integrationId))
    ) {
      throw new NotFoundException('Kanal nicht gefunden');
    }
    const current = await this._formatsRepository.assignment(
      formatId,
      integrationId
    );
    return this._formatsRepository.upsertAssignment(formatId, integrationId, {
      status: body.status ?? current?.status ?? FormatStatus.ACTIVE,
      note:
        body.note !== undefined
          ? body.note?.trim() || null
          : current?.note ?? null,
      position:
        body.position ??
        current?.position ??
        (await this._formatsRepository.nextPosition(integrationId)),
    });
  }

  async unassign(orgId: string, formatId: string, integrationId: string) {
    await this.getOrThrow(orgId, formatId);
    await this._formatsRepository.removeAssignment(formatId, integrationId);
    return { ok: true };
  }

  // Gives a published post the format it belongs to. A post made in
  // vibeschedule keeps it on the post itself; a post published by hand only
  // exists in the PfM feed and gets a FeedPostFormat row instead.
  async setFeedPostFormat(
    orgId: string,
    integrationId: string,
    body: FeedPostFormatDto
  ) {
    const channel = await this._formatsRepository.channel(orgId, integrationId);
    if (!channel) {
      throw new NotFoundException('Kanal nicht gefunden');
    }
    const formatId = body.formatId || null;
    const format = formatId
      ? await this._formatsRepository.get(orgId, formatId)
      : null;
    if (formatId && !format) {
      throw new NotFoundException('Format nicht gefunden');
    }
    const item = await this._integrationService.findPublished(
      channel.internalId,
      body.post
    );
    const platformPostId = item.platform_post_id!;
    const own = await this._formatsRepository.ownPost(
      orgId,
      channel.id,
      platformPostId,
      item.social_post_id || null
    );
    if (own) {
      await this._formatsRepository.setPostFormat(own.id, formatId);
      // the post carries it now, a row from before would count twice
      await this._formatsRepository.removeFeedFormat(
        channel.id,
        platformPostId
      );
    } else if (formatId) {
      await this._formatsRepository.upsertFeedFormat(
        channel.id,
        platformPostId,
        formatId
      );
    } else {
      await this._formatsRepository.removeFeedFormat(
        channel.id,
        platformPostId
      );
    }
    return {
      integrationId: channel.id,
      platformPostId,
      url: item.platform_url || null,
      postedAt: item.posted_at || null,
      formatId,
      postId: own?.id || null,
    };
  }

  // Per channel: its formats with the posts of the range and, for published
  // posts, the metrics from the PfM feed; per format the same summed up over
  // all channels of the filter
  // `stale` answers with the stored feeds and refreshes them behind that
  async overview(
    orgId: string,
    filter: ChannelFilter,
    days: number,
    stale = false
  ) {
    const since = this.since(days);
    const channels = await this._formatsRepository.channelsWithFormats(
      orgId,
      filter
    );
    const channelIds = channels.map((c) => c.id);
    const [posts, feedFormats, specs] = await Promise.all([
      this._formatsRepository.postsSince(orgId, channelIds, since.toDate()),
      this._formatsRepository.feedFormats(channelIds),
      this._formatsRepository.specs(orgId),
    ]);
    const thresholds = new Map(
      specs.map((f) => [
        f.id,
        hitThresholdOf(normalizeFormatSpec(f.spec)?.hitThreshold),
      ])
    );
    const { feeds, feedErrors, state } = await this.loadFeeds(
      channels,
      since,
      stale
    );

    // per format over all channels, for formatSummaries
    const totals = new Map<
      string,
      { metrics: PostMetricValues[]; scheduled: number; channels: number }
    >();

    const result = channels.map((channel, index) => {
      const platform = getPfmPlatform(channel.providerIdentifier);
      const paths = metricPaths(platform);
      const feed = feeds[index];
      const own = posts.filter((p) => p.integrationId === channel.id);
      const { byPlatformId, byPfmId } = feedIndex(feed);

      const linked = new Set<PfmFeedPost>();
      const stats = new Map<string, FormatStats>();
      const metrics = new Map<string, PostMetricValues[]>();
      const entryOf = (formatId: string) => {
        const entry = stats.get(formatId) || emptyStats();
        stats.set(formatId, entry);
        return entry;
      };
      const addPublished = (
        formatId: string,
        item: PfmFeedPost | undefined
      ) => {
        const entry = entryOf(formatId);
        entry.published++;
        const values = feed && item ? feedMetrics(item, paths) : NO_METRICS;
        metrics.set(formatId, [...(metrics.get(formatId) || []), values]);
        for (const key of METRIC_KEYS) {
          if (values[key] !== null) {
            entry[key] = (entry[key] || 0) + values[key]!;
          }
        }
        return entry;
      };

      const extraFormats = new Map<
        string,
        { id: string; name: string; description: string | null }
      >();
      for (const post of own) {
        const key = post.formatId || '';
        if (
          post.format &&
          !channel.formats.some((f) => f.format.id === post.format!.id)
        ) {
          extraFormats.set(post.format.id, post.format);
        }
        if (post.state === State.QUEUE) {
          const entry = entryOf(key);
          entry.scheduled++;
          entry.nextPostAt = earlier(entry.nextPostAt, post.publishDate);
          continue;
        }
        const item =
          (post.releaseId && byPlatformId.get(post.releaseId)) ||
          (post.pfmPostId && byPfmId.get(post.pfmPostId)) ||
          undefined;
        if (item && post.formatId) {
          linked.add(item);
        }
        const entry = addPublished(key, item);
        entry.lastPostAt = later(entry.lastPostAt, post.publishDate);
      }

      // posts published by hand that were given a format afterwards
      const byFeedId = new Map(
        feedFormats
          .filter((f) => f.integrationId === channel.id)
          .map((f) => [f.platformPostId, f.format])
      );
      for (const item of feed || []) {
        if (linked.has(item) || !item.platform_post_id) continue;
        const format = byFeedId.get(item.platform_post_id);
        if (!format) continue;
        linked.add(item);
        if (!channel.formats.some((f) => f.format.id === format.id)) {
          extraFormats.set(format.id, format);
        }
        const entry = addPublished(format.id, item);
        if (item.posted_at) {
          entry.lastPostAt = later(entry.lastPostAt, new Date(item.posted_at));
        }
      }

      const statsOf = (formatId: string): FormatStats => {
        const entry = stats.get(formatId) || emptyStats();
        const summary = computeFormatSummary(metrics.get(formatId) || [], {
          hitThreshold: thresholds.get(formatId),
        });
        const total = totals.get(formatId) || {
          metrics: [],
          scheduled: 0,
          channels: 0,
        };
        totals.set(formatId, {
          metrics: [...total.metrics, ...(metrics.get(formatId) || [])],
          scheduled: total.scheduled + entry.scheduled,
          channels: total.channels + 1,
        });
        return {
          ...entry,
          // a feed that loaded but holds none of the posts still means 0
          ...(feed
            ? (Object.fromEntries(
                METRIC_KEYS.map((key) => [
                  key,
                  paths[key] ? entry[key] ?? 0 : null,
                ])
              ) as unknown as PostMetricValues)
            : {}),
          medianViews: summary.medianViews,
          hitCount: summary.hitCount,
          hitRate: summary.hitRate,
        };
      };

      const unlinked = (feed || []).filter((item) => !linked.has(item));
      const sum = (items: PfmFeedPost[], path: string | undefined) =>
        path
          ? items.reduce(
              (total, item) => total + (Number(get(item.metrics, path)) || 0),
              0
            )
          : null;

      return {
        id: channel.id,
        name: channelName(channel),
        picture: channel.picture,
        handle: channel.handle,
        profile: channel.profile,
        identifier: channel.providerIdentifier,
        platform: platform?.name || channel.providerIdentifier,
        disabled: channel.disabled,
        app: liveApp(channel.app),
        formats: [
          ...channel.formats.map((assignment) => ({
            formatId: assignment.format.id,
            name: assignment.format.name,
            description: assignment.format.description,
            assigned: true,
            status: assignment.status,
            note: assignment.note,
            position: assignment.position,
            stats: statsOf(assignment.format.id),
          })),
          // posted with a format that is not (or no longer) assigned here
          ...[...extraFormats.values()].map((format) => ({
            formatId: format.id,
            name: format.name,
            description: format.description,
            assigned: false,
            status: null,
            note: null,
            position: null,
            stats: statsOf(format.id),
          })),
        ],
        // everything the channel published in the range, from the PfM feed;
        // null when the feed could not be loaded
        feed: feed
          ? {
              posts: feed.length,
              views: sum(feed, paths.views),
              likes: sum(feed, paths.likes),
              withoutFormat: {
                posts: unlinked.length,
                views: sum(unlinked, paths.views),
                likes: sum(unlinked, paths.likes),
              },
            }
          : null,
        feedError: feedErrors.get(channel.id) || null,
      };
    });

    const formatSummaries: Record<string, FormatSummaryStats> = {};
    for (const [formatId, total] of totals) {
      formatSummaries[formatId] = computeFormatSummary(total.metrics, {
        hitThreshold: thresholds.get(formatId),
        scheduled: total.scheduled,
        channelCount: total.channels,
      });
    }

    return {
      days,
      since: since.toISOString(),
      channels: result,
      formatSummaries,
      ...state,
    };
  }

  // Everything about one format: its playbook and what belongs to it, and
  // its posts of the range on every channel it runs or ran on, with metrics
  // and media, matched like the overview does
  async detail(
    orgId: string,
    id: string,
    query: { days?: number; hitThreshold?: number } = {},
    stale = false
  ) {
    const format = await this._formatsRepository.detail(orgId, id);
    if (!format) {
      throw new NotFoundException('Format nicht gefunden');
    }
    const days = query.days || 30;
    const since = this.since(days);
    const spec = normalizeFormatSpec(format.spec);
    const hitThreshold = hitThresholdOf(
      query.hitThreshold ?? spec?.hitThreshold
    );

    const channels = await this._formatsRepository.formatChannels(orgId, id);
    const channelIds = channels.map((c) => c.id);
    const [posts, feedFormats] = await Promise.all([
      this._formatsRepository.postsWithMedia(orgId, channelIds, since.toDate()),
      this._formatsRepository.feedFormats(channelIds),
    ]);
    const { feeds, feedErrors, state } = await this.loadFeeds(
      channels,
      since,
      stale
    );

    const references = new Map(
      format.referencePosts.map((ref) => [
        `${ref.integrationId}:${ref.platformPostId}`,
        { id: ref.id, note: ref.note },
      ])
    );

    const published: FormatDetailPost[] = [];
    const upcoming: FormatDetailPost[] = [];
    const integrations = await mapLimit(
      channels,
      FEED_CONCURRENCY,
      async (channel) => {
        const index = channels.indexOf(channel);
        const feed = feeds[index];
        const platform = getPfmPlatform(channel.providerIdentifier);
        const paths = metricPaths(platform);
        const { byPlatformId, byPfmId } = feedIndex(feed);
        const own = posts.filter((p) => p.integrationId === channel.id);

        const linked = new Set<PfmFeedPost>();
        const found: { post?: (typeof own)[number]; item?: PfmFeedPost }[] = [];
        const scheduled: (typeof own)[number][] = [];
        for (const post of own) {
          if (post.state === State.QUEUE) {
            if (post.formatId === id) scheduled.push(post);
            continue;
          }
          const item =
            (post.releaseId && byPlatformId.get(post.releaseId)) ||
            (post.pfmPostId && byPfmId.get(post.pfmPostId)) ||
            undefined;
          if (item && post.formatId) linked.add(item);
          if (post.formatId === id) found.push({ post, item });
        }
        const handFormatted = new Set(
          feedFormats
            .filter((f) => f.integrationId === channel.id && f.format.id === id)
            .map((f) => f.platformPostId)
        );
        for (const item of feed || []) {
          if (linked.has(item) || !item.platform_post_id) continue;
          if (!handFormatted.has(item.platform_post_id)) continue;
          linked.add(item);
          found.push({ item });
        }

        const platformIds = found.flatMap(
          ({ post, item }) => item?.platform_post_id || post?.releaseId || []
        );
        const archived = new Map(
          (
            await this._formatsRepository.feedMedia(channel.id, platformIds)
          ).map((row) => [row.platformPostId, row])
        );
        const mediaOf = (
          image: string | null | undefined,
          platformPostId: string | null,
          item?: PfmFeedPost
        ): FormatPostMedia => {
          const row = platformPostId ? archived.get(platformPostId) : undefined;
          const thumbnail = thumbnailOf(item);
          const files = row?.files.length ? row.files : postImageUrls(image);
          return {
            files,
            cover: row?.cover || thumbnail,
            kind:
              row?.kind ||
              feedMediaKind(channel.providerIdentifier, thumbnail) ||
              filesKind(files),
          };
        };

        const channelPosts = found.map(({ post, item }): FormatDetailPost => {
          const platformPostId =
            item?.platform_post_id || post?.releaseId || null;
          return {
            integrationId: channel.id,
            postId: post?.id || null,
            platformPostId,
            state: 'PUBLISHED',
            manual: post?.manual || false,
            url: item?.platform_url || post?.releaseURL || null,
            caption: item?.caption || null,
            content: post?.content || null,
            date: item?.posted_at || post?.publishDate.toISOString() || null,
            metrics: feed && item ? feedMetrics(item, paths) : NO_METRICS,
            media: mediaOf(post?.image, platformPostId, item),
            reference:
              (platformPostId &&
                references.get(`${channel.id}:${platformPostId}`)) ||
              null,
          };
        });
        const channelUpcoming = scheduled.map(
          (post): FormatDetailPost => ({
            integrationId: channel.id,
            postId: post.id,
            platformPostId: null,
            state: 'SCHEDULED',
            manual: post.manual,
            url: null,
            caption: null,
            content: post.content,
            date: post.publishDate.toISOString(),
            metrics: NO_METRICS,
            media: mediaOf(post.image, null),
            reference: null,
          })
        );
        published.push(...channelPosts);
        upcoming.push(...channelUpcoming);

        const assignment = format.integrations.find(
          (a) => a.integrationId === channel.id
        );
        const active =
          !!assignment || channelPosts.length + channelUpcoming.length > 0;
        return {
          integrationId: channel.id,
          name: channelName(channel),
          picture: channel.picture,
          handle: channel.handle,
          profile: channel.profile,
          identifier: channel.providerIdentifier,
          platform: platform?.name || channel.providerIdentifier,
          disabled: channel.disabled,
          app: liveApp(channel.app),
          assigned: !!assignment,
          status: assignment?.status ?? null,
          note: assignment?.note ?? null,
          position: assignment?.position ?? null,
          stats: computeFormatSummary(
            channelPosts.map((p) => p.metrics),
            {
              hitThreshold,
              scheduled: channelUpcoming.length,
              channelCount: active ? 1 : 0,
            }
          ),
          feedError: feedErrors.get(channel.id) || null,
        };
      }
    );

    const byDate = (a: FormatDetailPost, b: FormatDetailPost) =>
      (a.date || '').localeCompare(b.date || '');
    published.sort((a, b) => byDate(b, a));
    upcoming.sort(byDate);

    const { referencePosts, playbook, app, ...rest } = format;
    return {
      ...rest,
      app: liveApp(app),
      playbook,
      hasPlaybook: !!playbook?.trim(),
      days,
      since: since.toISOString(),
      hitThreshold,
      ...state,
      summary: computeFormatSummary(
        published.map((p) => p.metrics),
        {
          hitThreshold,
          scheduled: upcoming.length,
          channelCount: integrations.filter((c) => c.stats.channelCount > 0)
            .length,
        }
      ),
      integrations,
      posts: published,
      upcoming,
      // pinned examples; `post` only when it was published in the range
      referencePosts: referencePosts.map((ref) => ({
        ...ref,
        post:
          published.find(
            (p) =>
              p.integrationId === ref.integrationId &&
              p.platformPostId === ref.platformPostId
          ) || null,
      })),
    };
  }

  async addLog(
    orgId: string,
    formatId: string,
    body: FormatLogDto,
    authorId: string | null
  ) {
    await this.getOrThrow(orgId, formatId);
    const text = body.body.trim();
    if (!text) {
      throw new BadRequestException('Der Eintrag ist leer');
    }
    return this._formatsRepository.createLog({
      orgId,
      formatId,
      kind: body.kind ?? FormatLogKind.LEARNING,
      body: text,
      postUrl: body.postUrl?.trim() || null,
      authorId,
    });
  }

  async removeLog(orgId: string, formatId: string, logId: string) {
    const { count } = await this._formatsRepository.deleteLog(
      orgId,
      formatId,
      logId
    );
    if (!count) {
      throw new NotFoundException('Eintrag nicht gefunden');
    }
    return { ok: true };
  }

  async addAsset(orgId: string, formatId: string, body: FormatAssetDto) {
    await this.getOrThrow(orgId, formatId);
    const label = body.label.trim();
    const path = body.path.trim();
    if (!label || !path) {
      throw new BadRequestException('Name und Pfad fehlen');
    }
    return this._formatsRepository.createAsset({
      orgId,
      formatId,
      label,
      path,
      kind: body.kind?.trim() || null,
      position:
        body.position ??
        (await this._formatsRepository.nextAssetPosition(formatId)),
    });
  }

  async removeAsset(orgId: string, formatId: string, assetId: string) {
    const { count } = await this._formatsRepository.deleteAsset(
      orgId,
      formatId,
      assetId
    );
    if (!count) {
      throw new NotFoundException('Datei nicht gefunden');
    }
    return { ok: true };
  }

  // Pins a published post as an example of the format: by link (looked up
  // in the channel's feed) or by its platform post id
  async setReference(
    orgId: string,
    formatId: string,
    body: FormatReferencePostDto
  ) {
    await this.getOrThrow(orgId, formatId);
    const channel = await this._formatsRepository.channel(
      orgId,
      body.integrationId
    );
    if (!channel) {
      throw new NotFoundException('Kanal nicht gefunden');
    }
    return this._formatsRepository.upsertReference(
      orgId,
      formatId,
      channel.id,
      await this.platformPostId(channel.internalId, body.post),
      body.note?.trim() || null
    );
  }

  async removeReference(orgId: string, formatId: string, refId: string) {
    const { count } = await this._formatsRepository.deleteReference(
      orgId,
      formatId,
      refId
    );
    if (!count) {
      throw new NotFoundException('Referenz nicht gefunden');
    }
    return { ok: true };
  }

  // Merges `sourceFormatId` into `formatId`: posts, formats of hand-made
  // posts, inspiration, channels, log, assets and references move over, the
  // source is deleted
  async merge(
    orgId: string,
    formatId: string,
    sourceFormatId: string,
    authorId: string | null
  ) {
    if (formatId === sourceFormatId) {
      throw new BadRequestException(
        'Ein Format kann nicht mit sich selbst zusammengeführt werden'
      );
    }
    await this.getOrThrow(orgId, formatId);
    const source = await this.getOrThrow(orgId, sourceFormatId);
    const moved = await this._formatsRepository.merge(
      orgId,
      formatId,
      { id: source.id, name: source.name },
      authorId
    );
    return { id: formatId, sourceFormatId, moved };
  }

  private async platformPostId(internalId: string, ref: string) {
    const value = ref.trim();
    if (!/^https?:\/\//i.test(value) && !value.includes('/')) {
      return value;
    }
    const item = await this._integrationService
      .findPublished(internalId, value)
      .catch((err) => {
        if (err instanceof NotFoundException) return null;
        throw err;
      });
    if (item?.platform_post_id) {
      return item.platform_post_id;
    }
    // older than the feed lookup reaches, or a channel without a feed
    const key = feedPostKey(value);
    if (key !== value) {
      return key;
    }
    throw new NotFoundException(
      'Post nicht im Feed dieses Kanals gefunden (Link oder ID prüfen)'
    );
  }

  // the fields of create and update that were sent, normalized
  private async fields(
    orgId: string,
    body: FormatDto | UpdateFormatDto
  ): Promise<FormatFields & { name?: string; playbook?: string | null }> {
    const data: FormatFields & { name?: string; playbook?: string | null } = {};
    if (body.description !== undefined) {
      data.description = body.description?.trim() || null;
    }
    if (body.appId !== undefined) {
      const appId = body.appId || null;
      if (appId && !(await this._formatsRepository.appExists(orgId, appId))) {
        throw new NotFoundException('App nicht gefunden');
      }
      data.appId = appId;
    }
    if (body.kind !== undefined) data.kind = body.kind ?? null;
    if (body.language !== undefined) {
      data.language = normalizeFormatLanguage(body.language);
    }
    if (body.lifecycle !== undefined) data.lifecycle = body.lifecycle;
    if (body.retiredReason !== undefined) {
      data.retiredReason = body.retiredReason?.trim() || null;
    }
    if (body.playbook !== undefined) {
      data.playbook = body.playbook?.trim() || null;
    }
    if (body.spec !== undefined) {
      data.spec = jsonOrNull(normalizeFormatSpec(body.spec));
    }
    if (body.resources !== undefined) {
      data.resources = jsonOrNull(normalizeFormatResources(body.resources));
    }
    return data;
  }

  private name(value: string) {
    const name = value.trim();
    if (!name) {
      throw new BadRequestException('Der Name fehlt');
    }
    return name;
  }

  private since(days: number) {
    return dayjs
      .utc()
      .subtract(days - 1, 'day')
      .startOf('day');
  }

  // the feeds of the range; null for a disabled channel or a feed that failed
  private async loadFeeds(
    channels: { id: string; internalId: string; disabled: boolean }[],
    since: dayjs.Dayjs,
    stale: boolean
  ) {
    const feedErrors = new Map<string, string>();
    const reads = await Promise.all(
      channels.map((channel) =>
        channel.disabled
          ? null
          : this._integrationService
              .readFeed(channel.internalId, since, {
                stale,
                maxWait: FEED_MAX_WAIT,
              })
              .catch((err: Error) => {
                this._logger.warn(
                  `feed of ${channel.internalId} failed: ${err.message}`
                );
                feedErrors.set(channel.id, err.message);
                return err;
              })
      )
    );
    return {
      feeds: reads.map((read) =>
        read && !(read instanceof Error) ? read.posts : null
      ),
      feedErrors,
      state: feedState(reads),
    };
  }

  private async getOrThrow(orgId: string, id: string) {
    const format = await this._formatsRepository.get(orgId, id);
    if (!format) {
      throw new NotFoundException('Format nicht gefunden');
    }
    return format;
  }
}

const feedIndex = (feed: PfmFeedPost[] | null) => {
  const byPlatformId = new Map<string, PfmFeedPost>();
  const byPfmId = new Map<string, PfmFeedPost>();
  for (const item of feed || []) {
    if (item.platform_post_id) byPlatformId.set(item.platform_post_id, item);
    if (item.social_post_id) byPfmId.set(item.social_post_id, item);
  }
  return { byPlatformId, byPfmId };
};
