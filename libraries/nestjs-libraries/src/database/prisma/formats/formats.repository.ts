import { Injectable } from '@nestjs/common';
import { FormatLogKind, FormatStatus, Prisma, State } from '@prisma/client';
import { PrismaRepository } from '@vibeschedule/nestjs-libraries/database/prisma/prisma.service';
import {
  ChannelFilter,
  channelWhere,
} from '@vibeschedule/nestjs-libraries/database/prisma/integrations/channel.filter';

const assignmentSelect = {
  integrationId: true,
  status: true,
  note: true,
  position: true,
} as const;

// what the format list and create/update return
const formatSelect = {
  id: true,
  name: true,
  description: true,
  appId: true,
  app: { select: { id: true, name: true, deletedAt: true } },
  kind: true,
  language: true,
  lifecycle: true,
  retiredReason: true,
  playbook: true,
  playbookUpdatedAt: true,
  updatedAt: true,
  spec: true,
  resources: true,
  _count: {
    select: {
      logs: true,
      assets: true,
      inspiration: true,
      referencePosts: true,
    },
  },
  integrations: {
    where: { integration: { deletedAt: null as null } },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    select: assignmentSelect,
  },
} satisfies Prisma.FormatSelect;

export type FormatRow = Prisma.FormatGetPayload<{
  select: typeof formatSelect;
}>;

const channelSelect = {
  id: true,
  internalId: true,
  name: true,
  customName: true,
  picture: true,
  handle: true,
  profile: true,
  providerIdentifier: true,
  disabled: true,
  app: { select: { id: true, name: true, deletedAt: true } },
} satisfies Prisma.IntegrationSelect;

export type FormatFields = Omit<
  Prisma.FormatUncheckedUpdateInput,
  'id' | 'orgId' | 'createdAt' | 'updatedAt' | 'deletedAt'
>;

export interface FormatLogData {
  orgId: string;
  formatId: string;
  kind: FormatLogKind;
  body: string;
  postUrl?: string | null;
  authorId: string | null;
}

@Injectable()
export class FormatsRepository {
  constructor(
    private _formats: PrismaRepository<'format'>,
    private _integrationFormats: PrismaRepository<'integrationFormat'>,
    private _integrations: PrismaRepository<'integration'>,
    private _posts: PrismaRepository<'post'>,
    private _feedFormats: PrismaRepository<'feedPostFormat'>,
    private _feedMedia: PrismaRepository<'feedPostMedia'>,
    private _apps: PrismaRepository<'app'>,
    private _logs: PrismaRepository<'formatLog'>,
    private _assets: PrismaRepository<'formatAsset'>,
    private _references: PrismaRepository<'formatReferencePost'>,
    private _prisma: PrismaRepository<'$transaction'>
  ) {}

  list(orgId: string) {
    return this._formats.model.format.findMany({
      where: { orgId, deletedAt: null },
      orderBy: { name: 'asc' },
      select: formatSelect,
    });
  }

  get(orgId: string, id: string) {
    return this._formats.model.format.findFirst({
      where: { orgId, id, deletedAt: null },
      select: { id: true, name: true, playbook: true },
    });
  }

  // the hit threshold lives in the spec
  specs(orgId: string) {
    return this._formats.model.format.findMany({
      where: { orgId, deletedAt: null },
      select: { id: true, spec: true },
    });
  }

  detail(orgId: string, id: string) {
    return this._formats.model.format.findFirst({
      where: { orgId, id, deletedAt: null },
      select: {
        ...formatSelect,
        createdAt: true,
        updatedAt: true,
        inspiration: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            url: true,
            platform: true,
            author: true,
            thumbnail: true,
            note: true,
            status: true,
            createdAt: true,
            app: { select: { id: true, name: true } },
          },
        },
        logs: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            kind: true,
            body: true,
            postUrl: true,
            createdAt: true,
            author: { select: { id: true, name: true, email: true } },
          },
        },
        assets: {
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
          select: {
            id: true,
            label: true,
            path: true,
            kind: true,
            position: true,
            createdAt: true,
          },
        },
        referencePosts: {
          where: { integration: { deletedAt: null } },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            integrationId: true,
            platformPostId: true,
            note: true,
            createdAt: true,
          },
        },
      },
    });
  }

  // channels the format runs on or was posted on, ever
  formatChannels(orgId: string, formatId: string) {
    return this._integrations.model.integration.findMany({
      where: {
        organizationId: orgId,
        deletedAt: null,
        OR: [
          { formats: { some: { formatId } } },
          { posts: { some: { formatId, deletedAt: null } } },
          { feedFormats: { some: { formatId } } },
        ],
      },
      orderBy: { name: 'asc' },
      select: channelSelect,
    });
  }

  // posts of every format on these channels: a feed post that belongs to a
  // vibeschedule post with a format never counts through FeedPostFormat
  postsWithMedia(orgId: string, integrationIds: string[], since: Date) {
    return this._posts.model.post.findMany({
      where: {
        organizationId: orgId,
        integrationId: { in: integrationIds },
        deletedAt: null,
        publishDate: { gte: since },
        state: { in: [State.PUBLISHED, State.QUEUE] },
      },
      orderBy: { publishDate: 'asc' },
      select: {
        id: true,
        integrationId: true,
        formatId: true,
        state: true,
        publishDate: true,
        releaseId: true,
        releaseURL: true,
        pfmPostId: true,
        image: true,
        content: true,
        manual: true,
      },
    });
  }

  // the archived media of published posts (FeedPostMedia)
  feedMedia(integrationId: string, platformPostIds: string[]) {
    if (!platformPostIds.length) return Promise.resolve([]);
    return this._feedMedia.model.feedPostMedia.findMany({
      where: { integrationId, platformPostId: { in: platformPostIds } },
      select: { platformPostId: true, files: true, cover: true, kind: true },
    });
  }

  appExists(orgId: string, appId: string) {
    return this._apps.model.app.findFirst({
      where: { id: appId, orgId, deletedAt: null },
      select: { id: true },
    });
  }

  getByName(orgId: string, name: string) {
    return this._formats.model.format.findFirst({
      where: {
        orgId,
        deletedAt: null,
        name: { equals: name, mode: 'insensitive' },
      },
      select: { id: true },
    });
  }

  create(orgId: string, data: FormatFields & { name: string }) {
    return this._formats.model.format.create({
      data: { ...data, orgId } as Prisma.FormatUncheckedCreateInput,
      select: formatSelect,
    });
  }

  // with a log entry (a playbook change), both or neither
  async update(id: string, data: FormatFields, log?: FormatLogData | null) {
    const update = this._formats.model.format.update({
      where: { id },
      data,
      select: formatSelect,
    });
    if (!log) return update;
    const [, updated] = await this._prisma.model.$transaction([
      this._logs.model.formatLog.create({ data: log, select: { id: true } }),
      update,
    ]);
    return updated;
  }

  createLog(data: FormatLogData) {
    return this._logs.model.formatLog.create({
      data,
      select: {
        id: true,
        kind: true,
        body: true,
        postUrl: true,
        createdAt: true,
        author: { select: { id: true, name: true, email: true } },
      },
    });
  }

  deleteLog(orgId: string, formatId: string, id: string) {
    return this._logs.model.formatLog.deleteMany({
      where: { id, formatId, orgId },
    });
  }

  async nextAssetPosition(formatId: string) {
    const last = await this._assets.model.formatAsset.findFirst({
      where: { formatId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    return last ? last.position + 1 : 0;
  }

  createAsset(data: {
    orgId: string;
    formatId: string;
    label: string;
    path: string;
    kind: string | null;
    position: number;
  }) {
    return this._assets.model.formatAsset.create({
      data,
      select: {
        id: true,
        label: true,
        path: true,
        kind: true,
        position: true,
        createdAt: true,
      },
    });
  }

  deleteAsset(orgId: string, formatId: string, id: string) {
    return this._assets.model.formatAsset.deleteMany({
      where: { id, formatId, orgId },
    });
  }

  upsertReference(
    orgId: string,
    formatId: string,
    integrationId: string,
    platformPostId: string,
    note: string | null
  ) {
    return this._references.model.formatReferencePost.upsert({
      where: {
        formatId_integrationId_platformPostId: {
          formatId,
          integrationId,
          platformPostId,
        },
      },
      create: { orgId, formatId, integrationId, platformPostId, note },
      update: { note },
      select: {
        id: true,
        integrationId: true,
        platformPostId: true,
        note: true,
        createdAt: true,
      },
    });
  }

  deleteReference(orgId: string, formatId: string, id: string) {
    return this._references.model.formatReferencePost.deleteMany({
      where: { id, formatId, orgId },
    });
  }

  // Moves everything of `source` to `target` and hides `source`, all or
  // nothing. Where both have the same row (a channel running both, the same
  // reference post) the target's stays.
  merge(
    orgId: string,
    targetId: string,
    source: { id: string; name: string },
    authorId: string | null
  ) {
    const from = { formatId: source.id };
    const to = { formatId: targetId };
    return this._prisma.model.$transaction(async (tx) => {
      const posts = await tx.post.updateMany({
        where: { organizationId: orgId, ...from },
        data: to,
      });
      // keyed by channel and platform post only, a post has one format, so
      // there is nothing of the target's to collide with
      const feedPosts = await tx.feedPostFormat.updateMany({
        where: from,
        data: to,
      });
      const inspiration = await tx.inspirationLink.updateMany({
        where: { orgId, ...from },
        data: to,
      });

      const targetChannels = await tx.integrationFormat.findMany({
        where: to,
        select: { integrationId: true },
      });
      await tx.integrationFormat.deleteMany({
        where: {
          ...from,
          integrationId: { in: targetChannels.map((a) => a.integrationId) },
        },
      });
      const assignments = await tx.integrationFormat.updateMany({
        where: from,
        data: to,
      });

      const logs = await tx.formatLog.updateMany({ where: from, data: to });
      const assets = await tx.formatAsset.updateMany({ where: from, data: to });

      const targetRefs = await tx.formatReferencePost.findMany({
        where: to,
        select: { integrationId: true, platformPostId: true },
      });
      const sourceRefs = await tx.formatReferencePost.findMany({
        where: from,
        select: { id: true, integrationId: true, platformPostId: true },
      });
      const duplicates = sourceRefs.filter((ref) =>
        targetRefs.some(
          (t) =>
            t.integrationId === ref.integrationId &&
            t.platformPostId === ref.platformPostId
        )
      );
      if (duplicates.length) {
        await tx.formatReferencePost.deleteMany({
          where: { id: { in: duplicates.map((ref) => ref.id) } },
        });
      }
      const references = await tx.formatReferencePost.updateMany({
        where: from,
        data: to,
      });

      await tx.formatLog.create({
        data: {
          orgId,
          formatId: targetId,
          kind: FormatLogKind.DECISION,
          body: `Format „${source.name}“ zusammengeführt`,
          authorId,
        },
      });
      await tx.format.update({
        where: { id: source.id },
        data: { deletedAt: new Date() },
      });

      return {
        posts: posts.count,
        feedPosts: feedPosts.count,
        inspiration: inspiration.count,
        assignments: assignments.count,
        logs: logs.count,
        assets: assets.count,
        references: references.count,
      };
    });
  }

  // posts keep their formatId, so the format is only hidden
  async softDelete(id: string) {
    await this._integrationFormats.model.integrationFormat.deleteMany({
      where: { formatId: id },
    });
    return this._formats.model.format.update({
      where: { id },
      data: { deletedAt: new Date() },
      select: { id: true },
    });
  }

  integrationExists(orgId: string, integrationId: string) {
    return this._integrations.model.integration.findFirst({
      where: { id: integrationId, organizationId: orgId, deletedAt: null },
      select: { id: true },
    });
  }

  async nextPosition(integrationId: string) {
    const last =
      await this._integrationFormats.model.integrationFormat.findFirst({
        where: { integrationId },
        orderBy: { position: 'desc' },
        select: { position: true },
      });
    return last ? last.position + 1 : 0;
  }

  assignment(formatId: string, integrationId: string) {
    return this._integrationFormats.model.integrationFormat.findUnique({
      where: { integrationId_formatId: { integrationId, formatId } },
      select: assignmentSelect,
    });
  }

  upsertAssignment(
    formatId: string,
    integrationId: string,
    data: { status: FormatStatus; note: string | null; position: number }
  ) {
    return this._integrationFormats.model.integrationFormat.upsert({
      where: { integrationId_formatId: { integrationId, formatId } },
      create: { formatId, integrationId, ...data },
      update: data,
      select: assignmentSelect,
    });
  }

  removeAssignment(formatId: string, integrationId: string) {
    return this._integrationFormats.model.integrationFormat.deleteMany({
      where: { formatId, integrationId },
    });
  }

  channelsWithFormats(orgId: string, filter: ChannelFilter) {
    return this._integrations.model.integration.findMany({
      where: {
        organizationId: orgId,
        deletedAt: null,
        ...channelWhere(filter),
      },
      orderBy: { name: 'asc' },
      select: {
        ...channelSelect,
        formats: {
          where: { format: { deletedAt: null } },
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
          select: {
            ...assignmentSelect,
            format: { select: { id: true, name: true, description: true } },
          },
        },
      },
    });
  }

  postsSince(orgId: string, integrationIds: string[], since: Date) {
    return this._posts.model.post.findMany({
      where: {
        organizationId: orgId,
        integrationId: { in: integrationIds },
        deletedAt: null,
        publishDate: { gte: since },
        state: { in: [State.PUBLISHED, State.QUEUE] },
      },
      select: {
        integrationId: true,
        formatId: true,
        state: true,
        publishDate: true,
        releaseId: true,
        pfmPostId: true,
        format: { select: { id: true, name: true, description: true } },
      },
    });
  }

  channel(orgId: string, integrationId: string) {
    return this._integrations.model.integration.findFirst({
      where: { id: integrationId, organizationId: orgId, deletedAt: null },
      select: { id: true, internalId: true },
    });
  }

  // formats given to posts that only exist in the PfM feed
  feedFormats(integrationIds: string[]) {
    return this._feedFormats.model.feedPostFormat.findMany({
      where: {
        integrationId: { in: integrationIds },
        format: { deletedAt: null },
      },
      select: {
        integrationId: true,
        platformPostId: true,
        format: { select: { id: true, name: true, description: true } },
      },
    });
  }

  // the vibeschedule post a feed post belongs to, if any
  ownPost(
    orgId: string,
    integrationId: string,
    platformPostId: string | null,
    pfmPostId: string | null
  ) {
    const or = [
      ...(platformPostId ? [{ releaseId: platformPostId }] : []),
      ...(pfmPostId ? [{ pfmPostId }] : []),
    ];
    if (!or.length) return Promise.resolve(null);
    return this._posts.model.post.findFirst({
      where: { organizationId: orgId, integrationId, deletedAt: null, OR: or },
      select: { id: true },
    });
  }

  setPostFormat(postId: string, formatId: string | null) {
    return this._posts.model.post.update({
      where: { id: postId },
      data: { formatId },
      select: { id: true },
    });
  }

  upsertFeedFormat(
    integrationId: string,
    platformPostId: string,
    formatId: string
  ) {
    return this._feedFormats.model.feedPostFormat.upsert({
      where: {
        integrationId_platformPostId: { integrationId, platformPostId },
      },
      create: { integrationId, platformPostId, formatId },
      update: { formatId },
      select: { platformPostId: true },
    });
  }

  removeFeedFormat(integrationId: string, platformPostId: string) {
    return this._feedFormats.model.feedPostFormat.deleteMany({
      where: { integrationId, platformPostId },
    });
  }
}
