'use client';

import { FormEvent, ReactNode, useState } from 'react';
import { CheckIcon, ListChecksIcon, PencilIcon, PlusIcon, XIcon } from 'lucide-react';
import type { FormatSpec } from '@vibeschedule/helpers/formats/format.metrics';
import { useT } from '@vibeschedule/react/translation/get.transation.service.client';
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
  FieldGroup,
  FieldLabel,
} from '@vibeschedule/frontend/components/ui/field';
import { formatFull } from '@vibeschedule/frontend/components/formats/formats.ui';
import {
  AI_IMAGE_OPTIONS,
  aiImagesLabelKey,
  AiImages,
  FormatDetail,
  FormatDetailApi,
} from '@vibeschedule/frontend/components/formats/detail/detail.data';
import {
  ChoiceSelect,
  useAction,
} from '@vibeschedule/frontend/components/formats/detail/detail.ui';

const NONE = '__none';

interface SpecForm {
  minSlides: string;
  maxSlides: string;
  ctaSlide: string;
  aiImages: string;
  captionPattern: string;
  hitThreshold: string;
  checklist: string[];
}

const toForm = (spec: FormatSpec | null): SpecForm => ({
  minSlides: spec?.minSlides != null ? String(spec.minSlides) : '',
  maxSlides: spec?.maxSlides != null ? String(spec.maxSlides) : '',
  ctaSlide: spec?.ctaSlide || '',
  aiImages: spec?.aiImages || NONE,
  captionPattern: spec?.captionPattern || '',
  hitThreshold: spec?.hitThreshold != null ? String(spec.hitThreshold) : '',
  checklist: spec?.checklist?.length ? [...spec.checklist] : [],
});

const number = (value: string) => {
  const n = Number(value);
  return value.trim() && Number.isFinite(n) ? Math.floor(n) : null;
};

const toSpec = (form: SpecForm): FormatSpec => ({
  minSlides: number(form.minSlides),
  maxSlides: number(form.maxSlides),
  ctaSlide: form.ctaSlide.trim() || null,
  aiImages: form.aiImages === NONE ? null : (form.aiImages as AiImages),
  captionPattern: form.captionPattern.trim() || null,
  hitThreshold: number(form.hitThreshold),
  checklist: form.checklist.map((item) => item.trim()).filter(Boolean),
});

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0">
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="text-sm break-words whitespace-pre-line">{children}</dd>
  </div>
);

/** Slides, CTA, AI images, hit threshold, caption pattern and QA checklist */
export const SpecCard = ({
  format,
  api,
}: {
  format: FormatDetail;
  api: FormatDetailApi;
}) => {
  const t = useT();
  const { busy, run } = useAction();
  const [form, setForm] = useState<SpecForm | null>(null);
  const [newItem, setNewItem] = useState('');
  const spec = format.spec;
  const set = (patch: Partial<SpecForm>) =>
    setForm((current) => (current ? { ...current, ...patch } : current));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const checklist = newItem.trim()
      ? [...form.checklist, newItem.trim()]
      : form.checklist;
    const ok = await run(
      () => api.update({ spec: toSpec({ ...form, checklist }) }),
      t('format_detail_saved')
    );
    if (ok) {
      setForm(null);
      setNewItem('');
    }
  };

  const slides =
    spec?.minSlides != null || spec?.maxSlides != null
      ? spec.minSlides != null &&
        spec.maxSlides != null &&
        spec.minSlides !== spec.maxSlides
        ? t('format_detail_slides_range', {
            min: spec.minSlides,
            max: spec.maxSlides,
          })
        : t('format_detail_slides_exact', {
            count: (spec.minSlides ?? spec.maxSlides)!,
          })
      : null;
  const dash = <span className="text-muted-foreground">—</span>;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('format_detail_spec_title')}</CardTitle>
        <CardDescription>{t('format_detail_spec_description')}</CardDescription>
        {!form && (
          <CardAction>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setForm(toForm(spec))}
              aria-label={t('format_detail_spec_edit')}
              title={t('format_detail_spec_edit')}
            >
              <PencilIcon />
            </Button>
          </CardAction>
        )}
      </CardHeader>
      {form ? (
        <form onSubmit={save} className="flex flex-col gap-4">
          <CardContent>
            <FieldGroup className="gap-4">
              <div className="grid grid-cols-2 gap-3">
                <Field>
                  <FieldLabel htmlFor="spec-min">
                    {t('format_detail_spec_min_slides')}
                  </FieldLabel>
                  <Input
                    id="spec-min"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={form.minSlides}
                    onChange={(e) => set({ minSlides: e.target.value })}
                    className="h-10 tabular-nums md:h-8"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="spec-max">
                    {t('format_detail_spec_max_slides')}
                  </FieldLabel>
                  <Input
                    id="spec-max"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={form.maxSlides}
                    onChange={(e) => set({ maxSlides: e.target.value })}
                    className="h-10 tabular-nums md:h-8"
                  />
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="spec-cta">
                  {t('format_detail_spec_cta')}
                </FieldLabel>
                <Input
                  id="spec-cta"
                  value={form.ctaSlide}
                  onChange={(e) => set({ ctaSlide: e.target.value })}
                  placeholder={t('format_detail_spec_cta_placeholder')}
                  maxLength={500}
                  className="h-10 md:h-8"
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field>
                  <FieldLabel htmlFor="spec-ai">
                    {t('format_detail_spec_ai')}
                  </FieldLabel>
                  <ChoiceSelect
                    id="spec-ai"
                    value={form.aiImages}
                    onChange={(aiImages) => set({ aiImages })}
                    items={[
                      { value: NONE, label: t('format_detail_spec_unset') },
                      ...AI_IMAGE_OPTIONS.map((v) => ({
                        value: v,
                        label: t(aiImagesLabelKey[v]),
                      })),
                    ]}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="spec-hit">
                    {t('format_detail_spec_hit')}
                  </FieldLabel>
                  <Input
                    id="spec-hit"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={form.hitThreshold}
                    onChange={(e) => set({ hitThreshold: e.target.value })}
                    placeholder={formatFull(format.hitThreshold)}
                    className="h-10 tabular-nums md:h-8"
                  />
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="spec-caption">
                  {t('format_detail_spec_caption')}
                </FieldLabel>
                <Textarea
                  id="spec-caption"
                  value={form.captionPattern}
                  onChange={(e) => set({ captionPattern: e.target.value })}
                  placeholder={t('format_detail_spec_caption_placeholder')}
                  maxLength={2000}
                  rows={3}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="spec-check-new">
                  {t('format_detail_spec_checklist')}
                </FieldLabel>
                <ul className="flex flex-col gap-1.5">
                  {form.checklist.map((item, i) => (
                    <li key={i} className="flex items-center gap-1.5">
                      <Input
                        value={item}
                        onChange={(e) =>
                          set({
                            checklist: form.checklist.map((v, j) =>
                              j === i ? e.target.value : v
                            ),
                          })
                        }
                        maxLength={500}
                        aria-label={t('format_detail_spec_checklist_item', {
                          number: i + 1,
                        })}
                        className="h-10 md:h-8"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() =>
                          set({
                            checklist: form.checklist.filter((_, j) => j !== i),
                          })
                        }
                        aria-label={t('format_detail_remove')}
                        title={t('format_detail_remove')}
                      >
                        <XIcon />
                      </Button>
                    </li>
                  ))}
                  <li className="flex items-center gap-1.5">
                    <Input
                      id="spec-check-new"
                      value={newItem}
                      onChange={(e) => setNewItem(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (!newItem.trim()) return;
                          set({ checklist: [...form.checklist, newItem.trim()] });
                          setNewItem('');
                        }
                      }}
                      placeholder={t('format_detail_spec_checklist_placeholder')}
                      maxLength={500}
                      className="h-10 md:h-8"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      disabled={!newItem.trim()}
                      onClick={() => {
                        set({ checklist: [...form.checklist, newItem.trim()] });
                        setNewItem('');
                      }}
                      aria-label={t('format_detail_add')}
                      title={t('format_detail_add')}
                    >
                      <PlusIcon />
                    </Button>
                  </li>
                </ul>
              </Field>
            </FieldGroup>
          </CardContent>
          <CardFooter className="justify-end gap-2 border-t">
            <Button
              type="button"
              variant="ghost"
              className="h-10 md:h-8"
              onClick={() => {
                setForm(null);
                setNewItem('');
              }}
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
          <dl className="flex flex-col divide-y">
            <Row label={t('format_detail_spec_slides')}>{slides ?? dash}</Row>
            <Row label={t('format_detail_spec_cta')}>
              {spec?.ctaSlide || dash}
            </Row>
            <Row label={t('format_detail_spec_ai')}>
              {spec?.aiImages ? t(aiImagesLabelKey[spec.aiImages]) : dash}
            </Row>
            <Row label={t('format_detail_spec_hit')}>
              <span className="tabular-nums">
                {t('format_detail_spec_hit_value', {
                  value: formatFull(format.hitThreshold),
                })}
              </span>
              {spec?.hitThreshold == null && (
                <span className="text-muted-foreground">
                  {' '}
                  · {t('format_detail_spec_hit_default')}
                </span>
              )}
            </Row>
            <Row label={t('format_detail_spec_caption')}>
              {spec?.captionPattern || dash}
            </Row>
            <Row label={t('format_detail_spec_checklist')}>
              {spec?.checklist?.length ? (
                <ul className="mt-1 flex flex-col gap-1.5">
                  {spec.checklist.map((item, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                      <span className="min-w-0 flex-1">{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <ListChecksIcon className="size-4" />
                  {t('format_detail_spec_checklist_empty')}
                </span>
              )}
            </Row>
          </dl>
        </CardContent>
      )}
    </Card>
  );
};
