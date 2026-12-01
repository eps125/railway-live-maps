import { z } from "zod";

/** Milestone 6 (docs/API_CONTRACT.md §2): `GET /api/v1/maps/{slug}/live` wire format.
 * Bump this if any message shape changes incompatibly — clients can then refuse to interpret
 * an unexpected version rather than silently misreading deltas. */
export const LIVE_PROTOCOL_VERSION = 1;

// The `RunSummary` shape / `run.resolution.updated` message were removed with the berth-run
// resolver (ADR 0002, 2026-09-01). Run<->schedule correlation is deferred to a later phase; the
// live protocol no longer carries any resolution field.

/** A berth's state within a full snapshot — vacant berths are represented (nulls), unlike
 * `berth.updated` deltas which are only ever emitted for an occupied berth. */
const SnapshotBerthStateSchema = z.object({
  description: z.string().nullable(),
  enteredAt: z.string().nullable(),
});

const SignalStateSchema = z.object({
  state: z.enum(["blank", "on", "off"]),
});

/** Matches apps/api/src/lib/mapVersion.ts's `liveDataStatus` return values exactly. */
const QualityStateSchema = z.object({
  status: z.enum(["ok", "stale", "unknown"]),
  /** Outage details: sent to admins only; empty for everyone else. */
  gaps: z.array(z.string()),
  /** A feed gap covers this moment or closed shortly before it — all a non-admin is told.
   * Optional so an older server or client keeps working. */
  incomplete: z.boolean().optional(),
});

/** Milestone 55 / ADR 0014: a level crossing's barrier position. A barrier position is not a
 * signal aspect — CLAUDE.md rule 9's blank/on/off vocabulary is untouched by it — and it comes
 * only from the crossing's bound S-Class bit (rule 10). */
export const BarrierStateSchema = z.object({
  state: z.enum(["blank", "up", "down"]),
});

/** Milestone 64 / ADR 0016: whether a route is set. Comes only from the route's bound S-Class bit
 * (rule 10); `blank` means nothing trustworthy is known, and the public map draws a route only
 * when it is `set`. */
export const RouteStateSchema = z.object({
  state: z.enum(["blank", "set", "unset"]),
});

/** Milestone 92: whether a TRTS indicator is lit. Comes only from its bound S-Class bit (rule 10);
 * `blank` means nothing trustworthy is known, and the public map flashes it only when `lit`. */
export const TrtsStateSchema = z.object({
  state: z.enum(["blank", "lit", "unlit"]),
});

/** Milestone 82: a train's lateness band from its latest TRUST report — never a prediction.
 * `on_time` is under 15 min late or early; `minor` 15-29, `moderate` 30-59, `severe` 60+.
 * `none` (no information: no report, or off route) is only ever sent in a `delay.updated`, to
 * take a colour away; a snapshot simply omits those berths.
 *
 * ADR 0023: these fixed names are kept on the wire only for clients from before `minutesLate`.
 * The bands drawn are admin configuration (`GET /api/v1/delay-bands`), picked from
 * `minutesLate` in the browser. */
export const DelayBandSchema = z.enum(["none", "on_time", "minor", "moderate", "severe"]);

/** Milestone 82: one berth coloured by delay. `runKey` identifies the run (RLM's own
 * `train_run` id — never a TRUST or CIF id, which stay out of the public view) so a later
 * `delay.updated` for the same run replaces this entry wherever the train now is. `description`
 * is the headcode the band was given for; a client only colours a berth still showing it.
 * `matchConfidence` is how sure RLM's berth-to-schedule match is (weak matches count too —
 * owner, 2026-09-29). */
export const BerthDelaySchema = z.object({
  runKey: z.string(),
  elementId: z.string(),
  description: z.string(),
  band: DelayBandSchema.exclude(["none"]),
  /** ADR 0023: signed minutes late (negative = early); null = no information. The browser picks
   * the band from these. Optional only for the rollout (a server from before it); a client then
   * falls back to `band`. */
  minutesLate: z.number().int().nullable().optional(),
  matchConfidence: z.enum(["solid", "weak"]),
  /** Milestone 97b (docs/adr/0021): the band is the held-train estimate, not a TRUST report.
   * Optional so older clients and servers keep working; missing means a TRUST band. */
  estimated: z.boolean().optional(),
});
export type BerthDelay = z.infer<typeof BerthDelaySchema>;

/** Same shape as the `state` body of `GET /api/v1/maps/{slug}/state` (docs/API_CONTRACT.md §1),
 * minus the envelope fields (`mapSlug`/`mapVersion`/`asOf`) which are implicit in the socket
 * connection itself. */
export const LiveSnapshotStateSchema = z.object({
  mode: z.literal("live"),
  quality: QualityStateSchema,
  berths: z.record(z.string(), SnapshotBerthStateSchema),
  signals: z.record(z.string(), SignalStateSchema),
  /** Milestone 55 / ADR 0014: each level crossing's barrier position. Optional on the wire so a
   * client built before crossings existed, or a server that hasn't been upgraded yet, keeps
   * working; a missing record reads as "no crossings", never as "barriers up". */
  crossings: z.record(z.string(), BarrierStateSchema).optional(),
  /** Milestone 64 / ADR 0016: each route's state. Optional for the same reason as `crossings`;
   * a missing record reads as "no routes set". */
  routes: z.record(z.string(), RouteStateSchema).optional(),
  /** Milestone 92: each TRTS indicator's state. Optional for the same reason as `crossings`; a
   * missing record reads as "none lit". */
  trts: z.record(z.string(), TrtsStateSchema).optional(),
  /** Milestone 82: every banded berth (at least 15 min late) at connect time. Optional for the
   * same reason as `crossings`; missing reads as "no delays known". */
  delays: z.array(BerthDelaySchema).optional(),
});
export type LiveSnapshotState = z.infer<typeof LiveSnapshotStateSchema>;

export const SnapshotMessageSchema = z.object({
  type: z.literal("snapshot"),
  protocolVersion: z.literal(LIVE_PROTOCOL_VERSION),
  sequence: z.number().int().nonnegative(),
  state: LiveSnapshotStateSchema,
});
export type SnapshotMessage = z.infer<typeof SnapshotMessageSchema>;

/** Only ever emitted for an occupied berth — an empty berth is `berth.cleared` instead, so
 * `description`/`enteredAt` are required here, unlike the snapshot's per-berth shape. */
export const BerthUpdatedMessageSchema = z.object({
  type: z.literal("berth.updated"),
  sequence: z.number().int().nonnegative(),
  eventAt: z.string(),
  elementId: z.string(),
  tdArea: z.string(),
  berth: z.string(),
  description: z.string(),
  enteredAt: z.string(),
});
export type BerthUpdatedMessage = z.infer<typeof BerthUpdatedMessageSchema>;

export const BerthClearedMessageSchema = z.object({
  type: z.literal("berth.cleared"),
  sequence: z.number().int().nonnegative(),
  eventAt: z.string(),
  elementId: z.string(),
  tdArea: z.string(),
  berth: z.string(),
});
export type BerthClearedMessage = z.infer<typeof BerthClearedMessageSchema>;

/** Milestone 36b (docs/adr/0013): a bound signal's public state changed. Always the absolute
 * state (never a toggle), so a duplicate or replayed delta is harmless. `state` is the only thing
 * a client renders; `tdArea`/`address`/`bit` are informational lineage. Signal state comes only
 * from its bound S-Class bit — never inferred (CLAUDE.md rule 10). */
export const SignalUpdatedMessageSchema = z.object({
  type: z.literal("signal.updated"),
  sequence: z.number().int().nonnegative(),
  eventAt: z.string(),
  elementId: z.string(),
  state: z.enum(["blank", "on", "off"]),
  tdArea: z.string(),
  address: z.string(),
  bit: z.number().int().min(0).max(7),
});
export type SignalUpdatedMessage = z.infer<typeof SignalUpdatedMessageSchema>;

/** Milestone 55 / ADR 0014: a bound level crossing's barrier position changed. Always the
 * absolute position (never a toggle), so a duplicate or replayed delta is harmless — the same
 * contract as `signal.updated`. `tdArea`/`address`/`bit` are informational lineage. */
export const CrossingUpdatedMessageSchema = z.object({
  type: z.literal("crossing.updated"),
  sequence: z.number().int().nonnegative(),
  eventAt: z.string(),
  elementId: z.string(),
  state: z.enum(["blank", "up", "down"]),
  tdArea: z.string(),
  address: z.string(),
  bit: z.number().int().min(0).max(7),
});
export type CrossingUpdatedMessage = z.infer<typeof CrossingUpdatedMessageSchema>;

/** Milestone 64 / ADR 0016: a bound route was set or unset. Absolute state, like
 * `signal.updated`, so a duplicate or replayed delta is harmless. */
export const RouteUpdatedMessageSchema = z.object({
  type: z.literal("route.updated"),
  sequence: z.number().int().nonnegative(),
  eventAt: z.string(),
  elementId: z.string(),
  state: z.enum(["blank", "set", "unset"]),
  tdArea: z.string(),
  address: z.string(),
  bit: z.number().int().min(0).max(7),
});
export type RouteUpdatedMessage = z.infer<typeof RouteUpdatedMessageSchema>;

/** Milestone 92: a bound TRTS indicator was lit or went out. Absolute state, like
 * `route.updated`, so a duplicate or replayed delta is harmless. */
export const TrtsUpdatedMessageSchema = z.object({
  type: z.literal("trts.updated"),
  sequence: z.number().int().nonnegative(),
  eventAt: z.string(),
  elementId: z.string(),
  state: z.enum(["blank", "lit", "unlit"]),
  tdArea: z.string(),
  address: z.string(),
  bit: z.number().int().min(0).max(7),
});
export type TrtsUpdatedMessage = z.infer<typeof TrtsUpdatedMessageSchema>;

/** Milestone 82: openrail-eps reported something new for a run that is on this map now, so its
 * band is re-stated (absolute, never a toggle — a duplicate is harmless). Published by
 * `ingest-garner` only when a new TRUST report arrives, never per berth step. Like
 * `resync.required` it has no `sequence`: it is not part of the TD berth stream, and a client
 * applies it without touching that stream's ordering. `band: "none"` removes the run's colour. */
export const DelayUpdatedMessageSchema = z.object({
  type: z.literal("delay.updated"),
  eventAt: z.string(),
  runKey: z.string(),
  elementId: z.string(),
  description: z.string(),
  band: DelayBandSchema,
  /** ADR 0023: see `BerthDelaySchema.minutesLate`; null (no information) takes a colour away. */
  minutesLate: z.number().int().nullable().optional(),
  matchConfidence: z.enum(["solid", "weak"]),
  /** Milestone 97b: see `BerthDelaySchema.estimated`. */
  estimated: z.boolean().optional(),
});
export type DelayUpdatedMessage = z.infer<typeof DelayUpdatedMessageSchema>;

export const QualityUpdatedMessageSchema = z.object({
  type: z.literal("quality.updated"),
  sequence: z.number().int().nonnegative(),
  eventAt: z.string(),
  quality: QualityStateSchema,
});
export type QualityUpdatedMessage = z.infer<typeof QualityUpdatedMessageSchema>;

/** Synthesized directly by the WS route on a fixed timer — never produced by a
 * `LiveDeltaSource` — so clients can distinguish "still connected, nothing changed" from a
 * dead connection. */
export const HeartbeatMessageSchema = z.object({
  type: z.literal("heartbeat"),
  sequence: z.number().int().nonnegative(),
  eventAt: z.string(),
});
export type HeartbeatMessage = z.infer<typeof HeartbeatMessageSchema>;

/** Synthesized directly by the WS route (sequence-gap detection is the client's job per
 * docs/API_CONTRACT.md §2; the server only knows about a map-version change or its own
 * recovered error) — never produced by a `LiveDeltaSource`. Deliberately has no `sequence`:
 * it tells the client to discard its stream state and reconnect, not to keep counting. */
export const ResyncRequiredMessageSchema = z.object({
  type: z.literal("resync.required"),
  /** `feed_gap` (Milestone 36b): the TD feed was silent longer than the signal-trust tolerance,
   * so signals a client is still showing may no longer be trustworthy — reconnect for a snapshot
   * that blanks every byte not yet re-confirmed. Published by `projector-td-live`, forwarded as-is. */
  reason: z.enum(["sequence_gap", "map_version_changed", "server_error_recovered", "feed_gap"]),
});
export type ResyncRequiredMessage = z.infer<typeof ResyncRequiredMessageSchema>;

export const LiveWsMessageSchema = z.discriminatedUnion("type", [
  SnapshotMessageSchema,
  BerthUpdatedMessageSchema,
  BerthClearedMessageSchema,
  SignalUpdatedMessageSchema,
  CrossingUpdatedMessageSchema,
  RouteUpdatedMessageSchema,
  TrtsUpdatedMessageSchema,
  QualityUpdatedMessageSchema,
  HeartbeatMessageSchema,
  ResyncRequiredMessageSchema,
  DelayUpdatedMessageSchema,
]);
export type LiveWsMessage = z.infer<typeof LiveWsMessageSchema>;

/** The subset of message types a `LiveDeltaSource` implementation actually produces/forwards
 * (each carries a `sequence`) — excludes `snapshot` (sent once, directly by the route) and
 * `heartbeat` (synthesized by the route). `resync.required` with reason `feed_gap` is the one
 * sequence-less message a delta source forwards (Milestone 36b). */
export type LiveDeltaMessage =
  | BerthUpdatedMessage
  | BerthClearedMessage
  | SignalUpdatedMessage
  | CrossingUpdatedMessage
  | RouteUpdatedMessage
  | TrtsUpdatedMessage
  | QualityUpdatedMessage;

/** Everything a `LiveDeltaSource` can hand the WS route: sequenced deltas, plus the
 * sequence-less `resync.required` (`feed_gap`) the route forwards and then closes on, and the
 * sequence-less `delay.updated` (Milestone 82) it forwards as-is. */
export type LiveSourceMessage = LiveDeltaMessage | ResyncRequiredMessage | DelayUpdatedMessage;
