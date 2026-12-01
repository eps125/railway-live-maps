# Bounded Implementation Plan

Do not ask Claude to build the entire product in one task. Complete and verify one milestone before moving on.

## Execution order

Milestone numbers below are stable labels (referenced by code comments throughout the repo,
e.g. `berth_occupancy.resolution_status`'s "Milestone 9" note, `/api/v1/maps/{slug}/state`'s
"Milestone 10" 501 message) — not a mandated sequence. Actual implementation order:

**Done, in the order actually built:**
0 → 1 → 2 → 3 → 4 → 5 → 6 → 11 → 12 → 7 → 8 → 9 (→ removed/superseded by ADR 0002, see M9) → 10
→ 14a → 14c → 15 → 16 → 17 → 18 → 19 → 20 → 21 → 22 → 23 → 24 → 25 → 26 → 27 → 28 → 29 → 30 → 31
→ 32 → 34 → 35 → 39 → 40 → 41 → 42 → 43 → 44 → 45 → 46 → 47 → 48 → 49 → 50 → 51 → 53 → 54 → 55; 33 (owner,
done 2026-09-19). Milestone 52 (virtual GPS-fed berths) was reverted on `main` 2026-09-19 and
lives on the `gps-berths` branch. **That number stays reserved for it** — the 2026-09-20 editor
work took 53 rather than reusing 52, so the branch can come back without a clash.

**Planned next, in current priority order (updated 2026-09-19):**
36 (36a → 36b → 36c → 36d) → 37 → 38 → 13 → _Later/unscheduled_.

**Milestone 33 was the owner's own task** (Blackpool Line map, authored in the editor) — done,
confirmed 2026-09-19; it was the prerequisite for Milestone 36. 36d is likewise the owner's task.

Milestone 13 (operational hardening) was drafted early (right after M12) and never started; it
now sits last in the priority order above rather than where its number would suggest — the
number is a stable label per the note below, not a position. Everything under "Later/unscheduled"
at the end of this file is deliberately unsequenced — pull an item forward only when it's
actually next.

M11 (visual editor MVP) and M12 (editor publishing workflow) were moved ahead of M7–M10:
both only depend on M4 (nationwide observed TD area/berth discovery) and M5 (canonical map
schema/compiler) — already done — not on schedule/TRUST/resolver/playback data, so moving
them up let maps be authored and published through the editor instead of hand-edited JSON plus
the `publish-map` CLI. M9 (the original berth-run resolver) was later removed wholesale by ADR
0002 (2026-09-01); M34 is its planned rebuild, not a continuation.

## Milestone 0 — decisions, subscriptions and fixtures

Deliverables:

- Confirm Network Rail account subscriptions and permitted source files.
- Capture sanitized TD fixtures from several distinct areas, including CA, CB, CC, CT, representative S-Class and an unsupported/unknown message type.
- Confirm the actual Preston TD `area_id` from live messages for Lancaster map bindings only.
- Capture sanitized nationwide TRUST activation/movement and VSTP fixtures.
- Define the exact Lancaster map boundary and initial berth list.
- Estimate daily PostgreSQL and object-archive growth from a representative capture.
- Confirm development-server disk capacity and backup destination.

Done when fixtures exist, nationwide capture is explicit, and no production credential appears in Git.

## Milestone 1 — repository and Docker foundation

- pnpm workspace structure.
- Strict TypeScript configuration.
- API, worker and web hello-world builds.
- PostgreSQL, Redis and S3-compatible archive connectivity.
- Portainer-suitable Compose stack and `.env.example`.
- Archive bucket creation/check command.
- `/health/live` and `/health/ready`.
- Formatter, lint, typecheck, unit-test and build commands.
- CI that runs checks and builds images.

No railway semantics yet.

## Milestone 2 — nationwide raw event store and archive

- Feed connection/session schema.
- Deterministic immutable raw-frame archive adapter.
- Partitioned `feed_frame` and `raw_feed_event` schema.
- Monotonic ingestion sequence.
- Migration runner and automatic future-partition creation.
- Projection checkpoint framework.
- Explicit redelivery/idempotency tests.
- Archive/DB reconciliation command.
- Test database and local archive setup.

Done when a complete frame and every child event can be archived/indexed, read in sequence, redelivered safely and reprocessed.

## Milestone 3 — nationwide TD recorder

- Gzip/frame parsing.
- C-Class, S-Class and generic unsupported-child envelopes.
- Store every child event from every TD area; no Preston/map allow-list.
- Durable archive-plus-database-before-ack boundary.
- Connection/backoff/heartbeat logic behind an interface.
- Fixture replay command that does not require live credentials.
- Connection/session/gap/archive metrics.
- Live feed enablement only after fixture and redelivery tests pass.

Acceptance must prove that messages from multiple areas are retained and an unknown message type is preserved rather than dropped.

## Milestone 4 — nationwide TD projections and history

- CA/CB/CC/CT reducers for every observed area.
- `berth_current_state` and `berth_occupancy` nationwide.
- Mismatch/anomaly recording.
- Generic S-Class event/current-state storage and optional bit transitions.
- Area/berth discovery and history REST endpoints.
- Projector checkpoint/rebuild command.

Acceptance fixtures include normal step, cancel, interpose overwrite, empty source, destination overwrite, duplicate delivery, equal timestamp ordering, month partition boundary and restart/replay.

**Status: implemented.** Migration `0008_td_projection_state.sql`; pure reducers in
`packages/domain/src/td/berthReducer.ts`; orchestrator in `apps/worker/src/td/projector.ts`
(`project-td [--rebuild]` command) with integration tests in `projector.integration.test.ts`
covering every acceptance scenario above; REST endpoints in `apps/api/src/routes/td.ts`. Known
limitation _as of this milestone_: S-Class bit decoding (`td_s_bit_transition`) is created but
left unpopulated — there is no verified S-Class decode spec/fixture yet (see Milestone 0), only
raw storage. **Superseded:** Milestone 36a shipped a verified decode and the table has been
populated by the live projector since 2026-09-19; Milestone 56 backfilled it 14 days further.

## Milestone 5 — canonical map schema and basic Lancaster renderer

- Versioned map schema/validator.
- One hand-authored minimal Lancaster test document.
- Published map tables/compiler.
- SVG renderer with pan/zoom and berth click target.
- REST map definition/state endpoint.
- Lancaster signals render blank.
- Lancaster TD area identifier comes from verified map configuration, not ingestion filtering.

No visual editor yet; prove the canonical model first.

**Status: implemented.** New `packages/map-schema` package (`document.ts`/`validate.ts`/
`compiler.ts`); migration `0009_map_tables.sql` (`map`/`map_version`, DB-enforced no-overlap via
a `btree_gist` exclusion constraint); `publish-map` worker command; REST endpoints in
`apps/api/src/routes/maps.ts`; SVG renderer in `apps/web/src/map/`. The one hand-authored test
document is `packages/map-schema/fixtures/lancaster-minimal.json`. Known limitations: its `PX`
(Preston) and `CL` (Carlisle) berth bindings are **owner-asserted, not yet verified against live
captured TD messages** — confirm before treating them as real bindings (see "Confirm before
hardcoding" in CLAUDE.md and Milestone 0); `/maps/{slug}/state` only serves current live state,
point-in-time playback is Milestone 10; `map_binding_index`/drafts/snapshots are Milestone 6/11/12.
Deployed and live-tested against the owner's Portainer instance the same day (2026-08-05); two
real bugs surfaced there that unit/integration tests hadn't caught: the app Dockerfiles didn't
copy/build the new `@railway/domain`/`@railway/map-schema` workspace deps, and the map page's
`definition` fetch had no retry — a page loaded before `publish-map` ran got stuck on a stale 404
forever even after the map was published (both fixed; the second also surfaced that `apps/web`'s
test setup never ran RTL's cleanup between tests, fixed in `setupTests.ts`).

## Milestone 6 — live WebSocket

- Snapshot plus sequenced delta protocol.
- Redis pub/sub optional adapter.
- Map-specific filtering after nationwide projection.
- Browser gap detection/resync.
- Live/stale banner.
- Reconnect behavior.

Done when nationwide fixture replay updates Lancaster only for its published bindings, without discarding other-area events.

**Status: implemented.** New `packages/protocol` package (`liveWsMessages.ts`) holds the
shared WS wire-format types/zod schemas, matching `docs/API_CONTRACT.md` §2 exactly. New
`map_binding_index` table (migration `0010_map_binding_index.sql`, two partial unique
indexes — one per binding type — plus lookup indexes), populated automatically by
`publish-map` going forward and backfilled once for pre-existing versions by the new
`backfill-map-bindings` command (both share `apps/worker/src/mapBindingIndex.ts`'s
`insertMapBindingIndexRows`). `GET /api/v1/maps/{slug}/live`
(`apps/api/src/routes/liveMap.ts`) sends a snapshot (shared with `/state` via
`apps/api/src/lib/liveState.ts`'s `computeLiveState`) then forwards deltas from a
`LiveDeltaSource`; sends `resync.required` and closes if the map's published version changes
mid-connection. Two delta-source implementations: the default
`pollingDeltaSource.ts` (polls `berth_current_state` joined through `map_binding_index`, no
extra infrastructure) and the optional `redisDeltaSource.ts`
(`LIVE_WS_REDIS_PUBSUB_ENABLED=true`), fed by a new worker daemon-style one-shot command
`project-map-deltas` (`apps/worker/src/mapProjector/`) — a second, independently checkpointed
projector reading `td_berth_event` and publishing to `railway:live:{slug}` on Redis. Web:
`useLiveMapSocket.ts` hook (snapshot+delta application, exponential-backoff reconnect,
sequence-regression detection) and `LiveStatusBanner.tsx`; `useMapData.ts` now sources
berth/signal/quality state from the live socket whenever connected, falling back to the
Milestone 5 REST `/state` poll otherwise (initial connect, drop, reconnect backoff). The
literal "done" acceptance scenario is proven directly in
`apps/api/src/live/pollingDeltaSource.integration.test.ts`: a multi-area scenario shows the
delta stream for a published map emits only its own bound area/berth while an unrelated
area's `berth_current_state` row remains present and untouched in the database. Known
limitation: the Redis pub/sub path's true network round trip isn't exercised in this sandbox
(no Redis server available here, mirroring the existing no-MinIO situation) — proven instead
via a capturing fake publisher (`mapProjector/projector.integration.test.ts`) and a fake
subscriber (`apps/api/src/live/redisDeltaSource.test.ts`) that both use the exact same message
shape; confirm the real round trip against a live Redis before enabling
`LIVE_WS_REDIS_PUBSUB_ENABLED` in any real deployment.

## Milestone 7 — complete schedule/reference and VSTP import

- Archive complete source files before import.
- Daily full schedule importer using streaming parsing.
- Transactional staging/import swap or versioned activation.
- Nationwide VSTP parser/storage.
- Complete TIPLOC/location/SMART/reference import.
- Schedule query endpoint.
- Import status and metrics.

Test STP precedence, natural keys, complete-file checksums and restart/reimport behavior.

**Status: implemented.** Migrations `0012_source_file_import.sql` (tracks every downloaded/
imported file, `unique(source_kind, checksum_sha256)` recognizes a byte-identical reimport),
`0013_schedule_tables.sql` (`schedule`/`schedule_location`, natural key
`(train_uid, schedule_start_date, schedule_end_date, stp_indicator, source)`, plus `unlogged`
staging twins for the full-file swap), `0014_reference_tables.sql` (`location_reference`,
`smart_berth_step` — with a `smart_berth_step_natural_key_idx` added for reimport idempotency,
since SMART has no natural key on the wire — and `import_unhandled_record`, the catch-all
lineage table for record types outside any importer's modeled scope). VSTP is genuinely XML
(`fast-xml-parser`, `packages/feed-parsers/src/vstp/parseVstpFrame.ts`); SCHEDULE/CORPUS/SMART
full extracts are JSON (JSONL for SCHEDULE, single-document for CORPUS/SMART) — all four
fixture sets (`packages/feed-parsers/fixtures/{vstp,schedule,reference}/`) are **constructed
from the publicly documented wire formats, not captured real extracts** (same M0 fixture-gap
caveat as the rest of this milestone; confirm field names against a real capture before
treating them as verified). `apps/worker/src/vstp/projector.ts` upserts `schedule`/
`schedule_location` directly (VSTP is incremental: Create/Overwrite/Update upsert by natural key,
Delete **soft-deletes** the matching row — no staging/swap needed). Delete was originally a hard
`DELETE FROM schedule`; once Milestone 8 added the `train_run.schedule_id` /
`run_schedule_link.schedule_id` foreign keys (both ON DELETE NO ACTION), a Delete for any
schedule a TRUST activation had already linked raised `23503` and left `project-vstp` wedged on
that one event (production, stuck from 2026-08-16 until fixed 2026-08-31). `schedule` is a
rebuildable projection but one others FK into, so migration `0021_schedule_withdrawn_at.sql` adds
`schedule.withdrawn_at`: `applyDelete` stamps it instead of deleting, the row and its inbound
references survive for lineage/history, and every reader that selects a schedule _as a match
candidate_ (`resolveScheduleForTrainUid` in the TRUST projector, `GET /api/v1/schedule/{trainUid}`)
filters `withdrawn_at is null`. A later Create/Overwrite/Update for the same natural key clears
`withdrawn_at`. `--rebuild`'s `clearProjectionRows` nulls the FK references before its hard delete
(it reprocesses from sequence 0, and the TRUST deferred-relink pass re-establishes them). `apps/worker/src/schedule/
scheduleImporter.ts` implements the staging-table + single-swap-transaction pattern per
`docs/DATA_MODEL.md`: chunked staging-table inserts, then one final transaction that replaces
every `source='SCHEDULE'` row and flips `source_file_import.is_active` — "readers never see a
half-imported file." A missing header or trailer record is treated as a truncated file and
fails the whole import rather than partially applying it. `corpusImporter.ts`/
`smartImporter.ts` are simpler (smaller datasets): upsert-by-natural-key in place, no staging.
`packages/domain/src/schedule/resolveStpPrecedence.ts` implements `C` > `O` > `N` > `P`
precedence with an explicit `ambiguous` outcome for same-precedence ties (CLAUDE.md rule 7:
never hide ambiguity) — exposed via the new `GET /api/v1/schedule/{trainUid}?date=` route
(`apps/api/src/routes/schedule.ts`, documented in `docs/API_CONTRACT.md`). The shared
TD/VSTP/TRUST broker connection and archive-before-ack recorder were generalized in this
milestone (`apps/worker/src/shared/`) so TRUST (Milestone 8) doesn't need a third copy.
Download commands (`download-schedule`/`download-corpus`/`download-smart`) exist but are
gated behind `SCHEDULE_DOWNLOAD_ENABLED` and require `NR_USERNAME`/`NR_PASSWORD` — CORPUS/SMART
confirmed correct against the real NR file service 2026-08-10 (SCHEDULE's URL was wrong at
first — `SupportingFileAuthenticate` 404s for it; the real CIF full extract lives at
`CifFileAuthenticate` with an extra `day=toc-full` param, fixed same day). `ingest-vstp`/
`project-vstp` are similarly gated behind `VSTP_LIVE_ENABLED`. Known limitation:
`location_reference` upserts never remove a TIPLOC absent from a newer CORPUS extract (an
intentional "upsert in place, no delete-and-swap" design choice for this smaller dataset, not
an oversight).

2026-08-13: these three downloads were manual-only (a console command run by hand) until real
usage made clear that was a gap — reference data was silently going stale unless someone
remembered to run it. `refresh-reference-data` (`apps/worker/src/commands/
refreshReferenceData.ts`) now runs all three back to back, each independently of the others'
outcome so one bad fetch doesn't block the rest, and `schedule-reference-refresh`
(`apps/worker/src/commands/scheduleReferenceRefresh.ts`) is a new long-running worker role that
calls it once a day at `REFERENCE_DATA_REFRESH_TIME` (Europe/London wall clock, default
`01:00`) — wired up as the always-running `reference-data-refresh` service in
`deploy/docker-compose.portainer.yml`, idling unless `SCHEDULE_DOWNLOAD_ENABLED=true` (same
pattern as `ingest-td`/`ingest-vstp`/`ingest-trust`). The daily-time calculation
(`msUntilNextLondonTime`) uses the same `Intl.DateTimeFormat`-based Europe/London wall-clock
technique as `packages/domain/src/trust/serviceDate.ts`'s traffic-day boundary rather than fixed
UTC math, so the refresh stays pinned to local clock time across the BST/GMT transition — it can
land up to an hour early/late specifically on the one or two days a year the clocks actually
change (documented limitation in the function's own doc comment), which is immaterial for a
once-daily, non-safety-critical reference-data job. A failed night is logged, not thrown, so one
bad run doesn't crash-loop the container or cost the next day's attempt.

## Milestone 8 — nationwide TRUST runs and activation linkage `[implemented 2026-08-06, then superseded 2026-09-01]`

Original design and full build: a dedicated `train_run`/`train_run_event`/`run_schedule_link`
schema, a pure effects-based run reducer (mirroring `td/berthReducer.ts`), exact
activation-to-schedule resolution with a deferred-relink pass, and
`GET /api/v1/runs/{runId}`/`GET /api/v1/runs/{runId}/schedule`. Shipped and verified, then
**entirely dropped by migration 0025** (ADR 0002 / Milestone 15's "Scope expanded" step) in
favour of mirroring garner's own `trust_*` tables: `trust_activation.cif_schedule_id` is now the
activation↔schedule link (CLAUDE.md rule 6), `ingest-trust`/`project-trust` and the `runs`
routes were retired outright, and RLM no longer ingests TRUST directly from Network Rail's STOMP
broker at all — it's one of the five feeds now sourced already-normalized from garner (CLAUDE.md
rule 1's exception; only TD is still ingested raw by RLM itself). `packages/domain/src/trust/
serviceDate.ts` (UK traffic-day calculation) is the one piece of code left behind, now unused.
See ADR 0002 for the full rationale and Milestone 15 for the migration detail.

## Milestone 9 — berth-to-run resolver and popup `[implemented 2026-08-09 through 2026-08-31, then removed 2026-09-01]`

Fully built, iterated on through several real production incidents, then **entirely removed** by
ADR 0002 (2026-09-01) — `berth_run_resolution`, `project-resolver`, `resolveBerthRun.ts`, and the
`run.resolution`/`currentRun` API surface are all gone. CLAUDE.md rules 5 and 7 are held in
abeyance until Milestone 34 rebuilds this on garner's data instead. What's kept here is only the
design knowledge worth not re-learning:

- **Evidence model**: exact `signalling_id` + service-date match (never a superseded identity) as
  the only candidate filter, then a _weighted_ score from schedule-link, temporal plausibility,
  live TRUST movement-report correlation, continuity from a preceding resolved berth, and
  SMART/STANOX correlation — an exact tie at the top score is always `ambiguous`, never an
  arbitrary pick (CLAUDE.md rule 5). Two evidence types were added live in response to real
  production ties the original five couldn't break (continuity, then movement-report
  correlation) — the lesson being that a fixed evidence set found real gaps only under live
  traffic, not in fixtures.
- **Enrich candidates at read time, not at write time** — storing human-readable identity
  (headcode/UID) on every stored candidate went stale; a real user complaint about "useless"
  bare UUIDs in the ambiguous-candidate popup was fixed by joining fresh at request time instead.
- **Version-bump freshness is a real operational hazard.** A `RESOLVER_VERSION` bump replays
  history oldest-first by default, which once turned a routine deploy into a multi-hour incident
  (the live map's "today" state stayed stuck behind a multi-day backlog drain). The fix that
  worked: a bounded live-freshness window plus jumping a freshly-bumped checkpoint straight to
  "now minus the window" instead of starting at zero, with a separate `--backfill` path for
  older history. A rebuild should design this in from the start, not add it after the same
  incident recurs.
- **Two independent projector loops writing the same table need an explicit lock, immediately.**
  Concurrent `project-td`/`project-resolver` batches taking `berth_occupancy` row locks in
  different orders caused a real Postgres deadlock; a second incident showed the fix itself (a
  lock held too early, across an unrelated read) could stall the _other_ loop for 16+ seconds.
  Scope any such lock to the narrowest possible write window from day one.
- The full incident-by-incident history (locking, checkpoint-ordering, evidence-weight tuning,
  popup polish) is preserved in git history on this file if it's ever needed — not restated here.

See ADR 0002 for the removal rationale and Milestone 34 for the rebuild plan.

## Milestone 10 — snapshots and playback `[done — 2026-09-03]`

- Periodic map snapshots.
- Point-in-time state reconstruction.
- Compact map playback event endpoint.
- Seek, pause, steps, speeds and return-to-live UI.
- Map-version selection by effective time.
- Data-gap warnings.

Acceptance: repeated requests for the same time/version produce the same state and source sequence.

**Status: implemented.**

- Migration `0027_map_state_snapshot.sql`: `map_state_snapshot` (`map_version_id`,
  `projection_version`, `snapshot_time`, `last_event_sequence`, `state` jsonb, `checksum`).
- `berthChangesForEvent` moved from `apps/worker/src/mapProjector/deltaBuilder.ts` to
  `@railway/domain` (`td/berthChanges.ts`), re-exported for existing worker imports, so the
  API's `/events` endpoint derives the same CA/CB/CC → berth-change semantics.
- `@railway/database` gains `reconstructMapStateAt` — the deterministic `berth_occupancy`
  interval reconstruction (half-open `[entered_at, left_at)`), dependency-free so both apps use
  it. `apps/api/src/lib/reconstructState.ts` wraps it with `feedGapWarnings`
  (`apps/api/src/lib/feedGaps.ts`, also wired into live `computeLiveState`'s `quality.gaps`).
- `GET /api/v1/maps/{slug}/state?at=`: past `at` → `mode: "historical"` reconstruction using the
  version **effective at `at`**; future `at` → 400. `GET /api/v1/maps/{slug}/events?from&to&after
&limit`: compact, element-resolved, sequence-ordered, cursor-paginated deltas — the same wire
  shape as live WS `berth.updated`/`berth.cleared`.
- Worker `snapshot-maps` (one-shot) / `snapshot-maps-daemon` (role, `SNAPSHOT_INTERVAL_MS`
  default 5 min) — `apps/worker/src/mapProjector/snapshotMaps.ts` writes one snapshot per
  effective map version via the same `reconstructMapStateAt`; a snapshot's `state` +
  `last_event_sequence` provably equal a fresh reconstruction at its `snapshot_time`.
- Web `apps/web/src/map/usePlayback.ts` + `PlaybackControls.tsx` + `MapView.tsx` mode toggle:
  date/time picker + Jump, play/pause, step ±10s/±1m/±10m, speeds 0.25/0.5/1/2/5/10×, a
  persistent "Historical playback" badge, Return to live, and feed-gap warnings.
- Tests: `berthChanges` unit; `usePlayback` + `PlaybackControls` web unit; `maps.test.ts`
  historical/`events` unit; `playback.integration.test.ts` (determinism, version-by-effective-
  time, gap warnings, `/events` order + cursor); `snapshotMaps.integration.test.ts`
  (snapshot == reconstruction, idempotent). typecheck / lint / 330 unit tests green.
- Deploy: run migration `0027`; add the `snapshot-maps` service (compose). No behavioural
  change to live-path services.
- Known limitations: `datetime-local` input renders in the browser's local zone (self-hosted
  browsers run Europe/London, matching); the playback clock uses a 200 ms `setInterval` so it
  throttles in a backgrounded tab; snapshot pruning is deferred to Milestone 13.

## Milestone 11 — visual editor MVP

- Konva canvas.
- Grid/pan/zoom/select/move.
- Track, berth, signal, platform and label tools.
- Property panel and bindings to any observed nationwide TD area/berth.
- Undo/redo command model.
- Layers and duplicate/copy/paste.
- Draft autosave and JSON import/export.
- Validation panel.

Editor uses the same schema and reducers as the public renderer.

**Status: implemented.** `apps/web/src/editor/`: `commands.ts` (pure command model —
`addElement`/`deleteElements`/`moveElements`/`resizeElement`/`setProperty`/`setBinding`/
`connectTopology`/`disconnectTopology`/`reorderLayer`/`setLayerProperty`, each producing its
own exact inverse, mirroring `packages/domain/src/td/berthReducer.ts`'s pure-effect style),
`EditorState.tsx` (`useReducer` + Context: document/selection/undo-redo history/tool mode/
viewport), `EditorCanvas.tsx` (Konva Stage/Layer/Transformer — grid, pan, wheel-zoom,
snap-to-grid placement for all six element types, click/shift-click selection, drag-to-move,
berth resize), `ToolPalette.tsx`, `PropertyPanel.tsx` (+ `useBindingAutocomplete.ts` against
the existing nationwide `/api/v1/td/areas` endpoints), `LayersPanel.tsx`,
`ValidationPanel.tsx`, `Toolbar.tsx` (undo/redo/copy/cut/paste/duplicate + JSON import/export,
with keyboard shortcuts). A minimal hand-rolled `useRoute()` router (`/` public map vs.
`/editor`) replaces the previous single-page `App.tsx`. Known limitations (deliberately scoped
out, see the implementation plan's own scope-decision note): align/distribute, 45°-constrained/
magnetic track drawing, grouping/templates, a keyboard-shortcut help overlay, a locked
reference-image layer, and multi-point polyline drawing beyond a default two-point segment.

## Milestone 12 — editor test and publishing workflow

- Simulated/live/historical test modes.
- Nationwide binding diagnostics and observed-berth autocomplete.
- Draft revisions and optimistic locking.
- Validation gates.
- Immutable publish with effective date.
- Compiled runtime bundle and binding index.
- Version diff/review.

Done when Lancaster can be created, edited and published with no frontend source edit.

**Status: implemented and verified end-to-end in a real browser** (2026-08-06). New workspace
package `packages/map-publish` (extracted from the Milestone 5 `publish-map` CLI's inline
transaction body — `publishMapVersion`/`insertMapBindingIndexRows`) is now the single shared
publish implementation both the CLI and the editor's `POST /api/v1/editor/maps/{slug}/publish`
route call. Migration `0011_map_draft.sql`: `map_draft` (one draft per slug, seeded from the
currently published version's canonical document on first access, or a blank scaffold if none
exists yet) and `map_draft_revision` (immutable per-save snapshots, `docs/PROJECT_SPEC.md` §9's
90-day retention requirement — automatic pruning is deferred to Milestone 13). New
`apps/api/src/routes/editor/` (registered only when `EDITOR_ENABLED=true` — routes don't exist
at all when false, matching `docs/ARCHITECTURE.md` §12): `drafts.ts` (`GET`/`PUT .../draft`
with `expectedRevision` optimistic locking → `409` with the current revision on conflict,
`GET .../revisions`), `validate.ts` (three-tier validation — blocking/warning/info — via
`apps/api/src/editor/validateWithContext.ts`, which adds the two DB-dependent checks
`packages/map-schema/src/validate.ts`'s own docstring named as out of scope for that pure
package: adjacent-map-slug existence and "ever observed in nationwide data" binding warnings),
`publish.ts` (re-checks the optimistic lock under a row lock, re-validates server-side, then
calls `publishMapVersion` — publication-blocking is enforced by the server, not only the
editor UI), `diff.ts` (structural element/binding/layer diff, defaulting to "current draft vs.
currently published version"), `bindingDiagnostics.ts`, `state.ts` (live test-mode state
compiled from the draft's own bindings on the fly, since a draft has no `map_version_id`/
`map_binding_index` row yet; historical is explicitly deferred to Milestone 10, 501-stubbed the
same way `routes/maps.ts`'s `/state` already is). Web: `useDraftSync.ts` (debounced autosave,
surfaces a `409` as a distinct "someone/something changed this draft" state rather than
silently overwriting), `TestModePanel.tsx` (simulated mode reuses the exact
`applyCA`/`applyCB`/`applyCC` pure functions from `packages/domain` per
`docs/MAP_EDITOR_SPEC.md` §10's "the preview must use the same reducers... as the public
application"; live mode polls the new state endpoint), `ReviewPanel.tsx` (diff view,
effective-date picker, publish button surfacing conflict/validation-failure/success states).
Verified manually end-to-end in a real browser (Vite dev server + API with
`EDITOR_ENABLED=true`): the editor seeded its draft from the real published
`packages/map-schema/fixtures/lancaster-minimal.json` content (4 layers, 5 berths), Validate
correctly surfaced 5 "never observed" warnings with zero blocking errors, Review's diff showed
zero changes against the just-seeded draft, and Publish created a new immutable `map_version`
(confirmed via `GET /api/v1/maps/lancaster/definition` returning the new version) that the
public `/` route immediately rendered. Known limitation: this session's browser pane couldn't
composite screenshots/pixel-coordinate clicks, so the Konva canvas's own pointer interactions
(placing an element by clicking, dragging to move, corner-resize) were proven only via the 53
integration + 136 unit tests (including a Konva-in-jsdom smoke-mount test via
`vitest-canvas-mock`), not visually in a live browser — re-verify those specific gestures
visually before treating the canvas UX itself as polished.

## Milestone 13 — operational hardening `[planned — sequenced last, see Execution order]`

Drafted early (right after M12) and never started. "Private editor/diagnostic access" below is
superseded by Milestone 29's login — this milestone's remaining scope is everything else in the
list. Rate limiting/security headers here can share groundwork with Milestone 29's login-endpoint
rate limiting rather than being built twice.

- Public status page.
- Feed/archive/database/projection metrics and alerts.
- Rate limiting and security headers.
- ~~Private editor/diagnostic access~~ — done via Milestone 29 instead.
- PostgreSQL and object-archive backups.
- Documented restore and raw-event reprocessing test.
- Log rotation and storage monitoring.
- Multi-day soak test using captured nationwide feed volume.
- Non-safety-critical notices and licence attribution.

## Milestone 14 — public renderer visual polish and theming

Owner reviewed reference examples (2026-08-05) of two quite different professional signalling-panel
aesthetics — a modern flat/dark control-room look and a retro monochrome CRT mimic-panel look —
and asked to pencil this in as a future milestone rather than pick a direction yet.

**Direction chosen 2026-09-07 — see `docs/adr/0004-map-track-platform-standardisation.md`.**
Modern flat/dark panel. Reference maps (OpenTrainTimes, Traksy) inspected once with owner
permission under CLAUDE.md rule 14. The ADR's open-question answers:

- Track: continuous polyline per running line, `stroke-linejoin: round`, **no junction dots**;
  1:2 diagonal slope; row pitch 30; points/switches as short blade stubs (later).
- Platforms: filled rect, Traksy orange `#FFA500` via `--map-platform-fill`, number in a white
  bordered box; new `station` element carrying a CRS.
- Berth colour semantics beyond occupied/vacant: still deferred (no change this phase).
- Berth boxes only-when-occupied: behind a per-viewer toggle, default on.

Split into an active phase (14a) and a later phase (14b).

### Milestone 14a — track/berth/platform standardisation `[done — 2026-09-07]`

Implemented in one pass; `pnpm run build:libs`, `pnpm -r typecheck`, `pnpm run lint`,
`prettier --check` and the map-schema + web `map`/`editor` vitest suites (117 tests, 8 new)
all green. No DB migration. Delivered:

- `packages/map-schema/src/style.ts` (`MAP_STYLE`, `MAP_CSS_TOKENS`) and
  `packages/map-schema/src/geometry.ts` (`berthRenderRect`, `pointOnPathAtX`), both exported
  from `index.ts` and unit-tested (`geometry.test.ts`, 10 tests).
- `document.ts`: `StationElementSchema` added to the union (`crs` optional, 3-upper regex;
  `name` required); `berth` gained optional `stationId` + `crs`; `platform` gained optional
  `trackElementId` + `stationId`. `schemaVersion` stays 1.
- `compiler.ts`: `weldTrackPaths` merges topology-joined coincident `trackPath` segments into
  one polyline before indexing, re-pointing `trackElementId` back-references; wired into
  `compileMapDocument`. Covered by 5 new `compiler.test.ts` cases (merge, remap, no-merge on a
  bare crossing, no-merge across different lines, full-pipeline).
- `MapRenderer.tsx`: berth `<rect>`/`<text>` positioned via `berthRenderRect`; track polyline
  `strokeLinejoin="round"` + `shapeRendering="geometricPrecision"` + `MAP_STYLE` width/colour;
  new `renderPlatform` (orange `var(--map-platform-fill, #ffa500)` bar + white number box);
  `station` text; `showEmptyBerths` prop (default true) hides vacant boxes when false. 4 new
  `MapRenderer.test.tsx` cases.
- `MapView.tsx`: "Show empty berths" checkbox, `localStorage`-persisted (try/catch), passed to
  both the live and playback renderers.
- `EditorCanvas.tsx`: same `berthRenderRect` centring (visual `yOffset`, group stays at
  authored x/y so drag/resize math is untouched); orange platform bar + number; `station`
  render; `station` tool default element + layer hint.
- `EditorState.tsx` / `ToolPalette.tsx`: `station` tool mode. `PropertyPanel.tsx`: `station`
  block (name/CRS/TIPLOC/x/y/font), `berth` gained a Station `<select>` + CRS field.
- `styles.css`: `--map-platform-*` / `--map-station-label` tokens on `:root`;
  `.map-page__toggle`.
- `docs/MAP_EDITOR_SPEC.md` §3: `station`, the new `berth`/`platform` fields, and a Style
  profile subsection.

**Files changed (for reference)**

- `packages/map-schema/src/style.ts` _(new)_ — the D4 style-profile constants (row pitch,
  diagonal slope, stroke widths, berth/platform dimensions, weld tolerance, colour tokens),
  exported from `index.ts`.
- `packages/map-schema/src/geometry.ts` _(new)_ — `berthRenderRect(berth, elementsById)` (D1)
  and `pointOnPathAtX(points, x)`; unit-tested in `geometry.test.ts`.
- `packages/map-schema/src/document.ts` — add `StationElementSchema` (`crs`, `name`, `tiploc?`,
  `x`, `y`) to `MapElementSchema`; add optional `stationId` and `crs` to `BerthElementSchema`.
  `schemaVersion` stays 1 (additive/optional).
- `packages/map-schema/src/compiler.ts` — D2 interim weld of coincident + topology-joined
  `trackPath` elements into single polylines; include `station` in `computeBoundingBox`.
- `packages/map-schema/src/compiler.test.ts`, `validate.test.ts`, `document.test.ts`,
  `lancasterFixture.test.ts` — cover the weld, the new element, the new berth fields.
- `apps/web/src/map/MapRenderer.tsx` — consume `berthRenderRect` for berth `<rect>`/`<text>`;
  `strokeLinejoin="round"` + `shapeRendering="geometricPrecision"` on track polylines; render
  `station`; upgraded `platform` (bound rect offset from track, `--map-platform-fill`, number
  box); read the "show empty berths" toggle.
- `apps/web/src/map/MapRenderer.test.tsx` — berth centred on bound track; platform number
  rendered; station name rendered; empty-berth toggle hides vacant boxes.
- `apps/web/src/map/MapView.tsx` (or the map chrome component) — the "show empty berths"
  toggle control + `localStorage` persistence (try/catch).
- `apps/web/src/app.css` (or the map stylesheet) — `--map-platform-fill: #ffa500` and the
  other colour tokens, defined on `:root` with the existing dark palette.
- `apps/web/src/editor/EditorCanvas.tsx` — same `berthRenderRect` for the berth node so the
  canvas matches the renderer (rule 13); draw `station`; upgraded `platform`.
- `apps/web/src/editor/ToolPalette.tsx`, `EditorState.tsx`/`commands.ts` — a Station tool
  (`addElement` already generic; add the default `station` shape).
- `apps/web/src/editor/PropertyPanel.tsx` — `crs` field on `station`; `stationId` (+ optional
  `crs`) on `berth`.
- `docs/MAP_EDITOR_SPEC.md` §3 — document the `station` element, the new `berth` fields and the
  D4 style profile.
- A visual-regression fixture per new/changed symbol in both renderers (MAP_EDITOR_SPEC §12).

**Acceptance criteria**

1. A berth bound via `trackElementId` renders vertically centred on that track in both the
   public renderer and the editor canvas; an unbound berth is unchanged. No map republish
   needed for the current Lancaster map.
2. Zooming the public map to maximum shows no gap where a diagonal `trackPath` meets a
   horizontal one, for tracks that are topology-joined. `compileMapDocument` welds those into a
   single polyline; a compiler test asserts the merged `points` and that non-joined visual
   crossings are left untouched.
3. `platform` elements render as an orange (`#FFA500`, via `--map-platform-fill`) filled bar
   offset from the bound track, with `number` in a white bordered box. Changing the token
   restyles every platform with no component edit.
4. A `station` element renders its `name`; `crs` round-trips through schema validation,
   compile, publish and the editor property panel. `berth.stationId` / `berth.crs` likewise.
   No deduction or API behaviour changes (D7 stays deferred).
5. "Show empty berths" toggle: on = today's behaviour; off = only occupied berths draw a box;
   choice persists across reloads; editor always shows outlines.
6. Style constants (row pitch 30, slope 1:2, berth height 20, weld tolerance 6, …) live only in
   `packages/map-schema/src/style.ts` and are imported by compiler, renderer and editor — no
   duplicated literals.
7. `pnpm -r lint typecheck test` green; `pnpm --filter @railway/database migrate` unaffected
   (no DB migration in 14a); `MAP_EDITOR_SPEC.md` updated in this change.

### Milestone 14b — structural track model and correlation `[merged into Milestone 38]`

Superseded by Milestone 38 ("editor structural track model & visual overhaul") near the end of
this file, which carries this milestone's full scope forward — including **D5's structural
"berth = span on a track" model**, deferred alongside D3/Route A per ADR 0004 — plus line-name
labels, the tunnels/viaducts/neutral-sections/boundary annotation family, arrow ticks,
points/switch glyphs, and "set route" highlighting. The one piece _not_ in M38, because it has
its own milestone instead: **D7 station-berth schedule deduction** is Milestone 35.

### Milestone 14c — editor authoring: track snapping, multi-vertex platforms, platform numbers, signal modes `[done — 2026-09-08]`

See `docs/adr/0005-editor-track-platform-signal-authoring.md`. Closes the editor-authoring gap
14a left (ADR 0004 D3 correction). No DB migration; `schemaVersion` stays 1. `build:libs`,
`pnpm -r typecheck`, `pnpm run lint`, `prettier --check` and `vite build` all green; the
map-schema + web `map`/`editor` vitest suites pass at 132 (15 new: geometrySnap ×9, document
×2, MapRenderer ×3, EditorCanvas ×1) and `apps/api` at 25.

Delivered: `packages/map-schema/src/document.ts` (`platformNumber` element, optional
`signal.renderMode`, `platform.number` marked deprecated) + `index.ts` export;
`apps/web/src/editor/geometrySnap.ts` (+ `.test.ts`, 9 tests — `SNAP_ANGLES_DEG`,
`snapSegmentAngle`, `weldToEndpoint`); `EditorCanvas.tsx` (E1 endpoint angle-snap + weld +
shared synthetic `topologyEdgeId` in `handlePointDragEnd`; E2 `handleInsertVertex` /
`handleRemoveVertex` on segment/handle double-click; `platformNumber` render + tool + layer
hint; signal `offset` branch); `EditorState.tsx` / `ToolPalette.tsx` (`platformNumber` tool);
`PropertyPanel.tsx` (`platformNumber` block; signal "Offset style" checkbox; `platform.number`
field removed); `MapRenderer.tsx` (shared `numberBox`, `renderPlatformNumber`, `renderSignal`
with `offset`); `apps/api/src/editor/draftStore.ts` (5-layer blank scaffold); `styles.css`
(`.field--checkbox`); `docs/MAP_EDITOR_SPEC.md` §3/§7.

**Revision (2026-09-08, follow-up):** `platform` with 3+ points is now a **filled polygon**
(vertices vary its width; new-platform default is a rectangle) in both renderers; a legacy
2-point platform stays a bar. `platform.number` is **no longer rendered at all** (was "still
drawn for old maps") — only standalone `platformNumber` elements draw a number, in the same
white-box style. Vertex insertion handles a polygon's closing edge; removal keeps a polygon
≥ 3 points. Consequence: a pre-0005 map using `platform.number` shows no number until
re-authored (Lancaster needs re-authoring for filled platforms regardless).

**Revision 2 (2026-09-08, follow-up):** track angle-snap is now **unconditional** (nearest of
`{0°,±1:2,±1:1,90°}`, no 6° window — it wasn't firing often enough to feel real) and the
snapped endpoint quantises its distance along the ray rather than grid-snapping x/y; platform
corners + platform/number placement snap to **half the grid step**. `apps/web/src/editor/apiJson.ts`
(`readApiJson`, + test) turns the `Unexpected token '<'` publish failure — the `/api` request
falling through to `index.html` — into a message naming the cause (`ReviewPanel.tsx`,
`EditorApp.tsx` now use it).

**Revision 3 (2026-09-10):** editor ↔ live-map parity. The editor canvas now **fits the view to
the document's bounding box on first load** (like `MapRenderer.tsx` does from
`bundle.boundingBox`) instead of opening at (0,0)/scale-1 — that alone was making the same map
look "in a different place / a different size" between the two. Text placement is reconciled via
`anchoredText()` in `EditorCanvas.tsx` (+ test): Konva anchors a `Text` at its top-left, SVG at
the alphabetic baseline with `text-anchor`, so station/label text was drawn left-aligned from
`x` in the editor vs centred on `x` in the live map — the helper offsets by ~0.8·fontSize
vertically and a fixed box width for centre/right. Boundary dot matched to the public r=4 grey
glyph; inline signal label matched to `x+10, baseline y+4`. (Also note: the **live map always
shows the last _published_ version** — a draft edited after publishing looks different until
re-published.)

Known limitations: E1 weld uses a synthetic `topologyEdgeId` (no real `topology` node/edge — a
14b concern); vertex removal is double-click only (no Delete-key selection); `platformNumber` is
not auto-linked to a platform on placement; the `offset` signal stem is always vertical; a
platform authored under the pre-0005 "thick centreline" model renders oddly as a filled polygon
until redrawn.

**Original plan (for reference):**

**E1 — track tool angle-snap + endpoint weld**

- Files: `apps/web/src/editor/EditorCanvas.tsx` (draw + endpoint-drag snap to
  `{0°, ±1:2, ±1:1, 90°}` within threshold, Alt to bypass; endpoint within
  `MAP_STYLE.weldTolerance` of another track endpoint snaps onto it and adds a `topology`
  node/edge if missing), a pure `apps/web/src/editor/geometrySnap.ts` (+ `.test.ts`) for the
  angle/weld math.
- Acceptance: a dragged track endpoint released near 26–27° lands exactly on 1:2 and near
  43–47° on 1:1; an endpoint released within 6 units of another track's end coincides with it
  and the published bundle then welds the two (ADR 0004 D2); Alt-drag leaves a free angle.

**E2 — multi-vertex polylines + vertex add/remove**

- Files: `EditorCanvas.tsx` (double-click a selected track/platform segment inserts a
  grid/angle-snapped vertex; a selected vertex handle + Delete/Backspace or right-click removes
  it, blocked below 2 points), reuses the existing `setProperty "points"` command.
- Acceptance: a platform can be given ≥ 4 corners (L-shape) and a corner removed; undo/redo is
  one step per add/remove; a 2-point element refuses vertex removal.

**E3 — independent `platformNumber` element + Platforms layer**

- Files: `packages/map-schema/src/document.ts` (`PlatformNumberElementSchema` → union;
  `platform.number` marked deprecated in a doc comment, still parsed/rendered),
  `index.ts` (type export), `compiler.ts` bounding box (covered by the generic x/y branch),
  `MapRenderer.tsx` (`platformNumber` render = the existing white-box glyph, standalone),
  `EditorCanvas.tsx` + `ToolPalette.tsx` + `EditorState.tsx` (`platformNumber` tool),
  `PropertyPanel.tsx` (`platformNumber` block: text/x/y/platformId; drop `platform.number`
  field), `apps/api/src/editor/draftStore.ts` (blank scaffold → Track/Platforms/Berths/
  Signals/Labels layers), `EditorCanvas.tsx` `defaultLayerIdForTool` + on-demand "Platforms"
  layer creation, default `zIndex` nudge so numbers paint above bars.
- Tests: `document.test.ts` (parse `platformNumber`, `platform.number` still valid),
  `MapRenderer.test.tsx` (standalone number renders; legacy `platform.number` still renders).
- Acceptance: a number is placed and moved independently of its platform; both sit on the
  Platforms layer with the number above the bar; a pre-ADR-0005 map with `platform.number`
  still shows its numbers.

**E4 — signal render mode `inline` | `offset`**

- Files: `document.ts` (`signal.renderMode` enum, default `inline`), `index.ts`,
  `MapRenderer.tsx` + `EditorCanvas.tsx` (shared `offset` branch: stem `MAP_STYLE.signal.offset`
  long off the track, filled aspect-colour head with a thin dark outline, label centred below;
  side from `orientation`), `PropertyPanel.tsx` (checkbox flipping `renderMode`).
- Look at OpenTrainTimes for inspiration (`.stem` / `.aspect` / `.sig_id`, left/right `g.sig`
  groups) — deliberately not identical (shorter stem, solid head, keep blank/on/off colours).
- Acceptance: toggling the checkbox switches a signal between the current on-track circle and a
  stem+offset-head form in both the canvas and the public renderer; aspect logic unchanged
  (blank/on/off only, no calculation — CLAUDE.md rule 9).

Deferred out of 14c: applying angle-snap retroactively to existing tracks; a dedicated
platform-shape template; auto-linking `platformNumber.platformId` on placement.

## Milestone 15 — live-path hardening and garner integration

Prompted by a run of production incidents (2026-08-31 → 09-01: RESOLVER_VERSION-bump grind,
project-vstp FK wedge, unbounded retry-pass and `/td/areas` scans, orphaned-connection scan
storms, repeated "data may be stale" banners). Root causes were architectural placement, not
domain logic — see `docs/adr/0002-garner-integration-and-live-path.md` for the full analysis and
the openrail (garner) comparison that informed it. Seven steps, tackled as one push; status per
step below.

**Step 1+2 — daemonise the live path. `[done — commit bc2f98b]`**
The `projector-td`/`map-deltas`/`projector-resolver` Portainer services ran
`while true; do node dist/index.js <cmd>; sleep 1; done` — a full Node cold start every cycle was
the dominant end-to-end latency, and td vs map-deltas were two unsynchronised loops that could
drift and stack their waits. New long-lived roles (`apps/worker/src/commands/projectTdDaemon.ts`,
`projectResolverDaemon.ts`, on the shared `apps/worker/src/shared/daemonLoop.ts` harness):
`project-td-daemon` runs `runProjectTd` then `runProjectMapDeltas` back-to-back on a 250ms tick in
one warm process; `project-resolver-daemon` runs the resolver live loop on a 500ms tick.
`--rebuild`/`--backfill` stay as the one-shot commands. The truly synchronous-with-ingest write
(garner-style, state updated in the recorder's ack transaction) was deliberately _not_ attempted —
higher risk against the ack-critical path, and daemonising already removes the dominant latency.
Follow-up if the daemon tick still isn't tight enough: move `berth_current_state` +
delta-publish into the `ingest-td` recorder transaction, keeping `td_berth_event`/`berth_occupancy`
history projection async.

**Step 3 — drop denormalised `berth_occupancy` resolution columns. `[done — commit c90bdc9]`**
Migration 0022 dropped `resolved_run_id`/`resolution_status`. project-resolver no longer writes
`berth_occupancy` at all (only `berth_run_resolution`), so the cross-projector row-order deadlock
condition is gone and `BERTH_OCCUPANCY_WRITE_LOCK_KEY` was removed from both projectors (it was
the lock-contention source behind the stale-data throttling). `apps/api/src/routes/td.ts` history
endpoints left-join `berth_run_resolution` — `resolution_status` is now nullable (null = "no
resolution recorded yet", distinct from an attempted-and-`unmatched`).

**Step 4 — retention. `[partial — prune tool done; weekly partitions + berth_run_resolution
partitioning deferred]`**
Done: `prune-partitions --before <YYYY-MM-DD> [--dry-run]` command drops whole existing (monthly)
partitions older than the cutoff in FK-safe order, dry-run by default. `TD_RAW_RETENTION_DAYS`
config knob documents the intended policy. **Deferred (own careful pass — DB is 137 GB, four
incidents in 24h):** (a) switching new partitions from monthly to **weekly** so pruning can
operate at sub-month granularity — `packages/database/src/partitions.ts` +
`ensurePartitions.ts` + tests, applies only to future data; (b) making `berth_run_resolution`
(23 GB, unpartitioned, 28.7M rows) prunable by partitioning it on `occupancy_entered_at` so old
months drop alongside the TD data — a create-partitioned-copy + swap migration.
Acceptance for both: existing history untouched, a dry-run reports exactly what a real run would
drop, and `ensure-partitions` keeps a safe lead of future weekly partitions.

**Step 5 — resolver scope + storage. `[partial — mapped-area scoping done; candidate-JSON
trimming / lazy resolution deferred]`**
Done: the eager forward scan is scoped to occupancies in areas a published map actually binds
(join `map_binding_index`) plus the existing recent-window bound — nationwide history for
unmapped areas is resolved on demand via `--backfill`, not eagerly forever. This caps
`berth_run_resolution` growth. **Deferred:** trimming the stored `candidates` JSON (drop the
per-candidate `reasons` strings; recompute for the popup) and/or moving to fully lazy
(resolve-on-view + cache) resolution — both change the resolver's trigger model and want their
own pass. Acceptance: `berth_run_resolution` per-row size roughly halves, or the table only holds
rows for occupancies someone has actually looked at.

**Step 6 — bounded queries. `[done — commits 900768b, 884e24a, c90bdc9]`**
Movement-correlation query bounded on the `train_run_event` partition key; retry-pass query
bounded to recently-decided resolutions and reversed to `desc` so `LIMIT` fills instantly;
`/td/areas` reads the new `td_area_summary` rollup (migration 0023, maintained incrementally by
project-td) instead of a full `group by` scan of `raw_feed_event`. Standing rule going forward:
every projector/bridge query carries an explicit bounded range or reads a rollup — never an
unbounded scan of a table that grows without limit.

**Step 2 (new) — garner bridge: source TRUST / VSTP / SCHEDULE / CORPUS / SMART from the owner's
openrail-eps instance instead of subscribing to Network Rail a second time. `[done — 2026-09-01]`**
See `docs/adr/0002-garner-integration-and-live-path.md`.

- openrail-eps side: MariaDB port exposed (`eps125/openrail-eps` commit 549d4af) with a
  documented read-only `GRANT SELECT` user.
- RLM side: `mysql2` dependency, `createGarnerPool` (read-only, fail-fast), `GARNER_BRIDGE_ENABLED`
  - `GARNER_DB_*` config (off by default; `loadConfig` fails fast if enabled without host/user),
    and the `ingest-garner` long-running role on the shared `daemonLoop` harness with its own
    Portainer service (safe no-op at the default). Ticks every 20s: TRUST every tick, schedules
    every 3rd, CORPUS/SMART every 15th.
- `runGarnerReferenceSync`: full re-sync of `corpus` → `location_reference` and `smart` →
  `smart_berth_step` (`source = 'GARNER'`).
- `runGarnerScheduleSync`: `cif_schedules` → `cif_schedules` (garner-shaped, migration 0024;
  upsert-by-id, watermarked by `GREATEST(created, deleted)` so soft-deletes are caught) and
  `cif_schedule_locations` → `cif_schedule_locations` (delete + re-insert per touched schedule,
  `seq_no` assigned in `sort_time` order).
- `runGarnerTrustSync`: `trust_activation` / `trust_activation_extra` / `trust_movement` /
  `trust_cancellation` / `trust_changeorigin` / `trust_changeid` / `trust_changelocation` →
  same-named garner-shaped RLM tables (migration 0025), watermarked by `created` in
  `projection_checkpoint` under `garner-<table>` names, `on conflict do nothing`.
- Schema reshaped from the C-source DDL in `openrail-master/database.c` (verified 2026-09-01):
  epoch INT columns → `timestamptz`/`date`, `runs_*` booleans kept + generated
  `days_runs_bitmask`, `trust_movement.flags` decoded by
  `packages/domain/src/trust/garnerMovement.ts`.
- Retired: `apps/worker/src/{trust,vstp,schedule}/`, the `project-vstp` / `project-trust` /
  `import-schedule` / `download-schedule` / `ingest-vstp` / `ingest-trust` / `reparse-vstp-archive`
  commands+roles, the `ingest-vstp` / `ingest-trust` / `projector-schedule` Portainer services,
  and `GET /api/v1/runs/{runId}`. `GET /api/v1/schedule/:trainUid`, `GET /api/v1/vstp/schedules`
  and the click-a-berth popup (`GET .../current-run`) were repointed at the garner mirror.

**Still deferred:** consuming garner's own TD-berth → `trust_id` deduction (its `td_states` /
`livesig` link is not mirrored), which would let the popup show a single-winner identification
for the ambiguous, no-activation-today case. That is part of the resolver-rebuild phase.

**Scope expanded 2026-09-01 (owner):** discard RLM's VSTP/CIF/schedule data and reshape those
tables to **mirror garner's schema near-verbatim**; drop RLM's bespoke `train_run` /
`train_run_event` / `run_schedule_link` model + `runReducer.ts` and mirror garner's `trust_*`
tables instead; **remove RLM's Milestone 9 berth-run resolver wholesale** (`berth_run_resolution`,
`packages/domain/src/resolver/`, `apps/worker/src/resolver/`, the `project-resolver` daemon and
all its machinery, `computeRunSummaries`, `publishResolutionDeltas`, the `run.resolution.updated`
WS message + `runSummary` delta field) and rebuild it in a later phase on garner's correlation
data. Interim the click-a-berth popup shows garner's deduced schedule + latest movement, labelled
as garner's. See ADR 0002's "full mirror" and "berth-run resolver is removed and deferred"
sections; CLAUDE.md non-negotiables 5/6/7 are held in abeyance. Migrations: 0024 (schedule →
garner shape), 0025 (drop `berth_run_resolution` + `train_run*` + `run_schedule_link`, add
garner-shaped `trust_*`).

**Step 7 (new) — remove the berth-run resolver from the live path. `[done — this change]`**
Deleted `packages/domain/src/resolver/` (`resolveBerthRun` + `RESOLVER_VERSION` + candidate
types), `apps/worker/src/resolver/`, `apps/worker/src/commands/projectResolver*.ts`, the
`project-resolver` / `project-resolver-daemon` roles and their Portainer service wiring.
Stripped the `run.resolution.updated` WS message and the `runSummary` field from the live
protocol (`packages/protocol`), the map-delta projector (`publishResolutionDeltas`,
`buildRunResolutionDeltaMessages`) and the web renderer (run-following, matched-vs-ambiguous
berth shading, the run-lost grace window — a clicked berth's popup is now keyed purely on the
element). Stripped `computeRunSummaries` and `runSummary` from `apps/api/src/lib/liveState.ts`
so the snapshot / `/state` responses no longer query `berth_run_resolution` / `train_run_event`;
reverted `apps/api/src/routes/td.ts`'s history endpoints to plain `berth_occupancy` reads (no
`resolution_status`). `berth_run_resolution`, `train_run`, `train_run_event` and
`run_schedule_link` still exist and still back `GET /api/v1/runs/{runId}` and the
`current-run` popup endpoint until migration 0025 drops them in the garner phase; `RESOLVER_*`
config knobs removed. See ADR 0002 "The berth-run resolver is removed and deferred".

**Milestone 9 (resolver) status changes to: superseded by ADR 0002; to be re-planned as its own
milestone before any rebuild.**

**Live-path robustness fixes, same rollout, still active today.** Three more bugs surfaced
running the garner mirror against the real openrail-eps instance for the first time, fixed in
one pass:

- `createPool` (`packages/database/src/pool.ts`) attaches a `pool.on('error')` listener and
  enables TCP keepalive on every pool — without the listener, an idle pooled client whose
  connection is dropped server-side (a Postgres restart) threw an uncaught exception and killed
  `project-td-daemon` outright; an opt-in `statementTimeoutMs` (`project-td-daemon` 15s,
  `ingest-garner` 30s) stops a query hung on a connection Postgres already killed from wedging
  the daemon loop forever.
- `runDaemonLoop` backs off (`errorBackoffMs`, default 5s) after a failing tick instead of
  retrying at the full 250ms rate.
- `StompConnection` gained a silent-stall watchdog: if nothing arrives from the broker (not even
  a heartbeat) for `max(heartbeatMs*3, 90s)`, the socket force-closes so the reconnect loop takes
  over — catches a feed that's gone dead while the TCP socket itself stays open.
- `ingest-garner` self-throttles: smaller per-batch caps, `synchronous_commit = off` (all mirror
  data is rebuildable), and it skips garner sync entirely on any tick where `project-td` is
  stalled or more than 5000 TD events behind — an unthrottled initial backfill had saturated
  disk write bandwidth and starved the live projector.
- `runProjectTd` gained a `maxBatches` cap (`project-td-daemon` uses 20/tick, ~10k events) so a
  large catch-up no longer blocks `runProjectMapDeltas` (which runs right after it in the same
  tick) for minutes at a time — without the cap, the WS delta stream went silent and the live map
  looked "stuck" during any real backlog drain even though the REST snapshot stayed fresh.

Postgres itself was also tuned live (`shared_buffers` 128MB→2GB, `wal_compression=on`, larger
`max_wal_size`) — folded into `deploy/docker-compose.portainer.yml`'s `postgres` `command:` flags.

## Milestone 16 — dedicated fast live-berth-state projector `[done — 2026-09-01]`

See `docs/adr/0003-dedicated-live-berth-state-projector.md`. After the Milestone 15 stability
work, end-to-end latency (TD frame → visible on the public map) sat at 6–20 s because the single
`project-td-daemon` did ~5–10 sequential single-row SQL round-trips per event and published
deltas only after the whole projection batch.

- **`project-td-live-daemon` (new, `projector-td-live` service, 100 ms tick).** The only thing on
  the hot path: reads `raw_feed_event` (TD, C-Class, CA/CB/CC) in tiny batches, folds each batch
  to the final `description` per berth (pure `foldLiveBerthState`), writes `berth_current_state`
  in **one bulk `INSERT … ON CONFLICT`** per tick, publishes the WebSocket Redis deltas itself
  (bindings cached in-process, 30 s TTL). Seeds `berth_current_state` from the history projector's
  open `berth_occupancy` rows on a fresh checkpoint, then tails from the history checkpoint
  position (no replay, no gap).
- **`project-td-daemon` (existing, `projector-td` service).** Everything else — `td_berth_event`,
  `berth_occupancy` history, `td_s_*`, `td_area_summary`, `td_heartbeat`, anomalies. No longer
  publishes deltas.
- Both write `berth_current_state`; both upserts carry a monotonic guard
  (`excluded.source_ingestion_sequence >= …`) and sort rows by `(td_area, berth_code)`.
- `berth_current_state.occupancy_id` is now `NULL` in steady state (the live projector doesn't
  manage occupancy rows). `GET …/current-run` checks `description IS NOT NULL` for "occupied";
  `POST …/editor/berths/{a}/{b}/clear` reads `berth_occupancy` directly.
- `project-td --rebuild` also resets the `td-live-berth-state` checkpoint so the live projector
  re-seeds.

**Hotfix, same day (migration 0026):** the fresh-checkpoint seed query (populating
`berth_current_state` from open `berth_occupancy` rows) had no index on `left_at`, so it blew the
10s statement timeout on every tick — the live projector never processed a single event or
published a delta after deploy. Fixed with a partial index (`where left_at is null`) and by
moving the seed to run once, best-effort, rather than being retried every tick.

Expected: `ingest-td` (~0.3 s) + live-projector hop (~0.1–0.3 s) + Redis + WS ≈ sub-second.

## Milestone 17 — synchronous live-state in `ingest-td` (Tier 3) `[done — 2026-09-02]`

Milestone 16 was measured on the live stack at mean 3.9 s NR→browser (0.98–7.5 s, n=16) — the
100 ms projector re-scans all nationwide C-Class events and runs a rolling few-second backlog.

Implemented: `ingest-td`'s `onFrame`, **after** `recordFrame` + ack, folds the C-Class rows it
just inserted (`recordBrokerFrame` now returns them in `insertedEvents`) via the shared
`applyLiveFromEvents` — one guarded `bulkUpsertCurrentState` + the same Redis deltas — so
`berth_current_state` is current and the delta is on the wire within the frame handler, no
projector poll in between. `project-td-live` stays as the catch-up / `--rebuild` / restart-gap
path (its steady-state upserts are now guard-rejected no-ops). Rule 2's archive-before-ack is
untouched (inline work is strictly after the ack) and the inline call is `try/catch` non-fatal.
`berth_current_state` now has three monotonic-guarded writers. See ADR 0003 "Tier 3".

Files: `apps/worker/src/shared/recordBrokerFrame.ts` (`insertedEvents` via `RETURNING`),
`apps/worker/src/td/liveProjector.ts` (`applyLiveFromEvents`, `publishBerthDeltas`,
`bulkUpsertCurrentState` exported), `apps/worker/src/commands/ingestTd.ts` (Redis client +
`BindingsCache` + inline call). Not-yet-done follow-up: take the S3 PUT off the path (needs an
ADR call on reordering archive-before-ack).

## Milestone 18 — batched writes in `project-td-daemon` (history projector) `[done — 2026-09-11]`

Symptom: after a stack restart, `project-td` (the non-hot-path history projector — `td_berth_event`,
`berth_occupancy`, `td_s_*`, `td_heartbeat`, `td_area_summary`) took far longer than expected to
catch up to the ingestion head, even on a 16-core/8GB box. Root cause: `runProjectTd`'s per-batch
loop (`apps/worker/src/td/projector.ts`) issued one `select`/`insert`/`update` round-trip **per
event** (up to ~2–4 for a CA row: two `getOpenOccupancy` selects, the `td_berth_event` insert, one
or more effect writes) — ~1,000–2,000 sequential round trips for a 500-row batch, all on one
connection under one Postgres advisory lock (`runProjectTd` only ever has one instance running at
a time). That's a serial, WAL-fsync-bound workload — confirmed on the live stack via
`pg_stat_activity` (`WalSync`/`WALWrite` wait events, one Postgres backend near 100% CPU while 15
other cores sat idle). Adding CPU/RAM does not help a workload with no concurrency to spread
across cores; only fewer, larger round trips do.

Fix: restructured the per-batch loop to run a fixed, small number of bulk statements per batch
instead of one round trip per row:

- `td_heartbeat` / `td_berth_event` / `td_s_event`: one multi-row `insert … on conflict do
nothing` each (`returning raw_event_id` on the latter two, to recover exactly which rows were
  newly projected vs. already-seen replays — the same idempotency guard as before, just resolved
  for the whole batch at once).
- `td_s_current_state`: newly-projected S-Class rows are folded to one-per-`(td_area,
currentStateKey)` (last-by-ingestion-order wins — Postgres can't `ON CONFLICT DO UPDATE` the same
  key twice in one statement) before a single bulk upsert.
- CA/CB/CC occupancy open/close/anomaly effects (`processCClassBatch`): one bulk read of every
  distinct `(td_area, berth)` pair the batch's newly-projected rows touch (replacing up to two
  `select`s per row), folded in-memory against the _same_ pure `applyCA`/`applyCB`/`applyCC`
  reducers (unchanged) while iterating strictly in ingestion order, then three bulk statements
  (`insert` opens, `update` closes, `insert` anomalies). A batch of `berth_occupancy_id_seq` values
  is reserved up front (one `nextval` round trip) so a same-batch close can reference an
  occupancy opened earlier in the same batch before that row is otherwise looked up; opens are
  written before closes so a same-batch open-then-close still finds its row (ordinary
  read-your-writes visibility within the one transaction — no in-memory merging needed).
- `td_area_summary` upsert and checkpoint advance: unchanged (already batched).

Verified against a disposable, loopback-only Postgres container (same host, migrated fresh, torn
down after — production untouched): all 15 existing `projector.ts` integration tests pass
unchanged, plus one new test (`same-batch churn: a long open/close chain for one berth within a
single batch …`) exercising a 5-step open/close/reopen chain for one berth inside a single batch,
the specific case the reserved-id/opens-before-closes ordering exists for. A 20,000-event synthetic
load (same host) measured **~968 events/sec**, vs. the ~187 events/sec observed on the live stack's
catch-up before this change — roughly 5x.

Files: `apps/worker/src/td/projector.ts` (rewrite), `apps/worker/src/td/projector.integration.test.ts`
(new test).

Known limitation / not done in this change: the live-status banner (`GET …/state`'s `quality.status`,
`apps/api/src/lib/mapVersion.ts`'s `liveDataStatus`) still determines freshness from
`td_heartbeat`/`td_berth_event` only — both owned by this same non-hot-path projector — so it can
still report "stale" for several minutes after a restart even though `berth_current_state` (the
actual live map, kept fresh by `projector-td-live`/Tier 3) is current. This change makes that window
shorter (catch-up is ~5x faster) but does not remove it; `liveDataStatus` should also treat
`berth_current_state.updated_at` as freshness evidence — separately scoped, not yet implemented.

## Milestone 19 — publish defaults to "all time" so playback always uses the latest map `[done — 2026-09-11]`

Owner decision 2026-09-11: for this deployment, older `map_version` rows only need to exist for
rollback, not for genuine time-scoped historical accuracy — the owner corrects map data (e.g. a
mis-bound berth code) and wants every playback timestamp, past and future, to reflect the fix
immediately, without having to remember to backdate `effectiveFrom` on every publish. This does
not weaken CLAUDE.md rule 11 ("published map versions are immutable and have effective date
ranges") — versions are still immutable rows with real effective-date columns, and a publish can
still specify a genuine time-scoped `effectiveFrom` when that's actually wanted (a real physical
resignalling, say). Only the _default_ changed.

- `packages/map-publish/src/publishMapVersion.ts`: new exported `EFFECTIVE_FROM_ALL_TIME` (Unix
  epoch — well before any TD data this project has ever captured). The three publish entry points
  (`apps/api/src/routes/editor/publish.ts`, `apps/worker/src/commands/publishMap.ts`'s
  `--effective-from` flag, and the editor's `ReviewPanel.tsx`) now default to this instead of
  `new Date()` when no explicit date is given.
- `apps/web/src/editor/ReviewPanel.tsx`: added an "Apply to all playback, including history
  (recommended)" checkbox, checked by default — when checked, `effectiveFrom` is omitted from the
  publish request entirely (letting the API's own default apply) rather than the component
  needing to know the sentinel value itself. Unchecking reveals the original date picker for a
  genuine time-scoped version.
- Bug caught by end-to-end verification (not by the unit/integration suites, which never exercised
  this ordering): `publishMapVersion`'s "close out the previously open version" step set that row's
  `effective_to` to the _new_ version's `effectiveFrom` unconditionally. When the new version's
  `effectiveFrom` (now potentially `EFFECTIVE_FROM_ALL_TIME`, i.e. 1970) is _earlier_ than the row
  being closed had as its own `effective_from` (e.g. a previous real-dated publish), that produces
  an invalid range (`upper < lower`) — Postgres's range type rejects this outright as a hard error,
  it does not silently treat it as empty. Fixed by clamping: `effective_to = greatest(effective_from, $newEffectiveFrom)`,
  which always produces a valid range — a zero-width, empty one exactly when the old row is meant
  to be immediately and fully superseded, which still correctly never matches any real `at`.

Verified end-to-end against a disposable Postgres container (same pattern as Milestone 18):
published a version with a real historical `effectiveFrom` (2026-06-01), then a second version
with the new default, and confirmed `currentVersionForSlug` resolves to the latest version for
`at` timestamps both before and after the first version's date (including 2020, years before
either version existed) — the specific behavior this milestone exists to deliver. Also re-ran the
full `publish`/`mapVersion`/`playback`/`drafts`/`diff`/`liveMap`/`backfillMapBindings` integration
suites (19 tests) against the same throwaway database; all pass, including the existing
"republishing closes the prior open version" test, confirming the range-clamp fix doesn't change
behavior for an ordinary now-or-later-dated republish.

Files: `packages/map-publish/src/publishMapVersion.ts`, `packages/map-publish/src/index.ts`,
`apps/api/src/routes/editor/publish.ts`, `apps/worker/src/commands/publishMap.ts`,
`apps/web/src/editor/ReviewPanel.tsx`.

**Follow-up fix (2026-09-11, found in production):** the first real Lancaster publish after this
landed hit `conflicting key value violates exclusion constraint "map_version_no_overlap"`. The
close-out step only closed the single row where `effective_to is null` — correct for the
end-to-end test above, which only ever had one prior version to worry about, but Lancaster had 38
real, already-closed, non-overlapping historical versions (a normal day-to-day editing history
predating this milestone). A new version published with `EFFECTIVE_FROM_ALL_TIME` inserts an
open-ended `[1970-01-01, infinity)` range, which genuinely overlaps _every one_ of those 38 rows,
not just the most recently open one. Fixed by widening the close-out `update` to
`where effective_to is null or effective_to > $2` — closing every row that could overlap the new
one, not only the currently-open row. For an ordinary same-day republish this changes nothing
(older rows already end before the new date, so the extra clause never matches anything new); for
the retroactive/epoch case it correctly collapses all prior versions to empty ranges. Reproduced
the exact failure against a disposable Postgres container (seeded 39 sequential real-dated
versions matching Lancaster's actual shape, then published a 40th with `EFFECTIVE_FROM_ALL_TIME`)
and confirmed the fix resolves it, with `currentVersionForSlug` correctly resolving the latest
version for timestamps before, during, and after the old history. Existing tests still pass
(`packages/map-publish` unit tests; `publish`/`mapVersion`/`playback`/`drafts`/`backfillMapBindings`
integration tests) — two unrelated integration tests flaked from a ~1.2s clock skew between this
session's dev machine and the remote throwaway-DB host used for ad-hoc verification, not a real
regression (neither touches `publishMapVersion` at all).

## Milestone 20 — auto-deploy on green CI `[implemented, awaiting one-time manual setup — 2026-09-11]`

Owner decision 2026-09-11: every push to `main` that passes CI should redeploy the box
automatically, no approval step. Two mechanisms were ruled out during investigation before
landing on this one:

- **Portainer stack webhook** — Business Edition only; this deployment is Community Edition.
- **GitOps (Portainer polling the git repo + CI auto-committing a SHA pin)** — technically sound
  (and would have doubled as the SHA-pinning `docs/ARCHITECTURE.md` §8 already recommends), but
  the owner preferred to keep going with the previously-proposed approach instead.
- **Raw SSH + `docker compose pull/up`** — this box only runs the Portainer _agent_; `docker
inspect` on a running container shows its compose config at `/data/compose/29/docker-compose.yml`,
  which does not exist on this host. The real Portainer server (and its rendered compose files)
  lives elsewhere, so there's no local compose file to target directly.

Landed on **Watchtower** (`containrrr/watchtower`, MIT-licensed, free): a service added to
`deploy/docker-compose.portainer.yml` that watches only the containers labeled
`com.centurylinklabs.watchtower.enable=true` (every api/web/worker-role service — a new
`x-watchtower-label` anchor applied to exactly those 9 services, never
postgres/redis/archive/the unrelated openrail-eps containers sharing this host) and, when POSTed
to on its bearer-token-gated HTTP API, pulls the newest `:latest` for each and recreates any
container whose image actually changed. `WATCHTOWER_CLEANUP` removes each superseded image
afterward (this box is RAM/disk-constrained). Verified with `docker compose config` on the real
host (render-only, nothing started or touched) that the file is syntactically valid and exactly
the intended 9 services carry the label.

**Connectivity:** GitHub's cloud-hosted Actions runners cannot reach this box's private LAN
address (`10.1.1.66`) at all — this would have blocked the webhook and raw-SSH approaches too,
not just Watchtower. Owner chose a self-hosted GitHub Actions runner living on this same box
(`deploy/docker-compose.runner.yml`, `myoung34/github-runner`, `network_mode: host` so it can
reach the host's own loopback) over a public port-forward. This let `watchtower`'s port move to
**loopback-only** (`127.0.0.1:${WATCHTOWER_PORT}`) — not just token-gated but genuinely
unreachable from anywhere but this host, since nothing outside it needs to reach it anymore.
`.github/workflows/ci.yml`'s new `deploy` job runs on `[self-hosted, railway-live-maps-deploy]`
(needs: `publish`, only on push to `main`) and does one `curl -X POST` with the bearer token to
`http://127.0.0.1:6056/v1/update`. Verified the workflow YAML parses correctly (via the repo's own
`js-yaml` dependency) and both new/changed compose files render cleanly with `docker compose
config` on the real host (render-only — nothing started, production untouched).

**Remaining: one-time manual setup only**, all owner-side (documented step-by-step in
`docs/DEPLOYMENT.md`'s deploy section) — generate and set `WATCHTOWER_HTTP_API_TOKEN` in both
Portainer's stack env editor and as a GitHub Actions secret, generate a runner registration token
from GitHub's UI, and bring up `docker-compose.runner.yml` on the box. None of these are things an
agent should do on the owner's behalf (registering infrastructure against their GitHub account,
handling bearer tokens).

Files: `deploy/docker-compose.portainer.yml`, `deploy/docker-compose.runner.yml` (new),
`deploy/.env.example`, `.github/workflows/ci.yml`, `docs/DEPLOYMENT.md`.

**Follow-up fix (2026-09-11, same day, found in production):** the runner crash-looped after its
first real deploy job. It had genuinely completed the job successfully (watchtower's own log
showed `Scanned=9 Updated=9 Failed=0`, confirmed against the running containers), but the runner
container itself still exited afterward and `restart: unless-stopped` tried to re-register it
using the original one-time `RUNNER_TOKEN` — already consumed, so every restart 404'd against
GitHub and looped forever. Because the runner vanished mid-job, that job's status hung "in
progress" on GitHub indefinitely even though its actual work was done; cancelled it by hand
(`gh run cancel`) since nothing would ever complete it. Root cause not fully pinned down (this
image's `EPHEMERAL` flag may check only whether the variable is _set_, not its value, so
`EPHEMERAL: "false"` may still have been read as enabled — the upstream project's own docs
recommend omitting the variable entirely for persistent mode, not setting it false). Fixed by
switching authentication from `RUNNER_TOKEN` (GitHub's manually-copied, ~1hr, single-use
registration token) to `ACCESS_TOKEN` (a durable GitHub personal access token): the entrypoint
mints a fresh registration token from the GitHub API on every container start, so _any_ restart —
for any reason — always re-registers cleanly instead of depending on a token that can expire
mid-lifetime. `EPHEMERAL` is now omitted entirely rather than set to `"false"`.

Files: `deploy/docker-compose.runner.yml`, `docs/DEPLOYMENT.md`.

## Milestone 21 — opt-in TD-area fringe pairs (`berth.inhibitedBy`) `[done — 2026-09-11]`

Owner-reported: watching `1S58` cross the PX/CL boundary, it showed simultaneously in `PX CE04`
and `CL 0005` — both correct and expected (each describer independently reports the same physical
crossing from its own side; see the earlier `1S56` PX/CL boundary-mirroring investigation the same
day), but visually confusing as two apparently-independent occupied berths. Owner explicitly
wanted this handled without touching any real data or attempting run-identity resolution (which
CLAUDE.md rules 5/7 keep deliberately deferred/honest about ambiguity, pending the garner-based
resolver phase).

Added `berth.inhibitedBy?: string` (`packages/map-schema/src/document.ts`): an author-declared,
opt-in id of another `berth` element on the same map. Purely a live-rendering rule, not run
identity — a static, human-declared fact about track topology ("these two berths are the same
physical crossing"). When the referenced berth's _current_ description equals this berth's, this
berth renders blank; `berth_current_state`/`berth_occupancy`/history/playback are entirely
untouched, only what gets drawn changes. `packages/map-schema/src/validate.ts` rejects a
self-reference or a reference to a non-existent berth element (`inhibited_by_self_reference` /
`inhibited_by_missing_element`). No compiler change needed — the field passes through
`elementsById` automatically.

Applied independently in both renderers, since they are deliberately separate implementations
(not a rule-13 violation — that rule covers shared domain model/state semantics, not shared
rendering code, per `EditorCanvas.tsx`'s own existing doc comment): the public SVG renderer
(`apps/web/src/map/MapRenderer.tsx`) and the editor's Konva Test-mode preview
(`apps/web/src/editor/EditorCanvas.tsx`, careful to substitute `{ description: null }` rather than
`undefined` so an inhibited berth renders blank during an active preview rather than falling back
to the design-time placeholder `displayName`). Editor UI: `apps/web/src/editor/PropertyPanel.tsx`
gained an "Inhibited by" dropdown on the berth property block, same pattern as the existing
Station field.

Files: `packages/map-schema/src/document.ts`, `packages/map-schema/src/validate.ts` (+test),
`apps/web/src/map/MapRenderer.tsx` (+test), `apps/web/src/editor/EditorCanvas.tsx`,
`apps/web/src/editor/PropertyPanel.tsx`, `docs/MAP_EDITOR_SPEC.md`.

**Known gap, not fixed here** (pre-existing, matches `stationId`'s identical gap):
`apps/web/src/editor/commands.ts`'s `applyRenameElement` doesn't rewrite `inhibitedBy` (or
`stationId`) when the referenced element is renamed — renaming a berth silently orphans any other
berth's `inhibitedBy` pointing at it.

## Milestone 22 — fix the editor's "seen in nationwide data" validation check being effectively always-skipped `[done — 2026-09-11]`

Owner-reported: the "ever observed in nationwide data" validate/publish check was always skipping
("takes too long"), and had previously been slow enough to time out the API gateway and 500 a
publish (which is what made it best-effort/skippable in the first place — see
`apps/api/src/editor/validateWithContext.ts`'s existing `OBSERVED_LOOKBACK_DAYS` doc comment).
Root cause: the check queried `td_berth_event` — a partitioned nationwide table with **no index
on `from_berth`/`to_berth`** (every raw CA/CB/CC step, including cancels and null-marker steps) —
via one `e.from_berth = ? or e.to_berth = ?` correlated `EXISTS` probe **per berth binding on the
map** (Lancaster: ~78 bindings). Without an index on either side of that `OR`, each probe fell
back to scanning matching rows in the relevant partition(s), repeated ~78 times. Confirmed live: a
literal `EXPLAIN ANALYZE` of the old query against Lancaster's real 78 bindings hit a 15s
statement timeout outright — meaning `OBSERVED_CHECK_TIMEOUT_MS` (8s) was being hit essentially
every time, not just under unusual load, which is why the check always showed as skipped.

Fixed by switching the query from `td_berth_event` to `berth_occupancy`, which already carries a
matching index (`berth_occupancy_area_berth_idx (td_area, berth_code, entered_at desc)`, migration 0008) — no new migration, no new index, no production risk. `berth_occupancy` holds one row per
real occupancy interval rather than every raw step, and has a single `berth_code` column rather
than a `from`/`to` pair to `OR` across, so the rewritten query is a clean two-column-equality plus
range index seek — arguably also the more honest signal for what this check claims ("has a real
train genuinely occupied this berth recently") than a raw step log that can include e.g. a cancel
on a berth that was never actually occupied. Verified live with `EXPLAIN ANALYZE` against
Lancaster's real 78 bindings: `Index Only Scan` on the migration-0008 index, `Heap Fetches: 0`,
**32ms total** (down from a 15s timeout) — comfortably inside `OBSERVED_CHECK_TIMEOUT_MS` with
wide margin, so the check now actually runs on every validate/publish instead of being skipped.

Files: `apps/api/src/editor/validateWithContext.ts` (+test).

## Milestone 23 — root-cause the TD reconnect instability (`ingest-td` never handled SIGTERM) `[done — 2026-09-11]`

Resolves the long-open "TD reconnect instability" issue: `ingest-td` reconnects every ~20-30
minutes and `feed_connection_session.disconnected_at` is always `NULL`. Owner-reported trigger:
`1U01` never appeared to have entered `PX A292` at all in our data (a real `from_berth_empty`
anomaly, not a bug in the anomaly logic itself — see the same day's chat investigation) — the
timing lined up with a session reconnect gap, prompting a proper investigation of _why_ ingest-td
reconnects so often instead of continuing to treat it as unavoidable background noise.

Root cause found in `apps/worker/src/commands/ingestTd.ts`: `runIngestTd` did
`await connection.start({...})` **before** `return runUntilShutdownSignal(...)`.
`StompConnection.start()` (`apps/worker/src/shared/connection/stomp/stompConnection.ts`) runs
`while (!this.stopped) { ... }` internally and only resolves once something calls `stop()` — i.e.
never, during ordinary healthy operation, since nothing calls `stop()` until the shutdown handler
itself runs. So that `await` never completed while the feed was healthy, `runUntilShutdownSignal`
(and the SIGTERM/SIGINT listeners it registers) was **never actually reached**, and every ordinary
container stop/restart/redeploy sent SIGTERM to a process with no handler installed for it —
Node's default disposition terminates immediately, skipping the entire graceful-shutdown path:

- `connection.stop()` never runs, so no STOMP `DISCONNECT` is ever sent — `stop()`'s own existing
  comment already documented the consequence of this exact scenario: Network Rail's broker can
  then reject the _next_ connection attempt with a stale-session error until its own timeout
  releases it, which is a second, compounding source of "reconnect instability" beyond the missed
  messages themselves.
- The socket's `close` handler (which calls `onSessionEnd` and writes `disconnected_at`) never
  gets a chance to run before the process exits — explaining why every row was `NULL`.

Every reconnect during this gap is a real, unrecoverable data loss window: Network Rail's STOMP
feed does not replay missed messages after a reconnect, so any TD step broadcast while
disconnected is gone permanently — this is very likely the mechanism behind other, previously
unexplained `from_berth_empty`/gap-shaped anomalies too, not just the `1U01` case that surfaced it.

Fixed by not awaiting `connection.start()` before calling `runUntilShutdownSignal` — fire-and-forget
(errors already surface via the existing `onError` callback, not via this promise rejecting), so
the SIGTERM/SIGINT handler is registered immediately regardless of the connection's own state.
Added `apps/worker/src/shared/runUntilShutdownSignal.test.ts`, which didn't exist before: a
"root cause" test reproducing the exact bug shape with a fake never-resolving `start()` (proving
SIGTERM is silently dropped under the old call order) alongside a test proving the fix handles it
correctly even while that promise is still pending.

Files: `apps/worker/src/commands/ingestTd.ts`,
`apps/worker/src/shared/runUntilShutdownSignal.test.ts` (new).

**Not yet done:** `feed_gap` has zero recorded rows despite these reconnects — gap _detection_
itself isn't currently wired up to notice a reconnect and record the affected window, which is
what `docs/PROJECT_SPEC.md §11.8`/`feedGapWarnings` (`apps/api/src/lib/feedGaps.ts`) are actually
for. Worth a follow-up once this fix has had time to show whether it meaningfully reduces
reconnect frequency in practice.

## Milestone 24 — editor: group-move for track paths/platforms; centered label default `[done — 2026-09-11]`

Two small owner-requested editor fixes:

1. **Multi-select group move for tracks/platforms.** The underlying infrastructure already fully
   supported this — marquee/shift-click multi-select (`apps/web/src/editor/EditorCanvas.tsx`) and
   the `moveElements` command (`apps/web/src/editor/commands.ts`) already move an arbitrary,
   mixed-type group of elements in one undoable step, and `handlePositionedDragEnd` (berths,
   signals, labels, stations, boundaries) already checked the active selection before deciding
   what to move. The one gap: `handlePathDragEnd` (`trackPath`/`platform` — the points-array
   element types) never consulted `selection` at all, always moving only the single dragged
   track/platform even when it was part of a larger active selection — the exact asymmetry that
   broke "select a mix of tracks and berths, drag one, move them all together." Fixed by mirroring
   `handlePositionedDragEnd`'s existing `idsToMove` check. Relies on `moveElements`'s existing test
   coverage (`commands.test.ts`, already proves a mixed berth+trackPath move round-trips through
   undo correctly) rather than a new test, since the fix itself is a one-line mirror of an
   already-proven pattern and the two drag-end handlers are internal closures, not exported for
   direct unit testing.
2. **Label text now defaults to centered.** `LabelElementSchema.align` defaulted to `"left"` with
   **no editor control to change it at all** — both renderers already correctly center multi-line
   text (SVG `textAnchor` per `<tspan>`; Konva `align` + a fixed layout width in
   `EditorCanvas.tsx`'s `anchoredText`), so this was a default/missing-control gap, not a rendering
   bug. Changed the schema default to `"center"` and added an "Align" dropdown to the label's
   Properties panel block (`apps/web/src/editor/PropertyPanel.tsx`) so left/right can still be
   chosen per label.

Files: `apps/web/src/editor/EditorCanvas.tsx`, `packages/map-schema/src/document.ts`,
`apps/web/src/editor/PropertyPanel.tsx`, `docs/MAP_EDITOR_SPEC.md`.

**Not done, flagged as a possible follow-up, not requested:** no live visual feedback while
dragging — the other selected elements only visually snap to their new positions once `dragEnd`
re-renders the document, not continuously during the drag gesture; and there's still no
multi-node `Transformer`/group bounding box shown for a multi-element selection (only per-element
highlight styling). Neither blocks the actual group-move from working correctly.

## Milestone 25 — fix: JSON import silently never persisted (looked reverted on refresh) `[done — 2026-09-12]`

Owner-reported, real data-loss bug: importing a JSON file (`Toolbar.tsx`'s "Import JSON", used to
recover lost editor progress from a previous export) visually updated the canvas, but refreshing
the page reverted it back to the old draft — the import appeared to silently undo itself.

Root cause: `Toolbar.tsx`'s `importJson` and `useDraftSync.ts`'s `reloadFromServer` both dispatch
the same `setDocument` action, but for semantically opposite reasons — `reloadFromServer` loads
content the server already has (nothing new to save), while `importJson` loads a local file the
server has never seen (must be saved). `setDocument`'s reducer case
(`apps/web/src/editor/EditorState.tsx`) unconditionally set `dirty: false`, correct for the first
case and silently wrong for the second: `useDraftSync`'s autosave effect is gated on `dirty`, so
it never queued a save for the imported content at all. The import wasn't reverted by anything —
it was simply never persisted in the first place, and a refresh reloads the draft from the server,
which never received it.

Fixed by making the action's dirty state explicit (`{ type: "setDocument"; document; dirty?:
boolean }`, defaulting to `false` — the common case, and what `reloadFromServer` still relies on
implicitly) and having `importJson` pass `dirty: true`. Added two regression tests to
`useDraftSync.test.tsx`: one proving `setDocument` with `dirty: true` now correctly triggers the
debounced autosave PUT, one proving `setDocument` without it (matching `reloadFromServer`'s actual
call site) still does not — protecting both directions from regressing.

Files: `apps/web/src/editor/EditorState.tsx`, `apps/web/src/editor/Toolbar.tsx`,
`apps/web/src/editor/useDraftSync.test.tsx` (+2 tests).

## Milestone 26 — `minio/minio` Docker Hub image discontinued; switched to `quay.io/minio/minio` `[done — 2026-09-11]`

While shipping Milestone 25, CI's "Start MinIO (archive) for connectivity checks" step started
failing with `pull access denied for minio/minio, repository does not exist or may require
'docker login': denied`. Confirmed this is not transient rate limiting (5 identical failures 10s
apart; a specific pre-October-2025 pinned tag failed identically) but a real, permanent change:
MinIO discontinued free `minio/minio` Docker Hub image distribution in October 2025 — the whole
repository, every tag, now 401s pull attempts, confirmed live against the production host's own
Docker daemon (not just GitHub's runners).

This also affects production, not just CI: `deploy/docker-compose.portainer.yml` and
`deploy/docker-compose.yml`'s `archive` (MinIO) service both defaulted to `minio/minio:latest`.
The box's already-running `archive` container is unaffected (its image is already pulled and
cached), but any future fresh pull — a redeploy after the image is ever removed, a host
migration, `docker system prune -a` — would now fail outright with no working image to fall back
to. Confirmed `quay.io/minio/minio:latest` — MinIO's own still-working mirror, same image — pulls
successfully; switched the default in both compose files and CI to it.

Files: `.github/workflows/ci.yml`, `deploy/docker-compose.portainer.yml`,
`deploy/docker-compose.yml`.

## Milestone 27 — fix: live-map "Data may be stale" banner could freeze indefinitely `[done — 2026-09-12]`

Owner-reported: the live map kept showing "Data may be stale" even while berths were visibly
stepping normally. Confirmed via production DB queries (`td_heartbeat`/`td_berth_event` for
Lancaster's bound TD areas, PX and CL) that the underlying feed was fresh (activity seconds old)
at the exact moment the banner was checked — the warning did not reflect current feed health.

Root cause: `GET /api/v1/maps/:slug/live` (`apps/api/src/routes/liveMap.ts`) computes `quality`
exactly once, when a socket connects, and sends it in the `snapshot` message. Nothing afterwards
ever recomputes or re-sends it — `quality.updated` is a real message type in the wire protocol
(`packages/protocol/src/liveWsMessages.ts`) and the web client (`useLiveMapSocket.ts`) already
handles it correctly, but no server code path ever produced one; the live projector
(`apps/worker/src/td/liveProjector.ts`) only ever publishes `berth.updated`/`berth.cleared`
deltas. `useMapData.ts` compounds this: its REST `/state` poll fallback (which _does_ refresh
quality every 5s) is paused for as long as the WebSocket reports `connectionStatus === "live"` —
so once a socket is up, quality is frozen at whatever it read at connect time for the entire life
of that connection, in both directions (a transient gap at connect time never clears once the
feed recovers; a gap that opens later while already connected never gets reported at all).

Fixed by adding a periodic re-check to the live WS route (piggybacking on the existing
version-check timer's cadence rather than adding a second polling config knob): it recomputes
quality via the same `liveDataStatus`/`feedGapWarnings` helpers `computeLiveState` already uses,
and sends a `quality.updated` message whenever the reading changes. Added a regression test
(`liveMap.test.ts`) proving a socket that connects healthy is later told when the feed goes
stale.

Files: `apps/api/src/routes/liveMap.ts`, `apps/api/src/routes/liveMap.test.ts` (+1 test).

## Milestone 28 — temporarily disable the berth-click run popup `[done — owner confirmed 2026-09-19]`

Owner request: turn off the public map's "click a populated berth to open its run popup"
behaviour (docs/PROJECT_SPEC.md §5) while it's being reimplemented. Deliberately not removed —
`MapRenderer.tsx` gates the click handler and cursor behind a single `clickEnabled = false`
constant right next to the existing `isOccupied` check; flipping it back to `true` restores the
exact previous behaviour with no other changes needed. The two `MapRenderer.test.tsx` tests that
exercise the popup are `.skip`'d (not deleted) with a comment pointing back here — un-skip them
in the same change that re-enables `clickEnabled`.

Files: `apps/web/src/map/MapRenderer.tsx`, `apps/web/src/map/MapRenderer.test.tsx` (2 tests
skipped, not removed).

## Milestone 29 — admin login; editor always enabled, gated by auth instead of `EDITOR_ENABLED` `[done — 2026-09-13]`

Owner request: a non-obvious login (hidden behind `/rlm-login`, not linked from anywhere) that
gates the editor and any admin controls; a logged-out visitor sees a plain public app with no
editor/admin affordances at all; `EDITOR_ENABLED` removed from the codebase entirely — the editor
is always _present_, just always behind auth.

**Direction changed before implementation.** The drafted plan below (kept for the record) proposed
a single `ADMIN_USERNAME`/`ADMIN_PASSWORD_HASH` env-var credential — cheapest given "single-owner
self-hosted app." Asked to confirm before building (auth is a real architecture decision, and
Tailscale-only/OIDC were also on the table per `docs/ARCHITECTURE.md` §12's original suggestion),
the owner explicitly rejected **both** the env-var credential and Tailscale-only, wanting instead
"a system that enables me to create multiple users in future with multiple levels. Eg
Admin/Editor etc." What's below is what was actually built — a real `app_user` table, not the
drafted single credential.

**Delivered:**

- Migration `0029_app_user.sql`: `app_user` (username unique/case-normalized, bcrypt
  `password_hash`, `role check (role in ('admin','editor'))`, `is_active`, timestamps). No seed
  row — see the bootstrap note below.
- `packages/database/src/users.ts` (+ unit + integration tests): shared CRUD/hashing used by both
  `apps/api` (login) and `apps/worker` (the bootstrap CLI) — `createUser`/`updateUserRole`/
  `updateUserPassword`/`setUserActive`/`deleteUser`/`listUsers`/`findUserByUsername`, plus a
  **last-active-admin guard** (`LastAdminGuardError`) refusing to demote/deactivate/delete the
  only remaining admin — a real lockout risk in a self-hosted app with no "contact support" path.
  `verifyPassword` compares against a dummy hash for a nonexistent username so a login attempt
  doesn't time out differently and leak which usernames exist.
- Sessions live only in Redis (`apps/api/src/auth/session.ts`) — an opaque random token as the
  `rlm_session` HttpOnly/SameSite=Lax cookie (`Secure` unless `APP_ENV=development`, via
  `@fastify/cookie`), sliding TTL (`SESSION_TTL_SECONDS`, default 12h). Nothing to forge — the
  token is just a lookup key, `app_user` in Postgres stays the durable identity/role record
  (CLAUDE.md: Redis never a source of truth).
- `apps/api/src/auth/loginRateLimit.ts`: fixed-window limiter on `POST /api/v1/auth/login`, scoped
  independently by client IP and by normalized username (`LOGIN_RATE_LIMIT_MAX_ATTEMPTS`/
  `_WINDOW_SECONDS`) — `server.ts` now sets Fastify's `trustProxy: true` so this (and the cookie
  itself) sees the real client through the reverse proxy, not the proxy's own address.
- `apps/api/src/auth/requireRole.ts`: a `requireRole(minRole, deps)` preHandler factory. Applied
  via `app.addHook` inside an encapsulated `app.register(async (scope) => {...})` block in
  `server.ts` — one hook per Fastify encapsulation scope, so `/api/v1/editor/*` requires `editor`
  and the new `/api/v1/admin/*` requires `admin`, with no per-route wiring inside
  `registerEditorRoutes`/`registerAdminUserRoutes` themselves.
- `apps/api/src/routes/auth.ts` (`/api/v1/auth/login|logout|me`) and
  `apps/api/src/routes/admin/users.ts` (`/api/v1/admin/users` CRUD) — see `docs/API_CONTRACT.md`
  §4a for the full shape.
- **Bootstrap**: since there's no env-var credential and no user table row to seed from, the very
  first admin can't come from the (now auth-gated) API at all. `apps/worker/src/commands/
manageUsers.ts` — `manage-users create|list|set-role|set-password|set-active|delete` — is a new
  one-shot CLI command (`docs/DEPLOYMENT.md` step 3a), run once by hand against the deployed
  worker container, matching this repo's existing pattern of operational CLI commands
  (`publish-map`, `prune-partitions`) rather than a magic seed row or plaintext credential in Git.
  Every account after the first goes through the admin-only "Users" page instead.
- Frontend: `useRoute.ts` gained `/rlm-login` and `/admin/users`; `apps/web/src/auth/useSession.ts`
  (`GET /api/v1/auth/me`, a 401 is the normal logged-out case, not an error),
  `LoginPage.tsx` (the non-obvious login form), `AdminUsersPage.tsx` (the admin-only user-CRUD
  page). `App.tsx` only shows the Editor/Users nav links when the session role allows them, and
  redirects an unauthenticated/under-privileged `/editor` or `/admin/users` visit to `/rlm-login`
  (a `useEffect`, not a render-time side effect — redirecting during render would violate React's
  "render must be pure" rule and risk a re-render loop).
- Removed `EDITOR_ENABLED` everywhere: `apps/api/src/config.ts`, `server.ts`,
  `deploy/docker-compose*.yml`, `deploy/.env.example`, and the frontend's stale
  404-as-"not enabled" message in `EditorApp.tsx`/`apiJson.ts` (now a 401/403-aware "session
  expired" message, since `App.tsx`'s redirect means a logged-out visitor never reaches
  `EditorApp` at all in normal use).

Tests: unit tests for `users.ts` (hash/verify round-trip, role ranking), `session.ts`/
`loginRateLimit.ts`/`requireRole.ts` (FakeRedis, matching this repo's existing no-real-Redis-in-
sandbox pattern from `redisDeltaSource.test.ts`), and the web-side `useSession`/`LoginPage`/`App`
nav-gating. Integration tests (real Postgres + Redis, not run in this sandbox — same standing
limitation as every other integration suite here — but written to run in CI):
`packages/database/src/users.integration.test.ts` (duplicate-username rejection, the last-admin
guard against real concurrent state), `apps/api/src/server.integration.test.ts` (rewritten from
the old EDITOR_ENABLED-gating tests to log in for real through `/api/v1/auth/login` and prove the
resulting cookie passes `/api/v1/editor/*` but 403s on `/api/v1/admin/*` for an editor session),
and `apps/api/src/routes/admin/users.integration.test.ts` (full CRUD + the 409/404 edge cases).

Acceptance re-checked against what was actually built: logged-out, the app shows only the public
view with zero editor/admin affordances, and `/editor`/`/admin/users` redirect to `/rlm-login`;
logging in there grants access at the account's actual role, surviving a refresh until logout or
the session TTL; grepping the repo for `EDITOR_ENABLED` finds nothing outside this file's own
historical note above.

Known limitations / follow-up not done here: no password-reset or self-service flow (an admin
resets a password via the Users page or the CLI); no audit log of who changed what (drafts already
have an `updated_by` free-text field, unrelated to this login system); rate limiting here is
login-specific, not the app-wide rate limiting Milestone 13 still owns.

<details>
<summary>Original drafted plan (superseded — kept for the record)</summary>

Today there is no auth of any kind anywhere in the repo. The only existing gate is
`EDITOR_ENABLED` (`apps/api/src/config.ts`, `server.ts`): when false, `/api/v1/editor/*` routes
are never registered (a 404, not a 403) and the web app's `EditorApp.tsx` just displays that 404
as "editor not enabled." `docs/ARCHITECTURE.md` §12 already flags this as unfinished and actually
suggests Tailscale/OIDC for the first owner-only pass — noted here since it's a cheaper option
than what follows, in case it changes the owner's mind before this is built.

Planned approach (single-owner self-hosted app, so single admin credential, not a user table):

- `ADMIN_USERNAME` / `ADMIN_PASSWORD_HASH` (bcrypt) env vars, set via the same gitignored-secrets
  pattern already used for NR credentials — never plaintext in a compose file.
- `POST /api/v1/auth/login` (rate-limited) checks the credential and, on success, creates a
  session in Redis (already in the stack for exactly this kind of ephemeral state — CLAUDE.md's
  "never source of truth" rule is fine with losing sessions on a Redis restart, that just forces
  a re-login) keyed by a random opaque id, delivered as an HttpOnly/Secure/SameSite=Lax signed
  cookie with a sliding TTL. `POST /api/v1/auth/logout` clears it. `GET /api/v1/auth/me` lets the
  frontend check session state on load.
- A `requireAdmin` preHandler replaces the `EDITOR_ENABLED` check on every `/api/v1/editor/*`
  route (which stay registered unconditionally now) and on the new map-create route (Milestone
  30).
- Frontend: extend the existing hand-rolled `useRoute.ts` (still no router library — this stays
  consistent with its explicit "deliberately not react-router-dom" design, just parses one more
  path shape) to recognize `/rlm-login`; a `useSession` hook backed by `GET /api/v1/auth/me` gates
  whether `App.tsx` ever renders an editor link or admin controls, and a logged-out visit to
  `/editor/*` redirects to `/rlm-login` instead of showing a 404-derived message.
- Remove `EDITOR_ENABLED` everywhere: `apps/api/src/config.ts`, `server.ts`,
  `deploy/docker-compose*.yml`, `deploy/.env.example`, and the frontend's 404-as-"not enabled"
  handling in `EditorApp.tsx`/`apiJson.ts`.

Acceptance: logged-out, the app shows only the public view with zero editor/admin affordances,
and `/editor/*` (page or API) redirects/401s; logging in at `/rlm-login` grants editor access
that survives a refresh until logout or TTL; grepping the repo for `EDITOR_ENABLED` finds
nothing.

**Flag for the owner**: bcrypt + Redis-session is the smallest coherent option given today's
stack, but it's a real design decision — say now if Tailscale-only, OIDC, or something else is
preferred instead, before this gets built.

</details>

## Milestone 30 — create multiple maps; landing page (map list + search) `[done — 2026-09-13]`

Owner request: the ability to add more maps, and a new default page showing every current map in
a left-hand list with a CRS/TIPLOC/STANOX search box on the right (Milestone 31).

The DB/API layer already supports multiple maps cleanly — `map`/`map_version` are already keyed
per-map with no singleton assumptions, and `GET /api/v1/maps` already lists every current map with
its live-data status. The only real gap is **creating** one: nothing outside test fixtures ever
inserts a `map` row today; every "create a map" seen in the repo is a direct SQL insert in a test.

Planned approach:

- `POST /api/v1/editor/maps` (admin-only — Milestone 29's `requireRole("admin", ...)`, the same
  encapsulated-scope pattern `/api/v1/admin/*` already uses in `server.ts`): creates the `map` row
  (slug + name) and an initial empty `map_draft` for it.
- The web app's `/` route stops being `MapView` hardcoded to `LANCASTER_MAP_SLUG`
  (`apps/web/src/App.tsx`) and becomes the map-list + search landing page; a chosen map moves to
  `/map/:slug` and (admin-only) `/editor/:slug` — again just extending `useRoute.ts`'s parser, no
  router library added.
- Left panel renders `GET /api/v1/maps`'s existing list as clickable entries. An admin-only
  "+ New map" control (visible only when logged in) opens a small name/slug form against the new
  create route and drops the admin straight into that map's editor.
- `VITE_LANCASTER_MAP_SLUG` retires once nothing hardcodes it — Lancaster becomes just one entry
  in the list, not special-cased.

Acceptance: a logged-in admin creates a new empty map from the landing page and lands in its
editor; a logged-out visitor sees the map list (no create control) and can open any published
map; existing Lancaster links/behavior keep working unchanged.

**Status: implemented.**

- `POST /api/v1/editor/maps` (`apps/api/src/routes/editor/createMap.ts`) — admin-only, registered
  in its own `requireRole("admin", ...)`-gated Fastify scope in `server.ts` (the same
  encapsulated-scope pattern as `routes/admin/users.ts`, one level below the `editor`-role-gated
  scope the rest of `/api/v1/editor/*` shares, since this one route needs a stricter gate). Body
  `{ slug, name }`; `400 VALIDATION_ERROR` for a malformed slug (`^[a-z0-9]+(-[a-z0-9]+)*$`) or
  missing name, `409 DUPLICATE_SLUG` for an existing one. Inserts the `map` row, then calls the
  existing `getOrSeedDraft` to seed its initial blank draft in the same request — "create a map"
  is one admin action, not two.
- `apps/api/src/editor/draftStore.ts`'s `getOrSeedDraft`/`blankDocument`: a slug with a `map` row
  but no published version yet (exactly the state `createMap.ts` leaves it in) now seeds its blank
  draft named after that map, not the bare slug — the one behavior change needed so a freshly
  created map's editor doesn't show "lancaster"-style placeholder naming.
- Web: `useRoute.ts` gained `/map/:slug` and `/editor/:slug` (plus an `editorPicker` case for a
  bare `/editor`, which `App.tsx` immediately redirects to `/`); `App.tsx`'s `/` route is now the
  new `LandingPage.tsx` instead of `MapView` hardcoded to `VITE_LANCASTER_MAP_SLUG` (removed
  entirely — nothing hardcodes it anymore). `LandingPage.tsx`: fetches `GET /api/v1/maps`, renders
  each as a row linking to `/map/{slug}`; an editor-or-admin session gets a per-row "Edit" link to
  `/editor/{slug}`; an admin session additionally gets a "+ New map" form (name + auto-slugified,
  editable slug) posting to the new create route and navigating straight to the new map's editor
  on success. The top-nav's slug-less "Editor" link is gone (editing now always starts from a
  specific map, via the landing page's own per-row link); the "Live map" link is renamed "Maps"
  and now points at the landing page rather than directly at Lancaster.
- The right-hand CRS/TIPLOC/STANOX search box is deliberately not built here — nothing to search
  against yet (`GET /api/v1/places/search` is Milestone 31). Also out of scope: an unpublished
  (never-yet-published) map has no way back into its own editor except the URL an admin was
  already dropped into on creation — it won't appear in the landing list until its first publish,
  since `GET /api/v1/maps` only ever listed currently-effective versions; not a regression (nothing
  before this milestone could create an unpublished map at all), but worth an "in-progress drafts"
  affordance if that turns out to matter in practice.
- Tests: `apps/api/src/routes/editor/createMap.integration.test.ts` (create, validation, duplicate
  slug, seeded-draft naming); a new `drafts.integration.test.ts` case for the pre-existing-map-row
  seeding path; `apps/web/src/useRoute.test.ts`; `apps/web/src/LandingPage.test.tsx`; `App.test.tsx`
  updated for the removed "Editor" nav link and the renamed "Maps" link.

**Production incident, same day (2026-09-13), root-caused and fixed within the hour:** this
milestone's landing page was the first thing to ever call `GET /api/v1/maps` from a live browser
(the old `/` route went straight to `/definition`/`/state` for the hardcoded Lancaster slug, never
`/maps` itself). That endpoint's `liveDataStatus` (`apps/api/src/lib/mapVersion.ts`, shared with
`/state`/`/live`'s quality flag) ran `select max(event_at) from td_berth_event where td_area =
any($1::text[])` with no time bound — Postgres's single-equality MIN/MAX index rewrite doesn't
apply to a multi-value `= ANY(array)` predicate, so this scanned every historical row for the area
across the full nationwide retention window. A few page reloads stacked up several multi-minute
scans and exhausted the API's 10-connection Postgres pool, taking the whole site down (10s
connection-acquire timeouts on every other route too, not just `/maps`) — this had been a latent
bug since Milestone 6, just never exercised by real traffic until this milestone gave it a caller.
Restored service by restarting `railway-live-map-api-1` (drops the stuck connections; the
alternative of `pg_terminate_backend`-ing the individual queries was blocked by the auto-mode
permission classifier as a production-database action, so the owner chose the container-restart
option instead). Root-caused and fixed the same session: `liveDataStatus` now bounds its main
query to the last 24 hours (`LIVE_STATUS_LOOKBACK_MS`) — enough to cover the real "hours-stale
heartbeat" production case from 2026-08-09 with room to spare — and only falls back to a cheap
`exists(...)` check (which short-circuits at the first match regardless of table size, unlike
`max()`) to distinguish "genuinely never observed" (`unknown`) from "real history, just older than
the window" (`stale`) in the rare case nothing turns up in the bounded window. New test:
`mapVersion.integration.test.ts`'s "reports stale (not unknown) when the only history is older
than the lookback window" locks in that distinction. Standing rule reaffirmed (this is the same
class of bug Milestone 15 step 6 already fixed once for `/td/areas`): every query against a table
that grows without bound needs an explicit range or a rollup, with no exceptions for "it's just a
freshness check."

**Follow-up (2026-10-19): bounded was still not cheap.** The bounded `max(event_at) … where
td_area = any($1) and event_at >= now() - 24h` still read every event in the window. For
`winsford-crewe`'s six areas that is ~48k index entries with heap fetches: 37k buffers, ~210 ms
warm, seconds when cold. It ran once per map on the landing page and once per live `/state`. The
production API logs showed `GET /api/v1/maps` at p50 306 ms, with 5.8 s and 7.5 s outliers.
`liveDataStatus` now asks each area for its single newest row instead (`unnest` + `lateral (…
order by event_at desc limit 1)`). That walks the `(td_area, event_at)` index backwards one entry
per area. Measured on production with real parameters: ~100 buffers, 2.6 ms, identical answers.
The 24 h bound and the `exists(...)` fallback are unchanged. New integration test: "takes the
newest event across every area, not just the first area's newest".

## Milestone 31 — place identifiers on labels + nationwide CRS/TIPLOC/STANOX search `[done — 2026-09-13]`

Owner request: label elements get the same CRS/TIPLOC/STANOX identifiers stations already carry
(so junctions are searchable by name too, not just stations), and the landing page's search box
finds any of them and jumps to the map that covers it.

`StationElementSchema` already has optional `crs`/`tiploc`; `LabelElementSchema` has neither
today. Nationwide location data is already ingested and indexed — `location_reference`
(CORPUS-sourced: `tiploc` unique, plus `stanox`/`crs`/`name`) needs no new ingestion for this.
There is currently no search endpoint anywhere in the API.

Planned approach:

- `packages/map-schema`: add optional `tiploc`/`stanox`/`crs` to `LabelElementSchema` (and add
  the missing `stanox` to `StationElementSchema` for consistency while touching this).
- `PropertyPanel.tsx`: expose the new fields for labels (and the added one for stations).
- Compiler (`compileMapDocument`): build a place-binding index alongside the existing
  `berthBindingIndex` — every station/label with a crs/tiploc/stanox becomes an entry in a new
  `map_place_index` table (parallel to `map_binding_index`), written at publish time.
- `GET /api/v1/places/search?q=` (public): matches against `location_reference` by name/CRS/
  TIPLOC/STANOX, left-joined against `map_place_index` across every currently-effective
  `map_version` so each result carries whichever map (if any) currently covers it.
- Search results with a covering map are clickable straight to `/map/:slug`, centered on that
  element if practical; results with no covering map show as inert ("not on any published map
  yet") — consistent with the project's existing principle that map scope never gates capture, but
  it can obviously gate what's dicoverable through a map-jump search.

Acceptance: tagging a junction label with a TIPLOC/CRS/STANOX and publishing makes it findable by
that identifier or by name from the landing page; an identifier with no covering map yet degrades
gracefully instead of erroring.

**Status: implemented.**

- `packages/map-schema/src/document.ts`: `LabelElementSchema` gains optional `crs`/`tiploc`/
  `stanox` (metadata only, not rendered — same as a station's); `StationElementSchema` gains the
  missing `stanox` (already had `crs`/`tiploc`).
- `packages/map-schema/src/compiler.ts`: `CompiledMapBundle.placeBindingIndex` — every station/
  label with at least one identifier, built alongside `berthBindingIndex`/`sBitBindingIndex` in
  `compileMapDocument`.
- Migration `0030_map_place_index.sql`: `map_place_index` (map version, element id/type, tiploc/
  stanox/crs — at least one required), parallel to `map_binding_index` but with no uniqueness
  constraint (a discovery/search index, not a routing-correctness-critical one).
  `packages/map-publish/src/mapPlaceIndex.ts`'s `insertMapPlaceIndexRows` populates it; wired into
  `publishMapVersion.ts` right after `insertMapBindingIndexRows`. No backfill command — none of the
  currently-published maps had a tagged station/label yet (see the table's own doc comment in
  `docs/DATA_MODEL.md` if that changes).
- `GET /api/v1/places/search?q=` (`apps/api/src/routes/places.ts`, public, registered alongside
  `GET /api/v1/maps`): matches `location_reference` by name/CRS/TIPLOC/STANOX, left-joined against
  `map_place_index` restricted to each map's currently-effective version (an aggregate `group by`
  - `array_agg(...) filter (...)` collapses a location matching both a current and a historical
    `map_place_index` row down to the current one). `location_reference` is CORPUS's bounded,
    nationwide-but-finite location list — not the kind of ever-growing event table the Milestone 30
    incident (and Milestone 15 step 6 before it) was about, so the `ilike` scan here needed no special
    indexing.
- Web: `PropertyPanel.tsx` gained the CRS/TIPLOC/STANOX fields for `label` and the STANOX field for
  `station`. `MapRenderer.tsx` gained `centerElementId` (+ exported `elementCenterPoint` helper):
  set once at mount, it centres the initial view on that element instead of the remembered/default
  view (silently ignored for an unknown id or a points-based `trackPath`/`platform`).
  `MapView.tsx`/`App.tsx` thread a `?center=<elementId>` query param on the `/map/:slug` route
  through to it. `LandingPage.tsx` gained a right-hand search column: debounced as-you-type
  `GET /api/v1/places/search`, a clickable result (`/map/{slug}?center={elementId}`) when a map
  covers it, an inert "not on any published map yet" row when not.
- Tests: `document.test.ts`/`compiler.test.ts` (new schema fields, `placeBindingIndex` build/skip);
  `publishMap.integration.test.ts` new `map_place_index` describe block;
  `apps/api/src/routes/places.test.ts` (unit) + `places.integration.test.ts` (real join, including
  the superseded-version exclusion); `MapRenderer.test.tsx` (centering + `elementCenterPoint`);
  `PropertyPanel.test.tsx` (new label fields); `LandingPage.test.tsx` (search debounce, covering/
  inert results, click-through, clearing the query). `pnpm run build:libs`, `pnpm -r typecheck`,
  `pnpm run lint`, `pnpm run format:check` and the full unit suite all green.
- Known limitations: search matches via `ilike '%q%'` on all four columns (no ranking/relevance —
  first match order is `lr.name`); no pagination beyond the flat `limit` cap; centering only
  applies to the live map view, not historical playback.

## Milestone 32 — boundary elements link to the adjacent map `[done — 2026-09-13]`

Owner request: clicking a boundary label on the public map jumps to the corresponding boundary on
the adjacent map.

The schema already had this half-built: `BoundaryElementSchema` carried optional
`adjacentMapSlug`/`direction` fields with no consumer anywhere yet.

**Plan revised mid-milestone (owner, 2026-09-13):** the original approach below assumed matching
boundary **names** on both sides as the correspondence convention. The owner flagged that this
doesn't hold — real signalling boundaries are typically named from each side's own perspective,
so the same physical crossing can be one map's "Carlisle PSB" and the other map's "Preston PSB".
Implemented instead with an explicit author-entered `adjacentBoundaryName` field (see below) —
same shape as the already-manual `adjacentMapSlug` (a slug/name the author types in, not picked
from a live cross-map list).

~~Planned approach: treat matching boundary names on both sides as the correspondence convention
(the same real signalling-area boundary, named identically by the author on each map) rather than
adding a new linked-boundary-id field.~~ — superseded, see above.

Acceptance: two maps sharing a boundary, each with a boundary element pointing `adjacentMapSlug`
at the other and `adjacentBoundaryName` naming the corresponding boundary as authored _there_, let
a viewer click through and land near the right spot even when the two sides use different local
names; a boundary with no `adjacentMapSlug` (or no matching name on the target) behaves exactly as
today — an inert marker, never a hard error.

**Status: implemented.**

- `packages/map-schema/src/document.ts`: `BoundaryElementSchema` gains optional
  `adjacentBoundaryName` — the name this same boundary is called on the adjacent map, not assumed
  to equal this element's own `name`.
- `packages/map-schema/src/compiler.ts`: `CompiledMapBundle.continuationLinks` (previously built
  but unconsumed) now also carries `name` and a resolved `adjacentBoundaryName` (falling back to
  the element's own `name` when the author left it unset — the "two sides happen to coincide"
  case).
- Web: `MapRenderer.tsx` makes a boundary element with `adjacentMapSlug` clickable (pointer
  cursor), navigating via `useRoute.ts`'s `navigate()` to
  `/map/<adjacentMapSlug>?boundary=<adjacentBoundaryName ?? name>`. `App.tsx` reads the new
  `?boundary=` query param alongside Milestone 31's `?center=` and threads it to `MapView.tsx` as
  `centerBoundaryName`; `MapView.tsx` resolves it, once the target map's bundle has loaded, to that
  map's own boundary element of the matching `name` and passes the resolved id through as the
  existing `centerElementId` prop — no match (stale/renamed boundary) just falls back to the
  remembered/default view. `PropertyPanel.tsx` gained the "Adjacent boundary name" field for
  `boundary` elements, with a hint explaining the naming-differs-per-side reality using the
  Carlisle/Preston PSB example.
- Tests: `document.test.ts` (new field parses); `compiler.test.ts` (`continuationLinks` carries
  `name`/resolved `adjacentBoundaryName`, explicit value overrides the element's own name);
  `MapRenderer.test.tsx` (click navigates using `adjacentBoundaryName` over `name`, falls back to
  `name` when unset, inert with no `adjacentMapSlug`); `MapView.test.tsx` (resolves `?boundary=` to
  the matching local element and centres, falls back to the default view with no match, no error);
  `PropertyPanel.test.tsx` (new field commits independently of the element's own Name).
  `pnpm run build:libs`, `pnpm -r typecheck`, `pnpm run lint`, `pnpm run format:check` and the full
  unit suite all green (pre-existing unrelated gap: `packages/protocol` has no `vitest.config.ts`,
  so `pnpm -r test` fails to start that one package — untouched by this milestone).
- Known limitations: correspondence is entirely author-maintained (no cross-map validation that an
  `adjacentBoundaryName` actually exists on the target map, or that the link is reciprocated) —
  authoring errors degrade to "no centering", never a crash, per the acceptance criteria; matching
  is an exact string comparison on `name` (no normalization/case-insensitivity).

**Follow-up, same day (owner request): the dedicated `boundary` element type folded into
`label`.** The owner didn't want a separate element type for this at all — a boundary link is now
just a `label` with `adjacentMapSlug`/`adjacentBoundaryName`/`direction` set, rendered in the
normal label style (no circle marker), matching the owner's stated preference. `LabelElementSchema`
gained the three fields; `compileMapDocument`'s `continuationLinks` and `MapRenderer`/`MapView`'s
click-through and `?boundary=` resolution now recognize either a `label` or the legacy `boundary`
type; `validateDraftInContext`'s unknown-adjacent-map check does too. The `boundary` type/tool is
otherwise unchanged from above — kept parseable/renderable (schema, renderer, editor Properties
panel) but no longer offered in `ToolPalette.tsx`/`EditorCanvas.tsx`'s tool list, since real
production data already existed: the live `lancaster` (v64) and `mroc-blackpool` (v3) published
versions, and both maps' current drafts, had genuine `boundary` elements at the time of this
change — CLAUDE.md rule 11 (published versions immutable) means those are left exactly as they
were rather than rewritten; the two drafts (still editable, unpublished) were left as-is too
rather than hand-edited outside the normal editor flow — next time the owner touches that area in
the editor, recreating it as a label takes seconds now that the fields live there. Tests: new
cases in `document.test.ts`, `compiler.test.ts` (label-sourced link, explicit exclusion of an
unlinked label/boundary from `continuationLinks`), `MapRenderer.test.tsx` (label click-through
keeps the plain-text style, no `<circle>`), `MapView.test.tsx` (`?boundary=` resolves to a label
too), `PropertyPanel.test.tsx`, and `validate.integration.test.ts` (label-carried
`adjacentMapSlug` blocks on an unknown target the same way the legacy type does) — the last run
against a disposable Postgres (`packages/database`'s migrate CLI against a throwaway container),
not production. `pnpm run build:libs`, `pnpm -r typecheck`, `pnpm run lint`, and the full unit
suite green.

**Second same-day follow-up (owner request): rename a map's name/slug, and delete a map.** Admin
UI/API alongside Milestone 30's create-map flow, not previously possible without hand-editing the
database. `apps/api/src/routes/editor/manageMap.ts` (registered in `server.ts`'s existing
admin-gated `adminMapScope`, alongside `createMap.ts`): `PATCH /api/v1/editor/maps/{slug}` (body
`{name?, slug?}`, at least one required) renames, keeping `map_draft`'s own denormalized `slug`
column and `canonical_document.map.id`/`map.name` in sync in the same transaction so the editor's
Properties panel and the next publish see the new values too — `409 DUPLICATE_SLUG` on a
collision, original left untouched; `DELETE /api/v1/editor/maps/{slug}` permanently deletes the
map, every `map_version`, the `map_draft` and its revision history, and the derived
`map_binding_index`/`map_place_index`/`map_state_snapshot` rows, as one manual-cascade transaction
(none of these FKs are `ON DELETE CASCADE` — deletion is meant to be rare and deliberate) — never
touches nationwide TD/TRUST/etc. event tables (CLAUDE.md rule 17: a map's absence must not affect
capture/history for its area). `LandingPage.tsx` gained per-row Rename (inline name/slug form,
admin-only like the existing "+ New map" control) and Delete (two-click confirm — first click arms
a "Confirm delete"/"Cancel" pair, second actually calls the API) controls. Known limitation:
renaming a slug changes the map's public URL and is not propagated to anything that already linked
the old one (a bookmark, or another map's `label.adjacentMapSlug` cross-reference) — same
"falls back to no centering, never errors" tolerance Milestone 32 already relies on for a stale
link, not a new gap. Tests: `apps/api/src/routes/editor/manageMap.integration.test.ts` (rename
name-only/slug/both, duplicate-slug rejection, 404s, delete cascades draft+revisions, explicitly
asserts `td_berth_event` row count is unchanged by a delete) and two new cases in
`server.integration.test.ts` (role gating for both routes, end to end through a real login) — all
run against the same disposable Postgres (this time with a matching disposable Redis alongside it,
since `server.integration.test.ts` exercises real sessions) rather than production;
`LandingPage.test.tsx` (admin-only visibility, rename happy path + failure + cancel, delete confirm
flow + cancel). `pnpm -r typecheck`, `pnpm run lint`, `pnpm run format:check` and the full unit
suite green.

## Milestone 33 — author the Blackpool Line map (S-Class pilot) `[done — owner confirmed 2026-09-19]`

Completed by the owner: `mroc-blackpool` (M9, with 3 PX berths), 70 signal elements awaiting
Milestone 36's bindings. Original planning note kept below for history.

**The owner will build this map themselves in the editor, at their own pace, and report back when
it's done — not a Claude task.** Confirmed 2026-09-13: this stays parked until the owner picks it
up; do not attempt it proactively. Listed here purely for planning continuity, not as work for
Claude to pick up: not a code milestone at all, and no editor/platform work is required to unblock
it once Milestones 29-32 land. One dependency that _used_ to
qualify this and no longer does: S-Class bit decoding was unimplemented when this was written, but
Milestone 36a shipped it and `td_s_bit_transition` has been populated since 2026-09-19 (Milestone
56 backfilled 14 days further). **Lancaster's signals will still render blank, for a different and
still-current reason:** CLAUDE.md rule 8 — Lancaster/Preston has no usable S-Class data at all, so
there is no bit to bind, whatever the decoder can do. Nothing here blocks authoring the map.

---

With 29-33 done, here is the rest of the existing backlog folded into a numbered plan, starting
with the resolver rebuild as requested. These are all pre-existing deferred items (see each for
its original source), just sequenced here rather than left as a flat list.

## Milestone 34 — rebuild the berth-run resolver `[done — 2026-09-13]`

Reinstates CLAUDE.md rules 5 and 7, held in abeyance since ADR 0002 (2026-09-01) removed the
original resolver. Rebuilt on top of garner's mirrored data instead of RLM's own.

**Design, per docs/adr/0006 (spikes run against the real operator infrastructure before writing
any code):**

- Spike 1 — queried the operator's live openrail-eps MariaDB directly (read-only `rlm_bridge`
  grant): garner's `td_states` (47,310 rows, `k`/`v` keyed by `<td_area><berth>` → current
  headcode) is its own live TD state cache, **not** a trust_id/schedule link, and no `livesig`
  table exists at all — it's a web UI feature name, not stored data. No shortcut available; the
  correlation has to be built. This also corrects the plan text as it stood before this entry:
  garner's real `trust_activation` schema is only `(created, trust_id, cif_schedule_id,
deduced)` — no `deduced_headcode`/`deduced_headcode_status` columns exist anywhere in garner's
  database; that detail was aspirational, not real.
- Spike 2 — RLM's own `smart_berth_step` mirror has real coverage: 33,052 rows nationwide across
  194 TD areas; `PX` (Preston, containing Lancaster) specifically has 423 rows, 100% carrying a
  `stanox`. One real wrinkle, not a data problem to paper over: a berth code can carry more than
  one STANOX (`PX` berth `0491` has 3) — treated as a set throughout, not forced to one.
- Candidate generation: `cif_schedules` matching the berth's TD headcode and running today,
  **position-scoped** to a TIPLOC set derived from the berth's SMART STANOX(es) via
  `location_reference` — closing the false-positive risk of a same-headcode schedule running
  somewhere else in the country entirely (rule 5's whole point). Only when a berth has no SMART
  coverage at all does the search fall back to the unscoped nationwide headcode match — never
  because the scoped search itself came back empty, which is real information, not a reason to
  widen.
- `matchBasis` tiers (ADR 0004 D7's already-decided ranking, `station_berth_timetable` excluded —
  that's Milestone 35's no-headcode-at-all case): `trust_activation` (exactly one position-scoped
  candidate activated today) > `stp_precedence` (else, pure STP precedence among them) >
  `headcode_only` (the unscoped fallback, explicitly the weakest tier regardless of which internal
  rule picked the winner within it — position-scoping, not the tie-break method, is what the
  ranking is about).
- Stays **query-time only** — no persisted resolution table, no daemon, no WS delta. Deliberate:
  ADR 0002 removed the original resolver specifically for the operational fragility that shape
  caused (see `[[resolver_version_bump_incident]]`); reintroducing it here would just rebuild the
  same failure surface.

**Status: implemented.**

- `packages/domain/src/schedule/resolveRunMatch.ts` (+ `resolveStpPrecedence.ts`'s newly exported
  `candidatesRunningOn`): the pure tiered decision function, unit-tested independent of the DB —
  `trust_activation` tier checked first among candidates actually running today, ties at either
  tier reported `ambiguous` with the full tied set, never a guess.
- `apps/api/src/routes/currentRun.ts`: rewritten to position-scope via `smart_berth_step` →
  `location_reference` before querying `cif_schedules`, call `resolveRunMatch`, and relabel an
  unscoped-fallback result as `headcode_only` regardless of its internal basis. Response gains
  `matchStatus`/`matchBasis`/`positionScoped`; `effective.selectedBy` is removed (superseded by
  the top-level `matchBasis`, single source of truth); `note` is now tier-specific plain language.
- `apps/web/src/map/RunPopup.tsx` updated to the new response shape. `apps/web/src/map/
MapRenderer.tsx`'s berth click was re-enabled (`clickEnabled = true`) — it had been temporarily
  disabled 2026-09-12 specifically pending this rebuild, per that session's own comment.
- CLAUDE.md rules 5 and 7 updated from "held in abeyance" to reinstated; rule 6 updated to note
  the activation link is now the actual top-priority tier, not just a same-day tie-break.
- Tests: `resolveRunMatch.test.ts` (7 cases, pure); `currentRun.integration.test.ts` gained a
  `describe("position scoping")` block (excludes an elsewhere-calling same-headcode schedule,
  ambiguous when two position-scoped candidates tie, activation beats STP among scoped
  candidates, stays unmatched rather than falling back when the scoped search is empty) alongside
  updates to the five pre-existing cases (`selectedBy` → top-level `matchBasis`, note text); `Run
Popup.test.tsx` and `MapRenderer.test.tsx` updated to the new shape, and the two `it.skip` popup
  tests un-skipped now that the click is re-enabled — all pass. Integration tests run against a
  disposable Postgres (`packages/database`'s migrate CLI against a throwaway container), not
  production. `pnpm run build:libs`, `pnpm -r typecheck`, and the full unit suite green.
- Known limitations: `station_berth_timetable` (no headcode at all) is explicitly out of scope,
  Milestone 35's job; TIPLOC/STANOX matching is exact (no distance-radius fuzziness); a berth
  with SMART coverage that happens to be wrong or stale degrades to `unmatched` rather than a
  guess, by design, but could show as "no match" for a real train more often than the old
  unscoped behavior did in that edge case — an accepted trade for closing the false-positive risk.

## Milestone 35 — station-berth schedule deduction `[done — 2026-09-13]`

ADR 0004 D7's already-designed extension to Milestone 34. Both prerequisite spikes were actually
run as part of Milestone 34's own ADR 0006 (not repeated here): garner's `td_states` is not a
usable shortcut, and SMART berth→STANOX coverage is real and usable.

**Scope corrected by the owner before implementation** (docs/adr/0006's addendum has the full
back-and-forth): the plan text above described "no TRUST activation at all" as the trigger, but
the real target scenario is different — a signaller interposes a TD headcode whenever the train
is **physically present**, routinely hours before its scheduled departure (stabled overnight, or
early for its next working). A headcode is always present; what's missing is TRUST evidence and
a clean STP-precedence winner. Two candidate designs were proposed and rejected in conversation
before landing on the final one — see the ADR addendum for why a fixed ±5 minute window and a
"drop already-passed times" filter both fail on real scenarios (early interpose, and running
late, respectively).

**Final design**: when a berth is position-scoped (a known station, Milestone 34's SMART-derived
STANOX/TIPLOC) and STP precedence alone leaves more than one tied candidate, pick whichever
candidate's scheduled calling time at that station is closest to _now_ — not to when the berth
was entered, and with no "already passed" exclusion, since there's no real-time evidence at this
tier to distinguish "finished" from "running late". Exactly one closest → matched
(`station_berth_timetable`, the enum's already-agreed rank between `stp_precedence` and
`headcode_only`); more than one exactly tied → stays ambiguous, never a guess.

**Status: implemented.**

- `packages/domain/src/schedule/stationBerthTiming.ts` (new, pure): `parseCifTimeToMinutes` (CIF
  `HHMM`/`HHMMH`), `circularDiffMinutes` (wraps at the day boundary), `closestToNow` (returns
  every exactly-tied candidate, never guesses).
- `packages/domain/src/schedule/resolveRunMatch.ts`: gained an optional `timing` parameter —
  when given, tries `station_berth_timetable` before falling back to the plain `stp_precedence`
  ambiguous result; when omitted, behaves exactly as Milestone 34 left it.
- `apps/api/src/routes/currentRun.ts`: fetches each position-scoped candidate's best
  (closest-to-now) calling time at the scoped TIPLOCs — only when position-scoped, since an
  unscoped (`headcode_only`) search has no station to time-match against. New
  `londonMinutesSinceMidnight` helper for "now" in the same units. No migration — reuses the
  `cif_schedule_locations` columns Milestone 34 already joins.
- Tests: `stationBerthTiming.test.ts` (12 cases), new `resolveRunMatch.test.ts` cases covering
  early-interpose, running-late, exact-tie and "STP already resolved, timing never consulted";
  `currentRun.integration.test.ts` gained a `describe("station_berth_timetable tier")` block
  (seeds schedule times relative to real current London wall-clock time, since the route's `now`
  isn't injectable) plus a fix to an existing Milestone 34 test whose fixed `"0900"`/`"1000"`
  seed times were no longer neutral once this tier could resolve them — run against a disposable
  Postgres, not production. `pnpm -r typecheck`, `pnpm run lint`, `pnpm run format:check` and the
  full unit suite green.
- Known limitation, carried over from Milestone 34: the author-supplied `berth.crs`/`stationId`
  schema hooks (ADR 0004 D6/D7) are still not consulted as an additional station-identity source
  — only SMART-derived STANOX. A berth with no SMART coverage gets no `station_berth_timetable`
  tier regardless of map-authored CRS metadata.

**Third same-day follow-up (owner request): role-gated popup content, and real unit/stock
allocation.** Full detail in docs/adr/0006's own addendum; summary here.

- An anonymous visitor (no session cookie — the public map itself still needs no login) gets no
  popup content at all unless the berth is a **solid match** (`matched`, and not the weakest
  `headcode_only` tier) — anything else `404 NO_PUBLIC_DETAIL`s and the popup closes itself
  quietly. On a solid match, anonymous visitors get a reduced, departure-board-style view
  (headcode, origin/destination, calling points, operator) — never TRUST IDs, CIF schedule IDs,
  the `deduced` flag, or raw movement/variation data. A logged-in session (any role) always gets
  the full response exactly as Milestones 34/35 built it. Enforced server-side — the response
  shape differs per request, not just what the UI renders.
- Every visitor, regardless of login, now sees real unit/stock allocation for the matched train —
  mirrored from garner's `train_allocation` table (migration 0031, verified against the real
  operator instance: 383,882 rows at the time of writing) via a new
  `runGarnerTrainAllocationSync` bridge sync (`apps/worker/src/garner/bridge.ts`), same cadence
  as TRUST. Unlike the epoch-INT-keyed tables Milestone 34 already mirrors, this table's
  timestamps are real garner DATE/DATETIME columns — mapped straight across, watermarked by
  garner's own auto-increment `id`.
- Tests: a new `describe("public/anonymous access")` block in `currentRun.integration.test.ts`
  (404s for ambiguous/unmatched/headcode_only when anonymous, the reduced shape on a solid match,
  unit allocation identical for anonymous and authenticated requests) using an in-memory
  `FakeRedis` stand-in rather than a real Redis server; every pre-existing test in that file now
  authenticates via a small `authHeaders()` helper, since they exercise the full response and
  would otherwise silently start hitting the new anonymous path. `RunPopup.tsx` split into
  `FullEffectiveDetail`/`PublicEffectiveDetail` components so TypeScript's discriminated-union
  narrowing actually applies. All run against a disposable Postgres, not production.
  `pnpm -r typecheck`, `pnpm run lint`, `pnpm run format:check` and the full unit suite green.

**Fourth same-day follow-up (bugs found in production the same day this shipped):**

1. **Migration 0031 never ran on production.** Watchtower auto-deploys new images but nothing
   runs pending migrations, so `train_allocation` didn't exist yet — every `current-run` request
   500'd (`relation "train_allocation" does not exist`). Fixed by running `migrate` by hand
   (production infra has no auto-migrate step; this is a known gap, not fixed here).
2. **Overnight-crossing schedules had their calling points sequenced tail-first.** `syncCif
ScheduleLocations` (`apps/worker/src/garner/bridge.ts`) ordered by `sort_time` alone — a
   within-day clock value that resets after midnight — so a schedule that runs past midnight got
   its post-midnight calling points sequenced _before_ its pre-midnight ones (reproduced against
   real headcode 9M63/UID W33240: Northampton/Courteenhall/Euston, all next-day, were sequencing
   ahead of Glasgow/Motherwell/Carlisle). Fixed by extracting a pure `sequenceScheduleLocations`
   helper that sorts by `next_day` then `sort_time` (fixture-tested, `bridge.test.ts`), and
   one-time repairing the 36,092 already-mirrored schedules affected (1,118,183 rows) on
   production with a two-phase `seq_no` re-sequencing `UPDATE` — no other column touched, fully
   re-derivable from garner if ever needed.
3. **`unitAllocation: null` crashed the whole page (blank, needs a refresh).** `currentRun.ts`
   sent `null` (not `[]`, contradicting its own documented contract) whenever there was no
   `effectiveRow` — i.e. every `ambiguous`/`unmatched` berth. `RunPopup.tsx`'s
   `UnitAllocationSection` did `unitAllocation.length` unconditionally with no error boundary
   anywhere above it, so any unresolved berth blanked the page (reproduced against PX 0127/0133,
   both `unmatched` that day). Fixed server-side (`: []`, matching the documented contract) and
   defensively client-side (`!unitAllocation || unitAllocation.length === 0`). Regression tests
   added to both `currentRun.integration.test.ts` (unmatched and ambiguous cases assert `[]`) and
   `RunPopup.test.tsx` (a `unitAllocation: null` response renders without crashing).
4. **Owner request: the map's toolbar (map name, live status, playback button, "show empty
   berths") no longer floats over the map.** It was `position: absolute` over the top-left corner
   of `.map-page`, which — since the historical-playback panel (`.playback`) renders as the same
   flow-parent's first child — visually overlaid and blocked the playback panel's own "Historical
   playback"/"Return to live" row. Now a static, full-width bar (`.map-page__toolbar`, no more
   `position: absolute`) sitting in normal flow directly below the app header, which fixes both
   the requested layout change and the playback-overlay bug as one change. Verified visually
   (screenshot) against a standalone static harness reproducing the real markup/CSS, since no
   local backend was available to run the actual app.
5. **Owner request: no `note` field for anonymous/public popups.** Its "matched by TRUST
   activation/STP precedence/verify this" language is resolver-internal and only meaningful
   alongside `matchBasis`, which anonymous visitors never receive — kept on the full (logged-in)
   response only. `docs/API_CONTRACT.md`'s reduced-shape description updated to match.
6. **A unit reallocated by control during the day showed as multiple simultaneous units, not a
   replacement** (found 2026-09-15 against a real report: 1P09/W34091 showed 6 different 390s in
   one formation position). `train_allocation` is garner's append-only log of allocation _reports_
   — a reallocated position gets a brand-new row (new `id`/`message_id`), not an update to the old
   one; migration 0031's own comment assumed the latter ("one row per unit per formation").
   `queryUnitAllocation` selected every historical row for the train, not just the current one per
   position. Fixed with `distinct on (position) ... order by position, coalesce(reported,
synced_at) desc, id desc` — picks the most recently reported row per position; confirmed against
   the real production data behind the report (6 rows, one position, correctly reduces to the
   last-reported unit). `docs/API_CONTRACT.md`'s `unitAllocation` description clarified to say "the
   current unit," not just "one entry per unit."

Tests: `bridge.test.ts` (+3 `sequenceScheduleLocations` cases), `currentRun.integration.test.ts`
(+3 assertions: unmatched/ambiguous `unitAllocation`, anonymous `note` absence; +1 case for the
reallocation fix — three reports for one position, one for another, asserts only the
latest-per-position survives). Full worker/api/web unit suites green; `currentRun.integration.
test.ts` run against a disposable Postgres (SSH-tunnelled to a throwaway container, per
`docs/DEPLOYMENT.md`'s testing recipe) — all 20 cases pass. `pnpm -r typecheck` green for
`@railway/api` and `@railway/web`.
`pnpm -r typecheck` green for `@railway/api` and `@railway/web`.

## Milestone 36 — S-Class bit decoding and signal on/off display `[in progress — 36a/36b deployed, 36c implemented 2026-09-19]`

Long-standing gap _this milestone exists to close_ (state before 36a, now closed —
`td_s_bit_transition` has been populated by the live projector since 2026-09-19, and Milestone 56
backfilled it 14 days further): `td_s_bit_transition` is unpopulated, no verified decode
spec/fixture exists.
Needed for any map (Blackpool, Milestone 33, included) to show real signal on/off state rather
than permanently blank symbols — CLAUDE.md rules 9/10 (blank/on/off only, never inferred) still
apply once this lands. Unblocked by Milestone 33 (Blackpool map authored — 70 signal elements,
all currently unlabelled and unbound, M9 + 3 PX berth bindings).

### Verified facts (production data, 2026-09-19 — M8, M9, R1-R4)

- **Wire format.** `SF_MSG` = 1 byte (2 hex chars) at hex `address`. `SG_MSG` = 4 bytes (8 hex
  chars) starting at `address`, first byte first — confirmed: M9 `SG 04 = FEFFBFCF` → bytes
  04=`FE`, 05=`FF`, 06=`BF`, 07=`CF`, each a value SF independently reports for that address.
  `SH_MSG` = the **final 4-byte chunk of a refresh and carries real data** (M9 `SH 14` covers
  0x14-0x17; SF has been seen at 0x15 and 0x17) — not just a terminator.
- **Bit numbering**: bit 0 = LSB, bit 7 = MSB (SOP convention, Open Rail Data wiki).
- **Refresh cadence**: roughly every ~2h per area (M9: 13 refreshes/24h).
- **Volume**: ~5.1M S-Class messages/24h nationwide across 176 areas (M9 alone ~12.5k; R1 ~128k).
- **Signal-bit polarity**: the wiki defines a signal bit as "displaying its most restrictive
  aspect or not" — i.e. set = off, unset = on. M8's published signal bytes are ~always `00` across
  refreshes, consistent with that, but M8 byte 25 (0x19, S3037-S3048) sits at `66` most of the
  time — so polarity is **verified per binding** (existing `tdSBit.activeMeans`), never assumed
  globally.
- **Published definition tables disagree on byte radix**: the R3 wiki table uses hex addresses
  (`0A:0`); the M8 table uses **decimal** byte numbers (0-37 — its "25" is address 0x19).
  Community tables also contain errors (R3 lists `S3533` at both 1A:3 and 26:3). There is **no
  published M9 table** — its mapping must be derived by observation.
- **Existing bug to fix in 36a**: `td_s_current_state` is keyed on the message's `address`, so an
  SG's 4-byte word at address `04` overwrites the 1-byte SF value for byte `04` — current state is
  wrong in every area today.
- Nothing downstream consumes S-Class yet: `liveState.ts`/`reconstructState.ts`/snapshots
  hardcode signals to `blank`; the fast live projector skips S-Class; the editor has no `tdSBit`
  binding UI. The schema (`TdSBitBindingSchema`), compiler (`sBitBindingIndex`) and
  `map_binding_index` (`td_s_bit`) already support the binding.

### Owner decisions (2026-09-19)

1. **Feed gaps**: trust last-known byte state across a TD feed gap of **up to 5 minutes**; beyond
   that, every byte in the affected area(s) becomes `unknown` (blank) until re-confirmed by an SF
   covering it or the next refresh. Threshold configurable, default 300s.
2. **History**: populate `td_s_bit_transition` **nationwide** (rule 17 — never scoped by maps).
3. **Identification aid**: the S-Class explorer may **suggest** candidate bits by correlating bit
   changes with nearby C-Class berth steps, for the owner to confirm manually. Authoring-time only
   — displayed state is always the raw bit. Recorded as a rule-10 clarification in
   `docs/adr/0013-s-class-decoding-and-signal-identification.md`.
4. **Scope**: only signal on/off is bound and rendered in M36. Routes, points, track sections,
   TRTS and level crossings are stored as bits and may be _defined_ (kind recorded), but map
   rendering of them (level crossings and routes are planned) is a later milestone with its own
   ADR — PROJECT_SPEC §10's MVP exclusions stand until then.

### 36a — decode and store (nationwide, map-independent) `[done — deployed 2026-09-19]`

- Pure `decodeSClassPayload` / `foldSClassEvents` in `packages/domain/src/td/sClass.ts` (domain,
  not `feed-parsers`, so the API can reuse the same decode for playback in 36b — rule 13):
  SF/SG/SH → per-byte values; a non-hex/wrong-length address or data, an unknown type, or an SG/SH
  chunk running past 0xFF is rejected with an error code, never repaired or dropped.
- Decoding runs inside the existing `project-td` batch (same transaction and checkpoint as
  `td_s_event`), not as a new projection — so no new daemon, no new nationwide
  `ingestion_sequence` index on `td_s_event`, and no berth-projection rebuild.
- `td_s_event` now records each event's outcome: `decode_status` `decoded` (with
  `decoded_bitset = {"bytes": {"04": 254, ...}}`) or `unsupported` + `decode_error_code`, plus
  `decode_version`. Rows written before 36a stay `raw_only`.
- `td_s_current_state` rows written by the decoder use **`projection_version = 2`**
  (`TD_S_STATE_PROJECTION_VERSION`), keyed per byte, with `byte_value`, `decoded_bitset` (8
  booleans, index = bit), `source_kind` and `last_refresh_at`, behind a monotonic
  `source_ingestion_sequence` guard. The buggy version-1 rows are left untouched (nothing reads
  them; deleting them needs owner approval).
- `td_s_bit_transition` (version 2): first sight of a byte records all 8 bits with
  `previous_value = null` (so bit state at T = latest transition at or before T); afterwards only
  changed bits, tagged `update` (SF) or `refresh` (SG/SH). Unique
  `(projection_version, source_event_id, address, bit_index, event_at)` makes replay a no-op.
  Refresh mismatches (missed SFs) and decode failures are counted and logged by
  `project-td-daemon` as `{"event":"project-td.s-class",...}`.
- `--rebuild` clears and regenerates the version-2 rows along with everything else.
- Migration `0036_s_class_decoding.sql` (numbered to avoid `gps-berths`' `0035`): additive only —
  nullable columns on `td_s_event` (no rewrite), columns on the small `td_s_current_state`, NOT NULL
  columns + unique index on the (empty) `td_s_bit_transition`. Backward compatible with the
  pre-36a code, so it must be run **before** this code deploys.
- **Tests**: 21 domain unit tests incl. a real M9 fixture (58 messages, 2026-09-18 19:21-19:24
  UTC) proving refresh + 46 SFs fold to exactly the next refresh; 6 new/updated projector
  integration tests (per-byte SG, transitions + replay, refresh mismatch, malformed retained,
  rebuild regenerates identically).
- **Not done / deferred**: history before deployment is not decoded — only a full `--rebuild`
  reaches it (a targeted S-Class-only backfill of the ~160M existing rows is a follow-up, to be
  sized first). **Storage**: ~5M transitions/day nationwide ≈ ~1 GB/day (~35 GB/month) estimated;
  production had 125 GB free (75% used) on 2026-09-19 with the DB already growing ~100 GB/month —
  owner to confirm before enabling.
- **Acceptance**: replaying real M9 fixtures yields byte state equal to the next SG/SH refresh ✅;
  rebuild is idempotent ✅; every transition keeps lineage to its source event ✅; unit tests for
  each malformed case ✅; `td_s_current_state` no longer mixes word/byte values ✅.

### 36b — live, playback and freshness `[done — deployed 2026-09-19]`

As built (deviations from the draft above are marked **changed**):

- **Pure rules in `packages/domain/src/td/signalState.ts`**: `signalStateForBit` (bound bit +
  `activeMeans` → on/off; no `activeMeans` → blank), `detectReceiveSilences`, `sByteTrustedAt`
  and `resolveSignalStates`, plus `computeSignalStates` behind a small `SignalFactsPort` whose
  queries live in `packages/database/src/signalFacts.ts`. Live state, `/state?at=` and
  `snapshot-maps` all run that one sequence of steps (rule 13).
- **Freshness — changed**: no `valid_since` column and no session-table gap detection
  (`feed_connection_session.last_frame_at` is never written; a killed process never records
  `disconnected_at`). Instead `project-td` records every TD _receive_ silence over 5 minutes as a
  nationwide `feed_gap` row (`td_receive_silence`, idempotent — migration `0037`). A byte is
  untrusted once a silence that began at or after its confirming event (compared by ingestion
  sequence) has lasted more than 5 minutes; the newest received TD row counts as an ongoing
  silence. These rows also surface in every map's `quality.gaps` (this is the minimal slice of
  Milestone 37 — M37 still owns general reconnect gap rows).
- **Byte facts**: the latest decoded `td_s_event` stating the byte at or before T, within a 6 h
  lookback (areas refresh ~2-hourly) — one index seek per bound byte. Pre-36a history is
  `unknown` (blank), never guessed.
- **Live — changed**: signal deltas come from both live publishers (`ingest-td` inline +
  `projector-td-live`), not just the fast projector, because a client drops its socket on any
  sequence regression and the inline path is ahead. `signal.updated` is only sent when a signal's
  state changes (per-process memory + the existing per-key Redis watermark). Live snapshots
  overlay raw S-Class rows newer than the history checkpoint so they're never behind the deltas
  that follow; if the history projector is >20k rows behind, every signal is blank.
- **Feed-gap resync**: `projector-td-live` detects silences too and sends
  `resync.required { reason: "feed_gap" }` to maps with signal bindings; the WS route forwards it
  and closes, and the client re-snapshots.
- **Also fixed — pre-existing bug**: live deltas for one frame were published in `(td_area,
berth)` order (the fold's lock order), not sequence order, so a frame changing several bound
  berths could regress the sequence and force a client reconnect. All live deltas (berth +
  signal) are now built, sorted by sequence, then published (`publishInSequenceOrder`).
- **Compiled bundle**: `sBitBindingIndex` keys use canonical hex addresses (`canonicalSAddress`);
  new optional `sBitBindingActiveMeans`; `map_binding_index.active_means` (migration `0037`).
- **Playback**: `/events` merges berth rows, S-Class rows and silence blanks into one
  sequence-ordered, jointly-paged stream (`mergeEventPages`: a full source bounds the page; a
  page never splits a sequence).
- **Production query checks (2026-09-19, `EXPLAIN ANALYZE`)**: 24-byte facts 9.6 ms; last TD row
  0.8 ms; live overlay 0.8 ms; playback 30-min window 5.3 ms; `projector-td-live` batch 1.1 ms.
  Two plans were caught and fixed before deploy: an `ORDER BY` bound to a `::text` output alias
  (a >5 min parallel scan), and a `td_area` predicate on the raw overlay that folded in the area
  index (>20 s) — the overlay now uses `project-td`'s own query shape and filters in code.
- **Tests**: domain (`signalState.test.ts`, 17), compiler (canonical address/activeMeans),
  `liveProjector.test.ts` (sequence ordering regression, signal deltas), `mergeEventPages.test.ts`,
  web hooks (live `signal.updated`, `feed_gap` resync, playback signal apply); integration:
  `signals.integration.test.ts` (on/off/blank/trust window/re-confirmation/paging), live projector
  (signal delta, resync), history projector (silence recorded once).
- **Not done / follow-up**: editor preview still draws signals from their static `symbolStyle`
  (binding authoring is 36c); pre-36a history stays blank unless a decode backfill is run.
- **Acceptance**: a live bit change reaches the browser via the same publishers as berths ✅;
  playback at T matches bits at T ✅ (`/state?at=` and `/events` share the rules); after a >5 min
  silence signals blank until re-confirmed, after a <5 min one they keep their state ✅; no
  signal is ever rendered from anything but its bound bit ✅.

### 36c — definitions and authoring `[implemented 2026-09-19 — not yet deployed]`

As built (owner decisions 2026-09-19: the explorer lives under the admin "Berths" hub and works
for **every** S-Class area, not M9 only; bound signals show live state in the editor):

- **Definitions** (migration `0038`): `s_class_definition` (`(td_area, address, bit)` unique,
  kind/label/destination/source/notes, DB-checked) + append-only `s_class_definition_revision`
  (previous/next, who, import batch) — the "versioned" requirement.
- **Import**: pure `parseSClassDefinitionTable` (`packages/domain/src/td/sClassDefinitions.ts`)
  handles both real layouts (R3 `ADDR:BIT`, M8 `BYTE BIT`); radix must be chosen; `?`/blank rows
  skipped and counted; duplicate bits are errors, duplicate labels warnings. Dry run first;
  commit refuses on errors and only overwrites conflicts on request.
- **Admin explorer** `/admin/berths/s-class` (`SClassExplorerPage.tsx`, routes in
  `apps/api/src/routes/admin/sClass.ts`): live bit grid (5 s refresh, recent-change highlight,
  defined labels), per-bit history, define/edit/remove, import panel, and two authoring-only
  suggestion tools — bit to nearby CA steps, and step to bits (±10 s, last 24 h, hit counts and
  median offset).
- **Editor**: Properties panel "S-Class binding" (area, defined-signal picker, hex address, bit,
  `activeMeans`, "Use as label", explicit apply); bound signals show live state on the canvas in
  every view (`useLiveSignalStates`, same colours as the public renderer via
  `MAP_STYLE.signal.stateColors`); schema tightened (address 1-2 hex, bit 0-7); validation errors
  for more than one binding per signal or a tdSBit binding on a non-signal, and a
  `signal_bit_never_changed` warning (7 days).
- **Production query checks (2026-09-19)**: R1 24 h grid activity 167 ms; bit to steps 578 ms;
  step to bits 73 ms (the area's changes read once — the transition index can't seek a time
  range without an address).
- **Tests**: parser (real R3/M8 excerpts), schema validation, admin routes integration (grid,
  history, both suggestion directions, definition revisions, import radix/preview/errors/
  conflicts), contextual validation integration, PropertyPanel binding, live-state hook,
  explorer page.
- **Acceptance**: R3 imports as hex and flags its S3533 duplicate ✅ (parser test); the M8 table
  imported as decimal lands S3037 on 0x19:1 ✅; an editor-bound signal renders live on/off with
  the same state computation and colours as the public renderer ✅.

### 36d — Blackpool bindings `[owner's task]`

Owner identifies M9 signal bits via the explorer and binds the 70 Blackpool signals, then
publishes a new map version.

## Milestone 37 — `feed_gap` auto-detection on reconnect `[planned]`

Flagged as a follow-up when the `ingest-td` SIGTERM/reconnect root-cause fix landed (Milestone
23): reconnects are now handled cleanly, but nothing yet writes a `feed_gap` row when one happens,
despite `docs/PROJECT_SPEC.md` §11.8 and `feedGapWarnings` existing specifically to consume that
data. Worth doing once real-world reconnect frequency post-fix is observed.

## Milestone 38 — editor structural track model & visual overhaul ("Route A" / 14b) `[planned]`

ADR 0004's deferred structural model, **and** the visual-overhaul items the owner asked for back
when that ADR was written (2026-09-07, ADR 0004 §Context: _"eventually line names / structures
(tunnels, viaducts) / neutral sections / area boundaries"_) — kept as one milestone per owner
decision (2026-09-13), not split out, but broken out explicitly below so it doesn't read as a
buried footnote again:

- **Structural track model**: real `track`/`trackSegment`/`row-transition`/`turnout` elements
  replacing today's free-drawn two-point polylines, requiring existing maps (Lancaster included)
  to be re-authored as a new version. Bundled with it (ADR 0004 D5, deferred alongside this): the
  structural "berth = span on a track" model, replacing a berth's independent box geometry.
- **Visual overhaul — new editor-authorable annotation elements**:
  - **Tunnels and viaducts** — structure markers along a track (OTT's grey `.portal` is the
    closest prior art), editable in the editor like any other element, not just a renderer-side
    style.
  - **Neutral sections** — electrification-gap markers.
  - **Area/signalling-boundary styling** — a proper dashed-line boundary style (OTT's `.divide`),
    distinct from and complementary to the plain boundary marker Milestone 32 already makes
    clickable.
  - **Line names on the track path itself** — labels that follow a track's line rather than
    sitting at a fixed point.
- Also bundled per ADR 0004: directional arrow ticks, points/switch blade glyphs, "set route"
  highlighting, a platform zone bracket, richer berth colour semantics, and track-stroke halo
  casing.

Sequenced after Milestones 29-33 per owner decision (2026-09-13) — the admin/multi-map/search
work and the Blackpool map land first; this stays the next milestone after that.

## Milestone 39 — sticky run-lineage matching across berth steps and TD-area boundaries `[done — 2026-09-14]`

Owner request, 2026-09-14 (docs/adr/0007), following the 1P03 ambiguity investigation: once an
occupancy is confidently matched, thread that identity forward along `td_berth_event` `CA` (berth
step) chains instead of re-resolving headcode/position from scratch at every berth — a `CA` event
is direct signalling evidence of physical continuity, strictly stronger than a headcode string.
(The ADR's first draft named `CB` for this — corrected against the real reducers,
`packages/domain/src/td/berthReducer.ts`, before implementing: `CA` closes `from`/opens `to`
[the step], `CB` closes `from` only [cancel, chain-breaking], `CC` opens `to` only [fresh
interpose, cold start].) Extended to cross-TD-area boundaries via owner-curated reference data
(never auto-derived/auto-applied) plus corroboration (schedule timing, `trust_movement`
continuity), never headcode alone. Full design, confidence-tiering rules, and the three owner
decisions (inherit-and-cap confidence; boundary pairs entered by the owner through a new editor
screen; joins/splits always reset to fresh resolution) are in docs/adr/0007.

Checklist:

- [x] Migration 0032: `train_run`, `berth_occupancy_run_link`, `td_area_boundary`. No change to
      any existing table — the projector's occupancy lookups reuse the existing
      `(td_area, berth_code, entered_at desc)` index rather than adding one to the huge, hot
      `berth_occupancy`.
- [x] Pure domain logic (fixture-tested, `packages/domain/src/schedule/runLineage.ts`,
      16 cases): confidence-capping on inheritance, clean-step/feed-gap chain-break detection,
      boundary corroboration eligibility scoring.
- [x] `run-lineage-daemon` (worker, `apps/worker/src/runLineage/projector.ts`), checkpointed
      against `td_berth_event`, wired into command dispatch and
      `deploy/docker-compose.portainer.yml`.
- [x] `currentRun.ts`: lineage lookup (`apps/api/src/lib/runLineage.ts`) ahead of the existing
      ADR 0006/0035 resolver; `matchBasis` gains `step_chain`/`boundary_correlated`, confidence
      surfaced verbatim, never upgraded. A real (non-lineage) `matched` result establishes/
      corrects the link afterward; a lineage-shortcut match never rewrites it (would relabel
      inherited provenance as fresh).
- [x] Admin-only editor screen (`apps/web/src/auth/TdBoundariesPage.tsx`, `/admin/td-boundaries`) + API routes (`apps/api/src/routes/admin/tdBoundaries.ts`) for curating `td_area_boundary` —
      same `AdminUsersPage`/role-gating pattern, reference data entry, not Konva canvas authoring.
- [x] Correction path: fresher evidence (new `trust_activation`, STP change) supersedes an
      inherited link (`train_run.superseded_by`) rather than freezing it.
- [x] Docs: `DATA_MODEL.md` §8, `API_CONTRACT.md` (current-run + new admin endpoints),
      `ARCHITECTURE.md` (new daemon), this checklist.
- [x] Resolves the "Map continuation/follow-train behaviour" line previously under
      Later/unscheduled below.

Tests: `runLineage.test.ts` (16 pure-logic cases), `projector.integration.test.ts` (4 cases —
step-chain inheritance + confidence cap, no-propagation-when-unlinked, boundary correlation via
TRUST movement continuity, boundary ambiguity with two unclaimed candidates), `tdBoundaries.
integration.test.ts` (4 cases), `TdBoundariesPage.test.tsx` (3 cases). `pnpm -r typecheck` and
`pnpm run lint` green for every touched package. **Known limitation**: the two new integration
test files could not be run locally this session (no local Postgres available, and an SSH tunnel
to a disposable remote one was blocked by the sandbox) — typechecked and reviewed carefully
against real schema/query behavior, but their first actual execution is CI's `test:integration`
job. Also not attempted, matching the ADR's explicit scope: portion join/split tracking (resets to
fresh resolution instead) and any SMART-derived auto-suggestion for boundary entry (owner-curated
only, by design).

**First-deploy production incident, same day** (docs/adr/0007 addendum): a fresh checkpoint tried
to replay `td_berth_event`'s entire nationwide history, with no supporting index on
`ingestion_sequence` (full scan+sort every tick) and cold-partition reads slow enough to blow the
statement timeout on the very first batch. Fixed with migration 0033 (index, built on production
via `CREATE INDEX CONCURRENTLY` per partition + `ATTACH PARTITION`, never blocking a write) and a
new `seedRunLineageCheckpointIfFresh` step that skips a fresh checkpoint straight to the current
tail instead of the backlog — sticky matching only helps live movements anyway. Daemon stopped
during diagnosis, live traffic confirmed unaffected throughout, redeployed clean afterward.

**Proactive resolution addendum, 2026-09-14** (docs/adr/0007): a real train (5N92/W85506) went
completely unidentified all day because a run was only ever established reactively, on a popup
click — this daemon only ever _propagated_ an existing link. `sweepFreshResolution`
(`apps/worker/src/runLineage/projector.ts`) now also proactively resolves any open, unlinked
occupancy in an eligible TD area each tick, gated by `RUN_LINEAGE_FRESH_RESOLUTION_ENABLED` (off
by default) and `RUN_LINEAGE_FRESH_RESOLUTION_SCOPE` (`mapped` — every TD area with at least one
published-map binding — or `nationwide`). The click-path resolution logic
(`berthStanoxes`/`queryCandidateSchedules`/`resolveRunMatch`/... , previously inlined in
`currentRun.ts`) moved to `packages/database/src/runResolution.ts` (`resolveFreshRunMatch`) so
both the click path and this sweep share one implementation — `apps/worker` cannot import from
`apps/api`, so this couldn't stay api-only. `apps/api/src/lib/runLineage.ts` (`findOpenOccupancy`/
`findOccupancyLink`/`upsertResolvedLink`) moved there too for the same reason. Tests: 19
pre-existing `currentRun.integration.test.ts` cases pass unchanged (behavior-preserving
extraction, verified against a disposable Postgres); 3 new `freshResolution.integration.test.ts`
cases (establishes a link in a mapped area, skips an unmapped one, cooldown suppresses an
immediate retry — scoped to each test's own fixture, not the aggregate summary counters, since
`sweepFreshResolution` deliberately scans every eligible area and the shared integration-test
database has other files' map/occupancy fixtures in it too). Resource cost measured against
production before enabling: ~0.0076 resolutions/sec for one mapped area vs ~1.5/sec nationwide,
~15-30ms of mostly-indexed DB work each.

## Milestone 40 — traffic-day boundary fix for the berth-run resolver `[done — 2026-09-15]`

Bugfix (docs/adr/0008), found 2026-09-14 investigating a real report and carried over two
sessions before being fixed properly rather than rushed: PX berth 0052, headcode `5F05` (train UID
`W33229`, Preston → Edge Hill Depot, departed 23:28 the previous night), went `unmatched` the
instant the London calendar rolled over past midnight, even though the train was still genuinely
running and its schedule (dated only the previous day) still existed in the garner mirror with
every calling point synced. Root cause: every date used throughout the resolver (`currentRun.ts`'s
`today`, the SQL candidate-schedule query, `resolveRunMatch`'s pure day-of-week/date-range check,
the TRUST activation cutoff, and the traffic day written to `berth_occupancy_run_link`) was a
single shared Europe/London calendar date, with no notion that a schedule crossing midnight
belongs to _yesterday's_ traffic day, not today's.

Owner-confirmed approach: probe both today's and yesterday's date, not a full WTT 02:00-boundary
traffic-day rewrite. See docs/adr/0008 for the full design — in short, `resolveRunMatch` and its
pure helpers now take an ordered `serviceDates` window instead of one shared date, and tag each
matched/ambiguous candidate with whichever date it actually runs on; every caller
(`currentRun.ts`'s fresh-resolution _and_ lineage-shortcut paths, `sweepFreshResolution`,
`attemptStepChainUpgrades`) now threads that resolved `trafficDay` through to the TRUST activation
detail query, the `train_allocation` unit-allocation lookup, and the link it writes — never a
hardcoded `today` again.

Checklist:

- [x] `packages/domain/src/schedule/resolveStpPrecedence.ts`: additive `candidatesRunningOnAny`/
      `selectEffectiveScheduleAcrossDates` (multi-date), existing single-date functions untouched
      (still used by `apps/api/src/routes/schedule.ts`'s unrelated lookup).
- [x] `packages/domain/src/schedule/resolveRunMatch.ts`: `serviceDates: readonly string[]` instead
      of `serviceDate: string`; `matched`/`ambiguous` results carry the resolved `trafficDay`.
- [x] `packages/database/src/runResolution.ts`: `previousCalendarDate` (pure calendar-string
      arithmetic, DST-safe); `queryCandidateSchedules` widened to a `serviceDates` window;
      `resolveFreshRunMatch` probes `[today, yesterday]`, widens the TRUST activation cutoff, and
      returns `trafficDay`.
- [x] `apps/api/src/routes/currentRun.ts` and `apps/worker/src/runLineage/projector.ts`: use the
      resolver's own `trafficDay`, not hardcoded `today`, everywhere it flows downstream —
      including the Milestone 39 lineage-shortcut path, which had `occupancyLink.trafficDay`
      available all along but wasn't using it.
- [x] Docs: docs/adr/0008 (new), this checklist.

Tests: `resolveStpPrecedence.test.ts` (+4 cases, multi-date probing), `resolveRunMatch.test.ts`
(rewritten for the array signature, +4 new cases covering the exact overnight scenario and the
"both dates satisfied → prefers today" non-regression case), `runResolution.test.ts` (new,
`previousCalendarDate` incl. the real BST→GMT transition date and a leap day),
`currentRun.integration.test.ts` (+4 cases: yesterday-only schedule still matches, a pre-midnight
TRUST activation still counts, unit allocation keys off the resolved traffic day not `today`, and
today-vs-yesterday preference when a schedule satisfies both). `pnpm -r typecheck`, `pnpm run
lint`, and every non-integration Vitest suite touched by this change were run and passed; the
integration suite needs a live Postgres this sandbox doesn't have, matching the same limitation
Milestone 39 already noted — first real execution is CI's `test:integration` job.

## Milestone 41 — fix: playback buffer stopped refilling forever after its first quiet page `[done — 2026-09-15]`

Bugfix, reported by the owner mid-session (2026-09-15): trains stop stepping roughly 30 minutes
into playback ("went to 0430 and watched at 60×; by 0500 trains had stopped stepping"), and
jumping the playhead forward fixes it for about another 30 minutes each time.

Root cause in `apps/web/src/map/usePlayback.ts`: `GET /events`
(`apps/api/src/routes/maps.ts`) returns `nextCursor: null` whenever a page comes back with fewer
rows than the row cap — meaning only "caught up to the `to` bound _that page asked for_," not "no
more events will ever exist." `refill()` treated a `null` cursor as a permanent stop
(`if (refillingRef.current || cursorRef.current === null) return;`), and the tick loop's own
trigger repeated the same guard. For a single map's handful of berths, the very first `/events`
page (fetched by `seed()`, covering `BUFFER_WINDOW_MS` = 30 minutes) routinely comes back under
the row cap already — so refilling was disabled from the start of every playback session. The
playback clock itself doesn't pause when the buffer runs dry (it keeps advancing every tick
regardless of whether there's anything left to apply) — so berths silently froze in place exactly
`BUFFER_WINDOW_MS` after the seed point, while the clock kept moving. `jumpTo`/`step` call `seed()`,
which re-fetches fresh (and resets the cursor), buying another ~30 minutes before hitting the same
wall.

Fix: a `null` cursor now means "resume from the start of this window" (the server's own `after`
default, `"0"`) rather than "stop refilling forever." `refill()`'s `to` bound is recomputed from
`clockRef.current` on every call, so a later attempt with a bigger window can find events a
previous, narrower query genuinely didn't have yet.

Checklist:

- [x] `apps/web/src/map/usePlayback.ts`: removed the `cursorRef.current === null` early-return in
      `refill()` and the matching gate in the tick loop's refill trigger; `after` defaults to
      `"0"` (matching the server) instead of refusing to build the request URL at all.
- [x] Docs: this checklist.

Tests: new case in `usePlayback.test.tsx` — after an initial null-cursor `/events` page, repeated
ticks with the buffer still empty keep issuing new `/events` requests rather than stopping after
the first one (would have failed against the pre-fix code, which calls `/events` exactly once and
then never again). Full existing `usePlayback.test.tsx` suite (5 cases) and `pnpm run lint` +
`apps/web` typecheck all pass.

## Milestone 42 — fix: TRUST activation checked per schedule id only, not per resolved date `[done — 2026-09-15]`

Bugfix (docs/adr/0008 addendum), found the same day Milestone 40 shipped, investigating a real
report: PX berth 0107, headcode `1Y61`, reported `ambiguous` by the owner despite an obviously
correct candidate (`G89843`, activated that same morning, confirmed against the reference site).
Root cause: Milestone 40 widened the TRUST activation SQL cutoff to yesterday's midnight (correct,
needed for the overnight-train case) but `resolveRunMatch`'s activation check stayed a flat
`Set<scheduleId>` membership test — "was there _any_ activation row for this schedule id in the
widened window," with no awareness of which calendar day each row belonged to. `G89843` and
`G89845` share this headcode and both call at the same position-scoped berth every day; `G89845`'s
stale activation from **the evening before** (an entirely different, unrelated prior day's working)
started counting as "activated" for today's tier too, alongside `G89843`'s real same-morning one —
falsely reporting `ambiguous` instead of matching `G89843` cleanly.

Fix: `resolveRunMatch` now checks each candidate's _own resolved traffic day_ against the specific
calendar date its activation was actually dated on (`activatedDatesByScheduleId: ReadonlyMap<string,
ReadonlySet<string>>`), not schedule-id membership alone — built from the same already-widened
query (no new SQL) by grouping activation rows under their own London calendar date instead of
collapsing to "most recent regardless of date." Full design/rationale in docs/adr/0008's addendum.

Checklist:

- [x] `packages/domain/src/schedule/resolveRunMatch.ts`: `activatedDatesByScheduleId` replaces the
      flat `activatedScheduleIds` set; the trust_activation tier now matches per (scheduleId,
      resolvedDate) pair.
- [x] `packages/database/src/runResolution.ts`: `resolveFreshRunMatch` groups the widened
      activation query's rows by their own calendar date instead of collapsing to one row per
      schedule; `buildCandidateSchedules`'s `activatedToday`/`trustId` display fields re-scoped to
      a `todaysActivationByScheduleId` map (rows dated specifically `today`), fixing the same
      imprecision for the authenticated candidate-list display.
- [x] Docs: docs/adr/0008 addendum, this checklist.
- [x] `deploy/.env.example`: documented `RUN_LINEAGE_FRESH_RESOLUTION_ENABLED`/`_SCOPE` and
      `LIVE_WS_HEARTBEAT_INTERVAL_MS`, found missing (owner report) while enabling proactive
      resolution in production for the first time — real, functioning config knobs the compose
      file already defaulted, just never surfaced in the example file.

Tests: `resolveRunMatch.test.ts` (+1 case reproducing the exact PX 0107/1Y61 scenario: two
daily-running same-headcode candidates, one activated today, one activated only the day before —
must resolve `trust_activation`/matched to today's, never ambiguous), `currentRun.integration.test.ts`
(+1 integration case, same scenario end-to-end). `pnpm -r typecheck`, `pnpm run lint`, `pnpm run
format:check`, and the full non-integration Vitest suite (78 files / 524 tests) all pass.

First push's CI failed the integration suite — not on the new fix itself, but on a pre-existing
same-session test (`still counts a TRUST activation created before London midnight for a schedule
dated only yesterday`) whose own fixture used `Date.now() - 6h` to simulate "last night," which
doesn't reliably land on _yesterday's_ London calendar date depending on what wall-clock time CI
happens to run at — once the activation check became properly date-scoped (this milestone's own
fix), that timing-dependent fixture started failing intermittently instead of the bug it was
supposed to guard against. Fixed to construct the timestamp from an explicit `${yesterday}T22:00:00Z`
instead, matching the same safe pattern already used elsewhere in this file. Confirmed the same
class of bug independently against a second real report (PX 0126, headcode `5S65`) via a direct
repro against production data.

## Milestone 43 — an unscoped headcode match with only one running candidate is solid `[done — 2026-09-15]`

Design refinement (docs/adr/0008 second addendum), owner-prompted by the `5Z07`/`9S47` reports:
both were correctly resolved internally (confirmed against the reference site) but hidden from the
public map because their current berth has no SMART coverage. The owner's observation — "if
there's only one candidate then surely that's a good match?" — is correct: `headcode_only`'s real
weakness is the risk of a _different, unrelated_ train sharing the same headcode elsewhere on the
network (a real, common occurrence — confirmed the same day: headcode `1M73` had two completely
different real trains running nationwide). When the unscoped search finds exactly one running
candidate, that risk is provably zero, not merely assumed absent.

Checklist:

- [x] `packages/database/src/runResolution.ts`: `resolveFreshRunMatch`'s `isSolidMatch` also
      treats an unscoped match as solid when `candidatesRunningOnAny` found exactly one running
      candidate nationwide; two or more running candidates keeps the existing weak/hidden
      treatment, even when the resolver itself picks a clean winner. `matchBasis` and the
      underlying `match_confidence` written to `train_run` (step-chain propagation) are
      unaffected — response-shaping only.
- [x] Docs: docs/adr/0008 second addendum, this checklist.

Tests: `currentRun.integration.test.ts` — rewrote the single-unscoped-candidate public-visibility
case to expect 200 (was 404), added a case confirming two unscoped candidates still 404 even when
the resolver resolves cleanly via STP precedence. `pnpm -r typecheck`, `pnpm run lint`, `pnpm run
format:check`, and the full non-integration Vitest suite (78 files / 524 tests) all pass.

## Milestone 44 — count distinct trains, extend solid to a clean TRUST-activation win, propagate confidence into storage `[done — 2026-09-15]`

Bugfix (docs/adr/0008 third addendum), owner-requested proactive pass: investigated a further real
report (PX 0188, headcode `1C55`, correct train `G89047`) together with a look for anything else
of the same shape, rather than fixing one report at a time.

Found three related gaps in Milestone 43's own new logic and its reach:

1. `runningNationwideCount` counted raw schedule **rows**, not distinct **trains**
   (`cif_train_uid`) — a single train routinely has both a Permanent and Overlay row
   simultaneously satisfying today's date/bitmask, so a genuinely unique train could get
   miscounted as "two candidates" and wrongly stay hidden.
2. The `1C55` case itself: a clean `trust_activation` win among _multiple different_ nationwide
   trains stayed hidden, even though TRUST activation isn't headcode-derived at all — it's an NR
   signal already linked to one specific schedule — and the real risk (two different trains both
   getting activated) is already caught as `ambiguous` one tier up (CLAUDE.md rule 7).
3. Both the Milestone 43 fix and this one only reached the _ephemeral API response_
   (`isSolidMatch`) — an occupancy that already carried a stored link kept whatever confidence was
   computed under the old, narrower rule, so the improvement only applied to freshly-resolved
   occupancies going forward, not retroactively, and step-chain upgrade eligibility didn't benefit
   either.

Checklist:

- [x] `packages/database/src/runResolution.ts`: `runningNationwideCount` → distinct-train-uid
      count; `isSolidMatch` also true when `matchResult.basis === "trust_activation"` regardless
      of how many trains shared the headcode.
- [x] `ResolvedRunToLink` gains `matchConfidence`, supplied by the caller's own computed
      `isSolidMatch` instead of being re-derived inside `upsertResolvedLink` via
      `confidenceForBasis` — all three callers (`currentRun.ts`, `sweepFreshResolution`,
      `attemptStepChainUpgrades`) updated. `confidenceForBasis` itself is untouched (still correct,
      still tested) — just no longer this call site's source of truth.
- [x] Docs: docs/adr/0008 third addendum, this checklist.

Tests: `currentRun.integration.test.ts` — new cases for a same-train Permanent+Overlay pair
(solid), a clean TRUST-activation win among two different trains sharing a headcode (the actual
`1C55` scenario), and confirmation an STP-only tie-break across two _different_ trains still stays
hidden. `pnpm -r typecheck`, `pnpm run lint`, `pnpm run format:check`, and the full non-integration
Vitest suite (78 files / 524 tests) all pass.

## Milestone 45 — exclude an activated candidate demonstrably already gone, using its own TRUST movement history `[done — 2026-09-15]`

Feature (docs/adr/0008 fourth addendum), owner-proposed and confirmed against real production data
before building: PX 0237, headcode `1M11` — `W33973` (correct) and a same-headcode Caledonian
Sleeper working (`C04561`) were both genuinely activated within the two-date probe window,
correctly reporting `ambiguous`. But `C04561`'s own `trust_movement` history showed it passing
straight through this exact location over eight hours earlier and on to what's almost certainly
Euston shortly after — a real train, already finished, not a genuine collision.

Positive TRUST movement evidence outranks every tier below it (direct physical evidence, not
inference), so it filters the entire candidate pool before any tier runs — not just the
`trust_activation` check. Absence of movement data is never used to exclude a candidate (could
mean "hasn't started yet" or "a data gap in the mirror") — only a positive report at or beyond this
berth's own calling point does.

Checklist:

- [x] `packages/domain/src/schedule/resolveRunMatch.ts`: optional 5th parameter
      `alreadyPassedScheduleIds`, filters `candidates` before any tier (including STP precedence
      and `station_berth_timetable`) ever sees them.
- [x] `packages/database/src/runResolution.ts`: new `findAlreadyPassedScheduleIds` — only queried
      when position-scoped and more than one schedule has some activation in the window; resolves
      each schedule's own calling-point `seq_no` at this berth, checks whether its `trust_id`'s
      movements report a location at or beyond it in that same schedule's sequence.
- [x] Docs: docs/adr/0008 fourth addendum, this checklist.

Tests: `resolveRunMatch.test.ts` (+4 pure cases, including the real PX 0237/1M11 scenario and
confirmation the filter also protects the STP tier), `currentRun.integration.test.ts` (+2 cases,
the real scenario end-to-end and a no-movement-evidence-either-way case staying ambiguous). `pnpm
-r typecheck`, `pnpm run lint`, `pnpm run format:check`, and the full non-integration Vitest suite
(78 files / 528 tests) all pass.

## Milestone 46 — fix: live berth state showed raw `"----"` instead of treating it as "no train" `[done — 2026-09-15]`

Bugfix, reported by the owner: a berth at Lancaster displayed literal `----` live, but the same
berth never showed anything during playback — "OTT has this issue too but Traksy does not."

Root cause: two separate pure functions turn a CA/CB/CC event into berth-state changes.
`applyCA`/`applyCB`/`applyCC` (`packages/domain/src/td/berthReducer.ts`) — used by the history
projector for `berth_occupancy` — correctly treat a `descr` of `"----"` (the real TD convention for
a signaller manually blanking a berth, docs/DATA_MODEL.md §"C-Class projection behavior") as "no
train": never opens an occupancy for it. `berthChangesForEvent`
(`packages/domain/src/td/berthChanges.ts`) — used by the live path (`berth_current_state`, WS live
deltas) **and** the playback `/events` endpoint — never implemented that exclusion despite its own
doc comment claiming to mirror `berthReducer.ts`'s semantics exactly (CLAUDE.md rule 13), and no
test covered `"----"` for it. So live rendered the raw placeholder as if it were a real headcode,
while `/state?at=` (built from `berth_occupancy`, which never recorded it) correctly never did —
live and playback disagreed about whether the berth was "occupied by `----`".

Fix: `berthChangesForEvent`'s CA/CC `to`-berth changes now report `description: null` (a
`berth.cleared`-shaped change) when the raw `descr` is the shared `NULL_DESCRIPTION` constant,
exported from `berthReducer.ts` so the two functions can't diverge again. CB is unaffected (it
never carried a `to` change). No DB migration: pre-existing `"----"` rows already written to
`berth_current_state` self-heal on that berth's next real event.

Checklist:

- [x] `packages/domain/src/td/berthReducer.ts`: exported `NULL_DESCRIPTION`.
- [x] `packages/domain/src/td/berthChanges.ts`: CA/CC `to` changes map `NULL_DESCRIPTION` to
      `description: null`; doc comment now describes the actual (matching) behavior.
- [x] Docs: this checklist.

Tests: `berthChanges.test.ts` (+2 cases: CA and CC with `descr: "----"`, mirroring the existing
`berthReducer.test.ts` cases). Full `@railway/domain`, `@railway/worker`, and `@railway/api`
non-integration Vitest suites (107 + 94 + 43 tests) all pass, `pnpm -w typecheck`, and
`pnpm -w format:check` all pass.

## Milestone 47 — fix: editor's manual berth-clear silently no-op'd when there was no open `berth_occupancy` row `[done — 2026-09-15]`

Bugfix, found immediately after Milestone 46 while the owner tried the editor's "Clear" button on
exactly the stuck `"----"` berth that milestone was about: the button reported success but the
berth kept showing the same description afterwards.

Root cause in `apps/api/src/routes/editor/berthActions.ts`'s `POST
/api/v1/editor/berths/{tdArea}/{berth}/clear`: it only updated `berth_current_state` inside `if
(open)`, where `open` came from `findOpenOccupancy` (a `berth_occupancy` row with `left_at is
null`). But `berth_current_state` and `berth_occupancy` are independently written (ADR 0003), and
a berth whose live state came from a `NULL_DESCRIPTION`/`"----"` step never had an occupancy
opened for it at all (Milestone 46's whole subject) — so `open` was always null for exactly this
case, the `berth_current_state` update was skipped entirely, and the click quietly wrote only an
`operator_berth_action` audit row with `cleared: false`, leaving the berth showing the same stale
value. This defeated the endpoint's own stated purpose ("a manual override for a berth stuck
showing a stale description") for the specific case it's most needed.

Fix: also read `berth_current_state.description` directly (`findCurrentDescription`); clear
`berth_current_state` whenever _either_ an open occupancy exists _or_ the current-state row shows
something, not only the former. Closing the occupancy (when one exists) stays a separate step.

Checklist:

- [x] `apps/api/src/routes/editor/berthActions.ts`: added `findCurrentDescription`; the
      `berth_current_state` update now runs whenever `open !== null || current !== null`;
      `previousDescription` falls back to `current` when there's no occupancy row.
- [x] Docs: this checklist.

Tests: `berthActions.integration.test.ts` (+1 case: a `berth_current_state` row with no matching
open `berth_occupancy` row still gets cleared, with `closed_occupancy_id: null` in the audit log);
existing two cases (real open occupancy; already-clear berth) still pass unchanged. `pnpm -w
typecheck` and `pnpm -w format:check` pass; the integration suite needs a live Postgres this
sandbox doesn't have (same limitation noted on earlier milestones) — first real execution is CI's
`test:integration` job.

## Milestone 48 — fix: boundary-link centering broke on in-place map navigation; add a per-map home point `[done — 2026-09-16]`

Two owner requests together: (1) clicking a boundary label correctly navigated to the adjacent map
but landed nowhere near the intended crossing — near the whole map's bounding-box centre instead;
(2) a way to set, per map, the point the public renderer lands on when you click into it from the
home page.

**Root cause of (1):** `useRoute.ts`'s `navigate()` is a client-side `pushState` — it never
unmounts/remounts `MapView`/`MapRenderer` when the route's `slug` changes, since both render from
the same JSX position in `App.tsx` with no `key`. `MapRenderer`'s centering (`initialCenterPoint`,
and the initial `viewBox`/`restoredFromStorage` values) is deliberately mount-only state (a
`useRef`/lazy `useState` initializer, documented as such) — correct for "don't fight a visitor's
own panning on a later prop change", but it meant clicking a boundary link from an already-open map
page updated `centerElementId` on the _same_ `MapRenderer` instance, which never re-evaluated it.
The view fell through to whatever the mount-time effect did instead — in practice, the new map's
plain bounding-box centre. Existing tests never caught this because every one of them called RTL's
`render()` fresh per case, which is itself a mount — none exercised a same-instance `slug` change
via `rerender()`, the actual shape of an in-app navigation.

**Fix:** `apps/web/src/map/MapView.tsx` — `<MapRenderer key={bundle.mapId} .../>` at both render
sites (live and playback), forcing a genuine remount whenever the displayed map's identity changes,
restoring correct one-time-at-mount semantics for the boundary/search centering and the per-map
saved-view restore.

**Home point (2):** `packages/map-schema/src/document.ts` — `MapMetaSchema` gains optional
`homePoint: {x, y}`. `packages/map-schema/src/compiler.ts` — `CompiledMapBundle.homePoint`
(optional; `exactOptionalPropertyTypes` means it's spread in only when set, never assigned a
literal `undefined`). `apps/web/src/map/MapRenderer.tsx` — `defaultView` centres on
`bundle.homePoint` when set, else the previous bounding-box centre; this is exactly the "first-ever
visit, or Reset view" default, so it covers "clicking this map from the home page" without touching
a returning visitor's remembered pan/zoom, and an explicit `centerElementId`/`centerBoundaryName`
(search or boundary-link click-through) still takes priority. Editor: `EditorState.tsx` gained
`setMapHomePoint` (mirrors the existing `setMapName` — plain state update, no undo entry, `point:
null` clears it); `PropertyPanel.tsx`'s no-selection "Map" fieldset gained Home point X/Y number
fields plus a Clear button, next to the existing map-name field.

Checklist:

- [x] `apps/web/src/map/MapView.tsx`: key both `MapRenderer` render sites by `bundle.mapId`.
- [x] `packages/map-schema/src/document.ts`: `MapMetaSchema.homePoint` (optional point).
- [x] `packages/map-schema/src/compiler.ts`: `CompiledMapBundle.homePoint`, conditionally spread.
- [x] `apps/web/src/map/MapRenderer.tsx`: `defaultView` prefers `bundle.homePoint`.
- [x] `apps/web/src/editor/EditorState.tsx`: `setMapHomePoint` action + reducer case.
- [x] `apps/web/src/editor/PropertyPanel.tsx`: Home point X/Y fields + Clear button.
- [x] Docs: `docs/MAP_EDITOR_SPEC.md` §"Map metadata"; this checklist.

Tests: `document.test.ts` (`homePoint` parses, omitted when unset); `compiler.test.ts` (carried
through when set, `undefined` otherwise); `MapRenderer.test.tsx` (`homePoint` overrides the
bounding-box centre; an explicit `centerElementId` still wins over it); `MapView.test.tsx` — a new
regression case that renders once with `slug="lancaster"`, then `rerender()`s the _same_ instance
with `slug="carlisle"` and a `?boundary=` name (simulating the real in-app click-through, not a
fresh mount), asserting the view lands on carlisle's own boundary point rather than lancaster's
stale one or carlisle's bounding-box centre — this test reproduced the bug before the `key` fix and
passes after it; `PropertyPanel.test.tsx` (home point fields commit X/Y independently, Clear
resets). `pnpm run build:libs`, `pnpm -r typecheck`, `pnpm run lint`, `pnpm run format:check` (only
pre-existing unrelated files still flagged) and the full unit suite (`packages/map-schema`: 62
passed; `apps/web`: 147 passed) all green.

Known limitations: `homePoint` is a raw author-typed X/Y pair (matching how every other
element-level coordinate is authored in this editor) — no click-on-canvas-to-set convenience yet;
the boundary-link correspondence itself is still entirely author-maintained (Milestone 32's known
limitation, unchanged here).

## Milestone 49 — TRUST Change of Origin/Identity/Location and part-cancellation reflected as current state, not just a message log `[RLM side done — 2026-09-17; openrail side implemented, unverified — see Known limitations]`

Owner report, 2026-09-17: garner already mirrors TRUST's Change of Origin/Identity/Location
messages (migration 0025), but nothing downstream ever reads them back into anything a viewer
actually sees — not openrail's own summary/departure/arrival boards, not its `/rail/livetrain`
detail page's schedule table (only its top-of-page message log), not RLM's own `current-run`
popup. A retimed-mid-route or re-identified train was showing exactly as if nothing had happened.
Full design/decision record: `docs/adr/0009`.

Two things confirmed with the owner before implementing: (1) plan and implement all three affected
surfaces together rather than one at a time, even though they span this repo and the separate
`openrail-master` (legacy C, no test suite, no local compiler in this environment) codebase; (2)
TRUST has no "change of destination" message — a part-cancellation's own location (not yet
reinstated) is read as the run's new effective destination everywhere.

**RLM (`current-run` resolver/API/web popup) — this repo, fully typecheck/lint/test-verified:**
`packages/database/src/runResolution.ts` gained `fetchTrustChanges` — resolves the TRUST identity
chain (`trust_changeid`, bounded to 8 hops) and, across every id in that chain, the latest Change
of Origin, latest not-yet-reinstated part-cancellation (read as the new destination), and every
Change of Location. `apps/api/src/routes/currentRun.ts` applies these: `effective.originTiploc`/
`destinationTiploc`/`locations[]` become _current_ values (in place, no strikethrough — owner
request, deliberately different from openrail's own detail page); `latestMovement` now searches
every id in the identity chain, not just the activation's original one (a real secondary bug fix —
a movement reported under a post-Change-of-Identity id was previously invisible to this endpoint).
New full/authenticated-only response fields: `effective.originChange`/`destinationChange`/
`identityChange` (each `null` when nothing of that kind has happened). `apps/web/src/map/
RunPopup.tsx` shows the "was X, changed at HH:MM" detail alongside the current values in the full
view; the reduced (anonymous) view is unchanged beyond now showing current values.

**openrail (`C:\Projects\openrail-master`) — implemented but not build/deploy-verified (see Known
limitations):**

- `livetrain.c` (`/rail/livetrain` detail page): the schedule table now strikes through calling
  points before a Change of Origin's new starting point, and the header strikes through a
  superseded TRUST id alongside the new one from a Change of Identity — both already-fetched by
  the existing message-log queries, now also applied to the schedule table/header rather than only
  logged. A Change of Location strikes through the original calling point and inserts the revised
  one as a new row below it (owner's explicit detail-page spec — the one surface that _does_ use
  strikethrough, unlike RLM's live map or openrail's own summary/board pages below).
- `liverail.c` (`SUMMARY`/`DEPART`/`PANEL` modes — the summary/departure boards `report_train_
summary` renders): the `destination` column (or, for a row where this station is where the train
  terminates, the "From `<origin>`" text) is overridden (no strikethrough) from a Change of Origin
  or an in-effect part-cancellation, mirroring the owner's spec for these board pages. The visible
  4-character headcode column is deliberately **not** replaced with a raw TRUST id on a Change of
  Identity — this codebase has no verified logic anywhere for deriving a display headcode from a
  TRUST id string, and guessing at one risked showing something actively wrong on a live board;
  instead, the movement-status lookup this function already does (used for the board's own
  on-time/late/cancelled indicator) now searches every id in the run's identity chain, the same
  real bug `currentRun.ts`'s `latestMovement` had — a status/movement report filed under a
  post-Change-of-Identity id was previously invisible to this board too.

Checklist:

- [x] `packages/database/src/runResolution.ts`: `fetchTrustChanges` (+ `TrustChangeSummary`/
      `TrustLocationChange` exports).
- [x] `apps/api/src/routes/currentRun.ts`: apply effective origin/destination/locations/identity;
      chain-aware `latestMovement` lookup; `originChange`/`destinationChange`/`identityChange`
      fields (full response only).
- [x] `apps/web/src/map/RunPopup.tsx`: display current values + "was X" change detail.
- [x] `docs/API_CONTRACT.md`, `docs/adr/0009`: documented.
- [x] `openrail-master/livetrain.c`: detail-page strikethrough (origin cutoff, location
      strike-and-insert, identity strike-and-replace).
- [x] `openrail-master/liverail.c`: `report_train_summary` origin/destination override +
      identity-chain-aware movement/status lookup (SUMMARY/DEPART/PANEL boards).

Tests: `packages/database` — existing `runResolution.test.ts` unaffected (pure-function cases only;
`fetchTrustChanges` is DB-integration, covered below); `apps/api/src/routes/
currentRun.integration.test.ts` — new `"TRUST change events reflected as the run's effective state
(docs/adr/0009)"` block: Change of Origin overrides `originTiploc`/`originChange`; a part-
cancellation overrides `destinationTiploc`/`destinationChange` and reverts once reinstated; Change
of Identity surfaces `identityChange` and a movement reported under the _new_ id is still found;
Change of Location replaces a calling point in place. `apps/web/src/map/RunPopup.test.tsx` — new
case asserting the full view shows the revised origin/destination/TRUST-id alongside what each used
to be. `pnpm run build:libs`, `pnpm --filter @railway/database run build`, `pnpm --filter
@railway/api run typecheck`, `pnpm --filter @railway/web run typecheck`, `pnpm exec eslint` (the
touched files), `pnpm exec prettier --check` (the touched files) all clean; full non-integration
`pnpm exec vitest run` green (537/537; two unrelated pre-existing tests — `places.test.ts`,
`vstp.test.ts` — flake under full-suite parallel load in this sandbox and pass individually,
confirmed unrelated to this change before and after).

**The `currentRun.integration.test.ts` additions could not actually be run in this environment** —
integration tests need a real, migrated Postgres (`DATABASE_URL`) and this sandbox has neither
Docker nor a local Postgres available. They're written to the same seeding patterns every other
case in that file already uses and pass typecheck, but need a real run (CI, or against a disposable
Postgres per `docs/adr/0002`'s bridge-testing recipe) before this milestone is fully trusted.

Known limitations:

- **The openrail (C) changes are unverified beyond visual review against the existing code.** This
  environment has no C compiler (`gcc` unavailable) and no access to build/run `openrail-master`'s
  CGI binaries, so `livetrain.c`/`liverail.c` were edited by close analogy to the surrounding
  (also-unverified-by-tooling, hand-rolled) code in the same files, but never compiled, linked, or
  exercised against a real `openrail-eps` database. Build (`make livetrain.cgi liverail.cgi`) and
  manual verification against real change-of-origin/id/location/cancellation data is required
  before deploying to the production CGI host.
- **openrail's `FULL`/`FREIGHT` combined arrival-and-departure board** (`report_train`, distinct
  from `report_train_summary`) was **not** updated in this pass — same class of change, deliberately
  held back to keep the unverifiable C surface smaller for the first review, rather than spreading
  risk across a fourth function. Follow-up once `report_train_summary`'s treatment has been
  confirmed correct against real data.
- `liverail.c`'s origin/destination override (unlike its movement/status lookup) checks only the
  activation's original `trust_id`, not the full identity chain — a Change of Origin or
  part-cancellation filed under a _post-Change-of-Identity_ id would be missed on these board
  pages. Narrower than the RLM/`livetrain.c` treatment, kept this way deliberately to limit how much
  unverifiable C changed in one pass; follow-up once this milestone's build is confirmed.
- Change of Location is matched to a calling point by STANOX→TIPLOC lookup, which (like every other
  such lookup already in this codebase) can be ambiguous when one STANOX legitimately maps to more
  than one TIPLOC (platform-level TIPLOCs sharing a station STANOX) — an existing, accepted
  imprecision, not one this change introduces.
- The identity-chain walk is bounded to 8 hops as a cycle-safety measure, not a believed real limit
  — no chain anywhere near that long has been observed.

### Addendum (2026-09-17): a Change of Identity can change the run's own headcode — resolver fix, not just display

Owner correction against the first pass above, backed by a real example from the owner's own
`openrail` instance and a real resolver failure the owner had already hit: docs/adr/0010. Two
things this milestone's first pass got wrong or missed entirely —

1. `livetrain.c`'s message log "Change ID" row should never be struck through (reverted to plain
   text) — the struck-through-old/new treatment belongs on the page's own `<h2>` title instead,
   showing the _headcode_ change (decoded from the TRUST id), not the raw TRUST id itself.
2. TRUST's 10-character id encodes the run's own 4-character headcode within it (`426C02C417` ->
   `420C02C417` is headcode `6C02` -> `0C02`) — and the RLM resolver's headcode/position search
   (ADR 0006) had no way to find a run once its headcode changed this way, since
   `cif_schedules.signalling_id` never retroactively updates. Confirmed by the owner as a _real,
   already-observed_ false match, not a hypothetical: "it matched to a totally different 0C02
   elsewhere."

Fixed: `packages/domain/src/trust/trustId.ts` (`headcodeFromTrustId`, +tests);
`packages/database/src/runResolution.ts` (`findSchedulesByIdentityHeadcodeChange`, merged into
`resolveFreshRunMatch`'s candidate pool); `EffectiveIdentityChange`/`fetchTrustChanges` gain
`previousHeadcode`/`newHeadcode`; `RunPopup.tsx` shows it. openrail: `livetrain.c`'s message log
reverted (no strikethrough), its `<h2>` title gains the struck-through-old/new headcode instead;
`liverail.c`'s board pages now also override the displayed headcode column (previously deliberately
left alone, pending exactly this verification).

Tests: `packages/domain` — `trustId.test.ts` (the real example + length-guard cases).
`apps/api/src/routes/currentRun.integration.test.ts` — new `"a Change of Identity can change the
run's own headcode... (docs/adr/0010)"` block: the real 6C02→0C02 scenario now matches correctly
via `trust_activation`; a genuine coincidental collision (both activated) now reports `ambiguous`
rather than silently matching the wrong train; `identityChange.previousHeadcode`/`newHeadcode`
surfaced correctly once matched. `apps/web/src/map/RunPopup.test.tsx` — updated case asserts the
decoded headcode change is shown. `pnpm --filter @railway/domain run build`, `pnpm --filter
@railway/database run build`, `pnpm --filter @railway/api run typecheck`, `pnpm --filter
@railway/web run typecheck`, `pnpm exec eslint`/`pnpm exec prettier --check` (touched files) all
clean; `RunPopup.test.tsx`/`trustId.test.ts` pass. As with the rest of this milestone, the new
integration test cases could not actually be run (no Postgres in this environment), and the
openrail (C) corrections could not be compiled here either — see the parent milestone's own "Known
limitations" for both caveats, which still apply.

**Update, same day:** both caveats above no longer apply to this addendum specifically — CI ran the
new integration tests for real (catching and fixing two real test-isolation/assertion bugs, not a
resolver bug — see the commit history) and compiled the openrail changes cleanly (zero new compiler
warnings against the edited code). Still no runtime verification against a real `openrail-eps`
database for the C side; see the parent milestone's own "Known limitations."

### Second addendum (2026-09-17): a Change of Location revising the origin/destination point is an origin/destination change too

Owner report against a real train (`W32435`): its last calling point (`NY DBS`) was changed via a
Change of Location to `Carlisle Kingmoor Sidings (DRS)` — and being the schedule's own final
calling point, that's a destination change, not merely a revised mid-journey stop. Confirmed by the
owner as symmetric for the origin point too. Full record: docs/adr/0011.

Fixed: `fetchTrustChanges` (`packages/database/src/runResolution.ts`) gains
`originTiploc`/`destinationTiploc` parameters, matches `trust_changelocation` rows against them,
and picks the later of that and the existing `trust_changeorigin`/part-cancellation mechanisms.
openrail: `livetrain.c`'s `<h2>` title gains the same origin/destination merge (previously untouched
by any of this milestone), and its "Signalling ID" row (distinct from the title) now also gets the
struck-through-headcode treatment; `liverail.c`'s board-page origin/destination override gains the
same boundary-matching check.

Tests: `apps/api/src/routes/currentRun.integration.test.ts` — two new cases (destination via the
real NY DBS→Carlisle Kingmoor Sidings scenario; origin, symmetrically). `pnpm --filter
@railway/database run build`, `pnpm --filter @railway/api run typecheck`, `pnpm exec
eslint`/`pnpm exec prettier --check` (touched files), full non-integration `pnpm exec vitest run`
(539/539) all clean.

Known limitation (documented in docs/adr/0011, not fixed in this pass): unlike the TypeScript side,
the two C-side additions check the changelocation-boundary match _unconditionally after_ the
existing `trust_changeorigin`/cancellation check, not timestamp-compared against it — a same-
boundary event of the older kind arriving chronologically _after_ a changelocation event would
still lose to it on openrail's pages. Deliberately accepted to keep the uncompiled C surface small;
revisit only if a real case shows it mattering.

## Milestone 50 — combined berths for split-berth permissive-working groups (2026-09-17)

Owner request: some berths are a physical split trio/quad used for permissive working (e.g.
`EG0002 → EGC001 → EGB001 → EGA001`, almost immediately, with a second train then stacking behind
at B while A is occupied). There's often no room on the diagram to draw 3-4 separate berth boxes
for a group that's usually only one train deep — the ask is a single berth box that displays every
currently-occupied member joined together (e.g. "A001 B001"), settable in a few clicks in the
editor, kept a rare, explicit exception rather than the default berth shape. Max 4 members.

Design: a "combined berth" is 2-4 `tdBerth` bindings sharing one `elementId`, each carrying a new
optional `combinedOrder` (1-4) — the join order, not arrival order. Every member of a >1 group must
set a distinct `combinedOrder` (validate.ts's explicit-opt-in requirement, same precedent as
`allowDuplicate`/`inhibitedBy`); a lone binding must not set it at all. All the actual combining
logic (`joinCombinedBerthState`, `packages/domain/src/mapDelta/combinedBerth.ts`) lives in one
place: join every currently-occupied member's description in `combinedOrder`, space-separated;
report the most-recently-entered occupied member's `enteredAt` (a judgment call — several
reasonable choices exist since simultaneous occupants make "the" entered time ambiguous).

Kept the wire protocol and every renderer/client untouched: the join happens server-side, before a
`berth.updated`/`berth.cleared` delta is ever emitted, so playback (which replays the identical
wire shape), the SVG renderer, and the editor's Test-mode preview all just render
`berths[elementId].description` exactly as before — no protocol version bump.

Files changed:

- `packages/map-schema/src/document.ts` — `TdBerthBindingSchema.combinedOrder` (1-4, optional).
- `packages/map-schema/src/validate.ts` — combined-berth grouping rules (max 4, every member sets
  a distinct order, a lone binding must not).
- `packages/map-schema/src/compiler.ts` — `CompiledMapBundle.berthBindingOrder` (`tdArea|berth` →
  `combinedOrder`), optional at the type level since a map version published before this field
  existed has no such key in its immutable `compiled_runtime_bundle` (rule 11) — every reader
  treats a missing bundle-level `berthBindingOrder` the same as an empty one.
- `packages/domain/src/mapDelta/combinedBerth.ts` (new) — `joinCombinedBerthState`, the one shared
  join implementation.
- `apps/api/src/lib/liveState.ts`, `packages/database/src/mapStateReconstruction.ts` — both had the
  same latent bug: looping `Object.entries(berthBindingIndex)` and assigning `berths[elementId]`
  per key silently let the last key processed clobber every earlier member sharing that element.
  Both now group by `elementId` first and join. (`mapStateReconstruction.ts` duplicates the tiny
  join function locally rather than importing `@railway/domain`, keeping `@railway/database` a
  leaf package per its own existing header comment.)
- `apps/api/src/lib/reconstructState.ts`, `apps/worker/src/mapProjector/snapshotMaps.ts` — thread
  `berthBindingOrder` through to the reconstruction call.
- `packages/database/migrations/0034_map_binding_index_combined_order.sql` — `combined_order`
  smallint column (1-4 check) + `(map_version_id, element_id)` index for the live-delta lookup
  below.
- `packages/map-publish/src/mapBindingIndex.ts` — writes `combined_order` from the compiled bundle.
- `apps/worker/src/mapProjector/combinedBerthOverrides.ts` (new) — for a just-changed berth bound
  to a combined-berth element, looks up every sibling member's current `berth_current_state` and
  returns the joined `{description, enteredAt}` to override in the outgoing delta.
- `apps/worker/src/mapProjector/deltaBuilder.ts` — `buildDeltaMessages` takes an optional
  `combinedOverrides` map; falls back to the raw change untouched when absent (every ordinary,
  non-combined binding).
- `apps/worker/src/mapProjector/projector.ts` (`runProjectMapDeltas`, the slower/authoritative
  delta publisher) and `apps/worker/src/td/liveProjector.ts` (`publishBerthDeltas`, the ADR 0003
  hot path) both call `computeCombinedOverrides` before building messages — both publish the same
  underlying events, so both needed the fix or the hot path's correct combined text would get
  overwritten moments later by the slower path's stale single-member one.
- `apps/api/src/live/pollingDeltaSource.ts` — the dev/simple polling adapter had the identical
  per-key overwrite bug; `groupByElement` fixes it for both the diff/emit loop and the initial
  per-subscriber seed.
- `apps/web/src/map/MapRenderer.tsx` — the click-a-berth-for-run-popup reverse lookup
  (`elementIdToBinding`) had the same "last key wins" pattern; now deterministically picks the
  lowest `combinedOrder` (member 1) so clicking a combined berth always asks about the same
  physical berth rather than whichever key happened to iterate last.
- `apps/web/src/editor/commands.ts` — new `setCombinedBindings` command (replaces the whole binding
  group sharing an `elementId` in one commit, so undo restores the prior group in one step).
- `apps/web/src/editor/PropertyPanel.tsx` — `BindingFields` now takes every binding sharing the
  selected element (not just one); a "+ Combine with another berth" button adds up to 3 more
  member rows (TD area/berth, each independently committed on blur), with per-row Remove.
- `apps/web/src/editor/TestModePanel.tsx` — Simulated-mode preview (`keyToPreview`) had the same
  per-binding overwrite bug; now groups by element and calls `joinCombinedBerthState`. Live-mode
  preview needed no change (it polls the already-fixed `/state` endpoint).
- Tests: `packages/domain/src/mapDelta/combinedBerth.test.ts` (new),
  `packages/map-schema/src/validate.test.ts`/`compiler.test.ts` (new cases),
  `apps/worker/src/mapProjector/deltaBuilder.test.ts`/`combinedBerthOverrides.test.ts` (new file),
  `apps/api/src/routes/maps.test.ts` (new combined-berth `/state` case),
  `apps/web/src/editor/commands.test.ts`/`PropertyPanel.test.tsx` (new cases).

Acceptance criteria: an author can add 2-4 TD bindings to one berth element from the Properties
panel alone; when 2+ of those physical berths are occupied at once, the live map (and playback, and
the editor's Test-mode preview) show all of their descriptions joined in one box, in the
author-declared order; an ordinary, non-combined berth is completely unaffected (same behavior,
same one query per delta as before).

Tests run: `pnpm run typecheck` (all 10 packages/apps clean), `pnpm run test` (562/562, including
the new cases above), `pnpm exec prettier --check` (touched files clean — 7 pre-existing warnings
elsewhere untouched by this change).

Migrations: `0034_map_binding_index_combined_order.sql` (additive: nullable column + check
constraint + index — no backfill needed, no lock risk on the small `map_binding_index` table).

Known limitations / follow-up: no visual indicator in the editor canvas itself that a berth is
combined (only the Properties panel shows it) — low priority since this is meant to stay a rare
exception. `enteredAt`'s "most-recently-entered" tie-break is a judgment call, not confirmed against
a real multi-train scenario yet. The click-a-berth run popup only ever asks about the lowest-order
member; showing per-member run info for a combined berth is deferred.

### Addendum (2026-09-17): dashed editor outline, every member shown in the run popup, sticky close button

Follow-up owner feedback closed the two deferred items above and fixed an unrelated popup nuisance:

1. **Editor-only dashed outline.** A combined berth's `Rect` in `EditorCanvas.tsx` gets a dashed
   stroke (`dash={[4, 3]}`, only when 2+ `tdBerth` bindings share the element) so the author can
   spot a split-berth group at a glance without opening the Properties panel. Public
   `MapRenderer.tsx` is deliberately untouched — scoped to "in the editor" per the request.
2. **Every occupied member in the run popup**, not just the lowest-order one. Owner was offered a
   picker (show one member, let the visitor switch) or all members shown successively with a
   divider; went with the latter — no extra click, nothing hidden. `RunPopup.tsx` restructured:
   the fetch/poll loop for every member now lives in `RunPopup` itself (one effect, keyed on a
   stable `membersKey` string so remounts aren't required to react to a different berth), and a
   new pure `RunPopupMemberSection` renders one member's detail with a heading (`tdArea berth`)
   only shown when there's more than one. A CSS adjacent-sibling rule
   (`.map-inspector__member + .map-inspector__member`) draws the divider only between two
   _actually-rendered_ member sections — a vacant member renders nothing at all (not a hidden
   placeholder), so the divider count self-corrects as members come and go while the popup is
   open. The whole popup still closes once every member has gone vacant, matching the original
   single-berth "close quietly" behaviour; a single vacant member among several just drops its own
   section. `MapRenderer.tsx`'s `elementIdToMembers` now collects every member per element
   (previously `elementIdToBinding` kept only the lowest-order one).
3. **Sticky popup close button.** `.map-inspector--run`'s title bar is `position: sticky; top: 0`
   inside the popup's own scrolling box (previously the whole box, title included, scrolled
   together, so a long combined-berth popup could scroll the close button out of view).

Files: `apps/web/src/editor/EditorCanvas.tsx`, `apps/web/src/map/RunPopup.tsx`,
`apps/web/src/map/MapRenderer.tsx`, `apps/web/src/styles.css`. `RunPopupProps.tdArea`/`berth`
still work unchanged for every existing single-berth caller — `members` is additive.

Tests: `RunPopup.test.tsx` (+3: successive multi-member display, a vacant member quietly omitted
without closing, closes once every member is vacant), `MapRenderer.test.tsx` (+1: combined-berth
click opens a popup with both members). `pnpm run typecheck` clean, `pnpm run test` 566/566,
`pnpm exec prettier --check` clean on every touched file.

## Milestone 51 — admin "Query Berths" tool (2026-09-17)

Owner request: a self-service replacement for repeatedly asking for a one-off manual SQL query
against `td_berth_event` — an admin-only page under a new "Berths" nav item where the owner can
pick one or more TD areas, a headcode, and a date/time range, and get every matching berth step
back in time order (from/to berth, step type), instead of going through chat each time.

Design: a new admin-gated `GET /api/v1/admin/berths/query` route reads `td_berth_event` directly
(not the `berth_occupancy` projection the existing `/api/v1/descriptions/:description/history`
route reads) so results show every individual CA/CB/CC/CT step, not just resulting occupancy
intervals. `tdAreas` (comma-separated, required, at least one) and `headcode` (matched against
`description`, required) are both mandatory — the area filter keeps the query on
`td_berth_event_area_idx (td_area, event_at desc)` (migration 0006) rather than scanning
nationwide, and ordering by `event_at` (not a global sequence column) means the query-plan pitfall
already on file for this table doesn't apply here. `from`/`to` reuse the existing bounded-range
helper (`parseTimeRange`, max 7 days, defaults to the last 7 days), and results are cursor-paginated
like the other history routes.

The web app gets a new "Berths" nav item (admin only, same gate as "Users"/"TD boundaries") that
opens a hub page (`/admin/berths`, `AdminBerthsPage.tsx`) rather than jumping straight to the tool —
deliberately, so tooling added under "Berths" later doesn't need a new top-level nav entry each
time. Its one current link goes to "Query Berths" (`/admin/berths/query`, `BerthQueryPage.tsx`): a
multi-select of TD areas (populated from the existing `GET /api/v1/td/areas`), a headcode field,
and `datetime-local` from/to fields, submitting to the new route and rendering results in a table
(reusing the existing `.admin-users-page`/`.users-table`/`.panel-card`/`.field` classes so the page
matches the rest of the admin section) with a "Load more" button for pagination.

Files changed:

- `apps/api/src/routes/admin/berthQuery.ts` (new), `apps/api/src/routes/admin/
berthQuery.integration.test.ts` (new) — the query route and its integration test (fixture rows
  via the existing `testSupport/tdEvents.ts` helper).
- `apps/api/src/server.ts` — registers the route in its own `requireRole("admin", ...)`-gated scope,
  same pattern as the TD-boundaries/admin-map scopes.
- `apps/web/src/useRoute.ts`, `apps/web/src/useRoute.test.ts` — `/admin/berths` and
  `/admin/berths/query` routes.
- `apps/web/src/App.tsx`, `apps/web/src/App.test.tsx` — admin gate for both new routes, "Berths" nav
  link (active for either route), page wiring.
- `apps/web/src/auth/AdminBerthsPage.tsx` (new, + test) — the "Berths" hub page.
- `apps/web/src/auth/BerthQueryPage.tsx` (new, + test) — the query tool itself.
- `apps/web/src/styles.css` — `.admin-berths-page__tools` (hub link list), `.berth-query-page`
  (wider max-width than the shared 720px admin column, for the six-column results table).
- `docs/API_CONTRACT.md` §4a — documents the new endpoint.

Acceptance criteria: only an admin session sees the "Berths" nav link or can reach either new route
(a non-admin or logged-out visit redirects, matching every other `/admin/*` route); searching
requires at least one TD area and a non-empty headcode; results are raw berth-to-berth steps in
ascending time order, scoped to exactly the requested area(s)/headcode/range; nationwide capture
and every other admin page are unaffected (additive routes/nav only).

Tests run: `pnpm run typecheck` (all packages/apps clean), `pnpm exec vitest run` (571/571, full
unit suite, including the new `useRoute`/`App`/`AdminBerthsPage`/`BerthQueryPage` cases),
`pnpm exec prettier --check` clean on every touched file. The new integration test
(`berthQuery.integration.test.ts`) was written against this session's real fixture helper but not
executed here — no local `DATABASE_URL`/Postgres was available in this environment; run
`pnpm run test:integration` against a real database before merging.

Migrations/configuration: none — no schema change, reuses existing `td_berth_event` columns and
indexes.

Known limitations / follow-up: no CSV/export option; no saved/recent searches; the TD-area picker
is a plain multi-select rather than a searchable/checkbox list (fine at the current ~dozens of
observed areas, may want revisiting if that grows much further).

## Milestone 53 — multi-line station names and a neutral section symbol (2026-09-20)

Two owner requests in one editor pass.

**Multi-line station names.** `station.name` now stacks on `\n` the way `label.text` always has —
asked for "for spacing reasons" on a crowded schematic. The public SVG renderer already split the
name into `<tspan>`s, and Konva wraps natively, so the gap was purely in authoring: the Properties
panel's **Name** field was a single-line input with no way to enter a newline at all. It is now a
textarea, with a hint that the `[CRS]` suffix lands on the last line. The berth panel's station
picker flattens newlines to spaces, since a `<option>` renders them as one run of text.

**Neutral sections.** A new `neutralSection` element type and matching tool, drawn as Sign AJ02
Issue 1 ("Neutral Section Indication Board", RSSB, June 2015 — the PDF the owner supplied): a
white rounded square with the black two-bar symbol, reproduced to the drawing's own 600-unit
dimensions. `MAP_STYLE.neutralSection` holds those dimensions as fractions of 600 and
`neutralSectionGeometry` turns them into the board rect, four symbol rects and a label anchor, so
both renderers draw one identical sign from a single source (rule 13). The board defaults to 20
map units — two squares of the default grid, per the owner's follow-up — and `size` is editable
per sign. Display only: no binding, no live state, nothing inferred (rules 9/10). This is
explicitly the generic shape for the lineside-feature family the owner has flagged next (tunnels,
viaducts, signal boxes).

Files changed:

- `packages/map-schema/src/style.ts` — `MAP_STYLE.neutralSection` (AJ02 dimensions, colours,
  default size 20); `MAP_CSS_TOKENS.neutralSectionBoard`/`neutralSectionSymbol`.
- `packages/map-schema/src/geometry.ts` (+ test) — `neutralSectionGeometry`, shared by both
  renderers.
- `packages/map-schema/src/document.ts` (+ test) — `NeutralSectionElementSchema` in the element
  union; a doc comment recording that `station.name` is newline-aware.
- `packages/map-schema/src/index.ts` — new exports.
- `apps/web/src/map/MapRenderer.tsx` (+ test) — `renderNeutralSection`.
- `apps/web/src/editor/EditorCanvas.tsx` (+ test) — Konva sign rendering, tool default element,
  Labels-layer hint, board-sized `elementBounds` for rubber-band select.
- `apps/web/src/editor/EditorState.tsx`, `ToolPalette.tsx` — the `neutralSection` tool.
- `apps/web/src/editor/PropertyPanel.tsx` (+ test) — station Name textarea, flattened station
  picker, the neutral-section form; `NumberField` gained an optional `min` that snaps a rejected
  entry back to the stored value instead of leaving the field showing a number the document never
  took.
- `apps/web/src/styles.css` — the two new colour tokens.
- `docs/MAP_EDITOR_SPEC.md` — the `neutralSection` section and the station multi-line rules.

Acceptance criteria: a station name containing newlines renders as stacked centred lines in both
the public map and the editor, with `[CRS]` on the last line, and is editable in the Properties
panel; the neutral section tool places a sign whose geometry matches the AJ02 drawing exactly at
any `size`; both renderers draw it identically from the shared helper; the element carries no
binding or live state and no ingestion/projection path is touched.

Tests run: `pnpm run typecheck` (clean), `pnpm exec vitest run` (full unit suite), plus a
geometry test that asserts the computed board/bars against Sign AJ02's own published dimensions.

Migrations/configuration: none — additive element type in the canonical document only. Already
published immutable map versions are unaffected (rule 11); drafts saved before this parse
unchanged.

Known limitations / follow-up: the sign's label is single-line (use a separate `label` element for
more); there is no dedicated lineside-feature layer yet, so signs land on Labels; tunnels,
viaducts and signal boxes are not implemented — they should reuse this element's generic shape.

### Addendum (2026-09-20): half-grid placement and a detachable label

Two follow-ups from the owner after seeing the sign on the map.

**Half-grid snap.** A neutral section places and drags on `gridSize / 2`. Rather than add a
fourth copy of the `platform`/`platformNumber` ternary, the rule moved into a shared
`snapStep(type, gridSize)` + `HALF_GRID_TYPES` set in `EditorCanvas.tsx`, which the placement and
positioned-drag paths now both call. The polyline-vertex paths were left as they were — only
`trackPath`/`platform` reach them, so routing them through the helper would have been churn with
no behaviour change.

**Detachable label.** New optional `neutralSection.labelOffset`. It is an offset from the board's
centre, not an absolute point, so a detached label still moves with its sign and survives
copy/paste; `labelPosition` is ignored while it is set but kept, so reattaching restores the side
the author last picked. `neutralSectionGeometry` resolves the two cases, so the public renderer
needed no change at all. In the editor the label becomes its own draggable Konva node inside the
sign's group — a draggable child takes drag priority over its draggable parent, so the label moves
alone and the board still moves the whole sign. "Detach label" seeds the offset from the label's
current drawn position, so clicking it never makes the label jump (asserted in the panel test).

Files changed: `packages/map-schema/src/document.ts`, `geometry.ts` (+ both tests),
`apps/web/src/editor/EditorCanvas.tsx` (+ test), `PropertyPanel.tsx` (+ test),
`apps/web/src/map/MapRenderer.test.tsx`, `EditorApp.test.tsx`, `docs/MAP_EDITOR_SPEC.md`.

Migrations/configuration: none — `labelOffset` is optional and absent means "attached", so every
existing document keeps its current appearance.

Known limitations: a detached label is always centred on its offset; there is no per-label
alignment control. Dragging it has no live guide/snap indicator beyond the half-grid snap itself.

## Milestone 54 — CI housekeeping: prune old runs and images (2026-09-20)

Owner request: the Actions tab and GHCR had been accumulating since Milestone 20 made every push
to `main` build, publish and deploy (202 `ci.yml` runs by 2026-09-20, plus a tagged image per
service per commit).

A `cleanup` job appended to `.github/workflows/ci.yml`, after `deploy`:

- **Workflow runs — keep 3.** Deletes every older _completed_ run of `ci.yml`. Scoped to this one
  workflow rather than `repos/.../actions/runs`, so a second workflow added later doesn't have its
  history silently wiped too.
- **GHCR images — keep 10 per service** (`-api`, `-worker`, `-web`), via
  `actions/delete-package-versions@v5`.

Owner decision on the keep counts (asked before implementing, 2026-09-20): runs pruned hard to 3,
but images kept to 10 rather than 3, because a deploy pinned to an older commit SHA can only
re-pull while that SHA's image still exists — 3 would have capped rollback at the last three
deploys. The newest version is always kept, so `:latest` (what Watchtower pulls) is never at risk.

The job is `continue-on-error: true` and runs under `always()`: housekeeping must never turn a
green build red, never block the deploy above it, and must still prune after a red run.

Files changed: `.github/workflows/ci.yml` only.

Known limitations / follow-up: `GITHUB_TOKEN`'s `packages: write` is documented for publishing,
and deleting versions of a **user-owned** GHCR package may return 403. The image steps therefore
read `secrets.GHCR_CLEANUP_TOKEN || github.token` — if the first real run shows the image steps
403ing, add a `GHCR_CLEANUP_TOKEN` PAT with `delete:packages` and nothing else changes. Run
deletion uses `actions: write`, which is unambiguous. The first execution will delete ~199 runs;
their logs are not recoverable.

## Milestone 55 — lineside features: tunnel, viaduct, water, level crossing (2026-09-20)

Owner request, following Milestone 53's neutral section: "a tunnel tool … a viaduct tool … a
river/water tool … a level crossing tool", the last with "indications for barriers up / barriers
down that can optionally be set and driven by S class data".

**Owner decisions (asked before implementing, 2026-09-20):**

- Level crossings ship complete — the drawable element _and_ the S-Class barrier state — in one
  milestone, rather than staging the live-data half.
- Scenery paints below the track via a negative `zIndex` rather than a new layer-creation feature,
  so it works on Lancaster/Blackpool and every existing draft immediately with no migration. A
  newly seeded map additionally gets a Scenery layer for tidiness.

**Shared groundwork.** Four new element types all needed the same optional caption, so
Milestone 53's neutral-section-only label was generalised into `placedLabelFields` (document) and
`placedLabelAnchor(bounds, label)` (geometry), which `neutralSectionGeometry` now delegates to —
its existing tests passing unchanged is the evidence that refactor was behaviour-preserving.

Two latent bugs were fixed on the way, both the same shape: a hardcoded element-type list that a
new points-based type would silently fall out of. `commands.ts`'s `hasPoints` (which would have
written `x += dx` onto an element with no `x`, corrupting the document on a move),
`compiler.ts`'s bounding box, and `MapRenderer`'s `elementCenterPoint` are all structural now.

**Tunnel / water** are polygons on the platform model; **viaduct** is a polyline on the track
model, rendered as a wider stone deck beneath the rails and deliberately excluded from
`weldTrackPaths` and `topology`. All three place and drag on half-grid steps and default to
`zIndex: -1`.

**Level crossing + barriers (ADR 0014).** The road across the railway, with barrier arms whose
position comes only from a bound S-Class bit. The key implementation decision is that
`computeSignalStates` is not actually signal-specific — it resolves "one bound bit" into "two
states or blank", including feed-gap trust, the live overlay and the lookback window — so barriers
reuse it verbatim and convert vocabulary at the edges (`down` ≡ `on`, the restrictive state).
Signals and crossings for a map resolve in a **single** call, so they cannot disagree about the
facts or the instant. A barrier binding is its own `tdSBitBarrier` type, not a widened `tdSBit`,
so a barrier bit can never be consumed as a signal aspect; the database enforces the pairing.

Files changed:

- `packages/map-schema/src/` — `style.ts` (tunnel/viaduct/water/levelCrossing/placedLabel),
  `document.ts` (four element types, `placedLabelFields`, `tdSBitBarrier`), `geometry.ts`
  (`placedLabelAnchor`, `pointsBounds`, `levelCrossingGeometry`), `compiler.ts` (barrier index,
  structural bounding box), `validate.ts` (barrier binding rules), `index.ts`.
- `packages/domain/src/td/signalState.ts` — the barrier vocabulary conversion.
- `packages/protocol/src/liveWsMessages.ts` — `crossings` in the snapshot (optional on the wire),
  `crossing.updated`.
- `packages/map-publish/src/mapBindingIndex.ts` — publishes barrier bindings.
- `packages/database/migrations/0039_level_crossing_barrier_bindings.sql`.
- `apps/api/src/lib/` — `liveState.ts` (`sClassStatesForBundle`), `reconstructState.ts`,
  `signalEvents.ts` (playback covers crossings); `routes/liveMap.ts`, `routes/maps.ts`.
- `apps/worker/src/td/liveProjector.ts` — barrier bindings cache + `crossing.updated` deltas.
- `apps/web/src/` — both renderers, tool palette, editor state, property panel (shared
  `PlacedLabelFieldset`, `BarrierBindingFields`), `map/types.ts`, `useLiveMapSocket`,
  `usePlayback`, `useMapData`, `MapView`, `styles.css`.
- `docs/adr/0014-level-crossing-barriers-from-s-class.md`, `docs/MAP_EDITOR_SPEC.md`.

Acceptance criteria: all four tools place, reshape, drag and label (attached or detached) in the
editor and render identically on the public map; tunnels and water paint below the rails on both a
freshly seeded map and an existing draft; a viaduct is never welded into track geometry; a level
crossing renders blank barriers until bound, and a bound one shows up/down from its bit in live,
`/state?at=` and playback alike; nothing infers a barrier position from anything but its bit;
nationwide ingestion and every existing element type are untouched.

Migrations/configuration: **`0039_level_crossing_barrier_bindings.sql` must be applied before
publishing a map containing a barrier binding.** It widens three check constraints on
`map_binding_index` (a small table) and adds two partial indexes. It deliberately drops the old
checks by _looking them up_, because two of the three were column-level checks with
Postgres-generated names this repo cannot verify offline — hardcoding a wrong name would have left
the narrower check in place and rejected every barrier row at publish time.

Known limitations / follow-up: the migration and the barrier live path have **not** been exercised
against a real database in this session (no local Postgres; see Tests run). A detached label is
always centred on its offset, with no per-label alignment. Level crossings have no dedicated
S-Class definition/discovery help, unlike signals (Milestone 36c) — the address/bit must be known.
There is still no way to add a layer to an existing map, so scenery on an already-drafted map
lands on whatever layer matches and relies on `zIndex: -1`.

### Addendum (2026-09-20): editor fixes and the barrier redesign, after owner review

The owner authored a crossing on `mroc-blackpool` and found four problems.

**Vertex handles were missing entirely on all three new shapes.** They could not be reshaped at
all: tunnel and water had no corner handles, a viaduct had no endpoint handles. The handles were
written out inline per element type, so the Milestone 55 shapes simply had none. Extracted into
one `renderVertexHandles` and given to all three.

That turned out to be the same latent bug as the `hasPoints` one, in four more places: every
vertex operation hardcoded `element.type === "platform"` as its test for "is a closed polygon" —
the wrap-edge insertion, the minimum vertex count, and two snap-step lookups. All now go through
`POLYGON_TYPES` / `isClosedShape` / `snapStep`, so tunnel and water behave like the platform they
were modelled on. The minimum-vertex fix matters beyond cosmetics: removing a corner could
previously take a tunnel below the 3 points its schema requires, making the document
unpublishable.

**Width controls.** `viaduct.width` is a new optional field (optional so an already-authored
viaduct keeps rendering — `viaductWidth()` supplies the old track-derived default). A tunnel's
width is not a stored field but a transform: `scaleShapeWidth` scales the outline about its own
centre, so the Width box sets the bore width without moving the tunnel or changing its length.

Adding `width` to viaduct immediately broke berth resizing, which guarded on `"width" in element`
as a proxy for "is a berth" — a guard that silently stopped meaning that the moment a second type
had a width. Now tests `element.type === "berth"`.

**Barriers redesigned** (owner preference, replacing the Milestone 55 drawing). Two half-barriers
on diagonally opposite posts, each at a road edge: `up` parks them along the road edge pointing
away from the railway, `down` rotates them 90 degrees about the same posts to lie across the road
and meet in the middle, and `blank` uses the lowered, track-parallel geometry in grey. Same post
and same arm length in both states, so it reads as one mechanism rotating. Verified by rendering
the three states rather than by reading the numbers.

Files changed: `packages/map-schema/src/{geometry,document,style,index}.ts` (+ geometry tests),
`apps/web/src/editor/{EditorCanvas,PropertyPanel}.tsx`, `apps/web/src/map/MapRenderer.tsx`,
`docs/MAP_EDITOR_SPEC.md`.

Known limitations: a raised arm can overshoot the road ends, because keeping the rotation
length-preserving means the arm is `roadWidth` long regardless of `roadLength` — tunable per
crossing via Road length. A tunnel's Width assumes it is traced along a horizontal track
(`scaleShapeWidth` takes an axis, but the panel only offers the `y` case).

## Milestone 56 — 14 days of S-Class bit history, backfilled (2026-09-20)

Owner request, out of an M9 investigation (below): the S-Class explorer could only ever look back
to the moment Milestone 36a's decoder was deployed (2026-09-19 14:58 UTC), because
`td_s_bit_transition` starts there. Everything needed to reconstruct the earlier history was
already retained — `td_s_event` keeps `message_type`, `address` and `raw_value` untouched for rows
written long before the decoder existed (`decode_status = 'raw_only'`, `decode_version` null) — so
this replays them.

**`backfill-s-class-bits`** (`apps/worker/src/commands/backfillSClassBits.ts`), a new one-shot:

- Decodes historic `td_s_event` rows through the _same_ `foldSClassEvents` +
  `insertSBitTransitionsBulk` the live projector uses, so the backfilled rows cannot drift from
  the live ones. `insertSBitTransitionsBulk` was exported from `td/projector.ts` for this rather
  than copied.
- Writes **only** `td_s_bit_transition`. It never touches `td_s_current_state` — that table is
  "the value of this byte _now_" and is what live/playback signal state resolves from (CLAUDE.md
  rules 9/10); replaying historic events into it would drag live signals backwards. The fold's
  prior state is therefore held in memory, per area, carried across slices.
- **Also fills `td_s_event`'s decode columns** (`decoded_bitset`, `decode_status`,
  `decode_version`, `decode_error_code`) in the same pass, default on, `--skip-decode` to opt out.
  This is what makes _replay and `/state?at=`_ work, and it is a different table from the
  transitions the explorer reads: `fetchSByteFactsAt` requires `decode_status = 'decoded'`, so
  history left as `raw_only` renders every signal blank no matter how many transitions exist.
  Found the hard way — M9's transitions were backfilled first and replay still showed nothing at
  7 days ago (production check, 2026-09-20: 0 decoded rows vs 1,448 raw rows in the same window).
  Only `raw_only` rows are updated, so a row the live projector already decoded is never
  overwritten, and an undecodable row is recorded `unsupported` with its error code rather than
  left silent (rule 18). This revises this command's original "never writes `td_s_event`" stance:
  the raw truth (`message_type`/`address`/`raw_value`) is untouched and `decoded_bitset` is a
  derived projection of it, which rule 3 requires to be rebuildable.
- **Signals render blank where decode data is absent, by design** — `resolveSignalStates`
  initialises every signal to `blank` and only overwrites it when a trusted fact exists. Jumping
  to a time before an area was backfilled therefore greys out its signals rather than guessing
  (rules 9/10). That is existing behaviour, verified, and deliberately preserved.
- **Run it per area, on demand.** Measured cost is dominated by page-access locality, not volume:
  the transitions INSERT is FK-bound at 18.9 ms/row (the FK probe into the 159M-row
  `raw_feed_event` is 83% of it — 21.6 s of 26.2 s for 983 rows), while the decode UPDATE, which
  touches no FK column, is 3.8-3.9 ms/row. Per area that is minutes (M9: 160,207 events); all 176
  areas would be days, which is why nationwide is not the intended mode. Owner decision
  (2026-09-20): backfill an area when it is actually needed, and let the live projector accumulate
  the rest — in 14 days the question disappears on its own.
- Idempotent (`td_s_bit_transition_source_uk` → `on conflict do nothing`), so an interrupted run
  is resumed by simply re-running it. **Dry-run by default**, like `prune-partitions`; `--execute`
  writes.
- Walks **slices outer, areas inner** — `--slice-hours` (default 6 h) at a time, every area
  through one slice before moving on, pausing `--sleep-ms` (default 250 ms) after each so a
  multi-hour backfill yields to the live projector. This ordering was measured, not assumed
  (2026-09-20): every area's rows for a period are interleaved on the same heap pages, so a slice
  read cold cost 3 287 ms against 14 ms once cached, and a _second_ area over the same slice
  already found 15 % of its pages resident. Area-outer would instead sweep the whole 14 days
  (~34 GB, far past RAM) once per area, evicting everything before the next area re-read the very
  same pages.
- The per-slice read wraps its area/window filter in a `materialized` CTE before ordering by
  `ingestion_sequence` — without it the planner leaves the `(td_area, event_at desc)` index for a
  nationwide scan of a 20 GB table (the pitfall from Milestone 33). Verified on production: an
  index scan of the single month partition.
- `--to` defaults to where this area's existing coverage starts, so the default run fills the gap
  before it and re-reads nothing. **Scoped per area** — an earlier version took `min(event_at)`
  across the whole table, which was fine on a virgin table and wrong the moment a second area was
  backfilled: once M9 reached back to 2026-09-05, a bare `--area XX` on any other area computed
  its window from _M9's_ boundary and silently targeted the wrong fortnight. Caught the same day
  by reading the boundary line of a dry run, and confirmed against production: global boundary
  2026-09-05, but M8 and R1 correctly 2026-09-19 (where the live projector started) once scoped.
  This matters specifically because the intended mode is on-demand, one area at a time.

**Explorer reach (`apps/api/src/routes/admin/sClass.ts`, `apps/web/src/auth/SClassExplorerPage.tsx`):**

- `CORRELATION_MAX_HOURS` 7 days → 14 days.
- The bit grid's hardcoded 24 h activity window became `?windowHours=` (default 24 h, capped at
  14 days), surfaced as an "Activity window" selector (24 h / 3 d / 7 d / 14 d) that also drives
  both suggestion tools' `from=`. The response field `changes24h` was renamed `changes`, since it
  is now window-relative and the old name would have been a lie.

**Production sizing measured before building (2026-09-20):** 69.4 M S-Class events across 176
areas in the 14-day gap; the live decoder writes ~3.28 M transitions / 770 MB per day, so a full
14-day backfill is roughly 46 M rows / ~11 GB against 601 GB free. Partitions already exist
(`td_s_bit_transition` is in `PARTITIONED_TABLES`) and pruning is manual, so the history persists
once written.

**Origin — the M9 investigation that prompted this.** Asked to find M9's level-crossing state bit
(the crossing between signals 3879 and 3870). Findings, from 24 h of M9 transitions:

- Polarity: **bit set = signal off/cleared**, proved by the clear→0 transition coinciding 52/52
  (S3879) and 45/46 (S3870) with the CA step out of that signal's own berth at 0 s median offset.
- M9 has two signal populations: controlled (~5–12 % duty) and automatic (~89 % duty).
- **There is no level-crossing bit in M9** — no bit is invariant at both signals' clears except
  the ~89 %-duty automatics (trivially so), and none contains both route windows. The owner
  independently confirmed M9 publishes signals and routes only.
- Identified `0C`/4 as the **route bit for S3879** (set at 51/51 of its clears, 52 SET periods,
  46 s median lead) and `0C`/2 as the **route for S3870** (46/46, 83 s lead). The route→clear gap
  is never under 25 s and does not track the train's arrival, so it is the crossing's lowering and
  proving time — an indirect proxy only, deliberately **not** rendered as crossing state
  (CLAUDE.md rule 10).

Tests: 10 new unit tests for the backfill's pure parts (argument validation, slice tiling, and
`td_s_event` row → fold event including the `raw_feed_event` id the transition FK references),
plus an explorer test that the activity window re-queries the grid.

**Follow-up:** the backfill has not yet been run against production — it is dry-run by default and
the ~11 GB / multi-hour `--execute` pass is the owner's call to schedule off-peak.

## Milestone 57 — the train popup works in playback (2026-09-20)

Owner report: clicking a train on the playback map did nothing, while the same click on the live
map opens the run popup.

Not a missing feature and not a deliberate gate — the click handler and `RunPopup` are the same
shared `MapRenderer` code in both modes. The popup _opened_ and then immediately destroyed
itself: it fetches `current-run`, which had no notion of time and read `berth_current_state`
("who is in this berth **now**"). A berth occupied half an hour ago is almost always vacant now,
so the request 404'd, the member settled as unoccupied, and `allSettled && !anyOccupied` closed
it — before its first paint, thanks to the deliberate "render nothing until every member has
settled" guard added 2026-09-14 (which is correct for live, and is what turned this into a
completely dead click rather than a visible flash). A worse latent case sat behind it: where the
berth _was_ occupied now by some other train, the popup would have shown today's live train's
detail as if it were the one on screen in playback.

**`GET .../current-run?at=<iso>`** (`apps/api/src/routes/currentRun.ts`):

- Reads the occupancy **covering that instant** from `berth_occupancy` (started at or before
  `at`, still open or released after it) instead of `berth_current_state`. Malformed `at` is a
  400 (`INVALID_AT`), never silently answered as "now".
- **Reuses the identification the live map already made**, which is the whole point (owner's
  own framing: "why re-resolve when I have resolving done on the live map?"). The occupancy's
  `berth_occupancy_run_link` row (Milestone 39, docs/adr/0007) was written while the train was
  live — by a click here or by `run-lineage-daemon`'s proactive sweep — and carries the traffic
  day it was actually resolved against. The existing lineage branch then renders it unchanged.
  This is why the milestone needed no new date arithmetic: `effectiveTrafficDay` already comes
  from the link, not from `londonToday(new Date())`.
- **Fallback for occupancies with no link** (owner decision, 2026-09-20, chosen over reporting
  them `unmatched`): the same `resolveFreshRunMatch`, keyed to `at`. Both `today` and
  `nowMinutes` derive from `at`, so docs/adr/0008's two-date `[today, yesterday]` window follows
  the instant being viewed. `resolveFreshRunMatch` already takes both as explicit arguments and
  derives its own `yesterday` via `previousCalendarDate(today)`, so the seam existed by design
  and no boundary logic was added here. Worked case, confirmed with the owner before building:
  a 23:50 departure inspected at 00:30 the next day gets `today = <the 20th>` and probes
  `[<20th>, <19th>]`, matching the 19th-dated schedule exactly as a real 00:30 live click would.
- **`?at=` never writes a run link.** Browsing history is a read; it must not rewrite stored
  lineage, and a historical re-resolution is weaker evidence than the live one it would
  overwrite (garner's activation/movement data has moved on). This also means a stored link and
  a fresh resolution can never contradict each other — the fallback only runs where no link
  exists, and what it computes stays in the response rather than becoming a new fact about the
  past.
- **24-hour lower bound on `entered_at`** — a partition-pruning bound, not a business rule.
  `berth_occupancy` is partitioned monthly, so `entered_at <= at` alone has no lower bound and
  makes the planner touch every partition ever created (the same class of mistake as the
  2026-09-14 run-lineage incident). Verified on production, 2026-09-20: bounded prunes to the
  single current partition (`Subplans Removed: 6`, 4 shared buffers); unbounded scans four
  (2026_07, 2026_08, 2026_09, default, 12 buffers). A real TD occupancy lasts minutes.

**Web** (`RunPopup.tsx`, `MapRenderer.tsx`, `MapView.tsx`) — prop threading, no reducer changes:

- `MapView`'s `PlaybackView` passes `pb.atIso` → `MapRenderer`'s new `atIso` → `RunPopup`.
  Live passes nothing and its request URL is byte-for-byte unchanged.
- `RunPopup` **freezes `atIso` at mount.** The playback clock ticks several times a second;
  following it would hammer the API and flicker the popup between trains as the berth changes
  hands underneath it. A click means "tell me about this train, at this moment".
- **No polling when historical** — a past instant's occupancy and link are settled facts. The 5s
  poll exists only because garner's mirror advances every ~20s beneath a _live_ berth.
- The title names the frozen instant in `Europe/London` (rule 4), so a frozen popup can't be
  mistaken for a live one that has stopped updating.

Not done: nothing here changes what playback _renders_ — signals and barriers still go blank
before an area has been decoded (Milestone 56), which is correct and deliberate.

## Milestone 58 — realistic crossing barriers (2026-09-21)

Owner request: an optional "realistic crossing barriers" tickbox on level crossings, drawn from
reference photos — red and white banded arms with a white fence beneath, and a road with a white
centreline. Only for crossings without S-Class data. Owner decisions during the build: draw the
barriers in the down position ("that's fine, no issues"), and the look need not be strictly top
down ("happy for crossings to look like they're viewed from an angle").

**Document:** `levelCrossing.realisticBarriers` — optional boolean, so every existing crossing
parses unchanged and keeps the schematic look. Unticking removes the field rather than storing
`false`.

**Geometry** (`realisticLevelCrossingGeometry`, `packages/map-schema/src/geometry.ts`), additive —
`levelCrossingGeometry` and its owner-designed barrier rotation are untouched:

- Each arm is exactly the schematic `down` arm, so ticking the box restyles a crossing without
  moving it. Bands divide each arm into an odd count, so both ends are red as on a real barrier.
- The skirt hangs from the arm's underside along its screen-downward perpendicular: straight down
  at the usual orientation 0 (like the photos), and a vertical arm still gets a real skirt instead
  of one collapsed onto itself.
- Asphalt covers each approach from the barrier outwards; **the railway between the barriers is
  left unsurfaced**. A crossing paints above the rails (Track layer, zIndex 0), so a solid road
  there would hide the running line; leaving it open keeps every track visible, double track
  included, without splitting one element across two paint layers.
- The centreline stops where a skirt hangs out over its approach — found in a rendered preview,
  where the line showing between the pickets read as a stray, thicker picket.
- No state argument at all: the function cannot draw the arms up.

**Mutual exclusion with S-Class bindings** (ADR 0014 addendum), enforced at every layer:

- PropertyPanel: the tickbox is disabled, with the reason, on a bound crossing; "Bind barriers" is
  disabled while it is ticked. Clearing an existing binding stays possible.
- `validateMapDocument`: new error `realistic_barriers_on_bound_crossing`, beside the existing
  barrier-binding rules, so the combination is unpublishable rather than merely discouraged.
- MapRenderer: draws the realistic picture only when the crossing's state is `blank`, so a live
  up/down reading can never be hidden behind a fixed down drawing.

**Renderers:** the public SVG renderer and the Konva editor canvas both draw from the shared
geometry (rule 13). Unlike a live barrier state — which the editor canvas deliberately never shows —
the realistic drawing _is_ previewed on the canvas, because it is authored scenery in a fixed pose,
not live data. None of it uses `stateColors`: the red is the arm's paint (`realistic.armRed`).

**ADR 0014** gains an addendum reconciling this with its rejected "manual, author-set barrier
state": a drawing style with no state value, allowed only where no state exists, in the pose that
never suggests a road is clear.

**Tests:** 8 geometry (arm matches the schematic down arm; always down; odd band count; skirt hangs
down; vertical-arm skirt; railway left unsurfaced; centreline clears an outward skirt; rotation),
3 validation, 3 renderer (draws the picture without state colours; live state wins; unflagged
crossing unchanged), 4 PropertyPanel (commits; unticking removes the field; disabled when bound;
binding refused while ticked).

Not verified: the Konva editor branch was checked by typecheck and shares its geometry with the
tested SVG path, but was not rendered in a browser — jsdom can't draw a canvas.

## Milestone 59 — realistic crossings by default, raised barriers, inferred crossings (2026-09-21)

Owner requests, recorded as [ADR 0015](adr/0015-inferred-crossing-state-and-realistic-default.md):
make Milestone 58's realistic drawing the default for every crossing, bound or not; add a raised
pose; and let a crossing be driven three ways — undriven (no S-Class coverage), by an S-Class
crossing bit (ADR 0014), or **inferred** from its protecting signals where an area publishes
signals but no crossing bit (the owner's example: M9's Carleton crossing, from S3879 07:4 and
S3870 06:6). Unbound crossings are unchanged: always drawn lowered.

**Decisions put to the owner before building, with their answers:**

- The rule as first written (`if (07:4) or (06:6) == 0 then raised`) would have shown raised
  whenever either signal was at danger — nearly always. Restated by the owner: both at danger =
  raised; either at proceed = lowered.
- "Both at danger ⇒ raised" is wrong for part of every cycle: barriers lower and prove before a
  signal clears (40-90 s on M9, ADR 0014's own measurement) and stay down after it returns to
  danger. Recommended: show unknown between trains. **Owner chose raised**, knowingly; the editor
  says so beside the inputs.
- Unknown (stale bit, feed gap, or an inferred crossing that can't decide): recommended greyed;
  **owner chose lowered, full colour**.
- Keep the schematic style as a per-crossing opt-out: yes.
- Raised pose, from the rendered preview: both arms upright on screen even where the lower one
  crosses the track, each folded skirt on the carriageway side (two owner corrections).

**Model** (`packages/map-schema`): new binding `tdSBitBarrierInferred` — 1-6 inputs, each a TD
area/address/bit, what a set bit means for that _signal_ (`on`/`off`), and an optional name. A
crossing has at most one barrier source (`multiple_barrier_bindings` now counts both kinds;
`invalid_barrier_binding` covers both). `schematicBarriers` replaces Milestone 58's
`realisticBarriers` (dropped on parse; realistic is the default anyway), and the Milestone 58
`realistic_barriers_on_bound_crossing` error is removed. The compiler emits
`inferredBarrierBindings` (elementId -> inputs, canonical addresses, labels dropped).

**Rule** (`@railway/domain`, `inferredBarrierState`): down if any input is off; up only if every
input is confirmed on; otherwise blank. Each input resolves through `computeSignalStates` under a
synthetic element id (`<crossing>#in<n>`), so polarity, trust and lookback are the signal
machinery's, not a copy.

**Three producers, one rule:**

- **Snapshot** (`sClassStatesForBundle` — live, `/state?at=`, editor Test mode): inputs join the
  single `computeSignalStates` call, then combine.
- **Playback** (`fetchSignalPlaybackEvents`): a row restates only its own bytes, but inputs can sit
  in different bytes, so each page seeds every input's state as of its first row with the snapshot's
  resolver, then folds forward row by row. Silences are fetched first so the fold resets inputs to
  unknown exactly where the stream blanks; each silence also emits `blank` for every inferred
  crossing. Input bindings never emit messages of their own.
- **Live** (`projector-td-live`): `BindingsCache` loads `td_s_bit_barrier_input` rows and seeds each
  input byte from `td_s_current_state` at reload; the delta builder keeps a per-process memory of
  each input's last live state, recomputes the crossing once per row that restates any input, and
  publishes under a per-crossing delta key.

**Persistence**: migration 0040 widens `map_binding_index`'s checks for `td_s_bit_barrier_input`
rows (signal on/off vocabulary), adds a per-crossing unique index — not per bit, since the same bit
can be both a drawn signal and a crossing input — and a lookup index. Publishing writes one row per
input.

**Rendering**: realistic unless `schematicBarriers`. `realisticLevelCrossingGeometry(element, pose)`
gains the raised pose (same post, same arm length; upright on screen; skirt folded to
`foldedSkirtDepth` on the carriageway side; centreline runs to the barrier line). The public
renderer maps `up` -> raised and `down`/`blank` -> lowered; the editor canvas previews lowered.

**Editor**: a "Schematic style" tickbox and a "Barrier position" picker (Not driven / S-Class
crossing bit / Inferred from protecting signals). The inferred form starts with two input rows, adds
up to six, applies with one button, and carries the known-limitation warning. Applying either form
replaces the crossing's existing source.

**Found along the way:** `map_binding_index.bit` is a `text` column (migration 0010), but the live
worker typed it as a number and put it straight into `signal.updated`/`crossing.updated` messages,
which have carried `"bit": "4"` against a protocol that says number since Milestone 36b. The bit
arithmetic coerced implicitly, so state was always right; the three read sites now coerce with
`Number()` and the row type says `string`.

**Tests**: domain 6 (truth table; the Carleton rule from raw bits; bindings and combination),
map-schema 5 validation + 7 geometry + 1 compiler, worker 3 live-delta (the owner's rule; never
raised on an unknown input; seeded fallback after restart), web 4 renderer + 7 PropertyPanel, and
two integration files — the Carleton timeline through `/state?at=` and playback (including a feed
silence, and one-row paging that forces every page to seed the input it doesn't restate), and
migration 0040 accepting input rows beside a signal on the same bit while refusing barrier
vocabulary on one.

## Milestone 60 — garner schedule mirror: gaps found, fixed and backfilled (2026-09-21)

Owner report: 6X81 (B32230) and 6Z98 (R61798) gave no public popup at PX, though garner tracked
both correctly. Not a resolver regression: `resolveFreshRunMatch` returned `unmatched` with zero
candidates because the schedules were missing from RLM's mirror of garner. A diff of the whole
table against garner found:

- **34,179 schedules never mirrored**: 32,913 from garner's 2026-09-05 CIF load and 1,266 from
  2026-09-18 (R61798 / id 843031 among them). garner writes a CIF load in one long transaction;
  later rows with higher ids committed first, the bridge read them, and its `id > watermark`
  cursor passed the whole block before it became visible. It never looked back.
- **2,797 schedules mirrored with zero calling points** (B32229/B32230 among them): the same race
  one level down. The header was read before its locations committed, and the watermark had
  already advanced past it. With no locations, position scoping finds nothing at the berth.
- **A tick-killing upsert error** ("ON CONFLICT DO UPDATE command cannot affect row a second
  time", logged every cycle today): a schedule both created and withdrawn since the last tick came
  back from both the `id >` and the `deleted >` query, and went into one upsert twice.

The schedule-sync code dated from ADR 0002 (2026-09-01) and had not changed since 2026-09-13.
This was a latent bug, not a recent change. It became visible when these trains' schedules
happened to fall in the gaps.

**Fix** (`apps/worker/src/garner/bridge.ts`):

- `dedupeScheduleRowsById` before the upsert.
- `syncCifScheduleLocations` replaces a schedule's locations in one transaction, so a failure
  can't leave a schedule with no calling points.
- **Reconciliation.** No cursor closes every visibility race against a source we don't control,
  so the mirror is now diffed against garner and repaired. `reconcileCifScheduleWindow` compares
  one id window: missing ids, a changed `update_id`/`deleted`, or a differing location count. It
  re-fetches and repairs every difference. `ingest-garner` runs `runGarnerScheduleReconcile` on
  its ~5 min reference cadence, covering the newest 60k ids (where late-committing loads land)
  plus a rolling 20k-id window that laps the whole table (~45 cycles). Repairs are logged as a
  warning. RLM-only rows are never deleted.
- **Backfill:** new one-shot `reconcile-garner-schedules` runs one full pass, and is idempotent.

**TRUST, checked the same way** (UTC epoch buckets since 2026-09-02): `trust_activation` and
`trust_activation_extra` match garner exactly. `trust_movement` is 10,864 rows short (~0.07%,
every day). That is not skipping: the RLM primary key `(trust_id, created, loc_stanox,
actual_timestamp)` collapses a genuine arrival + departure pair reported at the same location in
the same minute (flags 341/342), and `on conflict do nothing` drops one of them. On 2026-09-20
garner had 418,918 rows and 418,575 distinct RLM keys, exactly RLM's count. Fixing that needs a
primary-key change on a ~14.5M-row table, and is **deferred for owner approval**. The small
cancellation/change-table differences are likely the same key-collapse class (unconfirmed).

**Backfill run on production (same day):** `reconcile-garner-schedules` repaired 55,774
schedule headers and 2,758 location sets. That is more than the 34,179 missing ids, because
~21.6k present rows also had a withdrawal or amendment that never synced. A re-diff afterwards
found 0 missing schedules and 0 mismatched location counts. 6Z98/R61798 then linked live at PX
(`trust_activation`, solid). 6X81/B32230 had already left PX by then; the TRUST data as it stood
at 18:37 UTC shows it would have matched.

**Second pre-existing failure found after deploy:** the garner reference sync hit the same
duplicate-key error on every run. garner's `corpus` has 20 TIPLOCs and `smart` 32 step keys that
collide on RLM's conflict key. As a result **CORPUS had not updated since 2026-09-08 and SMART had
never synced from garner**: `smart_berth_step` was still the 2026-08-10 file import.
`dedupeByKey` now keeps the last row per key (as the file import already did across statements)
and warns with a count when the duplicates disagree. The reconcile now runs before the reference
sync, so one can't block the other. **Follow-up:** some SMART collisions differ only in STANOX
(e.g. AW 0103→GB05: 72252 vs 72253), and RLM's natural key can hold only one. Widening it is a
schema change, left for owner approval.

**Tests:** dedupe (the production duplicate), `diffScheduleWindow` (skipped schedule as R61798;
locationless as B32229/B32230; unseen withdrawal/amendment; RLM-only never reported), and dispatch.

## Milestone 61 — a run passing the same station twice no longer rules itself out (2026-09-21)

Owner report: 5Z01 (S23328) gave no popup at PX 0109/0038, though its schedule and activation
were both present after Milestone 60. S23328 is an ECS working: Blackpool North → Preston 21:52 →
Ribble Jn → back to Ribble Jn 23:40 → Preston 23:42, where it terminates. Milestone 45's movement
filter excluded any candidate reported "at or beyond this berth's calling point", measured from
the **first** visit. On its second visit to Preston, the train's own first-visit reports counted
as "already passed". It was the only live candidate, so the result was `unmatched`. The same
"at" wording also let a train standing at a station rule itself out once TRUST reported its
arrival there (seen on 6X81, 11 s after it entered PX 0115).

**Rule now** (`findAlreadyPassedScheduleIds`, owner-approved 2026-09-21): a candidate is
excluded only when a TRUST report is at a location that, in its schedule, comes **strictly after
its last visit** to this berth's TIPLOC(s). A STANOX can cover several TIPLOCs, each visited more
than once, so a report only counts if _every_ schedule position it could mean lies after that
anchor. Accepted trade-off: a run that terminated here earlier with nothing reported beyond it is
no longer excluded, so a same-headcode clash then shows `ambiguous` instead of being hidden.

**Refinement, same night (owner-approved).** After deploying, 5Z01 resolved `ambiguous`, not
`matched`. The ADR 0008 `[today, yesterday]` probe keeps yesterday's identical run in the pool:
S23329, the Sunday 5Z01, which also terminated at Preston. Under the rule above a run that ended
here can't be ruled out, and that affects every daily working terminating at a berth's station,
not the rare case I had estimated. So a candidate resolved to **yesterday** is also excluded once
TRUST reports it finished: an "arrival at destination" (event kind 3) or "terminated" (bit 6)
report. It is not applied to today's candidates, because the train standing at its terminus
carries exactly that report. On production data this excludes S23329 (flags 595 at Preston,
2026-09-20 22:46 UTC) and keeps S23328. Accepted residual gap: an overnight run that terminated
just after midnight and is still standing in the berth resolves to yesterday and is excluded.

**Checked on production data before shipping:** 5Z01's S23328 is no longer excluded. For the
original Milestone 45 1M11 case, the runs TRUST shows past Preston (W33973, C04493) are still
excluded, and today's not-yet-past C04561 is kept.

**Tests:** 3 integration tests (the 5Z01 loop shape; yesterday's terminated run dropped while
today's at the same terminus is kept; a report at the station itself is never evidence). The existing 1M11 test is unchanged and still applies.

## Milestone 62 — trust_movement keeps same-minute arrival/departure pairs (2026-09-21)

Found during the Milestone 60 audit. RLM's `trust_movement` idempotency key `(trust_id, created,
loc_stanox, actual_timestamp)` collapsed genuinely distinct TRUST reports: an arrival and a
departure at the same location in the same minute differ only in `flags` (event type 341/342).
The bridge's `on conflict do nothing` dropped one of each pair, about 0.07% of all movements every
day (10,864 rows since 2026-09-02). On 2026-09-20 garner had 418,918 rows and 418,575 distinct
old keys, exactly RLM's count; 418,913 are distinct once `flags` is included (the remaining 5 are
exact repeat reports).

- **Migration 0041**: unique index `trust_movement_event_key` on
  `(trust_id, created, loc_stanox, actual_timestamp, flags)`, then drop the old constraint.
  Written idempotently. **Production must not apply it through `migrate`**: a plain build on the
  ~15M-row / 4.6 GB table blocks writes. Build it with `CREATE UNIQUE INDEX CONCURRENTLY`
  **before** deploying the bridge change (its `ON CONFLICT` names the new key and fails without
  it). Then drop the old constraint and record 0041 in `schema_migrations`, as with 0033.
- **Bridge**: `TRUST_MOVEMENT_CONFLICT` includes `flags`. Movement columns and mapping are shared
  with the backfill.
- **Backfill**: one-shot `backfill-trust-movement-events [--since=ISO]`. It re-reads from garner
  only the rows whose old key has more than one garner row (the only rows it could have
  dropped), in 6 h windows, and inserts under the new key. Idempotent; never deletes.

**Tests:** integration test for the key (a same-minute arrival and departure are both kept; an
exact repeat is still deduplicated), plus dispatch. The backfill reads garner (MariaDB), which CI
does not have, so it was not run in CI.

## Milestone 63 — switched diamond marker (2026-09-22)

Owner request: a way to show that a junction is a switched diamond rather than a plain one. Of
three glyphs mocked up (a blade gap, an open rhombus, a node dot) the owner chose the **open
rhombus, rotatable**.

A new `switchedDiamond` element (see `docs/MAP_EDITOR_SPEC.md`). A plain diamond is still just
two crossing `trackPath`s. There is no junction element to hang a flag on, so the marker is its own
element placed on the crossing point. It is drawn from one shared `switchedDiamondGeometry`, filled
with the map background to mask the rails, and rotated either by a Konva Transformer rotate handle
(snapping to the angles track is drawn at) or a typed orientation. Display only, with no binding
and no state.

Files changed:

- `packages/map-schema/src/` — `document.ts` (element + type), `style.ts`
  (`MAP_STYLE.switchedDiamond`), `geometry.ts` (`switchedDiamondGeometry`), `index.ts`,
  `geometry.test.ts`.
- `apps/web/src/editor/` — `EditorState.tsx` (tool mode), `ToolPalette.tsx`, `EditorCanvas.tsx`
  (half-grid snap, bounds, Track layer hint, default element, render, rotate Transformer,
  `handleRotateEnd`), `PropertyPanel.tsx`, `EditorCanvas.test.ts`.
- `apps/web/src/map/MapRenderer.tsx` (+ test).
- `docs/MAP_EDITOR_SPEC.md`.

Acceptance criteria: the Sw. diamond tool places a rhombus on the Track layer above the rails; it
drags on half-grid steps, rotates with the canvas handle or the Orientation field, and resizes by
length/width; rubber-band select finds it by its rotated outline; the public map draws the same
rhombus in the same place. No existing element type, binding or state path changes.

Tests: geometry (centre, rotation about the centre, alignment with a 1:2 diagonal, schema
defaults), editor (rotated bounds, half-grid snap, layer hint) and renderer (rotated polygon,
background fill, painted above the track).

Migrations/configuration: none. The new element is an additive, optional type under
`schemaVersion: 1`, like Milestone 55's.

Known limitations: the rotate handle was not exercised in a browser in the implementing session,
because the editor needs the API and database and neither runs locally. The Transformer is
rotate-only; size is typed. The fill is the fixed canvas colour `#0d1117`, which both renderers
currently hardcode as the map background.

### Addendum (2026-09-22): the rhombus replaced by per-corner marks fitted to the crossing

The owner tried the rhombus on `carlisle-psb` and rejected it. It didn't fit the crossing visually,
and a diamond can be switched on one side only. Four per-corner glyphs were mocked up at the owner's
own 45° crossing. The owner chose the **filled knuckle**, with **blade ticks** as a per-diamond
alternative, so one can later be dropped and every diamond converted.

The element no longer has a shape of its own. `switchedDiamondGeometry(element, tracks)` finds the
crossing of two drawn tracks at x/y and takes both angles from them, and draws only the switched
corners (`corners: ["a" | "b"]`). The tool and dragging snap onto the crossing; the rotate handle
and the Orientation/Length/Width fields are gone. The first version's fields still parse, and an
existing diamond reads as a knuckle on both corners. Tested on the owner's Carlisle shape: corner
naming, both styles, one side only, any angle, off-crossing (nothing drawn), a bend in one track (not
a crossing), and a legacy element in the panel.

Known limitations: corners are chosen by tickbox, not by clicking the corner on the canvas. Placing
a diamond where two tracks meet at a turnout, rather than cross, draws a mark at the junction.
Nothing currently flags that.

## Milestone 64 — set routes from S-Class route bits (ADR 0016) `[in progress — 2026-09-22]`

Owner request 2026-09-22: show set routes where an area publishes route bits, visually like
Traksy. Owner decisions:

- **Trace, then store** (approach 4 of the four offered): the author traces over existing track;
  the resulting polyline is stored and rendered, with the traced track ids kept as provenance so
  a route that drifts off edited track is flagged and can be re-traced.
- **Routes belong to their entry signal**, authored from the signal's own panel.
- No partial release (ADR 0016 decision 6).
- First authored and tested on Blackpool (`mroc-blackpool`, M9). No published M9 route list exists,
  so bits come from the explorer. Partial lists exist for some other areas and can be imported
  later through the existing definitions import.

Sub-milestones, each committed and deployable on its own:

- **64a — schema and authoring graph.** `[done — 2026-09-22]` `route` element (`entrySignalId`, `exitSignalId?`,
  `label?`, `points`, `trackIds`), `tdSBitRoute` binding, validation (`route_entry_not_signal`,
  `route_off_track` warning, one route binding per route, route binding only on a route), compiler
  `routeBindingIndex`. A pure track-graph builder over existing `trackPath`s (shared endpoints,
  endpoints lying on another track's interior, crossings) and a tracer that finds the track path
  between clicked points on it.
- **64b — editor.** `[done — 2026-09-22]` "Routes from this signal" on the signal panel (add, re-trace, delete, bind bit);
  a trace mode that starts at the signal and follows track clicks; a map-wide routes list showing
  binding and on-track status; routes drawn faintly on the canvas at all times.
- **64c — live state and public map.** `[done — 2026-09-22]` **Migration `0042_route_bindings.sql` must be applied on production before a map with a route binding is published** (the publish otherwise fails the `map_binding_index` checks). It only widens three check constraints on a small table and adds two partial indexes, as 0039/0040 did. The editor also previews live route state, so a route whose bound bit is set draws on the canvas whether or not its signal is selected. Migration `0042` (binding checks), publish, worker live deltas
  (`route.updated`), live snapshot, `/state?at=`, playback, and the Traksy-style dashed overlay in
  both renderers.
- **64d — explorer route-bit discovery, per signal.** `[done — 2026-09-22]` Built as "Route bits from this signal" in the explorer's bit panel (`route-candidates` endpoint). It ranks bits by how reliably their change is followed by the signal clearing. It reports lead time and hold time; the hold time is the release-timing measurement. The query is one time-ordered stream with window functions, not a range join, so a 14-day window stays linear (about 2 s on 14 days of M9). A "released on" berth-step column shipped at first and was removed the same day. It took 45 s: its unbounded `td_berth_event` join read all of M9's history, and one run left the owner's browser spinning. It was also noise, because in a busy area the step nearest a release is usually another train's (the top match for `0C:4` was an unrelated step, in only 41 of 1,009 releases). The exit signal stays the author's call. "Which bit sets before this signal clears",
  ranked by lead time and hit rate, with the next berth step used to suggest the exit signal. Also
  measures when each route bit drops relative to the train entering the route, recorded against
  ADR 0016 decision 6.
- **64e — Blackpool.** Owner authors and binds M9's routes and publishes. Playwright check of the
  overlay.

## Milestone 65 — S-Class mini explorer on the map, and boundary links that keep playback (2026-09-22)

Owner requests, 2026-09-22:

- "a S class mini explorer pop up to the live viewer and on playback for admins … see what bits
  changed … with a map as visual reference"
- "when clicking a boundary link for the playback to remain at the same position instead of …
  putting you back live"
- when a route bit with an S-Class label (e.g. `R111AM`) is bound, the route defaults to that name.

**Mini explorer.** Admins get an **S-Class** button on the map, live and in playback. It opens a
floating panel (bottom-right, so the map stays visible) for one of the map's TD areas. The panel
shows every byte's bits as they were at the displayed time: live, or at the playback clock. It
outlines bits that changed within the chosen window (30 s to 30 min) and fills those changed in
the last 10 s, and lists the changes newest first with their definitions. Picking a bit, or a change,
highlights the map elements bound to it: signals, crossings (including inferred ones) and routes, as
an amber ring or band. "Highlight changes on map" also marks elements whose bits changed in the last
10 s. It reads the new admin-only `GET /api/v1/admin/s-class/areas/{area}/snapshot?at=&windowSeconds=`.
That endpoint gets byte values from `fetchSByteFactsAt`, the same lookup signal state resolves
from, so the panel and the map agree, and an unknown byte shows "?". Changes come from
`td_s_bit_transition`. Checked on production against M9 (24 bytes): 14 ms and 38 ms live, 1.5 s for
a cold read 3 days back. So playback asks at most every 2 s, never overlaps requests, and always
fetches the final position after a pause or jump. Diagnostics only: nothing here changes what the
map displays.

**Boundary links in playback.** A boundary link followed in playback now carries
`at`/`speed`/`play` (`boundaryLinkUrl`). The adjacent map opens in playback at the same moment
and speed, resuming if it was playing, and centred on the matching boundary as before. Live links
are unchanged (still `?boundary=` only, with the same `%20` encoding). "Return to live" drops the
playback parameters from the URL, so a refresh stays live. The map view is now keyed per map and
arrival, so the adjacent map never inherits the previous map's state.

**Route names.** Binding a route bit that has an S-Class definition with a label names an unnamed
route after it. A name the author already gave is never replaced.

Tests: snapshot endpoint integration (bytes at a time, an unknown byte, the change window, 400s);
panel (areas, bound-element lookup, live and playback requests, highlighting); renderer (highlight
layer, playback boundary URL, live URL unchanged); map view (button for admins only, opening in
playback from a carried position); route-name default (named from the definition, author's name
kept).

**Live means live** (owner, same day: a panel trailing the map would make working out bits a
nightmare). Without `at`, the snapshot also reads the raw S-Class messages the history projector
hasn't reached yet: the same `fetchLiveSOverlay` the live map uses, now also carrying each row's
time. It decodes them and diffs them against the stored bytes (`applySnapshotOverlay`, the
projector's own change rule), so the newest changes appear as soon as they are received. The panel
polls every second live. If the projector is far behind, the panel says so rather than showing
stale bits as current.

Known limitations: Highlights mark bound elements only. A bit bound to nothing on this map still shows in
the grid, with nothing to highlight.

## Milestone 38 — revised direction proposal: derive the structural model, don't redraw

Owner question 2026-09-22: can Milestone 38 be done without redrawing every map? Proposal, for owner
decision before Milestone 38 starts:

- Keep every existing `trackPath` as the drawing. The structural model is **derived** from it: the
  64a track graph (joined endpoints, an endpoint on another track's interior = a turnout, two
  interiors crossing = a diamond, switched where a `switchedDiamond` marks it) becomes the
  proposed `topology`.
- The editor gets a topology overlay that shows the derived nodes and edges and highlights the
  exceptions: near-misses that look joined but aren't, and crossings that are really a flyover. The
  author fixes only those, then accepts. Nothing is redrawn and all existing geometry, berths,
  signals and bindings stay as they are.
- Berths keep their boxes. The "berth = span on a track" model is derived from each berth's existing
  `trackElementId` or nearest track, and reviewed rather than re-placed.
- Old published versions stay immutable. A map gains structure only when its next version is
  published after review.

## Milestone 66 — S-Class step suggestions fixed (504); a "Berth steps" tool (2026-09-22)

Owner report: "clicking suggest berth steps still a long way" and a 504 from the explorer. Owner
request: "a tool in berths … give a pair of berths and the tool gives me the date and time of the
last 50 steps between those berths".

**The 504.** "Suggest berth steps" (`correlated-steps`) joined a bit's changes to
`td_berth_event` with no overall time bound. So it read every M9 berth step in every monthly
partition (159k rows) and compared each against every change: 18 s for 24 h on production, and
past Cloudflare's timeout over 14 days. The same fault as the route suggester's "released on"
column earlier in the day. A per-change lookup (`LATERAL`) didn't help, because the planner
flattened it back into the same join (measured: 11.6 s and 36 s). Fix: bound the steps to the
window, then match on window-sized time buckets (each change against its own and both
neighbouring buckets), an equality join that hashes, checking the exact ±10 s afterwards. Same
results. 0.2 s for 24 h and 0.7 s for 14 days. The reverse search ("which bit is between two
berths", `correlated-bits`) had the same range join between two materialized CTEs and got the same
treatment: 0.18 s and 0.63 s.

**Berth steps tool (revised the same evening).** The owner hit a minutes-long search for M9 3894 -> 9878. That pair has **no** steps at all in 90 days, which is the worst case: with no index on the berth pair, a pair that never steps has to read every step of the area in the window (M9, 90 days: ~160k steps, over a gigabyte of heap, minutes on a cold cache). A pair that does step stops at 50 matches, which is why the first measurements looked fine. The look-back is now the author's choice (24 h, 7 days, 30 days, 90 days; default 7) and the query gives up after 15 s with a plain message rather than holding a connection. **Offered to the owner, not yet built:** an index on (td_area, from_berth, to_berth, event_at) where message_type = CA would make any pair instant, at roughly 1.5 GB per monthly partition (the table holds ~45M rows/month; 579 GB free).

**Berth steps tool.** Under Berths: give a TD area and a from/to berth, and it lists the newest 50
steps (CA) from one to the other within the last 90 days, newest first, with each train's
description, in UK time. `GET /api/v1/admin/berths/steps`: an `event_at`-ordered read on the
`(td_area, event_at)` index. Measured on production (M9): about 0.5-0.9 s warm, including for a pair
that never occurs; about 4 s on a cold cache.

Tests: berth-steps endpoint (pair only, direction respected, interposes excluded, newest first,
limit, 400s) and page (request, UK time across BST/GMT, empty and error states). The correlation
endpoints' existing integration tests cover the rewritten queries.

## Milestone 67 — ingest-td no longer crashes on transient DB/archive errors; berth autocomplete removed (2026-09-23)

Incident, 2026-09-23: every map showed stale data. On one editor visit, the berth autocomplete
called `GET /api/v1/td/areas/PX/berths`. That query grouped PX's entire `td_berth_event` history
and ran for about 14 minutes. The host was an 8 GB LXC with almost no page cache, so the scan
starved I/O. TD ingest per-frame time rose from about 250 ms to over 1 s, and lag reached about
250 s. The owner has since doubled the LXC to 16 GB.

While investigating, we found `ingest-td` had restarted 16 times that day. Under the same
pressure it hit `getaddrinfo EAI_AGAIN postgres/archive` and pg-pool `connection timeout` errors
inside `onFrame`. `StompConnection` fired `handleChunk` without awaiting it, so each error became
an unhandled rejection and killed the process. The TD subscription is not durable, so each crash
lost the in-flight frame plus everything sent during the ~6 s restart.

- [x] `shared/retryUntilDone.ts`: capped exponential backoff (250 ms up to 10 s) until success
      or shutdown.
- [x] `ingestTd.ts`: `recordFrame`, `markFrameAcked` and the `feed_connection_session` insert are
      retried rather than thrown. Every step of `recordBrokerFrame` is idempotent (content-
      addressed archive key, upserted archive index, `feed_frame` deduped on `body_hash`).
      Archive-before-ack is unchanged: the ack only goes out after the frame is stored.
- [x] `StompConnection`: a rejection from `handleChunk` now destroys the socket, so `start()`
      reconnects instead of the process exiting. An `onSessionEnd` failure on close is logged and
      no longer blocks `finish()`. ACK/NACK are skipped once the delivering socket is gone.
- [x] `recordBrokerFrame`: on failure the client is released with the error, so pg-pool discards
      a dead connection instead of reusing it on the retry. A failed rollback no longer masks the
      original error.
- [x] Editor berth autocomplete and its `GET /api/v1/td/areas/{area}/berths` endpoint removed
      (owner: not needed). TD area autocomplete remains; it reads the `td_area_summary` rollup.

Tests: `retryUntilDone` (retries to success, backoff cap, rethrow once stopped). `StompConnection`:
no unhandled rejection and a reconnect when onFrame, onSessionStart or onSessionEnd rejects, and
no ACK after the socket closes. All four fail against the previous code. The td routes test now
asserts the berths endpoint returns 404.

Not covered here: the TD subscription was still non-durable. Milestone 68 fixes that.

## Milestone 68 — durable TD subscription (2026-09-23)

With a non-durable topic subscription, Network Rail's broker drops everything it sends while
`ingest-td` is disconnected: every crash, container restart and redeploy (Watchtower redeploys
on each push to `main`), plus any unacknowledged frame in flight. Network Rail recommends a
durable subscription, which holds pending messages for five minutes after a disconnect.

- [x] `StompConnection` `durable: { clientId, subscriptionName }`. CONNECT carries a stable
      `client-id`. SUBSCRIBE carries `durable-subscription-name` and `activemq.subscriptionName`
      with the same value: the broker is ActiveMQ Artemis, which reads the former first and
      still accepts the ActiveMQ Classic form Network Rail's examples use. The client-id is
      also the `feed_connection_session.client_id`, and is not logged because it embeds the
      NR login.
- [x] `client-id` = `<NR login>-<NR_TD_DURABLE_SUBSCRIPTION_NAME>` (Network Rail's example
      shape). The default name is `railway-live-maps-td`, which keeps it distinct from
      openrail-eps on the same login.
- [x] `NR_TD_DURABLE_SUBSCRIPTION` defaults off in the worker, so no dev or CI instance can
      attach to and drain production's queue. `deploy/docker-compose.portainer.yml` turns it on.
- [x] Redelivery on reconnect is already safe: `feed_frame` dedupes on `body_hash`, so a
      redelivered frame comes back `alreadyRecorded` and is simply acked. Milestone 67's
      retry-until-stored means a frame whose socket died mid-store is stored anyway, and the
      broker's redelivery then dedupes.

Tests: CONNECT/SUBSCRIBE headers when durable and their absence when not, the same client-id
after a reconnect, and config defaults and validation.

Verified against the live broker, 2026-09-23, with a separate probe subscription
(`rlm-durable-probe`), never production's:

- The durable CONNECT and SUBSCRIBE were accepted without error.
- After a 20 s disconnect, the reconnect got an immediate burst of 89 messages in 3 s (normal is
  about 4/s), and the first ones were timestamped inside the gap.
- After a ~6 min disconnect, the subscription still existed. It delivered a backlog whose oldest
  message was exactly 300 s old. So Network Rail's "five minutes" is a per-message expiry, not
  subscription expiry: an outage of up to 5 min loses nothing, and a longer one loses only
  what's older than 5 min.
- `UNSUBSCRIBE` with `durable-subscription-name` is refused (`AMQ339017 Error unsubscribing 0`),
  presumably because users lack the broker's delete-durable-queue permission. So a durable
  subscription can't be removed from our side. Don't rename `NR_TD_DURABLE_SUBSCRIPTION_NAME`
  casually, since each name leaves a permanent rolling 5-minute queue on Network Rail's broker.
  The probe's own `rlm-durable-probe` subscription is left over for the same reason.

## Milestone 69 — boundaries carry a match across TD areas (2026-09-24)

1S02 was matched through Preston and unmatched on entering Carlisle, despite a boundary. The old
boundary check could not fire on any real PX <-> CL crossing: it needed a `CB` cancel, a `CC`
interpose, and the entry to come after the exit. Owner decision: a curated boundary carries an
existing match across, with no TRUST or schedule corroboration. See the ADR 0007 addendum
(2026-09-24).

- [x] `evaluateBoundaryCrossing` replaces `evaluateBoundaryCorroboration`: one candidate is
      `matched`, more than one is `ambiguous`.
- [x] `sweepBoundaryCrossings` replaces the `CB`-triggered `processBoundaryBatch`, in both
      directions. The exit may be a step or a cancel, and the entry an interpose or a step. They
      must be within 10 min either way with the same headcode. It waits while the train is still
      at the exit berth.
- [x] `propagateLinkForward` carries the new link through berths the train has already stepped
      into on the new side.
- [x] Load: each unresolved entry is re-checked at most every 5 s, for 20 min, and the exit
      lookup is bounded to 24 h. Production EXPLAIN ANALYZE with real parameters: candidate query
      2 ms per tick, exit lookup 2-12 ms, candidate count 2 ms, forward step 0.2 ms.
- [x] The step batch reads only `CA` rows; `CB` was used only by the removed check.
- [x] The popup's `boundary_correlated` explanation no longer mentions TRUST.
- [x] Integration tests: entry before a stepped exit, with forward propagation; a stepped-in
      entry waiting for the exit; an unmatched exit side; a different headcode; an entry too
      late.

Owner's boundaries: `PX CE04 ↔ CL A004` and `CL 0007 ↔ PX A304`, both confirmed against real
crossings on 2026-09-24.

## Milestone 70 — MinIO image mirrored to GHCR; deploy runner re-registered (2026-09-24)

CI started failing at "Start MinIO": `quay.io/minio/minio` now requires a login. This is the
second registry MinIO has closed; Milestone 26 moved us off Docker Hub for the same reason.
Production kept running on its cached copy of the image.

- [x] `.github/workflows/mirror-minio.yml` (manual only) pushed the exact image cached on the
      deployment box, exported with `docker save` into the runner's work volume, to
      `ghcr.io/eps125/railway-live-maps-minio`. It uses the workflow token and a pinned,
      checksum-verified `crane`. The image is public by owner decision: unmodified MinIO, AGPLv3.
- [x] CI and both compose files use it pinned by digest (`sha256:322afb40…`). It is the same
      MinIO binary; the digest differs from quay's only by the added labels. The next Portainer
      stack re-apply will recreate `archive` once on the new image reference.
- [x] Deploy runner: it had been crash-looping (1,043 restarts) because GitHub deleted its
      stale registration and it wouldn't re-register over its saved config. The owner recreated
      it with a new fine-grained PAT (Administration: write, this repo only).

## Later / unscheduled

Smaller pre-existing deferred items not yet worth their own milestone:

- Editor MVP gaps: align/distribute tools, 45°-constrained/magnetic track drawing,
  grouping/templates, a keyboard-shortcut help overlay, a locked reference-image layer, true
  multi-point polylines, retroactive angle-snap on existing tracks, a dedicated platform-shape
  template, auto-linking `platformNumber.platformId` on placement.
- `applyRenameElement` doesn't rewrite `inhibitedBy`/`stationId` on rename — known gap since
  Milestone 21, silently orphans references.
- No live drag feedback / no multi-node Transformer box for multi-select group-move — cosmetic
  only.
- Dedicated schedule/run/berth-history web pages (currently just the inline popup + raw API
  identifiers).
- `signal.updated` WS message — listed in the API contract as future, unimplemented.
- Freshness threshold (`FRESHNESS_THRESHOLD_MS`) as configuration instead of a hardcoded constant.
- Weekly (from monthly) time partitions; partitioning the garner `trust_movement` mirror on
  `created`.
- Physical/WAL backups and external archive replication (may fold into Milestone 13).
- Horizontal worker scaling, if measured load ever requires it.
- Bulk binding import and binding-discovery assistance.
- Taking the S3/MinIO archive PUT off the `ingest-td` hot path (ADR 0003 consequences,
  Milestone 17) — needs an ADR decision on reordering archive-before-ack; only worth it if
  sub-200ms live-ingest latency is ever actually needed.
- **Known current duplication, not yet resolved (found 2026-09-13):** CORPUS/SMART reference
  data is synced by _two_ independent, still-active mechanisms — the `schedule-reference-refresh`
  daemon (Milestone 7's `download-corpus`/`download-smart`, still running as its own Portainer
  service) and `ingest-garner`'s own `runGarnerReferenceSync` (Milestone 15). Both write to the
  same `location_reference`/`smart_berth_step` tables. Harmless today (idempotent upserts), but
  worth a deliberate decision (keep one as a fallback for the other, or retire one) rather than
  leaving it as an accident.

## Milestone 71 — Berth steps tool accepts a single berth (2026-09-25)

Owner request: "accept a single berth and just list all steps datetime / headcode / from / to /
type at the given train describer area and berth", while keeping the pair search.

- [x] `GET /api/v1/admin/berths/steps`: `toBerth` is now optional. Without it, the route returns
      the newest steps where `fromBerth` is the from _or_ the to berth, of every type (CA, CB,
      CC; CT carries no berth). Each step now also carries `messageType`, `fromBerth` and
      `toBerth`; the response has `toBerth: null` in this mode. Pair searches are unchanged
      (CA only, direction respected).
- [x] Berth steps page: "To berth" is optional. A single-berth search shows date and time (UK),
      description, from, to and type (e.g. "Interpose (CC)"); a pair search shows the same table
      as before.
- [x] Same bounds as the pair search: 50 rows, look-back of 1/7/30/90 days, 15 s timeout.
      Measured on production (M9, 7 days): a busy berth 80 ms; a berth with no steps at all
      8 s on a cold cache (it reads all ~31k M9 steps in the window). So, as with a pair that never
      steps, a long look-back on a rarely used berth can hit the timeout.

Tests: integration (single berth: both directions plus cancel and interpose, other berths and areas
excluded, empty `toBerth`, 400 without a berth); page (request without `toBerth`, from/to/type
columns, empty state).

## Milestone 72 — Berth explorer (2026-09-25)

Owner request: a tool like the S-Class explorer that shows which berths have been detected in a
7/14/30/60/90-day window and whether each is allocated to a berth on a map yet (including as part
of a combined berth); it must not time out, so little-used berths are still found; clicking a
berth shows its latest steps, like the S-Class explorer's bit history.

**Why a new table.** `td_berth_event` has no berth index, and nationwide it holds ~2M events a
day (81M since 2026-08-07). Listing an area's berths over 90 days by scanning it would read every
step of the area in the window. That is the same worst case the Berth steps tool times out on.
Migration 0043 adds `td_berth_daily_activity`, one row per area, UTC day and berth, with counts in
and out and the first and last time seen. The explorer's listing reads only that table. A berth's
step history reads `td_berth_event` only on the days that table says the berth was active, so a
berth used once in 90 days costs one day's read.

- [x] Migration 0043: `td_berth_daily_activity` + `td_berth_activity_cutover`.
- [x] `project-td` counts each newly inserted berth event into it in the same transaction
      (exactly once, like `td_area_summary`), records the cutover sequence on its first batch, and
      clears both tables on `--rebuild`.
- [x] `backfill-berth-activity` (worker one-shot, dry run unless `--execute`): recounts each UTC
      day, one area at a time on the `(td_area, event_at)` index, for events at or before the
      cutover, as absolute `backfill` rows. Idempotent, and safe to run while `projector-td` runs,
      because the live counter only counts events after the cutover, into `live` rows.
- [x] API: `/api/v1/admin/berth-explorer/...` areas, berths (with published and draft allocations,
      combined-berth members across areas, and bound-but-unseen berths) and a berth's steps
      (cursor-paged by active day).
- [x] Web: "Berth explorer" under Berths (`/admin/berths/explorer`). Pick an area and window;
      filter by all / seen but not on a map / on a map / on a map but not seen, or by berth code;
      click a berth for its latest 30 steps with "Load more".
- [x] Also fixed in passing: `/admin/berths/steps` wasn't in the admin-only redirect list or the
      Berths nav highlight.

Measured on production: the allocation query takes 40 ms for PX (855 ms in its first form, which
rescanned the whole map document per binding to find element names).

**Deploy order:** migration 0043 must be applied on production **before** this code deploys,
because `projector-td` writes the new tables. Then, once `projector-td` has run a batch (so the
cutover is recorded), run `backfill-berth-activity --execute` to fill the history.

Tests: projector (per-day counts in/out across two days, idempotent re-run, identical after a
rebuild), backfill (absolute recount up to the cutover, idempotent, empty day), argument parsing and
aggregation units, API integration (window sums, published/draft/combined allocations, other-area
member, bound-but-unseen, fallback window, 400; step paging with a same-millisecond cursor), merge
units, and the page (allocation text, filters, window change, step panel in UK time, load more).

## Milestone 73 — Public map scrolls natively (2026-09-26)

Owner report: scrolling the map left and right had become very slow, particularly on Carlisle;
traksy.uk scrolls quickly. Measured on live.mattslab.online (1400 px window): about **380 ms per
pan step on Carlisle** and 260 ms on Preston. Setting the SVG's viewBox directly cost about 9 ms,
so the time was the renderer's own JavaScript. Every mouse move re-rendered all ~1,400 elements
and recomputed their geometry, including each berth's nearest-track search across the whole map.
Traksy (inspected with the owner's permission, technique only) also uses SVG, with about 10,700
nodes. It draws the whole line once in a native horizontal scroll container, so scrolling runs no
JavaScript.

- [x] The map is drawn once at a fixed `viewBox` covering the whole map, inside a native scroll
      container padded by half the window each side, so any point can reach the middle and a view
      maps to the scroll position exactly. Dragging sets `scrollLeft`/`scrollTop`, with no React
      render. The wheel still zooms, around the middle of the window, by changing only the SVG's
      pixel size. A mainly sideways wheel or touchpad swipe scrolls natively. Pinch-zoom, "Reset
      view", search/boundary centring and the remembered per-map view are unchanged, and views
      remembered before this still restore.
- [x] Static elements are drawn once per bundle; berth rectangles are computed once per bundle;
      berths and signals are memoised components, so a live update re-renders only what changed.
- [x] A zero-size container (a hidden panel) no longer turns the view into NaN.

Measured with the new renderer against live data (dev build, 1400 px window, Carlisle): **0.6 ms
per pan step** (worst 1.5 ms), 11–32 ms per wheel-zoom step.

Tests: fixed viewBox with the view moving on a pan; a pan mutates no map element; vertical wheel
zooms around the middle while a sideways swipe is left to the browser; a pre-Milestone-73 saved
view restores; finite view in a zero-size container; view maths round-trip and zoom clamping. The
view is published as `data-view` on the SVG for these tests. A jsdom `PointerEvent` stand-in was
added: without it the old pan test passed on a NaN viewBox.

## Milestone 74 — Editor autosave no longer conflicts with itself (2026-09-26)

Owner report: while editing, the editor frequently said the server had a different version,
forcing a refresh and redoing the work, sometimes after binding a single signal.

**Cause.** `useDraftSync` had `status` among its effect dependencies. Starting a save set
`status = "saving"`, which re-ran the effect while the document was still dirty and armed a
second 2 s autosave timer carrying the same `expectedRevision`. Any save slower than 2 s was
therefore raced by a second PUT against the revision the first had just replaced, a 409 against
our own save. The API logs for the last 72 h show Carlisle draft saves taking a median 3.2 s (p90
4.2 s), and **21 conflicts against 25 successful saves**. Nothing else writes the draft's
revision. A second bug lost edits: an edit made while a save was in flight was marked saved when
that save returned, although it had never been sent.

- [x] Saves are strictly one at a time (an in-flight guard); the effect no longer depends on
      `status`. A save that finishes with newer edits pending re-arms the timer, and the next save
      uses the revision just returned.
- [x] `markSynced` carries the document that was saved and only clears `dirty` if the editor
      still holds exactly that document.
- [x] A failed save (network or server error) is retried after 10 s rather than waiting for the
      next edit.

Tests: a PUT slower than the debounce never has a second PUT outstanding and settles as saved; an
edit made during a slow save is sent afterwards, with the new revision and both edits, and ends
saved rather than in conflict. Existing conflict, import and reload tests unchanged.

Follow-up: the save itself is slow on Carlisle (~3 s for a ~340 KB document, each save also
storing a full copy in `map_draft_revision`). It no longer causes conflicts, but it is worth
profiling separately.

### Milestone 73 follow-up — wheel zoom on a PC (2026-09-26)

Owner report: zooming on a PC made the map "sort of jump about"; mobile pinch was perfect. The
wheel zoomed a fixed 10% per event around the middle of the window, so the point under the mouse
slid away, a touchpad's stream of small events lurched in 10% steps, and every event queued its
own full-size redraw.

- [x] The wheel zooms towards the mouse pointer: the map point under it stays under it.
- [x] Each event zooms in proportion to how far the wheel or touchpad moved (a mouse notch is
      still about 10%; line- and page-mode deltas are converted; a touchpad pinch, ctrl+wheel, is
      more sensitive), capped per event.
- [x] Events are gathered into one zoom per animation frame.
- [x] A scroll event that arrives between a zoom and its redraw is ignored rather than read at the
      wrong scale, and browser scroll anchoring is off for the map (`overflow-anchor: none`).

Verified in a dev build against live data (Carlisle): zooming in and back out with touchpad-sized
deltas, with the pointer off-centre, kept the map point under the pointer within 0.3 map units
and returned to the exact starting magnification.

## Milestone 75 — Editor saves and publishes no longer queue behind recompiles (2026-09-26)

Owner reports: saving in the editor was taking ages, then publishing Carlisle returned a 504.

**Cause.** The API is one Node.js process. Its log for 15:00–15:16 showed the editor's live-state
preview (`GET /api/v1/editor/state/carlisle-psb`, polled every ~3 s) taking **2–20 s per
request**, and the public `/maps/carlisle-psb/state` 2–16 s. The editor endpoint recompiled the
whole draft on every poll: `compileMapDocument` for Carlisle takes ~2.1 s of CPU (measured on
production), so the thread was busy almost continuously and every other request queued behind it.
Draft saves took a median 3.2 s. All five publishes that afternoon actually committed (versions
37–41), but the last two took longer than the ~100 s gateway limit to answer, hence the 504. The
public endpoints read and parsed each version's full document and compiled bundle from the
database on every request too. Timed separately on production: the save's own work is 0.2–0.5 s,
and a publish is ~4.5 s (validation 0.3 s, compile 2.1 s, writes 1.9 s, rolled back).

- [x] `GET /api/v1/editor/state/:slug` keeps the compiled draft in memory, keyed by draft id and
      revision. A poll reads only the revision, and recompiles only when it has changed.
- [x] `currentVersionForSlug` caches each published version's parsed document and bundle by
      version id (small LRU). Published versions are immutable (rule 11), so an entry can never go
      stale; a publish is picked up because the new version has a new id.
- [x] Draft saves are also gzipped by the editor (`CompressionStream`, sent as
      `application/x-rlm-draft-gzip`): Carlisle's 298 KB draft becomes 30 KB (10×, 8 ms). A
      browser without `CompressionStream` sends plain JSON, and a refused compressed save (400/415)
      makes the editor switch to plain JSON and resave at once. The API gunzips it (4 MB
      compressed / 32 MB expanded limits; a corrupt body is a 400 and changes nothing).
- [x] The save no longer reads the whole existing draft just to check it exists, nor reads the
      document back after writing it.
- [x] nginx `client_max_body_size 8m` on `/api/`: the 1 MB default would have started refusing
      large maps' uncompressed saves.

Tests: editor state recompiles when the revision changes and serves the cached compile when it
hasn't; a new published version replaces the cached one while an older one still resolves at its
own time; a gzipped save stores the same document in `map_draft` and `map_draft_revision`; a
corrupt gzipped body is a 400 with no change; the editor gzips saves and falls back to plain JSON.
Full integration suite: 249 passed.

## Milestone 76 — Quiet signals keep their last known state (2026-09-26)

Owner report: four signals just bound on Carlisle (CL 02:3, 02:5, 02:6, 02:7) stayed grey. Byte 02
was last stated at 06:13 UTC (value 00: all four at danger) and had not changed in over nine hours.
A signal's byte was only searched for within 6 hours (`SIGNAL_STATE_LOOKBACK_MS`), on the
documented assumption that every area re-states its bytes about every 2 hours. **CL sends only
changes (SF): 9,615 in 24 hours and no SG/SH refresh at all**, so any CL signal quiet for 6 hours
went blank although nothing had contradicted its last value.

**Owner decision (2026-09-26): trust until a feed gap.** The trust rule is unchanged: a byte's
value counts only if no TD receive silence longer than the tolerance began after it was stated
(`sByteTrustedAt`). Only the search bound changes.

- [x] `SIGNAL_STATE_LOOKBACK_MS` is 7 days (was 6 hours). Same value for the map, snapshots,
      playback, inferred crossings, routes and the S-Class mini explorer.
- [x] `fetchSByteFactsAt` reads `td_s_current_state` first: the projector updates it on every
      statement of a byte, so when that statement is at or before `at` (always, for live) it is the
      answer. Only a byte stated again after `at` (playback) falls back to the `td_s_event` index
      seek, still bounded by the lookback — a byte never stated can't make every request scan a
      week of events. Measured on production: the fallback seek for CL byte 02 (quiet 9 h) takes
      41 ms.

Tests: a byte stated eight hours ago resolves; playback before a later statement falls back to the
earlier one; a byte older than the lookback is unknown; a never-stated byte is absent (driven
through the real projector). The S-Class snapshot fixture now models an undecoded byte the way the
projector writes one (`raw_only`, no value) rather than as a decoded 00 with no event. Full
integration suite: 250 passed.

## Milestone 77 — Signal types, posts, numbers and the bulk signal tool (2026-09-27)

Owner design session 2026-09-26/27, recorded in [ADR 0017](adr/0017-signal-types-posts-and-numbers.md)
(accepted; amends CLAUDE.md rule 9 and retires ADR 0005 E4's render modes). Research: UK WestCAD
copies IECC, whose main signal is a roundel on an L-shaped post beside the track, foot at the
approach end, head towards the direction of travel; subsidiaries are quarter-discs.

- [x] **Signal types:** `signalType` main / subsidiary / distant; colours per type for the bound
      bit's blank/on/off (main red/green, subsidiary red/white, distant yellow/green, blank grey).
      Rule 9 reworded: never an aspect.
- [x] **Posts:** a signal with `appliesTo` stands on an L-shaped post (rise 9, arm 4, touching the
      track edge and the head). Main and distant: today's 12-unit round head. Subsidiary: a
      12-unit quarter-circle, flat edge to the track, arm meeting the middle of its other flat
      edge, turned 180° for the opposite direction. Shared geometry
      (`signalPostGeometry`) drawn by both the public SVG renderer and the editor canvas (rule 13).
      A signal with no direction draws exactly as before, so published maps don't change until
      their signals are oriented.
- [x] **Direction and side:** `appliesTo` right / left and `side` above / below, editable in the
      property panel (hand-set = `orientationSource: custom`). Default rule: right of a berth →
      above, right-running; left of a berth → below, left-running.
- [x] **Signal numbers:** `label` as the number, `labelOffset` to move it (drag on the canvas;
      "Reset number position" in the panel), fixed 6-unit text, hidden when zoomed out below 6
      px. The public map draws numbers only for admins, behind a "Signal numbers" checkbox
      remembered per browser — including old-style signals' labels, which every visitor used to
      see.
- [x] **Bulk "Signals…" tool** in the editor toolbar: numbers from the bound bit's S-Class label
      with an optional prefix replacing its leading letters (S001 + CE → CE001), and direction/side
      by the default rule; hand-set numbers/directions are left alone unless their overwrite box is
      ticked (a number that predates the tool counts as hand-set); a preview lists every change and
      skip with its reason; applying is one undo step (new `patchElements` command). On Carlisle
      as drawn the direction rule settles 265 of 281 signals.
- [x] **Level crossing panel overflow** (owner report, same push): an inferred crossing's input
      rows put five fields and a button on one no-wrap flex line whose inputs kept their intrinsic
      width, running off the 300 px panel. They are now a small grid (signal and "bit set means"
      full width; area, address and bit on one line), and no field in the editor's side panels
      can be wider than the panel.
- [x] The editor no longer moves an element when one of its child nodes (a label or signal
      number) is dragged.

Tests: shared geometry (colours per type, post and head coordinates for every direction/side,
subsidiary arcs, number positions, the default-direction rule and its skips, the prefix rule);
public renderer (post and head, subsidiary quadrant, distant yellow, old drawing kept, numbers only
when shown, hidden when zoomed out); property panel (type, direction/side as hand-set, typed
number as hand-set, no offset option); planner (names with prefix, hand-set kept, overwrite,
reasons, only-ticked options); `patchElements` with a single undo; the dialog end to end; the
admin-only map checkbox.

## Milestone 78 — Smaller signals, berth resize in the Signals tool, no more map clipping (2026-09-27)

Owner feedback after running the Signals tool on Blackpool.

- [x] **Signal size (option C, ADR 0017 revision):** head radius 5, rise 7, arm 3, subsidiary 10
      wide. Two signals now fit in one 30-unit gap between tracks (13.5 each). Also applies to
      signals drawn the old way (radius 5).
- [x] **"Resize berths to 40 wide"** in the Signals tool (on by default): each berth becomes 40
      wide about its centre, and a signal next to a trimmed end moves in with it, so its gap to
      the box is kept. At Blackpool's 60-wide berths that is "10 closer". Idempotent: 40-wide
      berths are left alone. Previewed (berth count, and each signal's move in a Position column)
      and applied in the same single undo step. Measured on the Blackpool draft: 74 berths
      resized, 71 signals moved.
- [x] **Map clipping** (owner report: "To Preston PSB", the station names towards Blackpool South
      and the shunt neck near Blackpool North cut off): the bounding box holds only anchor points,
      and Milestone 73's native-scroll renderer drew exactly that box, so anything overhanging it
      was clipped. The drawing now has a 120-unit margin and the SVG draws past its own edge.
      Fixed in the renderer, so already-published maps are fixed without republishing.
- [ ] Distant marker on the post: drawn and dropped by the owner (distants marked in the number).

Tests: geometry and renderer at the new sizes; the berth resize (centre kept, signals follow the
end they are next to, a signal set to face the other way stays, running twice changes nothing);
the dialog's berth summary, moves and single undo; the padded drawing area and draw-past-edge.

## Milestone 79 — Routes follow signals, signal cut-out, buffer stops, stop boards, faster CI (2026-09-27)

Owner requests, one push.

- [x] **Routes follow their signals** ("moving the signals needs to move all the routes too"):
      moving a signal along its track slides the end of each route starting or finishing exactly
      on it, in the same undo step. The Signals tool re-attaches route ends that have drifted up
      to 20 units along a level stretch and lists any route that would need bending to re-trace.
      On the Blackpool draft: 60 routes re-attached, none to re-trace, and a second run changes
      nothing.
- [x] **Cut-out round signals** (ADR 0017 revision): a 0.75-unit border in the map background
      colour round every post, head and stop board, so signals are clear over platforms.
- [x] **Buffer stops** (`bufferStop` element): top down, 10 across and 5 deep, Rawie by default
      and hydraulic as an option, in the level crossing's style. The tool and dragging snap to the
      nearest dead track end and face it the right way.
- [x] **Stop boards** (`signalType: "stopBoard"`, ADR 0017 revision): white board, red disc,
      "Stop"; no post; along the track with the disc leading.
- [x] **Faster CI:** the duplicate, uncached "Build Docker images" step is gone (the publish job
      builds the images); the three images build in parallel with a GitHub Actions layer cache
      each; lint, format, typecheck and unit tests run as their own job in parallel with the
      integration job; a newer push cancels an older run on the same branch; docs-only pushes
      (`docs/**`, `*.md`) don't run CI. Pull requests no longer build the Docker images.

Tests: the buffer stop drawing (size, mirroring, both styles) and bounds; the stop board
(position, turn, no post, always red, parts); cut-out sizes; renderer (buffer stop, stop board,
cut-out under the post); the editor's track-end snapping, layer, half grid and bounds; route ends
following a moved signal and undo; the Signals tool re-attaching routes.

## Milestone 80 — Berth steps: search only the active days, never lose the answer (2026-09-27)

Owner report: CL A475 in the Berth steps tool said "Search failed." at 7, 30 and 90 days.

- [x] **Cause:** A475 has never been seen in CL, and proving "no steps" meant reading every CL
      step in the period — 110k rows for 7 days, 52 s from a cold cache against a 15 s limit.
      The API's "took too long" reply was then replaced by Cloudflare's own 504 page, which the
      page couldn't read, so it only said "Search failed."
- [x] Both single-berth and pair searches now read only the days `td_berth_daily_activity`
      (Milestone 72) lists for the berth (or for the from-berth stepping out and the to-berth
      stepping in). A berth never seen answers at once (4 ms on production for CL A475 at 90
      days). The table is written in the same transaction as the steps, so it never lags them.
- [x] A busy berth can still be slow on a cold cache (one CL day measured at 12 s). After 20 s no
      further day is started, and a day that hits the timeout after the first ends the search;
      either way the steps found so far are returned with "Only searched back to …".
- [x] The Berth steps and Berth explorer pages say a 504 took too long even when the proxy
      replaced the API's explanation.
- [ ] A berth index on `td_berth_event` would make every search instant — about 1.5 GB per
      monthly partition, so it needs the owner's decision.

Tests: a never-seen berth and a never-stepping pair answer empty from the activity table; a
matching pair is found; the page reports a replaced 504 and a partial search. The integration
test helper now records activity as `project-td` does.

## Milestone 81 — Hidden track for flyovers (2026-09-27)

Owner request: flyovers are drawn as a viaduct mark either side with the lower line broken
between them, so a route along the lower line (Carlisle 0495 → 0493) had no track to follow.

- [x] A track can be marked **Hidden (passes under a flyover)**. It isn't drawn on the public map
      (faint and dashed in the editor), but the route tracer crosses it.
- [x] Routes aren't drawn along a hidden track — in the public map and the editor alike — so they
      show on the track either side and not across the line above. Worked out at draw time, so
      routes traced before a track is marked hidden follow the change.
- [x] A hidden track is never welded to the visible track it joins at publish, and never counts
      as a crossing for a switched diamond.

No migration: one optional field on `trackPath`.

Tests: route splitting (either side of a hidden piece, whole segments, bends, a hidden track
that only crosses the route, rounding at the split); no welding of a hidden track; the public map
draws neither the hidden track nor the route along it.

## Milestone 82 — Delay colours (2026-09-29)

Owner request: a tickbox, open to everyone, that colours each berth by its train's current delay
— under 15 min / no information blue, 15–29 yellow, 30–59 amber, 60+ red — using any match to
openrail-eps (weak ones too), updating only when openrail-eps reports, never per berth step.

- [x] `ingest-garner`, right after it mirrors TRUST, walks the new `trust_movement` rows and
      appends a `trust_delay_band_change` row whenever a train's band changes (migration 0044).
      Change of Identity reports count against the original activation. A fresh projection
      starts 24 h back, so playback has recent history from the first deploy (~27 min to catch
      up at ~817k reports a day).
- [x] Then, for each train that got a new report, it finds the mapped berth it is in now (via
      the run-lineage links) and publishes `delay.updated` on that map's live channel — re-stated
      on every report, so a train linked after its band last changed still gets coloured.
- [x] The WebSocket snapshot carries `delays`; the browser keeps them current from the pushes and
      carries a colour along with its headcode as the train steps, only when that headcode is on
      exactly one berth on the map (CLAUDE.md rule 5).
- [x] Playback asks `GET /maps/{slug}/delays?at=` once per playback minute, from the recorded
      band changes.
- [x] Only solid or weak run links are coloured — ambiguous and unmatched berths have no link
      (rule 7). Only the band is public, never the minutes; the run key is RLM's own id.
- [x] Colours keep the dark headcode at least as readable as on the existing blue (yellow
      ~12:1, amber ~7.7:1, red ~4.7:1); a key shows beside the toggle.
- [ ] Playback colours change on the minute, not at the exact moment of the report; band
      changes could join the `/events` stream if that matters.

Query plans checked against production (2026-09-29): the band walk for a full 5,000-report batch
0.56 s cold; the push lookup starts from the few dozen occupied mapped berths (13–364 ms for all
582); `/delays` 16 ms–1.3 s cold. Two slower shapes were rejected on the way (per-berth
`left_at` filtering, 5–15 s; train-first push lookup, 20 s).

First deploy: the projection's start-point query (`min(id)` over the last 24 h) walked the whole `trust_movement` primary key and timed out every tick; it now reads the `created` index (24 ms).

**Production needs migration 0044 applied by hand** — the deploy doesn't migrate. Until it is,
the map loads normally without delay colours and `ingest-garner` logs a failing projection each
tick.

- [x] Revision (owner, 2026-09-29): a report under 15 min late, or early, is its own band,
      `on_time`, drawn **green**; blue now means only "no information" (no report, or off
      route). A late/early report missing its minutes is no information, not on time. Migration
      0045 replaces the rows recorded under the old meaning and allows the new band; the
      projection runs as version 2 with a fresh checkpoint, re-filling the last 24 h. Green
      `#3fb950` keeps the dark headcode at ~7.5:1. **Apply 0045 after the version-2 code is
      deployed** (until then its `on_time` inserts are rejected and retried, losing nothing).

Tests: band boundaries; the projection records only changes, is idempotent, follows a Change of
Identity; `/delays` for live and playback (the minute, the cache, a bad `at`); linked, weak,
unlinked and on-time berths; the push lookup; push message building; the renderer's colours; the
browser's carry-forward and push handling.

## Milestone 83 — Map visibility, user groups, regions, map list, place search, audit log (2026-10-01)

Owner request (docs/adr/0018): maps visible only to chosen groups and switchable back from
public, user groups rather than a fixed "staff" flag, the map list A–Z with optional region
grouping (an admin setting), a place on several maps with the visitor choosing, and an admin
audit log.

- [x] Migration 0046: `user_group` + `app_user_group` (seeded **Editors** group with every
      existing user), `map.visibility` + `map_visibility_group`, `map_region` + `map.region_id`,
      `app_setting` (`map_list_region_grouping`), and the append-only `admin_audit_log`.
- [x] One visibility predicate (`apps/api/src/lib/viewer.ts`) used by the map list, place search
      and editor map list, and one hook on every public and editor route with a `:slug` — a map
      the viewer may not see is `404 MAP_NOT_FOUND`, the same as a missing map, checked before the
      `/delays` cache and before a WebSocket upgrade. Admins see every map. An open live socket
      closes within 30 s of its map becoming hidden.
- [x] An editor outside a restricted map's groups cannot open it in the editor either.
- [x] Admin › Maps: create, name/address/description/region/visibility (Everyone, or chosen
      groups; none = admins only), delete; the region list with reordering; the region-grouping
      setting. Admin › Users: each user's groups, and a Groups section. Admin › Audit log.
      The header has one "Admin" link to a hub, so it still fits a phone.
- [x] Landing page: map cards sorted by name; when grouping is on, grouped by region (region
      order, then Other) with an A–Z toggle remembered per browser; a filter box once there are
      more than 8 maps; "Not public" badge; editors also see never-published maps.
- [x] Place search returns every visible map with the place; one map links straight there,
      several are listed to choose from.
- [x] Audit entries for map create/settings/delete/publish, user create/update/delete, group,
      region and setting changes, written in the change's own transaction. Publishes now record
      the signed-in user as `published_by`.

Tests: visibility predicate and hook (guest/member/outsider/admin, 404 not 403, unknown slug
passes); map list and place search shapes; landing-page ordering, grouping, toggle, filter and
place choice; Admin › Maps settings, reordering, grouping setting, create, delete. Integration
(disposable Postgres): visibility end to end through the real server for each kind of viewer,
public ↔ restricted ↔ admins-only with audit entries, group and region lifecycles, settings
validation, and the audit log rejecting update/delete.

**Production needs migration 0046 applied by hand before this code deploys** — the map list
queries `map.visibility`.

## Milestone 84 — Access codes and the code-required site mode (2026-10-01)

Owner request (docs/adr/0018 §6): switch the site from open to needing a temporary access code;
codes generated in the admin area with a use limit or unlimited, a fixed access period per use,
revocation, and a log of every use and its activity to spot sharing; the code page as the default
page when the setting is on.

- [x] Migration 0047: `access_code`, `access_code_map`, `access_grant`, `access_grant_activity`,
      and the `site_access_mode` setting (seeded `open`).
- [x] A root `onRequest` hook: in `code_required` mode a guest without a valid grant gets
      `401 ACCESS_CODE_REQUIRED` on every API route except login, access and health (WebSocket
      upgrade included). Logged-in users are never asked. Requests made with a grant are counted
      per hour per IP, written every 30 s; activity older than 90 days is pruned hourly.
- [x] Entering a code (rate-limited per IP) counts the use and creates the grant atomically, so
      a last remaining use can't be taken twice. The browser gets an opaque token in an HttpOnly
      cookie; only its hash is stored. Codes are matched ignoring case, spaces and dashes.
- [x] Whole-site codes see public maps. Maps-only codes add their maps — restricted ones too —
      on an open site, and give exactly those maps when a code is required.
- [x] Revoking a code ends every use of it at once (cached grants are dropped); an admin can
      change one use's end or end it. A live socket closes within 30 s of losing access.
- [x] Web: every address shows the code page while a code is needed, keeping the address so a
      shared map or playback link opens once the code is accepted; staff login link; the header
      shows "Access until …" and "Forget code" for code holders; access is re-checked every
      minute. Admin › Access codes: site mode (with confirmation), create (generated or custom;
      whole site or chosen maps; uses; access period presets or custom hours; last-entry date;
      notes), edit, copy, revoke, and each code's uses with sharing flags and hourly activity.
- [x] Flags: one use from 3+ addresses, or from 2+ addresses in the same hour; a code's uses from
      3+ networks (IPv4 /24, IPv6 /48).

Tests: visibility predicate with grants for both site modes; the gate (guest, code holder counted,
user, open site, always-open paths); code page, app gating keeping the address, header note;
admin page (list, mode switch, create, uses and flags, change/end a use, revoke); formatting.
Integration (disposable Postgres): open vs code-required, whole-site and maps-only codes (including
a restricted map, and only-those-maps when required), use limits, last-entry date, unknown and
revoked codes, revocation ending existing uses, changing a use's end both ways, custom/duplicate
validation, the activity count and same-hour flag, and the audit entries.

**Production needs migration 0047 applied by hand before this code deploys** (after 0046).

## Milestone 85 — Map modules (2026-10-01)

Owner request (docs/adr/0019): draw a stretch of railway once and use it on several maps; joins
drawn with a tool and positions worked out from them (no typed offsets); a module change appears
on every published map using it without republishing each by hand.

- [x] Migration 0048: `map.kind`, `map_module_version`, `map_version.source_document` and
      `module_versions`.
- [x] `@railway/map-schema`: `joins` and `modules` on the document; `fitJoin` (joins either way
      round, track ends lined up and checked), `resolvePlacements`, `flattenAssembledMap` (ids
      qualified `<module>/<id>`, cross-module references kept, topology nodes merged where modules
      meet), `extractModule`; join validation (unique names, no zero length).
- [x] Publishing: a module records a module version, then republishes every map assembled from
      it (each in its own transaction; a map that no longer fits is left and reported); an
      assembled map publishes its flattened document and keeps its source. Drafts, diff and test
      mode use the source / module drafts. Republish all maps (admin). A module in use can't be
      deleted.
- [x] Editor: Join tool and Joins panel (modules); modules drawn dimmed behind an assembled map,
      free ones draggable; Modules panel (add, attach by joins, free, remove, problems); "Edit
      module here" with the rest of the map around it; "Make module…" from a selection (admins);
      module publish shows which maps were republished. The editor saves before leaving for
      another map or module.
- [x] Admin › Maps: Maps / Modules tabs, create a module, "used by", Republish all maps.
- [x] Editor layout: side columns scroll instead of stretching the canvas; the first fit waits for
      the canvas's real size and includes the modules.
- [ ] Drawing a new element that spans modules by clicking across them (today: type the
      qualified id where a reference is entered).
- [ ] Live/test state on the dimmed modules in the editor (the public map has it).

Tests: joins, attachment (either way round, growth, mismatched counts/spacing, missing join,
loops, duplicates, nesting), flattening (positions, qualified ids and references, bindings,
topology merge, local elements), extraction; editor helpers (backdrops, context offsets following
live edits, new-module placement, join naming, undo of join/module changes); Modules and Joins
panels; Admin › Maps tabs, module creation and republish-all. Integration (disposable Postgres):
module publish (never public), assembled publish (flattened + source kept), cascade moving
attached modules, a breaking module change reported and the map left alone, unpublished module
rejected, delete guard, module listing, extraction then publish, republish-all. Checked in a
browser against the disposable database: assembled map, editing a module inside it, module
publish cascade, public map.

**Production needs migration 0048 applied by hand before this code deploys** (after 0046, 0047).

### Milestone 84 follow-up — re-enable, delete and purge access codes; login page (2026-10-01)

- [x] Re-enable a revoked code: the uses the revoke ended come back (unless expired); uses ended
      one at a time stay ended.
- [x] Delete a code for good (its uses and activity too), recorded in the audit log.
- [x] Purge (admin only): delete and remove every audit entry about the code and its uses,
      unrecorded. Migration 0049: the audit log allows deletes only when the transaction sets
      `rlm.audit_purge = on`.
- [x] The access code and staff sign-in pages are matching cards; the code box and login boxes are
      drawn like a berth; no login link on the code page.

**Production needs migration 0049 applied before this deploys** (until then a purge fails;
nothing else depends on it).

## Milestone 86 — TRUST ids are reused every month (incident 2026-10-01)

Owner report: "loads of trains on the Preston map not schedule resolving recently". PX link rate
fell from ~88% to ~68% from 15:00 UTC on 1 October.

Cause: a TRUST train id ends in the day of the month, so Network Rail reuses it on the same date
the next month. The garner mirror started on 1 September (ADR 0002), so 1 October was the first day
ids collided — from 15:00 UTC, where the mirror's 1 September data begins. Lookups by trust id
alone then mixed two different trains: the resolver's "already passed" check saw last month's train
beyond the berth and threw the live one out (`unmatched`); the popup's changes and latest movement,
and the delay colours, could show last month's facts.

- [x] `withinTrustRun` (`packages/database/src/runResolution.ts`): every lookup of TRUST data by
      trust id is bounded to that run — from 12 hours before its activation to 4 days after. Applied
      to the "already passed" check, identity-change candidates, the popup's changes, activation
      detail and latest movement, the delay band projection and both band lookups.
- [x] `resolveFreshRunMatch` takes `asOf`: activations, identity changes and movements recorded
      after that moment are ignored. Playback popups use it (a past train is otherwise usually
      "beyond" the berth it was in by now).
- [x] `repair-run-links --from <iso> [--to <iso>] [--dry-run]` (worker console command): re-runs
      matching for the mapped areas' occupancies over a past window as of each one's own time,
      writes the missing links and carries each forward, so playback shows the right trains.
- [x] Verified on production before deploying: today's live 2N84 at Cherry Tree was "already
      passed" under the old rule and is not under the new one; the morning run still is.

Tests: a live train whose trust id was used a month ago by a train already beyond the berth is
matched; a reused id never shows last month's delay band.

## Milestone 87 — Overnight trains and per-train STP precedence (2026-10-01)

Owner report: delay colours missing for overnight trains (Caledonian Sleeper 1S25, 1S26, 1M11,
1M16) and for "quite a lot" of other trains.

- [x] Overnight trains on consecutive nights (`ServiceDateChoice`, `resolveStpPrecedence.ts`): a
      schedule valid on both probed dates is matched to the occurrence whose origin departure is
      nearest to now. Previously it always took today, so 1M11 (Glasgow 23:40) at Carlisle 00:30
      was linked to tonight's run, missed its activation and got no delay colour.
- [x] STP precedence per train UID (`governsDate`): below TRUST activation each train counts once,
      as the schedule governing it that day, worked out from _every_ schedule of its UID
      (`schedulesForTrainUids`) — cancellations carry no headcode (all but 76 of 131k current C
      rows) and were invisible. Precedence is never compared across trains (an overlay of one
      train used to beat another train's permanent schedule) and is applied before excluding
      finished runs (a finished overlay used to bring its own P back: PX/M9 1N58, morning G89569's
      P beat the evening G89571).
- [x] `repair-run-links --correct`: a resolved link that now resolves to a different run is
      replaced when TRUST activation confirms it, and links carried from the old run move with it.
      Carried links are skipped by the link's own basis (the old check read the run's basis).
- [x] Run on production over 2026-09-30 00:00 – 2026-10-01 21:52 UTC in 8 parallel 6-hour slices
      (~4.5 min): 723 links corrected, 2,442 carried links moved, 270 missing links added; 502
      unconfirmed mismatches left alone.

Tests: overnight date choice (4 domain cases), per-UID precedence (4 domain cases: finished
overlay, cross-train overlay, cancellation via UID, date-bounded cancellation),
`repairRunLinks.integration.test.ts` (sleeper stored against the next day is corrected and its
journey repointed; idempotent).

## Milestone 88 — Outage details admin-only; playback controls on one line (2026-10-10)

Owner request: outages must not be shown to non-admins beyond a small note, and the playback
controls should sit on one line on computers (phones unchanged).

- [x] `qualityForViewer` (`apps/api/src/lib/feedGaps.ts`): `quality.gaps` is sent to admins only —
      `/state`, `/state?at=`, the WebSocket snapshot and `quality.updated`, and the editor preview
      state. Everyone else gets `[]`.
- [x] `quality.incomplete`: a gap covers the moment or closed within 30 minutes before it. Playback
      shows a non-admin one small muted line ("Some data around this time may be incomplete.").
- [x] Playback controls: one line at 900px and wider; the stacked rows below that.

Investigation (2026-10-08 outages, the only ones recorded since 26 Sep): nine nationwide TD
silences of ~6 minutes each between 02:53 and 04:54 UTC, about 10.5 minutes apart. The STOMP
connection stayed up (one session 1–9 Oct, broker heartbeats kept arriving, so the stall watchdog
never fired), `ingest-td` logged `0 frames` with no errors, and TRUST kept flowing on the same host
throughout — so Network Rail stopped publishing TD, not this system. The durable subscription
recovered nothing: the missing minutes never arrived.

### Milestone 88 follow-up (2026-10-10)

- [x] Message-silence watchdog (`messageSilenceTimeoutMs`, `NR_TD_MESSAGE_SILENCE_SECONDS`, default
      90): TD connected but sending no MESSAGE (heartbeats don't count) forces a reconnect; each
      reconnect that still brings nothing doubles the wait, up to 8x. The session row records
      `message silence` as its disconnect reason.
- [x] `classifyReceiveSilences`: five minutes after a TD receive silence is recorded it is marked
      `unrecoverable` (nothing for that period was ever received) or `recoverable` (its data
      arrived late), from the rows received straight after it, with an `auto:` operator note. The
      nine 2026-10-08 silences are classified on the first projector batch after deploy.
- [x] Playback: the non-admin warning is an orange pill with a warning triangle; an admin's
      outage list sits behind a show/hide toggle, remembered in the browser.

## Milestone 89 — "All maps" access codes; modules are never on a code (2026-10-12)

Owner request.

- [x] Migration 0050: `access_code.scope` gains `all_maps`; modules already attached to a code are
      detached.
- [x] `all_maps`: every map, public or not, including maps added later — also while the site needs
      a code. `site` is unchanged (every public map), as is `maps` (only the maps named).
- [x] A code can no longer name a module: the form lists real maps only, the API rejects a module
      id, and no code scope makes a module visible (`mapVisibilitySql`).
- [x] The form's choices: All public maps / All maps (including ones that are not public) / Only
      these maps.

Not changed: an editor can still open a module shared with one of their groups in the editor.

## Milestone 90 — Query Berths: `*` for every train describer (2026-10-13)

Owner request.

- [x] `GET /api/v1/admin/berths/query?tdAreas=*`: the headcode's intervals are read from
      `berth_occupancy` (indexed on description) and the raw steps that opened and closed them are
      fetched from `td_berth_event` by source event. The raw steps have no index on description,
      and searching every area the headcode was seen in was tried first and ran past 60 s on
      production (1A23: 40 areas in a week); this takes 11 s cold for 1A23, 0.4 s for a freight
      headcode.
- [x] A `*` search omits steps attached to no interval (a cancel of a berth not holding the
      headcode), the few seconds the projection lags, and the exit of an interval that began more
      than 24 h before the range. Naming the area still shows every raw step.
- [x] Query Berths page: the area field accepts `*`, and says so.

Not changed: Berth steps still takes one area.

## Milestone 91 — S-Class coverage in the editor; CE and M4 signal decode (2026-10-14)

Owner request: "I currently have no way from within the map editor of knowing if I've input every
route or signal that's been defined or if I've double used a particular signal / route bit.
Sometimes duplication is okay, e.g. for crossings."

- [x] `allowDuplicate` (optional) on `tdSBit`, `tdSBitRoute` and `tdSBitBarrier` bindings.
- [x] `sClassCoverage` (`apps/web/src/editor/sClassCoverage.ts`): per area, defined vs bound signals,
      routes and crossings; unbound definitions; double uses across the assembled map; bindings to an
      undefined bit, the wrong kind of bit, or a bit whose definition label disagrees.
- [x] Signal bits shared with a crossing's inferred inputs never count as double use.
- [x] `SClassCoveragePanel` in the editor's design view: counts, lists, "Mark as intended",
      click-to-select for elements in the document being edited, and "Check another area".

Data (applied to production by hand on 2026-10-14, at the owner's request):

- 52 `s_class_definition` rows from an observed decode of 4–14 Oct: 44 CE signals and 3 M4 signals
  (`source = observed`, evidence in `notes`), plus 5 CE signals placed by bit position only
  (`source = other`: S0113, S0121, S0124, S0131, S0133). Revisions use import batch
  `s-class-deep-dive-2026-10-14`.
- `tdSBit` bindings for those 47 observed signals on the `crewe-area` (revision 13) and
  `winsford-north` (revision 464) drafts.
- 125 CE route definitions (`kind = route`, `source = observed`, import batch
  `s-class-routes-2026-10-14`), and 122 route elements with `tdSBitRoute` bindings on `crewe-area`
  (revision 14), traced with `traceRoute` from entry signal to exit signal, bay buffer or map edge.
  Superseded the same day (below).
- Route re-decode over 19 Sep–14 Oct (batch `s-class-routes-v2-2026-10-14`): the first decode
  only counted a signal clear _after_ the route bit, but on busy routes both arrive in the same
  second, so the most-used routes were missing and four were on the wrong signal. Decoded instead
  by containment (the entry signal clears while the route bit is set). Crossovers among equal-length
  paths were chosen so routes the railway set together never share drawn track. Checked by two
  tests: routes set together sharing track, and every recorded berth step tracing on drawn track.
- Berth 1036 (revision 17): the westbound berth on CE543's line to South Yard / Basford Hall, which
  was resignalled into TD area M8 (it shares berth 1036). The 2016 plan's buffer there is out of
  date, so that line now runs off the west edge, with a 1036 berth and its 6 routes.
- Deep dive 2 (revision 18, batch `s-class-deep-dive-2-2026-10-14`): 23 more signals (Potteries
  CE175–CE193, Gresty Lane CE9001–CE9042, shunt signals CE561/CE566; CE124 confirmed), 18 TRTS
  bits (on when pressed, out as the signal clears), 29 more routes, and 27 non-route indications
  (signal repeats, route locks, "any route" and "into destination" bits). CE124/CE561/CE566 bound;
  CE9030/CE9032 added and bound; routes to 9030/9032 now end at those signals. Shunt moves into
  the carriage sheds (0531/0535/0537) have no S-Class route bits at all.
- Subsidiaries (revisions 19–22, batch `s-class-subsidiaries-2026-10-14`): signal bits 35.2–37.0 are the
  subsidiaries in number order (CE531…CE573) and route bits 25.5–2C.4 their routes in order; every clear
  of each used subsidiary happens while one of its own routes is set. Several bits earlier labelled
  "any route", "into destination" or "lock" were these. Subsidiaries in the path of a main route clear
  with it, so their routes are nested inside main routes (the clash test and crossover choice skip
  nested same-direction pairs). CE553 moved east of the Up Slow crossover; CE562 added; the south throat
  west of x=560 moved 30 left to make room for CE545. Routes into the carriage sheds are not in the
  feed (no bit; OTT's route numbers have gaps there too).

## Milestone 92 — TRTS indicators (2026-10-14)

Owner request: show Train Ready To Start indicators, after SimSig. Mock-ups agreed option C: a small
dot between the starting signal and its berth, invisible on the public map until lit, then flashing
white; a dashed outline in the editor. Owner decision: the TRTS belongs to the signal (one per
starting signal), not a separate element.

- [x] `tdSBitTrts` binding (`lit`/`unlit`) on signals; validation (`invalid_trts_binding`,
      `multiple_trts_bindings`); compiled `trtsBindingIndex`/`trtsBindingActiveMeans`.
- [x] `MAP_STYLE.trts` and the shared `trtsPosition`.
- [x] Domain `trtsStateFromSignalState`/`trtsBindingsFromIndex`, resolved under `signalId#trts` so
      the signal's aspect and its TRTS never share a state.
- [x] Live state, `/state?at=`, playback `/events` and the live projector (`trts.updated`, its own
      `T` delta key and its own cache branch — a TRTS bit can never fall through to the signal).
- [x] `map_binding_index` rows `td_s_bit_trts` (migration `0051`, **hand-apply on production before
      publishing a map with TRTS**).
- [x] Public renderer (flashing dot while lit), editor canvas (outline + live preview), signal panel
      (TRTS section with suggested definition), `setTrtsBinding` (and `setBinding` keeps the TRTS),
      S-Class coverage panel counts TRTS.
- [x] Tests at each layer; MAP_EDITOR_SPEC, API_CONTRACT and DATA_MODEL updated.

Follow-up (2026-10-15): six integration tests failed CI just after London midnight. Three current-run
tests seed a fixed evening origin departure but activate it "now"; the resolver (correctly) matches
a daily train to the day whose departure is nearest, so before mid-morning those resolve to
yesterday's run. They now pin the route's `?at=` to this London afternoon (`afternoonAtQuery`). The
delay-band fixture's run took "today" as its traffic day while being activated 90 minutes earlier;
it now takes its activation's London date. Verified at 00:25 BST: 6 failures without the fix, 57/57
with it.

Follow-up (2026-10-27, owner report): a TRTS lit before the page loaded, or before the moment
playback jumped to, never showed; signals and routes did. Both the live WebSocket snapshot
(`routes/liveMap.ts`) and `/state` (`routes/maps.ts`, used for live load and every playback seek)
resolved TRTS but listed their response fields by hand and left `trts` out, so only a later
`trts.updated` could light the dot. Both now include it. Regression:
`trtsState.integration.test.ts` (lit at a moment between the bit setting and clearing) and the
snapshot shape in `liveMap.integration.test.ts`; both fail without the fix.

## Milestone 93 — Recovered TD backfill from a secondary capture (2026-10-16/17, ADR 0020)

The first CT 116 native-ZFS cutover attempt (2026-10-16 ~00:55 BST,
`docs/runbooks/ct116-native-zfs-cutover.md`) lost RLM TD for 2026-10-15 23:55:49–~23:56:44Z.
openrail-eps logged every TD message up to 23:56:13Z. Its lines were verified complete and field-exact
against RLM for the preceding 40 s, so 768 messages can be rebuilt exactly. The owner chose option B:
the events plus a windowed repair of occupancy and S-Class history.

- [x] Migration `0052` (**hand-applied on production 2026-10-17 before deploy**):
      `raw_feed_event.recovery_source`, `td_berth_event.recovered`, `source_kind = 'recovered-log'`.
      Catalog-only / `NOT VALID`, with no table scan.
- [x] TD history and live projectors, the map-delta projector and run-lineage skip recovered rows
      (they carry new sequences but old event times).
- [x] `recover-td-from-openrail-log`: parser (exact NR shape, upper-case hex, verbatim line kept)
      and a per-berth / per-byte repair planner (`td/recovery/repairPlan.ts`). Exact because every
      event resets the berths it touches, so the repair ends at each berth's first post-gap event.
- [x] Two phases after the 2026-10-16 incident, in which a long dry-run transaction held row locks the
      live projector needed and froze live maps about 18:55–21:55 BST (no data lost):
  - Phase 1 is a read-only transaction with a statement timeout and a read-only dry run.
  - Phase 2 is one short write transaction (`lock_timeout` 3 s, `statement_timeout` 30 s).
  - Every bounded read is area and time filtered in a materialized CTE, and plans were checked
    with `EXPLAIN ANALYZE` on production.
- [x] Unit tests (parser against stored NR JSON, planner scenarios) and a projector integration test
      that recovered rows are never folded.
- [x] Run inside the production worker container: dry run, then `--execute` with the owner's go (2026-10-17: committed in 11.8 s; archive object 14843733, frame 14843572; 768 raw rows, 231 berth events, 78 heartbeats, 459 S events).
- [x] Verify the repaired window; feed_gap note (TD 10 s buckets continuous to 23:56:13Z; post-gap anomalies 254 → 204; no open or overlapping recovered occupancies; projectors stayed fresh).

## Milestone 94 — How the public map scales with map size (2026-10-18)

Owner question: is there a limit to map size? Traksy maps are huge and show no lag. Code reading
found no hard limit. Every element is always in the DOM (no culling), the map is served as one
flattened document even when it is built from modules (ADR 0019), and the work done for each live
delta grows with the element count. This milestone measured first, then made the five fixes the owner
approved (below).

- [x] Synthetic bundle generator `apps/web/src/bench/syntheticMap.ts` (with tests), shaped like the
      real Carlisle bundle: 2-point track segments, 40 × 20 berths with no `trackElementId` (none of
      Carlisle's 279 berths has one), ADR 0017 signals on posts, and labels, in a 30/30/30/10 mix.
- [x] Bench page `apps/web/bench/` (`pnpm --filter @railway/web bench:build`, then
      `pnpm --filter @railway/web bench`). This is a production build of the real `MapView`, using
      React's profiling build so `<Profiler>` reports commit times. `fetch` and `WebSocket` are
      stubbed. A Node driver controls a windowed Chrome 155 over the DevTools protocol. Main-thread
      time comes from Chrome traces (the union of top-level tasks on `CrRendererMain`); frame
      intervals come from `requestAnimationFrame` in an untraced repeat. `--bundle name=path` adds
      a real bundle. The Carlisle row used `carlisle-psb` v76, exported read-only and kept out of
      the repository.
- [x] Measured on desktop (1400 × 950 window) and on a "mobile" profile (390 × 844 at DPR 3, 4×
      CPU throttle) at about 1.5k, 5k, 10k and 20k elements, plus real Carlisle.

### Results (2026-10-18, one Windows laptop, Chrome 155)

"Delta" means one `berth.cleared` or `berth.updated` message. It covers all main-thread work until
the next frame: message handling, React, style, layout, paint and compositor commit. The burst is
50 deltas/s for 5 s, each delta its own task, as socket messages arrive. Zoom is one 100 px wheel
step per frame for 60 frames. Pan is one 60 px scroll per frame for 60 frames. Frame intervals are
p50 / p95 in ms. The idle frame interval on this machine was 16.6–23 ms, because the display
sometimes ran below 60 Hz.

| Profile | Map       | Elements | SVG nodes | Definition KB (gzip) | Snapshot KB (gzip) | Mount ms (of it React) | 1 delta: main ms (React) | 50/s: main busy %, frames | Zoom: main ms/step, frames | Pan: main ms/step, frames |
| ------- | --------- | -------: | --------: | -------------------: | -----------------: | ---------------------: | -----------------------: | ------------------------: | -------------------------: | ------------------------: |
| desktop | Carlisle  |    1,341 |     3,426 |             327 (40) |             50 (6) |              615 (302) |               15.6 (2.4) |             44 %, 23 / 26 |                14, 24 / 49 |              1.4, 22 / 25 |
| desktop | synthetic |    1,500 |     4,350 |             245 (23) |             38 (4) |              290 (188) |               13.6 (2.2) |             38 %, 22 / 25 |                11, 22 / 25 |              2.0, 23 / 25 |
| desktop | synthetic |    5,000 |    14,500 |             823 (74) |           128 (13) |          1,932 (1,749) |                 54 (6.5) |             87 %, 25 / 50 |                47, 25 / 75 |              4.0, 21 / 25 |
| desktop | synthetic |   10,000 |    29,000 |          1,645 (140) |           259 (25) |        10,524 (10,045) |                 129 (17) |           100 %, 50 / 150 |             147, 100 / 250 |               12, 17 / 67 |
| desktop | synthetic |   20,000 |    58,000 |          3,273 (268) |           520 (48) |        45,951 (44,846) |                 204 (24) |           100 %, 83 / 283 |             211, 183 / 416 |               13, 17 / 67 |
| mobile  | Carlisle  |    1,341 |     3,426 |             327 (40) |             50 (6) |          2,961 (1,741) |                 108 (12) |           100 %, 50 / 167 |               83, 67 / 150 |              7.4, 17 / 17 |
| mobile  | synthetic |    1,500 |     4,350 |             245 (23) |             38 (4) |          3,026 (1,889) |                 194 (17) |           100 %, 50 / 266 |             113, 100 / 167 |              9.9, 17 / 17 |
| mobile  | synthetic |    5,000 |    14,500 |             823 (74) |           128 (13) |     105,367 (90,937)\* |                 612 (76) |        100 %, 266 / 1,348 |           413, 499 / 1,281 |               15, 17 / 17 |
| mobile  | synthetic |   10,000 |    29,000 |          1,645 (140) |           259 (25) |        65,929 (62,175) |                 454 (51) |          100 %, 266 / 732 |           557, 549 / 1,131 |              9.4, 17 / 17 |
| mobile  | synthetic |   20,000 |    58,000 |          3,273 (268) |           520 (48) |      293,265 (281,222) |              1,360 (195) |        100 %, 399 / 2,645 |       1,122, 1,331 / 3,178 |               15, 17 / 17 |

\* Single run, inconsistent with the 10k row (probably machine noise under throttling). Rows of 10k
and over are single mounts; the rest are the median of three.

With "Delay colours" on (`matchDelayBands` running on every berth change), per-delta time was
within run-to-run noise of the rows above at every size. For example, desktop 20k was 212 ms
(React 32 ms) and mobile Carlisle was 120 ms (React 11 ms).

For scale: Traksy's ~10,700 SVG nodes sits between our 1.5k and 5k rows. Carlisle draws 3,426.

### What the numbers say

1. **Mount is quadratic, and it is the renderer's own JavaScript.** `berthRenderRect` searches
   every track for each berth with no `trackElementId`, and `Object.values` re-allocates the
   element list on every call. That is true of every berth on Carlisle. In Node, the search alone
   took 0.2 s at 1.5k, 3.1 s at 5k, 13 s at 10k and 59 s at 20k. It accounts for most of the
   React mount time in the table.
2. **A live delta costs whole-map browser work, not React work.** At 5k desktop, one delta was
   ~54 ms of main thread. React was 6.5 ms of that. Paint, PrePaint, Layerize and the compositor
   commit made up most of the rest, because the whole SVG is one paint layer: changing one berth
   re-walks, re-layers and re-commits the display list of every node. Hover hit-testing after the
   change added a few ms. This grows with total SVG nodes, whatever changed. Above ~5k elements on
   desktop, and at Carlisle size on the mobile profile, 50 deltas/s saturates the main thread.
3. **React's share grows linearly but is secondary.** Each WebSocket message is its own
   `setState` copying the whole record. The `content` memo re-runs over every element, labels,
   routes, crossings and boundaries are rebuilt each time, and `MapView` re-renders. This cost
   2.2 ms at 1.5k and 24 ms at 20k on desktop, and 12–195 ms on mobile. `matchDelayBands` was not
   measurable on top of that.
4. **Zoom is layout plus paint of everything.** React is under 2 ms. Changing the SVG's pixel size
   re-lays out and repaints every node: 11 ms per step at 1.5k, 47 ms at 5k and 211 ms at 20k on
   desktop.
5. **Pan holds up best.** It is native scroll: frame p50 stays at vsync everywhere, with p95
   dropping to ~67 ms at 10k and above on desktop. Main-thread time per step, 1.4–15 ms, is
   probably the scroll handler's `data-view` attribute write and hover hit-testing (not yet traced).
6. **Payloads are not the problem.** At 20k elements the definition is 3.3 MB raw (268 KB gzip)
   and the snapshot is 520 KB (48 KB gzip).

Limits: one machine. The mobile profile is CPU throttling plus DPR 3, not a real phone. GPU-process
raster was not captured (Chrome rasterises in the GPU process), so frame intervals are the only
view of it. The profiling build and tracing add a little overhead.

### Proposed fixes, ranked by gain (as proposed before approval)

1. **Spatial index for the berth nearest-track search** (`map-schema`, shared with the editor).
   Bucket horizontal tracks by x range once per bundle, and keep the current tie-break and
   tolerance exactly, so every berth lands where it does today. Expected mount: 10k from 10.5 s to
   under 1 s, 20k from 46 s to about 1–2 s; mobile proportionally. This is the lowest-risk, highest
   gain change, and it also speeds up the editor.
2. **Viewport culling above a size threshold.** Render only elements whose bounds meet the window
   plus about one screen of margin. Re-cull when a scroll settles, on zoom, and when the margin is
   crossed, with hysteresis so a drag stays native scroll. This targets the dominant per-delta and
   per-zoom browser cost, making it O(visible) rather than O(map). At the default zoom it should
   hold any map near the Carlisle row. When zoomed far out, everything is visible again; a
   level-of-detail step, such as dropping berth text below a readable size, would cover that.
   Medium complexity; needs tests for centring, boundary links, popups and highlights.
3. **Zoom via CSS transform during the gesture.** Scale the drawn SVG with a compositor transform
   while the wheel or pinch is active, then commit the real size, with one relayout and repaint,
   about 150 ms after it stops. Each zoom step becomes compositor-only. Medium complexity.
4. **Per-element subscriptions plus per-frame batching** (`useSyncExternalStore` store fed by the
   socket; deltas applied once per animation frame). A delta re-renders only its own node; labels,
   routes and crossings become memoised nodes; `matchDelayBands` is recomputed once per frame and
   only for changed descriptions. This removes the React share: up to ~24 ms desktop and ~195 ms
   mobile per delta at 20k. On its own it does not touch the larger browser paint cost.
5. **Pan: stop writing `data-view` to the SVG on every scroll event.** Keep the view in a ref and
   publish it to tests another way. This is a small, cheap change, but it should first be
   confirmed with a trace.

Fixes 1, 4 and 5 are independent of each other. Fix 2 is where large maps get most of their gain,
and fix 3 complements it.

### Fixes (owner approved all five, 2026-10-18; implemented)

- [x] **1. Spatial index for the berth nearest-track search.** `horizontalTrackIndex` in
      `map-schema/geometry.ts` buckets horizontal tracks by **y**, not x as first proposed.
      `pointOnPathAtX` clamps to a track's end, so any track at the berth's height is a candidate
      wherever it lies along the line. Candidates are visited in the old order, so ties resolve as
      before. A test checks 400 random berths against the old full search. Used by the public
      renderer, the editor canvas and both signal tools.
- [x] **2. Viewport culling** (`apps/web/src/map/culling.ts`) for maps of 1,000 elements or more.
      Only elements whose estimated drawing meets the view plus a margin are drawn. The margin is
      one window, but at least 1,000 × 600 map units. Element types with unknown bounds are always
      drawn. The region is renewed when the view comes within half a window of its edge, or on a
      large zoom. It grows along a drag rather than moving, up to 1.5 times its normal size, so
      dragging back and forth does not redraw. The renewal render is a React transition, so it never
      holds up a frame. Culling is drawing only: live state, the popup, search centring, boundary
      links and highlights all work from the bundle.
- [x] **3. Zoom via a compositor transform.** While the wheel or pinch moves, the current drawing is
      scaled with a CSS transform, and drawn sharp at its real size `ZOOM_SETTLE_MS` (80 ms) after
      the gesture rests, or straight away when a drag starts. The preview matched the settled
      drawing within 0.5 px in Chrome, at off-centre pointers and in both directions.
  - Follow-up (owner, 2026-10-18: "a zoom leaves the map out of focus for a second or two"). A
    touchpad or smooth wheel keeps sending momentum events for a second or more, so the "rested"
    redraw came only at the very end. Now the map is also drawn sharp during the gesture, every
    `ZOOM_REDRAW_MIN_MS` (200 ms), or every two redraws' time on a device where one takes longer
    (capped at 1 s). Measured on Carlisle with a 90-frame momentum stream: sharp every ~220 ms on
    desktop and every ~1 s on the throttled mobile profile, where a redraw takes ~0.5 s.
- [x] **4. Live updates touch only what changed.** `useLiveMapSocket` applies deltas once per
      animation frame, keeping the latest value per element. It patches its records in place with a
      change log (`recordChanges.ts`) instead of copying them per message; copying a 6,000-berth
      record costs about 10 ms in V8. The hook exposes `revision`, which the delay-band memo depends
      on. `MapRenderer` feeds each element its own cell (`liveCells.ts`, `useSyncExternalStore`), and
      the drawn list is one memoised child, so an update re-renders only the changed elements. Labels
      read the playback position when clicked, so they no longer redraw on every playback tick.
- [x] **5. `data-view` moved from the SVG to the scroll container.**
- [x] **Found while measuring:** the wheel listener effect had no dependency list, so it was
      removed and re-added on every render. Adding a blocking wheel listener makes Chrome recompute
      the scroller's hit-test regions, which repainted the whole map on every live update, even an
      off-screen one. It is now registered once per mount.

Bench changes: `BENCH_NO_PROFILER=1` builds with plain production React, because the profiling
build's per-component timing inflated the earlier numbers. Other additions are deltas aimed only at
on-screen berths, a zoom-settle measurement, a per-case time limit, and `--probe` for one-off
traces and CPU profiles.

### Results after the fixes (main-thread time, plain production React)

Desktop: the old renderer (last commit's code) and the new one were run back to back, 2026-10-18
11:55–12:25. For the new renderer, "1 delta" is a berth step on screen; one off screen costs almost
nothing. "Settle" is the single full redraw once a zoom gesture rests.

| Desktop  | Mount         | 1 delta     | 50 deltas/s: main busy | Zoom step (settle) | Pan step     |
| -------- | ------------- | ----------- | ---------------------- | ------------------ | ------------ |
| Carlisle | 474 → 570 ms  | 13.5 → 8 ms | 55 → 14 %              | 10.5 → 2.7 ms      | 2.0 → 1.5 ms |
| 1.5k     | 410 → 69 ms   | 20 → 8 ms   | 61 → 26 %              | 15 → 4.7 ms        | 3.8 → 1.3 ms |
| 5k       | 2.4 s → 0.2 s | 39 → 16 ms  | 96 → 29 %              | 37 → 6.8 ms        | 4.2 → 1.5 ms |
| 10k      | 8.7 s → 0.4 s | 73 → 16 ms  | 100 → 40 %             | 73 → 11 ms         | 9.8 → 2.2 ms |
| 20k      | 38 s → 0.9 s  | 136 → 25 ms | 100 → 52 %             | 147 → 15 ms        | 8.4 → 2.8 ms |

Mobile profile, old and new back to back, about 13:40. The machine was about 1.5–2 times slower
than in the morning, so compare within this table only.

| Mobile   | Mount       | 1 delta     | 50 deltas/s: main busy | Zoom step (settle)        | Pan step   |
| -------- | ----------- | ----------- | ---------------------- | ------------------------- | ---------- |
| Carlisle | 3.5 → 1.1 s | 163 → 68 ms | 99 → 96 %              | 146 → 31 ms (351 ms once) | 29 → 21 ms |
| 1.5k     | 4.1 → 1.1 s | 216 → 99 ms | 99 → 95 %              | 160 → 31 ms (462 ms once) | 24 → 22 ms |

Earlier mobile runs of the new code at 5k and 10k, before the pan fix below, showed similar
falls: delta 192 → 34 ms and 373 → 47 ms, zoom 211 → 15 ms and 380 → 13 ms, mount 13 s → 1.4 s and
47 s → 2.0 s. The 20k mobile case did not finish (stuck page, given up after 24 min), and the final
code has not been re-measured at 5k and above on mobile.

Pan regression found and fixed: with a one-window margin, a phone's narrow window made a drag
renew the drawn region every few frames. Pan steps at 5k–10k went from ~15 ms to 47–62 ms. The
minimum margin, region growth and transition renewal brought mobile Carlisle back below the old
renderer (above).

Follow-ups:

- Level of detail when zoomed far out, where culling has nothing left to remove.
- On mobile, 50 deltas/s still keeps the main thread busy; most of what is left is Chrome's paint
  of the drawn area.
- Re-measure mobile 5k–20k on a quiet machine.
- The browser's own find (Ctrl+F) no longer finds text that is off screen on a culled map; the app's
  place search is unaffected.

## Milestone 95 — Control boundaries between signal boxes (2026-10-18)

Owner request: a visual way to show where one signal box, panel or workstation hands over to the
next, in keeping with the map's style. It must allow for limits that are asymmetric and not a single
vertical line. The owner chose a chain-dot stepped line with names, and no area tint.

- [x] `controlBoundary` element (`packages/map-schema`), covering both the schema and the drawing:
  - a polyline of 2 or more points
  - optional `leftName` / `rightName`
  - `nameEnds` (`both` / `start` / `end`)
  - `fontSize` (default 11)
  - `MAP_STYLE.controlBoundary`: grey-blue `#a5b4c8`, 1.5 wide, chain-dot dash `10 4 2 4`
  - `--map-control-boundary-color`
- [x] Pure `controlBoundaryGeometry`, which places the names beyond each named end, one either side
      of the line. "Left" is the screen's left for a line drawn top to bottom and stays on the
      same side all along the line, so a stepped line's ends agree. Blank names, a zero-length line
      and duplicated end points are handled.
- [x] Public renderer:
  - the line paints under the rails (`zIndex: -1`)
  - names hide with signal numbers when zoomed out; the line stays
  - Milestone 94 culling knows its bounds, names included
- [x] Editor:
  - **Box limit** tool, placing a 120-unit vertical line drawn top to bottom, with no names, on the
    Scenery layer, or Track if there is none
  - drawn the same as the public map
  - vertex handles; double-click to add or remove steps
  - panel fields for both names, **Swap sides**, which ends show names, and name size
  - module backdrop shows a neighbour's limit as a faint line
- [x] Element-type sweep (the "hardcoded type lists" lesson): every
      `"points" in` / `"x" in` / `element.type ===` site was checked. They are all structural, so
      move, paste, select, bounds, highlight and vertex editing work unchanged.
- [x] Tests: schema (defaults, at least 2 points), geometry (vertical, stepped, horizontal end,
      blank or missing names, zero-length, duplicate end point), renderer (chain-dot, names and
      anchors), culling (bounds include names), editor layer choice, property panel (names, Swap
      sides, ends, clearing a blank name).
- [x] Spec: `docs/MAP_EDITOR_SPEC.md` § `controlBoundary`.

Known limitations:

- Names are single-line.
- There is no hover tooltip on the line.
- Names don't avoid colliding with nearby labels; the author places the ends clear of them.

## Milestone 96 — Publish an assembled map with its modules (2026-10-18, ADR 0019 amendment)

Owner request: publishing an assembled map should deal with its modules that have unpublished
drafts. Previously every module had to be published by hand, in order, before the map. A new map
such as Crewe – Colwich showed nothing until then, and a map with a never-published module
couldn't publish at all (`module_missing`).

- [x] `GET /api/v1/editor/maps/{slug}/module-changes` lists each of the map's modules as
      `changed`, `never_published`, `unchanged` or `missing`, with its draft revision and
      published version (`moduleChanges` and the pure `moduleChangeStatus` in
      `apps/api/src/editor/modules.ts`).
- [x] `POST .../publish` takes `publishModules: [{ slug, expectedRevision }]` for an assembled
      map. In one transaction it:
  - checks each module as if published on its own, with a conflict if its draft has moved on;
  - publishes the modules;
  - assembles the map from the new versions and publishes it;
  - republishes every other map using those modules, once each and behind a savepoint
    (`cascadeInTransaction`), never the map being published.
  - Audits `module.publish` (`withMap`), `map.publish` (`publishedModules`) and `module.cascade`.
- [x] `assembleFromPublished` takes module-document overrides, so the pre-publish check and the
      validation panel use the drafts that will be published.
- [x] `validate` checks an assembled map with its pending module drafts and warns once per module.
- [x] Review panel: lists the pending modules (changed since version N, or never published) and
      offers **Publish these modules with the map** (default) or **Publish the map only**. It warns
      when choosing the map only would leave a never-published module out. After the publish it
      shows the module versions published and the maps republished.
- [x] Tests:
  - unit: `moduleChangeStatus` and `parsePublishModules`;
  - component: `ReviewPanel.test.tsx` covers the default choice and its request body, map only
    with the never-published warning, and no choice when nothing is pending;
  - integration (`mapModules.integration.test.ts`): module-changes; validate warnings; map only
    blocked by a never-published module; a foreign slug gives 400; a stale module revision gives
    409 and publishes nothing; publishing with modules is checked for version numbers, assembly,
    the cascade to another map without double-publishing, `module_versions` and the audit rows;
    the map-only path is checked against the published versions.
- [x] Docs: ADR 0019 amendment, `docs/API_CONTRACT.md`, `docs/MAP_EDITOR_SPEC.md` (Modules and §11).

Known limitations:

- No Playwright test. The repository has no Playwright setup yet, so the dialog is covered by a
  Testing Library component test instead.
- Choosing modules one by one isn't offered. The choice is all pending modules or none, as asked.
- No migration needed.

## Fix — playback popup and delay colours for past days (2026-10-19)

Owner report: in playback the run popup was "matching against today", and delay colours only
worked for recent times.

- [x] Popup (`GET .../current-run?at=`): the TRUST activation behind a match was looked up as the
      latest one since the traffic day began, with no upper bound. A schedule row runs (and is
      activated) every day, so a past instant picked up today's activation — today's trust id,
      movements and delay. Both the stored-link and fresh-resolution branches now take the latest
      activation at or before `at` (`findRunActivation`), the rule `findMapDelaysAt` already used.
      Live requests are unchanged. Integration tests cover both branches.
- [x] Delay colours: not a code regression. Past bands need a stored run link, and the live sweep
      only links occupancies in areas that are on a published map at the time
      (`RUN_LINEAGE_FRESH_RESOLUTION_SCOPE=mapped`). WD/M4/CE (first mapped 2026-10-13), M7/R3
      (2026-10-15) and R4/R2 (2026-10-18) therefore had no links before those dates, so
      crewe-colwich and rugby-colwich playback showed no colours there. `repair-run-links` gains
      `--areas A,B` to backfill just those areas.
- [ ] Backfill on production with `repair-run-links --areas …` for each area's pre-publish window
      (needs this change deployed and owner go-ahead). Any future map that adds TD areas needs the
      same backfill after publishing.

## Fix — the S-Class explorer can no longer take the site down (2026-10-22)

Incident 2026-10-22 ~19:05-19:16 BST: maps failed to load. The admin S-Class explorer was open on
R1 with a 7- and 14-day activity window. It refreshes every 5 s, each refresh recounted every bit's
changes over the whole window (~1.6 M scattered rows for R1, ~10 minutes under load), and refreshes
didn't wait for the last one. About ten copies piled up, saturated the disk, exhausted the API's
connection pool and the API answered 500s until they were cancelled by hand.

- [x] API (`apps/api/src/routes/admin/sClassActivity.ts`): activity is counted per settled UTC day
      (finished more than 15 minutes ago) and each day is kept, so a window is the kept days plus at
      most two partial days at its ends. Requests for the same area and window share one
      computation (reused for 60 s); only one activity query runs at a time across the API, each
      under a 120 s statement timeout; a request waits at most 5 s and otherwise answers with what is
      known and `activityComplete: false` while the rest is counted in the background. A failed day
      is not kept and is retried next time. One settled R1 day measured on production: ~139 k rows,
      0.9 s warm.
- [x] Web: a refresh tick is skipped while the previous request is still running, a newer
      request's answer always wins, and the page says when counts are still being gathered.
- [x] Tests: `sClassActivity.test.ts` (day planning, merging, shared computation, one query at a
      time, kept days reused, answering within the wait, failed days); the explorer page test checks
      the note and that refreshes don't overlap.
- [ ] The other explorer tools (correlated steps, route candidates, correlated bits) also take
      windows up to 14 days, but run only on a click, not on a timer. Left as they are.

No migration needed.

## Fix — berth-pair step search no longer times out on busy berths (2026-10-22)

Owner report: Berth steps for R1 3217 -> 5221 said "took too long" at 90, 30 and 14 days.

- [x] Both berths are busy, so every day counted as active and each cold area-day read ~19k heap
      pages of R1 steps (~150 MB) to find a handful of matches; the first day alone passed the 15 s
      statement timeout. A pair search now matches the to-berth's `berth_occupancy` entries with
      the from-berth's exits on the same TD message, both read on the occupancy index
      `(td_area, berth_code, entered_at)`. Production: 90 days in 50-130 ms, with the same counts
      as the old scan over a week (5222 -> 5220: 580; 3217 -> 5221: 4). Looking each entry up in
      `td_berth_event` instead took 174 s (a probe per partition per entry).
- [x] It can't show a step the projector attached to no occupancy (a projection anomaly) or the
      newest seconds the projector hasn't reached; the single-berth search is unchanged.
- [x] Test fixture `recordObservedBerthEvent` now closes the from-berth's open occupancy, as
      `project-td` does; the pair tests interpose the train into its first berth.
- [ ] Integration tests run on CI (not run locally).

No migration needed.

## Fix — cancelled TRUST runs no longer tie with the real train (2026-10-26)

Owner report: across the maps (Carlisle and Preston checked) many trains had no schedule and no
delay colour. PX/CL link coverage, a steady ~80–85% on Saturday 24 October and on recent Mondays,
fell from ~80% to ~40% through Monday 26 October. Storm cancellations the day before (reason
`XW`) left Sunday's cancelled runs "activated" inside the ADR 0008 `[today, yesterday]` probe.
Most had never moved, so the "already passed" filter could never drop them, and each tied with
Monday's real train at the TRUST-activation tier. The resolver never read `trust_cancellation`.

- [x] `cancellationRulesOutRun` (`packages/domain/src/trust/cancellation.ts`), owner-approved
      rule, decided on the run's latest cancellation row (a reinstatement is a later row):
  - `AT ORIGIN` / `ON CALL` / `OUT OF PLAN`, not reinstated: the run is not the train here;
  - `EN ROUTE`, not reinstated: ruled out if the run resolved to yesterday, or if the
    cancellation point lies strictly before this berth's first calling point;
  - reinstated, or an unknown type: never evidence.
- [x] `findCancelledScheduleIds` (`packages/database/src/runResolution.ts`) applies it to each
      candidate's activation for the day it resolved to (never another day's run of the same
      daily schedule), bounded by `withinTrustRun` and `asOf`. `resolveFreshRunMatch` excludes
      those candidates before any tier, alongside the already-passed set, and for unscoped
      berths too.
- [x] Tests: unit (`cancellation.test.ts`); integration (`currentRun.integration.test.ts`)
      covering CL 2C32 (yesterday cancelled at origin), PX 1Y50 (cancelled on call), CL 1S63
      (reinstated, so it stays ambiguous) and part-cancellations short of and beyond the berth.
- [x] Verified read-only against production data before deploy: every position-scoped ambiguous
      case sampled at 16:00 matched today's train (37–111 ms per resolution).

Known limitations:

- A train cancelled while standing in a berth shows as unmatched, not as the service it is no
  longer running (owner-accepted).
- Berths with no SMART coverage are still `headcode_only` and usually stay ambiguous on a busy
  headcode; they recover their link by step-chain from a matched neighbour, as before.
- No migration needed. Today's links were repaired with `repair-run-links` after deploy.

## Milestone 97 — Estimated delay for held trains (2026-10-26, ADR 0021)

Owner request: a train held at a station or in a plain berth keeps the colour of its last TRUST
report until it moves again, however long it's held. ADR 0021 adds a lower-bound estimate. It's
built in three stages:

- **97a:** admin maintenance jobs and berth allowances;
- **97b:** the estimator, sweep, estimated bands, live push and playback;
- **97c:** a delay line in the popup for everyone, marked "estimated".

### 97a — Area maintenance jobs and berth allowances

- [x] Migration 0053: `maintenance_job`, a queue with at most one running job, and
      `berth_dwell_profile`.
- [x] `berthAllowance` (`packages/domain/src/td/berthAllowance.ts`):
  - outliers longer than Q3 + 1.5 × IQR are dropped;
  - the allowance is the 95th percentile of the rest, at least 1 minute;
  - a berth with under 50 occupancies gets 3 minutes;
  - percentiles interpolate like Postgres `percentile_cont`.
- [x] `packages/database/src/maintenanceJobs.ts`:
  - the queue operations: enqueue, claim, progress (which also reports a cancel request),
    finish, cancel, and requeue-on-start;
  - `calculateBerthDwellProfiles`, which reads one berth at a time through the
    `(td_area, berth_code, entered_at)` index, the same access path as `repair-run-links`.
- [x] The worker's `serve` role runs the queue every 5 s, one job at a time (`apps/worker/src/maintenance/runner.ts`):
  - `berth_allowances` runs one area at a time;
  - `link_backfill` runs `repairRunLinks` in 6-hour slices, oldest first;
  - it checks for a cancel request between steps;
  - a failing job is recorded as failed without stopping the queue;
  - `serve` now returns on SIGTERM, so the container still stops cleanly.
- [x] Admin API `/api/v1/admin/maintenance/{areas,jobs,jobs/:id/cancel}`:
  - validated and audited;
  - allowances can be calculated for any area the projector has seen, so a new map can have them
    before it's published;
  - a backfill needs a mapped area.
- [x] Web: "Area maintenance" admin page (`/admin/maintenance`, linked from the admin hub):
  - area table with allowance status;
  - a form to queue either job;
  - the recent jobs, with progress, result and cancel;
  - it polls while a job is active.
- [x] Tests:
  - unit: `berthAllowance`, `validateQueueJobBody`, `jobSummary`;
  - component: `AdminMaintenancePage`;
  - integration: the queue (claim order, single running job, cancel, requeue and give up);
    `calculateBerthDwellProfiles` (measured, default, skipped, the outlier dropped, re-run
    replaces); the runner (success, cancel between areas, failure keeps the queue moving); the
    API (queue, audit, list, cancel, 409, unknown and unmapped areas).
- [x] Docs: ADR 0021, `docs/API_CONTRACT.md` §4a, `docs/DATA_MODEL.md`.

Known limitations:

- One job at a time across all areas, by design: a long backfill delays an allowance job queued
  after it.
- Allowances are slow on a cold cache. A berth's occupancies are scattered across the table, so
  a cold read is about one disk page per occupancy. The first production run (job 1) timed out:
  CE as one statement took 180 s (37,832 pages at ~5 ms). It now runs one statement per berth
  (~0.8 s each), so an area takes a few minutes the first time and is much faster once cached.
- A redeploy mid-job restarts that job from the beginning. Both kinds are idempotent, so only the
  time is lost.
- Migration 0053 must be applied on production (new tables only, no locks on existing ones).

### 97b — The estimate, live and in playback

- [x] `estimateHeldDelay` (`packages/domain/src/trust/heldDelay.ts`): rules 1–3 and the guards
      of ADR 0021, with every scenario as a test. Also:
  - `parseCifAllowanceMinutes`;
  - `scheduleDayOffset`: garner's `next_day` is set per location from its first time only, so a
    time over six hours before the origin departure is also the next day;
  - `londonWallClockToInstant`: calendar arithmetic, tested on both 2026 clock-change days.
- [x] `nextRunEstimate`: an estimate belongs to the run. It is carried into the next berth until
      TRUST reports again, and ends on a guard or after 30 minutes without being re-produced. A
      change is recorded only when the band moves.
- [x] Migration 0054: `estimated_delay_band_change`.
- [x] `packages/database/src/heldDelays.ts`: the candidate query (same shape as the delay push),
      batched reads of TRUST state, schedule locations, CORPUS, SMART, allowances, feed gaps and
      same-headcode berths, plus reading and recording estimates.
- [x] `HeldDelaySweep` (`apps/worker/src/garner/heldDelaySweep.ts`): runs in `ingest-garner`
      every tick, between the TRUST band projection and the push. Schedules are cached for an
      hour, reference data for 10 minutes. `buildHeldDelayInput` (pure) places the berth in the
      schedule and counts the allowances ahead. Switched by `HELD_DELAY_ESTIMATE_ENABLED`
      (default on).
- [x] `findMapDelaysAt` / `findOpenBerthsForTrustIds` show the estimate in force, so the
      snapshot, `/delays`, playback and the push all agree; rows carry `estimated`. Protocol:
      optional `estimated` on `BerthDelay` and `delay.updated`.
- [x] Production dry run before deploy (read-only, recording off):
  - 97 trains in mapped berths, about 250 ms per tick once caches are warm;
  - the large estimates checked by hand: PX 1S72 arrived 71 late and still standing, so 85 late;
    PX 1Y99 23 late; R1 2K44 23 late;
  - PX 0133 / 1S75 had no TRUST report since activation yet sat in a Preston berth for over an
    hour. Rule 2 was then limited to the origin until a run's first report (scenario 13).
- [x] Tests:
  - unit: estimator (24), input builder (7);
  - integration: the sweep sets, shows, keeps and clears an estimate, with playback before and
    after; a short hold estimates nothing; existing delay-band tests updated for `estimated`.

Known limitations:

- Not rebuildable by replay. Estimates are recorded as the sweep saw them live, so a gap in
  `ingest-garner` is a gap in estimates.
- A Change of Identity's later reports aren't followed: the run's activation TRUST id only.
- A run with an EN ROUTE cancellation in force gets no estimate, even before its cancellation
  point (conservative).
- Nothing in the web app shows `estimated` yet. The popup line is 97c.

### 97c — The popup delay line, for every visitor

- [x] `GET .../current-run` gains `delay` in both the full and the public (anonymous) response
      (owner, 2026-10-26: delay visible to everyone, not just logged-in users). It gives the
      minutes late (signed), the band, `estimated`, the estimate's basis / carried / standing
      since, and the last TRUST report.
- [x] Live, the estimate is worked out at the click (`computeHeldDelayEstimate`, the sweep's own
      input builder, moved into `packages/database/src/heldDelays.ts`), so its minutes are
      current. Otherwise it is the recorded estimate in force (`findEstimateInForce`): carried
      from an earlier berth, or in playback. A live "blocked" drops a recorded estimate the
      sweep hasn't cleared yet. The rules are the pure `popupDelay` (`apps/api/src/lib/popupDelay.ts`).
- [x] Web (`RunPopup.tsx`, `DelayLine`): a "Delay" row with the band swatch, for example
      **Estimated** 32 min late, with a one-line explanation ("Standing since 14:00, longer than
      trains normally take here. Last report: departed Preston 13:58, 5 min late"), or TRUST's
      own "12 min late" / "On time" / "3 min early" with where and when it was reported.
      Times are in Europe/London.
- [x] Tests:
  - unit: `popupDelay` (6), and the input builder's tests moved with it;
  - component: an anonymous estimated line, a full-view TRUST line, and no line;
  - integration (`currentRun.integration.test.ts`): an anonymous TRUST delay, and a carried
    estimate.
- [x] Docs: `docs/API_CONTRACT.md` (`delay` on the current-run response), ADR 0021 status.

Known limitations:

- The live popup and the map colour can briefly disagree at a band boundary. The popup works
  the estimate out at the click; the map changes on the sweep's next 20-second tick.

## Fix — the playback popup showed today's delay, not the delay at the moment replayed (2026-10-26)

Owner report: replaying earlier today, the popup's delay was the train's most recent one. The
map's colours were right (`findMapDelaysAt` reads the band in force at the moment), but the popup
read the run's latest TRUST report with no upper bound at `at`. That fed both the 97c delay line
and the full view's "Latest report".

- [x] `GET .../current-run?at=`: the latest TRUST movement is now the latest **recorded by `at`**
      (`created <= at`), as `resolveFreshRunMatch`'s `asOf` already did.
- [x] Same bound on the popup's other "latest" reads: TRUST changes (`fetchTrustChanges` gains
      `asOf`: identity, origin, part-cancellation and location changes) and the unit allocation
      (reports by `at`).
- [x] Regression test (`currentRun.integration.test.ts`, playback): a report 5 late known at the
      instant and a later one 50 late. Before the fix the popup said 50; now it says 5, with no
      origin change that came later. Live requests are unchanged.

## Change — the delay line's explanation is for admins only (2026-10-26)

Owner request: non-admins should not see the explanation under the delay (for example "Last
report: departed GARSTANG & CATTERALL 18:47, 72 min late").

- [x] `popupDelay(…, { withExplanation })`: for anyone but an admin session, `estimate` and
      `lastReport` are null. The popup then shows just the delay, marked Estimated when it is. Done
      in the API response, so a non-admin never receives it.
- [x] Tests: unit (no explanation); integration (anonymous and editor get none, admin gets the
      last report); component (an estimated line with no explanation).
- Unchanged: a logged-in non-admin's full view still has its existing "Latest report" section
  (Milestone 34), which is separate from the delay line.

### 97d — Backfilling held-train estimates for past days

Owner request: playback before the live sweep began (2026-10-26 18:27) showed no estimates. A
backfill from Friday 23 October 00:00:01 was asked for, tested on one hour first.

- [x] Migration 0055:
  - `maintenance_job.kind` gains `estimate_backfill`;
  - `estimated_delay_band_change.source` is `live` / `backfill` (catalog-only).
- [x] As-of reads (`packages/database/src/heldDelays.ts`), each as known at a moment `at`:
  - `findHeldTrainCandidatesAt`: the occupancy covering `at`, with its run link and the
    activation known by then (the `findMapDelaysAt` query shape);
  - `loadRunTrustStates(…, asOf)`: reports and cancellations received by `at`;
  - `loadOccupiedBerthsForDescriptionsAt`: the berths showing each headcode at `at`.
- [x] `HeldDelaySweep.replayStep` / `closeReplay`: the same decision as a live tick, with each
      run's estimate carried in memory. A run that leaves every mapped berth ends after the
      30-minute carry limit, and every estimate still in force ends at the window's end
      (`backfill_end`). Rows are `source = 'backfill'`.
- [x] The `estimate_backfill` job (`runEstimateBackfillJob`):
  - one-minute steps over the window, for the job's areas' berths on today's published maps;
  - progress and a cancel check every replayed hour;
  - refuses a window with live rows, and replaces its own earlier backfill rows there.
- [x] API: kind `estimate_backfill`, at most 7 days, mapped areas only. Admin page: "Backfill
      held-train estimates".
- [x] Tests:
  - unit: validation;
  - integration: a replayed hold uses only what was known at each minute (a later TRUST report
    doesn't end it early), is recorded as backfill rows, ends at the window's end, and is shown
    by playback.

Known limitations:

- It uses today's map bindings and berth allowances, not those in force at the time.
- It uses run links as they stand now, including any made after the moment replayed (the live
  sweep links within seconds, so the difference is small).

## Fix — held-train estimates measured against the wrong visit to a repeated location (2026-10-26)

Owner report (PX, 3S58 / H49507, a Wigan–Preston–Ormskirk–Preston–Colne circuit): it showed about
120 late waiting in the Preston platform, then 10 on departure, then 137 again leaving Preston.
The schedule calls at Preston twice and passes Farington Curve Jn four times. `buildHeldDelayInput`
matched the last TRUST report to the **first** visit at its STANOX, so later visits were measured
against earlier booked times: the platform wait against 18:33 instead of 20:45, and the Farington
pass after leaving Preston against 18:40 instead of 20:51½.

- [x] The report is matched to the visit whose booked time it carries: TRUST's `planned_timestamp`
      (now loaded with the latest report), or actual time less lateness when that's missing.
- [x] Defence in depth: a held train's lateness grows at most a minute a minute, so the berth's
      visit can never be booked before the event TRUST last reported (1 minute's tolerance). Any
      earlier visit is ignored, whatever the report matched.
- [x] Regression tests from 3S58's real schedule: Farington on the way back (76 before, 13 now),
      the Preston platform wait (about 127 before, not late now), with and without TRUST's
      planned time, and the "never earlier than the report" bound on its own. They fail on the old
      code.
- Live estimates already recorded between 18:27 and the fix stay as they were (a backfill never
  rewrites live rows). The Friday–Monday backfill was re-run with the fix.

## Fix — held-train estimates ignored booked waits at places TRUST doesn't report (2026-10-31, ADR 0021 amendment)

Owner report (PX, 5C48): booked to wait 74½ minutes at Carnforth South Jn, it waited in loop berth
0278 and showed 60 late (red) when it was 1 late. The junction has a STANOX but no SMART steps,
so TRUST never reports there, and rule 3 didn't count the booked wait. The same happens nightly to
704N81CW at R2 1038 (Northampton North Jn) and at Wembley Euro Freight (WC 0159/0161/0163).

- [x] The next reporting point is the next STANOX with SMART berth steps (`loadReportingStanoxes`;
      cached per STANOX in the sweep), falling back to any STANOX when SMART knows none of the
      schedule's places.
- [x] Rule 3 takes off booked waits still ahead (`bookedWaitAheadMinutes`): arrival to departure
      before the next reporting point (and at the last reported location after an arrival report),
      each capped at its booked departure less the start of the hold. Waits across midnight use
      the ADR 0008 calendar arithmetic.
- [x] Live sweep, popup (`computeHeldDelayEstimate`) and the 97d backfill share the builder, so
      all three change together.
- [x] Tests: the domain rule; the builder's stretch end, cap, fallback and midnight; 5C48's real
      schedule (60 late before, none now; 4 late at 06:53; nothing credited once past the wait).
- [x] Production replay of 26–31 October (ADR 0021 amendment): 206 of 927 estimates changed, none
      higher; estimates more than 15 minutes above the next TRUST report 64 → 33.
- No migration. Live estimates already recorded stay as they were; a 97d backfill can redo past
  days if wanted.
- [x] 31 Oct 00:00–23:19:41 (to the deploy) redone with the new rule: 5,105 live rows backed up to
      `estimated_delay_band_change_bak_20261031` and replaced by maintenance job 6.

## Fix — held-train estimates a day out for trains linked before midnight (2026-10-31, ADR 0021 amendment)

Owner follow-up: 27 trains in five days showed about a day late (1,380–1,440 minutes). Each stood
in its berth before midnight for a departure after it, so the resolver (today + yesterday only,
ADR 0008) linked it to the earlier day's run, and the estimate used that run's traffic day.

- [x] `trafficDayFromTrustId` (domain): the TRUST ID's day of the month, placed on the
      activation's London date, the next day or the day before.
- [x] `buildHeldDelayInput` uses it for every booked time, falling back to the run's traffic day.
- [x] Tests: the helper (month end, BST, deduced after midnight, no day); 092N08 and 305N64 from
      production (1381 and 1434 before, none now; a real late start still shows).
- [x] Production replay: all 29 such estimates of 26–31 October go.
- [x] The link itself is corrected too: see "Fix — run links a day out" below.

## Fix — run links a day out (2026-11-01, ADR 0008 amendment)

A train set up in its berth before midnight for a departure after it was linked to the earlier
day's run, and the link stayed. Now `run-lineage` corrects it once the later day's activation
exists. Owner condition: documented, with exact undo steps.

- [x] `findDayMismatchedOpenLinks` (database/runLinkDayCorrection.ts): open occupancies in the
      given areas whose run is paired with an activation naming another day in its TRUST ID.
      Production dry run: 808 ms over all 22 mapped areas.
- [x] `sweepDayMismatchedLinks` (worker/runLineage/dayCorrection.ts), every 30 s in
      `run-lineage-daemon`: re-resolves with the unchanged resolver; `decideDayCorrection` moves
      only to the same schedule on the activation's day; one-minute retry cooldown per occupancy.
- [x] `repointLinkToRunDay`: repoints that one link (reusing the live run of that identity, or
      creating it), never supersedes the old run, records a `run_link_day_correction` row, and
      does nothing if the link changed meanwhile.
- [x] Migration 0064 (`run_link_day_correction`, new table only), hand-applied on production
      before deploy. Flag `RUN_LINK_DAY_CORRECTION_ENABLED` (default true; compose passes it).
- [x] Tests: the decision (092N08 moves; 305N64 waits until the resolver gives its day; other
      schedule, ambiguous, unmatched, no day and same day never move); integration: yesterday's
      link moves to today's run with an audit row, the old run isn't superseded, a correctly
      linked train is untouched, a second sweep does nothing.
- Superseded 2026-11-01 before it moved any link: see "Fix — a finished run is not the current
  train" below, which removes this sweep. The undo steps below apply only to the code as it was.

Watch: `docker logs railway-live-map-run-lineage-1 | grep run_link_day_corrected` (one JSON line
per move: berth, headcode, TRUST ID, from/to run and day).

**Undo**, in this order, if the corrections turn out to be wrong:

1. Stop new moves: set `RUN_LINK_DAY_CORRECTION_ENABLED=false` in the Portainer stack's
   environment and update the stack (no code change needed; `run-lineage` logs
   `day correction disabled` on start).
2. Restore every link it moved, from its audit rows (only links still pointing at the run the
   correction chose are touched):

   ```sql
   update berth_occupancy_run_link l
      set train_run_id = c.old_train_run_id, updated_at = now()
     from run_link_day_correction c
    where l.berth_occupancy_id = c.berth_occupancy_id
      and l.occupancy_entered_at = c.occupancy_entered_at
      and l.train_run_id = c.new_train_run_id;
   ```

   Occupancies the train stepped into afterwards inherited the new run by step chain. Re-link
   them for the window concerned with `repair-run-links --correct --areas <areas> --from <first corrected_at>
--to <now>` (or the admin "link backfill" job with "correct" ticked). Runs the correction
   created (`new_run_created`) can be left: with no links they show nowhere.

3. Revert the code: `git revert` the commit that added this amendment (it also reverts the
   estimator's TRUST-ID day, ADR 0021 second amendment).
4. Only after the revert is deployed: `drop table run_link_day_correction;` and
   `delete from schema_migrations where name = '0064_run_link_day_correction.sql';`.

## Fix — a finished run is not the current train (2026-11-01, ADR 0008 amendment)

Owner report: Carlisle's stabled 2C38 and 1J70, interposed for Sunday morning, showed Saturday's
finished runs. "Activated" beat "not yet activated" even when the activated run had finished,
because the finished-run check needed two activated schedules. Owner direction: fix the cause and
keep it simple — this replaces the day-correction sweep added hours earlier.

- [x] `resolveFreshRunMatch`: the finished-run check runs whenever any candidate is activated,
      judging each by its own resolved day's activation.
- [x] `findAlreadyPassedScheduleIds` also returns `finishedHere`; when no candidate is left, a run
      that finished at this berth's location is the answer.
- [x] `sweepFreshResolution` takes a lookback; `run-lineage-daemon` keeps the every-tick 15-minute
      pass and adds a once-a-minute 12-hour pass (standing trains retried every 10 minutes,
      newest first).
- [x] Removed: `dayCorrection.ts`, `runLinkDayCorrection.ts`, their tests, the daemon hook,
      `RUN_LINK_DAY_CORRECTION_ENABLED` (config and compose). Table 0064 left in place, unused.
- [x] Tests (integration, `finishedRuns.integration.test.ts`): today's not-yet-activated run beats
      yesterday's finished one (Carlisle 2C38); a run that finished elsewhere leaves the train
      unmatched; a run that finished here is kept when nothing else fits; today's run still beats
      it. Three fail on the old resolver; run against a throwaway database, with
      `freshResolution.integration.test.ts`.
- [x] Production replay (239 standing trains): 19 changed, all checked (ADR 0008 amendment).
- [x] One-off on production after deploy (01:50): open links made before it still named a
      finished run. The 18 where the deployed resolver gives another schedule on another day were
      repointed (that link only, no run superseded), e.g. CL 0302 2C38 G85529 → G85528 and CL 0305
      1J70 C31808 → C31810. Each is a row in `berth_occupancy_run_link_bak_20261101`. Left alone:
      20 now ambiguous and 13 now unmatched (links made when those trains arrived on Saturday
      runs), and 3 to another schedule on the same day (including 5S26). Undo: see below.

- [ ] Morning check: Sunday's early trains at Carlisle match Sunday's runs before and after their
      activations; no day-out estimates appear.

To undo just the one-off repoint of 18 links (01:50, 1 November):

```sql
update berth_occupancy_run_link l
   set train_run_id = b.old_train_run_id, updated_at = now()
  from berth_occupancy_run_link_bak_20261101 b
 where l.berth_occupancy_id = b.berth_occupancy_id
   and l.occupancy_entered_at = b.occupancy_entered_at
   and l.train_run_id = b.new_train_run_id;
```

**Undo**, if the new matching turns out worse:

1. Revert the code: `git revert <this commit>` and push (CI deploys it). That restores the old
   resolver rule, the 15-minute-only fresh resolution and the day-correction sweep with its flag
   (`RUN_LINK_DAY_CORRECTION_ENABLED`, default on). Nothing in the database needs restoring
   first: links this change made are ordinary `resolved` links, and the next resolution under
   the old code treats them as it always did.
2. To re-link a window under the old rule, run `repair-run-links --correct --areas <areas>
--from <start> --to <end>` (or the admin "link backfill" job with "correct" ticked).
3. The `run_link_day_correction` table (migration 0064) is left in place, unused. It held no rows
   when the sweep was removed. Drop it only with the owner's approval:
   `drop table run_link_day_correction;` and
   `delete from schema_migrations where name = '0064_run_link_day_correction.sql';` — and not if
   the revert in step 1 is deployed, since the restored sweep writes to it.

## Milestone 98 — Shareable map links: view in the address (2026-10-27)

Owner request ("like traksy"): as the map is moved, the address bar should follow, so copying it
takes someone to the same place, zoom and playback moment. The `?boundary=` a boundary link
arrived with should not stay in the address once the visitor has moved on.

- [x] The public map writes its view to the address with `replaceState` (no history entries),
      on the same 400 ms debounce as the remembered per-map view: `x`/`y` the map point in the
      middle of the window (whole map units), `z` the zoom as a percentage of the default
      magnification (`z=100` is how a first visit opens).
- [x] Zoom is a magnification, not an area: a link opened on a phone shows the same place at the
      same readable size, a smaller area around it, rather than a desktop-sized area squeezed
      onto a small screen. The renderer still clamps it to what the map and window allow.
- [x] Arrival parameters `boundary` and `center` are dropped once the map writes its view.
- [x] Starting view order: address view, then `center`/`boundary` element, then the remembered
      view, then the default. The address view first also keeps the position when switching
      between live and playback (which remounts the renderer); before, that jumped back to the
      arrival boundary.
- [x] Playback (`at`, `speed`, `play`) was already in the address (2026-09-30) and is untouched;
      both writers only touch their own parameters. A live link carries no time, so it opens live.
- [x] A write still pending when a boundary link moves to another map is discarded, never written
      into the new map's address.
- [x] Opt-in renderer prop `syncViewWithUrl`; only the public map sets it.
- [x] Tests: parsing (defaults, broken values), round trip, starting from the address ahead of a
      boundary and a remembered view, boundary dropped after a pan with playback kept and no
      history entries, no cross-map write, address untouched without the prop.

Known limitations:

- A pan made in the 400 ms before clicking a boundary link isn't in the history entry that Back
  returns to; Back lands where the address last settled.
- Toggles (empty berths, delay colours) are per-viewer preferences and are not in the link.

## Milestone 99 — User types and a permission matrix (2026-10-28, ADR 0022)

Owner request: replace the fixed `editor`/`admin` roles (Milestone 29) with admin-editable user
types, each with a permission matrix, and let access codes (Milestone 84) give a user type or a
custom permission set, optionally limited to chosen maps. Design approved 2026-10-28 with these
decisions: map management is Admin only; access codes and the audit log are Admin only but each on
its own permission; a code may give editor permissions (the form warns) but never admin ones; the
site access mode becomes the public type's permissions; each train popup row is its own permission.

- [x] Permission registry in code (`packages/database/src/permissions.ts`, 34 permissions in six
      categories: viewing, map, train popup, editor, tools, admin) mirrored by a `permission`
      table every grant references; the API refuses to start if they disagree.
- [x] Migration 0056: `permission`, `user_type`, `user_type_permission`, `app_user.user_type_id`,
      `access_code.grant_kind` / `user_type_id` / `map_limit`, `access_code_permission`. Seeds the
      six types (No user (public), Basic User, Enhanced User, Editor, Enhanced Editor, Admin) and
      maps every user and code without loss: admin → Admin, editor → Enhanced Editor; `site` codes
      → Basic User, `all_maps` → Enhanced User, `maps` → Basic User limited to its maps; the public
      type gets Basic User's permissions only if the site was `open`. Database rules: Admin holds
      everything (`grants_all`); no user has the public type; no code carries an admin permission
      or gives the public/Admin type or a type with admin permissions.
- [x] Server-side checks replace every role check: `requirePermission` per scope in `server.ts`,
      `needs(...)` per route, one table for the editor's write routes
      (`apps/api/src/lib/editorPermissions.ts`), map visibility from `maps.view_public` /
      `maps.view_all`, `site.view` instead of the site mode, and per-viewer responses: no
      `/events` or past `?at=` without `map.playback`, no delay bands (REST or WebSocket) without
      `map.delay_colours`, signal numbers stripped from definitions without `map.signal_numbers`,
      feed-gap details by `map.feed_gap_details`, and the train popup's fields by `popup.*`.
- [x] Permissions are read from Postgres per request (cached a few seconds, cleared on any change),
      not the Redis session: a change applies on the next request; a deactivated user's session
      stops working at once.
- [x] Guards: nobody can give a user, type or code a permission they don't hold; the last active
      user holding `admin.users` + `admin.user_types` cannot be deactivated, deleted or moved, and
      the matrix cannot be changed to leave nobody holding them; Admin can't be changed; types in
      use can't be deleted.
- [x] API: `GET/POST/PATCH/DELETE /api/v1/admin/user-types`; users take `userTypeId`; codes take
      `grantKind` / `userTypeId` / `permissions` / `mapLimit`; `/auth/me` and `/access/status`
      return `permissions`. Changes made through a code are recorded as `code:<label>`.
- [x] Web: Admin › User types (the matrix, with save/undo, create/rename/delete), user type
      selects on Admin › Users, the access-code form (type or chosen permissions, map limit, a
      warning triangle when editor permissions are given), and every gate (admin pages, Admin hub
      and Berths hub cards, editor publish and make-module, map playback / delay colours / signal
      numbers / S-Class panel) driven by permissions. The popup renders whichever rows arrive.
- [x] Worker `manage-users`: `--type <name>` (and `set-type`); `--role admin|editor` still works.
- [x] Tests: registry vs migration, seeded matrix, guards and triggers (database integration),
      viewer/visibility/guard units, user-type and code end-to-end (`userTypes.integration.test.ts`),
      the existing auth/access/visibility/popup suites ported, web matrix and code form tests.

Production: migration 0056 hand-applied (after checking `schema_migrations`), then deployed.

Known limitations / follow-ups:

- `app_user.role`, `access_code.scope` and the `site_access_mode` setting are still written but
  unread, for rollback; drop them in a later migration once the owner approves.
- The Site settings "Open" switch only adds `site.view` and `maps.view_public` to the public type;
  anything else guests should have (playback, delay colours, popup rows) is ticked in the matrix.
- The editor UI does not yet switch to read-only for a type with `editor.view` but not
  `maps.edit`; the API refuses its saves (`403`) and autosave reports the failure.
- Groups still add restricted maps on top of a type, as before; they are not part of the matrix.

## Fix — stale S-Class refresh chunks no longer undo newer updates (2026-10-28)

While decoding Euston route bits, WY showed "refresh glitches": impossible co-set routes and bits
that seemed stuck. Those were an analysis artefact. Source times are whole seconds and the CSV
export carried no ingestion sequence, so a sub-second set-then-clear pulse sorted as
clear-then-set; production's `td_s_bit_transition` was right. The search did turn up a real
defect elsewhere. An SG/SH refresh is one snapshot streamed in address order over 5–35 s
(G1 is the longest). An SF that lands during the sweep, or about a second before it, is newer
than its byte's later chunk, yet the fold applied every chunk. Example, Q1 on 2026-10-27,
sweep 13:15:18–13:15:23: SFs for bytes 55, 4A, 58 and 69 were each undone by their chunk for
6–104 s. Five days sampled 29 Sep – 23 Oct had 350–740 such reverts a day across 68–86 areas,
about 1,500–2,500 bit-minutes of wrong state a day, the longest 111 min. They reached the live
map, `td_s_current_state` and `td_s_bit_transition`.

- [x] `trackRefreshSweep` / `isStaleRefreshByte` (`packages/domain/src/td/sClass.ts`). A sweep
      opens at the SG for byte `00` (or at any chunk while none is open) and closes at the SH.
      A chunk byte is skipped when it disagrees with an SF stated at or after the sweep start,
      less `S_REFRESH_SNAPSHOT_LEAD_MS` (1 s). A refresh that disagrees with an older SF is still
      applied and counted as a mismatch (a missed SF).
- [x] `foldSClassEvents` takes and returns open sweeps and counts `staleRefreshBytes`;
      `td_s_event` keeps the raw chunk untouched.
- [x] `project-td`: prior byte state now carries `source_kind` / `event_at`. `loadOpenSweeps`
      finds a sweep that began in an earlier batch with one bounded `(td_area, event_at)` seek,
      checked with EXPLAIN ANALYZE on production (~150 rows per area). The summary gains
      `sStaleRefreshBytes`.
- [x] `projector-td-live`: `buildSignalDeltas` applies the same rule over in-process state, so
      a stale chunk is never published.
- [x] `backfill-s-class-bits` carries byte state and open sweeps across slices.
- [x] Tests: domain unit tests, including a fixture of the real Q1 frames
      (`fixtures/td/q1-stale-refresh-2026-10-27.json`); a live-delta unit test; and a projector
      integration test across two runs. Three existing tests placed a "correcting" refresh
      within a second of an SF; their refresh now comes 5–10 s later.

Known limitations:

- Playback (`signalEvents.ts`, `fetchSByteFactsAt`) still reads raw `td_s_event` chunks, so a
  replayed stale chunk still shows. A fix needs the skipped bytes recorded per event (a
  migration); follow-up.
- History before deploy is unchanged. A `project-td` S-Class rebuild would regenerate it, but
  only for the data still retained.
- After a `projector-td-live` restart, the first sweep is unguarded for bytes last updated
  before the restart.
- No migration needed.

## Milestone 100 — Light mode (2026-10-29)

Owner request: let users and access-code holders switch between the current dark look and a light
one, as a permission on the matrix, without adding to the map toolbar, and remembered. Owner
decision: the map goes light too, and white set-route lines stay white with a fine dark edge.

- [x] Permission `site.light_mode` (registry + migration 0057), granted to every non-built-in
      user type (everyone but the public type; Admin holds it anyway). Purely presentational: no
      API data depends on it.
- [x] A sun/moon switch in the header (every page), shown only with the permission; the choice is
      remembered in the browser (`rlm.theme`) and painted before the first render. Without the
      permission the site is always dark, whatever was remembered.
- [x] Light palette as a second set of the existing CSS tokens (`:root[data-theme="light"]`). The
      map's structural colours (background, track, berths, labels, signal posts and numbers,
      scenery, route line and dash, TRTS) became `MAP_CSS_TOKENS` / `mapColour()`; their dark
      values are unchanged. Signal, crossing and delay colours stay fixed on both backgrounds
      (rules 9 and 10 unaffected). Marks drawn in white — set-route lines, signal heads, a lit
      TRTS — get a fine dark edge (`--map-mark-outline`), transparent in dark mode.
- [x] Tests: the switch (with and without the permission, remembered), registry vs migrations,
      renderer colours as tokens.

Also 2026-10-29: on a phone the map checkboxes are one group on their own row, so a long map name
(MROC Blackpool Workstation) no longer pushes one onto a row of its own; the name shortens with an
ellipsis if it must.

Known limitations:

- Per browser, not per account.
- The editor's canvas (Konva) stays dark; the editor's panels follow the theme.

Also 2026-10-30 (owner): vacant berths in light mode are a light grey (`#e3e8ee`, edge `#c6ced7`)
rather than white, so they read as boxes on the near-white map.

## Sticky run popup (2026-10-30)

Owner request: the popup opened by clicking a train stays open when the train steps, and updates.
Feedback had named the popup the weakest part of the GUI; this is the first part of reworking it.

- [x] The popup follows its train (`map/followTrain.ts`): when the clicked berth no longer shows
      the headcode, it moves to the berth that does — only when exactly one berth on the map shows
      it, the same rule the delay colours carry a band forward by (rule 5: never a guess between
      two). With none (off the map, an unmapped gap) or more than one, it keeps the last detail,
      says why, stops polling, and picks the train up again once exactly one berth shows it.
- [x] A step changes the popup in place: the previous berth's detail stays up while the new berth
      is fetched, and a poll that 404s after a step no longer closes it. A popup that 404s when
      first opened still closes quietly, as before.
- [x] Playback: the popup asks about each new berth at the playback instant of the step.
- [x] Phone: the popup's height is capped by the map frame, not the screen (`80vh` overflowed the
      frame, so the last lines of the schedule were cut off).
- [x] Tests: `followTrain`, the popup across a step / lost / playback, the renderer moving it.

Known limitations:

- Following is by headcode within one map; a train re-described to a new headcode is "lost".
- The followed berth is not highlighted, and the map does not pan to keep it in view.

## Popup redesign and light-mode colour audit (2026-10-30)

Owner request (feedback: the popup was the weakest part of the GUI), proposals approved the same
day. Owner decision: the new popup is its own permission, so it can be rolled out per user type.

- [x] Permission `popup.new_layout` (registry + migration 0058), granted to no user type (Admin
      holds every permission). Without it the original popup is unchanged (`ClassicTrainCard`),
      sticky-following and the phone height fix included.
- [x] New layout: a slim top bar (berth, "Following", close); the train as the heading — headcode
      chip in its map colour, origin → destination, operator by name (ATOC code in the details),
      the units as chips (only with `popup.formation`, which the API already enforces); the delay
      as a pill in its band colour with its explanation, Milestone 97's held-train estimate
      included and marked "Estimated".
- [x] Journey timeline replacing the six-column table: stop, platform, booked time and actual
      time; stops behind the train fold to the last one called at, passing points fold behind a
      toggle, and the train's position ("Now: berth") sits after the last reported stop. Stops
      still to come show an expected time, booked plus the current (or estimated) delay, in
      italics and labelled as an assumption.
- [x] API: `effective.locations[].running` — each stop's TRUST arrival/departure for the run
      (`lib/runningTimes.ts`), only for viewers with `popup.new_layout`, `popup.calling_points`
      and `popup.delay`. Query checked on production with real parameters: index scans, < 1 ms.
- [x] Train details: schedule, match, TRUST, latest raw report, revisions, units' vehicles,
      candidates and garner's note in one folded section, each row still per its own permission;
      open by default for an unidentified train.
- [x] Phone: a bottom sheet showing the header and status, expanding with its handle.
- [x] Light mode (owner-approved audit): station names near-black instead of blue; signal green
      `#1f883d` (was 2.4:1 on the map, now 4.2:1); platform orange `#f0960a` with a fine edge;
      delay-berth edges darker than their fill rather than lighter. New tokens in
      `MAP_CSS_TOKENS`; dark mode unchanged. Signal meanings unchanged (rule 9).
- [x] Tests: `runningTimes`, the layout permission, the timeline (actual / expected / folding /
      booked-only), the estimate in the new layout.

Known limitations:

- `running` has no integration test against a database yet (unit-tested matcher; query checked on
  production).

### Popup header tidy and berth codes (2026-10-30, owner feedback after the first deploy)

Owner: the top of the new popup looked "hodge podge", and basic users are not to see raw berth or
TD codes anywhere in it. Owner chose layout "A" of three options, and "near a station, else
between stops, passing points included" for the position line.

- [x] Header as a departure board: headcode beside the destination in large type, "from" the
      origin under it; one row of status pill, operator and unit chips; then the last report as a
      short sentence ("Departed Newton 17:01" — the lateness is the pill's).
- [x] Place names in normal capitalisation throughout the new layout (`placeCase`: CORPUS is all
      capitals; words without a vowel stay abbreviations, e.g. TMD).
- [x] The train's position in the journey names places only (`trainPosition`): "Near X" when a
      station or labelled place drawn within 400 map units of its berth is on its schedule (by
      TIPLOC — every station and 283 labels on the live maps carry one), else "Between A and B"
      from the last TRUST report and the next point of the schedule, passing points included.
- [x] Permission `popup.berth_codes` (registry + migration 0059), granted to no user type (Admin
      holds it). Without it the API leaves out `tdArea`, `berth` and `occupancyEnteredAt`, and
      neither layout names a berth: the top bar is just "Following" and close (the original layout
      titles itself with the headcode), combined-berth headings and "Entered" go, and the "lost"
      notes no longer mention berths.
- [x] Tests: `placeCase`, `trainPosition`, `nearbyPlaceTiplocs`, the header, both layouts without
      berth codes.
- Expected times assume the delay holds; no recovery or pathing allowance is modelled.
- The editor canvas still uses the dark signal green and platform colours.

## BetterMap: compact site and map chrome (2026-10-30)

Owner: on a phone half the screen was buttons and panels. Owner chose phone and desktop, a short
name on phones, and the notice as a line on the map; then "BetterMap" everywhere, the map line
behind a permission (shown to the most basic viewers only), plain grey text bottom-left, and an
options sheet like the mockup, closed with an X (no Done button, no drag handle).

- [x] The site is called BetterMap (header, page title).
- [x] Header in one slim row: on a phone the links fold into a menu (closes on navigation or a tap
      outside) that also carries the full notice; the theme switch stays in the bar.
- [x] Map toolbar in one row: the map's name, a Live / Playback switch (Live is the way back from
      playback; Playback is the amber "historical" indicator), and on a phone an options button.
      On a wider screen the checkboxes and S-Class sit in the row; on a phone they, and the
      delay key, are in a sheet from the bottom (an X or a tap outside closes it).
- [x] The delay key is a "Key" chip on the map (bottom right) while delay colours are on.
- [x] Playback is one compact bar — play/pause, the London clock, speed, a calendar button that
      opens "Go to", and the step buttons — under the map on a phone, above it on a computer.
- [x] The footer is gone from map pages. The map carries "For information only, not for safety
      critical use." as grey text bottom-left for viewers without the new `map.hide_notice`
      permission (migration 0060: granted to every type except the public one and the Basic
      User types; Admin holds it). The full notice stays in the footer of every other page and
      in the phone menu (CLAUDE.md rule 16).
- [x] Tests: the menu, the notice permission, the Key chip, the options sheet, the playback bar.

Also 2026-10-30 (owner: the test suite had got slow): the web tests run as two
projects (`apps/web/vitest.logic.config.ts`, `apps/web/vitest.dom.config.ts`, listed by the root
`vitest.config.ts`, which CI uses; nested projects are ignored there) — `logic` (the `.ts` tests, plain Node, no jsdom: 16 files, ~14 s) and `dom` (the `.tsx`
tests plus `useRoute.test.ts`, jsdom). The `dom` project's timeout is 20 s, so the heavy rendering
tests (the editor's Konva smoke test, large maps) no longer fail on a busy machine. No tests were
removed.

Known limitations:

- On a computer a viewer with `map.hide_notice` sees no notice on a map page (the phone menu and
  every other page's footer still carry it).

## Data outages page and Admin pill (2026-10-30)

Owner: investigate recent data outages; and "something in admin tools to see data outages with
some sort of notification pill with number of outages that disappears when viewed".

Investigation, last 7 days (`feed_gap`, `feed_connection_session`, `feed_frame` receive gaps over
45 s, cross-checked against openrail-eps's independent `stompy.rates`):

- 29 Oct 11:08:28–11:20:48 UTC (12 min 20 s): Network Rail sent nothing. openrail-eps got no TD
  or TRUST frames either (11:10–11:20). Recorded as `feed_gap` 12, `unrecoverable`; nothing to
  recover from anywhere.
- 30 Oct 07:17:12–07:18:12 UTC (~1 min): Network Rail dropped every client (openrail-eps
  disconnected at the same second and was out 121 s). The durable subscription did not redeliver:
  07:17 has 1,615 TD events against ~7,200 a minute. Below the 5-minute gap tolerance, so
  **no `feed_gap` row and no banner**.
- 26 Oct 17:16, 21:10 and 29 Oct 14:32, 19:17 (~50 s each): RLM-only reconnects (openrail-eps
  unaffected). The durable subscription redelivered everything (those minutes have normal counts,
  with 2–3.5k late arrivals). No loss.

- [x] `/admin/outages` ("Data outages" on the Admin hub, `map.feed_gap_details`): every recorded
      gap with London times, length, whether its data arrived late or was never sent, and the
      note; a live line saying whether TD is receiving now or has been silent past the tolerance.
- [x] A red pill on the header's Admin link (a dot on the phone menu button) and on the hub card:
      gaps recorded since this user last opened the page, plus one while TD is silent now.
      Opening the page marks what it shows as seen (`feed_gap_seen`, migration 0061) and clears
      the pill at once; newly seen rows are marked "New" for that visit. Polled once a minute.
- [x] Tests: API unit (days, live status) and integration (list, unseen, seen marker never moves
      back or past the newest gap); page (rows, New, seen POST, live outage line).

Follow-up, same day (owner: "record them but don't show them on maps"; "30s for amber", 5 min
red):

- [x] `project-td` records TD receive silences from 30 s up to 5 minutes as
      `td_short_receive_silence` (migration 0062: its own one-row-per-silence unique index).
      Nights never go more than ~4 s between TD frames (production, 28 Oct), so 30 s is never
      normal. `feedSilences` still counts only 5-minute-plus gaps; `shortFeedSilences` the rest.
- [x] Short gaps never reach the maps: map/playback `quality` (`feedGapWarnings`), run-lineage
      `duringFeedGap` and held-train `loadOpenTdFeedGaps` skip that reason; signal trust already
      read only `td_receive_silence`.
- [x] Classified by volume, not "any late row": the burst ending 30 Oct 07:17 carried ~12 s of
      in-gap event times though the rest never came. Delivered late only if the late rows cover
      half the previous minute's rate over the gap (`shortSilenceDelivered`).
- [x] Amber/red: rows carry `severity`; the live line is amber past 30 s, red past 5 minutes; the
      pill is red if anything it counts is red, else amber.
- [x] Tests: domain (reason split, volume rule from the 30 Oct numbers), API (severity, pill
      colour), web (badges, short-drop label, live colour), worker integration (a lost and a
      redelivered 60 s drop).

Known limitations:

- Short drops before this change are not backfilled (the projector only sees new rows). RLM's own
  ~50 s reconnects now show as amber even when the data was fully redelivered ("Recovered").
- Only TD is watched. A TRUST/garner outage is not recorded unless TD stops too.
- Access-code viewers with `map.feed_gap_details` see the page but no pill (nothing to remember
  "seen" against).

Later 2026-10-30 (owner tweaks):

- The map options are a panel opened by the options button on a computer too (dropping from the
  button; a sheet from the bottom on a phone), not inline in the toolbar.
- "Phone" layout (header menu, toolbar, options sheet, playback bar, bottom-sheet popup) also
  applies to a phone in landscape: `(max-width: 600px), (pointer: coarse) and (max-height: 520px)`.
- The phone menu is a navigation drawer from the right: the site's name and an X, the pages one
  per row, and at the foot the access code's expiry with "Forget code", and Log out. The notice
  line is no longer in the menu (owner: it is elsewhere).
- With a train's popup open on a phone, the map's notice and Key chip move to the top of the map;
  with the popup opened to full height they are hidden.
- The popup's handle opens it to the frame's full height, not just as far as its content.

## TD ingest: ordered sequences, concurrent storage, lag alarm (2026-10-31)

30 Oct: concurrent chunk handling in `ingest-td` let frames take ingestion sequences out of arrival
order, so a step into a berth could be projected after the same train's step out of it (WA B016
1S95 stuck after the 20:36 redeploy; ~25–45 reversed pairs an hour, most cleared by the next
train). The first fix (c1d46b0) stored one chunk at a time. That capped ingest near 300
frames/min against ~170 arriving; when storage slowed to ~400 ms a frame on 31 Oct 06:37, ingest
fell behind until Network Rail's broker discarded messages older than ~5 minutes: ~40% of TD
frames lost 06:43–06:54 (openrail-eps received them; PX `CB 0646 from 0286` at 06:51:55 among
them). Reverted (d32c597) and replaced:

- [x] `ArrivalOrder` (shared/connection/arrivalOrder.ts): every MESSAGE frame is ticketed as its
      chunk is decoded; only the transaction that inserts the frame and assigns its sequences
      (`recordBrokerFrame` via `BrokerFrameHandle.inArrivalOrder`) waits for earlier tickets.
      Upload, archive index, parse, ack and the live path stay concurrent (the live path's
      `source_ingestion_sequence` guard makes completion order harmless). A frame waits at most
      5 s, then the gate skips the stuck predecessor: ordering never risks retention.
- [x] Ingest stats line: `max broker lag` (broker `timestamp` header → stored) and ordered insert
      / wait timings.
- [x] Lag alarm (td/ingestLagAlarm.ts): broker lag ≥ 60 s opens a `td_ingest_lag` outage (amber),
      ≥ 240 s escalates it to `td_ingest_lag_loss` (red), < 15 s closes it; rows left open by a
      restart close on the next start. Admin-only like short drops
      (`ADMIN_ONLY_FEED_GAP_REASONS`; map quality, run lineage and held-train delays skip them).
- [x] Tests: gate order, release-without-step, timeout and skip-past-stuck, retry; STOMP: two
      chunks handled concurrently with inserts in arrival order; lag decisions; stats line.
- [x] Merge-mode recovery (`recover-td-from-openrail-log --merge`, commands/recoverTdMerge.ts,
      td/recovery/mergePlan.ts): for a window where RLM holds part of the stream and the rest is
      recovered, interleaved. openrail-eps's log gives the arrival order of every message; each
      line is matched to a held row or marked recovered. Every affected berth and S-Class byte is
      replayed over the whole window from its state at the start, held and recovered events
      together, up to its first event after it. Existing occupancy rows are re-closed in place
      (matched by entry event; a step into a berth always opens a row, so they line up one to
      one), never deleted; only rows opened by recovered steps are inserted. The byte replay
      applies the projector's stale-refresh guard and places held refreshes by sequence.
      Planning refuses unless RLM's own events, replayed alone, reproduce the database exactly.
- [x] Parser: blank descriptions kept as NR's four spaces; SG/SH refresh lines (logged per byte,
      not rebuildable) left out with `--skip-refreshes` and counted.
- [x] 31 Oct 06:25–07:19:58 recovered (24,338 messages; 6,951 occupancies inserted, 4,456
      re-closed; 171,415 transitions); run links backfilled 06:25–09:30; outage 06:38–07:07
      recorded. PX 0286: 0646 now cleared at 06:51:55.
- [x] Playback `/events` ordered by event time, then arrival position, then sequence (was
      sequence alone, which played late-stored steps after the ones that followed them).
      `playback_sequence` (migration 0063) gives recovered rows their arrival position; merge
      mode sets it. Cursor `<ms>:<sort sequence>:<sequence>`; older cursors still accepted.

## Fix — live map frozen after an API restart (2026-11-01)

Owner report: after the 23:19 deploy the Warrington map stopped updating while still showing
"live"; a reload fixed it. The API restart left the browser's socket half-open behind the proxy:
no `close` event, so `useLiveMapSocket` never reconnected (no server subscription for the map was
open at the time). The server's 15 s `heartbeat` was ignored.

- [x] `useLiveMapSocket`: any message, heartbeats included, restarts a 45 s silence limit
      (`LIVE_SOCKET_SILENCE_LIMIT_MS`, three missed heartbeats); when it runs out the socket is
      abandoned and a fresh one opened (status "reconnecting", then a fresh snapshot). Events from
      an abandoned socket are ignored.
- [x] Tests: silent socket abandoned and replaced, late messages from it ignored; heartbeats keep
      it connected; a socket that never sends a snapshot is replaced. The two silence tests fail
      on the old hook.
- Undo: revert the commit; browser-only, no server or data change.

## Fix — a label jumps when its alignment changes (2026-11-01)

Owner report: changing a free label's alignment in the editor moved it across the canvas. A
label's `x` is its text anchor, so keeping `x` while switching `align` shifted the drawn text by
half or all of its width. Stored maps are unaffected.

- [x] `realignedLabelX` (`apps/web/src/editor/labelAlign.ts`): the `x` that keeps the text block
      in place, from the widest line's width measured with Konva at the label's font size.
- [x] Properties panel "Align" applies `align` and the new `x` as one `patchElement` (one undo
      step).
- [x] Tests: `labelAlign.test.ts` (left → centre, centre → right, right → left on a two-line
      label); `PropertyPanel.test.tsx` (the panel moves `x` and one undo restores both).

## Fix — labels and numbers picked up by accident in the editor (2026-11-01)

Owner report: trying to move things kept selecting place labels and signal numbers instead.
Locking a layer stopped its elements being dragged but they still caught clicks, so a label lying
over a berth or signal was picked instead of it; and grabbing a signal by its number moved only
the number.

- [x] A locked layer's elements ignore the mouse (`setLockedClickThrough` in `EditorCanvas.tsx`,
      applied to each element's outermost node); clicks fall through to what is underneath.
      Unlocking switches them back on. Locked checkbox tooltip says so.
- [x] A signal's number and a detached label drag on their own only with Alt held; a plain drag
      moves the whole signal or sign. Property panel hints say "Alt-drag".
- [x] Tests: `EditorCanvas.mouse.test.tsx` (locked label ignores the mouse and listens again once
      unlocked; signal number draggable only while Alt is held). Both fail without the fix.

## One-off — stuck berths after the 4 Nov network outage (2026-11-04)

The box lost its network 00:04:43–00:11:52 UTC (`ENETUNREACH` to the broker; openrail's stompy
dropped too, so it was not RLM's reconnect). NR expires messages after 300 s, so TD sent
00:04:43.9–00:06:53.0 (about 260 frames) and TRUST/VSTP roughly 00:04:43–00:07:04 never arrived.
No other copy exists: openrail has the same gap and `nr-backstop` on .201 was off (and shares the
same uplink). Outage rows 21 (`td_receive_silence`) and 22 (`td_ingest_lag_loss`) record it.

- [x] Stuck berths found by evidence, not guesses: live description set before 00:04:44 and
      untouched since, the same headcode stepped into another berth of the same area after
      00:06:53, and not seen elsewhere in between (so its step out was lost in the gap). 304
      found (226 held from 00:03–00:04); graded high 242 / medium 45 / low 3; 14 signaller notes
      (`FAST`, `MORN`, `3CAR`, `****`) left alone.
- [x] Owner approved clearing high + medium. 264 cleared at 00:30 UTC exactly as the editor's
      clear button does (occupancy closed `manual_operator_clear`, live state blanked, one
      `operator_berth_action` row each, reason `Stuck after TD loss 2026-11-04 …`); 23 skipped
      because their trains had stepped on by then. Checked afterwards: none reverted.
- Live-only overrides, as with the button: `project-td --rebuild` will not replay them. To undo,
  reopen the occupancies named by those `operator_berth_action` rows.

## Train panel redesign and "At" a station (2026-11-30)

Owner: the new-layout train panel "looks very AI generated" — users won't trust an app that does —
and a train standing at Preston said "Near Preston".

- [x] Position fix (`trainPosition`, in order): "At X" (or "Passing X" when booked to pass) when
      the train's berth is drawn against a platform of station X (`platformStationTiploc`: box
      touching the platform's, half its width alongside, nearest station with a TIPLOC within 700
      units); "At X" when TRUST's last report is an arrival at X with no departure since and X is
      drawn near the berth (never on TRUST alone — a missed departure report would strand the
      train there); then "Near X" and "Between A and B" as before. Found on 1Y63 in PX 0107:
      arrived Preston 11:48, no departure.
- [x] Panel restyled: solid panel (no frosted glass), the train named the railway way
      ("11:24 from Blackpool North"), operator and units as one plain line ("Northern · 323239 +
      323213 · Class 323/0"), one status block edged in the delay colour with where the train is
      ("At Preston, platform 2"), how late in the band's colour, and the report under it
      ("Arrived 11:48"; derived from the journey's TRUST reports when the API sends no
      `lastReport`). No pills, chips, glowing dots or green "Following" dot.
- [x] Calling points drawn as a line diagram: ticks for calls, cross-bars at the ends, no tick for
      passing points, travelled line brighter, folded earlier stops dashed; the train is a small
      block on the line in its delay colour, on its stop's row when standing there. Platforms as
      plain numbers; expected times grey rather than amber italics. "Train details" is now
      "Service details", with a ruled list.
- [x] Tests: `trainPosition` (At/Passing/Near precedence, TRUST needs the map to agree),
      `platformStationTiploc`, the status block for a train in a platform.
- Only the `popup.new_layout` panel changed; the classic layout is untouched.

## Train panel, final design (2026-12-01)

Owner: the 2026-11-30 restyle was "better but still not good enough". Five rounds of concept
boards (picks and notes saved on each board, read back between rounds) settled every part. The
new-layout panel (`popup.new_layout`) is now:

- [x] Docked down the right of the map at full height (372px); the map's scroll area makes room
      rather than being covered, and the Key chip moves left of it. On a phone it stays a bottom
      sheet. No "Following" label (owner: following is simply what it does); just a close button,
      unless there is a berth code or playback instant to name.
- [x] Header: headcode (Overpass Mono, outlined) and operator; origin and destination by plain
      place name (owner: no CRS codes — many trains start or end at yards and junctions), each with
      its booked time and "act HH:MM" / "exp HH:MM" only when that differs.
- [x] Journey bar (round five "G4"): one thin bar whose fill is the train — no marker, no station
      names, no text under it; small gaps where it calls. Position is by booked time: a stopped
      train sits at that stop's booked arrival, a running one at "now less its lateness", clamped
      between its last report and the next schedule point so it never runs ahead of the reports.
- [x] Where it is and how late, with the report under it; then "6 coaches · 323239 + 323213" with
      the vehicle table only behind its own Unit details link (never in Details).
- [x] Journey and Details tabs. Journey is the dense list — location, platform, booked, actual or
      expected, variation as "+18", "RT", "−1" (forecasts too); passing points shown straight away
      when a schedule has under six calls (freight). Details holds the technical rows and the
      not-official note; a train with no route opens on Details.
- [x] Delay colour (a thin top edge, the bar's fill as lateness history, the lateness text) only
      while the map's Delay colours option is on — `delayColours` now passes MapView → MapRenderer
      → RunPopup, live and playback.
- [x] Overpass, self-hosted via `@fontsource/overpass` and `@fontsource/overpass-mono` (latin
      only), so no visitor's browser contacts a font host.
- [x] Tests: `variation`, `journeyProgress`, no Following label, the coach count, act/exp only when
      different, colour only with Delay colours on, the bar carrying no names or marker; earlier
      new-layout tests updated for the header, tabs and units.
- [x] Follow-ups the same evening (owner): the unit table is just unit number and vehicles (no
      class column); "Train not identified" follows the match status, not whether the viewer may
      see the route; and a followed train keeps its identification across a step while the server
      catches up (`CARRY_MATCH_MS`, 90 s). On production a step's link lands a median 2 s after
      the step but up to ~60 s later, and a berth with no SMART coverage asked in that gap
      answers "ambiguous" from the headcode alone. The popup follows only when exactly one berth
      shows the headcode, and after 90 s the server's own answer shows, real ambiguity included.
- [x] 2026-12-01 (owner, later): arrival and departure as separate lines where they differ; the
      platform the map shows the train's berth on (`platformAtBerth`, from the map's platform
      numbers and which face of the island the berth is on) ahead of the booked one until TRUST
      reports one — Preston 1M63 in P3 was showing its booked platform; the close button no longer
      sits half above the panel, where the map frame clipped it.
- [x] Authored station berths as resolver position evidence where SMART has none, and the
      finished-here rule extended to ties broken by TRUST — docs/adr/0006 addendum
      "authored station berths". Euston's 52 uncovered platform berths tagged on the `euston`
      module draft (owner publishes).
- [x] 2026-12-01 fix (owner: 1S90 at Preston "arrived UP GOODS LOOP"): a TRUST report carries only
      a STANOX, and 329 STANOXes are shared by more than one TIPLOC (Preston's 30120: PRST,
      PRSTN4B, PRSTUGL). The popup's last report is now named after the TIPLOC on the train's own
      schedule at that STANOX, else a public station (non-X CRS) before a loop, bay or siding —
      not whichever row `limit 1` returned.
- The classic layout is unchanged. The bar has no distances (we hold no mileages), so it is by
  time.

## Configurable delay colour bands (2026-12-01, ADR 0023)

Owner request (2026-12-01): change the delay colour boundaries, and add bands, from an admin page
without breaking history, playback or the map. Option A chosen by the owner: store minutes, pick
the band where it is drawn, from the configuration in force now.

- [x] `delayBandConfig.ts` (domain): bands as an ordered list (`fromMinutes`, `label`, `colour`;
      the first unbounded), "no information" with its own label and optional colour, one shared
      `validateDelayBandSettings` (1–8 bands, increasing whole-minute bounds, unique labels,
      `#rrggbb`), `delayBandFor`, `delayBandRangeText`. Default = Milestone 82's bands.
- [x] Migration `0065_delay_band_config.sql` (additive, re-runnable): `delay_band_config`
      (append-only versions, version 1 seeded with the defaults) and the `admin.delay_bands`
      permission. **Hand-apply on production** (check `schema_migrations` first); until it is
      applied the API serves the defaults.
- [x] Reads use minutes: `findMapDelaysAt` / `findOpenBerthsForTrustIds` read each run's latest
      TRUST report straight from the `trust_movement` mirror (CoI followed two hops) or the
      held-train estimate's minutes, instead of `trust_delay_band_change`. Checked on production
      (2026-12-01): all 4,269 mapped berths in one query, 385 ms warm, of which the TRUST lookups
      are about 20 ms; the rest is the unchanged occupancy lookup.
- [x] The held-train sweep records an estimate row when its whole minutes change (was: when its
      Milestone 82 band changed), so estimates can be re-banded. About one row a minute per held,
      mapped train.
- [x] Wire: `minutesLate` on `/delays` entries, the snapshot's `delays` and `delay.updated`
      (optional in the schema for the rollout; `band` kept for old clients).
- [x] `GET /api/v1/delay-bands` (public) and `GET`/`PUT /api/v1/admin/delay-bands`
      (`admin.delay_bands`, optimistic version check, audited).
- [x] Web: one shared config (`map/delayBandConfig.ts`), re-read every minute and on tab focus;
      berths carry a band id and read colours from CSS custom properties on the map's container,
      so a change repaints without re-rendering berths; edges and lateness text are derived from
      each fill per theme. The key, the train panel's lateness, edge and journey bar, and playback
      all use the configured bands (playback with today's bands, owner 2026-12-01).
- [x] Admin › Delay colours (`/admin/delay-colours`): edit, add and remove bands, "no information"
      label and colour, live validation, headcode contrast, preview, history with "Load into
      editor".
- [x] Tests: domain mapping and validation, held-delay minute recording, API routes, web band
      matching, admin page, renderer and popup colours; integration tests updated for minutes
      (run in CI).
- [x] 2026-12-01 (owner, later): the train panel's act/exp times (header and journey) and the
      Var column are coloured by their configured delay band, not red for any lateness (5 late is
      green under the default bands); expected times are italic to keep them apart from reported
      ones.
- Not done (owner's call later): stop writing `trust_delay_band_change` and drop `band` from the
  wire; the projection still runs because its walk tells the push which trains just reported.
  Estimate history from before this change keeps its old granularity (rows only at the old band
  changes).
