'use client';

import React, { FC, useCallback, useMemo, useState } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { toast } from 'sonner';
import copy from 'copy-to-clipboard';
import {
  ArrowLeftIcon,
  CheckIcon,
  CopyIcon,
  PlusIcon,
  RefreshCwIcon,
  SmartphoneIcon,
} from 'lucide-react';
import { useModals } from '@vibeschedule/frontend/components/layout/new-modal';
import { useFetch } from '@vibeschedule/helpers/utils/custom.fetch';
import { responseMessage } from '@vibeschedule/frontend/lib/response-message';
import { useT } from '@vibeschedule/react/translation/get.transation.service.client';
import { Button } from '@vibeschedule/frontend/components/ui/button';
import { Input } from '@vibeschedule/frontend/components/ui/input';
import { Spinner } from '@vibeschedule/frontend/components/ui/spinner';
import { Skeleton } from '@vibeschedule/frontend/components/ui/skeleton';
import { Switch } from '@vibeschedule/frontend/components/ui/switch';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@vibeschedule/frontend/components/ui/input-group';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@vibeschedule/frontend/components/ui/field';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@vibeschedule/frontend/components/ui/tooltip';
import {
  NativeSelect,
  NativeSelectOption,
} from '@vibeschedule/frontend/components/ui/native-select';
import { useUser } from '@vibeschedule/frontend/components/layout/user.context';
import {
  CHANNELS_KEY,
  useAppList,
} from '@vibeschedule/frontend/lib/shared-data';
import { cn } from '@vibeschedule/frontend/lib/utils';

interface CustomField {
  key: string;
  label: string;
  defaultValue?: string;
  validation: string;
  type: 'text' | 'password';
  hint?: string;
}

interface SocialProvider {
  identifier: string;
  name: string;
  toolTip?: string;
  customFields?: CustomField[];
}

// The consent URL of PfM, which sends the browser back to
// /integrations/social/postforme afterwards
const useConnectUrl = () => {
  const fetch = useFetch();
  const t = useT();
  return useCallback(
    async (identifier: string, fields?: Record<string, string>) => {
      const query = fields
        ? `?code=${encodeURIComponent(
            Buffer.from(JSON.stringify(fields)).toString('base64')
          )}`
        : '';
      const response = await fetch(
        `/integrations/social/${identifier}${query}`
      );
      const { url } = await response.json().catch(() => ({}));
      if (!response.ok || !url) {
        toast.error(t('could_not_connect_to_platform'));
        return null;
      }
      return url as string;
    },
    [fetch, t]
  );
};

const useConnect = () => {
  const connectUrl = useConnectUrl();
  return useCallback(
    async (identifier: string, fields?: Record<string, string>) => {
      const url = await connectUrl(identifier, fields);
      if (url) {
        window.location.href = url;
      }
      return !!url;
    },
    [connectUrl]
  );
};

const ProviderTitle: FC<{
  provider: SocialProvider;
  onBack: () => void;
}> = ({ provider, onBack }) => {
  const t = useT();
  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={onBack}
        aria-label={t('calendar_back')}
      >
        <ArrowLeftIcon />
      </Button>
      <img
        src={`/icons/platforms/${provider.identifier}.png`}
        alt=""
        className="size-6 rounded-full"
      />
      <span className="font-medium">{provider.name}</span>
    </div>
  );
};

// for an account that belongs to somebody else: the link goes to that person
const ConnectLink: FC<{
  provider: SocialProvider;
  url: string;
  onBack: () => void;
}> = ({ provider, url, onBack }) => {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const copyUrl = () => {
    copy(url);
    setCopied(true);
    toast.success(t('connect_link_copied'));
  };
  return (
    <div className="flex flex-col gap-4">
      <ProviderTitle provider={provider} onBack={onBack} />
      <Field>
        <FieldLabel htmlFor="connect-link">{t('connect_link_title')}</FieldLabel>
        <InputGroup className="h-10 md:h-9">
          <InputGroupInput
            id="connect-link"
            value={url}
            readOnly
            onFocus={(e) => e.currentTarget.select()}
            className="font-mono text-xs"
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-xs"
              onClick={copyUrl}
              aria-label={t('connect_link_copy')}
            >
              {copied ? <CheckIcon /> : <CopyIcon />}
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        <FieldDescription>{t('connect_link_hint')}</FieldDescription>
      </Field>
      <Button className="h-10 md:h-9" onClick={copyUrl}>
        {copied ? (
          <CheckIcon data-icon="inline-start" />
        ) : (
          <CopyIcon data-icon="inline-start" />
        )}
        {copied ? t('connect_link_copied') : t('connect_link_copy')}
      </Button>
    </div>
  );
};

const toRegex = (validation: string) => {
  const parts = validation.split('/');
  return new RegExp(parts.slice(1, -1).join('/'), parts.pop());
};

const CustomFieldsForm: FC<{
  provider: SocialProvider;
  onBack: () => void;
}> = ({ provider, onBack }) => {
  const t = useT();
  const connect = useConnect();
  const fields = provider.customFields || [];
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.key, f.defaultValue || '']))
  );
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const invalid = useMemo(
    () =>
      Object.fromEntries(
        fields.map((f) => [
          f.key,
          !values[f.key] || !toRegex(f.validation).test(values[f.key]),
        ])
      ),
    [fields, values]
  );

  const submit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setTouched(true);
      if (Object.values(invalid).some(Boolean)) {
        return;
      }
      setBusy(true);
      if (!(await connect(provider.identifier, values))) {
        setBusy(false);
      }
    },
    [invalid, connect, provider.identifier, values]
  );

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <ProviderTitle provider={provider} onBack={onBack} />
      <FieldGroup className="gap-4">
        {fields.map((field) => {
          const showError = touched && invalid[field.key];
          return (
            <Field key={field.key} data-invalid={showError || undefined}>
              <FieldLabel htmlFor={`custom-${field.key}`}>
                {field.label}
              </FieldLabel>
              <Input
                id={`custom-${field.key}`}
                type={field.type === 'text' ? 'text' : 'password'}
                value={values[field.key]}
                onChange={(e) =>
                  setValues((v) => ({ ...v, [field.key]: e.target.value }))
                }
                autoComplete="off"
                aria-invalid={showError || undefined}
                className="h-10 md:h-9"
              />
              {!!field.hint && (
                <FieldDescription>{field.hint}</FieldDescription>
              )}
              {showError && (
                <FieldError>
                  {t('field_is_invalid', { field: field.label })}
                </FieldError>
              )}
            </Field>
          );
        })}
      </FieldGroup>
      <Button type="submit" disabled={busy} className="h-10 md:h-9">
        {busy && <Spinner data-icon="inline-start" />}
        {t('connect')}
      </Button>
    </form>
  );
};

// A channel without a connection (pending.channel.ts) for an account we post
// to by hand where PfM does not reach, e.g. on a cloud phone: it is in the
// calendar and on /manual, nothing of it goes to the platform
const OfflineChannelForm: FC<{
  social: SocialProvider[];
  onBack: () => void;
  close?: () => void;
}> = ({ social, onBack, close }) => {
  const t = useT();
  const fetch = useFetch();
  const { mutate } = useSWRConfig();
  const { data: apps } = useAppList();
  const [platform, setPlatform] = useState(
    social.find((p) => p.identifier === 'tiktok')?.identifier ||
      social[0]?.identifier ||
      ''
  );
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [appId, setAppId] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const missingName = !name.trim();

  const submit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setTouched(true);
      if (missingName || !platform) {
        return;
      }
      setBusy(true);
      try {
        const response = await fetch('/integrations/offline', {
          method: 'POST',
          body: JSON.stringify({
            platform,
            name: name.trim(),
            username: username.trim().replace(/^@+/, '') || null,
            appId: appId || null,
          }),
        });
        if (!response.ok) {
          toast.error(
            (await responseMessage(response)) || t('offline_channel_failed')
          );
          return;
        }
        toast.success(t('offline_channel_created'));
        await mutate(CHANNELS_KEY);
        close?.();
      } finally {
        setBusy(false);
      }
    },
    [missingName, platform, fetch, name, username, appId, t, mutate, close]
  );

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={onBack}
          aria-label={t('calendar_back')}
        >
          <ArrowLeftIcon />
        </Button>
        <SmartphoneIcon className="size-5 text-muted-foreground" />
        <span className="font-medium">{t('offline_channel_title')}</span>
      </div>
      <p className="text-sm text-muted-foreground">
        {t('offline_channel_add_description')}
      </p>
      <FieldGroup className="gap-4">
        <Field>
          <FieldLabel htmlFor="offline-platform">
            {t('offline_channel_platform')}
          </FieldLabel>
          <NativeSelect
            id="offline-platform"
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
            className="w-full"
          >
            {social.map((p) => (
              <NativeSelectOption key={p.identifier} value={p.identifier}>
                {p.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field data-invalid={(touched && missingName) || undefined}>
          <FieldLabel htmlFor="offline-name">
            {t('offline_channel_name')}
          </FieldLabel>
          <Input
            id="offline-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="off"
            aria-invalid={(touched && missingName) || undefined}
            className="h-10 md:h-9"
          />
          {touched && missingName && (
            <FieldError>{t('offline_channel_name_missing')}</FieldError>
          )}
        </Field>
        <Field>
          <FieldLabel htmlFor="offline-username">
            {t('offline_channel_username')}
          </FieldLabel>
          <InputGroup className="h-10 md:h-9">
            <InputGroupAddon>@</InputGroupAddon>
            <InputGroupInput
              id="offline-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="off"
            />
          </InputGroup>
          <FieldDescription>{t('offline_channel_username_hint')}</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="offline-app">{t('offline_channel_app')}</FieldLabel>
          <NativeSelect
            id="offline-app"
            value={appId}
            onChange={(e) => setAppId(e.target.value)}
            className="w-full"
          >
            <NativeSelectOption value="">
              {t('offline_channel_no_app')}
            </NativeSelectOption>
            {(apps || []).map((app) => (
              <NativeSelectOption key={app.id} value={app.id}>
                {app.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      </FieldGroup>
      <Button type="submit" disabled={busy} className="h-10 md:h-9">
        {busy && <Spinner data-icon="inline-start" />}
        {t('offline_channel_create')}
      </Button>
    </form>
  );
};

export const AddProviderComponent: FC<{ close?: () => void }> = ({
  close,
}) => {
  const t = useT();
  const fetch = useFetch();
  const user = useUser();
  const connectUrl = useConnectUrl();
  const [offline, setOffline] = useState(false);
  const [selected, setSelected] = useState<SocialProvider | null>(null);
  const [connecting, setConnecting] = useState<string | null>(null);
  const [share, setShare] = useState(false);
  const [shared, setShared] = useState<{
    provider: SocialProvider;
    url: string;
  } | null>(null);
  const { data, isLoading } = useSWR('/integrations', async (path: string) =>
    (await fetch(path)).json()
  );
  const social: SocialProvider[] = data?.social || [];

  const select = useCallback(
    (item: SocialProvider) => async () => {
      // Bluesky asks for a handle and an app password, there is no link
      if (item.customFields?.length) {
        setSelected(item);
        return;
      }
      setConnecting(item.identifier);
      const url = await connectUrl(item.identifier);
      if (url && !share) {
        window.location.href = url;
        return;
      }
      setConnecting(null);
      if (url) {
        setShared({ provider: item, url });
      }
    },
    [connectUrl, share]
  );

  if (shared) {
    return (
      <ConnectLink
        provider={shared.provider}
        url={shared.url}
        onBack={() => setShared(null)}
      />
    );
  }

  if (selected) {
    return (
      <CustomFieldsForm provider={selected} onBack={() => setSelected(null)} />
    );
  }

  if (offline) {
    return (
      <OfflineChannelForm
        social={social}
        onBack={() => setOffline(false)}
        close={close}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        {t('calendar_add_channel_description')}
      </p>
      <Field orientation="horizontal" className="rounded-lg border p-3">
        <FieldContent>
          <FieldLabel htmlFor="connect-share">
            {t('connect_link_switch')}
          </FieldLabel>
          <FieldDescription>
            {t('connect_link_switch_description')}
          </FieldDescription>
        </FieldContent>
        <Switch
          id="connect-share"
          checked={share}
          onCheckedChange={setShare}
        />
      </Field>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {isLoading
          ? Array.from({ length: 9 }, (_, i) => (
              <Skeleton key={i} className="h-14 rounded-lg" />
            ))
          : social.map((item) => (
              <button
                key={item.identifier}
                type="button"
                onClick={select(item)}
                disabled={!!connecting}
                className={cn(
                  'flex h-14 items-center gap-3 rounded-lg border bg-card px-3 text-start text-sm font-medium transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60',
                  connecting === item.identifier && 'bg-muted'
                )}
              >
                <img
                  src={`/icons/platforms/${item.identifier}.png`}
                  alt=""
                  className="size-7 shrink-0 rounded-full"
                />
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                {connecting === item.identifier && <Spinner />}
              </button>
            ))}
      </div>
      {user?.role === 'ADMIN' && (
        <button
          type="button"
          onClick={() => setOffline(true)}
          disabled={!!connecting || isLoading}
          className="flex items-center gap-3 rounded-lg border border-dashed p-3 text-start transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
        >
          <SmartphoneIcon className="size-5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">
              {t('offline_channel_add')}
            </span>
            <span className="block text-xs text-muted-foreground">
              {t('offline_channel_add_hint')}
            </span>
          </span>
        </button>
      )}
    </div>
  );
};

export const useAddProvider = () => {
  const modal = useModals();
  const t = useT();
  return useCallback(() => {
    modal.openModal({
      title: t('add_channel'),
      size: 'lg',
      withCloseButton: true,
      children: (close) => <AddProviderComponent close={close} />,
    });
  }, [modal, t]);
};

// asks PfM for the connected accounts and adds, updates or disables channels
export const useSyncChannels = (onDone: () => void) => {
  const fetch = useFetch();
  const t = useT();
  const [syncing, setSyncing] = useState(false);
  const sync = useCallback(async () => {
    setSyncing(true);
    try {
      const response = await fetch('/integrations/sync', { method: 'POST' });
      if (!response.ok) {
        toast.error(t('channel_sync_failed'));
        return;
      }
      const { total, added, disabled } = await response.json();
      toast.success(t('channel_sync_done', { total, added, disabled }));
      onDone();
    } finally {
      setSyncing(false);
    }
  }, [fetch, t, onDone]);
  return { sync, syncing };
};

export const AddProviderButton: FC<{
  update: () => void;
  className?: string;
}> = ({ update, className }) => {
  const add = useAddProvider();
  const t = useT();
  const { sync, syncing } = useSyncChannels(update);

  return (
    <div className={cn('flex gap-2', className)}>
      <Button variant="outline" className="h-9 flex-1 md:h-8" onClick={add}>
        <PlusIcon data-icon="inline-start" />
        {t('add_channel')}
      </Button>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="outline"
              size="icon"
              className="size-9 md:size-8"
              onClick={sync}
              disabled={syncing}
              aria-label={t('sync_channels')}
            />
          }
        >
          {syncing ? <Spinner /> : <RefreshCwIcon />}
        </TooltipTrigger>
        <TooltipContent>{t('sync_channels')}</TooltipContent>
      </Tooltip>
    </div>
  );
};
