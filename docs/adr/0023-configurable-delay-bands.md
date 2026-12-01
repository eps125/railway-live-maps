# ADR 0023 — Configurable delay colour bands

Status: **Accepted** (2026-12-01). The owner chose Option A and answered the open questions the
same day; built the same day (see "As built").

## Context

The owner asked (2026-12-01) for an admin page to change the delay colour boundaries — "green
becomes x–y, yellow a–b, amber c–d", and perhaps more bands — "without breaking everything".

Today the bands are fixed in code (Milestone 82, owner 2026-09-29):

| band       | lateness           | colour                       |
| ---------- | ------------------ | ---------------------------- |
| `none`     | no information     | blue (normal occupied berth) |
| `on_time`  | early, or < 15 min | green `#3fb950`              |
| `minor`    | 15–29              | yellow `#e8c93a`             |
| `moderate` | 30–59              | amber `#ec8a1c`              |
| `severe`   | 60+                | red `#dc4a3d`                |

These thresholds are baked in at **four** layers, and the band _name_ is what gets stored:

1. **Domain** — `delayBandForMinutesLate` (`packages/domain/src/trust/delayBand.ts`).
2. **Storage** — `trust_delay_band_change` (migrations 0044/0045) records a row only when a
   train's _band_ changes, with a check constraint on the four names. The minutes are not kept.
   `estimated_delay_band_change` (0054/0055, ADR 0021) does keep `minutes_late`, but likewise only
   writes a row when the estimated _band_ changes.
3. **Wire** — `BerthDelay.band` / `delay.updated.band` is a `z.enum` of the names
   (`packages/protocol/src/liveWsMessages.ts`).
4. **Web** — `DELAY_BAND_COLORS` / `DELAY_BAND_LABELS` (`apps/web/src/map/delayBands.ts`), the
   `--map-delay-*-stroke` light-theme tokens, `DelayKey`, the train panel's lateness edge and
   journey bar (`RunPopup.tsx`, which already bands per-row minutes in the browser with its own
   copy of the thresholds, `bandFor`).

The storage layer is the crux. Because rows are written only on a band _change_, the history
cannot be re-banded: a train that went 17 → 25 → 28 minutes late has one `minor` row at 17. If
the owner moves the yellow/amber boundary to 20, nothing recorded says that train crossed it at 25. Any design that keeps today's tables as the source has to re-derive history from TRUST.

Production scale (measured 2026-12-01): `trust_movement` mirror 67.4 M rows, ~800 k/day;
`trust_delay_band_change` 3.8 M rows / 710 MB, ~47 k/day; in a 2-hour sample, 52 % of reports
changed the train's minutes while only ~6 % changed its band. `estimated_delay_band_change` 404 k
rows, ~13.6 k/day.

## Options

### A. Band at read time from minutes (recommended)

Stop treating the band as data. Store and serve **minutes late**; turn minutes into a band only
at the edge, from the current configuration.

- **TRUST minutes**: read the run's latest report straight from the mirror at the moment asked
  (`trust_movement`, index `(trust_id, actual_timestamp desc)`), exactly where
  `findMapDelaysAt` / `findOpenBerthsForTrustIds` read `trust_delay_band_change` today. Same
  "latest at or before T" rule, same `withinTrustRun` bound, same Change of Identity chain
  (followed at read time from `trust_changeid`, capped like the projection's walk). The
  "late/early report with no minutes = no information" rule moves into the read.
  Checked on production: 300 latest-report lookups take 20 ms warm (about 0.04 ms each, one
  index probe), the same order as today's band lookups; both are ~1–2 s fully cold. No new table, and
  history goes back to the start of the mirror rather than to whenever the band projection ran.
- **Held-train estimates**: the sweep records a row when the estimate's **whole minutes** change
  (today: when its band changes). Estimates grow about a minute a minute while a train is held, so
  this is roughly one row per held, mapped train per minute — an estimated 50–80 k rows/day
  against 13.6 k now, all in an existing table with no schema change (the `band` column keeps
  being written with the fixed legacy thresholds so its check constraint still holds; readers
  stop using it).
- **Wire**: `BerthDelay` / `delay.updated` gain `minutesLate` (signed; `null` = no information).
  The browser bands it. Minutes are already public: since Milestone 97c every visitor sees the
  exact lateness in the train panel. `band` stays on the wire during the rollout so an open tab on
  the old bundle keeps working, then goes.
- **Configuration**: a versioned, append-only `delay_band_config` table (see Design). A public
  `GET /api/v1/delay-bands` serves the current version; saving one publishes a `delay.config`
  message on every live map channel, and open maps re-fetch it and recolour at once — no
  redeploy, no re-projection, no snapshot reload (the minutes they hold don't change).

What it means for playback: past playback is coloured with **today's** bands, so the key on the
screen always matches the colours. Re-colouring history is free and instant.

Costs and risks:

- The read path touches the 67 M-row mirror instead of a 3.8 M-row projection. Mitigated by the
  measured index probe; I will EXPLAIN ANALYZE the final queries on production with real
  parameters before calling it done (memory: test SQL with real params).
- Estimate history before the switch keeps its old granularity: an estimate recorded at 15 and
  held to 29 reads as 15 until its next row. Only affects playback of held trains before the
  deploy; it can't be recovered (the estimate backfill rightly refuses windows with live rows).
- `trust_delay_band_change` becomes unused by readers. It keeps being written (its walk also
  tells the push which trains just reported) until the owner agrees to retire it. Nothing is
  dropped.

### B. Keep stored bands, re-project when the configuration changes

Keep the band as data, replace the four-name check with "a band id from the configuration", and
rebuild the tables whenever the owner saves new bands.

What a save would cost:

- Re-walking every TRUST report since 2026-09-01 (~67 M rows) to rebuild
  `trust_delay_band_change` — on the order of 15 minutes using the fast SQL backfill recipe from
  Milestone 82, during which history is half old bands, half new. Production has already been
  starved by bulk reads of this size (memory: 2026-10-19).
- A new projection version per save, its checkpoint reset, and a WebSocket snapshot re-push to
  every viewer.
- **Held-train history can't be rebuilt faithfully**: `estimated_delay_band_change` only has a
  row where the _old_ band changed, and the estimate backfill won't replay windows that hold live
  rows. So estimates in playback would quietly use the old boundaries forever.
- Still needs the configuration table, the admin page, the wire change and the web change of A.

B is strictly more expensive and still wrong for estimates. It only wins if the owner wants past
playback to show the bands that were in force _at the time_ (see question 2) — and that can be
had more cheaply on top of A by colouring with the config version effective at the playback
moment.

### C. Fixed fine-grained stored bands

Keep storing a band, but a fine fixed one (every 5 minutes), and let the admin group them.
Rejected: boundaries are limited to the grid, the storage grows anyway, and it is A with extra
steps.

## Recommendation

**A.** It is the only option where changing the bands is a cheap, reversible, instant edit that
can't corrupt anything: the stored facts (TRUST minutes, estimate minutes) never change meaning,
so there is nothing to rebuild and no way for history, playback and the live map to disagree.

## Design (Option A)

### The configuration

```
delay_band_config(
  version     integer primary key,          -- 1, 2, 3 … ; the newest is current
  bands       jsonb not null,               -- ordered list, validated in the API and by a check
  no_info_label text not null,
  no_info_colour text,                      -- null = the normal occupied-berth blue (themed)
  created_by  bigint references app_user(id),
  created_at  timestamptz not null default now(),
  note        text
)
```

Append-only: a save inserts version n+1. "Reset to defaults" and "undo" are just saves of an
older version's contents, so the full history is kept and every change is in the audit log.
Version 1 is seeded by the migration with today's four bands, so the deploy changes nothing on
screen.

Each band: `{ id, fromMinutes, label, colour }`.

- **Ordered and contiguous by construction**: a band covers `fromMinutes` up to the next band's
  `fromMinutes − 1`; the last is open-ended. There is nowhere for a gap or an overlap to come
  from, so "no gaps" is guaranteed by the shape rather than checked.
- **The first band has no lower bound** (`fromMinutes: null`) and covers early running, so every
  known lateness falls in exactly one band.
- Validation (shared, in `@railway/domain`, run by both the page and the API): 1–8 bands; every
  `fromMinutes` after the first an integer, strictly increasing, between −60 and 1440; labels
  non-empty and unique; colours `#rrggbb`. The page also warns (doesn't block) when the dark
  headcode text would be under 4.5:1 on a colour, the readability rule the current colours were
  picked by.
- `id` is a stable slug kept across edits of the same band, so a band can be renamed or
  re-coloured without anything that remembers the id losing it; nothing on the server stores it.
- **"No information"** is a fixed row, not in the list: it can't be deleted or given bounds.
  Its label and colour are editable (owner, 2026-12-01). By default it uses the normal
  occupied-berth blue, which already has its own light-mode shade; once the owner picks a
  colour, that colour is used in both themes, with strokes derived as for the other bands. A
  "use normal blue" option puts it back.
- **Strokes** are derived from the fill (a lighter tint on the dark map, a darker shade on the
  light one, as the 2026-10-30 light-mode audit set by hand), replacing the four
  `--map-delay-*-stroke` tokens.

### Who can edit

New permission `admin.delay_bands` (row added to `permission`; the admin user type holds it
automatically via `grants_all`, others get it by ticking it in the matrix). Saves go in the audit log with old → new.

### Every consumer follows the configuration

| where                             | today                                     | after                                                         |
| --------------------------------- | ----------------------------------------- | ------------------------------------------------------------- |
| Map berths (live)                 | `band` from WS snapshot / `delay.updated` | `minutesLate` → band in the browser                           |
| Map berths (playback)             | `/maps/:slug/delays?at=` bands            | same endpoint, minutes                                        |
| Delay key                         | four fixed labels                         | generated from the config ("15–29 min late", from the bounds) |
| Train panel lateness text, edge   | server `band`                             | band of `minutesLate`                                         |
| Train panel journey bar           | browser `bandFor` copy                    | the shared config mapping                                     |
| Held-train estimates              | band of the estimate                      | minutes of the estimate, banded at the edge                   |
| Server-side `band` (rollout only) | fixed                                     | from the current config                                       |

One mapping function, `bandForMinutes(config, minutes)` in `@railway/domain`, used by the API
(during rollout) and the web.

### Migration (one, additive, hand-applied on production)

`0065_delay_band_config.sql`: create `delay_band_config`, seed version 1, insert the
`admin.delay_bands` permission and grant it. No existing table or row is altered. Applied by hand
per the production notes (checking `schema_migrations` first).

### Rollout

1. Deploy with version 1 = today's bands — nothing visible changes. Compare old band vs new
   minutes-derived band for every live berth for a day (a log line when they disagree).
2. Owner edits bands on the page; live maps recolour within a second.
3. After the owner agrees: stop the `trust-delay-bands` projection's writes and drop `band` from
   the wire. Dropping the old table is a separate, explicit owner decision.

## Owner answers (2026-12-01)

1. **A or B?** A (after comparing the pros and cons of each).
2. **Playback colours**: playback uses whatever the admin has set **now**, not the bands in force
   at the playback moment. The key always matches the colours. Older config versions are kept
   only as history and for restoring.
3. **"No information"**: editable (label and colour; default stays the normal blue).
4. **Band limit**: up to 8 bands is fine.

## As built (2026-12-01)

As designed, with these differences:

- **No `delay.config` WebSocket message.** Open pages re-read `GET /api/v1/delay-bands` once a
  minute and whenever the tab comes back into view; the admin's own page updates at once. That
  also covers playback, which has no socket, and needs no new message type. A change therefore
  reaches open maps within a minute rather than a second.
- **Colours are CSS custom properties.** Berths carry only a band id; the map's container sets
  `--map-delay-<id>-fill` / `-stroke` (and `--map-delay-noinfo-*` when "no information" has a
  colour) while Delay colours is on. The four hand-set `--map-delay-*-stroke` light-mode tokens
  are replaced by one `--map-delay-stroke-toward` (and `--map-delay-text-darken` for the train
  panel's lateness text).
- **"No information"** is editable (owner): label and colour, default the normal blue; it colours
  every occupied berth with no band while Delay colours is on.
- **The client checks what it is served** with the same validation, and keeps the bands it has
  if an answer fails it, so a bad configuration can never break the map.
- `createdBy` is stored as the actor's name as well as the user id, so a version keeps its author
  if the user is later removed.
