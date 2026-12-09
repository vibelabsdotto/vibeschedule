'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useT } from '@vibeschedule/react/translation/get.transation.service.client';
import { Button } from '@vibeschedule/frontend/components/ui/button';
import { Input } from '@vibeschedule/frontend/components/ui/input';
import { Textarea } from '@vibeschedule/frontend/components/ui/textarea';
import { Spinner } from '@vibeschedule/frontend/components/ui/spinner';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@vibeschedule/frontend/components/ui/field';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@vibeschedule/frontend/components/ui/sheet';
import {
  FORMAT_KINDS,
  FORMAT_LIFECYCLES,
  FormatDetail,
  FormatDetailApi,
  FormatKind,
  FormatLifecycle,
  kindLabelKey,
  lifecycleLabelKey,
  useDetailApps,
} from '@vibeschedule/frontend/components/formats/detail/detail.data';
import {
  ChoiceSelect,
  useAction,
} from '@vibeschedule/frontend/components/formats/detail/detail.ui';

const NONE = '__none';

/** name, description, app, medium, language and lifecycle of a format */
export const MetadataSheet = ({
  format,
  api,
  open,
  onClose,
}: {
  format: FormatDetail;
  api: FormatDetailApi;
  open: boolean;
  onClose: () => void;
}) => {
  const t = useT();
  const { data: apps } = useDetailApps();
  const { busy, run } = useAction();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [appId, setAppId] = useState(NONE);
  const [kind, setKind] = useState(NONE);
  const [language, setLanguage] = useState('');
  const [lifecycle, setLifecycle] = useState<FormatLifecycle>('ACTIVE');
  const [retiredReason, setRetiredReason] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(format.name);
    setDescription(format.description || '');
    setAppId(format.app?.id || NONE);
    setKind(format.kind || NONE);
    setLanguage(format.language || '');
    setLifecycle(format.lifecycle);
    setRetiredReason(format.retiredReason || '');
    // fill the form when it opens, not on every refetch behind it
  }, [open]);

  const appItems = useMemo(
    () => [
      { value: NONE, label: t('format_detail_no_app') },
      ...(apps || []).map((a) => ({ value: a.id, label: a.name })),
    ],
    [apps, t]
  );
  const kindItems = [
    { value: NONE, label: t('format_detail_kind_none') },
    ...FORMAT_KINDS.map((k) => ({ value: k, label: t(kindLabelKey[k]) })),
  ];
  const lifecycleItems = FORMAT_LIFECYCLES.map((l) => ({
    value: l,
    label: t(lifecycleLabelKey[l]),
  }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await run(
      () =>
        api.update({
          name: name.trim(),
          description: description.trim() || null,
          appId: appId === NONE ? null : appId,
          kind: kind === NONE ? null : (kind as FormatKind),
          language: language.trim() || null,
          lifecycle,
          retiredReason:
            lifecycle === 'RETIRED' ? retiredReason.trim() || null : null,
        }),
      t('format_detail_saved')
    );
    if (ok) onClose();
  };

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <SheetHeader>
            <SheetTitle>{t('format_detail_edit_meta')}</SheetTitle>
            <SheetDescription>
              {t('format_detail_edit_meta_description')}
            </SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4">
            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor="format-meta-name">
                  {t('format_detail_name')}
                </FieldLabel>
                <Input
                  id="format-meta-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  maxLength={120}
                  className="h-10 md:h-8"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="format-meta-description">
                  {t('format_detail_description')}
                </FieldLabel>
                <Textarea
                  id="format-meta-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t('format_detail_description_placeholder')}
                  maxLength={2000}
                  rows={3}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="format-meta-app">
                  {t('format_detail_app')}
                </FieldLabel>
                <ChoiceSelect
                  id="format-meta-app"
                  value={appId}
                  items={appItems}
                  onChange={setAppId}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field>
                  <FieldLabel htmlFor="format-meta-kind">
                    {t('format_detail_kind')}
                  </FieldLabel>
                  <ChoiceSelect
                    id="format-meta-kind"
                    value={kind}
                    items={kindItems}
                    onChange={setKind}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="format-meta-language">
                    {t('format_detail_language')}
                  </FieldLabel>
                  <Input
                    id="format-meta-language"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    placeholder={t('format_detail_language_placeholder')}
                    maxLength={16}
                    className="h-10 md:h-8"
                  />
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="format-meta-lifecycle">
                  {t('format_detail_lifecycle')}
                </FieldLabel>
                <ChoiceSelect
                  id="format-meta-lifecycle"
                  value={lifecycle}
                  items={lifecycleItems}
                  onChange={(v) => setLifecycle(v as FormatLifecycle)}
                />
                <FieldDescription>
                  {t('format_detail_lifecycle_hint')}
                </FieldDescription>
              </Field>
              {lifecycle === 'RETIRED' && (
                <Field>
                  <FieldLabel htmlFor="format-meta-retired">
                    {t('format_detail_retired_reason')}
                  </FieldLabel>
                  <Textarea
                    id="format-meta-retired"
                    value={retiredReason}
                    onChange={(e) => setRetiredReason(e.target.value)}
                    placeholder={t('format_detail_retired_reason_placeholder')}
                    maxLength={500}
                    rows={2}
                  />
                </Field>
              )}
            </FieldGroup>
          </div>
          <SheetFooter className="flex-row justify-end border-t">
            <Button
              type="button"
              variant="ghost"
              className="h-10 md:h-8"
              onClick={onClose}
            >
              {t('cancel')}
            </Button>
            <Button
              type="submit"
              className="h-10 md:h-8"
              disabled={busy || !name.trim()}
            >
              {busy ? <Spinner data-icon="inline-start" /> : null}
              {t('save')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
};
