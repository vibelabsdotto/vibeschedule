import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  addAsset,
  addLog,
  Api,
  createFormat,
  deleteAsset,
  deleteLog,
  detailQuery,
  formatFields,
  mergeFormats,
  parseJsonFlag,
  pinReference,
  showFormat,
  unpinReference,
  updateFormat,
} from './formats';

const FORMATS = [
  { id: 'f1', name: 'Storytime' },
  { id: 'f2', name: 'After-her' },
];

// records every request, answers the format list and uploads
function fakeApi() {
  const calls: { path: string; method: string; body?: unknown }[] = [];
  const uploads: string[] = [];
  const api: Api = {
    apiUrl: () => 'https://vibeschedule.vibelabs.to/api',
    uploadFile: async (file) => {
      uploads.push(file);
      return { path: 'https://vibeschedule-media.vibelabs.to/upload/file.png' };
    },
    request: async (path, init = {}) => {
      if (path === '/formats' && !init.method) return FORMATS;
      calls.push({ path, method: init.method || 'GET', body: init.body });
      if (path === '/upload-from-url') {
        return { path: 'https://vibeschedule-media.vibelabs.to/upload/copy.png' };
      }
      return { ok: true };
    },
  };
  return { api, calls, uploads };
}

const noApp = async (value: string): Promise<string> => {
  throw new Error(`unexpected app lookup ${value}`);
};
const apps = async (value: string) => (value === 'UBulk' ? 'app1' : 'x');

test('update sends only the fields that were passed', async () => {
  assert.deepEqual(await formatFields({ lifecycle: 'Paused' }, noApp), {
    lifecycle: 'PAUSED',
  });
  assert.deepEqual(await formatFields({}, noApp), {});
});

test('kind, lifecycle and app: case-insensitive, none clears', async () => {
  assert.deepEqual(
    await formatFields(
      { kind: 'UGC', lifecycle: 'retired', app: 'UBulk', language: ' de ' },
      apps
    ),
    { kind: 'UGC', lifecycle: 'RETIRED', appId: 'app1', language: 'de' }
  );
  assert.deepEqual(
    await formatFields({ kind: 'none', app: 'None', language: '' }, noApp),
    { kind: null, appId: null, language: null }
  );
  await assert.rejects(
    formatFields({ kind: 'carousel' }, noApp),
    /--kind muss photo, video oder ugc sein, nicht "carousel"/
  );
  await assert.rejects(
    formatFields({ lifecycle: 'done' }, noApp),
    /--lifecycle muss idea, testing, active, paused oder retired sein/
  );
});

test('"" clears description, retired reason and playbook', async () => {
  assert.deepEqual(
    await formatFields(
      { description: '', retiredReason: '', playbook: '' },
      noApp
    ),
    { description: null, retiredReason: null, playbook: null }
  );
});

test('--playbook-file reads the markdown file', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'vibeschedule-cli-'));
  const file = join(dir, 'playbook.md');
  writeFileSync(file, '# Hook\n\nKürzer als 6 Wörter.\n');
  assert.deepEqual(
    await formatFields({ playbookFile: file, changeNote: 'Hook kürzer' }, noApp),
    { playbook: '# Hook\n\nKürzer als 6 Wörter.\n', changeNote: 'Hook kürzer' }
  );
  await assert.rejects(
    formatFields({ playbookFile: join(dir, 'fehlt.md') }, noApp),
    /--playbook-file .*fehlt\.md nicht lesbar \(ENOENT\)/
  );
  await assert.rejects(
    formatFields({ playbook: 'a', playbookFile: file }, noApp),
    /schließen sich aus/
  );
});

test('--change-note only goes with a new playbook', async () => {
  await assert.rejects(
    formatFields({ changeNote: 'warum' }, noApp),
    /--change-note gehört zu --playbook/
  );
});

test('--spec takes a JSON object, --resources a JSON array, none clears', () => {
  assert.deepEqual(parseJsonFlag('{"hitThreshold": 10000}', '--spec', 'object'), {
    hitThreshold: 10000,
  });
  assert.equal(parseJsonFlag('none', '--spec', 'object'), null);
  assert.throws(
    () => parseJsonFlag('{hitThreshold: 1}', '--spec', 'object'),
    /--spec ist kein gültiges JSON/
  );
  assert.throws(
    () => parseJsonFlag('[1]', '--spec', 'object'),
    /--spec muss ein JSON-Objekt sein/
  );
  assert.deepEqual(
    parseJsonFlag('[{"label":"Skript","value":"https://x"}]', '--resources', 'array'),
    [{ label: 'Skript', value: 'https://x' }]
  );
  assert.equal(parseJsonFlag('NONE', '--resources', 'array'), null);
  assert.throws(
    () => parseJsonFlag('{"label":"x"}', '--resources', 'array'),
    /--resources muss ein JSON-Array sein/
  );
});

test('detail query checks days and hit threshold', () => {
  assert.equal(detailQuery({}).toString(), '');
  assert.equal(
    detailQuery({ days: 90, hitThreshold: 5000 }).toString(),
    'days=90&hitThreshold=5000'
  );
  assert.throws(() => detailQuery({ days: 366 }), /1 bis 365/);
  assert.throws(() => detailQuery({ days: 0 }), /1 bis 365/);
  assert.throws(() => detailQuery({ hitThreshold: 0.5 }), /ganze Zahl ab 1/);
});

test('formats:show resolves the name and passes the query', async () => {
  const { api, calls } = fakeApi();
  await showFormat(api, 'storytime', { days: 7, hitThreshold: 2000 });
  assert.deepEqual(calls, [
    { path: '/formats/f1?days=7&hitThreshold=2000', method: 'GET', body: undefined },
  ]);
  await assert.rejects(showFormat(api, 'Unbekannt', {}), /Format "Unbekannt" nicht gefunden/);
});

test('formats:update keeps name and description when only the playbook changes', async () => {
  const { api, calls } = fakeApi();
  await updateFormat(
    api,
    'After-her',
    { playbook: 'neu', changeNote: 'Hook kürzer' },
    noApp
  );
  assert.deepEqual(calls, [
    {
      path: '/formats/f2',
      method: 'PUT',
      body: { playbook: 'neu', changeNote: 'Hook kürzer' },
    },
  ]);
  await assert.rejects(updateFormat(api, 'f2', {}, noApp), /Nichts zu ändern/);
});

test('formats:create sends the name with the passed fields', async () => {
  const { api, calls } = fakeApi();
  await createFormat(api, { name: 'Neu', kind: 'photo', app: 'UBulk' }, apps);
  assert.deepEqual(calls, [
    {
      path: '/formats',
      method: 'POST',
      body: { name: 'Neu', appId: 'app1', kind: 'PHOTO' },
    },
  ]);
});

test('formats:log and log-delete', async () => {
  const { api, calls } = fakeApi();
  await addLog(api, 'Storytime', { body: 'Hook mit Zahl gewinnt' });
  await addLog(api, 'f1', {
    body: 'A/B fertig',
    kind: 'Test-Result',
    postUrl: 'https://www.tiktok.com/@x/video/1',
  });
  await deleteLog(api, 'Storytime', 'log 1');
  assert.deepEqual(calls, [
    {
      path: '/formats/f1/logs',
      method: 'POST',
      body: { kind: 'LEARNING', body: 'Hook mit Zahl gewinnt' },
    },
    {
      path: '/formats/f1/logs',
      method: 'POST',
      body: {
        kind: 'TEST_RESULT',
        body: 'A/B fertig',
        postUrl: 'https://www.tiktok.com/@x/video/1',
      },
    },
    { path: '/formats/f1/logs/log%201', method: 'DELETE', body: undefined },
  ]);
  await assert.rejects(addLog(api, 'f1', { body: 'x', kind: 'idea' }), /--kind muss learning/);
  await assert.rejects(addLog(api, 'f1', { body: '  ' }), /Text des Eintrags fehlt/);
});

test('formats:asset-add uploads a local file, label defaults to its name', async () => {
  const { api, calls, uploads } = fakeApi();
  await addAsset(api, 'Storytime', './assets/overlay.png', { kind: 'Overlay' });
  assert.deepEqual(uploads, ['./assets/overlay.png']);
  assert.deepEqual(calls, [
    {
      path: '/formats/f1/assets',
      method: 'POST',
      body: {
        label: 'overlay.png',
        path: 'https://vibeschedule-media.vibelabs.to/upload/file.png',
        kind: 'overlay',
      },
    },
  ]);
});

test('formats:asset-add copies a foreign URL to R2 and keeps our own', async () => {
  const { api, calls, uploads } = fakeApi();
  await addAsset(api, 'f1', 'https://cdn.example.com/x/vorlage%201.png', {});
  await addAsset(api, 'f1', 'https://vibeschedule-media.vibelabs.to/upload/a.mp4', {
    label: 'Video',
  });
  await addAsset(api, 'f1', 'https://drive.google.com/drive/folders/abc', {
    label: 'Ordner',
    upload: false,
  });
  assert.deepEqual(uploads, []);
  assert.deepEqual(calls, [
    {
      path: '/upload-from-url',
      method: 'POST',
      body: { url: 'https://cdn.example.com/x/vorlage%201.png' },
    },
    {
      path: '/formats/f1/assets',
      method: 'POST',
      body: {
        label: 'vorlage 1.png',
        path: 'https://vibeschedule-media.vibelabs.to/upload/copy.png',
      },
    },
    {
      path: '/formats/f1/assets',
      method: 'POST',
      body: {
        label: 'Video',
        path: 'https://vibeschedule-media.vibelabs.to/upload/a.mp4',
      },
    },
    {
      path: '/formats/f1/assets',
      method: 'POST',
      body: { label: 'Ordner', path: 'https://drive.google.com/drive/folders/abc' },
    },
  ]);
  await assert.rejects(
    addAsset(api, 'f1', './a.png', { upload: false }),
    /--no-upload geht nur mit einer URL/
  );
  await assert.rejects(
    addAsset(api, 'f1', './a.png', { kind: 'font' }),
    /--kind muss reference, overlay, template oder other sein/
  );
  await deleteAsset(api, 'f1', 'a1');
  assert.deepEqual(calls.at(-1), {
    path: '/formats/f1/assets/a1',
    method: 'DELETE',
    body: undefined,
  });
});

test('formats:pin and unpin', async () => {
  const { api, calls } = fakeApi();
  await pinReference(api, 'Storytime', 'ch1', 'https://www.tiktok.com/@x/photo/7', 'Hook');
  await pinReference(api, 'Storytime', 'ch1', '7');
  await unpinReference(api, 'Storytime', 'r1');
  assert.deepEqual(calls, [
    {
      path: '/formats/f1/references',
      method: 'PUT',
      body: {
        integrationId: 'ch1',
        post: 'https://www.tiktok.com/@x/photo/7',
        note: 'Hook',
      },
    },
    {
      path: '/formats/f1/references',
      method: 'PUT',
      body: { integrationId: 'ch1', post: '7' },
    },
    { path: '/formats/f1/references/r1', method: 'DELETE', body: undefined },
  ]);
});

test('formats:merge posts the source to the target', async () => {
  const { api, calls } = fakeApi();
  await mergeFormats(api, 'after-her', 'Storytime');
  assert.deepEqual(calls, [
    { path: '/formats/f1/merge', method: 'POST', body: { sourceFormatId: 'f2' } },
  ]);
  await assert.rejects(mergeFormats(api, 'f1', 'Storytime'), /dasselbe Format/);
});
