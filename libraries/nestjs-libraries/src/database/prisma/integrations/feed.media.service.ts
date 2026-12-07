import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { uniq } from 'lodash';
import { IntegrationRepository } from '@vibeschedule/nestjs-libraries/database/prisma/integrations/integration.repository';
import { PfmFeedPost } from '@vibeschedule/nestjs-libraries/integrations/pfm.client';
import { mapLimit } from '@vibeschedule/nestjs-libraries/integrations/analytics.compute';
import { MediaArchiveStorage } from '@vibeschedule/nestjs-libraries/upload/media.archive';
import {
  archivePrefix,
  FeedMedia,
  feedMediaKind,
  FeedMediaUpdate,
  filesKind,
  mergeFeedMedia,
  postImageUrls,
} from '@vibeschedule/helpers/posts/post.media';

const CONCURRENCY = 4;
// a TikTok photo post has at most 35 slides
export const MAX_MEDIA_FILES = 35;
export const MAX_MEDIA_FILE_SIZE = 10 * 1024 * 1024;

export interface FeedMediaChannel {
  id: string;
  organizationId: string;
  providerIdentifier: string;
}

export interface MediaUpload {
  buffer: Buffer;
  originalname: string;
}

const thumbnailOf = (post: PfmFeedPost) =>
  post.media?.find((m) => m.thumbnail_url)?.thumbnail_url || null;

/**
 * Keeps the media of published posts on R2 (FeedPostMedia, rules in
 * helpers/posts/post.media.ts): the files of the vibeschedule post that was
 * published and the cover the feed reports, on every feed fetch. The feed
 * has only the cover of a TikTok photo post, so slides of posts published
 * outside vibeschedule come by upload.
 */
@Injectable()
export class FeedMediaService {
  private readonly _logger = new Logger(FeedMediaService.name);
  // the writes of one post run one after another, so an upload and the
  // archiving after a feed fetch never overwrite each other
  private _queue = new Map<string, Promise<unknown>>();

  constructor(
    private _repository: IntegrationRepository,
    private _storage: MediaArchiveStorage
  ) {}

  /** archives what is new in a fetched feed, in the background */
  archiveFetched(internalId: string, posts: PfmFeedPost[]) {
    if (!posts.length) return;
    this._repository
      .channelByInternalId(internalId)
      .then((channel) => channel && this.archive(channel, posts))
      .catch((err) =>
        this._logger.warn(`Media of ${internalId} not archived: ${err}`)
      );
  }

  async archive(channel: FeedMediaChannel, posts: PfmFeedPost[]) {
    const ids = uniq(posts.flatMap((p) => p.platform_post_id || []));
    const saved = new Map(
      (await this._repository.feedMediaFor(channel.id, ids)).map((row) => [
        row.platformPostId,
        row,
      ])
    );
    const unfinished = posts.filter((p) => {
      const row = p.platform_post_id && saved.get(p.platform_post_id);
      return p.platform_post_id && (!row || !row.files.length || !row.cover);
    });
    if (!unfinished.length) return;

    const links = await this._repository.postsForFeed(
      channel.organizationId,
      channel.id,
      uniq(unfinished.flatMap((p) => p.social_post_id || [])),
      uniq(unfinished.map((p) => p.platform_post_id!))
    );
    const todo = unfinished.flatMap((post) => {
      const link = links.find(
        (l) =>
          (post.social_post_id && l.pfmPostId === post.social_post_id) ||
          l.releaseId === post.platform_post_id
      );
      const files = postImageUrls(link?.image);
      const thumbnail = thumbnailOf(post);
      const row = saved.get(post.platform_post_id!);
      const missing =
        !row ||
        (!row.files.length && files.length) ||
        (!row.cover && thumbnail);
      return missing ? [{ id: post.platform_post_id!, files, thumbnail }] : [];
    });

    await mapLimit(todo, CONCURRENCY, ({ id, files, thumbnail }) =>
      this.update(channel, id, async (current) => {
        const prefix = archivePrefix(channel.providerIdentifier, id);
        return {
          ...(files.length ? { files, source: 'POST' as const } : {}),
          kind:
            feedMediaKind(channel.providerIdentifier, thumbnail) ||
            filesKind(files),
          cover:
            !current?.cover && thumbnail && prefix
              ? await this._storage.copy(prefix, thumbnail)
              : null,
        };
      })
    );
  }

  /** the media of these feed posts by platform id, archived first */
  async forFeed(channel: FeedMediaChannel, posts: PfmFeedPost[]) {
    await this.archive(channel, posts).catch((err) =>
      this._logger.warn(`Media of ${channel.id} not archived: ${err}`)
    );
    const rows = await this._repository.feedMediaFor(
      channel.id,
      uniq(posts.flatMap((p) => p.platform_post_id || []))
    );
    return new Map<string, FeedMedia>(
      rows.map(({ platformPostId, ...media }) => [platformPostId, media])
    );
  }

  /** what is archived of one post, null when nothing is yet */
  async forPost(
    channelId: string,
    platformPostId: string
  ): Promise<FeedMedia | null> {
    const [row] = await this._repository.feedMediaFor(channelId, [
      platformPostId,
    ]);
    if (!row) return null;
    const { platformPostId: _, ...media } = row;
    return media;
  }

  /** slides (or other images) of a post, in order; they replace its files */
  async upload(
    channel: FeedMediaChannel,
    post: PfmFeedPost,
    uploads: MediaUpload[]
  ) {
    const prefix = archivePrefix(
      channel.providerIdentifier,
      post.platform_post_id || ''
    );
    if (!prefix) {
      throw new BadRequestException('Der Post hat keine Plattform-ID');
    }
    if (!uploads.length || uploads.length > MAX_MEDIA_FILES) {
      throw new BadRequestException(
        `1 bis ${MAX_MEDIA_FILES} Dateien in der Reihenfolge der Slides`
      );
    }
    const types = await Promise.all(
      uploads.map((u) => this._storage.imageType(u.buffer))
    );
    const rejected = uploads.filter((_, i) => !types[i]);
    if (rejected.length) {
      throw new BadRequestException(
        `Nur JPEG, PNG oder WebP: ${rejected
          .map((u) => u.originalname)
          .join(', ')}`
      );
    }
    const files = await mapLimit(
      uploads.map((u, i) => ({ body: u.buffer, type: types[i]! })),
      CONCURRENCY,
      ({ body, type }) => this._storage.put(prefix, body, type)
    );

    // cover and kind from the feed, then the upload over whatever it had
    await this.archive(channel, [post]);
    return this.update(channel, post.platform_post_id!, async () => ({
      files,
      source: 'UPLOAD',
    }));
  }

  private update(
    channel: FeedMediaChannel,
    platformPostId: string,
    change: (current: FeedMedia | null) => Promise<FeedMediaUpdate>
  ): Promise<FeedMedia | null> {
    const key = `${channel.id}:${platformPostId}`;
    const run = (this._queue.get(key) || Promise.resolve())
      .catch(() => undefined)
      .then(async () => {
        const [row] = await this._repository.feedMediaFor(channel.id, [
          platformPostId,
        ]);
        const current = row
          ? {
              files: row.files,
              source: row.source,
              cover: row.cover,
              kind: row.kind,
            }
          : null;
        const next = mergeFeedMedia(current, await change(current));
        if (next) {
          await this._repository.saveFeedMedia(
            channel.id,
            platformPostId,
            next
          );
        }
        return next || current;
      });
    this._queue.set(key, run);
    run
      .finally(() => {
        if (this._queue.get(key) === run) this._queue.delete(key);
      })
      .catch(() => undefined);
    return run;
  }
}
