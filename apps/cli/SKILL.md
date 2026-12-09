---
name: vibeschedule
description: Use when scheduling or inspecting social posts via the vibeschedule CLI.
---

# vibeschedule CLI

`vibeschedule` talks to the vibeschedule public API (`/public/v1`). Every command prints JSON on stdout. Errors go to stderr with exit code 1, API errors as `API-Fehler <status>: <body>`.

## Setup

- Build from the monorepo root: `corepack pnpm@10.6.1 --filter ./apps/cli build`, then run `node apps/cli/dist/index.js` (or `vibeschedule` after `npm link` in `apps/cli`).
- `VIBESCHEDULE_API_KEY` is required (workspace key, Einstellungen > API-Schlüssel). Never print it.
- `VIBESCHEDULE_API_URL` defaults to `https://vibeschedule.vibelabs.to/api`.
- Run `vibeschedule auth:check` first. It returns `{ ok, apiUrl, integrations }`.

## Workflow

1. `vibeschedule integrations:list` to get channel ids. `identifier` is the platform: `x`, `linkedin`, `instagram`, `facebook`, `threads`, `tiktok`, `tiktok_business`, `youtube`, `pinterest`, `bluesky`. Skip channels with `disabled: true`.
2. Media must live in the media library. `vibeschedule upload <file-or-https-url>` returns `path`; pass that URL to `-m`. Do not pass third-party URLs to `-m`.
3. Optional: `vibeschedule posts:find-slot <channel-id>` returns `{ date }`, the next free posting slot.
4. Create the post:
   - Same text everywhere: `vibeschedule posts:create -c "<text>" -m "<url1>,<url2>" -i "<id1>,<id2>" -s <ISO-8601> [-t schedule|draft|now] [--settings '<json>']`
   - Different text or settings per channel: write a JSON file and run `vibeschedule posts:create -j post.json`.
5. Check with `vibeschedule posts:list` (default window: 30 days back to 30 days ahead, `--start`/`--end` to change).

## Rules

- One text per channel. There are no threads, comments or follow-up posts.
- `--date` is required unless `-t now`. Use UTC (`...Z`).
- `-t draft` keeps the post in vibeschedule only. `schedule` and `now` send it to the platform.
- A workspace can run `posts:create` 1000 times per hour (deleting, uploads and `posts:posted` do not count). A 429 says how many minutes until the next one goes through; wait, do not retry in a loop.
- To connect somebody else's account: `integrations:connect-url <platform>` gives the link they open, then run `integrations:sync`. `integrations:manual-only <channel-id>` makes a channel manual-only (`--off` reverts). An account Post for Me cannot reach (e.g. on a cloud phone) gets a channel without a connection: `integrations:offline <platform> <name> [-u <handle>] [--picture <file|url>] [--app <app>] [--users <emails>]` (`offline: true` in `integrations:list`); plan its posts with `--manual`. Such a channel has no Post for Me feed: send what its public profile shows with `integrations:feed <channel-id> <file.json>` (posts with `id`, `postedAt`, `url`, `caption`, `metrics: {views, likes, comments, shares, saves}`), then analytics and its manual posts show the numbers.
- `--manual` schedules a post that never goes to the platform: a person posts it by hand in the app from the "Posten" page. Use it for accounts that are posted manually; a channel set to manual-only makes every post manual anyway.
- `--settings` applies the same object to every channel in `-i`. For channels on different platforms, use `-j` with one `settings` object per channel.
- Settings use Post for Me field names in snake_case, for example TikTok `privacy_status`, `allow_comment`, `allow_duet`, `allow_stitch`; YouTube `title`, `privacy_status`, `tags`; Instagram `placement`. Full list in `apps/cli/PLATFORM_SETTINGS.md`. Do not set `__type`, the backend adds it.
- Apps, formats and responsible users: `apps:list|create|rename|delete`, `integrations:app <channel-id> <app|none>`, `formats:create|update|delete|assign|unassign|show` (`formats:assign <format> <channel-id> --status active|testing|paused --note <text>`), `users:list`, `integrations:users <channel-id> <ids-or-emails|none>`. Formats and apps take an id or their name. Assigning a CLIPPER user to a channel makes it manual-only; admins and team members are only labels. `--user <user-id>` on `integrations:list`, `posts:list`, `formats:overview` and `analytics:overview` limits to that user's channels. `--no-clippers` leaves out clipper channels, `--only-clippers` keeps only them (e.g. `analytics:overview --only-clippers` for clipper numbers; with `--user` the clippers that user looks after).
- A format is the single source of truth for how it is made. Read it with `formats:show <format> [-d 1..365] [--hit-threshold <n>]`: metadata (`app`, `kind`, `language`, `lifecycle`), `playbook` (Markdown), `spec`, `resources`, `summary` (posts, median, hit rate), `integrations`, `inspiration`, `logs`, `assets`, `referencePosts`, `posts`, `upcoming`. Read it before making posts for a format.
- `formats:create <name>` and `formats:update <format>` take `-d`, `--app <app|none>`, `--kind photo|video|ugc|none`, `--language <code|none>`, `--lifecycle idea|testing|active|paused|retired`, `--retired-reason`, `--playbook <md>` or `--playbook-file <file.md>`, `--spec '<json object>'|none`, `--resources '<json array>'|none`; update also `--name` and `--change-note` (only with a new playbook, logged as `RULE_CHANGE`). Update sends only the passed fields, everything else stays. `--spec`/`--resources` replace the whole value. Spec keys: `minSlides`, `maxSlides`, `ctaSlide`, `aiImages` (allowed|forbidden|only|mixed), `captionPattern`, `hitThreshold`, `checklist`.
- Format log, files and examples: `formats:log <format> <text…> [-k learning|rule_change|test_result|decision|note] [--post-url <link>]`, `formats:log-delete <format> <log-id>`; `formats:asset-add <format> <file|url> [-l <label>] [-k reference|overlay|template|other] [--no-upload]` (files and foreign URLs are copied to R2 first, `--no-upload` keeps a plain link), `formats:asset-delete <format> <asset-id>`; `formats:pin <format> <channel-id> <link|platform-id> [-n <note>]`, `formats:unpin <format> <ref-id>`. Ids come from `formats:show`.
- `formats:merge <source> <target>` moves everything of `source` (posts, hand-posted formats, inspiration, channels, log, files, references) to `target` and deletes `source`. It cannot be undone; ask before merging.
- Format of a published post, also one posted by hand that only exists in the channel feed: `posts:set-format <channel-id> <link|platform-id|pfm-id> <format|none>`, many at once with `--file list.json` (`[{"post": "<link>", "format": "<name>"}]`). Looks back 365 days. Afterwards the post counts for that format in `formats:overview` and `analytics:account` shows it as `format`.
- Clipper onboarding: `clippers:onboarding [user]` lists each clipper's accounts (account id, handed-out profile, `plan.stage`, `channel`, `tasks`). Every account has its `channel` from the start; `channel.pending: true` (also `pending` in `integrations:list`) means not connected yet. Schedule posts on it right away with `posts:create --manual -i <channel.id>`; they stay on the channel when the account gets connected. `clippers:profile <account-id> --name --username --bio --topic --search-terms a,b --avatar <file>` sets the profile; on an account that is already created or connected this opens the task "Profil umstellen" by itself. `clippers:task <account-id> "<title>" [-d <text>]` or `--profile` adds a task the clipper checks off on the "Manuell posten" page, `clippers:tasks [user] --open`, `clippers:task-done <task-id> [--undo]`, `clippers:task-delete <task-id>`.
- After somebody published a manual post by hand (e.g. on a cloud phone): `posts:posted <post-id> [--url <link>]`, `--undo` reopens it.
- Media archive: vibeschedule keeps the media of every published post on R2 (platform CDN links expire). `analytics:account <channel-id> --media` adds `media: { files, source, cover, kind }` per post: `files` are the R2 URLs of the slides in order (or the video), `cover` the R2 copy of the feed cover, `kind` `PHOTO`/`VIDEO`, `source` `POST` (the vibeschedule post's media), `UPLOAD` or `null` (cover only). `posts:list --media` adds `media` (URLs in order) to each vibeschedule post. The feed has only the cover of a TikTok photo post published outside vibeschedule, so `kind: "PHOTO"` with empty `files` means slides are missing: send them with `posts:media <channel-id> <link|platform-id> <files-or-urls…>` (JPEG/PNG/WebP, max 35; files are ordered by name, `_2` before `_10`; a list with URLs keeps its order). An upload replaces the post's slides; sending the same files again changes nothing.
- `posts:delete <post-id>` removes the whole group (all channels of that post). `posts:delete-group <group>` takes the `group` field from `posts:list`.
- Do not create `schedule`/`now` posts unless the user asked for publishing. Use `draft` for tests.

## JSON request

```json
{
  "type": "schedule",
  "date": "2026-12-01T17:00:00Z",
  "tags": [],
  "posts": [
    {
      "integration": { "id": "<tiktok-channel-id>" },
      "value": [
        {
          "content": "Caption #tag",
          "image": [{ "id": "media-1", "path": "https://vibeschedule-media.vibelabs.to/..." }]
        }
      ],
      "settings": { "privacy_status": "public", "allow_comment": true }
    }
  ]
}
```

`value` has exactly one element. `image` holds images and videos. More templates: `apps/cli/examples/`.

## Analytics

- `vibeschedule analytics:channel <channel-id> -d 7|30|90` returns `[{ label, data: [{ total, date }], percentageChange }]`.
- `vibeschedule analytics:post <post-id>` returns the same shape for one published post.
