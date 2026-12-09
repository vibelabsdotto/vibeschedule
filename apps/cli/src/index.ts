import { readFileSync } from 'node:fs';
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import { apiUrl, request, uploadFile, uploadPostMedia } from './api';
import { channelQuery } from './filter';
import {
  addAsset,
  addLog,
  createFormat,
  deleteAsset,
  deleteLog,
  formatId,
  mergeFormats,
  pinReference,
  showFormat,
  unpinReference,
  updateFormat,
} from './formats';
import { buildPost } from './posts';
import { idList, resolveId } from './resolve';

const print = (data: unknown) => console.log(JSON.stringify(data, null, 2));
const enc = encodeURIComponent;

const userOption = {
  describe:
    'Nur Kanäle, für die dieser Nutzer zuständig ist (Nutzer-ID), auch die seiner betreuten Clipper',
  type: 'string',
} as const;

const clippersOption = {
  describe: 'Kanäle von Clippern einbeziehen (--no-clippers lässt sie weg)',
  type: 'boolean',
  default: true,
} as const;

const onlyClippersOption = {
  describe: 'Nur Kanäle von Clippern (mit --user: die der betreuten Clipper)',
  type: 'boolean',
  default: false,
} as const;

const api = { request, uploadFile, apiUrl };

// formats:create and formats:update, only passed options go to the API
const formatFieldOptions = {
  description: {
    alias: 'd',
    describe: 'Beschreibung, "" leert sie',
    type: 'string',
  },
  app: {
    describe: 'App-ID oder Name, none entfernt sie',
    type: 'string',
  },
  kind: {
    describe: 'Art: photo, video, ugc, none entfernt sie',
    type: 'string',
  },
  language: {
    describe: 'Sprache der Inhalte, z. B. de oder en, none entfernt sie',
    type: 'string',
  },
  lifecycle: {
    describe: 'Stand: idea, testing, active, paused oder retired',
    type: 'string',
  },
  'retired-reason': {
    describe: 'Warum eingestellt, "" leert ihn',
    type: 'string',
  },
  playbook: {
    describe: 'Playbook als Markdown, "" leert es',
    type: 'string',
  },
  'playbook-file': {
    describe: 'Playbook aus einer Markdown-Datei (statt --playbook)',
    type: 'string',
  },
  spec: {
    describe:
      'Spec als JSON-Objekt, z. B. {"minSlides":4,"maxSlides":6,"hitThreshold":10000}, ersetzt die bisherige, none leert sie',
    type: 'string',
  },
  resources: {
    describe:
      'Ressourcen als JSON-Array [{"label","value","kind"}], ersetzt die bisherigen, none leert sie',
    type: 'string',
  },
} as const;

const resolveFormat = (value: string) => formatId(api, value);
const resolveApp = async (value: string) =>
  resolveId(value, await request('/apps'), 'App');
// users by ID or email, names need not be unique
const resolveUsers = async (value: string) => {
  const ids = idList(value);
  if (!ids.length) return [];
  const users: { id: string; email: string }[] = await request('/users');
  return ids.map((id) =>
    resolveId(
      id,
      users.map(({ id, email }) => ({ id, email })),
      'Nutzer'
    )
  );
};

const statuses = ['active', 'testing', 'paused'] as const;
const inspirationStatuses = ['open', 'done', 'skipped'] as const;
const isNone = (value: string) => value.trim().toLowerCase() === 'none';

yargs(hideBin(process.argv))
  .scriptName('vibeschedule')
  .locale('de')
  .usage('$0 <befehl> [optionen]')
  .command('auth:check', 'API-Schlüssel und API-URL prüfen', {}, async () => {
    const integrations = await request('/integrations');
    print({ ok: true, apiUrl: apiUrl(), integrations: integrations.length });
  })
  .command(
    'integrations:list',
    'Kanäle auflisten (pending: Clipper-Account noch nicht verbunden, offline: Kanal ohne Verbindung)',
    (y) =>
      y
        .option('app', {
          describe: 'Nur Kanäle dieser App (App-ID, "none" für ohne App)',
          type: 'string',
        })
        .option('user', userOption)
        .option('clippers', clippersOption)
        .option('only-clippers', onlyClippersOption),
    async (argv) => {
      const query = channelQuery(argv);
      print(await request(`/integrations${query.size ? `?${query}` : ''}`));
    }
  )
  .command(
    'integrations:app <id> <app>',
    'App eines Kanals setzen',
    (y) =>
      y
        .positional('id', {
          describe: 'Kanal-ID',
          type: 'string',
          demandOption: true,
        })
        .positional('app', {
          describe: 'App-ID oder Name, "none" entfernt die App',
          type: 'string',
          demandOption: true,
        }),
    async (argv) => {
      const appId =
        argv.app.trim().toLowerCase() === 'none'
          ? null
          : await resolveApp(argv.app);
      print(
        await request(`/integrations/${enc(argv.id)}/app`, {
          method: 'PUT',
          body: { appId },
        })
      );
    }
  )
  .command(
    'integrations:refresh-profiles [id]',
    'Name und Profilbild von TikTok holen (ein Kanal oder alle)',
    (y) =>
      y.positional('id', {
        describe: 'Kanal-ID, ohne: alle verbundenen TikTok-Kanäle',
        type: 'string',
      }),
    async (argv) => {
      print(
        await request('/integrations/refresh-profiles', {
          method: 'POST',
          body: argv.id ? { id: argv.id } : {},
        })
      );
    }
  )
  .command(
    'integrations:profile <id>',
    'Name und/oder Profilbild eines Kanals von Hand setzen',
    (y) =>
      y
        .positional('id', {
          describe: 'Kanal-ID',
          type: 'string',
          demandOption: true,
        })
        .option('name', { describe: 'Anzeigename', type: 'string' })
        .option('picture', {
          describe: 'Profilbild: Dateipfad oder https-URL',
          type: 'string',
        })
        .example('$0 integrations:profile <id> --name Lucas --picture ./lucas.jpg', ''),
    async (argv) => {
      if (!argv.name && !argv.picture) {
        throw new Error('--name oder --picture angeben');
      }
      const picture =
        argv.picture && !/^https?:\/\//.test(argv.picture)
          ? ((await uploadFile(argv.picture)) as { path: string }).path
          : argv.picture;
      print(
        await request(`/integrations/${enc(argv.id)}/profile`, {
          method: 'PUT',
          body: { name: argv.name, picture },
        })
      );
    }
  )
  .command(
    'integrations:handle <id> <handle>',
    'Echten Handle eines Kanals setzen (PfM kennt nur den Anzeigenamen)',
    (y) =>
      y
        .positional('id', {
          describe: 'Kanal-ID',
          type: 'string',
          demandOption: true,
        })
        .positional('handle', {
          describe: '"@name", "name" oder Profil-Link, "none" entfernt ihn',
          type: 'string',
          demandOption: true,
        }),
    async (argv) => {
      print(
        await request(`/integrations/${enc(argv.id)}/handle`, {
          method: 'PUT',
          body: { handle: argv.handle },
        })
      );
    }
  )
  .command(
    'integrations:feed <id> <file>',
    'Öffentliche Zahlen eines Kanals ohne Verbindung einspielen (Analytics, Zahlen der manuellen Posts)',
    (y) =>
      y
        .positional('id', {
          describe: 'Kanal-ID (nur Kanäle ohne Verbindung)',
          type: 'string',
          demandOption: true,
        })
        .positional('file', {
          describe:
            'JSON-Datei: [{"id", "postedAt", "url", "caption", "thumbnail", "metrics": {"views", "likes", "comments", "shares", "saves"}}]',
          type: 'string',
          demandOption: true,
        })
        .example(
          '$0 integrations:feed cmx3qo3dr0001oc1h8gv8cz4d profil.json',
          'Was das TikTok-Profil eines Cloud-Phone-Accounts zeigt, nach vibeschedule'
        ),
    async (argv) => {
      const data = JSON.parse(readFileSync(argv.file, 'utf8'));
      print(
        await request(`/integrations/${enc(argv.id)}/feed`, {
          method: 'PUT',
          body: { posts: Array.isArray(data) ? data : data.posts },
        })
      );
    }
  )
  .command(
    'integrations:users <id> <users>',
    'Zuständige Nutzer eines Kanals setzen (ersetzt die bisherigen)',
    (y) =>
      y
        .positional('id', {
          describe: 'Kanal-ID',
          type: 'string',
          demandOption: true,
        })
        .positional('users', {
          describe: 'Nutzer-IDs oder E-Mails, kommagetrennt, "none" für keine',
          type: 'string',
          demandOption: true,
        })
        .example(
          '$0 integrations:users abc123 max@vibelabs.to,lisa@vibelabs.to',
          'Zwei Zuständige setzen'
        ),
    async (argv) => {
      print(
        await request(`/integrations/${enc(argv.id)}/users`, {
          method: 'PUT',
          body: { userIds: await resolveUsers(argv.users) },
        })
      );
    }
  )
  .command('users:list', 'Nutzer des Workspace mit Rolle', {}, async () => {
    print(await request('/users'));
  })
  .command(
    'users:create <email>',
    'Zugang anlegen, z. B. für einen Clipper',
    (y) =>
      y
        .positional('email', {
          describe: 'E-Mail zum Anmelden, es geht keine Mail raus',
          type: 'string',
          demandOption: true,
        })
        .option('name', { type: 'string', demandOption: true })
        .option('role', {
          choices: ['CLIPPER', 'USER', 'ADMIN'] as const,
          default: 'CLIPPER' as const,
        })
        .option('accounts', {
          describe: 'Wie viele TikTok-Accounts der Clipper betreibt (Standard 3)',
          type: 'number',
        })
        .option('password-file', {
          describe: 'Datei mit dem Passwort (mind. 8 Zeichen), hält es aus der Shell-History',
          type: 'string',
          demandOption: true,
        })
        .example(
          '$0 users:create clipping.anna@vibelabs.to --name Anna --password-file ./anna.pw',
          'Clipper-Zugang anlegen'
        ),
    async (argv) => {
      const password = readFileSync(argv['password-file'], 'utf8').trim();
      print(
        await request('/users', {
          method: 'POST',
          body: {
            email: argv.email,
            name: argv.name,
            role: argv.role,
            password,
            ...(argv.accounts !== undefined
              ? { clipperAccounts: argv.accounts }
              : {}),
          },
        })
      );
    }
  )
  .command(
    'clippers:accounts <user> <accounts>',
    'Wie viele Accounts ein Clipper verbinden darf',
    (y) =>
      y
        .positional('user', {
          describe: 'Nutzer-ID oder E-Mail',
          type: 'string',
          demandOption: true,
        })
        .positional('accounts', { type: 'number', demandOption: true })
        .example('$0 clippers:accounts clipping.anna@vibelabs.to 2', 'Anna betreibt 2 Accounts'),
    async (argv) => {
      const [id] = await resolveUsers(argv.user);
      print(
        await request(`/clippers/${enc(id)}/accounts`, {
          method: 'PUT',
          body: { accounts: argv.accounts },
        })
      );
    }
  )
  .command(
    'clippers:pay [month]',
    'Was jeder Clipper pro Account im Monat bekommt',
    (y) =>
      y.positional('month', {
        describe: 'JJJJ-MM, ohne Angabe der laufende Monat',
        type: 'string',
      }),
    async (argv) => {
      print(
        await request(
          `/clippers/pay${argv.month ? `?month=${enc(argv.month)}` : ''}`
        )
      );
    }
  )
  .command(
    'clippers:onboarding [user]',
    'Onboarding-Accounts der Clipper: Profil, Fortschritt, Kanal, Aufgaben',
    (y) =>
      y
        .positional('user', {
          describe: 'Nur dieser Clipper (Nutzer-ID oder E-Mail)',
          type: 'string',
        })
        .example('$0 clippers:onboarding clipping.anna@vibelabs.to', 'Annas Accounts'),
    async (argv) => {
      const user = argv.user ? (await resolveUsers(argv.user))[0] : undefined;
      print(
        await request(
          `/clippers/onboarding${user ? `?user=${enc(user)}` : ''}`
        )
      );
    }
  )
  .command(
    'clippers:account <account-id>',
    'Ein Onboarding-Account mit Profil, Plan und Aufgaben',
    (y) => y.positional('account-id', { type: 'string', demandOption: true }),
    async (argv) => {
      print(await request(`/clippers/accounts/${enc(argv['account-id'])}`));
    }
  )
  .command(
    'clippers:profile <account-id>',
    'Profil setzen, das der Clipper für den Account bekommt',
    (y) =>
      y
        .positional('account-id', {
          describe: 'ID aus clippers:onboarding',
          type: 'string',
          demandOption: true,
        })
        .option('name', { describe: 'Anzeigename, höchstens 30 Zeichen', type: 'string' })
        .option('username', { describe: 'TikTok-Username ohne @', type: 'string' })
        .option('bio', { describe: 'Bio, höchstens 80 Zeichen', type: 'string' })
        .option('topic', { describe: 'Thema fürs Aufwärmen', type: 'string' })
        .option('search-terms', {
          describe: 'Suchbegriffe fürs Aufwärmen, kommagetrennt',
          type: 'string',
        })
        .option('avatar', {
          describe: 'Profilbild (JPG, PNG oder WebP), wird auf R2 hochgeladen',
          type: 'string',
        })
        .option('app', {
          describe:
            'App, für die der Account läuft (ID oder Name, none entfernt sie). Der Clipper sieht ihren Brief',
          type: 'string',
        })
        .example(
          '$0 clippers:profile <account-id> --name Ethan --username ethanbulking --bio "19 · bulking diary" --avatar ./ethan.jpg',
          'Neues Profil für einen laufenden Account'
        ),
    async (argv) => {
      const id = enc(argv['account-id']);
      const body = Object.fromEntries(
        Object.entries({
          name: argv.name,
          username: argv.username,
          bio: argv.bio,
          topic: argv.topic,
          searchTerms: argv['search-terms']
            ?.split(',')
            .map((term) => term.trim())
            .filter(Boolean)
            .join('\n'),
          appId:
            argv.app === undefined
              ? undefined
              : argv.app === 'none'
              ? null
              : await resolveApp(argv.app),
        }).filter(([, value]) => value !== undefined)
      );
      if (argv.avatar) {
        await uploadFile(argv.avatar, `/clippers/accounts/${id}/avatar`);
      }
      print(
        Object.keys(body).length
          ? await request(`/clippers/accounts/${id}`, { method: 'PUT', body })
          : await request(`/clippers/accounts/${id}`)
      );
    }
  )
  .command(
    'clippers:tasks [user]',
    'Aufgaben der Clipper, allgemein (account null) und je Account',
    (y) =>
      y
        .positional('user', {
          describe: 'Nur dieser Clipper (Nutzer-ID oder E-Mail)',
          type: 'string',
        })
        .option('open', { describe: 'Nur offene Aufgaben', type: 'boolean' })
        .option('team', {
          describe: 'Nur Aufgaben für uns (true) oder nur für den Clipper (false)',
          type: 'boolean',
        }),
    async (argv) => {
      const user = argv.user ? (await resolveUsers(argv.user))[0] : undefined;
      const { clippers } = await request(
        `/clippers/onboarding${user ? `?user=${enc(user)}` : ''}`
      );
      type Task = { doneDay: string | null; forTeam: boolean };
      const keep = (task: Task) =>
        (!argv.open || !task.doneDay) &&
        (argv.team === undefined || task.forTeam === argv.team);
      print(
        clippers.flatMap(
          (clipper: {
            user: { id: string; email: string };
            manager: { email: string } | null;
            tasks: Task[];
            accounts: {
              id: string;
              position: number;
              profile: { username: string | null };
              channel: { id: string; name: string } | null;
              tasks: Task[];
            }[];
          }) => [
            ...clipper.tasks.filter(keep).map((task) => ({
              ...task,
              clipper: clipper.user.email,
              manager: clipper.manager?.email || null,
              account: null,
            })),
            ...clipper.accounts.flatMap((account) =>
              account.tasks
                .filter(keep)
                .map((task) => ({
                  ...task,
                  clipper: clipper.user.email,
                  manager: clipper.manager?.email || null,
                  account: {
                    id: account.id,
                    position: account.position,
                    username: account.profile.username,
                    channel: account.channel,
                  },
                }))
            ),
          ]
        )
      );
    }
  )
  .command(
    'clippers:task <account-id> [title]',
    'Aufgabe für einen Account anlegen, der Clipper hakt sie auf „Manuell posten“ ab',
    (y) =>
      y
        .positional('account-id', { type: 'string', demandOption: true })
        .positional('title', { describe: 'Was zu tun ist', type: 'string' })
        .option('description', { alias: 'd', type: 'string' })
        .option('profile', {
          describe:
            'Aufgabe „Profil umstellen“: zeigt dem Clipper Bild, Name, Username und Bio. Ohne Titel mit Standardtitel',
          type: 'boolean',
        })
        .option('team', {
          describe: 'Aufgabe für uns, der Clipper sieht sie nicht',
          type: 'boolean',
        })
        .example('$0 clippers:task <account-id> --profile', 'Profil umstellen lassen')
        .example('$0 clippers:task <account-id> "Link in Bio setzen" -d "ubulk.app"', 'Eigene Aufgabe'),
    async (argv) => {
      if (!argv.title && !argv.profile) {
        throw new Error('Titel fehlt (oder --profile)');
      }
      print(
        await request(`/clippers/accounts/${enc(argv['account-id'])}/tasks`, {
          method: 'POST',
          body: {
            kind: argv.profile ? 'PROFILE' : 'CUSTOM',
            ...(argv.title ? { title: argv.title } : {}),
            ...(argv.description ? { description: argv.description } : {}),
            ...(argv.team ? { forTeam: true } : {}),
          },
        })
      );
    }
  )
  .command(
    'clippers:user-task <user> <title>',
    'Allgemeine Aufgabe zu einem Clipper, nicht zu einem Account',
    (y) =>
      y
        .positional('user', {
          describe: 'Clipper (Nutzer-ID oder E-Mail)',
          type: 'string',
          demandOption: true,
        })
        .positional('title', { describe: 'Was zu tun ist', type: 'string', demandOption: true })
        .option('description', { alias: 'd', type: 'string' })
        .option('team', {
          describe: 'Aufgabe für uns, der Clipper sieht sie nicht',
          type: 'boolean',
        })
        .example('$0 clippers:user-task clipping.anna@vibelabs.to "Auszahlung November" --team', 'Aufgabe für uns'),
    async (argv) => {
      const [user] = await resolveUsers(argv.user);
      print(
        await request(`/clippers/users/${enc(user)}/tasks`, {
          method: 'POST',
          body: {
            title: argv.title,
            ...(argv.description ? { description: argv.description } : {}),
            ...(argv.team ? { forTeam: true } : {}),
          },
        })
      );
    }
  )
  .command(
    'clippers:payout <user>',
    'Kontodaten eines Clippers eintragen, z. B. per WhatsApp geschickt',
    (y) =>
      y
        .positional('user', {
          describe: 'Clipper (Nutzer-ID oder E-Mail)',
          type: 'string',
          demandOption: true,
        })
        .option('name', { describe: 'Kontoinhaber', type: 'string', demandOption: true })
        .option('iban', { describe: 'IBAN, Leerzeichen erlaubt', type: 'string', demandOption: true }),
    async (argv) => {
      const [user] = await resolveUsers(argv.user);
      const clipper = await request(`/clippers/users/${enc(user)}/payout`, {
        method: 'PUT',
        body: { name: argv.name, iban: argv.iban },
      });
      print({ user: clipper.user, payout: clipper.payout });
    }
  )
  .command(
    'clippers:set-up <account-id>',
    'Account schon außerhalb der App erstellt und aufgewärmt: der Clipper verbindet ihn heute',
    (y) => y.positional('account-id', { type: 'string', demandOption: true }),
    async (argv) => {
      print(
        await request(`/clippers/accounts/${enc(argv['account-id'])}/set-up`, {
          method: 'POST',
        })
      );
    }
  )
  .command(
    'clippers:manager <user> <manager>',
    'Wer aus dem Team den Clipper betreut',
    (y) =>
      y
        .positional('user', {
          describe: 'Clipper (Nutzer-ID oder E-Mail)',
          type: 'string',
          demandOption: true,
        })
        .positional('manager', {
          describe: 'Admin oder Nutzer (ID oder E-Mail), none für niemanden',
          type: 'string',
          demandOption: true,
        }),
    async (argv) => {
      const [user] = await resolveUsers(argv.user);
      const managerId =
        argv.manager === 'none' ? null : (await resolveUsers(argv.manager))[0];
      const clipper = await request(`/clippers/users/${enc(user)}/manager`, {
        method: 'PUT',
        body: { managerId },
      });
      print({ user: clipper.user, manager: clipper.manager });
    }
  )
  .command(
    'clippers:task-done <task-id>',
    'Aufgabe abhaken, --undo öffnet sie wieder',
    (y) =>
      y
        .positional('task-id', { type: 'string', demandOption: true })
        .option('undo', { type: 'boolean' }),
    async (argv) => {
      print(
        await request(`/clippers/tasks/${enc(argv['task-id'])}`, {
          method: 'PUT',
          body: { done: !argv.undo },
        })
      );
    }
  )
  .command(
    'clippers:task-delete <task-id>',
    'Aufgabe löschen',
    (y) => y.positional('task-id', { type: 'string', demandOption: true }),
    async (argv) => {
      print(
        await request(`/clippers/tasks/${enc(argv['task-id'])}`, {
          method: 'DELETE',
        })
      );
    }
  )
  .command('apps:list', 'Apps mit Anzahl Kanäle', {}, async () => {
    print(await request('/apps'));
  })
  .command(
    'apps:create <name>',
    'App anlegen',
    (y) =>
      y.positional('name', {
        describe: 'Name der App',
        type: 'string',
        demandOption: true,
      }),
    async (argv) => {
      print(
        await request('/apps', { method: 'POST', body: { name: argv.name } })
      );
    }
  )
  .command(
    'apps:brief <app> [brief]',
    'Brief einer App, den Clipper für ihre Accounts sehen',
    (y) =>
      y
        .positional('app', {
          describe: 'App-ID oder Name',
          type: 'string',
          demandOption: true,
        })
        .positional('brief', {
          describe: 'Text, "" entfernt ihn',
          type: 'string',
        })
        .option('file', {
          describe: 'Brief aus einer Textdatei',
          type: 'string',
        }),
    async (argv) => {
      const brief = argv.file
        ? readFileSync(argv.file, 'utf8')
        : argv.brief;
      if (brief === undefined) {
        throw new Error('Text oder --file fehlt');
      }
      print(
        await request(`/apps/${enc(await resolveApp(argv.app))}/brief`, {
          method: 'PUT',
          body: { brief },
        })
      );
    }
  )
  .command(
    'apps:rename <app> <name>',
    'App umbenennen',
    (y) =>
      y
        .positional('app', {
          describe: 'App-ID oder bisheriger Name',
          type: 'string',
          demandOption: true,
        })
        .positional('name', {
          describe: 'Neuer Name',
          type: 'string',
          demandOption: true,
        }),
    async (argv) => {
      print(
        await request(`/apps/${enc(await resolveApp(argv.app))}`, {
          method: 'PUT',
          body: { name: argv.name },
        })
      );
    }
  )
  .command(
    'apps:delete <app>',
    'App löschen, ihre Kanäle bleiben ohne App',
    (y) =>
      y.positional('app', {
        describe: 'App-ID oder Name',
        type: 'string',
        demandOption: true,
      }),
    async (argv) => {
      print(
        await request(`/apps/${enc(await resolveApp(argv.app))}`, {
          method: 'DELETE',
        })
      );
    }
  )
  .command(
    'integrations:sync',
    'Bei Post for Me verbundene Konten als Kanäle übernehmen',
    {},
    async () => {
      print(await request('/integrations/sync', { method: 'POST' }));
    }
  )
  .command(
    'integrations:connect-url <platform>',
    'Link erzeugen, mit dem der Besitzer ein Konto verbindet',
    (y) =>
      y
        .positional('platform', {
          describe: 'Plattform, z. B. tiktok',
          type: 'string',
          demandOption: true,
        })
        .example(
          '$0 integrations:connect-url tiktok',
          'Link öffnen lassen, danach integrations:sync'
        ),
    async (argv) => {
      print(await request(`/integrations/connect-url/${enc(argv.platform)}`));
    }
  )
  .command(
    'integrations:offline <platform> <name>',
    'Kanal ohne Verbindung anlegen: nur Kalender und manuelles Posten, z. B. für ein Cloud-Phone',
    (y) =>
      y
        .positional('platform', {
          describe: 'Plattform, z. B. tiktok, instagram, youtube',
          type: 'string',
          demandOption: true,
        })
        .positional('name', {
          describe: 'Anzeigename des Kanals',
          type: 'string',
          demandOption: true,
        })
        .option('username', {
          alias: 'u',
          describe: 'Handle auf der Plattform (ohne @)',
          type: 'string',
        })
        .option('picture', {
          describe: 'Profilbild: Dateipfad (wird hochgeladen) oder https-URL',
          type: 'string',
        })
        .option('app', {
          describe: 'App-ID oder Name',
          type: 'string',
        })
        .option('users', {
          describe: 'Zuständige: Nutzer-IDs oder E-Mails, kommagetrennt',
          type: 'string',
        })
        .example(
          '$0 integrations:offline tiktok "Tour Swing Breakdown" -u tourswing.breakdown --app TourForm --users lucas@example.com',
          'TikTok-Account auf einem Cloud-Phone in den Kalender holen'
        ),
    async (argv) => {
      const picture = !argv.picture
        ? null
        : /^https:\/\//.test(argv.picture)
        ? argv.picture
        : ((await uploadFile(argv.picture)) as { path: string }).path;
      const channel: { id: string } = await request('/integrations/offline', {
        method: 'POST',
        body: {
          platform: argv.platform,
          name: argv.name,
          username: argv.username || null,
          picture,
          appId: argv.app ? await resolveApp(argv.app) : null,
        },
      });
      if (argv.users) {
        await request(`/integrations/${enc(channel.id)}/users`, {
          method: 'PUT',
          body: { userIds: await resolveUsers(argv.users) },
        });
      }
      print(channel);
    }
  )
  .command(
    'integrations:manual-only <id>',
    'Kanal auf „Nur manuell“ stellen: nichts geht mehr an die Plattform',
    (y) =>
      y
        .positional('id', {
          describe: 'Kanal-ID',
          type: 'string',
          demandOption: true,
        })
        .option('off', {
          describe: 'Automatisches Posten wieder erlauben',
          type: 'boolean',
        }),
    async (argv) => {
      print(
        await request(`/integrations/${enc(argv.id)}/manual-only`, {
          method: 'PUT',
          body: { manualOnly: !argv.off },
        })
      );
    }
  )
  .command(
    'integrations:settings <id>',
    'Einstellungen und Limits eines Kanals anzeigen',
    (y) =>
      y.positional('id', {
        describe: 'Kanal-ID',
        type: 'string',
        demandOption: true,
      }),
    async (argv) => {
      print(await request(`/integration-settings/${enc(argv.id)}`));
    }
  )
  .command(
    'upload <source>',
    'Datei oder URL in die Mediathek hochladen',
    (y) =>
      y
        .positional('source', {
          describe: 'Dateipfad oder öffentliche https-URL',
          type: 'string',
          demandOption: true,
        })
        .example('$0 upload ./video.mp4', 'Lokale Datei hochladen')
        .example(
          '$0 upload https://example.com/bild.jpg',
          'Datei von einer URL übernehmen'
        ),
    async (argv) => {
      print(
        /^https?:\/\//.test(argv.source)
          ? await request('/upload-from-url', {
              method: 'POST',
              body: { url: argv.source },
            })
          : await uploadFile(argv.source)
      );
    }
  )
  .command(
    'media:list',
    'Mediathek auflisten (neueste zuerst)',
    (y) =>
      y
        .option('search', {
          alias: 's',
          describe: 'Nach Dateiname filtern',
          type: 'string',
        })
        .option('page', {
          alias: 'p',
          describe: 'Seite, beginnt bei 1',
          type: 'number',
          default: 1,
        }),
    async (argv) => {
      const query = new URLSearchParams({ page: String(argv.page) });
      if (argv.search) query.set('search', argv.search);
      print(await request(`/media?${query}`));
    }
  )
  .command(
    'posts:create',
    'Post anlegen, einplanen oder sofort veröffentlichen',
    (y) =>
      y
        .option('content', {
          alias: 'c',
          describe: 'Text des Posts',
          type: 'string',
        })
        .option('media', {
          alias: 'm',
          describe: 'Medien-URLs aus der Mediathek, kommagetrennt',
          type: 'string',
        })
        .option('integrations', {
          alias: 'i',
          describe: 'Kanal-IDs, kommagetrennt',
          type: 'string',
        })
        .option('date', {
          alias: 's',
          describe: 'Zeitpunkt (ISO 8601), bei --type now optional',
          type: 'string',
        })
        .option('type', {
          alias: 't',
          describe: 'draft: Entwurf, schedule: einplanen, now: sofort posten',
          choices: ['draft', 'schedule', 'now'] as const,
          default: 'schedule' as const,
        })
        .option('settings', {
          describe:
            'Plattform-Einstellungen als JSON, gilt für alle Kanäle (siehe PLATFORM_SETTINGS.md)',
          type: 'string',
        })
        .option('format', {
          alias: 'f',
          describe: 'Format des Posts, ID oder Name (siehe formats:list)',
          type: 'string',
        })
        .option('manual', {
          describe:
            'Manuell posten: bekommt einen Termin, geht aber nicht an die Plattform. Jemand postet selbst in der App.',
          type: 'boolean',
        })
        .option('json', {
          alias: 'j',
          describe:
            'JSON-Datei mit dem kompletten Request, ersetzt alle anderen Optionen',
          type: 'string',
        })
        .check((argv) => {
          if (argv.json) return true;
          if (Array.isArray(argv.content)) {
            throw new Error('Pro Post ist nur ein --content erlaubt.');
          }
          if (!argv.content && !argv.media) {
            throw new Error('--content oder --media fehlt.');
          }
          if (!argv.integrations) {
            throw new Error('--integrations fehlt.');
          }
          if (!argv.date && argv.type !== 'now') {
            throw new Error('--date fehlt (nur bei --type now optional).');
          }
          return true;
        })
        .example(
          '$0 posts:create -c "Hallo" -i abc123 -s 2026-12-01T09:00:00Z',
          'Post einplanen'
        )
        .example(
          '$0 posts:create -c "Entwurf" -i abc123,def456 -s 2026-12-01T09:00:00Z -t draft',
          'Entwurf für zwei Kanäle'
        )
        .example(
          '$0 posts:create -c "Hook" -i abc123 -t draft -f "Storytime"',
          'Entwurf im Format "Storytime"'
        )
        .example(
          '$0 posts:create -c "Caption" -m https://…/01.jpg,https://…/02.jpg -i abc123 -s 2026-12-01T17:00:00Z --manual',
          'Slideshow zum manuellen Posten einplanen'
        )
        .example('$0 posts:create -j ./post.json', 'Request aus JSON-Datei'),
    async (argv) => {
      const formatId =
        argv.format && !argv.json
          ? await resolveFormat(argv.format)
          : undefined;
      print(
        await request('/posts', {
          method: 'POST',
          body: buildPost({ ...argv, formatId }),
        })
      );
    }
  )
  .command(
    'posts:list',
    'Posts in einem Zeitraum auflisten',
    (y) =>
      y
        .option('start', {
          describe: 'Beginn (ISO 8601), Standard: vor 30 Tagen',
          type: 'string',
        })
        .option('end', {
          describe: 'Ende (ISO 8601), Standard: in 30 Tagen',
          type: 'string',
        })
        .option('app', {
          describe: 'Nur Posts dieser App (App-ID, "none" für ohne App)',
          type: 'string',
        })
        .option('user', userOption)
        .option('clippers', clippersOption)
        .option('only-clippers', onlyClippersOption)
        .option('media', {
          describe: 'Medien-URLs jedes Posts mitgeben (Slides in Reihenfolge)',
          type: 'boolean',
          default: false,
        }),
    async (argv) => {
      const day = 24 * 60 * 60 * 1000;
      const query = new URLSearchParams({
        startDate: argv.start || new Date(Date.now() - 30 * day).toISOString(),
        endDate: argv.end || new Date(Date.now() + 30 * day).toISOString(),
      });
      channelQuery(argv, query);
      if (argv.media) query.set('media', '1');
      print(await request(`/posts?${query}`));
    }
  )
  .command(
    'posts:delete <id>',
    'Post löschen (mit allen Kanälen seiner Gruppe)',
    (y) =>
      y.positional('id', {
        describe: 'Post-ID',
        type: 'string',
        demandOption: true,
      }),
    async (argv) => {
      print(await request(`/posts/${enc(argv.id)}`, { method: 'DELETE' }));
    }
  )
  .command(
    'posts:posted <id>',
    'Manuellen Post als gepostet markieren, z. B. nach dem Posten auf einem Cloud-Phone',
    (y) =>
      y
        .positional('id', {
          describe: 'Post-ID',
          type: 'string',
          demandOption: true,
        })
        .option('url', {
          describe: 'Link des Posts auf der Plattform (verknüpft die Zahlen)',
          type: 'string',
        })
        .option('undo', {
          describe: 'Markierung zurücknehmen, der Post ist wieder offen',
          type: 'boolean',
          default: false,
        }),
    async (argv) => {
      const path = `/posts/${enc(argv.id)}/posted`;
      print(
        argv.undo
          ? await request(path, { method: 'DELETE' })
          : await request(path, {
              method: 'POST',
              body: argv.url ? { url: argv.url } : {},
            })
      );
    }
  )
  .command(
    'posts:delete-group <group>',
    'Alle Posts einer Gruppe löschen',
    (y) =>
      y.positional('group', {
        describe: 'Gruppen-ID (Feld group eines Posts)',
        type: 'string',
        demandOption: true,
      }),
    async (argv) => {
      print(
        await request(`/posts/group/${enc(argv.group)}`, { method: 'DELETE' })
      );
    }
  )
  .command(
    'posts:find-slot <id>',
    'Nächsten freien Zeitslot eines Kanals finden',
    (y) =>
      y.positional('id', {
        describe: 'Kanal-ID',
        type: 'string',
        demandOption: true,
      }),
    async (argv) => {
      print(await request(`/find-slot/${enc(argv.id)}`));
    }
  )
  .command(
    'formats:list',
    'Formate mit den Kanälen, auf denen sie laufen',
    {},
    async () => {
      print(await request('/formats'));
    }
  )
  .command(
    'formats:overview',
    'Pro Kanal: Formate mit Posts, Aufrufen und Likes im Zeitraum',
    (y) =>
      y
        .option('app', {
          describe: 'Nur Kanäle dieser App (App-ID, "none" für ohne App)',
          type: 'string',
        })
        .option('days', {
          alias: 'd',
          describe: 'Zeitraum in Tagen',
          type: 'number',
          default: 30,
        })
        .option('user', userOption)
        .option('clippers', clippersOption)
        .option('only-clippers', onlyClippersOption),
    async (argv) => {
      const query = new URLSearchParams({ days: String(argv.days) });
      channelQuery(argv, query);
      print(await request(`/formats/overview?${query}`));
    }
  )
  .command(
    'formats:show <format>',
    'Alles zu einem Format: Playbook, Spec, Ressourcen, Kennzahlen, Kanäle, Log, Dateien, Referenzen, Posts',
    (y) =>
      y
        .positional('format', {
          describe: 'Format-ID oder Name',
          type: 'string',
          demandOption: true,
        })
        .option('days', {
          alias: 'd',
          describe: 'Zeitraum der Kennzahlen und Posts in Tagen (1–365)',
          type: 'number',
          default: 30,
        })
        .option('hit-threshold', {
          describe: 'Aufrufe, ab denen ein Post ein Treffer ist (Standard: spec.hitThreshold)',
          type: 'number',
        })
        .example('$0 formats:show "Storytime" -d 90', 'Format mit den letzten 90 Tagen'),
    async (argv) => {
      print(await showFormat(api, argv.format, argv));
    }
  )
  .command(
    'formats:create <name>',
    'Format anlegen, optional gleich mit App, Art, Playbook und Spec',
    (y) =>
      y
        .positional('name', {
          describe: 'Name des Formats',
          type: 'string',
          demandOption: true,
        })
        .options(formatFieldOptions)
        .example(
          '$0 formats:create "Storytime" -d "Hook, drei Slides, CTA" --app UBulk --kind photo --lifecycle testing --playbook-file storytime.md',
          'Format mit Playbook anlegen'
        ),
    async (argv) => {
      print(await createFormat(api, argv, resolveApp));
    }
  )
  .command(
    'formats:update <format>',
    'Format ändern, nur die angegebenen Felder (der Rest bleibt)',
    (y) =>
      y
        .positional('format', {
          describe: 'Format-ID oder Name',
          type: 'string',
          demandOption: true,
        })
        .option('name', { describe: 'Neuer Name', type: 'string' })
        .options(formatFieldOptions)
        .option('change-note', {
          describe:
            'Warum sich das Playbook ändert, landet als Regeländerung (RULE_CHANGE) im Log. Nur mit --playbook oder --playbook-file',
          type: 'string',
        })
        .example(
          '$0 formats:update "After-her" --playbook-file playbook.md --change-note "Hook kürzer"',
          'Playbook ersetzen und begründen'
        )
        .example(
          '$0 formats:update "After-her" --lifecycle retired --retired-reason "keine Treffer mehr"',
          'Format einstellen'
        )
        .example(
          `$0 formats:update "After-her" --spec '{"minSlides": 4, "maxSlides": 6, "hitThreshold": 10000}'`,
          'Spec setzen (ersetzt die bisherige)'
        ),
    async (argv) => {
      print(await updateFormat(api, argv.format, argv, resolveApp));
    }
  )
  .command(
    'formats:delete <format>',
    'Format löschen, Posts behalten ihren Bezug',
    (y) =>
      y.positional('format', {
        describe: 'Format-ID oder Name',
        type: 'string',
        demandOption: true,
      }),
    async (argv) => {
      print(
        await request(`/formats/${enc(await resolveFormat(argv.format))}`, {
          method: 'DELETE',
        })
      );
    }
  )
  .command(
    'formats:assign <format> <id>',
    'Format auf einem Kanal laufen lassen oder Status und Notiz ändern',
    (y) =>
      y
        .positional('format', {
          describe: 'Format-ID oder Name',
          type: 'string',
          demandOption: true,
        })
        .positional('id', {
          describe: 'Kanal-ID',
          type: 'string',
          demandOption: true,
        })
        .option('status', {
          describe: 'Status auf dem Kanal, neu zugewiesen: active',
          choices: statuses,
        })
        .option('note', {
          describe: 'Notiz zum Format auf diesem Kanal, "" leert sie',
          type: 'string',
        })
        .option('position', {
          describe: 'Reihenfolge auf dem Kanal, ab 0',
          type: 'number',
        })
        .example(
          '$0 formats:assign "Storytime" abc123 --status testing',
          'Format auf einem Kanal testen'
        ),
    async (argv) => {
      const formatId = await resolveFormat(argv.format);
      print(
        await request(
          `/formats/${enc(formatId)}/integrations/${enc(argv.id)}`,
          {
            method: 'PUT',
            body: {
              ...(argv.status ? { status: argv.status.toUpperCase() } : {}),
              ...(argv.note !== undefined ? { note: argv.note } : {}),
              ...(argv.position !== undefined
                ? { position: argv.position }
                : {}),
            },
          }
        )
      );
    }
  )
  .command(
    'formats:unassign <format> <id>',
    'Format von einem Kanal nehmen',
    (y) =>
      y
        .positional('format', {
          describe: 'Format-ID oder Name',
          type: 'string',
          demandOption: true,
        })
        .positional('id', {
          describe: 'Kanal-ID',
          type: 'string',
          demandOption: true,
        }),
    async (argv) => {
      const formatId = await resolveFormat(argv.format);
      print(
        await request(
          `/formats/${enc(formatId)}/integrations/${enc(argv.id)}`,
          { method: 'DELETE' }
        )
      );
    }
  )
  .command(
    'formats:log <format> <body..>',
    'Eintrag ins Log eines Formats: was wir gelernt, getestet oder entschieden haben',
    (y) =>
      y
        .positional('format', {
          describe: 'Format-ID oder Name',
          type: 'string',
          demandOption: true,
        })
        .positional('body', {
          describe: 'Text des Eintrags',
          type: 'string',
          array: true,
          demandOption: true,
        })
        .option('kind', {
          alias: 'k',
          describe: 'learning, rule_change, test_result, decision oder note',
          type: 'string',
          default: 'learning',
        })
        .option('post-url', {
          describe: 'Link des Posts, auf den sich der Eintrag bezieht',
          type: 'string',
        })
        .example(
          '$0 formats:log "Storytime" "Hook mit Zahl schlägt Frage" -k test_result --post-url https://www.tiktok.com/@x/photo/77…',
          'Testergebnis mit Beleg festhalten'
        ),
    async (argv) => {
      print(
        await addLog(api, argv.format, {
          body: argv.body.map(String).join(' '),
          kind: argv.kind,
          postUrl: argv['post-url'],
        })
      );
    }
  )
  .command(
    'formats:log-delete <format> <log-id>',
    'Log-Eintrag eines Formats löschen',
    (y) =>
      y
        .positional('format', {
          describe: 'Format-ID oder Name',
          type: 'string',
          demandOption: true,
        })
        .positional('log-id', {
          describe: 'ID aus logs von formats:show',
          type: 'string',
          demandOption: true,
        }),
    async (argv) => {
      print(await deleteLog(api, argv.format, argv['log-id']));
    }
  )
  .command(
    'formats:asset-add <format> <source>',
    'Datei oder Link an ein Format hängen (Vorlage, Overlay, Referenz)',
    (y) =>
      y
        .positional('format', {
          describe: 'Format-ID oder Name',
          type: 'string',
          demandOption: true,
        })
        .positional('source', {
          describe:
            'Dateipfad oder URL. Dateien und fremde URLs landen erst auf R2, Links auf vibeschedule-media bleiben',
          type: 'string',
          demandOption: true,
        })
        .option('label', {
          alias: 'l',
          describe: 'Anzeigename, Standard: Dateiname',
          type: 'string',
        })
        .option('kind', {
          alias: 'k',
          describe: 'reference, overlay, template oder other',
          type: 'string',
        })
        .option('upload', {
          describe: 'Fremde URLs auf R2 kopieren (--no-upload speichert nur den Link, z. B. einen Drive-Ordner)',
          type: 'boolean',
          default: true,
        })
        .example(
          '$0 formats:asset-add "Storytime" ./overlay.png -k overlay',
          'Overlay hochladen und anhängen'
        )
        .example(
          '$0 formats:asset-add "Storytime" https://drive.google.com/drive/folders/… -l "Rohmaterial" --no-upload',
          'Nur den Link speichern'
        ),
    async (argv) => {
      print(await addAsset(api, argv.format, argv.source, argv));
    }
  )
  .command(
    'formats:asset-delete <format> <asset-id>',
    'Datei von einem Format nehmen',
    (y) =>
      y
        .positional('format', {
          describe: 'Format-ID oder Name',
          type: 'string',
          demandOption: true,
        })
        .positional('asset-id', {
          describe: 'ID aus assets von formats:show',
          type: 'string',
          demandOption: true,
        }),
    async (argv) => {
      print(await deleteAsset(api, argv.format, argv['asset-id']));
    }
  )
  .command(
    'formats:pin <format> <channel-id> <post>',
    'Veröffentlichten Post als Referenz an ein Format heften',
    (y) =>
      y
        .positional('format', {
          describe: 'Format-ID oder Name',
          type: 'string',
          demandOption: true,
        })
        .positional('channel-id', {
          describe: 'Kanal-ID, auf dem der Post erschien',
          type: 'string',
          demandOption: true,
        })
        .positional('post', {
          describe: 'Link des Posts oder Plattform-ID',
          type: 'string',
          demandOption: true,
        })
        .option('note', {
          alias: 'n',
          describe: 'Was an dem Post vorbildlich ist',
          type: 'string',
        })
        .example(
          '$0 formats:pin "Storytime" abc123 https://www.tiktok.com/@bulk108/photo/7701653959865355552 -n "perfekter Hook"',
          'Paradebeispiel anheften'
        ),
    async (argv) => {
      print(
        await pinReference(
          api,
          argv.format,
          argv['channel-id'],
          argv.post,
          argv.note
        )
      );
    }
  )
  .command(
    'formats:unpin <format> <ref-id>',
    'Referenz-Post von einem Format lösen',
    (y) =>
      y
        .positional('format', {
          describe: 'Format-ID oder Name',
          type: 'string',
          demandOption: true,
        })
        .positional('ref-id', {
          describe: 'ID aus referencePosts von formats:show',
          type: 'string',
          demandOption: true,
        }),
    async (argv) => {
      print(await unpinReference(api, argv.format, argv['ref-id']));
    }
  )
  .command(
    'formats:merge <source-format> <target-format>',
    'Format in ein anderes zusammenführen: Posts, Kanäle, Log, Dateien und Referenzen ziehen um, die Quelle wird gelöscht',
    (y) =>
      y
        .positional('source-format', {
          describe: 'Format, das aufgeht (ID oder Name)',
          type: 'string',
          demandOption: true,
        })
        .positional('target-format', {
          describe: 'Format, das bleibt (ID oder Name)',
          type: 'string',
          demandOption: true,
        })
        .example(
          '$0 formats:merge "Storytime v2" "Storytime"',
          'Doppeltes Format zusammenführen'
        ),
    async (argv) => {
      print(
        await mergeFormats(api, argv['source-format'], argv['target-format'])
      );
    }
  )
  .command(
    'posts:media <id> <post> <media..>',
    'Slides eines veröffentlichten Posts ins Medienarchiv laden, z. B. eines von Hand geposteten TikTok-Fotoposts',
    (y) =>
      y
        .positional('id', {
          describe: 'Kanal-ID',
          type: 'string',
          demandOption: true,
        })
        .positional('post', {
          describe: 'Link des Posts, Plattform-ID oder Post-for-Me-ID',
          type: 'string',
          demandOption: true,
        })
        .positional('media', {
          describe:
            'Bilder (JPEG, PNG, WebP) als Dateien oder URLs, höchstens 35. Dateien gehen nach Namen (…_2 vor …_10), URLs in der angegebenen Reihenfolge. Ersetzt die bisherigen Slides.',
          type: 'string',
          array: true,
          demandOption: true,
        })
        .example(
          '$0 posts:media abc123 7701653959865355552 slides/7701653959865355552_*.jpg',
          'Alle Slides eines Fotoposts aus einem Ordner'
        )
        .example(
          '$0 posts:media abc123 https://www.tiktok.com/@bulk108/photo/7701653959865355552 https://p16-…/1.jpeg https://p16-…/2.jpeg',
          'Slides direkt von ihren URLs'
        ),
    async (argv) => {
      print(
        await uploadPostMedia(
          `/integrations/${enc(argv.id)}/posts/media`,
          argv.post,
          argv.media.map(String)
        )
      );
    }
  )
  .command(
    'posts:set-format <id> [post] [format]',
    'Format eines veröffentlichten Posts setzen, auch wenn er von Hand gepostet wurde',
    (y) =>
      y
        .positional('id', {
          describe: 'Kanal-ID',
          type: 'string',
          demandOption: true,
        })
        .positional('post', {
          describe: 'Link des Posts, Plattform-ID oder Post-for-Me-ID',
          type: 'string',
        })
        .positional('format', {
          describe: 'Format-ID oder Name, `none` entfernt das Format',
          type: 'string',
        })
        .option('file', {
          alias: 'f',
          describe:
            'Viele auf einmal: JSON-Datei mit [{"post": "<link>", "format": "<name>"}]',
          type: 'string',
        })
        .check((argv) => {
          if (argv.file || (argv.post && argv.format)) return true;
          throw new Error('Post und Format angeben oder --file');
        })
        .example(
          '$0 posts:set-format abc123 https://www.tiktok.com/@leon.gains/video/7712451143204408615 "Video-Roast"',
          'Von Hand geposteten TikTok einem Format zuordnen'
        )
        .example(
          '$0 posts:set-format abc123 --file zuordnung.json',
          'Viele Posts eines Kanals auf einmal zuordnen'
        ),
    async (argv) => {
      const items: { post: string; format: string }[] = argv.file
        ? JSON.parse(readFileSync(argv.file, 'utf8'))
        : [{ post: argv.post!, format: argv.format! }];
      const formats = await request('/formats');
      const results: Record<string, unknown>[] = [];
      for (const item of items) {
        const formatId =
          item.format.toLowerCase() === 'none'
            ? null
            : resolveId(item.format, formats, 'Format');
        try {
          results.push(
            await request(`/formats/posts/${enc(argv.id)}`, {
              method: 'PUT',
              body: { post: item.post, formatId },
            })
          );
        } catch (err) {
          if (!argv.file) throw err;
          results.push({ post: item.post, error: (err as Error).message });
        }
      }
      print(argv.file ? results : results[0]);
      if (results.some((r) => 'error' in r)) process.exitCode = 1;
    }
  )
  .command(
    'inspiration:list',
    'Gespeicherte Video-Links zum Nachmachen, neueste zuerst',
    (y) =>
      y
        .option('app', {
          describe: 'Nur Links dieser App (ID oder Name, "none" für ohne App)',
          type: 'string',
        })
        .option('status', {
          alias: 's',
          describe: 'open (Standard), done, skipped oder all',
          choices: [...inspirationStatuses, 'all'],
          default: 'open',
        })
        .option('format', {
          describe: 'Nur Links dieses Formats (ID oder Name, "none" für ohne)',
          type: 'string',
        }),
    async (argv) => {
      const query = new URLSearchParams();
      if (argv.app) {
        query.set('app', isNone(argv.app) ? 'none' : await resolveApp(argv.app));
      }
      if (argv.status !== 'all') query.set('status', argv.status.toUpperCase());
      if (argv.format) {
        query.set(
          'format',
          isNone(argv.format) ? 'none' : await resolveFormat(argv.format)
        );
      }
      print(await request(`/inspiration?${query}`));
    }
  )
  .command(
    'inspiration:add <links..>',
    'Video-Links speichern (TikTok, Instagram, YouTube), doppelte nur einmal',
    (y) =>
      y
        .positional('links', {
          describe: 'Ein oder mehrere Links',
          type: 'string',
          array: true,
          demandOption: true,
        })
        .option('app', {
          describe: 'App-ID oder Name',
          type: 'string',
        })
        .option('note', {
          alias: 'n',
          describe: 'Notiz, was am Video gut ist',
          type: 'string',
        }),
    async (argv) => {
      const appId = argv.app ? await resolveApp(argv.app) : undefined;
      const results: Record<string, unknown>[] = [];
      for (const url of argv.links) {
        try {
          results.push(
            await request('/inspiration', {
              method: 'POST',
              body: { url, appId, note: argv.note },
            })
          );
        } catch (err) {
          results.push({ url, error: (err as Error).message });
        }
      }
      print(results.length === 1 ? results[0] : results);
      if (results.some((r) => 'error' in r)) process.exitCode = 1;
    }
  )
  .command(
    'inspiration:update <id>',
    'Link einem Format zuordnen, Status, App oder Notiz ändern',
    (y) =>
      y
        .positional('id', {
          describe: 'ID aus inspiration:list',
          type: 'string',
          demandOption: true,
        })
        .option('format', {
          alias: 'f',
          describe:
            'Format-ID oder Name, "none" entfernt es. Ein offener Link wird damit erledigt',
          type: 'string',
        })
        .option('status', {
          alias: 's',
          describe: 'open, done oder skipped',
          choices: inspirationStatuses,
        })
        .option('app', {
          describe: 'App-ID oder Name, "none" entfernt sie',
          type: 'string',
        })
        .option('note', {
          alias: 'n',
          describe: 'Notiz, "" leert sie',
          type: 'string',
        })
        .check((argv) => {
          if (
            [argv.format, argv.status, argv.app, argv.note].every(
              (v) => v === undefined
            )
          ) {
            throw new Error('--format, --status, --app oder --note fehlt.');
          }
          return true;
        })
        .example(
          '$0 inspiration:update clx123 --format "Video-Roast"',
          'Link dem Format zuordnen, das daraus wurde'
        )
        .example(
          '$0 inspiration:update clx123 --status skipped --note "passt nicht"',
          'Link verwerfen'
        ),
    async (argv) => {
      const body: Record<string, unknown> = {};
      if (argv.format !== undefined) {
        body.formatId = isNone(argv.format)
          ? null
          : await resolveFormat(argv.format);
      }
      if (argv.app !== undefined) {
        body.appId = isNone(argv.app) ? null : await resolveApp(argv.app);
      }
      if (argv.status) body.status = argv.status.toUpperCase();
      if (argv.note !== undefined) body.note = argv.note || null;
      print(
        await request(`/inspiration/${enc(argv.id)}`, { method: 'PUT', body })
      );
    }
  )
  .command(
    'inspiration:delete <id>',
    'Gespeicherten Link löschen',
    (y) =>
      y.positional('id', {
        describe: 'ID aus inspiration:list',
        type: 'string',
        demandOption: true,
      }),
    async (argv) => {
      print(await request(`/inspiration/${enc(argv.id)}`, { method: 'DELETE' }));
    }
  )
  .command(
    'analytics:overview',
    'Kennzahlen aller Kanäle mit Vergleich zum Zeitraum davor',
    (y) =>
      y
        .option('days', {
          alias: 'd',
          describe: 'Zeitraum in Tagen (1–90)',
          type: 'number',
          default: 7,
        })
        .option('app', {
          describe: 'Nur Kanäle dieser App-ID',
          type: 'string',
        })
        .option('user', userOption)
        .option('clippers', clippersOption)
        .option('only-clippers', onlyClippersOption)
        .option('fresh', {
          describe: 'Cache umgehen und den Feed neu laden',
          type: 'boolean',
          default: false,
        }),
    async (argv) => {
      const query = new URLSearchParams({ days: String(argv.days) });
      channelQuery(argv, query);
      if (argv.fresh) query.set('fresh', '1');
      print(await request(`/analytics/overview?${query}`));
    }
  )
  .command(
    'analytics:account <id>',
    'Kennzahlen, Tagesverlauf und Posts eines Kanals',
    (y) =>
      y
        .positional('id', {
          describe: 'Kanal-ID',
          type: 'string',
          demandOption: true,
        })
        .option('days', {
          alias: 'd',
          describe: 'Zeitraum in Tagen (1–90)',
          type: 'number',
          default: 7,
        })
        .option('fresh', {
          describe: 'Cache umgehen und den Feed neu laden',
          type: 'boolean',
          default: false,
        })
        .option('media', {
          describe:
            'Pro Post die archivierten Medien auf R2: Slides bzw. Video, Cover, Art (PHOTO/VIDEO)',
          type: 'boolean',
          default: false,
        }),
    async (argv) => {
      const query = new URLSearchParams({ days: String(argv.days) });
      if (argv.fresh) query.set('fresh', '1');
      if (argv.media) query.set('media', '1');
      print(await request(`/analytics/account/${enc(argv.id)}?${query}`));
    }
  )
  .command(
    'analytics:channel <id>',
    'Statistiken eines Kanals',
    (y) =>
      y
        .positional('id', {
          describe: 'Kanal-ID',
          type: 'string',
          demandOption: true,
        })
        .option('days', {
          alias: 'd',
          describe: 'Zeitraum in Tagen',
          type: 'number',
          default: 7,
        }),
    async (argv) => {
      print(await request(`/analytics/${enc(argv.id)}?date=${argv.days}`));
    }
  )
  .command(
    'analytics:post <id>',
    'Statistiken eines veröffentlichten Posts',
    (y) =>
      y.positional('id', {
        describe: 'Post-ID',
        type: 'string',
        demandOption: true,
      }),
    async (argv) => {
      print(await request(`/analytics/post/${enc(argv.id)}`));
    }
  )
  .demandCommand(1)
  .strict()
  .fail((msg, err, y) => {
    if (err) {
      console.error(err.message);
    } else {
      y.showHelp();
      console.error(`\n${msg}`);
    }
    process.exit(1);
  })
  .help()
  .alias('h', 'help')
  .version()
  .alias('v', 'version')
  .epilogue(
    'Konfiguration: VIBESCHEDULE_API_KEY (Pflicht), VIBESCHEDULE_API_URL (Standard: https://vibeschedule.vibelabs.to/api)'
  )
  .parse();
