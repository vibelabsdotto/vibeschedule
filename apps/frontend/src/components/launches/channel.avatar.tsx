'use client';

import { FC, ReactNode } from 'react';
import { channelPage } from '@vibeschedule/helpers/channels/channel.handle';
import { useT } from '@vibeschedule/react/translation/get.transation.service.client';
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@vibeschedule/frontend/components/ui/avatar';
import { cn } from '@vibeschedule/frontend/lib/utils';

const sizes = {
  xs: { avatar: 'size-5', badge: 'size-2.5 -right-0.5 -bottom-0.5' },
  sm: { avatar: 'size-7', badge: 'size-3.5 -right-0.5 -bottom-0.5' },
  md: { avatar: 'size-9', badge: 'size-4 -right-1 -bottom-1' },
  lg: { avatar: 'size-10', badge: 'size-4 -right-1 -bottom-1' },
};

/**
 * Opens the channel's page on TikTok, Instagram or YouTube in a new tab.
 * Without a known @ (Integration.handle) the children stay plain text. The
 * click never reaches the row around it, so a post or a row keeps its own
 * click everywhere else.
 */
export const ChannelLink: FC<{
  identifier?: string | null;
  handle?: string | null;
  /** a name: underlined on hover when it links */
  text?: boolean;
  className?: string;
  children: ReactNode;
}> = ({ identifier, handle, text, className, children }) => {
  const t = useT();
  const page = identifier ? channelPage(identifier, handle) : null;
  if (!page) {
    return <span className={className}>{children}</span>;
  }
  const label = t('channel_open_page', {
    handle: page.handle,
    site: page.site,
  });
  return (
    <a
      href={page.url}
      target="_blank"
      rel="noreferrer"
      title={label}
      aria-label={label}
      draggable={false}
      onClick={(e) => e.stopPropagation()}
      // Enter opens the link, not the row as well; Escape still closes dialogs
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.stopPropagation();
        }
      }}
      className={cn(
        'cursor-pointer outline-none transition-opacity hover:opacity-80 focus-visible:ring-3 focus-visible:ring-ring/50 active:opacity-70',
        text && 'underline-offset-2 hover:underline',
        className
      )}
    >
      {children}
    </a>
  );
};

type LinkProps =
  // a click opens the channel's page (see ChannelLink)
  | { handle: string | null | undefined; link?: undefined }
  // inside something a click already does: picking, filtering, a menu item
  | { link: false; handle?: undefined };

/** a channel picture with the platform logo in the corner, the only one */
export const ChannelAvatar: FC<
  {
    picture?: string | null;
    identifier?: string | null;
    name?: string | null;
    size?: keyof typeof sizes;
    /** the platform logo in the corner */
    badge?: boolean;
    disabled?: boolean;
    className?: string;
  } & LinkProps
> = ({
  picture,
  identifier,
  name,
  handle,
  link,
  size = 'sm',
  badge = true,
  disabled,
  className,
}) => {
  const s = sizes[size];
  const avatar = (
    <>
      <Avatar className={s.avatar}>
        <AvatarImage src={picture || '/no-picture.jpg'} alt={name || ''} />
        <AvatarFallback className="text-xs">
          {(name || '?').slice(0, 1).toUpperCase()}
        </AvatarFallback>
      </Avatar>
      {badge && !!identifier && (
        <img
          src={`/icons/platforms/${identifier}.png`}
          alt=""
          draggable={false}
          className={cn(
            'absolute rounded-full bg-background ring-2 ring-background',
            s.badge
          )}
        />
      )}
    </>
  );
  const box = cn(
    'relative inline-flex shrink-0 rounded-full',
    disabled && 'opacity-50 grayscale',
    className
  );
  return link === false ? (
    <span className={box}>{avatar}</span>
  ) : (
    <ChannelLink identifier={identifier} handle={handle} className={box}>
      {avatar}
    </ChannelLink>
  );
};
