import { BadRequestException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import {
  ME,
  NO_APP,
  NO_CLIPPERS,
  ONLY_CLIPPERS,
} from '@vibeschedule/helpers/channels/channel.filter';

/** The `app`, `user` and `clippers` query params as the routes take them */
export interface ChannelFilterQuery {
  app?: string;
  user?: string;
  clippers?: string;
}

/**
 * `appId: null` means channels without an app. `clippers: false` leaves out
 * the channels of clippers, `clippers: true` keeps only those; otherwise
 * `userId` also covers the channels of the clippers that user looks after.
 */
export interface ChannelFilter {
  appId?: string | null;
  userId?: string;
  clippers?: boolean;
}

const clipperValues: Record<string, boolean> = {
  [NO_CLIPPERS]: false,
  [ONLY_CLIPPERS]: true,
};

// `user=me` needs a session, the public API has none
export function channelFilter(
  query: ChannelFilterQuery,
  currentUserId?: string
): ChannelFilter {
  const app = query.app?.trim();
  const user = query.user?.trim();
  const clippers = clipperValues[query.clippers?.trim() ?? ''];
  if (user === ME && !currentUserId) {
    throw new BadRequestException('user=me gibt es nur mit Anmeldung');
  }
  return {
    ...(app ? { appId: app === NO_APP ? null : app } : {}),
    ...(user ? { userId: user === ME ? currentUserId : user } : {}),
    ...(clippers !== undefined ? { clippers } : {}),
  };
}

const clipper = (where: Prisma.UserOrganizationWhereInput = {}) => ({
  user: { organizations: { some: { role: Role.CLIPPER, ...where } } },
});

export function channelWhere(
  filter: ChannelFilter = {}
): Prisma.IntegrationWhereInput {
  const { appId, userId, clippers } = filter;
  const users: Prisma.IntegrationWhereInput[] = [];
  if (userId) {
    users.push({
      users: {
        some:
          clippers === false
            ? { userId }
            : { OR: [{ userId }, clipper({ managerId: userId })] },
      },
    });
  }
  if (clippers !== undefined) {
    users.push({ users: clippers ? { some: clipper() } : { none: clipper() } });
  }
  return {
    ...(appId !== undefined ? { appId } : {}),
    ...(users.length === 1 ? users[0] : {}),
    ...(users.length > 1 ? { AND: users } : {}),
  };
}

/**
 * The channels on the team's list of posts to post by hand: the ones the
 * user is responsible for and the ones nobody is responsible for. Someone
 * else's channels, a clipper's too, stay with that person.
 */
export function manualListWhere(userId: string): Prisma.IntegrationWhereInput {
  return {
    OR: [{ users: { some: { userId } } }, { users: { none: {} } }],
  };
}
