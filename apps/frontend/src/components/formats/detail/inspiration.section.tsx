'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ExternalLinkIcon, LightbulbIcon } from 'lucide-react';
import { useT } from '@vibeschedule/react/translation/get.transation.service.client';
import { Badge } from '@vibeschedule/frontend/components/ui/badge';
import { Button } from '@vibeschedule/frontend/components/ui/button';
import { Card, CardContent } from '@vibeschedule/frontend/components/ui/card';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@vibeschedule/frontend/components/ui/empty';
import {
  MediaLightbox,
  MediaZoomButton,
} from '@vibeschedule/frontend/components/media/media.lightbox';
import { statusLabelKey } from '@vibeschedule/frontend/components/inspiration/inspiration.data';
import {
  FormatDetail,
  FormatDetailInspiration,
} from '@vibeschedule/frontend/components/formats/detail/detail.data';
import {
  formatDay,
  MediaThumb,
} from '@vibeschedule/frontend/components/formats/detail/detail.ui';

const PLATFORM_LABEL: Record<FormatDetailInspiration['platform'], string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  youtube: 'YouTube',
  other: 'Link',
};

/** Tab "Vorbilder": the saved videos this format came from */
export const InspirationSection = ({ format }: { format: FormatDetail }) => {
  const t = useT();
  // the picture stays while the lightbox fades out
  const [lightbox, setLightbox] = useState<{
    url: string;
    open: boolean;
  } | null>(null);
  const toInspiration = (
    <Button
      variant="outline"
      nativeButton={false}
      className="h-9 md:h-8"
      render={<Link href="/inspiration" />}
    >
      <LightbulbIcon data-icon="inline-start" />
      {t('format_detail_inspiration_open_page')}
    </Button>
  );

  if (!format.inspiration.length) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <LightbulbIcon />
          </EmptyMedia>
          <EmptyTitle>{t('format_detail_inspiration_empty_title')}</EmptyTitle>
          <EmptyDescription>
            {t('format_detail_inspiration_empty_description')}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>{toInspiration}</EmptyContent>
      </Empty>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {t('format_detail_inspiration_description')}
        </p>
        {toInspiration}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {format.inspiration.map((link) => (
          <Card key={link.id} size="sm">
            <CardContent className="flex gap-3">
              {link.thumbnail ? (
                <MediaZoomButton
                  onClick={() =>
                    link.thumbnail &&
                    setLightbox({ url: link.thumbnail, open: true })
                  }
                  label={t('format_detail_inspiration_show')}
                  className="h-28 w-20 shrink-0 rounded-md"
                >
                  <MediaThumb url={link.thumbnail} className="size-full" />
                </MediaZoomButton>
              ) : (
                <MediaThumb url={null} className="h-28 w-20 shrink-0 rounded-md" />
              )}
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-1">
                  <Badge variant="outline">{PLATFORM_LABEL[link.platform]}</Badge>
                  <Badge
                    variant={link.status === 'DONE' ? 'secondary' : 'outline'}
                    className={
                      link.status === 'SKIPPED'
                        ? 'text-muted-foreground'
                        : undefined
                    }
                  >
                    {t(statusLabelKey[link.status])}
                  </Badge>
                  {link.app ? (
                    <Badge variant="outline" className="text-muted-foreground">
                      {link.app.name}
                    </Badge>
                  ) : null}
                </div>
                <span className="truncate text-sm font-medium">
                  {link.author ? `@${link.author}` : PLATFORM_LABEL[link.platform]}
                </span>
                {link.note ? (
                  <p className="line-clamp-3 text-sm break-words text-muted-foreground">
                    {link.note}
                  </p>
                ) : null}
                <div className="mt-auto flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {formatDay(link.createdAt)}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    nativeButton={false}
                    className="h-8 md:h-7"
                    render={<a href={link.url} target="_blank" rel="noreferrer" />}
                  >
                    <ExternalLinkIcon data-icon="inline-start" />
                    {t('format_detail_inspiration_open')}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      <MediaLightbox
        media={lightbox ? [{ url: lightbox.url }] : []}
        index={lightbox?.open ? 0 : null}
        onClose={() => setLightbox((l) => l && { ...l, open: false })}
      />
    </div>
  );
};
