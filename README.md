# Invites

Swipe on events with your friends. Someone adds an event (title, description, place, tags, dates);
everyone else gets it in a swipe deck. Swipe right and you're in that event's group, where you can
vote on a day, drop a chat link and sort out logistics. Swipe left and it's gone for you.

Built for a small circle of friends: **real accounts (name or email + own password), invite links to join, optional email notifications.**

- SvelteKit 3 (adapter-node) + SQLite (`better-sqlite3`), mobile-first PWA
- One container, one volume (`/data/invites.db`)

## How access works

**Accounts.** Everyone signs in with their name (the username) or email plus their own password (scrypt-hashed). Nobody can switch into
someone else's account: there is no name picker and no shared password. Changing your password signs your other devices out.
Login is rate-limited (5 failed attempts per IP per 15 min, plus a global cap).

**Joining.** On `/admin` make an invite link (one person, or a group chat of up to 50). They open it, type their name, then pick a password and
optionally add an email. Links expire after 14 days. On a brand-new install the login page offers to create the first account, which becomes admin.

**List view.** The swipe tab has a Cards / List switch (remembered per device; `/?view=list` forces it). The list shows every open event by month with\nits flags, keen count, and ✕ / ✓ buttons that swipe it without opening the card.\n\n**Calendar clashes.** In Settings a person can paste a private iCal link (Google's "secret address in iCal format", Outlook/iCloud equivalents). It is
fetched server-side (https only, private/local addresses blocked, 5 MB / 12 s caps), re-read about every 3 hours, and only busy blocks plus a short
title are kept for the owner. The link is stored AES-256-GCM encrypted with a key derived from the server secret, so changing `INVITES_PASSWORD`
or `SESSION_SECRET` means people reconnect. Single-day events that overlap show a "Clash" flag (day-level; events have no times yet) to that person only;
"Not a clash" hides one. Entries from the Invites feed itself (`invites-<id>@…` UIDs, or mentioning our host), cancelled and free entries are ignored.
`CAL_ALLOW_PRIVATE=1` lifts the address guard (smoke tests only).

**Later.** The deck has an "I'll come back to it" button: the card goes to the back of that person's deck (saved, so it stays there; the most recent
snooze goes furthest back). It isn't a swipe, so it still counts as "to go" on the people dashboard.

**People dashboard.** `/admin` shows each person's sign-up trail (link, opened, password, email), when they were last seen (updated at most hourly),
how they joined, and their yes / no / still-to-swipe counts on upcoming events. **Delete** is permanent: it removes their swipes, comments, votes and
ratings, and moves events they made to the admin who deleted them. You can't delete yourself or the last admin, and the name must be typed to confirm.

**Share previews.** Any member can tap "Get a share link" on an event. A stranger opening `/s/<secret>` sees that one event as a card (no names,
no chat link). Interested leads to account creation (name, then password) and they land on the event already keen; Not for me counts as a pass for
the sharer and asks whether they want to see other events (noted either way); yes makes an account without marking them keen. A link holds 5 people, lasts 14 days, closes if the
event is locked, and the member can switch it off. The sharer is told (daily brief) when someone joins through it.

**Ratings.** Once an event has happened (or, for a run of dates, started), people who were in can score it 1 meh / 2 good / 3 loved it, or say
they didn't go (kept out of the average). Ratings are anonymous: the average only shows once two people have rated, and the daily brief asks
once for people who haven't.

**Existing people / personal links.** A person's personal link (`/join/<secret>`) only signs in while they have no password yet: it drops them on
a "pick a password" page, after which the link just points to the sign-in page. Admin **Reset sign-in** clears someone's password, signs them out
everywhere and makes a fresh link.

**Email sign-in link.** If email sending is configured, the login page has "Email me a sign-in link" (one-use, 15 minutes). It doubles as password reset.

**Email notifications** (optional, per person, turned on by adding an email): a **daily note** only on days something happened (someone joined or
left, a go-ahead number was reached, a waiting-list spot opened, date votes, comments), sent from 08:00 London time; and a **weekly roundup** on Sunday
evening with new events you haven't swiped on, what's coming up for you, and an optional admin note (set on `/admin`, goes out once). Both can be switched
off in Settings or with the one-tap unsubscribe link in every email. Anyone without an email is asked for one with a popup each time they open the app.
Mail is sent through Resend (`RESEND_API_KEY`, `MAIL_FROM`); without them everything else works and the email options say so.

**Admin.** The first account, or the person named by `ADMIN_NAME` (default `INVITES_API_PERSON`, then `Stephen`) while nobody is admin yet.
Admins get **Manage people** in Settings (`/admin`): invites, reset or pause people, main tags, the weekly note, and "send now" buttons for the emails.

## Configuration

| Variable | Required | Notes |
|---|---|---|
| `INVITES_PASSWORD` | yes | No longer a login: a server secret (8+ characters) mixed into session signing. Changing it signs everybody out |
| `RESEND_API_KEY`, `MAIL_FROM` | no | Turn on email (sign-in links, daily note, weekly roundup). `MAIL_FROM` must be on a domain verified in Resend, e.g. `Invites <invites@blacklocks.uk>` |
| `ADMIN_NAME` | no | Who is admin (first match by name, only used while nobody is admin yet). Defaults to `INVITES_API_PERSON`, then `Stephen` |
| `ORIGIN` | yes (behind a proxy) | Public URL, e.g. `https://invites.blacklocks.uk`. Needed for SvelteKit's form CSRF check |
| `DB_PATH` | no | Defaults to `/data/invites.db` in the image |
| `INVITES_API_TOKEN` | no | Enables the JSON API at `/api/v1` (bearer token, 24+ characters, e.g. `openssl rand -hex 32`). Unset = API returns 404 |
| `INVITES_API_PERSON` | no | Name the API acts as (default `Stephen`); created on first use |
| `SESSION_SECRET` | no | Otherwise generated once and stored in the database |
| `TZ` | no | `Europe/London` in the image; decides what "today" means |

## Deploy on Unraid (Cloudflare Tunnel → NPM)

1. **Image.** Push this repo to GitHub. The workflow in `.github/workflows/docker.yml` builds and pushes
   `ghcr.io/<your-github-username>/invites:latest` on every push to `main`. The first push creates a *private*
   package; either make it public (GitHub → Packages → invites → Package settings), or run
   `docker login ghcr.io` on Tower with a token that has `read:packages`.
2. **Container** (Docker tab → Add Container, or use `compose.yml`):
   - Repository: `ghcr.io/<user>/invites:latest`
   - Network: `stephenproxy`
   - Path: `/mnt/user/appdata/invites` → `/data` (read/write)
   - Variables: `INVITES_PASSWORD`, `ORIGIN=https://invites.blacklocks.uk`, `TZ=Europe/London`
   - Extra Parameters: `--user 99:100` (so the bind mount owned by `nobody:users` is writable)
   - No published port is needed. Add one only for LAN testing.
3. **NPM proxy host:** `invites.blacklocks.uk` → scheme `http`, forward host `Invites` (container name),
   forward port `3000` (the container's *internal* port). **Force SSL off**, no Cloudflare Access.
4. **Cloudflare:** a proxied CNAME `invites` → the tunnel (`<tunnel-id>.cfargotunnel.com`), and a public hostname
   on the tunnel pointing at `http://NginxProxyManager:8080`, as for the other services.
5. Open the URL on a phone and use "Add to Home Screen" to install it as an app.

Health check: `GET /healthz` (public, returns `ok`). The image includes a Docker `HEALTHCHECK`.

## Backups

Everything lives in `/mnt/user/appdata/invites/invites.db` (plus `-wal`/`-shm` files while running). Stop the
container or use `sqlite3 invites.db ".backup copy.db"` for a consistent copy.

## Develop

```sh
npm install
INVITES_PASSWORD=dev-password-1 npm run dev
```

Build and run the production server, then run the end-to-end smoke test against it:

```sh
npm run build
INVITES_PASSWORD=test-password-123 MAIL_TEST_FILE=/tmp/mail.jsonl ORIGIN=http://localhost:3100 PORT=3100 DB_PATH=/tmp/invites-test.db node build &
BASE=http://localhost:3100 MAIL_TEST_FILE=/tmp/mail.jsonl npm run smoke
```

Run the smoke test against a fresh database each time (it trips the login rate limiter on purpose).

Notes:
- `better-sqlite3` 13 ships prebuilt binaries inside the package, so installs use `--ignore-scripts`
  (npm would otherwise try to compile it from source).
- SvelteKit 3: config lives in `vite.config.js`, and `#lib/...` replaces `$lib` (see `imports` in `package.json`).

## Spots, clubs and prices

- **Spots:** an event can have a limit (e.g. 3 tickets). The first people to say they're keen get the spots; anyone else can
  still say they're keen and joins a waiting list, moving up when someone drops out.
- **Clubs:** a club groups one kind of event (movie club, gigs). Anyone can start or join one and see who else is in it. Events
  can belong to a club, but they stay open to everyone, club member or not.
- **Prices:** rows per venue or ticket type, each optionally an estimate (`~`). Cards show the range.
- **Settings** (your name, top right): profile (name, email, password), email choices, calendar feed, travel stations, sign out.

- **TBC price and date:** tick "Price to be confirmed" / "Date to be confirmed" on the event form (or `price_tbd` / `date_tbd` in the API). A TBC price shows as "Price TBC" and drops price rows; a TBC date keeps its start date as a rough placeholder (still needed for sorting), shows as "Date TBC", and stays out of calendar feeds until a poll date is picked.
- **Anytime events:** tick "No date yet" for things like a museum trip. No dates are needed; the card says "Anytime", it never expires, stays out of calendars, and sorts after dated events. The creator gives it a date later by editing it (or `anytime: false` + `start_date` in the API). Optional **go ahead at N** shows "2 of 4 keen" and "Enough keen" once reached. Internally the start date is the sentinel `9999-12-31`.
- **Main tags:** admin sets a short list of main tags (default gig, cinema, sport, food, trip, outdoors). The deck shows only those as filter chips, with the rest behind "More"; the event form offers them as quick picks. Other tags still work everywhere. `GET /api/v1/tags` (`list_tags`) lists main and other tags.
- **Lock and held spots:** the organiser can lock an event (optional note): it disappears from the deck for anyone who has not swiped, stays visible on plans for people already in, and new "interested" swipes are refused (409) unless a spot is held for them. They can also hold spots (needs a spot limit): generic ("plus one") or for a named person on the app, who goes straight in when keen. Held spots come off the free count and never bump people already going. Managed from the Organiser panel on the event page; API `PATCH /events/{id}` accepts `locked`, `lock_note`, `reserved:[{person?,note?}]` and returns `locked`, `lock_note`, `held_spots`.

## Club polls

A club member starts a poll (Clubs, then the club, then Start a poll): a title, an optional closing date and two or more options
(name, link, note, picture). The club is told, and anyone with an unanswered poll sees a banner on the swipe tab.

- **Voting:** the poll's link `/p/<token>` shows the options as swipe cards: nope or keen (then the same "How keen?" 1 to 3 meter as the main deck), then a last card to add
  an option of your own (three each; the poll's maker has no cap, polls hold 40). Votes are named and shown on the results page.
- **Guests:** anyone with the link can vote without an account, giving just a name (kept in a cookie for that poll; names can't
  match a club member or another guest). Guests see only a "votes recorded" card, which offers a sign-up that carries their
  votes and suggestions across and adds them to the club (10 sign-ups per poll link). Up to 30 guests per poll. The maker can remove
  guests, switch voting by link off, or get a new link. Guest rows are deleted 30 days after a poll closes.
- **Results:** `/polls/<id>`, for club members. Ranked by yes votes, "very keen" votes break ties, ties share a rank. Any member can
  turn any option into an event (once per option): it joins the deck with no date yet, in the club, and people who said yes are told.
- **Closing:** by the closing date (checked daily) or by hand; the club is told the winner. It can be reopened.
- Admin people dashboard shows poll votes and polls made. Polls need a mail setup only for the emails; in-app they always work.

## Ideas for later

- Notifications via the self-hosted ntfy server
- Calendar (.ics) export, map pins for locations

## API (for an MCP gateway or scripts)

Set `INVITES_API_TOKEN` to enable it. Send `Authorization: Bearer <token>`. The OpenAPI spec is public at
`/api/v1/openapi.json`.

| Operation | Request |
|---|---|
| `list_events` | `GET /api/v1/events?scope=upcoming\|past\|all&q=text` |
| `get_event` | `GET /api/v1/events/{id}` (adds date poll and comments) |
| `create_event` | `POST /api/v1/events` JSON `title`, `start_date` (+ `description`, `location`, `tags[]`, `end_date`, `chat_link`, `image_url`, `decide_by`, `media_link`, `capacity`, `club`, `prices[]`). 409 on same title + start date |
| `update_event` | `PATCH /api/v1/events/{id}` (only events the API person created) |
| `my_plans` | `GET /api/v1/plans` |
| `list_clubs` | `GET /api/v1/clubs` (names, members; put an event in a club by name with `club`) |
| `create_poll` | `POST /api/v1/polls` JSON `club`, `title`, `options[]` (`title`, `note`, `link`, `image_url`), optional `description`, `closes_at`. Returns `vote_link` to paste into a chat |
| `list_polls` / `get_poll` | `GET /api/v1/polls?club=name`, `GET /api/v1/polls/{id}` (options ranked, who is keen, any event made) |
| `preview_link` | `POST /api/v1/link-preview` (suggest event fields from a public page; nothing is saved) |

`prices` is a list of `{label, amount (GBP), estimate}` rows, one per venue or ticket type; `price_min` / `price_max` still work
as a shortcut for a single price or a range. `capacity` limits how many people can go; the rest wait in order (`waiting_list`).

It cannot swipe, join, comment or delete. Failed token attempts share the login rate limiter (5 per IP per 15 minutes).

## Travel times (optional)

People can set a private home and/or work station on `/stations`; events with a London location then show a typical evening (18:30) journey time on the swipe card, Plans and the event page.

- Journeys: TfL Journey Planner. Works anonymously (rate limited); set `TFL_APP_KEY` (free from api-portal.tfl.gov.uk) for higher limits.
- Venue coordinates: OpenStreetMap Nominatim (1 request/second, Greater London only). Results are cached on the event and in the database (3 days for journeys).
- If either service is unreachable the time is simply not shown. `TFL_BASE` / `GEOCODE_BASE` can point at other servers (the smoke tests use a fake one).
