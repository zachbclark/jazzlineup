# NOTES.md — the institutional memory

Everything a fresh collaborator (human or AI) needs that the code alone
doesn't say.
Strategy, community plans, and session-protocol notes live in
NOTES-private.md (gitignored, Zach's machine only). Written 2026-07-19, when the site spanned six cities, 72
venues, ~2,700 upcoming events. Read this before touching crawlers.

## What this site is

Jazz Lineup lists SHOWS, not venues (reframed by Zach 2026-07-26: the
old bar was "would a jazz fan plan their week around this room's
calendar," which is venue-centric and wrong). A room earns a crawler if
it books shows a jazz fan would want to see — the musicians you love
play rooms you'd never think to check, especially in LA. Jazz clubs are
included wholesale — everything they book. Mixed-genre rooms are
filtered to their jazz nights; showing 3 real shows beats padding (the
Gold-Diggers precedent, now also Garcia's). Even a room with one great
jazz night a quarter can earn a filtered module — that one night is the
point. Consequence: the known-artist net (_jazzartists.js) is the main
recall lever; every name added improves every filtered venue at once.
City Winery Boston (once rejected as too-rarely-jazz) deserves a second
look under this bar.

Standing directives from Zach, in order:
1. NYC takes priority. Always.
2. Clean UI is paramount. Black + gold (#e8b458), venue-color chips.
3. The em dash is BANNED from user-facing copy (reads as AI). Join with
   " · " or rewrite the sentence.
4. Personnel (who's on the bandstand) is a core feature, not a nicety.
   "personnel is very important for me to show."
5. Crawls may take as long as they need if they get the data.
6. Give an assessment BEFORE implementing anything nontrivial.
7. NO AI-STYLE LANGUAGE anywhere public (2026-07-26): no corporate "we",
   no marketing cadence, no clever constructions. Short plain sentences,
   Zach's casual register. Read it out loud; if it sounds like a press
   release or a chatbot, rewrite. PR descriptions: three plain lines max.
   Full rule in CLAUDE.md.

## Architecture in one breath

Zero-dependency Node crawlers (`crawler/`) write `data/events-<city>.json`.
A Lambda (6-min timeout) runs the full crawl every 4 hours and publishes
the JSON + the built frontend to S3 behind CloudFront. React frontend
(`web/`), zero-dependency static server (`server/`) for local dev and UI
tests, CDK stack (`infra/`). Cities: nyc la chi sf par lon. `CITIES` in
`web/src/api.js` holds label/slug/clock24 per city (Paris and London render
24h times like "20h30" via setClock24, called synchronously in the App body).

DATA vs CODE, the #1 support question: merging to main deploys CODE via
GitHub Actions. DATA only changes when the crawler Lambda runs (4h schedule,
or manual invoke). "I deployed but the new venue isn't showing" is always
this.

data/ is GITIGNORED (since 2026-07-20; it used to be tracked and every
local crawl dirtied ten files into unrelated PRs). Prod S3 is the source
of truth; `npm run data:pull` fetches the live public feeds into data/
for local dev, UI tests, and audit scripts — at most 4h stale, often
fresher than a checked-in snapshot ever was. Local crawls overwrite the
same files freely. The Lambda never touches repo data (it reads/writes
S3 directly), and the CDK stack bundles only web/dist + crawler/.

HISTORICAL ARCHIVE (PARAMOUNT per Zach 2026-07-20: "it is SOO hard to
find past jazz shows"): every Lambda crawl also writes each city file to
archive/<city>/<UTC date>.json in the same bucket — the day's last crawl
wins the key. The live feeds trim past events; the archive is the ONLY
place the gigography (dated, personnel-resolved lineups) survives, and
it cannot be backfilled — protect it. Never lifecycle-expire archive/*,
never let a "cleanup" touch it. Publicly fetchable like the feeds
(jazzlineup.com/archive/nyc/2026-07-21.json). Query the corpus with
DuckDB or Athena straight off S3; an artist-history feature or the
Athena analytics project (Brian) can build on it later. Recording
begins with the first post-merge crawl (2026-07-20); earlier history is
gone, which is exactly why the archive exists.

Manual Lambda invoke (--cli-read-timeout 0: the full crawl outlives the
CLI's 60s default, which "errors" while the Lambda finishes fine):

    FN=$(aws cloudformation describe-stacks --stack-name JazzLineup --query "Stacks[0].Outputs[?OutputKey=='CrawlerFunctionName'].OutputValue" --output text)
    aws lambda invoke --cli-read-timeout 0 --function-name $FN /tmp/out.json && cat /tmp/out.json

One city only (targeted refresh after adding/fixing a venue; payload takes
"par" or ["par","ber"], typos fail loudly, no payload = full crawl):

    aws lambda invoke --cli-read-timeout 0 --cli-binary-format raw-in-base64-out \
      --payload '{"city":"par"}' --function-name $FN /tmp/out.json && cat /tmp/out.json

Partial runs skip the aggregate ProblemClubs metric on purpose — a subset
reporting 0 would reset the ~24h drift alarm and mask a rotting venue in a
city the run never touched (per-city dimensions still emit).

ARCHIVE PAGE (beta, 2026-10-31): /archive/<city>[/YYYY-MM[-DD]][?q=name],
reached from the Calendar | List | Archive toggle. It reads clean history
files at /history/<city>/index.json, /history/<city>/YYYY-MM.json and
/history/musicians.json, built by scripts/build-history.mjs from the raw
archive (status per show: happened / cancelled / unconfirmed; title edits
merged; bill swaps become "originally listed" notes). The builder runs ONLY
on the Mac for now, so the live archive is frozen at its last upload until a
daily history Lambda exists. Manual refresh:

    BUCKET=$(aws cloudformation describe-stacks --stack-name JazzLineup --query "Stacks[0].Outputs[?OutputKey=='BucketName'].OutputValue" --output text)
    aws s3 sync s3://$BUCKET/archive/ ~/jazzlineup-archive-backup/archive/
    node scripts/build-history.mjs
    aws s3 sync data/history s3://$BUCKET/history/ --content-type application/json --cache-control "public, max-age=3600"

A missing history file comes back from CloudFront as index.html with a 200,
so the page checks content-type. Main purpose (Zach): artist search across
cities. Past shows carry no venue links (their pages are gone); no images.

## Crawler conventions

Module contract: export `parse(input, ...)` as pure testable function(s) and
`async crawl(ctx)` that fetches live. `crawl` may receive
`ctx.previousEvents` (prior crawl's events for this venue, id-stable) — use
it to avoid refetching detail pages. Events go through
`makeEvent(applyLateNight({...}))`; ids are `clubId:date:slug(title)` and
must stay stable across crawls, they're the enrichment reuse key.

`crawler/run.js` gotcha that once WIPED a city file: `targetIds` must be
built from ALL of the city's clubs even when `--club` narrows the crawl,
otherwise the merge drops every other club's events. It's fixed; never
regress it. `--club x --city y` is safe now.

Politeness: `sleep()` between page fetches, `maxPages` caps on detail-page
enrichment (venues fill over successive crawls via prior-reuse), concurrency
~3. We fetch each venue a handful of pages every 4 hours; that's fine.
Lodge Room 429s on back-to-back fetches — one homepage hit per crawl only.

Seasonal venues: a registry entry may carry `emptyOk: true` (92NY, whose
jazz is mostly the Jazz in July festival) — its module returning 0 events
logs as off-season instead of SUSPECT, so a dark hall doesn't nag the
drift alarm. A shared module is emptyOk only if every club it serves is.

### The personnel machinery (lib.js)

- `parsePersonnel(text)` — dash-run rosters: "Name - instrument Name -
  instrument". Trailing glue (", and") is trimmed from instruments;
  connector words (With/featuring/avec) never join a name (lastNameRun).
- `personnelFromLines(text)` — line-per-player rosters (European detail
  pages, Baked Potato h3s). Strict: whole right side must be instrument
  words, needs 2+ players.
- `personnelFromStrongTags(html)` — bolded-name rosters (Barbès/ViewCy:
  `<strong>Name</strong> - instruments,`). Most precise; try before
  parsePersonnel where markup has strong tags.
- INSTRUMENTS set includes French (batterie, contrebasse, trompette...,
  accents NFD-stripped) and world/folk (ukulele, kora, balafon, bandoneon,
  congas...). German (Schlagzeug etc.) still TODO for Berlin.
- `_jazzartists.js` — known-artist safety net (~140 names) rescuing
  keyword-filtered venues without genre tags. Add names when the recall
  audit finds a miss (Bill Frisell at Zebulon was the founding case).
- Names-only rosters are legitimate personnel (Bar Bayeux "w/Adam Kolker,
  Jeremy Stratton", A-Trane "HEUTE MIT:"): emit instrument '' and the UI
  skips the instrument span. Validators are strict — every part must read
  like a 2-4 word capitalized name, billing words (band/trio/presents)
  poison the whole run, and ambiguous dash-splits (Werra-Magro) reject
  rather than guess.
- `titleCaseName` fixes ALL-CAPS/lowercase roster names (A-Trane, Zig Zag);
  leave mixed-case names alone.
- `_enrichdetails` `alsoFill`: fields filled on a fetch but never
  TRIGGERING one. Use for data published later than the roster (New
  Morning times/prices) or missing on some shows (Zig Zag rosters) so
  incomplete shows don't refetch forever and starve new ones.
- 2026-07-18 personnel sweep verdicts, so nobody re-recons these: rosters
  FOUND at New Morning + Bal Blomet + Sunset/Sunside (Paris detail pages;
  Sunside's <div class=artistes> is UNQUOTED-attr markup), Mr. Tipple's
  (pipe-separated, already in the tribe description), PizzaExpress
  (__NEXT_DATA__ band_line_up_copy), Blue Note Tokyo + Cotton Club (artist
  pages, two MEMBER markups; the reserve page's details block also has
  per-date SET TIMES — the "no times in this view" note was wrong), Zig Zag
  (detail pages, chaotic case). STRUCTURAL (no roster exists; list in
  personnel-audit.mjs): Blue Note NYC/LA, Birdland, Cellar Dog, Nublu,
  Yoshi's, 606, Andy's, Harvelle's, Vibrato, Schlot + the generators.

### Shared platform helpers (crawler/clubs/_*.js)

_dicepartners (DICE API; TRUST genre_tags when present, keyword+artist net
otherwise; fallbackKey for venues whose page key-scrape fails), _tribe
(Events Calendar REST; parallel page fetches; Sunset/Sunside need tiny
perPage + 60s timeout, their server takes 30-50s/request), _ics (Vortex),
_viewcy (Barbès, Close Up), _simpleevents (Pocket, Keys; enrichPersonnel
option), _enrichdetails (generic detail-page enrichment: copies prior-crawl
fields by id, fetches only what's missing, never overwrites), _seetickets,
_turntable, _wixevents, _fr (French dates).

### Hard-won parsing lessons (do not relearn these)

- NEVER assume field shapes. PizzaExpress cost four rounds: dates are prose
  ("Thursday 16th July", no year), prices are PENCE, itemsPerPage must be
  30 (their widget's value; 100 returns empty).
- Strip HTML comments BEFORE matching (Duc des Lombards: a template comment
  containing 'annule' inside every date block ate the whole venue).
- Decode entities before prefix-stripping (Bar Bayeux "&amp; 9:30" became
  a show called "& 9").
- Unicode dashes: date-range regexes must cover the whole hyphen block.
  The Vanguard silently lost an entire week to &#8209; (U+2011). Dash
  classes: `[-–—‐-―−]`.
- Sites serve different markup to non-browsers than DevTools shows
  (single-quoted attributes at Blue Note; regexes accept both quote styles).
- JSON-LD blobs can be malformed (New Morning's 130KB array fails
  JSON.parse) — keep a regex-based lenient fallback, and make sure the
  strict path's "success" isn't a false positive (their EventVenue node
  matched a loose /event/i filter and starved the fallback).
- zsh eats `!` in one-liners — write diagnostic scripts to files.
- Import alias collisions in test.mjs (bpParse, spParse...) — rename on
  collision, node errors are cryptic.

## Audits — how we know we're not missing shows

- `scripts/personnel-audit.mjs` — local coverage table per venue
  (pers%/det%/sets%), STRUCTURAL set marks venues that can never have
  rosters. Run after crawls; worst-first.
- `scripts/recall-audit.mjs` — Songkick diff (runs on Zach's Mac; venue
  list in the script). Findings feed _jazzartists.
- `scripts/nycjr-audit.mjs` — THE monthly ritual. The NYC Jazz Record's
  calendar (paper of record) ships only in their issue PDF. Grab it from
  nycjazzrecord.com, `pdftotext -layout`, run the script (it rebuilds the
  PDF's three print columns by char offset: ~0/~80/~158). First run caught
  the Vanguard U+2011 bug. Its "untracked rooms" list is the ranked NYC
  expansion shortlist: Five Spot Jazz, Aman, Roxy Lounge, The Stone at The
  New School, Red Pavillion, Sour Mouse, Birds, SEEDS, Ibeam, Iridium.
- Ethan Iverson's do-the-gig venue list (old but trusted, cross-referenced
  2026-07-18): The Stone, Iridium, SEEDS and Ibeam appear on BOTH his list
  and the NYCJR shortlist — that's the ranked top of NYC Tier 2. (Mezzrow
  looked like a gap at first read but is already tracked — smalls.js
  serves both rooms.)
- NYC EXPANSION 2026-07-20: The Stone + SEEDS + Ibeam SHIPPED (see the
  registry for the parsing notes: Stone's lexicon-free roster parser and
  residency-titled generics, SEEDS' seeds.calendar Tockify feed, Ibeam's
  "upcoming"-not-"items" Squarespace blog with the program in the post
  body). Verification VERDICTS from the same session, so nobody re-recons:
  Swing 46 CLOSED (site hours all say CLOSED, last calendar entry Dec
  2023). Minton's has NO web presence (mintonsharlem.com is a casino-spam
  domain squat — do not trust it; mintonsplayhouse.com dead; verify the
  room's status in person before any seed). Ginny's Supper Club: site is a
  splash page; music lives on redroosterharlem.com/music-schedule with no
  parseable feed found; looks brunch-led — curation call deferred.
  Soapbox Gallery DORMANT (Squarespace events collection empty across
  months). Still-unverified candidates: Room 623, Tomi Jazz, The Owl,
  Cleopatra's Needle (site alive, no calendar tech on homepage), Gin
  Fizz, Scholes Street Studio, Bushwick Public House, 11th Street Bar,
  Halyard's, NYC Baha'i Center. Arturo's is ACTIVE nightly with no
  published calendar — a generator venue like Wally's, good follow-up.
  Curation calls for Zach: Knickerbocker, Cafe Carlyle, Saint Peter's.
  Iridium is next up and needs the jazz-filter treatment (Wix + TicketWeb;
  books blues/rock/tribute alongside jazz — Gold-Diggers precedent).

## Rebrand attempt, Dec 2026 (shipped, then reverted the same day)

A new look was worked out in a local style lab and shipped as #57: black,
wine-red fills, a Cabernet logo, white text, glowing venue chips, a mosaic
color cascade on the logo. First outside reactions: "where is the gold" and
"I can't read JazzLineup on the black background on mobile." Reverted.

- Gold is the brand people know. A new color has to add to it, not replace it.
- The venue chips are the site's real source of color (Zach, 2026-12-10).
  The brand color matters less than getting each chip's color right. Next:
  go venue by venue and correct the chip colors (true to each room, distinct
  within a city).
- The logo has to read at a glance on a phone. Cabernet #751e2c on #121212
  is about 1.7:1. WCAG's 3:1 for large text is a floor, not a target for a
  logo: aim for 4.5:1 or more. The resting glow that would have helped was
  switched off because a halo around a dark letter looks blurry, and those
  two choices together made it unreadable.
- Hours in the lab on a desktop screen aren't a test. Before shipping a look:
  check it on a phone at arm's length, in daylight, and show it to someone
  who hasn't seen it.
- Worth keeping for a gold version: venue chips glowing on near-black wells
  (the favorite part), the left-to-right mosaic cascade on the logo, crisp
  letters with no resting halo, gold save stars, a neutral grey for
  All / My clubs.
- Never put a big data: URL in a CSS custom property. The browser re-read it
  every frame and the cascade fell to 20fps. Use a blob: URL or a file.
- If collapsed chips may glow past the bar's edge, keep the bottom clipped at
  the edge, or a chip that reflows into a hidden row flashes over the strip
  below.
- Everything is in commit c856c58: the lab (web/src/dev/StyleLab.jsx,
  localhost + ?lab), the cascade (web/src/wordmark.js, Wordmark.jsx) and the
  tokens. `git show c856c58 -- <path>` to bring any of it back.

## Frontend conventions

Black surface, gold accent #e8b458, venue-color chips (colors live in the
registry with a comment explaining each choice; keep hues distinct WITHIN a
city — that's the collision domain). Serif wordmark (Abril Fatface); the
city is part of the wordmark ("Jazz Lineup NYC ▾") and IS the switcher.
First-visit whisper "← choose your city" shows once (jl.cityhint flag).
ⓘ tips popover in the header documents the hidden features.

Chips: first click solo-selects, further clicks add, deselecting the last
returns to All. Selection is a SESSION VIEW (2026-07-20): it lives in
memory + the ?venues= URL mirror and never writes storage — casual
browsing can't clobber anything. "Save picks" (dashed control chip,
appears when the view differs from the saved set) writes jl.mine.<city>;
"My clubs" applies it and is the landing view when it exists ("most use
possible" — Zach). Legacy jl.active.<city> keys (the pre-Save-picks
auto-persisted selection) are adopted as the initial My clubs on load.
Control-chip grammar: dashed = offer, solid gold = active view.
Drag-to-reorder with FLIP glide (mouse: 6px threshold;
touch: 300ms press-and-hold). FLIP animates ONLY during active drag — any
other layout change snaps (animating borough switches made chips slide
like furniture). Mobile: chips wrap, collapsed to ~2 lines behind a real
"Show all N venues" button (was a whisper strip nobody saw).

Rows: the line under the title is band members or nothing (Zach,
2026-11-05). Event details (bios, room names, door times) stay in the data
and the API but never show in a row. A roster hiding in details is a crawler
bug: parse it into personnel.

Search: city-wide, ignores chip/borough filters, matches titles + personnel
+ club names (not details: bios name-drop people who aren't on the gig),
UPCOMING ONLY (data files keep a few past days for
merge continuity; counting them showed "2 shows" above an empty list).
Cross-city pills check other cities' feeds during search, same
upcoming-only rule. Esc clears. Mobile search box must stay full-width in
the has-query state (a specificity slip once made the clear × slide on
blur).

localStorage keys: jl.city, jl.mine.<city> (My clubs; jl.active.<city> is
its read-only legacy fallback), jl.order.<city>.<scope>, jl.cityhint.
All optional; the app works with storage blocked.

Footer: updated-ago, counts, gold tip jar (ko-fi.com/jazzlineup — the
footer's ONLY gold), suggest-a-venue mailto (zachbclark+jazzlineup@
gmail.com, assembled at runtime so the address isn't a scannable literal;
subject/body prefilled, city prefilled from current view).

Share card: `scripts/make-og.mjs` regenerates web/public/og.png (screenshot
of an HTML page via Playwright). The og:image URL is versioned (?v=2) —
BUMP THE VERSION when regenerating or platforms serve the stale cached
card forever.

Tests: `node crawler/test.mjs` (fixture-based, zero-dep, ~134 groups) and
`node web/test-ui.mjs` (Playwright against the built app + real data
files, 22 tests). Both entry points are thin aggregators since 2026-07-20:
crawler suites live in crawler/tests/ (one per city plus shared.mjs for
lib/merge/enrichment; each also runs standalone, e.g. `node
crawler/tests/chi.mjs`), UI suites in web/tests/ (desktop-basics, chips,
search-routing, mobile — they share one boot and run IN ORDER; don't
shuffle them). New venue tests go in the city's suite file. UI test
brittleness rule learned twice: any test that derives inputs from data
files must derive from UPCOMING events, and tests must clean up state (a
failed search test once cascaded into the borough test). Container/CI
note: `web/build-offline.mjs` builds without vite (esbuild); vite is the
Mac/CI path.

## Ops

CI/CD: GitHub Actions (.github/workflows/ci.yml) — tests on every push/PR,
deploy on merge to main via OIDC into IAM role `github-deploy` (trust
pinned to repo:zachbclark/jazzlineup:ref:refs/heads/main; permissions =
sts:AssumeRole on cdk-* only; ARN in repo secret AWS_DEPLOY_ROLE_ARN). UI
suite deliberately not in CI yet (Playwright download cost) — phase 2.
Branch protection on main + CODEOWNERS (* @zachbclark): Zach's approval
gates merges; solo PRs use the admin "merge without waiting" override.
Workflow files can't be written remotely by AI tooling (protected) — Zach
places them by hand.

Everything is us-east-1 (CloudFront cert requirement). Monitoring: one
CloudWatch dashboard "jazzlineup" (traffic on top, crawler health below),
email alarms incl. a drift alarm for venues suspect ~24h. CloudFront
metrics only exist in us-east-1; dashboard "No data" is usually region or
time-range. Pending Brian projects: CloudFront logs -> Athena analytics,
per-city crawl fan-out, weekly recall-audit Lambda, budget alarms.

Crawl failure model: per-venue try/catch; a failing venue reports in the
Lambda summary's errors[] and keeps its previous events (kept count);
the site never breaks from one venue's outage.

SILENT-ROT DIGEST (2026-07-20, "guard against crawling changes"): hard
failures feed the drift alarm, but a venue can still "work" while
quietly shrinking (the Vanguard U+2011 week no alarm ever saw).
crawler/anomaly.mjs judges every FRESHLY-crawled venue against decaying
high-water baselines persisted in s3 crawl-stats.json: event-count
collapse (<40% of usual), personnel-coverage collapse, no-future-events.
Two consecutive anomalous crawls (~8h) earn ONE digest email line via
the existing Alerts SNS topic — one line per club per day, never an
alarm storm; recovery resets silently; emptyOk venues and rooms under 5
events are exempt; seasonal shrink stops alerting by itself as the
baseline decays. Detection lives in Lambda code because per-venue
CloudWatch metrics would cost ~$0.30/mo each across 100+ venues. If a
digest email names a venue, the fix is a parser session, not a config
change. SMS was considered and skipped (US origination fees +
registration); add an SNS SMS subscription later if email proves too
slow.

ALERTS (2026-11-02). Everything goes to the Alerts SNS topic, which emails
Zach. FOUND 2026-11-02: the topic had NO subscribers, so every alarm and
digest since July went nowhere. Resubscribed by hand. Check it's still
there now and then:

    aws sns list-subscriptions-by-topic --topic-arn <Alerts topic ARN>

What emails you:
- Dead venue: no fresh shows for 2 crawls in a row (~4h), named, with the
  module's error. One reminder a day while it stays dead, one "back" line
  when it recovers. Per venue, so a two-venue module (Smalls + Mezzrow)
  still flags the empty one. emptyOk venues never alert. Logic in
  anomaly.mjs detectDead(), state in crawl-stats.json under `dead`.
- Archive write failed for a city.
- CrawlerStopped alarm: the Lambda hasn't run in 8h. Missing data counts
  as breaching.
- CrawlerFailing and SiteErrors alarms, and the silent-rot digest above.
  ClubDrift was DELETED 2026-11-03 (the dead-venue email replaces it).
All urgent lines from one crawl go out as ONE email.

READABLE EMAILS (2026-11-03, Zach: "information I can understand and act
on"). Every email: plain subject, what happened, likely cause, what to do,
Eastern times, no AWS ids or alarm codes. Wording lives in one pure file,
crawler/alert-text.mjs (tested in tests/shared.mjs):
- venueEmail(): dead / still dead / back / archive items from one crawl.
  explainError() maps raw errors to words (0 shows = site changed, 403 =
  blocking us, 404 = page moved, fetch failed = down or slow).
- alarmEmail(): alarms never email directly. An EventBridge rule
  (AlarmMailRule) sends every state change of the three alarms to the
  AlarmMail Lambda (crawler/alarm-mail.mjs), which emails the plain
  version, including "back to normal". Going TO INSUFFICIENT_DATA, or
  INSUFFICIENT_DATA -> OK (alarm startup, deploys), sends nothing;
  INSUFFICIENT_DATA -> ALARM still emails (a real problem found at startup).
  Backstop: the AlarmMailFailing alarm emails DIRECTLY (raw AWS template)
  if the translator itself errors.
- shrinkEmail(): the silent-rot digest in plain words ("6 shows listed,
  usually about 40").
- If the dead-venue check itself crashes, the crawl emails "the
  broken-venue check crashed" instead of going quiet.
- All sends go through crawler/notify.mjs publishAlert().
To add an alarm: create it in stack.js, add its ARN to AlarmMailRule's
resources, and its wording to ALARMS in alert-text.mjs.

Errors now carry the module path ("./clubs/sometime.js: fetch failed"),
so the unnamed "fetch failed" lines are gone.

Test the whole path without crawling:

    aws lambda invoke --cli-binary-format raw-in-base64-out --payload '{"testAlert":true}' --function-name $FN /tmp/out.json

A venue that posts late (Sista's Place, Ibeam) will alert as dead while
its calendar is empty. That's honest: the alert says "returned 0 events".
If a room is seasonal or often empty, mark it emptyOk in clubs.js.

Texts: planned. Zach is registering a US toll-free number in AWS End
User Messaging SMS. When approved, add an SMS subscription to the Alerts
topic and nothing else changes. A status page (/status, per-venue fresh
or stale) is next after alerts.

ARCHIVE PROTECTION (2026-11-02, PRs #40, #42). The archive is the one
thing that can't be redone, so it has three copies:
- Site bucket archive/: bucket is RETAIN (survives a cdk destroy),
  auto-delete off, versioned. Overwritten or deleted files keep their old
  version for 90 days. Current files never expire.
- ArchiveVault bucket: S3 replication copies every archive/ write here
  (deletes are NOT copied). Object Lock GOVERNANCE, 10 years, Glacier IR.
  Nothing can change or delete it without an admin bypassing the lock.
  Backfilled 2026-11-02 with all 1,050 earlier files.
- ~/jazzlineup-archive-backup on Zach's Mac, the only copy outside AWS.
  Refresh: aws s3 sync s3://$BUCKET/archive/ ~/jazzlineup-archive-backup/archive/
Cost is cents a month. Gap: a stolen admin login could bypass governance
mode. Compliance mode or a separate AWS account would close it.

## Command cheat sheet

Everyday dev (repo root):

    npm run data:pull              # fetch prod feeds into data/ (gitignored; do this first on a fresh clone)
    node crawler/test.mjs          # parser tests (138 groups as of the Stone/SEEDS/Ibeam batch)
    node web/test-ui.mjs           # browser UI tests (needs Playwright + data:pull)
    node crawler/index.js          # full crawl, writes data/events-*.json
    node crawler/index.js --city nol   # one city (nyc la chi sf bos par lon tok nol ber)
    cd web && npm run dev          # local UI dev server

Data sanity after a crawl:

    node -e "const d=require('./data/events-nol.json'); console.log(d.events.length,'events'); console.log([...new Set(d.events.map(e=>e.clubId))])"

Audits and assets:

    node scripts/personnel-audit.mjs   # coverage by venue, flags enrichable gaps
    node scripts/nycjr-audit.mjs       # recall vs NYC Jazz Record (pdftotext first)
    node scripts/make-og.mjs           # share card; bump ?v= in web/index.html AND web/build-offline.mjs

Ship it (deploy runs itself when main updates):

    git checkout main && git pull      # ALWAYS branch from fresh main
    git checkout -b my-feature
    git add -A && git commit -m "..."
    git push -u origin my-feature      # then PR, admin merge

Phantom PR conflicts (squash-merge echo; branch is always the newer superset):

    git merge origin/main
    git checkout --ours .
    git add -A && git commit --no-edit && git push

Refresh live data (deploy ships CODE only; the crawler Lambda also
self-runs every 4h):

    FN=$(aws cloudformation describe-stacks --stack-name JazzLineup --query "Stacks[0].Outputs[?OutputKey=='CrawlerFunctionName'].OutputValue" --output text)
    aws lambda invoke --function-name $FN /tmp/out.json && cat /tmp/out.json

New city 404s / stale JSON (CloudFront cached the HTML fallback):

    DIST=$(aws cloudfront list-distributions --query "DistributionList.Items[0].Id" --output text)
    aws cloudfront create-invalidation --distribution-id $DIST --paths "/events-nol.json"

Traffic: CloudFront console -> distribution -> Monitoring tab (us-east-1;
data lags a few hours, an empty chart right after launch is normal).

Browse the historical archive (see the data section for what it is):

    BUCKET=$(aws cloudformation describe-stacks --stack-name JazzLineup --query "Stacks[0].Outputs[?OutputKey=='BucketName'].OutputValue" --output text)
    aws s3 ls s3://$BUCKET/archive/nyc/          # one dated snapshot per day
    curl -s https://jazzlineup.com/archive/nyc/2026-07-21.json | head -c 300

## Data feed policy (external users)

The /events-<city>.json feeds are public. Policy given to Ben Welsh (TRMNL
e-ink display, github.com/kip-claw/trmnl-jazz-lineup, blessed 2026-07-19):
attribution link to jazzlineup.com, gentle usage, no archival scraping, no
shape guarantees (cities and fields get added) but we try not to break
existing consumers, email when something breaks. TODO: publish this as an
/about or README note so future consumers self-serve.

## City queue and backlog

BOSTON SHIPPED 2026-07-19 (city id bos, 6 venues): Wally's (pure
generator — no artist calendar exists, jam Tue-Sat 19:00 + nightly night
set 21:00), Scullers (MusicIDB widget crawl, venueId 715, flaky host ->
seed fallback in scullers-seed.js), Regattabar (TicketWeb = Ticketmaster,
assumed bot-hostile, SEED-ONLY in regattabar-seed.js — refresh ~2 weeks
from ticketweb.com/venue/748814; same-title dates merge into sets),
Lilypad (gcal-template links on the homepage carry exact UTC times; light
non-music filter per Zach), Mad Monkfish (BentoBox /jazz-schedule/?p=N,
aria-label "M/D Title [time]"; "12-1am" tails are true after-midnight
sets), Beehive (named fixtures ONLY per Zach: Bruce Bears Sunday blues +
weekend brunch — no genre-roulette nightly filler). City Winery Boston:
BACKLOGGED per Zach (calendar is hip-hop/comedy/R&B; jazz ~one night a
quarter). Boston recall-audit candidate: Bostonshows.org (jazz filter).
personnel-audit STRUCTURAL should gain: wallys, beehive, regattabar,
scullers.

TOKYO SHIPPED 2026-07-19 (city id tok, 7 venues; slug /tokyo; clock24:
'colon' = Japanese 19:30 style). Architecture: searchNorm now folds
katakana->hiragana and full-width->ASCII (JP search works in any script);
events carry optional titleAlt (curated romaji under native titles —
_jpromaji.js, VERIFIED READINGS ONLY, grow it over time, absent beats
wrong); personnelFromJpRun in lib.js parses Name(Abbr) roster runs in both
paren widths with a romaji-abbreviation instrument map. Venues: Pit Inn
(http NOT https; /schedule + /next-schedule + /schedule-day day_box
markup; rosters nightly; Start times; sold-out flag), Blue Note Tokyo +
Cotton Club (shared _bluenotejp.js; REDESIGNED ~2026-10-28, rebuilt
11-02: reserve.<host>/reserve/schedule/move/YYYYMM lists run cards whose
data-schedule-modal-endpoint is a read_event_info/<id> JSON with en/jp
titles, music charge, and per-date set times; artist pages give rosters;
any failed run fetch fails the venue so the merge keeps old shows and the
dead-venue alert fires; months computed in JST), Body & Soul
(WP /schedule; date lives in the /event/YYMMDD slug; 1st/2nd set times;
rosters), Sometime (text-regular live.html + liveYYYYMM.html archives;
full-width-paren rosters; matinees tagged 昼の部), Alfie (alfie.tokyo
/schedule/YYYYMM.html; genre tags [jazz]/[world] kept with non-jazz noted
in details; house set time parsed from the header line), Intro (pure jam
generator: Tue/Wed/Thu/Sun practice jams + SATURDAY 10-HOUR ALL-NIGHT JAM
18:30-4:30; Mon closed, Fri at their sister cafe). BILLBOARD LIVE
SHIPPED 2026-07-19 after their maintenance (they relaunched on Next.js
mid-recon): billboardtok.js walks /schedules?today=YYYY-MM-DD day pages
(35 ahead); each page carries ALL THREE shops' cards, attributed by the
nearest preceding >TOKYO</>YOKOHAMA</>OSAKA< marker; React comment nodes
stripped before parsing; CSS-module hashes churn per deploy so only
stable class PREFIXES are matched; JP name in aria-label + EN tour title
= free titleAlt; both stage Start times = sets; min price = "from ¥N".
OSAKA IS NEARLY FREE: same pages — pass shop='OSAKA' + a new clubId to
parse(). Personnel: five of seven venues publish nightly
rosters — Tokyo launches with the best personnel coverage of any city.
IDS 2026-10-30: slug() used to turn Japanese-only titles into '', so
Tokyo ids ended in a bare colon and same-night shows overwrote each other
(132 of 321). Those now slug with their own letters. One-time id change
for exactly those shows; every ASCII id everywhere is unchanged.

NEW ORLEANS SHIPPED 2026-07-19 (city id nol, slug /nola, 7 venues,
America/Chicago). Snug Harbor (TicketWeb WP plugin like Birdland; one
listing PER SET, merged by date+title), Preservation Hall (generator:
three nightly sets 17:00/18:30/20:00, from their own meta copy; rotating
band names = future enrichment), d.b.a. + Spotted Cat (BILL'S GIGULATOR —
shared _gigulator.js; publish.billsgigulator.com/shows.html?site=1048 /
1052; it's the NOLA-standard listing service, check it FIRST for any
future NOLA venue), Blue Nile (Squarespace /calendar-tickets-?format=json,
epoch-ms dates, titles carry "• SAT JUL. 18 • 7:30PM" decoration to
strip), Maple Leaf (existing _wixevents helper unchanged), Fritzel's
(generator, nightly trad since 1969, deliberately no fake set times).

BERLIN SHIPPED 2026-07-18 (city id ber, slug /berlin, 6 venues,
Europe/Berlin, clock24: 'colon' — Germans write 19:30, not the launch
pack's assumed Paris style). Platform: lib.js MONTHS gained German
prefixes (mär/mrz/mai/okt/dez), INSTRUMENTS gained the German set
(schlagzeug, kontrabass, posaune...), personnelFromJpRun takes
{maxName} for western Name(Instrument) rosters and accepts written-out
instrument words + trailing-dot abbreviations (keyb.). Venues: A-Trane
(EventON on WordPress; homepage server-renders ~6 weeks of
.eventon_list_event blocks; data-time="start-end" epochs are LOCAL TIME
PRETENDING TO BE UTC — format with tzDate/tzTime 'UTC' and wall-clock
falls out, DST-proof; PRÄSENTIERT prefix stripped; GESCHLOSSEN
placeholders skipped), Zig Zag (Squarespace hand-built /programmneu
summary page, ENGLISH dates, genre paren "(Jazz)" opens each excerpt,
Beginn times via detail enrichment), b-flat (Squarespace events JSON =
the Blue Nile pattern; Concert time rides tags, roster rides excerpt in
Name(abbr) form; startDate clock is bogus, date-only), Donau115 (their
Wix site loads a PUBLIC FIREBASE FEED .../events.json — ISO dates, live
flag, members rosters in two shapes; Two-Song Tuesday songwriter night
filtered out, Thursday Jazz Jam kept), Kunstfabrik Schlot (WP Offbeat
theme /programm/ list, GERMAN month abbrevs, no year (inferYear), no
times on list — detail enrichment; kabarett/comedy title filter),
Quasimodo (WP Events Manager; TRUST THEIR TAG PAGES /events/tags/jazz +
latin-jazz + blues, numeric dd.mm.yyyy dates, title-keyword rescue over
the full list). Colors all site-verified via dominant-color extraction
except Donau115 (monochrome site, assigned green). Four of six venues
carry personnel. A-Trane leads the chips.

GARCIA'S CHICAGO ADDED 2026-07-26 (chi's 10th room; requested by the
site's first paying ko-fi supporter, $20). Jerry Garcia-inspired West
Loop supper club; mostly jam/Dead/aftershows, so keyword + artist-net
filter, BLUES KEPT for this room (Chicago; Bobby Rush at a listening
room belongs). WordPress custom theme, /shows server-renders gct-event-*
blocks; list dates have no year but the Ticketmaster hrefs carry
-MM-DD-YYYY — trust those over inferYear. 3 of 64 listings passed at
launch (Charlie Hunter Trio, Bobby Rush, LowDown Brass Band).

CHIP COLOR VERIFICATION (mechanical task, any session): registry colors
whose comment cites a real brand hex are verified; comments saying "quick
read" or vibes are NOT. Sweep the unverified ones (most of bos/tok/nol)
with the dominant-color extractor: load the venue site in a browser, count
computed backgroundColor/color/borderColor values excluding grays, top hit
is the brand color, glow-tune for the black background. Snug Harbor was
caught wearing an invented red this way (real brand: #a54399 purple —
Zach, from having actually been there). One-line fixes; community
corrections welcome.

NEW CITY LAUNCH CHECKLIST (learned on Boston): merge deploys CODE only;
the city 404s until the Lambda writes events-<id>.json. Invoke the Lambda,
and if the city page still errors, CloudFront cached the HTML fallback for
that JSON path — invalidate /events-<id>.json.

## Feature roadmap (user-requested)

- Google Analytics: SHIPPED 2026-07-20 as GTM (container GTM-5RPXJCWF,
  Joe's script) with Consent Mode defaults DENYING all storage, declared
  BEFORE the GTM loader in both web/index.html and the build-offline.mjs
  template (the og-bump dual-edit rule applies here too). Consequences,
  so nobody "fixes" them: the site still sets ZERO cookies and needs no
  EU banner; tags Joe adds in the GTM console (GA4 etc.) run in
  cookieless-ping mode, so his numbers read lower/modeled than a cookied
  setup — that is the deal, not a bug. A UI test guards the promise
  (desktop-basics: zero first-party cookies); if it ever fails, a GTM tag
  is misconfigured — fix the tag or ship a consent banner (flip via
  gtag('consent','update',...)), never the test. Tell Joe: enable GA4
  Enhanced Measurement history tracking so SPA city/borough switches
  count as page views (deep routes give clean paths). Joe is also setting
  up Search Console access. GTM console changes deploy instantly without
  code review — the cookie test is the only tripwire.

- Deep routing for sharing (r/Jazz, Zach: "top of my improvements list"):
  /:city/:district/ paths (e.g. /nyc/manhattan/) and a ?date=YYYY-MM-DD
  param, so a filtered view is a shareable link. SHIPPED, plus ?venues=
  (2026-07-19): comma-joined club ids mirror the chip selection live;
  a shared link applies once on load and never overwrites the visitor's
  saved chips; bad ids degrade gracefully; All = no param.
- Classical music sibling site/section for the same cities — Zach
  committed to this publicly in the r/Jazz thread ("classical is next").
  Big scope; treat as its own project, likely reusing the whole crawler +
  registry architecture.
