import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import {
  isStableAvatar,
  stableAvatarUrl,
} from '@vibeschedule/nestjs-libraries/upload/avatar.mirror';
import {
  IntegrationRepository,
  toTeamUsers,
} from '@vibeschedule/nestjs-libraries/database/prisma/integrations/integration.repository';
import {
  connectAccount,
  connectExternalId,
  connectOwner,
} from '@vibeschedule/helpers/channels/connect.owner';
import {
  isOfflineChannel,
  isPendingChannel,
  notAtPfm,
  pendingInternalId,
} from '@vibeschedule/helpers/channels/pending.channel';
import {
  channelUrl,
  handleFromFeed,
  normalizeHandle,
} from '@vibeschedule/helpers/channels/channel.handle';
import { ChannelFilter } from '@vibeschedule/nestjs-libraries/database/prisma/integrations/channel.filter';
import {
  FeedMediaService,
  MediaUpload,
} from '@vibeschedule/nestjs-libraries/database/prisma/integrations/feed.media.service';
import { findFeedPost } from '@vibeschedule/helpers/formats/feed.post.ref';
import { IntegrationTimeDto } from '@vibeschedule/nestjs-libraries/dtos/integrations/integration.time.dto';
import {
  PfmClient,
  PfmFeedPost,
  PfmFeedQuery,
  PfmList,
} from '@vibeschedule/nestjs-libraries/integrations/pfm.client';
import {
  offlineFeedPost,
  OfflineMetrics,
} from '@vibeschedule/nestjs-libraries/integrations/offline.feed';
import {
  AnalyticsData,
  getPfmPlatform,
  PfmPlatform,
  pfmPlatforms,
} from '@vibeschedule/nestjs-libraries/integrations/pfm.platforms';
import {
  targetConstructorToSchema,
  validationMetadatasToSchemas,
} from 'class-validator-jsonschema';
import { ValidationTypes } from 'class-validator';
import { ClassConstructor } from 'class-transformer';
// @ts-ignore no types for the cjs entry
import { defaultMetadataStorage } from 'class-transformer/cjs/storage';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { get, uniq } from 'lodash';
import {
  analyticsRange,
  AnalyticsRange,
  dailySeries,
  metricDefs,
  metricValues,
  engagementRate,
  periodChange,
  periodTotals,
  postDay,
} from '@vibeschedule/nestjs-libraries/integrations/analytics.compute';
import {
  FeedCache,
  FeedPending,
  feedState,
  type FeedRead,
  type FeedReadOptions,
} from '@vibeschedule/nestjs-libraries/database/prisma/integrations/feed.cache';
import type {
  AccountAnalytics,
  AnalyticsChannel,
  AnalyticsOverview,
  OverviewChannel,
} from '@vibeschedule/helpers/utils/analytics.types';

dayjs.extend(utc);

// feed pages for one analytics request, TikTok caps a page at 20 posts and
// Facebook at 10
const MAX_FEED_PAGES = 30;
// the longest period of the analytics pages
export const MAX_ANALYTICS_DAYS = 90;
// every channel's feed is refreshed in the background once a day
const WARM_INTERVAL = 3_600_000;
const WARM_MAX_AGE = 24 * 3_600_000;
// how long an overview waits for channels whose feed is not stored yet
export const FEED_MAX_WAIT = 10_000;
// how far back a post given by link or id is looked up in the feed
const FEED_LOOKUP_DAYS = 365;

@Injectable()
export class IntegrationService implements OnApplicationBootstrap {
  constructor(
    private _integrationRepository: IntegrationRepository,
    private _pfmClient: PfmClient,
    private _feedMedia: FeedMediaService
  ) {}

  private readonly _logger = new Logger(IntegrationService.name);
  private _feeds = new FeedCache({
    fetch: (internalId, since, slot) =>
      this.fetchFeed(internalId, dayjs.utc(since), slot),
    // the posts of a channel PfM does not know are in the database anyway
    load: async (internalId) =>
      notAtPfm(internalId)
        ? null
        : this._integrationRepository.feedSnapshot(internalId),
    save: async (internalId, snapshot) =>
      notAtPfm(internalId)
        ? null
        : this._integrationRepository.saveFeedSnapshot(internalId, snapshot),
  });

  catalogue() {
    return {
      social: pfmPlatforms.map((p) => ({
        name: p.name,
        identifier: p.identifier,
        editor: 'normal',
        isExternal: false,
        isWeb3: false,
        ...(p.customFields ? { customFields: p.customFields } : {}),
      })),
    };
  }

  async getConnectUrl(
    orgId: string,
    identifier: string,
    fields: Record<string, string>,
    // the clipper the account is for, it lands with them after the sync
    ownerId?: string,
    // the clipper's onboarding account (ClipperAccount) it is connected for
    accountId?: string
  ) {
    const platform = getPfmPlatform(identifier);
    if (!platform) {
      throw new BadRequestException('Unbekannte Plattform');
    }

    return {
      url: await this._pfmClient.authUrl(
        identifier,
        connectExternalId(orgId, ownerId, accountId),
        platform.platformData?.(fields)
      ),
    };
  }

  // Mirrors the connected PfM accounts into the channels of the workspace
  async sync(orgId: string) {
    const accounts = (await this._pfmClient.connectedAccounts()).filter((a) =>
      getPfmPlatform(a.platform)
    );
    const ids = await this._integrationRepository.getInternalIds(orgId);
    const known = new Set(
      ids.filter((i) => !i.deletedAt).map((i) => i.internalId)
    );
    const seen = new Set(ids.map((i) => i.internalId));

    const stored = new Map(
      (await this._integrationRepository.getIntegrationsList(orgId)).map(
        (i) => [i.internalId, i]
      )
    );
    // new channels connected through a clipper's link, see connect.owner.ts.
    // Only new ones: an admin may take a channel away from its clipper later.
    const owned: {
      channelId: string;
      userId: string;
      accountId: string | null;
    }[] = [];
    for (const account of accounts) {
      const userId = connectOwner(orgId, account.external_id);
      const accountId = connectAccount(orgId, account.external_id);
      // the onboarding account already has its channel with the planned
      // posts (pending.channel.ts): it becomes this account. A channel we
      // had before comes back instead, see channelArrived.
      if (accountId && !seen.has(account.id)) {
        await this._integrationRepository.adoptPending(
          orgId,
          accountId,
          account.id
        );
      }
      // an expired photo keeps the last stable copy, otherwise initials show
      const channel = stored.get(account.id);
      const previous = (
        channel ??
        (accountId ? stored.get(pendingInternalId(accountId)) : undefined)
      )?.picture;
      // name and picture an admin took from TikTok or set by hand stay:
      // PfM only knows the ones from the moment of connecting
      const keepProfile = !!channel?.profileSetAt;
      const picture = keepProfile
        ? null
        : (await stableAvatarUrl(account.id, account.profile_photo_url)) ||
          (previous && isStableAvatar(previous) ? previous : null);
      const { id } = await this._integrationRepository.upsertFromPfm(
        orgId,
        account,
        picture,
        keepProfile
      );
      if (userId && !known.has(account.id)) {
        owned.push({ channelId: id, userId, accountId });
      }
    }

    return {
      total: accounts.length,
      added: accounts.filter((a) => !known.has(a.id)).length,
      owned,
      disabled: await this._integrationRepository.disableMissing(
        orgId,
        accounts.map((a) => a.id)
      ),
    };
  }

  // A channel without a connection (pending.channel.ts): an account we post
  // to by hand where PfM does not reach, e.g. on a cloud phone
  async createOffline(
    orgId: string,
    data: {
      platform: string;
      name: string;
      username?: string | null;
      picture?: string | null;
      appId?: string | null;
    },
    userId: string | null
  ) {
    if (!getPfmPlatform(data.platform)) {
      throw new BadRequestException('Unbekannte Plattform');
    }
    const name = data.name.trim();
    if (!name) {
      throw new BadRequestException('Der Kanal braucht einen Namen');
    }
    if (
      data.appId &&
      !(await this._integrationRepository.getApp(orgId, data.appId))
    ) {
      throw new NotFoundException('App nicht gefunden');
    }
    const username = data.username?.trim().replace(/^@+/, '') || null;
    return this._integrationRepository.createOffline(orgId, {
      providerIdentifier: data.platform,
      name,
      profile: username,
      // the @ for the channel's page (channel.handle.ts), no feed teaches it
      handle: normalizeHandle(username),
      picture: data.picture?.trim() || null,
      appId: data.appId || null,
      userId,
    });
  }

  // What a collector read from the public profile of a channel without a
  // connection (OfflineFeedPost). Posts it sent before stay with their last
  // numbers: a profile page only lists the newest posts.
  async saveOfflineFeed(
    orgId: string,
    id: string,
    posts: Array<{
      id: string;
      postedAt: string;
      url?: string | null;
      caption?: string | null;
      thumbnail?: string | null;
      metrics: OfflineMetrics;
    }>
  ) {
    const channel = await this.getIntegrationOrThrow(orgId, id);
    if (!isOfflineChannel(channel)) {
      throw new BadRequestException(
        'Nur Kanäle ohne Verbindung bekommen ihre Zahlen so, die anderen von Post for Me'
      );
    }
    await this._integrationRepository.saveOfflineFeed(
      channel.id,
      posts.map((post) => ({
        platformPostId: post.id.trim(),
        postedAt: new Date(post.postedAt),
        url: post.url?.trim() || null,
        caption: post.caption ?? null,
        thumbnail: post.thumbnail?.trim() || null,
        metrics: post.metrics,
      }))
    );
    this._feeds.forget(channel.internalId);
    return { saved: posts.length };
  }

  // One page of a channel's feed. A channel without a connection has none at
  // PfM; it gets what its collector sent in, all on one page.
  async feedPage(
    internalId: string,
    query: PfmFeedQuery
  ): Promise<PfmList<PfmFeedPost>> {
    if (!isOfflineChannel(internalId)) {
      return this._pfmClient.feed(internalId, query);
    }
    // nothing of it went out through PfM
    if (query.social_post_id) {
      return { data: [], meta: { next: null } };
    }
    const rows = await this._integrationRepository.offlineFeed(
      internalId,
      query.platform_post_id
    );
    return {
      data: rows.map((row) =>
        offlineFeedPost(
          getPfmPlatform(row.integration.providerIdentifier),
          row
        )
      ),
      meta: { next: null },
    };
  }

  // the channels as the calendar and the editor show them
  async getChannelList(orgId: string) {
    return (await this._integrationRepository.getIntegrationsList(orgId)).map(
      (p) => {
        const platform = getPfmPlatform(p.providerIdentifier);
        return {
          name: p.customName || p.name,
          originalName: p.name,
          id: p.id,
          internalId: p.internalId,
          disabled: p.disabled,
          manualOnly: p.manualOnly,
          // not connected yet, its posts are planned by hand
          pending: isPendingChannel(p),
          // never connected, posted by hand somewhere PfM does not reach
          offline: isOfflineChannel(p),
          editor: 'normal',
          picture: p.picture || '/no-picture.jpg',
          identifier: p.providerIdentifier,
          isCustomFields: !!platform?.customFields,
          ...(platform?.customFields
            ? { customFields: platform.customFields }
            : {}),
          display: p.profile,
          handle: p.handle,
          url: channelUrl(p.providerIdentifier, p.handle),
          time: JSON.parse(p.postingTimes),
          app: p.app ? { id: p.app.id, name: p.app.name } : null,
          users: toTeamUsers(p.users),
          additionalSettings: p.additionalSettings || '[]',
        };
      }
    );
  }

  getIntegrationsList(org: string, filter?: ChannelFilter) {
    return this._integrationRepository.getIntegrationsList(org, filter);
  }

  getIntegrationById(org: string, id: string) {
    return this._integrationRepository.getIntegrationById(org, id);
  }

  setTimes(orgId: string, integrationId: string, times: IntegrationTimeDto) {
    return this._integrationRepository.setTimes(orgId, integrationId, times);
  }

  updateProviderSettings(org: string, id: string, additionalSettings: string) {
    return this._integrationRepository.updateProviderSettings(
      org,
      id,
      additionalSettings
    );
  }

  updateCustomName(org: string, id: string, name: string) {
    return this._integrationRepository.updateCustomName(org, id, name);
  }

  // Name and picture as TikTok shows them now, only when an admin asks: PfM
  // knows them only from the moment of connecting. One channel or every
  // connected TikTok channel; the sync keeps them afterwards (profileSetAt).
  async refreshProfiles(org: string, id?: string) {
    const channels = (
      await this._integrationRepository.getIntegrationsList(org)
    ).filter(
      (channel) =>
        (!id || channel.id === id) &&
        channel.providerIdentifier === 'tiktok' &&
        !notAtPfm(channel)
    );
    if (id && !channels.length) {
      throw new NotFoundException(
        'Kein verbundener TikTok-Kanal mit dieser ID'
      );
    }
    const results = [];
    for (const channel of channels) {
      try {
        const fresh = await this._pfmClient.tiktokProfile(channel.internalId);
        const picture = fresh.picture
          ? await stableAvatarUrl(channel.internalId, fresh.picture)
          : null;
        const saved = await this._integrationRepository.setProfile(
          org,
          channel.id,
          { name: fresh.name || undefined, picture: picture || undefined }
        );
        results.push({
          id: channel.id,
          before: channel.name,
          name: saved.customName || saved.name,
          picture: saved.picture,
          ok: true as const,
        });
      } catch (err) {
        results.push({
          id: channel.id,
          before: channel.name,
          name: channel.customName || channel.name,
          picture: channel.picture,
          ok: false as const,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return { channels: results };
  }

  // name and/or picture (a link, copied to our bucket) by hand
  async setProfile(
    org: string,
    id: string,
    data: { name?: string; picture?: string }
  ) {
    const channel = await this.getIntegrationOrThrow(org, id);
    const name = data.name?.trim();
    const link = data.picture?.trim();
    if (!name && !link) {
      throw new BadRequestException('Name oder Bild angeben');
    }
    const picture = link
      ? await stableAvatarUrl(channel.internalId, link)
      : undefined;
    if (link && !picture) {
      throw new BadRequestException('Das Bild ließ sich nicht laden');
    }
    const saved = await this._integrationRepository.setProfile(org, id, {
      name: name || undefined,
      picture: picture || undefined,
    });
    return {
      id,
      name: saved.customName || saved.name,
      picture: saved.picture,
    };
  }

  // the @ of the channel by hand (channel.handle.ts); empty or "none" clears it
  async setHandle(org: string, id: string, value: string) {
    await this.getIntegrationOrThrow(org, id);
    const cleared = !value.trim() || value.trim().toLowerCase() === 'none';
    const handle = cleared ? null : normalizeHandle(value);
    if (!cleared && !handle) {
      throw new BadRequestException('Kein gültiger Handle');
    }
    await this._integrationRepository.setHandle(org, id, handle);
    return { id, handle };
  }

  // The links of a channel's posts carry its real @ (PfM reports only the
  // display name), so every feed read keeps the handle up to date
  learnHandle(internalId: string, feed: PfmFeedPost[]) {
    const handle = handleFromFeed(feed);
    if (!handle) {
      return;
    }
    this._integrationRepository
      .learnHandle(internalId, handle)
      .catch((err) => this._logger.warn(`Saving handle failed: ${err}`));
  }

  async setApp(org: string, id: string, appId: string | null) {
    await this.getIntegrationOrThrow(org, id);
    if (appId && !(await this._integrationRepository.getApp(org, appId))) {
      throw new NotFoundException('App nicht gefunden');
    }
    return this._integrationRepository.setApp(org, id, appId);
  }

  apps(orgId: string) {
    return this._integrationRepository.apps(orgId);
  }

  async createApp(orgId: string, name: string) {
    if (await this._integrationRepository.getAppByName(orgId, name)) {
      throw new BadRequestException('Diese App gibt es schon');
    }
    return this._integrationRepository.createApp(orgId, name);
  }

  async updateAppName(orgId: string, id: string, name: string) {
    const exists = await this._integrationRepository.getAppByName(orgId, name);
    if (exists && exists.id !== id) {
      throw new BadRequestException('Diese App gibt es schon');
    }
    if (!(await this._integrationRepository.getApp(orgId, id))) {
      throw new NotFoundException('App nicht gefunden');
    }
    return this._integrationRepository.updateAppName(orgId, id, name);
  }

  async setAppBrief(orgId: string, id: string, brief: string) {
    if (!(await this._integrationRepository.getApp(orgId, id))) {
      throw new NotFoundException('App nicht gefunden');
    }
    return this._integrationRepository.setAppBrief(orgId, id, brief || null);
  }

  async deleteApp(orgId: string, id: string) {
    if (!(await this._integrationRepository.getApp(orgId, id))) {
      throw new NotFoundException('App nicht gefunden');
    }
    return this._integrationRepository.deleteApp(orgId, id);
  }

  setDisabled(org: string, id: string, disabled: boolean) {
    return this._integrationRepository.setDisabled(org, id, disabled);
  }

  setManualOnly(org: string, id: string, manualOnly: boolean) {
    return this._integrationRepository.setManualOnly(org, id, manualOnly);
  }

  getUserChannelIds(userId: string) {
    return this._integrationRepository.getUserChannelIds(userId);
  }

  getPostGroupsForChannel(org: string, id: string) {
    return this._integrationRepository.getPostGroupsForChannel(org, id);
  }

  async disconnectChannel(org: string, id: string) {
    const integration = await this.getIntegrationOrThrow(org, id);
    await this._pfmClient.disconnectAccount(integration.internalId);
  }

  deleteChannel(org: string, id: string) {
    return this._integrationRepository.deleteChannel(org, id);
  }

  async findFreeDateTime(orgId: string, integrationId?: string) {
    const rows = await this._integrationRepository.getPostingTimes(
      orgId,
      integrationId
    );
    return uniq(
      rows.flatMap((row) =>
        (JSON.parse(row.postingTimes) as { time: number }[]).map((p) => p.time)
      )
    );
  }

  // The JSON schema of the platform settings, for the CLI
  async getSettingsSchema(org: string, id: string) {
    const integration = await this.getIntegrationOrThrow(org, id);
    const platform = getPfmPlatform(integration.providerIdentifier)!;
    return {
      maxLength: platform.maxLength,
      settings: platform.dto
        ? validationMetadatasToSchemas({
            classTransformerMetadataStorage: defaultMetadataStorage,
            additionalConverters: {
              // inline nested classes (YouTube tags, Instagram collaborators)
              [ValidationTypes.NESTED_VALIDATION]: (meta, options) => {
                const typeMeta =
                  options.classTransformerMetadataStorage?.findTypeMetadata(
                    meta.target as ClassConstructor<unknown>,
                    meta.propertyName
                  );
                return typeMeta
                  ? targetConstructorToSchema(typeMeta.typeFunction(), options)
                  : {};
              },
            },
          })[platform.dto.name]
        : 'No additional settings required',
    };
  }

  // Feed posts of a channel published since the given day, newest first,
  // at most a few minutes old
  async feedPosts(internalId: string, since: dayjs.Dayjs, fresh = false) {
    return (await this.readFeed(internalId, since, { fresh })).posts;
  }

  // The same with its age. With `stale` it answers with what is stored and
  // refreshes behind that (feed.cache.ts).
  readFeed(internalId: string, since: dayjs.Dayjs, options?: FeedReadOptions) {
    return this._feeds.read(internalId, since, options);
  }

  // Keeps the longest range of the analytics stored for every channel, so no
  // page waits for a first fetch
  onApplicationBootstrap() {
    if (!process.env.POST_FOR_ME_API_KEY) {
      return;
    }
    const warm = () =>
      this.warmFeeds().catch((err) =>
        this._logger.warn(`Warming the feeds failed: ${err}`)
      );
    warm();
    setInterval(warm, WARM_INTERVAL).unref();
  }

  private async warmFeeds() {
    const { since } = analyticsRange(MAX_ANALYTICS_DAYS);
    const ids = await this._integrationRepository.feedChannels();
    await Promise.allSettled(
      ids.map((id) => this._feeds.warm(id, since, WARM_MAX_AGE))
    );
  }

  private async fetchFeed(
    internalId: string,
    since: dayjs.Dayjs,
    slot: <T>(page: () => Promise<T>) => Promise<T>
  ) {
    const posts: PfmFeedPost[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < MAX_FEED_PAGES; page++) {
      const { data, meta } = await slot(() =>
        this.feedPage(internalId, { cursor, limit: 50 })
      );
      if (!page) {
        this.learnHandle(internalId, data);
      }
      posts.push(
        ...data.filter(
          (p) => p.posted_at && !dayjs.utc(p.posted_at).isBefore(since)
        )
      );
      // the feed is newest first (a pinned post aside), so a page that ends
      // before the range ends the paging
      const last = data.filter((p) => p.posted_at).pop();
      if (!meta.next || (last && dayjs.utc(last.posted_at).isBefore(since))) {
        break;
      }
      cursor = meta.cursor;
    }
    this._feedMedia.archiveFetched(internalId, posts);
    return posts;
  }

  // A published post of the channel by its link, platform id or PfM id; the
  // cached feed first, then a fresh one for a post that just went out
  async findPublished(internalId: string, ref: string) {
    const since = dayjs.utc().subtract(FEED_LOOKUP_DAYS, 'day').startOf('day');
    const item =
      findFeedPost(await this.feedPosts(internalId, since), ref) ||
      findFeedPost(await this.feedPosts(internalId, since, true), ref);
    if (!item?.platform_post_id) {
      throw new NotFoundException(
        'Post nicht im Feed dieses Kanals gefunden (Link oder ID prüfen)'
      );
    }
    return item;
  }

  // Slides (or other images) of a published post for the media archive, in
  // order, e.g. read in a browser: the feed has only the cover of a TikTok
  // photo post published outside vibeschedule
  async uploadFeedMedia(
    org: string,
    id: string,
    ref: string,
    uploads: MediaUpload[]
  ) {
    const channel = await this.getIntegrationOrThrow(org, id);
    const post = await this.findPublished(channel.internalId, ref);
    return {
      integrationId: channel.id,
      platformPostId: post.platform_post_id!,
      url: post.platform_url || null,
      postedAt: post.posted_at || null,
      media: await this._feedMedia.upload(channel, post, uploads),
    };
  }

  // The archived slides or video of a published post, for the lightbox of
  // the analytics post list
  async feedPostMedia(org: string, id: string, platformPostId: string) {
    const channel = await this.getIntegrationOrThrow(org, id);
    return this._feedMedia.forPost(channel.id, platformPostId);
  }

  // Daily totals of every metric the platform reports, from the PfM feed of
  // the posts published in the last `days` days
  async analytics(org: string, id: string, days: number) {
    const integration = await this.getIntegrationOrThrow(org, id);
    const platform = getPfmPlatform(integration.providerIdentifier)!;
    const since = dayjs
      .utc()
      .subtract(days - 1, 'day')
      .startOf('day');

    const posts = await this.feedPosts(integration.internalId, since);

    const dates = Array.from({ length: days }, (_, i) =>
      since.add(i, 'day').format('YYYY-MM-DD')
    );
    return this.metricsToAnalytics(platform, posts, dates, (post) =>
      dayjs.utc(post.posted_at).format('YYYY-MM-DD')
    );
  }

  metricsToAnalytics(
    platform: PfmPlatform,
    posts: PfmFeedPost[],
    dates: string[],
    dateOf: (post: PfmFeedPost) => string
  ): AnalyticsData[] {
    return platform.metrics
      .filter(({ path }) =>
        posts.some((p) => typeof get(p.metrics, path) === 'number')
      )
      .map(({ path, label }) => {
        const totals = dates.map((date) =>
          posts
            .filter((p) => dateOf(p) === date)
            .reduce((sum, p) => sum + (Number(get(p.metrics, path)) || 0), 0)
        );
        const half = Math.floor(totals.length / 2);
        const before = totals.slice(0, half).reduce((a, b) => a + b, 0);
        const after = totals.slice(half).reduce((a, b) => a + b, 0);
        return {
          label,
          data: dates.map((date, i) => ({ date, total: String(totals[i]) })),
          percentageChange: before
            ? Math.round(((after - before) / before) * 100)
            : 0,
        };
      });
  }

  // KPIs of a channel for the last `days` days against the days before,
  // with the daily series and every post of the period
  // `withMedia` adds the archived slides and cover of every post
  // `stale` answers with the stored feed and refreshes it behind that
  async accountAnalytics(
    org: string,
    id: string,
    days: number,
    fresh = false,
    withMedia = false,
    stale = false
  ): Promise<AccountAnalytics> {
    const integration = (
      await this._integrationRepository.getIntegrationsList(org)
    ).find((i) => i.id === id);
    if (!integration) {
      throw new NotFoundException('Kanal nicht gefunden');
    }
    const range = analyticsRange(days);
    const feed = await this.readFeed(integration.internalId, range.since, {
      fresh,
      stale,
    });
    const report = this.channelReport(integration, feed.posts, range);

    const links = await this._integrationRepository.postsForFeed(
      org,
      integration.id,
      uniq(report.currentPosts.flatMap((p) => p.social_post_id || [])),
      uniq(report.currentPosts.flatMap((p) => p.platform_post_id || []))
    );
    const feedFormats = await this._integrationRepository.feedFormatsFor(
      integration.id,
      uniq(report.currentPosts.flatMap((p) => p.platform_post_id || []))
    );
    const media = withMedia
      ? await this._feedMedia.forFeed(integration, report.currentPosts)
      : null;
    const linkOf = (p: PfmFeedPost) =>
      links.find(
        (l) =>
          (p.social_post_id && l.pfmPostId === p.social_post_id) ||
          (p.platform_post_id && l.releaseId === p.platform_post_id)
      );

    return {
      channel: report.channel,
      days,
      metrics: report.defs.map(({ path, ...metric }) => metric),
      primary: report.primary,
      current: report.current,
      previous: report.previous,
      change: periodChange(report.current, report.previous),
      series: dailySeries(range.dates, report.currentRows, report.defs),
      posts: report.currentPosts.map((p) => {
        const metrics = metricValues(p, report.defs);
        const link = linkOf(p);
        return {
          id: p.platform_post_id || p.social_post_id || p.posted_at!,
          postedAt: p.posted_at!,
          caption: p.caption || '',
          url: p.platform_url || null,
          thumbnail:
            p.media?.find((m) => m.thumbnail_url)?.thumbnail_url || null,
          metrics,
          engagementRate: engagementRate(metrics, report.defs, report.primary),
          post: link ? { id: link.id, format: link.format } : null,
          format:
            link?.format ||
            feedFormats.find((f) => f.platformPostId === p.platform_post_id)
              ?.format ||
            null,
          ...(media
            ? { media: media.get(p.platform_post_id || '') || null }
            : {}),
        };
      }),
      ...feedState([feed]),
    };
  }

  // totals and a sparkline per channel, optionally only the channels of an
  // app or of a responsible user
  async analyticsOverview(
    org: string,
    days: number,
    filter: ChannelFilter = {},
    fresh = false,
    stale = false
  ): Promise<AnalyticsOverview> {
    const range = analyticsRange(days);
    const integrations = await this._integrationRepository.getIntegrationsList(
      org,
      filter
    );

    const feeds: (FeedRead | Error)[] = [];
    const channels = await Promise.all(
      integrations.map(async (integration): Promise<OverviewChannel> => {
        try {
          const feed = await this.readFeed(
            integration.internalId,
            range.since,
            { fresh, stale, maxWait: FEED_MAX_WAIT }
          );
          feeds.push(feed);
          const report = this.channelReport(integration, feed.posts, range);
          const key = report.primary;
          return {
            channel: report.channel,
            metrics: report.defs.map(({ path, ...metric }) => metric),
            primary: key,
            current: report.current,
            previous: report.previous,
            change: periodChange(report.current, report.previous),
            series: dailySeries(
              range.dates,
              report.currentRows,
              report.defs
            ).map((d) => ({
              date: d.date,
              posts: d.posts,
              value: key ? Number(d[key as keyof typeof d]) || 0 : 0,
            })),
            error: null,
          };
        } catch (e) {
          const error =
            e instanceof Error ? e : new Error('Feed nicht erreichbar');
          feeds.push(error);
          const report = this.channelReport(integration, [], range);
          return {
            channel: report.channel,
            metrics: [],
            primary: null,
            current: report.current,
            previous: report.previous,
            change: {},
            series: range.dates.map((date) => ({ date, posts: 0, value: 0 })),
            error: error.message,
            ...(error instanceof FeedPending ? { pending: true } : {}),
          };
        }
      })
    );

    // sum by label, so the same metric adds up across platforms
    const byLabel = (period: 'current' | 'previous') => {
      const sums: Record<string, number> = {};
      for (const c of channels) {
        for (const m of c.metrics) {
          sums[m.label] =
            (sums[m.label] || 0) + (c[period].metrics[m.key] || 0);
        }
      }
      return sums;
    };
    const primaryLabels = channels.flatMap(
      (c) => c.metrics.find((m) => m.key === c.primary)?.label || []
    );
    const primaryLabel =
      uniq(primaryLabels).sort(
        (a, b) =>
          primaryLabels.filter((l) => l === b).length -
          primaryLabels.filter((l) => l === a).length
      )[0] ?? null;
    const sameLabel = channels.filter(
      (c) => c.metrics.find((m) => m.key === c.primary)?.label === primaryLabel
    );

    return {
      days,
      from: range.from,
      to: range.to,
      summary: {
        primaryLabel,
        current: {
          posts: channels.reduce((n, c) => n + c.current.posts, 0),
          metrics: byLabel('current'),
        },
        previous: {
          posts: channels.reduce((n, c) => n + c.previous.posts, 0),
          metrics: byLabel('previous'),
        },
        series: range.dates.map((date, i) => ({
          date,
          posts: channels.reduce((n, c) => n + c.series[i].posts, 0),
          value: sameLabel.reduce((n, c) => n + c.series[i].value, 0),
        })),
      },
      channels,
      ...feedState(feeds),
    };
  }

  private channelReport(
    integration: {
      id: string;
      name: string;
      customName: string | null;
      picture: string | null;
      handle: string | null;
      providerIdentifier: string;
      disabled: boolean;
      app: { id: string; name: string } | null;
    },
    feed: PfmFeedPost[],
    range: AnalyticsRange
  ) {
    const platform = getPfmPlatform(integration.providerIdentifier);
    const { defs, primary } = metricDefs(platform?.metrics || [], feed);
    const inRange = (from: string, to: string) =>
      feed
        .filter((p) => p.posted_at)
        .map((p) => ({ post: p, date: postDay(p) }))
        .filter(({ date }) => date >= from && date <= to)
        .sort((a, b) => b.post.posted_at!.localeCompare(a.post.posted_at!));
    const current = inRange(range.from, range.to);
    const previous = inRange(range.prevFrom, range.prevTo);
    const currentRows = current.map(({ post, date }) => ({
      date,
      values: metricValues(post, defs),
    }));

    const channel: AnalyticsChannel = {
      id: integration.id,
      name: integration.customName || integration.name,
      picture: integration.picture || null,
      handle: integration.handle,
      identifier: integration.providerIdentifier,
      disabled: integration.disabled,
      app: integration.app
        ? { id: integration.app.id, name: integration.app.name }
        : null,
    };

    return {
      channel,
      defs,
      primary,
      currentPosts: current.map(({ post }) => post),
      currentRows,
      current: periodTotals(
        currentRows.map((r) => r.values),
        defs,
        primary,
        range.from,
        range.to
      ),
      previous: periodTotals(
        previous.map(({ post }) => metricValues(post, defs)),
        defs,
        primary,
        range.prevFrom,
        range.prevTo
      ),
    };
  }

  private async getIntegrationOrThrow(org: string, id: string) {
    const integration = await this.getIntegrationById(org, id);
    if (!integration) {
      throw new NotFoundException('Kanal nicht gefunden');
    }
    return integration;
  }
}
