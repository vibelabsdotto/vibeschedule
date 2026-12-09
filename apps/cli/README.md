# vibeschedule CLI

Kommandozeile für die Public API von vibeschedule: Kanäle ansehen, Apps, Formate und Zuständige pflegen, Medien hochladen, Posts einplanen und Statistiken abrufen. Alle Befehle geben JSON auf stdout aus, Fehler landen auf stderr mit Exit-Code 1.

Basiert auf der Postiz CLI (AGPL-3.0).

## Installation

Node 22 oder neuer. Im Root des Monorepos:

```bash
corepack pnpm@10.6.1 --filter ./apps/cli build
node apps/cli/dist/index.js --help
```

Als globaler Befehl `vibeschedule`:

```bash
cd apps/cli && npm link
```

## Konfiguration

| Variable | Pflicht | Bedeutung |
| --- | --- | --- |
| `VIBESCHEDULE_API_KEY` | ja | API-Schlüssel des Workspace, in vibeschedule unter Einstellungen > API-Schlüssel |
| `VIBESCHEDULE_API_URL` | nein | Standard `https://vibeschedule.vibelabs.to/api`, lokal z. B. `http://localhost:3000` |

```bash
export VIBESCHEDULE_API_KEY=...
vibeschedule auth:check
```

## Befehle

| Befehl | Zweck |
| --- | --- |
| `auth:check` | Schlüssel prüfen, zeigt API-URL und Anzahl Kanäle |
| `integrations:list [--app <id>] [--user <nutzer-id>] [--no-clippers \| --only-clippers]` | Kanäle mit ID, Plattform (`identifier`), App, `manualOnly`, `pending` und den zuständigen Nutzern (`users`). `pending: true` ist der Kanal eines Clipper-Accounts, der noch nicht verbunden ist: Posts darauf gehen nur manuell und bleiben beim Verbinden am Kanal. `offline: true` ist ein Kanal ohne Verbindung (siehe `integrations:offline`). `--app none` zeigt Kanäle ohne App |
| `integrations:offline <plattform> <name> [-u <handle>] [--picture <datei\|url>] [--app <app>] [--users <nutzer>]` | Kanal ohne Verbindung anlegen, z. B. für einen Account auf einem Cloud-Phone: Er steht im Kalender und unter „Manuell posten“, Posts darauf gehen nur von Hand raus (`posts:create --manual -i <id>`), nichts geht an Post for Me. Plattform wie bei `integrations:connect-url` (`tiktok`, `instagram`, `youtube`, …). `--picture` lädt eine Datei hoch oder nimmt eine https-URL, `--users` setzt die Zuständigen. Entfernen wie jeden Kanal in der Web-App (Trennen) |
| `integrations:app <kanal-id> <app>` | App eines Kanals setzen (App-ID oder Name), `none` entfernt sie |
| `integrations:refresh-profiles [kanal-id]` | Name und Profilbild so, wie TikTok sie jetzt zeigt (PfM kennt sie nur vom Verbinden). Ohne ID alle verbundenen TikTok-Kanäle. Danach überschreibt der PfM-Abgleich sie nicht mehr. Läuft nur auf Aufruf, nie von selbst |
| `integrations:profile <kanal-id> [--name <name>] [--picture <datei-oder-url>]` | Name und/oder Profilbild von Hand setzen, der PfM-Abgleich behält sie |
| `integrations:feed <kanal-id> <datei>` | Öffentliche Zahlen eines Kanals ohne Verbindung einspielen: JSON-Datei mit `[{"id", "postedAt", "url", "caption", "thumbnail", "metrics": {"views", "likes", "comments", "shares", "saves"}}]` (oder `{"posts": […]}`), `id` ist die Post-ID der Plattform (TikTok-Video-ID, Instagram-Shortcode). Gespeicherte Posts werden aktualisiert, ältere bleiben mit ihren letzten Zahlen. Danach zeigen Analytics und die manuellen Posts die Zahlen, und gepostete Posts ohne Link werden über die Caption verknüpft. Nur für Kanäle mit `offline: true` |
| `integrations:handle <kanal-id> <handle>` | Echten @ eines Kanals setzen (`@name`, `name` oder Profil-Link), `none` entfernt ihn. PfM meldet nur den Anzeigenamen (`profile`), den Handle lernt vibeschedule sonst aus den Post-Links im Feed. `integrations:list` und `clippers:onboarding` zeigen `handle` und `url` (TikTok-Seite) |
| `integrations:users <kanal-id> <nutzer>` | Zuständige eines Kanals setzen, ersetzt die bisherigen. Nutzer-IDs oder E-Mails kommagetrennt, `none` für keine. Ein Clipper darunter stellt den Kanal auf „Nur manuell“ |
| `users:list` | Nutzer des Workspace mit ID, Name, E-Mail und Rolle (`ADMIN`, `USER`, `CLIPPER`) |
| `users:create <email> --name <name> --password-file <datei> [--role CLIPPER] [--accounts 3]` | Zugang anlegen (Standardrolle `CLIPPER`, `--accounts`: wie viele TikTok-Accounts er verbinden darf). Das Passwort kommt aus einer Datei, damit es nicht in der Shell-History landet |
| `clippers:accounts <nutzer> <anzahl>` | Wie viele Accounts ein Clipper verbinden darf (ID oder E-Mail). Verbundene, nicht getrennte Accounts zählen |
| `clippers:onboarding [nutzer]` | Onboarding-Accounts aller Clipper oder eines Clippers (ID oder E-Mail): Betreuer (`manager`), allgemeine Aufgaben (`tasks`), was heute offen ist (`todo.open`, `todo.waitingForUs`), je Account die ID, das vergebene Profil, die App mit Brief (`app`), Stand (`plan.stage`), was heute dran ist (`todo`: `open` mit Schritt, `locked` mit Grund und Tag, `post` mit `posted`/`due` von heute), Kanal (`channel`, ab dem Anlegen des Accounts da; `channel.pending: true` heißt noch nicht verbunden, `channel.username` ist dann der vergebene Username, sonst der TikTok-Anzeigename), Aufgaben (`tasks`, `openTasks` für den Clipper, `teamTasks` für uns), `rebrand` (Kanal trägt noch nicht das vergebene Profil) |
| `clippers:account <account-id>` | Ein Onboarding-Account wie in `clippers:onboarding` |
| `clippers:profile <account-id> [--name] [--username] [--bio] [--topic] [--search-terms <a,b>] [--avatar <datei>] [--app <app>]` | Profil setzen, das der Clipper für den Account bekommt. `--app` (ID oder Name, `none` entfernt sie): App des Accounts, der Clipper sieht ihren Brief; ein verbundener Kanal bekommt dieselbe App. Was fehlt, bleibt, `""` leert ein Feld. Ändern sich Name, Username, Bio oder Bild bei einem Account, der schon erstellt oder verbunden ist, entsteht automatisch die Aufgabe „Profil umstellen“ (Regel in `libraries/helpers/src/clippers/clipper.tasks.ts`) |
| `clippers:tasks [nutzer] [--open] [--team \| --no-team]` | Aufgaben mit Clipper, Betreuer, Account (`null` bei allgemeinen) und Kanal. `--team`: nur Aufgaben für uns, `--no-team`: nur die des Clippers |
| `clippers:task <account-id> [titel] [-d <beschreibung>] [--profile] [--team]` | Aufgabe zu einem Account anlegen. Der Clipper sieht offene Aufgaben oben auf „Manuell posten“ und hakt sie ab. `--profile` zeigt ihm dazu Bild, Name, Username und Bio zum Übernehmen; eine zweite offene Profil-Aufgabe entsteht nicht. `--team`: Aufgabe für uns, der Clipper sieht sie nicht |
| `clippers:user-task <nutzer> <titel> [-d <beschreibung>] [--team]` | Allgemeine Aufgabe zu einem Clipper, nicht zu einem Account (z. B. „Auszahlung November“ mit `--team`) |
| `clippers:payout <nutzer> --name <kontoinhaber> --iban <iban>` | Kontodaten eines Clippers eintragen, wenn er sie z. B. per WhatsApp geschickt hat. Die IBAN wird geprüft |
| `clippers:set-up <account-id>` | Der Clipper hat den Account schon außerhalb der App erstellt und aufgewärmt: Erstellen, Aufwärmen und Für-dich-Seite gelten als erledigt, er kann ihn heute verbinden. Geht nicht bei einem verbundenen Account |
| `clippers:manager <nutzer> <betreuer>` | Wer aus dem Team (Admin oder Nutzer, ID oder E-Mail) den Clipper betreut, `none` für niemanden. Der Clipper sieht den Namen als Ansprechperson |
| `clippers:task-done <task-id> [--undo]` | Aufgabe abhaken oder wieder öffnen |
| `clippers:task-delete <task-id>` | Aufgabe löschen |
| `clippers:pay [JJJJ-MM]` | Was jeder Clipper pro Account im Monat bekommt: Gepostet, Verpasst, Abzug, Betrag (Regeln in `libraries/helpers/src/clippers/clipper.billing.ts`) |
| `apps:list` | Apps mit ID und Anzahl Kanäle |
| `apps:create <name>` | App anlegen |
| `apps:rename <app> <name>` | App umbenennen (App-ID oder bisheriger Name) |
| `apps:brief <app> [text] [--file <datei>]` | Brief der App setzen, `""` entfernt ihn. Clipper sehen ihn auf „Dein Start“ und „Manuell posten“ für Accounts dieser App |
| `apps:delete <app>` | App löschen, ihre Kanäle bleiben ohne App |
| `integrations:settings <kanal-id>` | Einstellungen und Textlimit eines Kanals |
| `integrations:connect-url <plattform>` | Link, mit dem der Besitzer ein Konto verbindet (auf seinem Gerät öffnen, anmelden, zustimmen) |
| `integrations:sync` | Bei Post for Me verbundene Konten als Kanäle übernehmen, z. B. nach einem Verbindungslink |
| `integrations:manual-only <kanal-id> [--off]` | Kanal auf „Nur manuell“ stellen oder (`--off`) automatisches Posten wieder erlauben |
| `upload <datei-oder-url>` | In die Mediathek hochladen, gibt `path` (öffentliche URL) zurück |
| `media:list [-s <suche>] [-p <seite>]` | Mediathek, neueste zuerst |
| `posts:create ...` | Post anlegen, siehe unten |
| `posts:list [--start <iso>] [--end <iso>] [--app <id>] [--user <nutzer-id>] [--no-clippers \| --only-clippers] [--media]` | Posts im Zeitraum, Standard 30 Tage zurück bis 30 Tage voraus. `--media` gibt pro Post `media` mit den Medien-URLs in Reihenfolge mit (Slides bzw. Video) |
| `posts:delete <post-id>` | Post mit allen Kanälen seiner Gruppe löschen |
| `posts:delete-group <gruppe>` | Alle Posts einer Gruppe löschen |
| `posts:posted <post-id> [--url <link>] [--undo]` | Manuellen Post als gepostet markieren, nachdem ihn jemand von Hand veröffentlicht hat (z. B. auf einem Cloud-Phone), wie „Gepostet“ unter „Manuell posten“. `--url` ist der Link des Posts (verknüpft bei TikTok die Zahlen), `--undo` macht ihn wieder offen |
| `posts:media <kanal-id> <post> <medien…>` | Slides eines veröffentlichten Posts ins Medienarchiv laden, z. B. eines von Hand oder in einem anderen Tool geposteten TikTok-Fotoposts (der Feed hat davon nur das Cover). `<post>` wie bei `posts:set-format` (Link, Plattform-ID, Post-for-Me-ID, letzte 365 Tage). `<medien…>` sind JPEG, PNG oder WebP als Dateien oder URLs, höchstens 35, je bis 10 MB. Dateien gehen nach Namen (`…_2` vor `…_10`, ein Shell-Glob passt also), eine Liste mit URLs bleibt in der angegebenen Reihenfolge; URLs lädt die CLI selbst. Ersetzt die bisherigen Slides des Posts; dieselbe Datei noch einmal legt keine zweite Kopie an |
| `posts:find-slot <kanal-id>` | Nächster freier Zeitslot des Kanals |
| `formats:list` | Formate mit ID, Beschreibung und den Kanälen, auf denen sie laufen (`status` ACTIVE, TESTING oder PAUSED) |
| `formats:overview [--app <id>] [--user <nutzer-id>] [--no-clippers \| --only-clippers] [-d <tage>]` | Pro Kanal seine Formate mit Posts, Aufrufen und Likes im Zeitraum (Standard 30 Tage), dazu `feed.withoutFormat`: veröffentlichte Posts ohne Format. `--app none` zeigt Kanäle ohne App |
| `formats:show <format> [-d <1–365>] [--hit-threshold <n>]` | Alles zu einem Format, die eine Quelle dafür, wie es gemacht wird: Stammdaten (App, `kind`, `language`, `lifecycle`), `playbook` (Markdown), `spec`, `resources`, `summary` (Posts, Median, Hit-Rate im Zeitraum, Standard 30 Tage), `integrations` (Kanäle mit Status), `inspiration`, `logs`, `assets`, `referencePosts`, `posts` und `upcoming` (geplante Posts). `--hit-threshold` zählt Treffer ab so vielen Aufrufen statt `spec.hitThreshold` |
| `formats:create <name> [Felder]` | Format anlegen, optional gleich mit den Feldern unten |
| `formats:update <format> [--name <name>] [Felder] [--change-note <text>]` | Format ändern. Es geht nur an die API, was angegeben ist, der Rest bleibt (z. B. ändert `--playbook-file` nur das Playbook). `--change-note` begründet ein neues Playbook und landet als `RULE_CHANGE` im Log; ohne Notiz schreibt vibeschedule „Playbook aktualisiert“, außer beim ersten Playbook |
| `formats:log <format> <text…> [-k learning\|rule_change\|test_result\|decision\|note] [--post-url <link>]` | Eintrag ins Log des Formats, Standard `learning`. `--post-url` verweist auf den Post, der es belegt |
| `formats:log-delete <format> <log-id>` | Log-Eintrag löschen (ID aus `logs` von `formats:show`) |
| `formats:asset-add <format> <datei\|url> [-l <name>] [-k reference\|overlay\|template\|other] [--no-upload]` | Datei an das Format hängen. Eine lokale Datei und eine fremde URL landen erst auf R2 (wie `upload`), ein Link auf `vibeschedule-media` bleibt, wie er ist. `--no-upload` speichert nur den Link (z. B. Drive-Ordner, CapCut-Vorlage). `-l` Standard: Dateiname |
| `formats:asset-delete <format> <asset-id>` | Datei vom Format nehmen (ID aus `assets`) |
| `formats:pin <format> <kanal-id> <post> [-n <notiz>]` | Veröffentlichten Post als Referenz anheften. `<post>` ist der Link oder die Plattform-ID, gesucht im Feed des Kanals. Derselbe Post noch einmal ersetzt die Notiz |
| `formats:unpin <format> <ref-id>` | Referenz lösen (ID aus `referencePosts`) |
| `formats:merge <quelle> <ziel>` | `<quelle>` geht in `<ziel>` auf: Posts, Formate von Hand geposteter Posts, Inspiration, Kanäle, Log, Dateien und Referenzen ziehen um, die Quelle wird gelöscht. Nicht rückgängig zu machen |
| `formats:delete <format>` | Format löschen. Es verschwindet von allen Kanälen, Posts behalten ihren Bezug |
| `formats:assign <format> <kanal-id> [--status active\|testing\|paused] [--note <text>] [--position <n>]` | Format auf einem Kanal laufen lassen oder Status, Notiz und Reihenfolge ändern. Neu zugewiesen ist der Status `active`, was fehlt, bleibt |
| `formats:unassign <format> <kanal-id>` | Format von einem Kanal nehmen |
| `posts:set-format <kanal-id> <post> <format>` / `--file <json>` | Format eines veröffentlichten Posts setzen, auch eines von Hand geposteten, der nur im Feed des Kanals steht. `<post>` ist der Link (TikTok, YouTube, Instagram), die Plattform-ID oder die Post-for-Me-ID, `<format>` ID oder Name, `none` entfernt es. `--file` nimmt `[{"post": "…", "format": "…"}]`. Gefunden werden Posts der letzten 365 Tage. Ein in vibeschedule angelegter Post bekommt das Format direkt, sonst merkt sich vibeschedule es zum Feed-Post (kein Kalendereintrag, keine Clipper-Abrechnung). Danach zählt der Post in `formats:overview` beim Format statt unter `feed.withoutFormat`, und `analytics:account` zeigt es als `format` |
| `inspiration:list [--app <app>] [-s open\|done\|skipped\|all] [--format <format>]` | Gespeicherte Video-Links zum Nachmachen (Seite „Inspiration“), neueste zuerst, Standard nur offene. Jeder Eintrag mit `url`, `platform`, `author` (@Handle, wenn der Link ihn nennt), `thumbnail` (Vorschaubild auf R2), `note`, `app`, `format`. `--app none` / `--format none` zeigt Links ohne App bzw. ohne Format |
| `inspiration:add <link…> [--app <app>] [-n <notiz>]` | Links speichern, auch mehrere auf einmal oder mit Text drumherum. TikTok-Kurzlinks (`vm.tiktok.com`) werden aufgelöst; ein schon gespeichertes Video kommt mit `duplicate: true` zurück. Das Vorschaubild holt vibeschedule beim Speichern; fehlt es, lädt erneutes Hinzufügen es nach |
| `inspiration:update <id> [-f <format>] [-s open\|done\|skipped] [--app <app>] [-n <notiz>]` | Link dem Format zuordnen, das daraus wurde (ein offener Link ist damit erledigt), verwerfen (`-s skipped`), App oder Notiz ändern. `none` entfernt Format bzw. App, `-n ""` die Notiz |
| `inspiration:delete <id>` | Gespeicherten Link löschen |
| `analytics:overview [-d <tage>] [--app <id>] [--user <nutzer-id>] [--no-clippers \| --only-clippers] [--fresh]` | Alle Kanäle: Summen des Zeitraums (Standard 7 Tage, höchstens 90), Vergleich zum gleich langen Zeitraum davor (`change` in Prozent), Tagesverlauf und `summary` über alle Kanäle. `--app none` zeigt Kanäle ohne App |
| `analytics:account <kanal-id> [-d <tage>] [--fresh] [--media]` | Ein Kanal: Kennzahlen mit Vergleich, `series` pro Tag und alle Posts des Zeitraums mit Metriken, Link, Vorschaubild und zugehörigem vibeschedule-Post samt Format. `--media` gibt pro Post `media` aus dem Medienarchiv mit (siehe unten), `null` solange nichts archiviert ist |
| `analytics:channel <kanal-id> [-d <tage>]` | Statistiken eines Kanals, Standard 7 Tage |
| `analytics:post <post-id>` | Statistiken eines veröffentlichten Posts |

`<format>` und `<app>` nehmen die ID oder den Namen (Groß- und Kleinschreibung egal). `--user` filtert auf die Kanäle, für die dieser Nutzer zuständig ist (ID aus `users:list`), dazu die Kanäle der Clipper, die er betreut. `--no-clippers` lässt alle Kanäle weg, für die ein Clipper zuständig ist. `--only-clippers` zeigt nur diese Kanäle (Analytics nur für Clipper), mit `--user` die der betreuten Clipper (bei der ID eines Clippers die eigenen). Beides zusammen geht nicht.

Felder von `formats:create` und `formats:update`:

| Option | Bedeutung |
| --- | --- |
| `-d, --description <text>` | Beschreibung, `""` leert sie |
| `--app <app\|none>` | App, für die das Format gemacht ist |
| `--kind <photo\|video\|ugc\|none>` | Art der Posts |
| `--language <code\|none>` | Sprache der Inhalte, z. B. `de` oder `en` |
| `--lifecycle <idea\|testing\|active\|paused\|retired>` | Wo das Format insgesamt steht (pro Kanal gilt weiter der Status aus `formats:assign`). Ein anderer Stand als `retired` leert den Grund |
| `--retired-reason <text>` | Warum eingestellt, `""` leert ihn |
| `--playbook <markdown>` / `--playbook-file <datei.md>` | Wie das Format gemacht wird, als Markdown. Nur eins von beiden, `--playbook ""` leert es |
| `--spec <json\|none>` | JSON-Objekt, ersetzt die bisherige Spec: `minSlides`, `maxSlides`, `ctaSlide`, `aiImages` (`allowed`, `forbidden`, `only`, `mixed`), `captionPattern`, `hitThreshold` (Aufrufe, ab denen ein Post ein Treffer ist), `checklist` (Liste von Texten) |
| `--resources <json\|none>` | JSON-Array, ersetzt die bisherigen: `[{"label": "Skript", "value": "https://…", "kind": "script"}]` |

Werte wie `photo` oder `retired` sind egal in Groß- und Kleinschreibung.

Zuständige: Jeder Nutzer kann für Kanäle zuständig sein. Bei Admins und Team ist das nur eine Zuordnung zum Filtern. Ein Clipper sieht in der App nur seine Kanäle und postet sie von Hand, deshalb geht ein Kanal, den ein Clipper bekommt, auf „Nur manuell“. Wird der Clipper wieder entfernt, bleibt „Nur manuell“ stehen (`integrations:manual-only <kanal-id> --off` hebt es auf).

Analytics-Zahlen sind die aktuellen Gesamtwerte der Posts, die im Zeitraum veröffentlicht wurden (Tage in Europe/Berlin). Ein Tag in `series` zeigt also die Aufrufe der Posts dieses Tages, nicht die Aufrufe an diesem Tag. Der Feed wird pro Kanal 5 Minuten zwischengespeichert.

### posts:create

| Option | Bedeutung |
| --- | --- |
| `-c, --content` | Text, ein Wert pro Post |
| `-m, --media` | Medien-URLs aus `upload`, kommagetrennt |
| `-i, --integrations` | Kanal-IDs, kommagetrennt. Jeder Kanal bekommt denselben Text |
| `-s, --date` | Zeitpunkt in ISO 8601, z. B. `2026-12-01T09:00:00Z` |
| `-t, --type` | `schedule` (Standard), `draft` oder `now` |
| `--settings` | Plattform-Einstellungen als JSON für alle Kanäle, siehe [PLATFORM_SETTINGS.md](PLATFORM_SETTINGS.md) |
| `-f, --format` | Format des Posts, ID oder Name aus `formats:list`. Gilt für alle Kanäle |
| `--manual` | Manuell posten: Der Post bekommt den Termin, geht aber nicht an die Plattform. Die zuständige Person postet ihn selbst in der App (Seite „Posten“). In einer `--json`-Datei ist das `"manual": true` am einzelnen Post |
| `-j, --json` | Kompletten Request aus einer Datei senden, z. B. für eigene Texte oder Einstellungen je Kanal |

`--date` ist Pflicht, außer bei `--type now`. Im JSON-Request (`--json`) steht das Format als `formatId` (ID, nicht Name) und `"manual": true` am einzelnen Eintrag von `posts[]`. Entwürfe bleiben in vibeschedule und gehen erst beim Einplanen an die Plattform. Manuelle Posts gehen nie an die Plattform; ein Kanal, der in vibeschedule auf „Nur manuell“ steht, macht jeden Post manuell, auch ohne `--manual`.

## Medienarchiv

vibeschedule behält die Medien jedes veröffentlichten Posts auf R2, weil die CDN-Links der Plattformen ablaufen (TikTok nach etwa zehn Tagen). Bei jedem Feed-Abruf (Analytics, Formate, manuelle Posts) kommt dazu, was neu ist: die Medien des vibeschedule-Posts, aus dem der Post kam, und eine Kopie des Covers aus dem Feed. Von einem TikTok-Fotopost, der nicht aus vibeschedule kam, liefert der Feed nur das Cover; die übrigen Slides kommen per `posts:media`.

`analytics:account <kanal-id> --media` zeigt pro Post:

```json
"media": {
  "files": ["https://vibeschedule-media.vibelabs.to/archive/tiktok/7701653959865355552/b70e….jpg", "…"],
  "source": "UPLOAD",
  "cover": "https://vibeschedule-media.vibelabs.to/archive/tiktok/7701653959865355552/c1a5….webp",
  "kind": "PHOTO"
}
```

- `files`: Slides in Reihenfolge, bei einem Video das Video. Leer, solange nur das Cover bekannt ist.
- `source`: `POST` (Medien des vibeschedule-Posts), `UPLOAD` (per `posts:media`), `null` (nur Cover). Ein Upload ersetzt alles, der vibeschedule-Post füllt nur einen Post ohne Dateien.
- `kind`: `PHOTO` oder `VIDEO`, bei TikTok am Cover erkannt, sonst an den Dateien des vibeschedule-Posts; `null` wenn unbekannt. `kind: "PHOTO"` mit leerem `files` heißt: Slides fehlen noch.

Slides eines Fotoposts nachreichen:

```sh
vibeschedule posts:media <kanal-id> 7701653959865355552 slides/7701653959865355552_*.jpg
```

## Beispiele

Kanal-ID holen und einen Post einplanen:

```bash
vibeschedule integrations:list
vibeschedule posts:create -c "Neues Release ist live" -i <kanal-id> -s 2026-12-01T09:00:00Z
```

TikTok-Video, nur für Follower sichtbar, ohne Duette:

```bash
vibeschedule upload ./clip.mp4
vibeschedule posts:create \
  -c "Drei Tipps für bessere Fotos #fotografie" \
  -m "<path aus upload>" \
  -i <tiktok-kanal-id> \
  -s 2026-12-01T17:00:00Z \
  --settings '{"privacy_status":"followers","allow_comment":true,"allow_duet":false,"allow_stitch":false}'
```

Mehrere Plattformen mit eigenen Einstellungen je Kanal (IDs in der Datei ersetzen):

```bash
vibeschedule posts:create -j examples/multi-platform-with-settings.json
```

App, Formate und Zuständige für einen Kanal einrichten:

```bash
vibeschedule apps:create "Recipe Manager"
vibeschedule integrations:app <kanal-id> "Recipe Manager"
vibeschedule formats:create "Storytime" -d "Hook, drei Slides, CTA" --app "Recipe Manager" --kind photo --lifecycle testing
vibeschedule formats:assign "Storytime" <kanal-id> --status testing --note "erste Woche"
vibeschedule users:list
vibeschedule integrations:users <kanal-id> max@vibelabs.to,<nutzer-id>
```

Einen laufenden Clipper-Account auf ein neues Profil umstellen lassen:

```bash
vibeschedule clippers:onboarding clipping.anna@vibelabs.to   # Account-IDs und Kanäle
vibeschedule clippers:profile <account-id> --name Ethan --username ethanbulking \
  --bio "19 · skinny → strong · bulking diary" --topic "Zunehmen / Gym" \
  --search-terms "weight gain,bulking,gym food" --avatar ./ethan.jpg
vibeschedule clippers:tasks clipping.anna@vibelabs.to --open    # „Profil umstellen“ ist da
```

Posts für einen Clipper-Account gleich einplanen, auch bevor er verbunden ist: Jeder Onboarding-Account hat ab dem Anlegen einen Kanal (`channel.id`, bis zum Verbinden `channel.pending: true`). Beim Verbinden wird genau dieser Kanal zum TikTok-Account, die Posts bleiben daran:

```bash
vibeschedule clippers:onboarding clipping.anna@vibelabs.to   # accounts[].channel.id
vibeschedule posts:create --manual -c "Caption" -m <url1>,<url2> -i <channel.id> -s 2026-12-01T18:00:00Z
```

Gesammelte Inspiration mit dem Agent durchgehen: offene Links einer App holen, jedes Video ansehen, dann einem bestehenden Format zuordnen, ein neues anlegen oder verwerfen:

```bash
vibeschedule inspiration:list --app "Recipe Manager"
vibeschedule formats:list
vibeschedule inspiration:update <id> -f "Storytime"
vibeschedule formats:create "Fridge-Roast" -d "Kühlschrank zeigen, App bewertet die Reste"
vibeschedule inspiration:update <id> -f "Fridge-Roast" -n "Hook aus Sekunde 1 übernehmen"
vibeschedule inspiration:update <id> -s skipped -n "zu teuer zu drehen"
```

Ein Format als eine Quelle pflegen: Playbook aus einer Datei, Spec, Learnings, Vorlagen und Paradebeispiele, danach alles auf einmal lesen:

```bash
vibeschedule formats:update "Storytime" --playbook-file storytime.md --change-note "Hook höchstens 6 Wörter"
vibeschedule formats:update "Storytime" --spec '{"minSlides": 4, "maxSlides": 6, "hitThreshold": 10000}'
vibeschedule formats:log "Storytime" "Hook mit Zahl schlägt Frage, 3 von 4 Treffern" -k test_result
vibeschedule formats:asset-add "Storytime" ./overlay.png -k overlay
vibeschedule formats:pin "Storytime" <kanal-id> https://www.tiktok.com/@bulk108/photo/7701653959865355552 -n "perfekter Hook"
vibeschedule formats:show "Storytime" -d 90
vibeschedule formats:merge "Storytime v2" "Storytime"   # Doppeltes zusammenführen
```

Weitere Vorlagen liegen in [examples/](examples/): `tiktok-video.json`, `youtube-video.json`, `multi-platform-post.json`.

## Lizenz

AGPL-3.0, siehe [LICENSE](LICENSE).
