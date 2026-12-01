# Initial API and WebSocket Contract

All public endpoints are versioned under `/api/v1`. Times are ISO 8601 UTC in responses; clients render in `Europe/London`.

## 1. Public REST

**Permissions (Milestone 99, docs/adr/0022).** Every route checks the viewer's permissions: the
union of the public user type's (everyone has those), their own user type's when logged in, and
their access code's. A visitor without `site.view` gets `401 ACCESS_CODE_REQUIRED` from every API
request except `/api/v1/auth/*`, `/api/v1/access/*` and `/health/*`, and the WebSocket upgrade is
refused — this is Milestone 84's `code_required` site mode, now "the public type lacks
`site.view`". A route needing a permission the viewer lacks answers `401 UNAUTHENTICATED` to a
visitor with no login and no code, `403 FORBIDDEN` to anyone else. A live socket whose viewer loses
access (code expired or revoked, or the site switched) is closed (`1008`) within 30 s.

On the public map routes: `?at=` in the past (playback) on `/definition`, `/state`, `/delays` and
the train popup, and every `/events` request, need `map.playback`; `/delays` needs
`map.delay_colours`, and the WebSocket leaves delay bands out of its snapshot and pushes without
it; `/definition` leaves out each signal's number (`label`, `labelOffset`, `labelSource`) without
`map.signal_numbers`; feed-gap details (`quality.gaps`) need `map.feed_gap_details`.

### `GET /api/v1/access/status`, `POST /api/v1/access/redeem`, `POST /api/v1/access/leave` (Milestone 84)

Always reachable. `status` → `{ mode: "open" | "code_required", access: "user" | "code" | "none",
allowed, expiresAt, mapLimit: "none" | "maps" | null, maps: [{ slug, name }], permissions }` (`maps`
lists a map-limited code's maps; `mode` is `open` when the public type holds `site.view`;
`permissions` is every permission this visitor holds — Milestone 99, which replaced `scope`). `redeem` with `{ code }` — case, spaces and dashes ignored — sets the
HttpOnly `rlm_access` cookie (an opaque token; only its hash is stored) and returns the same status
shape; `401 INVALID_ACCESS_CODE` with `details.reason` `unknown` / `revoked` / `expired` / `used_up`;
`429 RATE_LIMITED` per IP with the login limits. `leave` clears the cookie (`204`).

### `GET /api/v1/maps`

List published maps the viewer may see, with live-data status. Milestone 83 (docs/adr/0018):
`{ maps: [{ slug, name, description, visibility, region: { id, name, sortOrder } | null,
publishedAt, mapVersion, liveDataStatus }], regionGrouping }`, maps by name. `regionGrouping` is the
admin setting that groups the landing page by region.

**Map visibility (Milestone 83; Milestone 99).** A map is `public` or `restricted`. A public map
is visible with `maps.view_public`; every map with `maps.view_all` (from a user type, or from a
code — a code never opens a module). A restricted map is also visible to members of the groups it
is shared with, and (Milestone 84) to access codes limited to maps that name it (such a code gives
exactly its maps); to anyone else every `/api/v1/maps/{slug}/*` route (including the WebSocket) and every
`/api/v1/editor/maps/{slug}/*` route answers `404 MAP_NOT_FOUND`, exactly as for a map that does not
exist. An open WebSocket is closed (`1008`) within 30 s of its map becoming hidden from the viewer.

### `GET /api/v1/maps/{slug}/definition?at={timestamp}`

Return the compiled map version effective at `at`; default now.

### `GET /api/v1/maps/{slug}/state?at={timestamp}`

Return a complete state snapshot at the requested time. `at` within ~5 s of now → `mode:
"live"` (current projection). `at` in the past → `mode: "historical"`: a deterministic
reconstruction from `berth_occupancy` (Milestone 10) using the map version **effective at
`at`**; repeated identical requests return byte-identical `berths`/`signals`/`sourceSequence`.
`at` in the future → `400 INVALID_TIME_RANGE`. `quality.gaps` lists `feed_gap` warnings
overlapping/near `at` — **for admins only**; every other viewer (guest, access code, editor)
always gets `[]`. `quality.incomplete` (everyone) is `true` when a gap covers `at` or closed within
30 minutes before it. `quality.status` is `"stale"` when a gap actually covers `at`. The same
applies to the WebSocket snapshot and `quality.updated`.

`signals` (Milestone 36b, docs/adr/0013): each signal element's `state` is `blank` | `on` | `off`
— only ever its bound `tdSBit` bit read through the binding's `activeMeans` (red = on, green =
off; never an aspect, never inferred — CLAUDE.md rules 9/10). `blank` covers unmapped signals,
bytes with no decoded statement in the last 7 days (including all history before Milestone
36a; 6 hours until 2026-09-26 — some areas, such as Carlisle, send only changes, so a quiet byte's
last statement can be many hours old), bindings without `activeMeans`, and bytes not re-confirmed since a TD receive silence that
has lasted more than 5 minutes. Live mode also reads S-Class rows newer than the history
projector's checkpoint, so a live snapshot is never behind the deltas that follow it.

`crossings` (Milestone 55, ADR 0014; inferred source Milestone 59, ADR 0015): each level crossing's
`state` is `up` | `down` | `blank`. From an S-Class crossing bit, it is that bit through its
binding's `activeMeans`. From an inferred rule, each input signal bit is resolved exactly as a
signal is (same trust and lookback) and combined: `down` if any input signal is off, `up` only if
every input is confirmed on, otherwise `blank`. An unbound crossing is `blank`. Playback `/events`
and the live WS emit the same absolute states as `crossing.updated`; for an inferred crossing the
message's `tdArea`/`address`/`bit` name the input that triggered it. How `blank` is _drawn_ is a
renderer concern (the default realistic style draws it lowered — see MAP_EDITOR_SPEC).

`routes` (Milestone 64, ADR 0016): each route's `state` is `set` | `unset` | `blank`, only ever its
bound `tdSBitRoute` bit read through the binding's `activeMeans`, with the same trust, lookback and
live-overlay rules as a signal. Never worked out from the entry signal, berth steps or timetables.
An unbound route is `blank`. Playback `/events` and the live WS emit the same absolute states as
`route.updated` (`elementId`, `state`, `tdArea`, `address`, `bit`). Optional on the wire: a missing
record means no routes are set. The public map draws a route only while it is `set`.

`trts` (Milestone 92): each starting signal's Train Ready To Start indicator, keyed by the **signal's**
`elementId`, with `state` `lit` | `unlit` | `blank` — only ever its bound `tdSBitTrts` bit read through
the binding's `activeMeans`, with the same trust, lookback and live-overlay rules as a signal, and
never worked out from the signal or train movements. Only signals with a TRTS binding appear.
Playback `/events` and the live WS emit `trts.updated` (`elementId` = the signal, `state`, `tdArea`,
`address`, `bit`) — a separate message from `signal.updated`, so a TRTS bit never changes the
signal's aspect. Optional on the wire: a missing record means none lit. The public map draws the
indicator only while `lit`.

Response outline:

```json
{
  "mapSlug": "lancaster",
  "mapVersion": 1,
  "asOf": "2026-08-04T12:15:30Z",
  "sourceSequence": 123456,
  "mode": "live",
  "quality": { "status": "ok", "gaps": [] },
  "berths": {
    "berth-element-id": {
      "description": "1S97",
      "enteredAt": "2026-08-04T12:15:28Z"
    }
  },
  "signals": {
    "signal-element-id": { "state": "blank" }
  }
}
```

> The berth-run resolver was removed (ADR 0002, 2026-09-01). Berth state no longer carries a
> `runSummary`, and there is no `run.resolution.updated` live message. Run↔schedule correlation
> is deferred to a later phase that will source it from the garner (openrail-eps) `trust_*`
> mirror rather than a bespoke RLM resolver.

### `GET /api/v1/maps/{slug}/delays?at={timestamp}` (Milestone 82)

Public. The berths on this map whose train is at least 15 minutes late, by its latest TRUST
report — for the "Delay colours" toggle. Without `at` it answers for now; with `at` (not in the
future) for that moment, rounded down to the whole minute, for playback.

```json
{
  "mapSlug": "carlisle-psb",
  "mapVersion": 12,
  "asOf": "2026-09-29T16:30:00.000Z",
  "mode": "historical",
  "delays": [
    {
      "runKey": "81234",
      "elementId": "el-0455",
      "description": "6M35",
      "band": "moderate",
      "minutesLate": 42,
      "matchConfidence": "weak",
      "estimated": true
    }
  ]
}
```

ADR 0023 (2026-12-01): `minutesLate` is the train's signed minutes late (negative = early), from
its latest TRUST report at that moment (read from the `trust_movement` mirror, following a Change
of Identity) or the held-train estimate. The client picks the band from it with the admin's current
configuration (`GET /api/v1/delay-bands`), so playback is always coloured with today's bands.
`band` is Milestone 82's fixed name for the same minutes — `on_time` (under 15 min late, or
early), `minor` (15–29), `moderate` (30–59) or `severe` (60+) — kept only for clients from before
`minutesLate`. Unlisted berths have no information (no report, off route, or a report with no
minutes). The minutes are public since Milestone 97c (every visitor sees them in the train panel).
A berth is listed only when its occupancy carries a run link (solid or weak; ambiguous and
unmatched berths have none). `runKey` is RLM's own run id, never a TRUST or CIF id.
`description` is the headcode the band belongs to; a client colours only a berth still showing
it. Answers are shared between viewers: 10 s live, 5 min per playback minute.

Milestone 97b (docs/adr/0021): `estimated: true` (omitted otherwise) means the band is the
held-train estimate — the train has been standing longer than its timetable allows since TRUST
last reported — rather than a TRUST report. It's recorded by `ingest-garner` in
`estimated_delay_band_change`, and it can only be later than TRUST says. Since ADR 0023 a row is
recorded whenever its whole minutes change, so its minutes can be re-banded.

### `GET /api/v1/delay-bands` (ADR 0023)

The delay colour bands in force — public; the map, its key, playback and the train panel all draw
from it. Open pages re-read it once a minute and when the tab comes back into view.

```json
{
  "version": 3,
  "bands": [
    { "id": "on_time", "fromMinutes": null, "label": "On time", "colour": "#3fb950" },
    { "id": "minor", "fromMinutes": 10, "label": "Minor", "colour": "#e8c93a" },
    { "id": "severe", "fromMinutes": 45, "label": "Severe", "colour": "#dc4a3d" }
  ],
  "noInfo": { "label": "No report", "colour": null }
}
```

A band covers `fromMinutes` up to the next band's `fromMinutes − 1`; the last is open-ended and the
first (`fromMinutes: null`) has no lower bound, so it also covers early running. `noInfo.colour`
`null` means the normal occupied-berth blue. At most 8 bands.

### `GET /api/v1/maps/{slug}/events?from=&to=&after=&limit=`

Compact map-relevant events for playback buffering (Milestone 10). Each entry is the **same
wire shape as a live WS `berth.updated` / `berth.cleared` / `signal.updated` delta**, so the
playback client applies them with its live-delta code path. Signal entries (Milestone 36b): each
decoded S-Class row stating a bound byte yields the absolute state of every signal bound to it,
and each recorded TD receive silence yields `blank` for every bound signal at the moment it
passed the 5-minute tolerance (keyed at that moment and the silence's start row, after that
row's own entries). All sources are merged in one order — **event time, then
`ingestion_sequence`** (2026-10-31; was sequence alone, which played messages stored late, such
as redeliveries after a reconnect and TD recovered from openrail-eps, after the steps that
followed them) — and paged together; a page never splits entries sharing an event time and
sequence. One `td_berth_event` (a CA) can yield two entries (`from` clears, `to` updates);
entries for the map's bound berths only. `after` is the previous page's opaque `nextCursor`
(`<event time ms>:<sort sequence>:<sequence>`), or `0`/absent for the start. Within one event
time the order is `coalesce(playback_sequence, ingestion_sequence)` then sequence:
`playback_sequence` places a message recovered from openrail-eps just after the held message that
preceded it (migration 0063). The two-part cursor and a bare sequence (both served earlier on
2026-10-31 or before) are still accepted; anything else is `400`.
`from`/`to` bound the range (max 7 days). Uses the map version effective at `from`.

```json
{
  "mapSlug": "lancaster",
  "mapVersion": 1,
  "events": [
    {
      "type": "berth.updated",
      "sequence": 123457,
      "eventAt": "2026-08-04T12:15:38Z",
      "elementId": "berth-1",
      "tdArea": "PX",
      "berth": "1008",
      "description": "1S97",
      "enteredAt": "2026-08-04T12:15:38Z"
    }
  ],
  "nextCursor": "1785846938000:123457:123457"
}
```

### `GET /api/v1/berths/{tdArea}/{berth}/history?from=&to=&after=&limit=`

Occupancy intervals and playback link data. (The per-occupancy `resolutionStatus` field was
dropped with the berth-run resolver — ADR 0002.)

### `GET /api/v1/descriptions/{description}/history?from=&to=&after=&limit=`

Occurrences across all retained TD areas.

> `GET /api/v1/runs/{runId}` and `GET /api/v1/runs/{runId}/schedule` (Milestone 8) were **removed**
> with RLM's bespoke `train_run` model (ADR 0002, 2026-09-01). Nothing consumed them after
> run-following left the web client. Run↔schedule detail now comes from the garner mirror via the
> `current-run` popup endpoint below.

### `GET /api/v1/places/search?q=` (Milestone 31)

Nationwide place search, public/no session required. Matches `q` against `location_reference`
(CORPUS-sourced) by name/CRS/TIPLOC/STANOX, left-joined against `map_place_index` restricted to
each map's currently-effective version. `400 VALIDATION_ERROR` for a missing/blank `q`; `limit`
optional (default 20, max 50). Returns
`{ results: [{ tiploc, stanox, crs, name, maps: [{ slug, name, elementId }] }] }` — Milestone 83:
`maps` lists every currently published map with the place that the viewer may see, by name
(empty when none — inert, not an error). The web app links straight to
`/map/{slug}?center={elementId}` when there is one map, and lists the maps to choose from when
there are several.

### `GET /api/v1/status`

Sanitized status of web/API, nationwide feeds, archive durability, projections, schedules, storage pressure and playback.

### `GET /api/v1/td/areas`

List every observed TD area with first/last event times, C-Class/S-Class counts, heartbeat freshness and whether any published map uses it. This is backed by nationwide ingestion, not a configured allow-list.

> `GET /api/v1/td/areas/{area}/berths` was **removed** 2026-09-23. It grouped an area's entire
> `td_berth_event` history with no time bound. One editor-autocomplete call ran for ~14 minutes on
> production and starved TD ingest until every map went stale. The editor's berth autocomplete
> (its only caller) was dropped at the owner's request. Any replacement must read a bounded
> window or a rollup, never the full history.

### `GET /api/v1/td/areas/{tdArea}/berths/{berth}/current-run` (Milestone 9; rebuilt Milestone 34/35, docs/adr/0006)

The live map's click-a-berth popup, one round trip (`docs/PROJECT_SPEC.md` §5 "Train/run
popup"). 404 with `error.code: "BERTH_NOT_OCCUPIED"` when the berth has no current occupancy —
matches "click a **populated** berth."

**`?at=<iso>` — playback (Milestone 57).** Optional. Without it the route answers "who is in this
berth _now_", reading `berth_current_state`; that made every click on the playback map a silent
no-op, since a berth occupied half an hour ago is almost always vacant now and 404'd. With `at`,
the occupancy **covering that instant** is read from `berth_occupancy` instead (started at or
before `at`, still open or released after it), and its `occupancyEnteredAt` is that occupancy's
own `entered_at`. `BERTH_NOT_OCCUPIED` then means "this berth held nothing at that moment".
A malformed `at` is a 400 with `error.code: "INVALID_AT"` — never silently answered as "now".

The point of `at` is that it **reuses the identification the live map already made**: the
occupancy's `berth_occupancy_run_link` row (Milestone 39, docs/adr/0007) was written while the
train was live and carries the traffic day it was actually resolved against, so playback replays
a stored answer rather than recomputing one. Where an occupancy has no link, the same
`resolveFreshRunMatch` fallback runs, but keyed to `at` rather than the wall clock — `today` and
`nowMinutes` both derive from `at`, so docs/adr/0008's two-date `[today, yesterday]` window
follows the instant being viewed (owner decision, 2026-09-20, in preference to reporting those
occupancies as `unmatched`). A `?at=` request is strictly **read-only**: it never writes a run
link, so scrubbing through history cannot rewrite what the live path established, and a stored
link and a fresh resolution can never disagree — the fallback only runs where there is no link.
An occupancy that began more than 24 hours before `at` is not considered (a partition-pruning
bound on the monthly-partitioned `berth_occupancy`, not a business rule).

Everything below applies to both forms unless stated; `at` changes only _which_ occupancy is
being described, never the response shape or the role-gating.

The berth-run resolver ADR 0002 removed (2026-09-01) was rebuilt on garner (openrail-eps) data by
ADR 0006 (2026-09-13, Milestones 34/35) — query-time only, no persisted resolution table or
daemon. Candidate `cif_schedules` rows (`signalling_id` equals the berth's TD headcode, running
today) are **position-scoped** first — narrowed to schedules calling at a TIPLOC this berth's
SMART data (`smart_berth_step`) says is plausible — before any tie-break runs; only when a berth
has no SMART coverage at all does the search fall back to the unscoped nationwide headcode match,
the weakest `headcode_only` tier. `matchStatus` is always exactly one of `matched`, `ambiguous` or
`unmatched` (CLAUDE.md rule 7 — reinstated by Milestone 34, never silently resolved); `matchBasis`
says which tier produced it (`trust_activation` > `stp_precedence` > `station_berth_timetable` >
`headcode_only`, ADR 0004 D7's ranking — plus `step_chain` / `boundary_correlated`, Milestone 39,
docs/adr/0007, when the match came from inherited lineage rather than this request's own
headcode/position search; see below). `station_berth_timetable` (Milestone 35) only applies to
a position-scoped berth: when STP precedence alone leaves more than one tied candidate, it's
broken by whichever candidate's scheduled calling time at that station is closest to _now_ — not
to when the berth was entered (a headcode is often interposed hours before its scheduled
departure, whenever the train is physically present) and with no "already passed" exclusion (a
nominally-past time might just mean the train is running late, not that the working finished).
`positionScoped` says whether SMART-derived scoping was used at all. `effective` (the picked
schedule's calling points, `trust_activation`, latest `trust_movement`) is present only when
`matchStatus` is `matched`; `candidateSchedules` lists whichever set was actually considered
(position-scoped or the unscoped fallback). A `note` states the basis in plain language, always
naming this as garner's data, not a confirmed RLM identification.

**Current, not just scheduled (Milestone 49, docs/adr/0009):** `effective.originTiploc`/
`originName`/`destinationTiploc`/`destinationName` and each entry in `effective.locations` are the
run's **current** origin/destination/calling points — overridden from the static schedule's
LO/LT/calling-point TIPLOCs when garner has mirrored a TRUST Change of Origin, Change of Location,
or a part-cancellation (read as the run's new effective destination — TRUST has no dedicated
"change of destination" message; owner-confirmed reading, 2026-09-17) for it. A Change of Location
that revises the schedule's own first/last calling point is read as an origin/destination change
too, not just a mid-journey calling-point revision (docs/adr/0011) — whichever of that and the
dedicated mechanism above actually happened later wins. `effective.locations`
never marks a revised calling point specially (no strikethrough, no "was" text) — it's simply
replaced in place; that treatment is deliberately different from openrail's own `/rail/livetrain`
detail page, which strikes the old value through instead. `effective.activation.trustId` stays the
_original_ activation's own TRUST id even after a Change of Identity — the run's current id is
`effective.identityChange.newTrustId` when present. Movement/latest-report lookups (`latestMovement`)
follow a Change of Identity to the new id automatically. Full/authenticated response only:
`effective.originChange`/`destinationChange` (`{ previousTiploc, previousName, changedAt, reason }`,
`null` when nothing changed) and `effective.identityChange`
(`{ previousTrustId, newTrustId, changedAt, previousHeadcode, newHeadcode }`, `null` when the
identity hasn't changed) — omitted from the anonymous/reduced shape below along with every other
TRUST/resolver-internal field.

**A Change of Identity can change the run's own headcode, not just its TRUST id (Milestone 49
addendum, docs/adr/0010):** a TRUST id encodes this run's 4-character reporting headcode within it
(confirmed against a real incident, 2026-09-17: trust_id `"426C02C417"` -> `"420C02C417"` is
headcode `6C02` -> `0C02`) — `identityChange.previousHeadcode`/`newHeadcode` decode it. This is not
just a display concern: garner's `cif_schedules.signalling_id` never retroactively updates, so once
this has happened the TD berth itself shows the _new_ headcode while the booked schedule stays keyed
by the old one, and the ordinary headcode/position candidate search would either find nothing or —
worse — a different, unrelated real train that genuinely carries the new headcode elsewhere. The
resolver now also searches for a schedule reachable via exactly this kind of identity change and
merges it into the ordinary candidate pool, so it competes fairly through the same
`trust_activation`/ambiguity rules as everything else (CLAUDE.md rule 7 — two genuinely competing
candidates still report `ambiguous`, never a silent guess).

**Permission-gated rows (Milestone 99, docs/adr/0022; before it, owner request 2026-09-13 split
anonymous from logged-in).** Each row of the popup is a `popup.*` permission, and a field the viewer
may not see is left out of the response (removed server-side, not hidden by the UI):

- no `popup.headcode` → `404 NO_PUBLIC_DETAIL` (no popup at all);
- no `popup.weak_matches` → `404 NO_PUBLIC_DETAIL` unless the match is **solid** (the weakest
  `headcode_only` tier is excluded, since its own note already says to verify it);
- `popup.match_details` → `matchStatus` as resolved (otherwise always `"matched"`), `matchBasis`,
  `positionScoped`, `note` (resolver-internal language, owner request 2026-09-14);
- `popup.origin_destination` → `effective.operatorCode`, `originTiploc`/`Name`,
  `destinationTiploc`/`Name`;
- `popup.schedule` → `effective.scheduleId`, `trainUid`, `stpIndicator`, `source`, `trainStatus`,
  `serviceCode`, `category`, `originChange`, `destinationChange`;
- `popup.trust` → `effective.activation`, `identityChange`;
- `popup.latest_report` → `effective.latestMovement`;
- `popup.berth_codes` → `tdArea`, `berth`, `occupancyEnteredAt` (2026-10-30; absent without it);
- `popup.calling_points` → `effective.locations`; with `popup.new_layout` and `popup.delay` as
  well, each location also carries `running` (2026-10-30, below);
- `popup.delay` → `delay` (otherwise `null`); `popup.delay_explanation` → its `estimate` and
  `lastReport` (below);
- `popup.candidates` → `candidateSchedules`;
- `popup.formation` → `unitAllocation` (otherwise `[]`).

`effective` is `null` when none of its fields are allowed. The seeded Basic User type gets exactly
the former anonymous shape and the Editor type the former logged-in one. `?at=` needs
`map.playback` (`403`).

**Sticky run-lineage matching (Milestone 39, docs/adr/0007):** before running the resolver above
at all, the route checks whether the berth's currently open occupancy already carries a run link
— established by an earlier click here, or inherited by `run-lineage-daemon` from a berth this
train physically stepped from (`matchBasis: "step_chain"`) or across an owner-curated TD-area
boundary crossing (`matchBasis: "boundary_correlated"`). If so, `effective` is built directly from
that linked schedule and headcode/position resolution is skipped entirely for this request.
"Solid" for the anonymous gate above then follows the link's own inherited confidence (capped at
whatever produced it originally — inheriting from a `headcode_only` match stays weak downstream,
never upgrades) rather than being re-derived from `matchBasis` alone. A real (non-lineage) match
always establishes or corrects the link afterward so a later physical step can carry it forward;
a lineage-shortcut match never rewrites it, so its `step_chain`/`boundary_correlated` provenance
isn't lost. Every field on this response otherwise behaves identically regardless of which path
produced the match.

**Delay (Milestone 97c, docs/adr/0021), shown to every visitor regardless of login:** `delay` —
`null` when the matched run has no TRUST activation, or neither a report nor an estimate.
Otherwise:

```json
{
  "minutesLate": 32,
  "band": "moderate",
  "estimated": true,
  "estimate": {
    "basis": "held_in_berth",
    "carried": false,
    "standingSince": "2026-11-02T14:00:00.000Z"
  },
  "lastReport": {
    "minutesLate": 5,
    "eventKind": "departure",
    "locationName": "Preston",
    "at": "2026-11-02T13:58:00.000Z"
  }
}
```

- `minutesLate` is signed (negative = early), or `null` when TRUST gave no minutes (or an off-route
  report).
- `band` is `none` / `on_time` / `minor` / `moderate` / `severe`, as for the delay colours.
- `estimated: true` is the held-train estimate, which can only be later than TRUST says.
  - `estimate.basis` is `timing_point` (still here after its booked departure) or `held_in_berth`
    (standing longer than trains normally take here).
  - `estimate.carried` is true when it was made in an earlier berth and stands until TRUST
    reports again; `standingSince` is then null.
- Live, the estimate is worked out at the click, so its minutes are current. In playback (`?at=`)
  the popup shows the estimate recorded at that moment, which is what the map was coloured by.
- **`popup.delay_explanation` only (owner, 2026-10-26: admins; Milestone 99: a permission):**
  `estimate` and `lastReport`, the explanation behind the delay, are `null` for anyone else, who
  see just the delay and whether it is estimated. Removed server-side, not hidden by the UI.
- `lastReport` is the run's latest TRUST report (`eventKind` `departure` / `arrival` /
  `arrival_destination` / `unknown`). The full response also keeps `effective.latestMovement`.

**Unit/stock allocation (owner request, same day), shown to every visitor regardless of login:**
`unitAllocation` — an array, one entry per **currently allocated** unit in the formation (ordered
by `position`), mirrored from garner's `train_allocation` (migration 0031): `{ unitNo, position,
fleetId, vehicles: [...], reportedAt }`. `train_allocation` is an append-only log of allocation
_reports_ — a unit reallocated by control produces a new row per report, not an update to the old
one — so this endpoint returns only the most recently reported row per `position` (fixed
2026-09-15; see `docs/IMPLEMENTATION_PLAN.md` Milestone 35's follow-up #6), never every historical
report. Empty when garner has nothing allocated for the matched train today.

```json
{
  "tdArea": "PX",
  "berth": "0512",
  "description": "2A16",
  "headcode": "2A16",
  "occupancyEnteredAt": "2026-08-10T10:14:58.000Z",
  "matchStatus": "matched",
  "matchBasis": "trust_activation",
  "positionScoped": true,
  "note": "Matched by garner's TRUST activation for a schedule scoped to schedules calling near this berth (SMART data) — not a confirmed RLM identification.",
  "candidateSchedules": [
    {
      "scheduleId": "4210031",
      "trainUid": "U12345",
      "stpIndicator": "P",
      "source": "GARNER",
      "operatorCode": "NT",
      "signallingId": "2A16",
      "scheduleStartDate": "2026-01-01",
      "scheduleEndDate": "2026-12-31",
      "activatedToday": true,
      "trustId": "729S93MT10",
      "activationDeduced": false,
      "isEffective": true
    }
  ],
  "effective": {
    "scheduleId": "4210031",
    "trainUid": "U12345",
    "stpIndicator": "P",
    "source": "GARNER",
    "operatorCode": "NT",
    "originTiploc": "PRST",
    "originName": "Preston",
    "originChange": null,
    "destinationTiploc": "LANCSTR",
    "destinationName": "Lancaster",
    "destinationChange": null,
    "identityChange": null,
    "activation": {
      "trustId": "729S93MT10",
      "deduced": false,
      "activatedAt": "2026-08-10T09:30:00.000Z",
      "trainUid": "U12345",
      "tocId": "NT",
      "scheduleWttId": "U12345",
      "scheduleType": "P",
      "originDepartureAt": "2026-08-10T10:00:00.000Z"
    },
    "latestMovement": {
      "trustId": "729S93MT10",
      "locStanox": "11224",
      "locName": "Preston",
      "platform": "4",
      "actualTimestamp": "2026-08-10T10:01:00.000Z",
      "eventKind": "departure",
      "variationStatus": "late",
      "variationMinutes": 3,
      "terminated": false,
      "offRoute": false
    },
    "locations": [
      {
        "seqNo": 1,
        "locationType": "origin",
        "tiploc": "PRST",
        "locationName": "Preston",
        "...": "...",
        "running": {
          "arrival": null,
          "departure": {
            "actual": "2026-08-10T10:01:00.000Z",
            "minutesLate": 3,
            "platform": "4"
          }
        }
      }
    ]
  },
  "unitAllocation": [
    {
      "unitNo": "465029",
      "position": 1,
      "fleetId": "465/0",
      "vehicles": ["64787", "72084", "72085", "64837"],
      "reportedAt": "2026-08-10T09:00:00.000Z"
    }
  ]
}
```

`effective.locations[].running` (2026-10-30, popup live running): what TRUST reported at that
calling point for this run — `arrival` and `departure` (a pass is reported as a departure), each
`{ actual, minutesLate, platform }` or `null`; `running` itself is `null` where nothing has been
reported (yet), and absent without the permissions above. Reports are pinned to a calling point by
STANOX (via each TIPLOC's CORPUS entry) and, where a STANOX covers several points of the schedule,
by the booked working time closest to the report's planned time; a later report for the same point
replaces an earlier one. Reports at a STANOX the schedule doesn't call at are left out. Bounded like
`latestMovement` (the run's TRUST ids, within the run, known by `at` in playback).

### `GET /api/v1/td/areas/{area}/s-class/events?from=&to=&after=&limit=`

Protected/diagnostic endpoint for retained S-Class source events. Lancaster may return data absence while other areas remain available. Apply strict range limits.

### `GET /api/v1/schedule/{trainUid}?date=YYYY-MM-DD` (Milestone 7; garner-backed since ADR 0002)

Resolves the STP-effective schedule for a `train_uid` on a given traffic day, via
`packages/domain`'s `resolveStpPrecedence` (`C` > `O` > `N` > `P`). Backed by the garner
`cif_schedules` / `cif_schedule_locations` mirror (`source` is always `GARNER`);
origin/destination TIPLOC are derived from the first/last calling point. `date` is required. Per
CLAUDE.md rule 7, the response's top-level `outcome` is always exactly one of `matched`,
`ambiguous` or `unmatched` — never silently resolved.

`matched` (200):

```json
{
  "outcome": "matched",
  "schedule": {
    "trainUid": "1S97",
    "scheduleStartDate": "2026-01-01",
    "scheduleEndDate": "2026-12-31",
    "stpIndicator": "P",
    "daysRunsBitmask": "1111100",
    "signallingId": "2A16",
    "operatorCode": "NT",
    "trainServiceCode": "22222000",
    "trainCategory": null,
    "trainStatus": "P",
    "powerType": "EMU",
    "originTiploc": "PRST",
    "destinationTiploc": "LANCSTR",
    "source": "GARNER"
  },
  "locations": [
    {
      "seqNo": 1,
      "locationType": "origin",
      "tiploc": "PRST",
      "departurePublic": "1000",
      "...": "..."
    },
    {
      "seqNo": 2,
      "locationType": "destination",
      "tiploc": "LANCSTR",
      "arrivalPublic": "1030",
      "...": "..."
    }
  ]
}
```

`ambiguous` (200 — two or more same-precedence candidates both cover the date, never picked
arbitrarily):

```json
{
  "outcome": "ambiguous",
  "candidates": [{ "trainUid": "1S97", "stpIndicator": "P", "...": "..." }]
}
```

`unmatched` (404 — no candidate's date range/days-runs bitmask covers `date`):

```json
{ "outcome": "unmatched" }
```

A `train_uid` never seen at all is a plain 404 with the standard error envelope
(`error.code: "SCHEDULE_NOT_FOUND"`), distinct from a seen-but-not-running-that-day
`unmatched` result.

### `GET /api/v1/vstp/schedules?atocCode=&before=&limit=` (Milestone 7; garner-backed since ADR 0002)

Nationwide short-term-planning schedule discovery/diagnostics, mirroring what
`GET /api/v1/td/areas` gives TD: browse everything captured rather than needing an already-known
`train_uid`. Backed by the garner `cif_schedules` mirror, filtered to `cif_stp_indicator <> 'P'`
(STP overlays/new/cancellations — garner merges NR VSTP into `cif_schedules`, so there is no
separate `source = 'VSTP'` marker any more). Ordered most-recent-first by `id`; `before` (an
opaque `id` cursor from the previous response's `nextCursor`) pages backward in time. `atocCode`
filters to a single operator (garner's `atoc_code`).

```json
{
  "schedules": [
    {
      "id": "1042",
      "trainUid": "Z12345",
      "scheduleStartDate": "2026-08-07",
      "scheduleEndDate": "2026-08-07",
      "stpIndicator": "N",
      "daysRunsBitmask": "1111100",
      "signallingId": "1A23",
      "operatorCode": "GW",
      "trainServiceCode": "12345600",
      "trainCategory": "XX",
      "trainStatus": "P",
      "powerType": "EMU",
      "originTiploc": "PADTON",
      "destinationTiploc": "BRSTLTM",
      "createdAt": "2026-08-07T12:00:00.000Z"
    }
  ],
  "nextCursor": "1041"
}
```

## 2. Live WebSocket

Endpoint:

`GET /api/v1/maps/{slug}/live`

On connection, server sends a complete snapshot:

```json
{
  "type": "snapshot",
  "protocolVersion": 1,
  "sequence": 123456,
  "state": {}
}
```

Then ordered deltas:

```json
{
  "type": "berth.updated",
  "sequence": 123457,
  "eventAt": "2026-08-04T12:15:38Z",
  "elementId": "berth-1",
  "tdArea": "${CONFIRMED_PRESTON_AREA_ID}",
  "berth": "1008",
  "description": "1S97",
  "enteredAt": "2026-08-04T12:15:38Z"
}
```

`berth.updated` no longer carries a `runSummary` and there is no `run.resolution.updated`
message — both were removed with the berth-run resolver (ADR 0002, 2026-09-01). Run↔schedule
correlation on the live map is deferred to a later garner-sourced phase.

For a combined berth (Milestone 50, docs/MAP_EDITOR_SPEC.md's berth section — up to 4 physical
berths sharing one `elementId`), `description`/`enteredAt` are the _joined_ state across every
currently-occupied member, not just whichever one changed; `tdArea`/`berth` still identify the one
physical berth whose change triggered this message. The message shape itself is unchanged — the
join happens server-side before publish, so no client or playback-replay code needs to know a
combined berth exists.

Other messages:

- `berth.cleared`
- `signal.updated` (Milestone 36b) — `{ type, sequence, eventAt, elementId, state, tdArea,
address, bit }`; `state` is the signal's absolute `blank` | `on` | `off`, only sent when it
  changes. Published by the same two live publishers as berth deltas, in the same
  `sequence` order (a batch's berth and signal deltas are sorted by sequence before publishing).
- `quality.updated`
- `delay.updated` (Milestone 82) — `{ type, eventAt, runKey, elementId, description, band,
minutesLate, matchConfidence, estimated? }`, the same fields as `/delays` entries, plus
  `minutesLate: null` (and `band: "none"`) to take a colour away. Also sent when a held train's estimated band changes or its estimate ends (Milestone 97b). Published by `ingest-garner` only when openrail-eps reports on a train currently in a
  berth on this map — never per berth step. Absolute state, so a duplicate is harmless. It has
  **no `sequence`**: it is not part of the TD berth stream, and clients apply it without touching
  their sequence tracking. The snapshot's `state.delays` (optional; missing means none known)
  lists every banded berth at connect time.
- `heartbeat`
- `resync.required` — reasons `sequence_gap`, `map_version_changed`, `server_error_recovered`,
  and (Milestone 36b) `feed_gap`: the TD feed was silent for more than 5 minutes, so signals a
  client is still showing may be stale; the server closes the socket after sending it and the
  client reconnects for a snapshot that blanks every byte not yet re-confirmed. Only sent to maps
  with signal bindings.

The client tracks `sequence`. On a gap it discards uncertain deltas and fetches a fresh state snapshot.

## 3. Playback client behavior

1. Request map definition and state at target time.
2. Request an event buffer after target time.
3. Advance a local playback clock and apply ordered compact events.
4. Fetch the next buffer before exhaustion.
5. On a new arbitrary seek, cancel old requests and repeat.
6. Live WebSocket remains separate; switching to live fetches a fresh live snapshot before accepting deltas.

## 4a. Auth and admin API

Milestone 29; Milestone 99 (docs/adr/0022) replaced the fixed `admin`/`editor` roles with user
types and a permission matrix. Each route below names the permission it needs.

- `POST /api/v1/auth/login` — body `{ username, password }`. Rate-limited per-IP and
  per-normalized-username (fixed window). On success sets the `rlm_session` HttpOnly/SameSite=Lax
  cookie (an opaque server-side session token, not a JWT — nothing in it to decode or forge) and
  returns `{ username, userType: { id, name } }`. `401` on bad credentials or an inactive account (same generic
  message either way — doesn't reveal which). `429` with `Retry-After` and
  `details.retryAfterSeconds` when rate-limited.
- `POST /api/v1/auth/logout` — clears the session (idempotent; `204` even with no session).
- `GET /api/v1/auth/me` — `{ username, userType: { id, name }, permissions }` for the current
  session (`permissions`: every permission held — the user type's, the public type's and any access
  code's), `401` if not logged in. The web app shows and hides UI from `permissions`; the API
  enforces each one itself. A session whose user has been deactivated or deleted counts as no login.
- `GET /api/v1/admin/users` (`admin.users`) — `{ users: [{ id, username, userTypeId,
userTypeName, isActive, groupIds, createdAt, updatedAt, lastLoginAt }] }`, no password hashes.
- `POST /api/v1/admin/users` (`admin.users`) — body `{ username, password, userTypeId, groupIds? }`.
  `400` for a missing/short (<8 char) password, an unknown type, the public type, or an unknown
  group; `409 DUPLICATE_USERNAME` for an existing one; `403` for a type holding a permission the
  requester lacks (docs/adr/0022 §3).
- `PATCH /api/v1/admin/users/{id}` (`admin.users`) — body may include any of `userTypeId`,
  `isActive`, `password`, `groupIds` (replaces the user's groups); only the given fields change.
  `403` when the user's current or new type holds a permission the requester lacks. `409
LAST_ADMIN` if the change would leave no active user holding both `admin.users` and
  `admin.user_types`. `404` for an unknown id.
- `DELETE /api/v1/admin/users/{id}` (`admin.users`) — `204` on success, `404` if already gone, the
  same `403` and `409 LAST_ADMIN` guards as `PATCH`.

**User types and the permission matrix (Milestone 99, docs/adr/0022).** Every change is audited
(`user_type.create` / `update` / `delete`) and applies on each viewer's next request.

- `GET /api/v1/admin/user-types` (any of `admin.user_types`, `admin.users`,
  `admin.access_codes`) — `{ types: [{ id, systemKey: "public" | "admin" | null, name,
description, sortOrder, grantsAll, permissions, userCount, codeCount, codeGrantable }],
permissions: [{ key, category, label, description, codeGrantable }], categories: [{ key, label }]
}`. `permissions` is the registry, in display order. Admin (`grantsAll`) lists every permission.
- `POST /api/v1/admin/user-types` (`admin.user_types`) — `{ name, description?, sortOrder?,
permissions }`. `409 DUPLICATE_NAME` (case-insensitive); `403` for a permission the requester
  lacks.
- `PATCH /api/v1/admin/user-types/{id}` (`admin.user_types`) — any of `name`, `description`,
  `sortOrder`, `permissions` (the whole set). `403` when adding or removing a permission the
  requester lacks; `409 SYSTEM_USER_TYPE` for Admin (never changes) or renaming the public type, or
  an admin permission on a type an access code gives; `409 LAST_ADMIN` if no active user would hold
  both `admin.users` and `admin.user_types`.
- `DELETE /api/v1/admin/user-types/{id}` (`admin.user_types`) — `204`; `409 SYSTEM_USER_TYPE` for
  the public and Admin types; `409 USER_TYPE_IN_USE` (`details.userCount`, `details.codeCount`)
  while any user or code uses it.

**Groups, regions, settings and the audit log (Milestone 83, docs/adr/0018).** Groups need
`admin.users` (listing them also `maps.manage`); regions `maps.manage` (listing them also
`admin.site_settings`); settings `admin.site_settings`; the audit log `admin.audit_log`. Every
change below, and every user, map-settings, map create/delete and publish change, writes an
`admin_audit_log` entry (append-only; the database rejects update and delete).

- `GET /api/v1/admin/groups` — `{ groups: [{ id, name, description, memberCount, createdAt }] }`.
  `POST` `{ name, description? }` (`409 DUPLICATE_NAME`, case-insensitive), `PATCH /{id}`
  `{ name?, description? }`, `DELETE /{id}` (`204`; memberships and map shares go with it — a map
  shared only with it becomes admins-only).
- `GET /api/v1/admin/regions` — `{ regions: [{ id, name, sortOrder, mapCount }] }` in display
  order. `POST` `{ name }` (added last), `PATCH /{id}` `{ name }`, `DELETE /{id}` (its maps become
  region-less), `PUT /api/v1/admin/regions/order` `{ ids }` — every region id exactly once, first to
  last.
- `GET /api/v1/admin/settings` — `{ settings: { map_list_region_grouping, site_access_mode } }`. `PATCH` with any of
  the keys; `400` for an unknown key or a value of the wrong type. `site_access_mode` (Milestone 99)
  is read from the public user type (`open` when it holds `site.view`); setting `open` gives it
  `site.view` and `maps.view_public`, `code_required` takes `site.view` away.
- `GET /api/v1/admin/audit-log?action=&user=&before=&limit=` — newest first. `action` is exact or a
  prefix ending in `.` (`map.`); `user` is a username; `before` is the previous page's
  `nextCursor`; `limit` default 50, max 200. `{ entries: [{ id, occurredAt, actorUsername, action,
targetType, targetId, details, clientIp }], nextCursor }`.

**Access codes (Milestone 84, docs/adr/0018 §6; Milestone 99, docs/adr/0022 §4),
`admin.access_codes`.** Every change is audited
(`access.code.create` / `update` / `revoke`, `access.grant.update` / `revoke`); the site mode is the
`site_access_mode` setting (`open` / `code_required`) on `PATCH /api/v1/admin/settings`.

- `GET /api/v1/admin/access-codes` — `{ codes: [{ id, label, code, grantKind, userTypeId,
userTypeName, permissions, mapLimit, mapIds, maxUses,
useCount, accessSeconds, validUntil, notes, createdBy, createdAt, revokedAt, activeGrants,
lastUsedAt, status }] }`, newest first. `status` is `active`, `revoked`, `expired` (past
  `validUntil`) or `used_up`. Codes stay viewable (owner decision).
- `POST /api/v1/admin/access-codes` — `{ label, code?, grantKind, userTypeId?, permissions?,
mapLimit, mapIds?, maxUses, accessSeconds, validUntil?, notes? }`. Without `code` one is generated (`XXXX-XXXX`, no 0/O/1/I/L); a custom
  code is 4-32 letters/digits once spaces and dashes are removed (`409 DUPLICATE_CODE` if taken).
  `grantKind` `"user_type"` gives that type's permissions (as the matrix stands at each request);
  `"custom"` gives `permissions`. A code may give editor permissions but never an `admin.*` one,
  nor the public or Admin type (`400`), and only permissions the requester holds (`403`).
  `mapLimit` `"none"` = the maps its permissions allow; `"maps"` = exactly `mapIds` (restricted
  ones included), which needs at least one map; a module id is rejected (`400`). (Replaces
  Milestone 84's `scope`: `site` became Basic User, `all_maps` Enhanced User, `maps` Basic User +
  `mapLimit: "maps"`.) `maxUses` `null` = unlimited. `accessSeconds` is how long
  each use lasts (a minute to a year), fixed from entry.
- `GET /api/v1/admin/access-codes/{id}` — the code plus `flags` and `grants: [{ id, createdAt,
expiresAt, revokedAt, revokedBy, firstIp, firstUserAgent, lastSeenAt, lastIp, distinctIps,
requestCount, flags, activity: [{ hour, ip, userAgent, requestCount }] }]`. Flags:
  `many_ips` (one use from 3+ addresses), `simultaneous_ips` (2+ addresses in one hour),
  code-level `many_networks` (uses from 3+ IPv4 /24 or IPv6 /48 networks).
- `PATCH /api/v1/admin/access-codes/{id}` — any of `label`, `grantKind`, `userTypeId`,
  `permissions`, `mapLimit`, `mapIds`, `maxUses` (not below
  the uses so far), `accessSeconds` (future uses), `validUntil`, `notes`. The code text cannot change.
- `POST /api/v1/admin/access-codes/{id}/revoke` — the code can't be entered again and every use of
  it ends.
- `POST /api/v1/admin/access-codes/{id}/restore` (2026-10-01) — undo a revoke: the code can be
  entered again and the uses the revoke ended come back (if not expired); uses ended one at a time
  stay ended. `409 NOT_REVOKED` for a code that isn't revoked. Returns the code plus
  `restoredUses`.
- `DELETE /api/v1/admin/access-codes/{id}` (2026-10-01) — delete the code, its uses and their
  activity for good; recorded in the audit log (`access.code.delete`).
- `POST /api/v1/admin/access-codes/{id}/purge` (2026-10-01) — the same, and every audit log entry
  about the code and its uses is removed too; the purge itself is not recorded.
- `PATCH /api/v1/admin/access-grants/{id}` `{ expiresAt }` — change one use's end (earlier or
  later). `POST /api/v1/admin/access-grants/{id}/revoke` — end one use now.

There is no self-registration and no password-reset flow — the first admin account is created via
the worker's `manage-users create --type Admin` one-shot CLI (`--role admin` still works) (no bootstrap row, no env-var
credential — see `docs/ARCHITECTURE.md` §12); every account after that is managed through the
admin-only "Users" page (`/admin/users` in the web app), which is this same API.

**TD-area boundaries (Milestone 39, docs/adr/0007), admin only:** owner-curated reference data
`run-lineage-daemon` uses to correlate a matched run across a TD-area crossing — never auto-derived
or auto-applied, this API is the only way a pair gets in.

- `GET /api/v1/admin/td-boundaries` — `{ boundaries: [{ id, areaA, berthA, areaB, berthB, notes,
createdBy, createdAt }] }`.
- `POST /api/v1/admin/td-boundaries` — body `{ areaA, berthA, areaB, berthB, notes? }`, all four
  area/berth fields required non-empty strings. `409 DUPLICATE_BOUNDARY` for an existing
  `(areaA, berthA, areaB, berthB)` pair.
- `DELETE /api/v1/admin/td-boundaries/{id}` — `204` on success, `404` if already gone.

Managed through the admin-only "TD boundaries" page (`/admin/td-boundaries` in the web app), which
is this same API.

**Area maintenance (Milestone 97a, docs/adr/0021), admin only:** jobs the `worker` container runs
one at a time from the `maintenance_job` queue. Used by the "Area maintenance" page
(`/admin/maintenance`). Queueing and cancelling are audited (`maintenance.queue`,
`maintenance.cancel`).

- `GET /api/v1/admin/maintenance/areas` — the TD areas on a published map, each with
  `{ tdArea, allowanceBerths, measuredBerths, allowancesCalculatedAt }` (`null` = never).
- `GET /api/v1/admin/maintenance/jobs` — the 50 newest jobs: `{ jobs: [{ id, kind, tdAreas,
params, status, cancelRequested, attempts, progress, result, error, requestedBy, requestedAt,
startedAt, finishedAt }] }`. `status` is `queued` / `running` / `succeeded` / `failed` /
  `cancelled`; `progress` is `{ step, current, done, total }`.
- `POST /api/v1/admin/maintenance/jobs` — body `{ kind, tdAreas, params }`, `201` with the job.
  Areas are two characters, upper-cased and de-duplicated.
  - `berth_allowances`: `params.windowDays` (whole number 1–60, default 14). Every area must have
    been seen by the TD projector (`400 UNKNOWN_TD_AREA`); it needn't be on a map yet.
  - `link_backfill`: `params.from`, `params.to` (ISO, `from` before `to`, `to` not in the future,
    at most 62 days apart; `400 INVALID_TIME_RANGE`), `params.correct` (boolean, default false:
    `repair-run-links --correct`). Every area must be on a published map (`400 AREA_NOT_MAPPED`).
  - `estimate_backfill` (Milestone 97d): `params.from`, `params.to` (same rules as `link_backfill`,
    but at most 7 days). Replays the held-train sweep over the window, minute by minute, as known at
    each moment. Fails if the window already has live estimates. Every area must be on a published
    map.
- `POST /api/v1/admin/maintenance/jobs/{id}/cancel` — a queued job is cancelled at once; a running
  one is asked to stop after its current area or 6-hour slice. `409 JOB_NOT_ACTIVE` if it has
  already finished.

**Delay colours (ADR 0023), `admin.delay_bands`:** the delay colour bands, for the "Delay
colours" page (`/admin/delay-colours`).

- `GET /api/v1/admin/delay-bands` — `{ current, versions: [{ version, bands, noInfo, note,
createdBy, createdAt }] }`, newest version first (at most 50).
- `PUT /api/v1/admin/delay-bands` — `{ expectedVersion, bands, noInfo, note? }` saves the next
  version and returns it. `expectedVersion` is the version the editor started from: `409
VERSION_CONFLICT` (`details.currentVersion`) if someone else has saved since. `400
VALIDATION_ERROR` with `details.errors` (the same messages the page shows) when the bands are
  not 1–8 bands with strictly increasing whole-minute bounds from −60 to 1440, the first unbounded,
  unique labels and ids, and `#rrggbb` colours. Every save is audited (`delay_bands.save`, with the
  old and new bands).

**Data outages (2026-10-30), `map.feed_gap_details`:** recorded feed gaps (`feed_gap`) and whether
TD is silent right now, for the "Data outages" page (`/admin/outages`) and the unseen-outage pill
on the Admin link. A gap is only recorded once its silence ends, so an outage in progress shows as
`liveTd.ongoing`. Owner, 2026-10-30: a TD drop from 30 s is `amber` (recorded as
`td_short_receive_silence`, admin only: never in map `quality`, playback, signals, run lineage or
held-train delays), from 5 minutes `red` (`td_receive_silence`, also flagged on maps).

- `GET /api/v1/admin/outages?days=` — `days` 1–365 (default 30): gaps that ended (or are open)
  within it, newest first, at most 500: `{ days, outages: [{ id, feed, tdArea, start, end,
durationSeconds, reason, severity, recoverability, note, recordedAt }], liveTd: { lastFrameAt,
silentForSeconds, ongoing, severity }, seenThroughGapId }`. `severity` is `amber` / `red`
  (`liveTd.severity` `null` while TD is receiving). `tdArea` `null` = every area; `end` /
  `durationSeconds` `null` = still open. `seenThroughGapId` is `null` for a viewer with no user
  (an access code).
- `GET /api/v1/admin/outages/summary` — `{ unseen, ongoing, severity }`: gaps recorded since this
  user last marked them seen (0 without a user), `liveTd.ongoing`, and the pill's colour (the
  worst of the unseen gaps and the live status; `null` when there is nothing to show).
- `POST /api/v1/admin/outages/seen` — body `{ throughGapId }`, `204`. Remembers per user
  (`feed_gap_seen`) the newest gap seen; never moves backwards or past the newest gap. A no-op
  without a user.

**Berth query (Milestone 51), admin only:** ad hoc lookup of raw `td_berth_event` rows (the
CA/CB/CC/CT step log, not the `berth_occupancy` projection) by TD area(s) + headcode + time range —
the web-app replacement for a one-off manual SQL query.

- `GET /api/v1/admin/berths/steps?tdArea=&fromBerth=&toBerth=&limit=&days=` (2026-09-22) — the
  newest berth steps (CA) from `fromBerth` to `toBerth` in one two-character TD area, newest first:
  `{ tdArea, fromBerth, toBerth, days, since, steps: [{ eventAt, description }] }`. `limit` defaults
  to 50, at most 200. `days` is 1, 7, 30 or 90 (default 7; anything else falls back to it) — there
  is no index on the berth pair, so the look-back is what bounds the work and a pair that never
  steps reads every step of the area in it. The query gives up after 15 s with `504
SEARCH_TOO_SLOW`. **Single berth (2026-09-25):** `toBerth` is optional; leave it out (or empty)
  and the route lists every step _at_ `fromBerth` — rows where it is the from or the to berth, of
  any type (CA step, CB cancel, CC interpose) — with `toBerth: null` in the response. Every step
  (both modes) also carries `messageType`, `fromBerth` and `toBerth`.
- `GET /api/v1/admin/berths/query?tdAreas=&headcode=&from=&to=&after=&limit=` — `tdAreas` is a
  required comma-separated list (at least one); `headcode` (matched against `description`) is
  required. `from`/`to` follow the same bounded-range rules as §6 (max 7 days, defaults to the
  last 7 days up to now). `400 VALIDATION_ERROR` for a missing `tdAreas`/`headcode`,
  `400 INVALID_TIME_RANGE` for a bad or too-wide range. Returns
  `{ events: [{ id, tdArea, messageType, fromBerth, toBerth, description, eventAt,
ingestionSequence }], nextCursor }` ordered by `event_at` ascending (then `id`), cursor-paginated
  like the history routes above. **All areas (2026-10-13):** `tdAreas=*` searches every TD area.
  It reads the headcode's intervals from the `berth_occupancy` projection and returns the raw steps
  that opened and closed them, so it omits a step attached to no interval (a cancel of a berth that
  did not hold the headcode), the few seconds the projection has not reached, and the exit of an
  interval that began more than 24 h before `from`. A headcode seen nowhere is an empty `events`.

Reached through the admin-only "Berths" nav item → "Query Berths" page (`/admin/berths/query` in
the web app) — a hub page (`/admin/berths`) sits above it for tooling added here later.

**Berth explorer (Milestone 72)** — admin-only, any TD area; web page `/admin/berths/explorer`.
Reads `td_berth_daily_activity` (docs/DATA_MODEL.md), never `td_berth_event` across a window.
Queries run under a 15 s statement timeout (`504 SEARCH_TOO_SLOW`).

- `GET /api/v1/admin/berth-explorer/areas` — `{ areas: [{ tdArea, lastEventAt }] }`, every area
  with C-Class events.
- `GET /api/v1/admin/berth-explorer/areas/{tdArea}/berths?days=` — `days` is 7, 14, 30, 60 or 90
  UTC days with today as the first (default 7; anything else falls back to it). Returns
  `{ tdArea, days, sinceDate, coverageFromDate, berths: [{ berth, eventsIn, eventsOut, activeDays,
firstSeenAt, lastSeenAt, lastSeenEverAt, allocations: [{ kind: "published" | "draft", mapSlug,
mapName, elementId, displayName, combinedOrder, combinedMembers: [{ tdArea, berth }] | null }] }] }`.
  Every berth seen in the window, plus every berth of the area bound on a map but not seen (zero
  counts, `lastSeenAt: null`, `lastSeenEverAt` when it was last seen at all). Published means the
  version of each map in effect now; draft means any `map_draft` document. `combinedMembers` lists
  every member of a combined berth in `combinedOrder`, including other areas'. `coverageFromDate`
  is the area's earliest counted day (before `backfill-berth-activity` runs, the deploy day).
- `GET /api/v1/admin/berth-explorer/areas/{tdArea}/berths/{berth}/steps?limit=&before=&beforeId=`
  — the berth's newest CA/CB/CC events (it is the from or the to berth), newest first:
  `{ tdArea, berth, steps: [{ id, eventAt, description, messageType, fromBerth, toBerth }], next }`.
  `limit` defaults to 30, at most 200. Reads `td_berth_event` only on the berth's active days, at
  most 60 of them per request. `next` is `{ before, beforeId }` to pass back for the following
  page (`beforeId` null when the page ended on a day boundary rather than a full page), or null at
  the end of the recorded history.

**S-Class explorer and definitions (Milestone 36c, docs/adr/0013)** — admin-only, any TD area
with decoded S-Class data; the web page is `/admin/berths/s-class`. Authoring/diagnostics only:
nothing here ever feeds a map's displayed signal state (still only the bound bit, rule 10).
Addresses are hex (1-2 digits, returned canonical `"0A"`), bits 0-7; a malformed area (not two
characters), address or bit is `400`.

- `GET /api/v1/admin/s-class/areas` — `{ areas: [{ tdArea, bytes, lastEventAt, definitions }] }`.
- `GET /api/v1/admin/s-class/areas/{tdArea}/bits?windowHours=` — the live grid: `{ tdArea,
windowHours, activityComplete, bytes: [{ address, value, confirmedAt, sourceKind, lastRefreshAt,
bits: [{ bit, value, lastChangedAt, changes, definition }] }] }`. `changes`/`lastChangedAt` cover
  the last `windowHours` (default 24, max 14 days); first sightings are not changes. Activity is
  counted per settled UTC day and cached, one query at a time; a request waits at most 5 s for it, so
  `activityComplete: false` means part of a long window is still being counted and later requests
  fill it in. Byte values are always current.
- `GET .../bits/{address}/{bit}/history?before=&limit=` — transitions newest first.
- `GET .../bits/{address}/{bit}/correlated-steps?from=&to=` — suggestion: the CA berth steps
  within ±10 s of this bit's changes, per change direction, with hit counts and median offset
  (default last 24 h, max 14 days).
- `GET .../bits/{address}/{bit}/route-candidates?activeMeans=on|off&from=&to=` (Milestone 64,
  ADR 0016) — suggestion: treating this bit as a signal (`activeMeans`: what a set bit means for it,
  default `off`), the other bits in the area that change up to 180 s before it clears and are still
  in that state when it does. `{ clears, leadWindowSeconds, candidates: [{ address, bit, direction,
hits, ofClears, ofTransitions, medianLeadSeconds, medianHeldSeconds, definition }] }`, ranked by
  `hits / ofTransitions` then `hits`. Never applied or bound automatically.
- `GET .../areas/{tdArea}/snapshot?at=&windowSeconds=` (Milestone 65) — the map viewer's mini
  explorer: `{ tdArea, at, windowSeconds, bytes: [{ address, value | null }], changes: [{ address,
bit, previousValue, newValue, eventAt }], truncated, definitions }`. `at` defaults to now; each byte
  is its latest decoded statement at or before `at` within 7 days (null = unknown); `changes` are the
  bit changes in `(at - windowSeconds, at]`, newest first, at most 300. `windowSeconds` 1-3600,
  default 120. Live (no `at`): also folds in raw S-Class rows newer than the history projector's
  checkpoint, so it is as current as the live map; `overlayTruncated` is true if the projector is too
  far behind to catch up on a request.
- `GET /api/v1/admin/s-class/areas/{tdArea}/correlated-bits?fromBerth=&toBerth=&from=&to=` —
  suggestion, the other way round: bits that change within ±10 s of that step.
- `GET .../definitions`; `PUT .../definitions/{address}/{bit}` (`{ kind, label, destination,
source, notes }` → `{ outcome: created|updated|unchanged, definition }`); `DELETE` (`204`,
  `404` if none). Every change is appended to `s_class_definition_revision` with the admin's
  username.
- `POST .../definitions/import` — `{ text, radix: "hex"|"decimal", source, dryRun = true,
overwriteConflicts = false }`. `radix` is required (`400 RADIX_REQUIRED`) — never guessed. The
  dry run reports each parsed row as `new`/`unchanged`/`conflict` plus parse `errors`/`warnings`
  (e.g. a duplicate label); committing refuses with `422 IMPORT_HAS_ERRORS` while there are
  errors, and only overwrites conflicting definitions with `overwriteConflicts`.

Editor-role read-only lookups (for binding signals in the editor):
`GET /api/v1/editor/s-class/areas` (`{ areas: string[] }`) and
`GET /api/v1/editor/s-class/areas/{tdArea}/definitions`.

## 4. Editor API

**Protected (Milestone 29; Milestone 99, docs/adr/0022):** every route below needs
`editor.view`; `PUT .../draft` and `POST /api/v1/editor/berths/.../clear` also need `maps.edit`,
`POST .../publish` needs `maps.publish`, and creating, renaming and deleting maps and making a
module need `maps.manage` (republishing every map needs `maps.publish`). The table is
`apps/api/src/lib/editorPermissions.ts`; an unlisted write route needs `maps.edit`. A request with
no login and no code gets `401`; one without the permission `403`. An access code may give editor
permissions, in which case changes are recorded as `code:<label>`.

- `POST /api/v1/editor/maps` (`maps.manage`, Milestone 30) — body `{ slug, name }`. `slug` must
  be lowercase letters/digits/single-hyphens (`^[a-z0-9]+(-[a-z0-9]+)*$`); `400 VALIDATION_ERROR`
  for a missing/malformed `slug` or a missing/empty `name`; `409 DUPLICATE_SLUG` if the slug is
  already taken (the existing map is left untouched). Creates the `map` row and seeds its initial
  empty `map_draft` (same blank scaffold `GET .../draft` would otherwise seed on first access, just
  named after the new map instead of the slug) in one step, returning
  `{ slug, name, mapId, draftRevision }`. The map has no published version yet, so it does not
  appear in `GET /api/v1/maps` until its first publish.
- `POST /api/v1/editor/maps` also takes `kind: "map" | "module"` (Milestone 85; default `map`).
- `GET /api/v1/editor/maps/{slug}/draft` also returns `kind` (Milestone 85).
- `POST /api/v1/editor/maps/{slug}/publish` (Milestone 85): for a **module**, records a module
  version and then republishes every map currently assembled from it, returning
  `{ kind: "module", versionNumber, cascade: [{ slug, ok, versionNumber?, errors? }] }`. For an
  **assembled map**, publishes the flattened document built from each module's latest published
  version (`422` with the module problems if they don't fit, or a module was never published);
  `{ kind: "map", ... }` as before. `validate` checks an assembled map the same way and warns about
  modules with unpublished changes.
- `POST /api/v1/editor/maps/{slug}/publish` also takes `publishModules` (Milestone 96, ADR 0019
  amendment). It is optional, for an assembled map only, and lists
  `[{ slug, expectedRevision }]`, the modules to publish with the map, each at the draft revision
  the author saw. Each module listed is checked as if published on its own, and the map is
  assembled with those drafts. Then, in **one transaction**:
  - each module gets a new module version;
  - the map gets its new version, assembled from them;
  - every other map currently assembled from those modules is republished, once each. Each
    republish runs behind a savepoint, so one that no longer fits is reported and left as it was.
    The map being published is never republished a second time.

  A listed module whose draft already matches its latest published version is skipped. Omitting
  `publishModules` publishes the map only, against the published module versions, as before.

  The response adds `modules: [{ slug, versionNumber }]` (the modules published) and
  `cascade: [{ slug, ok, versionNumber?, errors? }]`. Errors:
  - `400 VALIDATION_ERROR`: a malformed or duplicated entry, a slug that isn't one of the map's
    modules, or `publishModules` on a module or a plain map;
  - `409 DRAFT_REVISION_CONFLICT` with `details.moduleSlug`: a module draft changed since its
    `expectedRevision`. Nothing is published;
  - `422 VALIDATION_FAILED`: a module's own blocking errors (messages prefixed `Module <slug>:`),
    or the assembled map's.

  Audit: one `module.publish` per module (`details.withMap`), then `map.publish`
  (`details.publishedModules`), then `module.cascade` if other maps were republished.

- `GET /api/v1/editor/maps/{slug}/module-changes` (Milestone 96) returns
  `{ modules: [{ slug, name, status, draftRevision, publishedVersion }] }`, in the order of the
  map draft's `modules`. `status` is one of:
  - `changed`: the draft differs from the latest published version;
  - `never_published`;
  - `unchanged`;
  - `missing`: no such module.

  The list is `[]` for a module or a map without modules, and `404 DRAFT_NOT_FOUND` if there is
  no draft.

- `GET /api/v1/editor/modules?slugs=a,b` (Milestone 85) — `{ modules: [{ slug, name, draft,
draftRevision, published, publishedVersion }] }` for the editor's preview.
- `POST /api/v1/editor/maps/{slug}/extract-module` (**admin only**, Milestone 85) —
  `{ elementIds, moduleSlug, moduleName, expectedRevision }`: moves those elements into a new
  module placed so nothing moves; returns `{ moduleSlug, movedElements, keptInMap, revision,
canonicalDocument }`. `409` for a taken slug or a stale revision.
- `DELETE /api/v1/editor/maps/{slug}` of a module still used by a map: `409 MODULE_IN_USE`.
- `POST /api/v1/admin/maps/republish-all` (**admin only**, Milestone 85) — republishes every
  published map from what it last published; `{ maps: [{ slug, ok, versionNumber?, errors? }] }`.
- `GET /api/v1/editor/maps` (Milestone 83) — every map the signed-in user may see, published or
  not: `{ maps: [{ id, slug, name, description, visibility, groupIds, region, publishedVersion,
publishedAt, draftUpdatedAt, hasUnpublishedChanges }] }`. `publishedVersion` is `null` for a map
  never published; `hasUnpublishedChanges` means the draft was saved after the current publish.
- `PATCH /api/v1/editor/maps/{slug}` (**admin only**, owner request 2026-09-13; settings added in
  Milestone 83) — change a map's `name`, `slug`, `description` (`null` clears; at most 280
  characters), `regionId` (`null` clears), `visibility` (`public` / `restricted`) and `groupIds`
  (the groups a restricted map is shared with; replaces the list). Body has at least one of them; `400 VALIDATION_ERROR` for
  neither given or an invalid one, `404 MAP_NOT_FOUND` for an unknown slug, `409 DUPLICATE_SLUG` if
  the new slug is already taken (original left untouched). Also updates the map's `map_draft` row
  (its own denormalized `slug` column, plus `canonical_document.map.id`/`map.name`) so the next
  draft save/publish — and the editor's own Properties panel, if open — see the new values.
  Renaming the slug changes the map's public URL; anything that already linked to the old
  `/map/{slug}` (bookmarks, a `label`'s `adjacentMapSlug` cross-reference from another map) is not
  rewritten. Returns `{ mapId, slug, name, description, regionId, visibility, groupIds }`. An
  unknown region or group is `400`.
- `DELETE /api/v1/editor/maps/{slug}` (**admin only**, owner request 2026-09-13) — permanently
  deletes the map row, every published `map_version`, its `map_draft` and draft revision history,
  and the derived `map_binding_index`/`map_place_index`/`map_state_snapshot` rows for those
  versions. `404 MAP_NOT_FOUND` for an unknown slug; `204` on success. Never touches nationwide
  TD/TRUST/etc. event tables (CLAUDE.md rule 17) — only this map's own configuration.
- `GET /api/v1/editor/maps/{slug}/draft`
- `PUT /api/v1/editor/maps/{slug}/draft` with optimistic revision check. The body is JSON
  (`application/json`), or the same JSON gzipped with `Content-Type: application/x-rlm-draft-gzip`
  (2026-09-26; the editor sends this; up to 4 MB compressed, 32 MB expanded; `400` if it doesn't
  decompress or parse). The signed-in user is recorded as the author. A document identical to the
  draft's current one returns `200` at the unchanged revision without writing a revision row.
- `GET /api/v1/editor/maps/{slug}/revisions`
- `POST /api/v1/editor/maps/{slug}/validate`
- `POST /api/v1/editor/maps/{slug}/publish`
- `GET /api/v1/editor/maps/{slug}/diff?fromVersion=&toRevision=`
- `GET /api/v1/editor/bindings/td/{area}/{berth}/diagnostics`
- `GET /api/v1/editor/state/{slug}?at=`
- `POST /api/v1/editor/berths/{tdArea}/{berth}/clear` with body `{ "reason": string }` (added
  post-Milestone-12): manually clears a berth stuck showing a stale description, most likely
  after a feed connection gap silently dropped its real step/clear event. A live-only override of
  `berth_current_state`/`berth_occupancy` — recorded in `operator_berth_action` for audit, but
  **not** replayed by `project-td --rebuild` (current state stays a pure derived projection of
  `raw_feed_event` per CLAUDE.md rule 3). Returns `{ tdArea, berth, cleared, previousDescription }`
  — `cleared: false` when the berth was already clear (not an error, idempotent).

Draft writes include `expectedRevision`; conflicting updates return `409` with current revision.

## 5. Error format

```json
{
  "error": {
    "code": "INVALID_TIME_RANGE",
    "message": "The requested time range exceeds the permitted limit.",
    "requestId": "...",
    "details": {}
  }
}
```

Do not expose stack traces publicly.

## 6. Rate and range controls

Configurable defaults:

- public state/map endpoints: moderate per-IP limit
- history search: stricter limit
- maximum history range per request: 7 days initially
- cursor pagination required for large results
- WebSocket connection and message-rate limits
- editor payload maximum appropriate for map JSON
