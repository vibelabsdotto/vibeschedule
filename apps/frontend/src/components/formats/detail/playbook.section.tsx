'use client';

import { FormEvent, useState } from 'react';
import {
  BookOpenIcon,
  ExternalLinkIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react';
import type { FormatResource } from '@vibeschedule/helpers/formats/format.metrics';
import { useT } from '@vibeschedule/react/translation/get.transation.service.client';
import { Badge } from '@vibeschedule/frontend/components/ui/badge';
import { Button } from '@vibeschedule/frontend/components/ui/button';
import { Input } from '@vibeschedule/frontend/components/ui/input';
import { Textarea } from '@vibeschedule/frontend/components/ui/textarea';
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
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@vibeschedule/frontend/components/ui/field';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@vibeschedule/frontend/components/ui/empty';
import {
  FormatDetail,
  FormatDetailApi,
  isHttpUrl,
  RESOURCE_KIND_OPTIONS,
  resourceKindLabelKey,
  ResourceKind,
} from '@vibeschedule/frontend/components/formats/detail/detail.data';
import {
  ChoiceSelect,
  CopyButton,
  formatDateTime,
  useAction,
} from '@vibeschedule/frontend/components/formats/detail/detail.ui';
import { MarkdownView } from '@vibeschedule/frontend/components/formats/detail/markdown.view';
import { SpecCard } from '@vibeschedule/frontend/components/formats/detail/spec.card';
import { AssetsCard } from '@vibeschedule/frontend/components/formats/detail/assets.card';

const PlaybookCard = ({
  format,
  api,
}: {
  format: FormatDetail;
  api: FormatDetailApi;
}) => {
  const t = useT();
  const { busy, run } = useAction();
  const [draft, setDraft] = useState<string | null>(null);
  const [changeNote, setChangeNote] = useState('');

  const edit = () => {
    setDraft(format.playbook || '');
    setChangeNote('');
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (draft === null) return;
    const ok = await run(
      () =>
        api.update({
          playbook: draft.trim() || null,
          ...(changeNote.trim() ? { changeNote: changeNote.trim() } : {}),
        }),
      t('format_detail_playbook_saved')
    );
    if (ok) setDraft(null);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('format_detail_playbook_title')}</CardTitle>
        <CardDescription>
          {format.playbookUpdatedAt
            ? t('format_detail_playbook_updated', {
                date: formatDateTime(format.playbookUpdatedAt),
              })
            : t('format_detail_playbook_description')}
        </CardDescription>
        {draft === null && format.hasPlaybook && (
          <CardAction>
            <Button
              variant="outline"
              size="sm"
              className="h-9 md:h-7"
              onClick={edit}
            >
              <PencilIcon data-icon="inline-start" />
              {t('format_detail_edit')}
            </Button>
          </CardAction>
        )}
      </CardHeader>
      {draft !== null ? (
        <form onSubmit={save} className="flex flex-col gap-4">
          <CardContent>
            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor="playbook-text" className="sr-only">
                  {t('format_detail_playbook_title')}
                </FieldLabel>
                <Textarea
                  id="playbook-text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={t('format_detail_playbook_placeholder')}
                  maxLength={50000}
                  rows={22}
                  autoFocus
                  className="min-h-80 font-mono text-xs leading-relaxed md:text-xs"
                />
                <FieldDescription>
                  {t('format_detail_playbook_markdown_hint')}
                </FieldDescription>
              </Field>
              {format.hasPlaybook && (
                <Field>
                  <FieldLabel htmlFor="playbook-note">
                    {t('format_detail_change_note')}
                  </FieldLabel>
                  <Input
                    id="playbook-note"
                    value={changeNote}
                    onChange={(e) => setChangeNote(e.target.value)}
                    placeholder={t('format_detail_change_note_placeholder')}
                    maxLength={500}
                    className="h-10 md:h-8"
                  />
                  <FieldDescription>
                    {t('format_detail_change_note_hint')}
                  </FieldDescription>
                </Field>
              )}
            </FieldGroup>
          </CardContent>
          <CardFooter className="justify-end gap-2 border-t">
            <Button
              type="button"
              variant="ghost"
              className="h-10 md:h-8"
              onClick={() => setDraft(null)}
            >
              {t('cancel')}
            </Button>
            <Button type="submit" className="h-10 md:h-8" disabled={busy}>
              {busy ? <Spinner data-icon="inline-start" /> : null}
              {t('save')}
            </Button>
          </CardFooter>
        </form>
      ) : (
        <CardContent>
          {format.hasPlaybook ? (
            <MarkdownView source={format.playbook || ''} />
          ) : (
            <Empty className="border border-dashed">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BookOpenIcon />
                </EmptyMedia>
                <EmptyTitle>{t('format_detail_playbook_empty_title')}</EmptyTitle>
                <EmptyDescription>
                  {t('format_detail_playbook_empty_description')}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button onClick={edit}>
                  <PencilIcon data-icon="inline-start" />
                  {t('format_detail_playbook_write')}
                </Button>
              </EmptyContent>
            </Empty>
          )}
        </CardContent>
      )}
    </Card>
  );
};

const NONE = '__none';

const ResourcesCard = ({
  format,
  api,
}: {
  format: FormatDetail;
  api: FormatDetailApi;
}) => {
  const t = useT();
  const { busy, run } = useAction();
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState('');
  const [value, setValue] = useState('');
  const [kind, setKind] = useState<string>(NONE);
  const resources = format.resources || [];

  const save = (next: FormatResource[], done: string) =>
    run(() => api.update({ resources: next.length ? next : null }), done);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const resource: FormatResource = {
      label: label.trim(),
      value: value.trim(),
      ...(kind !== NONE ? { kind: kind as ResourceKind } : {}),
    };
    if (await save([...resources, resource], t('format_detail_resource_added'))) {
      setAdding(false);
      setLabel('');
      setValue('');
      setKind(NONE);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('format_detail_resources_title')}</CardTitle>
        <CardDescription>
          {t('format_detail_resources_description')}
        </CardDescription>
        {!adding && (
          <CardAction>
            <Button
              variant="outline"
              size="sm"
              className="h-9 md:h-7"
              onClick={() => setAdding(true)}
            >
              <PlusIcon data-icon="inline-start" />
              {t('format_detail_add')}
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {resources.length ? (
          <ul className="flex flex-col divide-y rounded-lg border">
            {resources.map((resource, i) => (
              <li
                key={`${i}-${resource.label}`}
                className="flex items-center gap-2 px-3 py-2"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-sm font-medium">
                      {resource.label}
                    </span>
                    {resource.kind ? (
                      <Badge variant="outline" className="shrink-0">
                        {t(resourceKindLabelKey[resource.kind])}
                      </Badge>
                    ) : null}
                  </div>
                  <code
                    className="truncate font-mono text-xs text-muted-foreground"
                    title={resource.value}
                  >
                    {resource.value}
                  </code>
                </div>
                <CopyButton value={resource.value} />
                {isHttpUrl(resource.value) && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    nativeButton={false}
                    aria-label={t('format_detail_open')}
                    title={t('format_detail_open')}
                    render={
                      <a href={resource.value} target="_blank" rel="noreferrer" />
                    }
                  >
                    <ExternalLinkIcon />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={busy}
                  className="text-muted-foreground hover:text-destructive"
                  aria-label={t('format_detail_remove')}
                  title={t('format_detail_remove')}
                  onClick={() =>
                    save(
                      resources.filter((_, j) => j !== i),
                      t('format_detail_resource_removed')
                    )
                  }
                >
                  <Trash2Icon />
                </Button>
              </li>
            ))}
          </ul>
        ) : !adding ? (
          <p className="text-sm text-muted-foreground">
            {t('format_detail_resources_empty')}
          </p>
        ) : null}
      </CardContent>
      {adding && (
        <CardFooter className="border-t">
          <form onSubmit={submit} className="flex w-full flex-col gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_10rem]">
              <Field>
                <FieldLabel htmlFor="resource-label">
                  {t('format_detail_resource_label')}
                </FieldLabel>
                <Input
                  id="resource-label"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder={t('format_detail_resource_label_placeholder')}
                  maxLength={200}
                  required
                  autoFocus
                  className="h-10 md:h-8"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="resource-kind">
                  {t('format_detail_resource_kind')}
                </FieldLabel>
                <ChoiceSelect
                  id="resource-kind"
                  value={kind}
                  onChange={setKind}
                  items={[
                    { value: NONE, label: t('format_detail_spec_unset') },
                    ...RESOURCE_KIND_OPTIONS.map((k) => ({
                      value: k,
                      label: t(resourceKindLabelKey[k]),
                    })),
                  ]}
                />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="resource-value">
                {t('format_detail_resource_value')}
              </FieldLabel>
              <Textarea
                id="resource-value"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={t('format_detail_resource_value_placeholder')}
                maxLength={2000}
                required
                rows={2}
                className="font-mono text-xs md:text-xs"
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                className="h-10 md:h-8"
                onClick={() => setAdding(false)}
              >
                {t('cancel')}
              </Button>
              <Button
                type="submit"
                className="h-10 md:h-8"
                disabled={busy || !label.trim() || !value.trim()}
              >
                {busy ? <Spinner data-icon="inline-start" /> : null}
                {t('format_detail_add')}
              </Button>
            </div>
          </form>
        </CardFooter>
      )}
    </Card>
  );
};

/** Tab "Playbook & Regeln": how the format is made */
export const PlaybookSection = ({
  format,
  api,
}: {
  format: FormatDetail;
  api: FormatDetailApi;
}) => (
  <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
    <div className="flex min-w-0 flex-col gap-4">
      <PlaybookCard format={format} api={api} />
      <AssetsCard format={format} api={api} />
    </div>
    <div className="flex min-w-0 flex-col gap-4">
      <SpecCard format={format} api={api} />
      <ResourcesCard format={format} api={api} />
    </div>
  </div>
);
