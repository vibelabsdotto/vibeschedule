'use client';

import { ChangeEvent, FormEvent, useRef, useState } from 'react';
import {
  ExternalLinkIcon,
  FileIcon,
  ImageIcon,
  PlusIcon,
  Trash2Icon,
  UploadIcon,
} from 'lucide-react';
import { useT } from '@vibeschedule/react/translation/get.transation.service.client';
import { useToaster } from '@vibeschedule/react/toaster/toaster';
import { Badge } from '@vibeschedule/frontend/components/ui/badge';
import { Button } from '@vibeschedule/frontend/components/ui/button';
import { Input } from '@vibeschedule/frontend/components/ui/input';
import { Spinner } from '@vibeschedule/frontend/components/ui/spinner';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@vibeschedule/frontend/components/ui/card';
import {
  Field,
  FieldGroup,
  FieldLabel,
} from '@vibeschedule/frontend/components/ui/field';
import {
  MediaLightbox,
  MediaZoomButton,
} from '@vibeschedule/frontend/components/media/media.lightbox';
import { ConfirmDelete } from '@vibeschedule/frontend/components/formats/formats.sheets';
import {
  FormatDetail,
  FormatDetailApi,
  isHttpUrl,
} from '@vibeschedule/frontend/components/formats/detail/detail.data';
import {
  MediaThumb,
  useAction,
} from '@vibeschedule/frontend/components/formats/detail/detail.ui';
import {
  ASSET_FILE_TYPES,
  assetTooLarge,
  useAssetUpload,
} from '@vibeschedule/frontend/components/formats/detail/asset.upload';

// links that are surely no picture; any other https link is tried as one
const NO_PICTURE = /\.(pdf|zip|psd|ai|fig|sketch|ttf|otf|woff2?|txt|md|json|csv|docx?|xlsx?|pptx?)(\?.*)?$/i;
const mayPreview = (path: string) => isHttpUrl(path) && !NO_PICTURE.test(path);

/** templates, overlays and other files the format is built with */
export const AssetsCard = ({
  format,
  api,
}: {
  format: FormatDetail;
  api: FormatDetailApi;
}) => {
  const t = useT();
  const toaster = useToaster();
  const upload = useAssetUpload();
  const { busy, run } = useAction();
  const fileInput = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [label, setLabel] = useState('');
  const [path, setPath] = useState('');
  const [kind, setKind] = useState('');
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [broken, setBroken] = useState<string[]>([]);

  const previews = format.assets.filter(
    (a) => mayPreview(a.path) && !broken.includes(a.id)
  );
  const media = previews.map((a) => ({ url: a.path }));

  const reset = () => {
    setAdding(false);
    setLabel('');
    setPath('');
    setKind('');
  };

  const pickFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (assetTooLarge(file)) {
      toaster.show(t('format_detail_asset_too_large'), 'warning');
      return;
    }
    setUploading(true);
    try {
      const url = await upload(file);
      if (!url) {
        toaster.show(t('format_detail_upload_failed'), 'warning');
        return;
      }
      setPath(url);
      if (!label.trim()) setLabel(file.name.replace(/\.[^.]+$/, ''));
      if (!kind.trim()) {
        setKind(
          file.type.startsWith('video/')
            ? t('format_detail_asset_kind_video')
            : t('format_detail_asset_kind_template')
        );
      }
    } catch {
      toaster.show(t('format_detail_upload_failed'), 'warning');
    } finally {
      setUploading(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await run(
      () =>
        api.addAsset({
          label: label.trim(),
          path: path.trim(),
          kind: kind.trim() || null,
        }),
      t('format_detail_asset_added')
    );
    if (ok) reset();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('format_detail_assets_title')}</CardTitle>
        <CardDescription>{t('format_detail_assets_description')}</CardDescription>
        {!adding && (
          <CardAction>
            <Button
              variant="outline"
              size="sm"
              className="h-9 md:h-7"
              onClick={() => setAdding(true)}
            >
              <PlusIcon data-icon="inline-start" />
              {t('format_detail_asset_add')}
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {format.assets.length ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {format.assets.map((asset) => {
              const index = previews.indexOf(asset);
              return (
                <li
                  key={asset.id}
                  className="group/asset flex min-w-0 flex-col gap-1.5"
                >
                  {index >= 0 ? (
                    <MediaZoomButton
                      onClick={() => setLightbox(index)}
                      label={t('format_detail_asset_show', {
                        label: asset.label,
                      })}
                      className="aspect-[4/5] w-full rounded-lg"
                    >
                      <MediaThumb
                        url={asset.path}
                        className="size-full"
                        onError={() =>
                          setBroken((ids) =>
                            ids.includes(asset.id) ? ids : [...ids, asset.id]
                          )
                        }
                      />
                    </MediaZoomButton>
                  ) : (
                    <a
                      href={isHttpUrl(asset.path) ? asset.path : undefined}
                      target="_blank"
                      rel="noreferrer"
                      title={asset.path}
                      className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-1 rounded-lg bg-muted p-2 text-center text-xs text-muted-foreground"
                    >
                      <FileIcon className="size-5" />
                      <span className="line-clamp-2 break-all">{asset.path}</span>
                    </a>
                  )}
                  <div className="flex min-w-0 items-start gap-1">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="truncate text-sm font-medium" title={asset.label}>
                        {asset.label}
                      </span>
                      {asset.kind ? (
                        <Badge variant="outline" className="max-w-full truncate">
                          {asset.kind}
                        </Badge>
                      ) : null}
                    </div>
                    {isHttpUrl(asset.path) && (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        nativeButton={false}
                        aria-label={t('format_detail_open')}
                        title={t('format_detail_open')}
                        render={
                          <a href={asset.path} target="_blank" rel="noreferrer" />
                        }
                      >
                        <ExternalLinkIcon />
                      </Button>
                    )}
                    <ConfirmDelete
                      trigger={
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          aria-label={t('format_detail_asset_delete')}
                          title={t('format_detail_asset_delete')}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2Icon />
                        </Button>
                      }
                      title={t('format_detail_asset_delete_title')}
                      description={t('format_detail_asset_delete_description')}
                      confirm={t('delete')}
                      onConfirm={() =>
                        run(
                          () => api.removeAsset(asset.id),
                          t('format_detail_asset_deleted')
                        )
                      }
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : !adding ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <ImageIcon className="size-4" />
            {t('format_detail_assets_empty')}
          </p>
        ) : null}
      </CardContent>
      {adding && (
        <CardFooter className="border-t">
          <form onSubmit={submit} className="flex w-full flex-col gap-3">
            <FieldGroup className="gap-3">
              <Field>
                <FieldLabel htmlFor="asset-path">
                  {t('format_detail_asset_file')}
                </FieldLabel>
                <div className="flex gap-2">
                  <Input
                    id="asset-path"
                    value={path}
                    onChange={(e) => setPath(e.target.value)}
                    placeholder={t('format_detail_asset_url_placeholder')}
                    maxLength={2000}
                    required
                    className="h-10 min-w-0 flex-1 md:h-8"
                  />
                  <input
                    ref={fileInput}
                    type="file"
                    accept={ASSET_FILE_TYPES}
                    onChange={pickFile}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 md:h-8"
                    disabled={uploading}
                    onClick={() => fileInput.current?.click()}
                  >
                    {uploading ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <UploadIcon data-icon="inline-start" />
                    )}
                    {t('format_detail_asset_upload')}
                  </Button>
                </div>
              </Field>
              {mayPreview(path) ? (
                <MediaThumb
                  key={path}
                  url={path.trim()}
                  className="h-28 w-20 rounded-md border"
                />
              ) : null}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="asset-label">
                    {t('format_detail_asset_label')}
                  </FieldLabel>
                  <Input
                    id="asset-label"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder={t('format_detail_asset_label_placeholder')}
                    maxLength={200}
                    required
                    className="h-10 md:h-8"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="asset-kind">
                    {t('format_detail_asset_kind')}
                  </FieldLabel>
                  <Input
                    id="asset-kind"
                    value={kind}
                    onChange={(e) => setKind(e.target.value)}
                    placeholder={t('format_detail_asset_kind_placeholder')}
                    maxLength={40}
                    className="h-10 md:h-8"
                  />
                </Field>
              </div>
            </FieldGroup>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                className="h-10 md:h-8"
                onClick={reset}
              >
                {t('cancel')}
              </Button>
              <Button
                type="submit"
                className="h-10 md:h-8"
                disabled={busy || uploading || !label.trim() || !path.trim()}
              >
                {busy ? <Spinner data-icon="inline-start" /> : null}
                {t('format_detail_add')}
              </Button>
            </div>
          </form>
        </CardFooter>
      )}
      <MediaLightbox
        media={media}
        index={lightbox}
        onClose={() => setLightbox(null)}
      />
    </Card>
  );
};
