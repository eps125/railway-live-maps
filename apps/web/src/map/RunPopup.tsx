import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { delayBandFor, type DelayBandDefinition } from "@railway/domain";
import { delayStroke, delayTextColour, useDelayBandConfig } from "./delayBandConfig.js";
import type { FollowResult } from "./followTrain.js";
import { useCan } from "../auth/permissions.js";

/**
 * The live map's click-a-berth popup (docs/PROJECT_SPEC.md §5).
 *
 * Since ADR 0002 (2026-09-01) RLM has no berth-run resolver: the popup does not claim a single
 * train identity for a berth. It shows the TD headcode plus every openrail-eps ("garner")
 * schedule that shares that headcode and runs today — with the STP-effective one (and its TRUST
 * activation / latest movement) expanded when one can be picked. The `note` from the API is
 * shown verbatim so it is always clear this is garner's data, not an RLM identification.
 */

interface CandidateSchedule {
  scheduleId: string;
  trainUid: string;
  stpIndicator: "C" | "N" | "O" | "P";
  operatorCode: string | null;
  trainStatus: string | null;
  serviceCode: string | null;
  category: string | null;
  signallingId: string | null;
  scheduleStartDate: string;
  scheduleEndDate: string;
  originTiploc: string | null;
  destinationTiploc: string | null;
  activatedToday: boolean;
  trustId: string | null;
  activationDeduced: boolean;
  isEffective: boolean;
}

interface EffectiveLocation {
  seqNo: number;
  locationType: "origin" | "intermediate" | "pass" | "destination";
  tiploc: string;
  locationName: string | null;
  arrivalPublic: string | null;
  arrivalWorking: string | null;
  departurePublic: string | null;
  departureWorking: string | null;
  passWorking: string | null;
  platform: string | null;
  path: string | null;
  line: string | null;
  dayOffset: number;
  /** 2026-10-30: TRUST's reports here (`popup.delay`); absent when the API doesn't send them,
   * `null` when nothing has been reported here yet. */
  running?: {
    arrival: LocationRunningReport | null;
    departure: LocationRunningReport | null;
  } | null;
}

interface LocationRunningReport {
  actual: string;
  minutesLate: number | null;
  platform: string | null;
}

interface EffectiveActivation {
  trustId: string;
  deduced: boolean;
  activatedAt: string;
  trainUid: string | null;
  tocId: string | null;
  scheduleWttId: string | null;
  scheduleType: string | null;
  originDepartureAt: string | null;
}

interface EffectiveMovement {
  trustId: string;
  locStanox: string | null;
  locName: string | null;
  platform: string | null;
  actualTimestamp: string | null;
  plannedTimestamp: string | null;
  gbttTimestamp: string | null;
  eventKind: "departure" | "arrival" | "arrival_destination" | "unknown";
  variationStatus: "early" | "on_time" | "late" | "off_route";
  variationMinutes: number | null;
  terminated: boolean;
  offRoute: boolean;
  manual: boolean;
  correction: boolean;
  nextReportStanox: string | null;
}

/** docs/adr/0009: a change currently in effect for this run's origin/destination — full/
 * shown with `popup.schedule` (Milestone 99). `originTiploc`/
 * `destinationTiploc` on `EffectiveSchedule` are already the *current* values; this is only the
 * "what it used to be, and when" detail. */
interface EffectiveChangeDetail {
  previousTiploc: string | null;
  previousName: string | null;
  changedAt: string;
  reason: string | null;
}

interface EffectiveIdentityChange {
  previousTrustId: string;
  newTrustId: string;
  changedAt: string;
  previousHeadcode: string | null;
  newHeadcode: string | null;
}

interface EffectiveSchedule {
  scheduleId: string;
  trainUid: string;
  stpIndicator: "C" | "N" | "O" | "P";
  operatorCode: string | null;
  trainStatus: string | null;
  serviceCode: string | null;
  category: string | null;
  originTiploc: string | null;
  originName: string | null;
  originChange: EffectiveChangeDetail | null;
  destinationTiploc: string | null;
  destinationName: string | null;
  destinationChange: EffectiveChangeDetail | null;
  identityChange: EffectiveIdentityChange | null;
  activation: EffectiveActivation | null;
  latestMovement: EffectiveMovement | null;
  locations: EffectiveLocation[];
}

/** Owner request (2026-09-13): real unit/stock allocation, shown to every visitor regardless of
 * login — mirrored from garner's `train_allocation`. Ordered by formation `position`. */
interface UnitAllocationEntry {
  unitNo: string;
  position: number;
  fleetId: string;
  vehicles: string[];
  reportedAt: string | null;
}

/**
 * Milestone 99 (docs/adr/0022): one response shape, carrying only the rows this viewer's
 * `popup.*` permissions allow — a missing field is a row not to show. (Before Milestone 99 there
 * were two fixed shapes, anonymous and logged-in.)
 *
 * Milestone 34 (docs/adr/0006). `positionScoped` says whether `candidateSchedules` was narrowed
 * to schedules calling near this berth (SMART data) — false means no SMART coverage exists for
 * this berth at all, so `matchBasis` (when matched/ambiguous) is always the weakest
 * `headcode_only` tier regardless of which internal rule actually picked among the unscoped set.
 */
interface CurrentRunResponse {
  /** `popup.berth_codes` (2026-10-30), with `occupancyEnteredAt`. */
  tdArea?: string;
  berth?: string;
  description?: string | null;
  headcode: string;
  occupancyEnteredAt?: string | null;
  matchStatus: "matched" | "ambiguous" | "unmatched";
  /** `popup.match_details`. */
  matchBasis?:
    "trust_activation" | "stp_precedence" | "station_berth_timetable" | "headcode_only" | null;
  positionScoped?: boolean;
  note?: string;
  effective: Partial<EffectiveSchedule> | null;
  /** `popup.candidates`. */
  candidateSchedules?: CandidateSchedule[];
  /** Milestone 97c (`popup.delay`). Optional so an older API without it still renders. */
  delay?: PopupDelay | null;
  /** `popup.formation` (empty without it). */
  unitAllocation: UnitAllocationEntry[];
}

/** Milestone 97c (docs/adr/0021): the delay line, in both views. `estimated` is the held-train
 * estimate, which can only be later than TRUST says. */
export interface PopupDelay {
  minutesLate: number | null;
  band: "none" | "on_time" | "minor" | "moderate" | "severe";
  estimated: boolean;
  estimate: {
    basis: "timing_point" | "held_in_berth";
    carried: boolean;
    standingSince: string | null;
  } | null;
  lastReport: {
    minutesLate: number | null;
    eventKind: "departure" | "arrival" | "arrival_destination" | "unknown";
    locationName: string | null;
    at: string | null;
  } | null;
}

export interface RunPopupMember {
  tdArea: string;
  berth: string;
}

export interface RunPopupProps {
  elementId: string;
  displayName: string;
  tdArea: string;
  berth: string;
  /** Combined berth (Milestone 50, owner request 2026-09-17, docs/MAP_EDITOR_SPEC.md's berth
   * section): every physical berth sharing this map element, in `combinedOrder`. Omitted (or a
   * single-entry array) for a plain berth — every existing caller passing only `tdArea`/`berth`
   * is unaffected. When there's more than one, each occupied member's detail is shown in its own
   * section, successively, separated by a divider — rather than a picker that only shows one
   * member at a time (owner offered both, 2026-09-17; this shows everything with no extra click). */
  members?: RunPopupMember[];
  /** Milestone 57: in playback, the instant being displayed — sent to the API as `?at=`, so the
   * answer is about who was in this berth *then*. Omitted/`null` is live.
   *
   * Captured once when the popup opens and deliberately not followed afterwards: the playback
   * clock ticks several times a second, and re-fetching on every tick would hammer the API and
   * make the popup's content flicker between trains as the berth changes hands underneath it. A
   * click means "tell me about this train, at this moment"; the shown time stays put until the
   * visitor closes it and clicks again — or until the train steps (2026-10-30): the popup then
   * moves to the berth it stepped into, asking about that berth at the instant shown then. */
  atIso?: string | null;
  /** 2026-10-30 (sticky popup): set while the map can't tell which berth the train is in
   * (`followTrain`). The popup keeps showing what it last knew, says so, and stops polling. */
  lost?: FollowResult["lost"];
  /** 2026-10-30: TIPLOCs of the stations and labelled places drawn near the train's berth on the
   * map, nearest first — what the journey's position line names, instead of a berth. */
  nearbyTiplocs?: readonly string[];
  /** 2026-11-30: TIPLOC of the station whose platform the train's berth is drawn against, if any
   * (`platformStationTiploc`) — the train is then "at" that station, not "near" it. */
  platformTiploc?: string | null;
  /** 2026-12-01: the platform the map shows that berth on (`platformAtBerth`), if any. */
  berthPlatform?: string | null;
  /** 2026-12-01: the map's Delay colours option. The new layout draws delay colour (its top edge,
   * the journey bar, the lateness) only while it is on. */
  delayColours?: boolean;
  onClose: () => void;
}

const STP_LABELS: Record<string, string> = {
  C: "STP cancellation",
  O: "STP overlay",
  N: "STP new",
  P: "Permanent (WTT)",
};

const VARIATION_LABELS: Record<EffectiveMovement["variationStatus"], string> = {
  early: "early",
  on_time: "on time",
  late: "late",
  off_route: "off route",
};

const MATCH_BASIS_LABELS: Record<NonNullable<CurrentRunResponse["matchBasis"]>, string> = {
  trust_activation: "TRUST activation today",
  stp_precedence: "STP precedence",
  station_berth_timetable: "closest scheduled call at this station to now",
  headcode_only: "headcode match only — no position data, unscoped, verify",
};

/** How often the popup re-fetches while open — garner's mirror advances every ~20s, and a berth
 * clicked right as a train arrives can genuinely have no activation yet. */
const POLL_INTERVAL_MS = 5000;

function formatTime(raw: string | null): string {
  if (!raw) return "—";
  const digits = raw.replace(/H$/, "");
  if (digits.length < 4) return raw;
  return `${digits.slice(0, 2)}:${digits.slice(2, 4)}${raw.endsWith("H") ? "½" : ""}`;
}

/** Milestone 57: the playback instant a frozen popup describes. CLAUDE.md rule 4 — canonical
 * timestamps are UTC, user-facing times render in `Europe/London`, which `formatIso` above
 * deliberately doesn't do (it shows raw UTC for the operational/diagnostic fields). */
function formatLondonClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(d);
}

/** "12 min late", "On time", "3 min early" — or null when nothing says how late. */
export function lateness(minutes: number | null): string | null {
  if (minutes === null) return null;
  if (minutes === 0) return "On time";
  return minutes > 0 ? `${minutes} min late` : `${-minutes} min early`;
}

function hhmm(iso: string | null): string | null {
  if (!iso) return null;
  return formatLondonClock(iso).slice(0, 5);
}

const REPORT_KIND: Record<NonNullable<PopupDelay["lastReport"]>["eventKind"], string> = {
  departure: "departed",
  arrival: "arrived",
  arrival_destination: "arrived",
  unknown: "reported",
};

/** The last TRUST report, in words: "departed Preston 17:30, 5 min late". */
export function lastReportText(report: NonNullable<PopupDelay["lastReport"]>): string {
  const where = report.locationName ? ` ${report.locationName}` : "";
  const when = hhmm(report.at);
  const how = lateness(report.minutesLate);
  return `${REPORT_KIND[report.eventKind]}${where}${when ? ` ${when}` : ""}${how ? `, ${how.toLowerCase()}` : ""}`;
}

/** 2026-10-30 (popup redesign): the last TRUST report as a short sentence —
 * "Departed Bridge Street Junction 17:00". The lateness is shown beside it, so isn't repeated. */
function reportSentence(report: NonNullable<PopupDelay["lastReport"]>): string {
  const kind = REPORT_KIND[report.eventKind];
  const where = report.locationName ? ` ${placeCase(report.locationName)}` : "";
  const when = hhmm(report.at);
  return `${kind.charAt(0).toUpperCase()}${kind.slice(1)}${where}${when ? ` ${when}` : ""}`;
}

/** Milestone 97c: an estimate's working, in words. */
function estimateWorking(delay: PopupDelay): string | null {
  if (!delay.estimated || !delay.estimate) return null;
  const since = hhmm(delay.estimate.standingSince);
  let detail = delay.estimate.carried
    ? "Held earlier and not reported since"
    : delay.estimate.basis === "timing_point"
      ? `Still here after its booked departure${since ? `; standing since ${since}` : ""}`
      : `Standing${since ? ` since ${since}` : ""}, longer than trains normally take here`;
  if (delay.lastReport) detail += `. Last report: ${lastReportText(delay.lastReport)}`;
  return detail;
}

/** 2026-11-30 (status redesign): TRUST's last report at a stop on the journey, in words —
 * "Departed Preston 11:51", or just "Arrived 11:48" when the headline already names the place. */
function journeyReportSentence(row: JourneyRow, namePlace: boolean): string | null {
  if (!row.report) return null;
  const running = row.loc.running;
  const verb = !row.isCall
    ? "Passed"
    : row.loc.locationType === "destination" || !running?.departure
      ? "Arrived"
      : "Departed";
  const where = namePlace ? ` ${placeName(row.loc.tiploc, row.loc.locationName)}` : "";
  const when = hhmm(row.report.actual);
  return `${verb}${where}${when ? ` ${when}` : ""}`;
}

/** Milestone 97c (docs/adr/0021): how late the train is, marked when estimated. 2026-11-30: plain
 * text beside where the train is, rather than a coloured pill; 2026-12-01: in its band's colour
 * only while the map's Delay colours option is on. */
function Lateness({ delay, coloured }: { delay: PopupDelay; coloured: boolean }): JSX.Element {
  const { bands } = useDelayBandConfig();
  const headline = lateness(delay.minutesLate) ?? "No delay information";
  // ADR 0023: the band from the admin's current configuration, picked from the minutes.
  const band = coloured ? delayBandFor(bands, delay.minutesLate) : null;
  return (
    <span
      className="run-popup__lateness"
      style={band ? { color: delayTextColour(band.colour) } : undefined}
      aria-label="Delay"
    >
      {delay.estimated ? <strong>Estimated</strong> : null}
      {delay.estimated ? ` ${headline.toLowerCase()}` : headline}
    </span>
  );
}

/** A platform as TRUST sends it (" 2") or the schedule has it, or null. */
function cleanPlatform(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

function formatIso(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toISOString().replace("T", " ").slice(0, 16);
}

function formatLocation(tiploc: string | null, name: string | null): string {
  if (!tiploc) return "—";
  return name ? `${name} (${tiploc})` : tiploc;
}

/** docs/adr/0009: the "was X, changed at HH:MM" suffix for a revised origin/destination — never
 * struck through here (owner request 2026-09-17, unlike openrail's own detail page); this is the
 * live map's `originTiploc`/`destinationTiploc` already being the *current* value, with this just
 * naming what it used to be. */
function changeSuffix(change: EffectiveChangeDetail): string {
  const was = change.previousTiploc
    ? formatLocation(change.previousTiploc, change.previousName)
    : "no scheduled value";
  return ` (was ${was}, changed ${formatIso(change.changedAt)})`;
}

function variationText(m: EffectiveMovement): string {
  const status = VARIATION_LABELS[m.variationStatus];
  if (m.variationMinutes === null || m.variationMinutes === 0) return status;
  return `${status} (${Math.abs(m.variationMinutes)} min)`;
}

/** 2026-10-30 (popup redesign): operators by their ATOC code, for the header. A code not listed
 * shows as itself; the code is always in the details. */
const OPERATOR_NAMES: Record<string, string> = {
  AW: "Transport for Wales",
  CC: "c2c",
  CH: "Chiltern Railways",
  CS: "Caledonian Sleeper",
  EM: "East Midlands Railway",
  GC: "Grand Central",
  GN: "Great Northern",
  GR: "LNER",
  GW: "Great Western Railway",
  GX: "Gatwick Express",
  HT: "Hull Trains",
  HX: "Heathrow Express",
  IL: "Island Line",
  LD: "Lumo",
  LE: "Greater Anglia",
  LM: "West Midlands Railway",
  LO: "London Overground",
  ME: "Merseyrail",
  NT: "Northern",
  SE: "Southeastern",
  SN: "Southern",
  SR: "ScotRail",
  SW: "South Western Railway",
  TL: "Thameslink",
  TP: "TransPennine Express",
  VT: "Avanti West Coast",
  XC: "CrossCountry",
  XR: "Elizabeth line",
};

/** Words CORPUS abbreviates, as they're usually written. */
const PLACE_WORDS: Record<string, string> = {
  JN: "Jn",
  JCN: "Jcn",
  ST: "St",
  RD: "Rd",
  SDG: "Sdg",
  SDGS: "Sdgs",
  NO: "No",
};
const PLACE_SMALL_WORDS = new Set(["AND", "OF", "THE", "ON", "UPON", "IN", "AT"]);

/**
 * 2026-10-30 (owner: the header looked shouty): a CORPUS name, which is all capitals, in normal
 * capitalisation — "SHIELDS TMD(E)" → "Shields TMD(E)", "GLASGOW CENTRAL LOW LEVEL" → "Glasgow
 * Central Low Level". A word without a vowel stays an abbreviation (TMD, CSD, WC); a name already
 * in mixed case is left alone.
 */
export function placeCase(name: string): string {
  if (name !== name.toUpperCase()) return name;
  let first = true;
  return name.replace(/[A-Z]+/g, (word) => {
    const wasFirst = first;
    first = false;
    const known = PLACE_WORDS[word];
    if (known) return known;
    if (word.length === 1 || !/[AEIOUY]/.test(word)) return word;
    if (!wasFirst && PLACE_SMALL_WORDS.has(word)) return word.toLowerCase();
    return word.charAt(0) + word.slice(1).toLowerCase();
  });
}

/** A location's name for the new layout: the CORPUS name in normal capitalisation, else its
 * TIPLOC. */
function placeName(tiploc: string | null | undefined, name: string | null | undefined): string {
  return name ? placeCase(name) : (tiploc ?? "—");
}

/** `HHMM` / `HHMMH` → minutes after midnight, or null. */
function bookedMinutes(raw: string | null): number | null {
  if (!raw) return null;
  const digits = raw.replace(/H$/, "");
  if (!/^\d{4}$/.test(digits)) return null;
  return Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2, 4));
}

function minutesToClock(total: number): string {
  const m = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

interface JourneyRow {
  loc: EffectiveLocation;
  index: number;
  isCall: boolean;
  /** The booked time shown: departure, or arrival at the destination, or the pass. */
  booked: string | null;
  report: LocationRunningReport | null;
}

function journeyRows(locations: EffectiveLocation[]): JourneyRow[] {
  return locations.map((loc, index) => {
    const arrival = loc.arrivalPublic ?? loc.arrivalWorking;
    const departure = loc.departurePublic ?? loc.departureWorking;
    const isCall = arrival !== null || departure !== null;
    const isDestination = loc.locationType === "destination";
    const booked = !isCall
      ? loc.passWorking
      : isDestination
        ? (arrival ?? departure)
        : (departure ?? arrival);
    const running = loc.running ?? null;
    const report = !running
      ? null
      : isDestination
        ? (running.arrival ?? running.departure)
        : (running.departure ?? running.arrival);
    return { loc, index, isCall, booked, report };
  });
}

/** A schedule row's booked minutes after midnight on the train's first day (`dayOffset` counted). */
function rowMinutes(row: JourneyRow, which: "booked" | "arrival" = "booked"): number | null {
  const raw =
    which === "arrival"
      ? (row.loc.arrivalPublic ?? row.loc.arrivalWorking ?? row.booked)
      : row.booked;
  const base = bookedMinutes(raw);
  return base === null ? null : base + row.loc.dayOffset * 1440;
}

/** Minutes after midnight, Europe/London (CLAUDE.md rule 4), of an instant. */
function londonMinutes(ms: number): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return part("hour") * 60 + part("minute") + new Date(ms).getUTCSeconds() / 60;
}

/**
 * 2026-12-01 (owner): an actual, expected or variation figure in its delay band's colour — the
 * same configured bands as the map's Delay colours (ADR 0023), so 5 late is green under the
 * default bands, not red just for being late. Undefined (the plain text colour) when nothing says
 * how late.
 */
function lateColour(
  bands: ReadonlyArray<DelayBandDefinition>,
  minutes: number | null | undefined,
): CSSProperties | undefined {
  const band = delayBandFor(bands, minutes);
  return band ? { color: delayTextColour(band.colour) } : undefined;
}

/** 2026-12-01 (owner): variation as the railway writes it — "+18", "RT" for right time, "−1". */
export function variation(minutes: number): string {
  if (minutes === 0) return "RT";
  return minutes > 0 ? `+${minutes}` : `−${-minutes}`;
}

/**
 * 2026-12-01 (train panel redesign, round five, owner's pick "G4"): how far through its journey
 * the train is, 0–1, by booked time. Standing at a stop it is at that stop's booked arrival;
 * otherwise at "now less its lateness", kept between its last report and the next point of the
 * schedule so it never runs ahead of the reports or back behind them. Null without times.
 */
export function journeyProgress(
  rows: JourneyRow[],
  lastReported: number,
  atIndex: number | null,
  currentLate: number | null,
  nowMs: number,
): number | null {
  if (rows.length < 2) return null;
  const start = rowMinutes(rows[0]!);
  const end = rowMinutes(rows[rows.length - 1]!, "arrival");
  if (start === null || end === null || end <= start) return null;
  let at: number;
  if (atIndex !== null) {
    at = rowMinutes(rows[atIndex]!, "arrival") ?? start;
  } else if (lastReported < 0) {
    at = start;
  } else {
    const from = rowMinutes(rows[lastReported]!) ?? start;
    const next = rows[lastReported + 1];
    const to = (next ? rowMinutes(next, "arrival") : null) ?? end;
    let now = londonMinutes(nowMs);
    while (now < start - 720) now += 1440;
    const estimate = now - (currentLate ?? 0);
    at = Math.min(Math.max(estimate, from), Math.max(from, to - 0.5));
  }
  return Math.min(1, Math.max(0, (at - start) / (end - start)));
}

/**
 * 2026-12-01 (owner's pick, round five "G4"): the journey as one thin bar. The fill is the train —
 * no marker, no station names, no times under it (owner: the stop count and time-to-go "to go").
 * Small gaps mark where it calls. With Delay colours on, the fill carries its lateness history in
 * the map's band colours; off (the default) it is neutral.
 */
function JourneyStrip({
  rows,
  fraction,
  delayColours,
  currentLate,
}: {
  rows: JourneyRow[];
  fraction: number;
  delayColours: boolean;
  currentLate: number | null;
}): JSX.Element {
  // ADR 0023: the same configured bands the map's Delay colours use.
  const { bands } = useDelayBandConfig();
  const colourFor = (minutes: number) => delayBandFor(bands, minutes)?.colour ?? null;
  const start = rowMinutes(rows[0]!)!;
  const end = rowMinutes(rows[rows.length - 1]!, "arrival")!;
  const pct = (row: JourneyRow) => {
    const t = rowMinutes(row);
    return t === null ? null : Math.min(100, Math.max(0, ((t - start) / (end - start)) * 100));
  };
  const head = fraction * 100;
  const fills: Array<{ from: number; to: number; colour: string | null }> = [];
  if (delayColours) {
    let from = 0;
    for (const row of rows) {
      const late = row.report?.minutesLate;
      const p = pct(row);
      if (late === null || late === undefined || p === null) continue;
      const to = Math.min(p, head);
      if (to > from) fills.push({ from, to, colour: colourFor(late) });
      from = Math.max(from, to);
    }
    if (head > from) {
      fills.push({ from, to: head, colour: colourFor(currentLate ?? 0) });
    }
  } else {
    fills.push({ from: 0, to: head, colour: null });
  }
  const stops = rows
    .filter((row) => row.isCall && row.loc.locationType === "intermediate")
    .map(pct)
    .filter((p): p is number => p !== null);
  return (
    <div
      className="run-popup__strip"
      role="img"
      aria-label={`Journey progress: about ${Math.round(head)}% of the way`}
    >
      {fills.map((fill, i) => (
        <span
          key={i}
          className="run-popup__strip-fill"
          style={{
            left: `${fill.from}%`,
            width: `${fill.to - fill.from}%`,
            ...(fill.colour ? { background: fill.colour } : {}),
          }}
        />
      ))}
      {stops.map((p, i) => (
        <span key={`s${i}`} className="run-popup__strip-stop" style={{ left: `${p}%` }} />
      ))}
    </div>
  );
}

/**
 * 2026-12-01 (owner's pick, round four "F2"): "6 coaches · 323239 + 323213" at the foot of the
 * header, with the vehicle table only behind its own Unit details link (never in Details).
 */
function UnitsLine({ units }: { units: UnitAllocationEntry[] }): JSX.Element | null {
  const [open, setOpen] = useState(false);
  if (units.length === 0) return null;
  const coaches = units.reduce((n, unit) => n + unit.vehicles.length, 0);
  return (
    <div className="run-popup__units">
      <div className="run-popup__units-line">
        <span aria-label="Units">
          {coaches > 0 ? `${coaches} coach${coaches === 1 ? "" : "es"} · ` : ""}
          {units.map((unit) => unit.unitNo).join(" + ")}
        </span>
        <button
          type="button"
          className="run-popup__link"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "Hide unit details" : "Unit details"}
        </button>
      </div>
      {open ? (
        <table className="run-popup__unit-table">
          <thead>
            <tr>
              <th>Unit</th>
              <th>Vehicles</th>
            </tr>
          </thead>
          <tbody>
            {units.map((unit) => (
              <tr key={`${unit.position}-${unit.unitNo}`}>
                <td>{unit.unitNo}</td>
                <td className="run-popup__vehicles">{unit.vehicles.join(" ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
}

/**
 * 2026-12-01 (owner's picks, rounds two to five): the calling points as one dense list — location,
 * platform, booked, actual or expected, and the variation ("+18", "RT", "−1"). Stops behind the
 * train fold to the last one it called at; passing points show on request, or straight away for a
 * schedule with few calls (a freight path is mostly passes). Standing at a stop, that stop's row is
 * marked; otherwise a line after the last report says where the train is.
 */
function JourneyList({
  rows,
  lastReported,
  position,
  currentLate,
  estimated,
  herePlatform = null,
}: {
  rows: JourneyRow[];
  lastReported: number;
  position: TrainPosition | null;
  currentLate: number | null;
  estimated: boolean;
  /** The platform the map shows the train standing at, for its stop's row (beats the booking). */
  herePlatform?: string | null;
}): JSX.Element | null {
  const { bands } = useDelayBandConfig();
  const callCount = rows.filter((row) => row.isCall).length;
  const [showPasses, setShowPasses] = useState(callCount < 6);
  const [showEarlier, setShowEarlier] = useState(false);
  if (rows.length === 0) return null;

  const hasRunning = rows.some((row) => row.loc.running !== undefined);
  const passCount = rows.length - callCount;
  const atIndex = position?.atIndex ?? null;
  const passedCalls = rows.filter((row) => row.isCall && row.index <= lastReported);
  const keepFrom = passedCalls.length > 0 ? passedCalls[passedCalls.length - 1]!.index : -1;
  const earlierCount = passedCalls.length - 1;
  const visible = rows.filter(
    (row) =>
      (row.isCall || showPasses || row.index === atIndex) && (showEarlier || row.index >= keepFrom),
  );
  const forecastLate = currentLate ?? 0;
  let showedExpected = false;

  // 2026-12-01 (owner): a stop whose booked arrival and departure differ is two lines — arrival,
  // then departure — each with its own actual or expected time and variation. A stop booked to
  // arrive and leave in the same minute, an origin, a destination and a pass stay one line.
  type Line = { row: JourneyRow; kind: "arr" | "dep" | null };
  const lines: Line[] = visible.flatMap((row): Line[] => {
    const arr = row.loc.arrivalPublic ?? row.loc.arrivalWorking;
    const dep = row.loc.departurePublic ?? row.loc.departureWorking;
    const split =
      row.isCall && row.loc.locationType === "intermediate" && arr && dep && arr !== dep;
    return split
      ? [
          { row, kind: "arr" },
          { row, kind: "dep" },
        ]
      : [{ row, kind: null }];
  });

  const items: JSX.Element[] = lines.map(({ row, kind }) => {
    const running = row.loc.running ?? null;
    const report =
      kind === "arr"
        ? (running?.arrival ?? null)
        : kind === "dep"
          ? (running?.departure ?? null)
          : row.report;
    const bookedRaw =
      kind === "arr"
        ? (row.loc.arrivalPublic ?? row.loc.arrivalWorking)
        : kind === "dep"
          ? (row.loc.departurePublic ?? row.loc.departureWorking)
          : row.booked;
    // Ahead of the train: not yet reported at this line (an arrival reported, the departure not,
    // means the train is standing here — its departure is still to come).
    const ahead = !report && (row.index > lastReported || (kind === "dep" && !running?.departure));
    let actual: ReactNode = null;
    let varText: ReactNode = null;
    if (report) {
      const late = report.minutesLate;
      const cls = late !== null && late > 0 ? "run-popup__late" : "run-popup__ontime";
      const style = lateColour(bands, late);
      actual = (
        <span className={cls} style={style}>
          {hhmm(report.actual)}
        </span>
      );
      if (late !== null) {
        varText = (
          <span className={cls} style={style}>
            {variation(late)}
          </span>
        );
      }
    } else if (ahead && hasRunning) {
      const booked = bookedMinutes(bookedRaw);
      if (forecastLate > 0 && booked !== null) {
        showedExpected = true;
        actual = (
          <span
            className="run-popup__expected"
            style={lateColour(bands, forecastLate)}
            title="Expected, if the current delay holds"
          >
            {minutesToClock(booked + forecastLate)}
          </span>
        );
      }
      varText = (
        <span className="run-popup__expected" style={lateColour(bands, Math.max(forecastLate, 0))}>
          {variation(Math.max(forecastLate, 0))}
        </span>
      );
    }
    const isHere = row.index === atIndex;
    const bookedPlatform = cleanPlatform(row.loc.platform);
    const platform =
      cleanPlatform(report?.platform) ??
      cleanPlatform(row.report?.platform) ??
      (isHere ? herePlatform : null) ??
      bookedPlatform;
    const platformChanged =
      kind !== "dep" && platform !== null && bookedPlatform !== null && platform !== bookedPlatform;
    return (
      <li
        key={`${row.loc.seqNo}${kind ?? ""}`}
        className={[
          "run-popup__stop",
          row.index <= lastReported && !isHere ? "run-popup__stop--passed" : "",
          row.isCall ? "" : "run-popup__stop--pass",
          isHere ? "run-popup__stop--here" : "",
          kind === "arr" ? "run-popup__stop--arr" : "",
          kind === "dep" ? "run-popup__stop--dep" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        aria-current={isHere && kind !== "dep" ? "location" : undefined}
      >
        <span className="run-popup__stop-name">
          {kind === "dep" ? null : placeName(row.loc.tiploc, row.loc.locationName)}
          {kind ? <span className="run-popup__stop-kind">{kind}</span> : null}
        </span>
        <span
          className={`run-popup__stop-platform${platformChanged ? " run-popup__stop-platform--changed" : ""}`}
          title={platformChanged ? `Booked platform ${bookedPlatform}` : undefined}
        >
          {kind === "dep" ? null : platform}
        </span>
        <span className="run-popup__stop-time">{formatTime(bookedRaw)}</span>
        {hasRunning ? <span className="run-popup__stop-time">{actual}</span> : null}
        {hasRunning ? <span className="run-popup__stop-var">{varText}</span> : null}
      </li>
    );
  });
  if (position && atIndex === null) {
    const at = lines.filter(({ row }) => row.index <= position.after).length;
    items.splice(
      at,
      0,
      <li key="now" className="run-popup__now">
        {position.text}
      </li>,
    );
  }

  return (
    <section className="run-popup__journey" aria-label="Journey">
      <div className="run-popup__journey-bar">
        <span className="run-popup__section-title">Calling points</span>
        {passCount > 0 ? (
          <button
            type="button"
            className="run-popup__link"
            aria-pressed={showPasses}
            onClick={() => setShowPasses((v) => !v)}
          >
            {showPasses
              ? "Hide passing points"
              : `Show ${passCount} passing point${passCount === 1 ? "" : "s"}`}
          </button>
        ) : null}
      </div>
      <div
        className={`run-popup__journey-head${hasRunning ? "" : " run-popup__journey-head--booked"}`}
        aria-hidden="true"
      >
        <span>Location</span>
        <span>Pl</span>
        <span>Book</span>
        {hasRunning ? <span>Act/Exp</span> : null}
        {hasRunning ? <span>Var</span> : null}
      </div>
      <ol className={`run-popup__stops${hasRunning ? "" : " run-popup__stops--booked"}`}>
        {earlierCount > 0 ? (
          <li className="run-popup__earlier">
            <button
              type="button"
              className="run-popup__link"
              onClick={() => setShowEarlier((v) => !v)}
            >
              {showEarlier
                ? "Hide earlier stops"
                : `${earlierCount} earlier stop${earlierCount === 1 ? "" : "s"}`}
            </button>
          </li>
        ) : null}
        {items}
      </ol>
      {showedExpected ? (
        <p className="run-popup__journey-foot">
          {estimated
            ? "Expected times assume the estimated delay holds"
            : "Expected times assume the delay holds"}
        </p>
      ) : null}
    </section>
  );
}

/** Where the train is (`trainPosition`). `atIndex` is the schedule row it is standing at or
 * passing, when it is at one; otherwise the train sits on the line after row `after`. */
export interface TrainPosition {
  text: string;
  after: number;
  atIndex?: number;
}

/**
 * 2026-10-30 (owner): where the train is, in place names only — never a berth or TD code.
 *
 * 2026-11-30 (owner: a train standing at Preston said "Near Preston"), in order:
 * 1. "At X" when the train's berth is drawn against a platform of station X (`platformTiploc`)
 *    and X is on its schedule — "Passing X" if it is booked to pass.
 * 2. "At X" when TRUST's last report is an arrival at X with no departure since, and X is drawn
 *    near the train's berth. (Not without the map agreeing: a missed departure report would
 *    otherwise leave a train "at" a station it left long ago.)
 * 3. "Near X" when a station or labelled place on the map close to the berth is on its schedule.
 * 4. Otherwise "Between A and B" from its last TRUST report and the next point of the schedule,
 *    passing points included — or "At B" when B was the end of the line.
 */
export function trainPosition(
  rows: ReadonlyArray<{
    index: number;
    isCall?: boolean;
    loc: {
      tiploc: string;
      locationName: string | null;
      running?: { arrival: unknown; departure: unknown } | null;
    };
  }>,
  lastReported: number,
  nearbyTiplocs: readonly string[],
  platformTiploc: string | null = null,
): TrainPosition | null {
  const nameOf = (row: (typeof rows)[number]) => placeName(row.loc.tiploc, row.loc.locationName);
  // A schedule can pass the same place twice: take the visit not yet behind the train.
  const visit = (tiploc: string) =>
    rows.find((r) => r.loc.tiploc === tiploc && r.index >= lastReported) ??
    rows.find((r) => r.loc.tiploc === tiploc);

  if (platformTiploc) {
    const row = visit(platformTiploc);
    if (row) {
      const passing = row.isCall === false;
      return {
        text: `${passing ? "Passing" : "At"} ${nameOf(row)}`,
        after: row.index,
        atIndex: row.index,
      };
    }
  }

  const last = lastReported >= 0 ? rows[lastReported] : undefined;
  if (
    last &&
    last.isCall !== false &&
    last.loc.running?.arrival &&
    !last.loc.running.departure &&
    nearbyTiplocs.includes(last.loc.tiploc)
  ) {
    return { text: `At ${nameOf(last)}`, after: last.index, atIndex: last.index };
  }

  for (const tiploc of nearbyTiplocs) {
    const row = visit(tiploc);
    if (row) {
      // Beside the last report when there is one; otherwise just before the place itself.
      return {
        text: `Near ${nameOf(row)}`,
        after: lastReported >= 0 ? lastReported : row.index - 1,
      };
    }
  }
  if (!last) return null;
  const to = rows[lastReported + 1];
  return to
    ? { text: `Between ${nameOf(last)} and ${nameOf(to)}`, after: lastReported }
    : { text: `At ${nameOf(last)}`, after: lastReported, atIndex: lastReported };
}

/** One row of the details list. */
function DetailRow({ term, children }: { term: string; children: ReactNode }): JSX.Element {
  return (
    <>
      <dt>{term}</dt>
      <dd>{children}</dd>
    </>
  );
}

/**
 * 2026-10-30 (popup redesign): everything technical — schedule, match, TRUST, the latest raw
 * report, revisions, candidates, garner's note — each row still sent only with its own `popup.*`
 * permission (Milestone 99). 2026-12-01: the Details tab of the new layout; the units are not
 * repeated here (owner: only behind Unit details).
 */
function TrainDetails({ data }: { data: CurrentRunResponse }): JSX.Element {
  const effective = data.effective;
  const hasRoute = effective ? "originTiploc" in effective : false;
  const rows: JSX.Element[] = [];
  // `popup.berth_codes` only (absent without it).
  if (data.occupancyEnteredAt !== undefined) {
    rows.push(
      <DetailRow key="entered" term="Entered berth">
        {formatIso(data.occupancyEnteredAt)}
      </DetailRow>,
    );
  }
  if (effective?.trainUid !== undefined && effective.stpIndicator !== undefined) {
    rows.push(
      <DetailRow key="schedule" term="Schedule">
        {effective.trainUid} · {STP_LABELS[effective.stpIndicator] ?? effective.stpIndicator}
      </DetailRow>,
    );
  }
  if (effective && data.matchBasis !== undefined) {
    rows.push(
      <DetailRow key="basis" term="Picked by">
        {data.matchBasis ? MATCH_BASIS_LABELS[data.matchBasis] : "—"}
      </DetailRow>,
    );
  }
  if (effective && hasRoute) {
    rows.push(
      <DetailRow key="operator" term="Operator">
        {effective.operatorCode ?? "—"}
      </DetailRow>,
      <DetailRow key="origin" term="Origin">
        {formatLocation(effective.originTiploc ?? null, effective.originName ?? null)}
        {effective.originChange ? changeSuffix(effective.originChange) : ""}
      </DetailRow>,
      <DetailRow key="destination" term="Destination">
        {formatLocation(effective.destinationTiploc ?? null, effective.destinationName ?? null)}
        {effective.destinationChange ? changeSuffix(effective.destinationChange) : ""}
      </DetailRow>,
    );
  }
  if (effective?.serviceCode !== undefined) {
    rows.push(
      <DetailRow key="service" term="Service code">
        {effective.serviceCode ?? "—"}
      </DetailRow>,
    );
  }
  if (effective?.activation) {
    const a = effective.activation;
    const change = effective.identityChange;
    rows.push(
      <DetailRow key="trust" term="TRUST ID">
        {a.trustId}
        {a.deduced ? " (deduced)" : ""}
        {change
          ? ` — now ${change.newTrustId} (changed ${formatIso(change.changedAt)})` +
            (change.previousHeadcode && change.newHeadcode
              ? ` — headcode ${change.previousHeadcode} → ${change.newHeadcode}`
              : "")
          : ""}
      </DetailRow>,
      <DetailRow key="activated" term="Activated">
        {formatIso(a.activatedAt)}
      </DetailRow>,
      <DetailRow key="toc" term="TOC">
        {a.tocId ?? "—"}
      </DetailRow>,
      <DetailRow key="wtt" term="WTT ID">
        {a.scheduleWttId ?? "—"}
      </DetailRow>,
    );
  }
  const m = effective?.latestMovement;
  if (m) {
    rows.push(
      <DetailRow key="report" term="Latest report">
        {m.eventKind.replace("_", " ")}
        {m.locName || m.locStanox ? ` at ${m.locName ?? m.locStanox}` : ""}
        {m.platform ? ` (platform ${m.platform})` : ""}
      </DetailRow>,
      <DetailRow key="when" term="When">
        {formatIso(m.actualTimestamp)}
      </DetailRow>,
      <DetailRow key="variation" term="Variation">
        {variationText(m)}
        {m.terminated ? " · terminated" : ""}
      </DetailRow>,
    );
  }

  const candidates = data.candidateSchedules;
  return (
    <section className="run-popup__details" aria-label="Details">
      {rows.length > 0 ? <dl>{rows}</dl> : null}
      {effective?.activation === null ? (
        <p className="map-inspector__note">No TRUST activation seen for this schedule today.</p>
      ) : null}
      {candidates ? (
        candidates.length > 0 ? (
          <>
            <p className="map-inspector__note">
              {candidates.length} schedule{candidates.length === 1 ? "" : "s"} match headcode{" "}
              {data.headcode} today:
            </p>
            <ul className="map-inspector__candidates">
              {candidates.map((candidate) => (
                <li key={candidate.scheduleId}>
                  {candidate.trainUid} ·{" "}
                  {STP_LABELS[candidate.stpIndicator] ?? candidate.stpIndicator}
                  {candidate.isEffective ? " — effective" : ""}
                  {candidate.activatedToday
                    ? ` — activated${candidate.activationDeduced ? " (deduced)" : ""} as ${
                        candidate.trustId
                      }`
                    : ""}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="map-inspector__note">
            No garner schedule matches headcode {data.headcode} today.
          </p>
        )
      ) : null}
      {data.note ? <p className="map-inspector__note">{data.note}</p> : null}
      <p className="run-popup__notice">
        For information only. Not official and not for safety-critical use.
      </p>
    </section>
  );
}

/** One end of the journey: its booked time, then "act" or "exp" only when that differs. */
function endTime(
  booked: string | null,
  report: LocationRunningReport | null,
  expectedLate: number | null,
  bands: ReadonlyArray<DelayBandDefinition>,
): ReactNode {
  const time = formatTime(booked);
  if (report && report.minutesLate !== null && report.minutesLate !== 0) {
    const cls = report.minutesLate > 0 ? "run-popup__late" : "run-popup__ontime";
    return (
      <>
        {time}{" "}
        <span className={cls} style={lateColour(bands, report.minutesLate)}>
          act {hhmm(report.actual)}
        </span>
      </>
    );
  }
  const minutes = bookedMinutes(booked);
  if (!report && expectedLate !== null && expectedLate > 0 && minutes !== null) {
    return (
      <>
        {time}{" "}
        <span className="run-popup__late" style={lateColour(bands, expectedLate)}>
          exp {minutesToClock(minutes + expectedLate)}
        </span>
      </>
    );
  }
  return time;
}

/**
 * 2026-12-01 (owner, five rounds of concepts; docs/IMPLEMENTATION_PLAN.md "Train panel, final
 * design"): headcode and operator; the two ends of the journey by name, each with its booked time
 * and "act"/"exp" only when different; the journey as one thin bar; where the train is and how
 * late, with the report under it; the units line; then Journey and Details tabs. Delay colour is
 * drawn (a top edge and the bar's fill) only while the map's Delay colours option is on.
 */
function TrainCard({
  data,
  nearbyTiplocs,
  platformTiploc,
  berthPlatform,
  delayColours,
  nowMs,
}: {
  data: CurrentRunResponse;
  nearbyTiplocs: readonly string[];
  platformTiploc: string | null;
  /** The platform the map shows the train's berth on (`platformAtBerth`), if any. */
  berthPlatform: string | null;
  delayColours: boolean;
  nowMs: number;
}): JSX.Element {
  const effective = data.effective;
  const hasRoute = effective ? "originTiploc" in effective : false;
  const operator = effective?.operatorCode
    ? (OPERATOR_NAMES[effective.operatorCode] ?? effective.operatorCode)
    : null;
  const units = data.unitAllocation ?? [];
  const currentLate =
    data.delay?.minutesLate ?? effective?.latestMovement?.variationMinutes ?? null;
  const { bands } = useDelayBandConfig();
  const edgeColour = delayColours
    ? (delayBandFor(bands, data.delay?.minutesLate)?.colour ?? null)
    : null;

  const rows = effective?.locations ? journeyRows(effective.locations) : [];
  let lastReported = -1;
  for (const row of rows) if (row.report) lastReported = row.index;
  const position = trainPosition(rows, lastReported, nearbyTiplocs, platformTiploc);
  const originRow = rows.find((row) => row.loc.locationType === "origin") ?? null;
  const destRow = [...rows].reverse().find((row) => row.loc.locationType === "destination") ?? null;
  const fraction = journeyProgress(
    rows,
    lastReported,
    position?.atIndex ?? null,
    currentLate,
    nowMs,
  );

  const here = position?.atIndex !== undefined ? rows[position.atIndex] : undefined;
  // 2026-12-01 (owner: in Preston platform 3, shown as its booked 6): where the map shows which
  // platform the train's berth is on, that beats the booking until TRUST reports one.
  const mapPlatform =
    here && platformTiploc !== null && here.loc.tiploc === platformTiploc ? berthPlatform : null;
  const herePlatform = here
    ? (cleanPlatform(here.report?.platform) ?? mapPlatform ?? cleanPlatform(here.loc.platform))
    : null;
  const where = position
    ? `${position.text}${herePlatform && here?.isCall ? `, platform ${herePlatform}` : ""}`
    : null;
  const lastRow = lastReported >= 0 ? rows[lastReported] : undefined;
  const detail =
    (data.delay ? estimateWorking(data.delay) : null) ??
    (lastRow
      ? journeyReportSentence(lastRow, lastRow.index !== position?.atIndex)
      : data.delay?.lastReport
        ? reportSentence(data.delay.lastReport)
        : null);
  // 2026-12-01 fix: "not identified" follows the match, not whether this viewer may see the
  // route — a matched train shown to a viewer without `popup.origin_destination` read "Train not
  // identified".
  const unidentified = data.matchStatus !== "matched";
  const [tab, setTab] = useState<"journey" | "details">(
    unidentified || rows.length === 0 ? "details" : "journey",
  );

  return (
    <>
      {edgeColour ? (
        <span className="run-popup__edge" style={{ background: edgeColour }} aria-hidden="true" />
      ) : null}
      <header className="run-popup__header">
        <div className="run-popup__meta">
          <span className="run-popup__headcode">{data.headcode}</span>
          {operator ? <span className="run-popup__operator">{operator}</span> : null}
        </div>
        {hasRoute ? (
          <div className="run-popup__ends">
            <div>
              <div className="run-popup__place">
                {placeName(effective?.originTiploc, effective?.originName)}
              </div>
              <div className="run-popup__end-time">
                {endTime(originRow?.booked ?? null, originRow?.report ?? null, null, bands)}
              </div>
            </div>
            <div className="run-popup__end--to">
              <div className="run-popup__place run-popup__route">
                {placeName(effective?.destinationTiploc, effective?.destinationName)}
              </div>
              <div className="run-popup__end-time">
                {endTime(destRow?.booked ?? null, destRow?.report ?? null, currentLate, bands)}
              </div>
            </div>
          </div>
        ) : unidentified ? (
          <div className="run-popup__place run-popup__route">
            {data.matchStatus === "ambiguous"
              ? "More than one possible train"
              : "Train not identified"}
          </div>
        ) : null}
        {fraction !== null && hasRoute ? (
          <JourneyStrip
            rows={rows}
            fraction={fraction}
            delayColours={delayColours}
            currentLate={currentLate}
          />
        ) : null}
        {where || data.delay || detail ? (
          <div className="run-popup__status">
            <div className="run-popup__status-line">
              <span className="run-popup__where">{where ?? "Position not known"}</span>
              {data.delay ? <Lateness delay={data.delay} coloured={delayColours} /> : null}
            </div>
            {detail ? <p className="run-popup__report">{detail}</p> : null}
          </div>
        ) : null}
        <UnitsLine units={units} />
      </header>

      <div className="run-popup__tabs" role="tablist">
        {(["journey", "details"] as const).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
          >
            {key === "journey" ? "Journey" : "Details"}
          </button>
        ))}
      </div>
      {tab === "journey" ? (
        rows.length > 0 ? (
          <JourneyList
            rows={rows}
            lastReported={lastReported}
            position={position}
            currentLate={currentLate}
            estimated={data.delay?.estimated ?? false}
            herePlatform={mapPlatform}
          />
        ) : (
          <p className="map-inspector__note">No calling points for this train.</p>
        )
      ) : (
        <TrainDetails data={data} />
      )}
    </>
  );
}

// ---- Original layout (viewers without `popup.new_layout`) ----

/** Milestone 97c (docs/adr/0021): the delay line every visitor sees, marked when estimated —
 * the original popup layout (viewers without `popup.new_layout`). */
function ClassicDelayLine({ delay }: { delay: PopupDelay | null | undefined }): JSX.Element | null {
  const { bands } = useDelayBandConfig();
  if (!delay) return null;
  const headline = lateness(delay.minutesLate) ?? "No delay information";
  const band = delayBandFor(bands, delay.minutesLate);
  const colours = band ? { fill: band.colour, stroke: delayStroke(band.colour) } : null;
  let detail: string | null = null;
  if (delay.estimated && delay.estimate) {
    const since = hhmm(delay.estimate.standingSince);
    detail = delay.estimate.carried
      ? "Held earlier and not reported since"
      : delay.estimate.basis === "timing_point"
        ? `Still here after its booked departure${since ? `; standing since ${since}` : ""}`
        : `Standing${since ? ` since ${since}` : ""}, longer than trains normally take here`;
    if (delay.lastReport) detail += `. Last report: ${lastReportText(delay.lastReport)}`;
  } else if (delay.lastReport) {
    detail = `Last report: ${lastReportText(delay.lastReport)}`;
  }
  return (
    <dl className="run-popup__delay">
      <dt>Delay</dt>
      <dd>
        {colours ? (
          <span
            className="map-page__delay-swatch"
            style={{ background: colours.fill, borderColor: colours.stroke }}
            aria-hidden="true"
          />
        ) : null}
        {delay.estimated ? <strong>Estimated </strong> : null}
        {delay.estimated ? headline.toLowerCase() : headline}
        {detail ? <span className="run-popup__delay-detail">{detail}</span> : null}
      </dd>
    </dl>
  );
}

/** Shared by both the full and reduced (anonymous) views — the API sends identical location
 * objects either way, so there's nothing to withhold here beyond the section already not
 * appearing for a non-matched/anonymous request at all. */
function ClassicLocationsTable({
  locations,
}: {
  locations: EffectiveLocation[];
}): JSX.Element | null {
  if (locations.length === 0) return null;
  return (
    <details className="map-inspector__schedule">
      <summary>Full schedule ({locations.length} calling points)</summary>
      <div className="map-inspector__schedule-scroll">
        <table>
          <thead>
            <tr>
              <th>Location</th>
              <th>Pl</th>
              <th colSpan={3}>Time</th>
              <th>Path/Line</th>
            </tr>
          </thead>
          <tbody>
            {locations.map((loc) => {
              const arrival = loc.arrivalPublic ?? loc.arrivalWorking;
              const departure = loc.departurePublic ?? loc.departureWorking;
              const isCall = arrival !== null || departure !== null;
              const muted = !isCall;
              const pathLine = [loc.path, loc.line].filter(Boolean).join("/");
              return (
                <tr key={loc.seqNo} className={muted ? "map-inspector__schedule-row--muted" : ""}>
                  <td>{formatLocation(loc.tiploc, loc.locationName)}</td>
                  <td>{loc.platform ?? ""}</td>
                  {isCall ? (
                    <>
                      <td className="map-inspector__schedule-time map-inspector__schedule-time--arrival">
                        {formatTime(arrival)}
                      </td>
                      <td className="map-inspector__schedule-arrow">→</td>
                      <td className="map-inspector__schedule-time map-inspector__schedule-time--departure">
                        {formatTime(departure)}
                      </td>
                    </>
                  ) : (
                    <td className="map-inspector__schedule-time" colSpan={3}>
                      {loc.passWorking !== null ? `pass ${formatTime(loc.passWorking)}` : "—"}
                    </td>
                  )}
                  <td className="map-inspector__schedule-pathline">{pathLine}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** Owner request (2026-09-13): real unit/stock allocation, shown to every visitor regardless of
 * login whenever garner has reported one for this train today. */
function UnitAllocationSection({
  unitAllocation,
}: {
  unitAllocation: UnitAllocationEntry[] | null;
}): JSX.Element | null {
  // Defensive: the API contract (docs/API_CONTRACT.md) always sends an array, but this popup
  // has no error boundary anywhere above it — a bug that ever regresses this to `null`/`undefined`
  // again should not blank the whole page (see currentRun.ts's own fix for the same 2026-09-14 bug).
  if (!unitAllocation || unitAllocation.length === 0) return null;
  return (
    <dl>
      <dt>Formation</dt>
      <dd>{unitAllocation.map((unit) => `${unit.unitNo} (${unit.fleetId})`).join(" + ")}</dd>
    </dl>
  );
}

/** The schedule rows the API sent (Milestone 99: each is a permission of its own). */
function ClassicEffectiveDetail({ data }: { data: CurrentRunResponse }): JSX.Element | null {
  const effective = data.effective;
  if (!effective) return null;
  const hasRoute = "originTiploc" in effective;
  return (
    <>
      <dl>
        {effective.trainUid !== undefined && effective.stpIndicator !== undefined ? (
          <>
            <dt>Schedule</dt>
            <dd>
              {effective.trainUid} · {STP_LABELS[effective.stpIndicator] ?? effective.stpIndicator}
            </dd>
          </>
        ) : null}
        {data.matchBasis !== undefined ? (
          <>
            <dt>Picked by</dt>
            <dd>{data.matchBasis ? MATCH_BASIS_LABELS[data.matchBasis] : "—"}</dd>
          </>
        ) : null}
        {hasRoute ? (
          <>
            <dt>Operator</dt>
            <dd>{effective.operatorCode ?? "—"}</dd>
          </>
        ) : null}
        {effective.serviceCode !== undefined ? (
          <>
            <dt>Service code</dt>
            <dd>{effective.serviceCode ?? "—"}</dd>
          </>
        ) : null}
        {hasRoute ? (
          <>
            <dt>Origin</dt>
            <dd>
              {formatLocation(effective.originTiploc ?? null, effective.originName ?? null)}
              {effective.originChange ? changeSuffix(effective.originChange) : ""}
            </dd>
            <dt>Destination</dt>
            <dd>
              {formatLocation(
                effective.destinationTiploc ?? null,
                effective.destinationName ?? null,
              )}
              {effective.destinationChange ? changeSuffix(effective.destinationChange) : ""}
            </dd>
          </>
        ) : null}
      </dl>

      {effective.activation ? (
        <dl>
          <dt>TRUST ID</dt>
          <dd>
            {effective.activation.trustId}
            {effective.activation.deduced ? " (deduced)" : ""}
            {effective.identityChange
              ? ` — now ${effective.identityChange.newTrustId} (changed ${formatIso(effective.identityChange.changedAt)})` +
                (effective.identityChange.previousHeadcode && effective.identityChange.newHeadcode
                  ? ` — headcode ${effective.identityChange.previousHeadcode} → ${effective.identityChange.newHeadcode}`
                  : "")
              : ""}
          </dd>
          <dt>Activated</dt>
          <dd>{formatIso(effective.activation.activatedAt)}</dd>
          <dt>TOC</dt>
          <dd>{effective.activation.tocId ?? "—"}</dd>
          <dt>WTT ID</dt>
          <dd>{effective.activation.scheduleWttId ?? "—"}</dd>
        </dl>
      ) : effective.activation === null ? (
        <p className="map-inspector__note">No TRUST activation seen for this schedule today.</p>
      ) : null}

      {effective.latestMovement ? (
        <dl>
          <dt>Latest report</dt>
          <dd>
            {effective.latestMovement.eventKind.replace("_", " ")}
            {effective.latestMovement.locName || effective.latestMovement.locStanox
              ? ` at ${effective.latestMovement.locName ?? effective.latestMovement.locStanox}`
              : ""}
            {effective.latestMovement.platform
              ? ` (platform ${effective.latestMovement.platform})`
              : ""}
          </dd>
          <dt>When</dt>
          <dd>{formatIso(effective.latestMovement.actualTimestamp)}</dd>
          <dt>Variation</dt>
          <dd>
            {variationText(effective.latestMovement)}
            {effective.latestMovement.terminated ? " · terminated" : ""}
          </dd>
        </dl>
      ) : null}

      {effective.locations ? <ClassicLocationsTable locations={effective.locations} /> : null}
    </>
  );
}

/** The original popup body (before 2026-10-30), kept for viewers without `popup.new_layout`. */
function ClassicTrainCard({ data }: { data: CurrentRunResponse }): JSX.Element {
  return (
    <>
      <dl>
        <dt>Headcode</dt>
        <dd>{data.headcode}</dd>
        {data.occupancyEnteredAt !== undefined ? (
          <>
            <dt>Entered</dt>
            <dd>{formatIso(data.occupancyEnteredAt)}</dd>
          </>
        ) : null}
      </dl>

      <ClassicDelayLine delay={data.delay} />

      {data.note ? <p className="map-inspector__note">{data.note}</p> : null}
      <ClassicEffectiveDetail data={data} />

      <UnitAllocationSection unitAllocation={data.unitAllocation} />

      {data.candidateSchedules ? (
        data.candidateSchedules.length > 0 ? (
          <>
            <p className="map-inspector__note">
              {data.candidateSchedules.length} schedule
              {data.candidateSchedules.length === 1 ? "" : "s"} match headcode {data.headcode}{" "}
              today:
            </p>
            <ul className="map-inspector__candidates">
              {data.candidateSchedules.map((candidate) => (
                <li key={candidate.scheduleId}>
                  {candidate.trainUid} ·{" "}
                  {STP_LABELS[candidate.stpIndicator] ?? candidate.stpIndicator}
                  {candidate.isEffective ? " — effective" : ""}
                  {candidate.activatedToday
                    ? ` — activated${candidate.activationDeduced ? " (deduced)" : ""} as ${
                        candidate.trustId
                      }`
                    : ""}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="map-inspector__note">
            No garner schedule matches headcode {data.headcode} today.
          </p>
        )
      ) : null}
    </>
  );
}

function memberKey(member: RunPopupMember): string {
  return `${member.tdArea}|${member.berth}`;
}

interface MemberState {
  data: CurrentRunResponse | null;
  error: string | null;
  /** `null` = first fetch still in flight. */
  occupied: boolean | null;
}

/**
 * 2026-12-01 (owner: trains "drop into ambiguous when stepping, then rematch"): after a step the
 * server identifies the train in its new berth by inheriting the old berth's link, written by
 * `run-lineage-daemon` once the history projector has the step — a median 2 s later on production,
 * but up to a minute at worst. Asked in that gap, a berth with no SMART coverage answers from the
 * headcode alone: ambiguous. The popup only follows a train when exactly one berth on the map shows
 * its headcode (`followTrain`, the same physical evidence `step_chain` rests on), so for that same
 * headcode it keeps showing the identification it already had until the server catches up — never
 * longer than this, after which the server's own answer (genuine ambiguity included) shows.
 */
export const CARRY_MATCH_MS = 90_000;

const LOST_TEXT: Record<NonNullable<FollowResult["lost"]>, string> = {
  gone: "This train has gone out of view of the map. Showing what was last known; the popup picks it up again if it reappears.",
  ambiguous:
    "More than one train on the map shows this headcode, so the popup can't tell which is this one. Showing what was last known.",
};

/** One member's fetched-and-settled detail, pure display — no fetching of its own. Split out from
 * the fetch loop (now owned by `RunPopup` itself, one effect for every member) so a combined
 * berth's members never double-fetch and the "don't show the shell until everything has settled"
 * gate can live in one place. */
function RunPopupMemberSection({
  tdArea,
  berth,
  showHeading,
  nearbyTiplocs,
  platformTiploc,
  berthPlatform,
  newLayout,
  delayColours,
  nowMs,
  state,
}: {
  tdArea: string;
  berth: string;
  showHeading: boolean;
  nearbyTiplocs: readonly string[];
  platformTiploc: string | null;
  berthPlatform: string | null;
  newLayout: boolean;
  delayColours: boolean;
  nowMs: number;
  state: MemberState;
}): JSX.Element | null {
  if (!state.occupied) return null;
  const { data, error } = state;
  return (
    <div className="map-inspector__member">
      {showHeading ? (
        <p className="map-inspector__member-heading">
          {tdArea} {berth}
        </p>
      ) : null}
      {error ? <p className="app-error">{error}</p> : null}
      {!error && data ? (
        newLayout ? (
          <TrainCard
            data={data}
            nearbyTiplocs={nearbyTiplocs}
            platformTiploc={platformTiploc}
            berthPlatform={berthPlatform}
            delayColours={delayColours}
            nowMs={nowMs}
          />
        ) : (
          <ClassicTrainCard data={data} />
        )
      ) : null}
    </div>
  );
}

export function RunPopup({
  elementId,
  displayName,
  tdArea,
  berth,
  members,
  atIso = null,
  lost = null,
  nearbyTiplocs = [],
  platformTiploc = null,
  berthPlatform = null,
  delayColours = false,
  onClose,
}: RunPopupProps): JSX.Element | null {
  const resolvedMembers = members && members.length > 0 ? members : [{ tdArea, berth }];
  const membersKey = resolvedMembers.map(memberKey).join(",");
  const [statesByKey, setStatesByKey] = useState<Record<string, MemberState>>({});
  // The most recent matched answer, for carrying a followed train across a step (`CARRY_MATCH_MS`).
  const [lastMatched, setLastMatched] = useState<{
    headcode: string;
    data: CurrentRunResponse;
    at: number;
  } | null>(null);
  // Frozen per berth — see `atIso`'s own doc comment for why this doesn't follow the clock. When
  // the train steps to another berth the instant is taken afresh, during that render.
  const [frozen, setFrozen] = useState({ key: membersKey, atIso });
  if (frozen.key !== membersKey) setFrozen({ key: membersKey, atIso });
  const frozenAtIso = frozen.key === membersKey ? frozen.atIso : atIso;
  const isHistorical = frozenAtIso !== null;
  // The members last shown in full. Kept on screen while a step's new berth is first fetched, so
  // a step changes the popup's contents in place instead of blanking it.
  const [shownMembers, setShownMembers] = useState<RunPopupMember[] | null>(null);
  const paused = lost !== null;
  const [expanded, setExpanded] = useState(false);
  // 2026-10-30 (owner): the redesigned popup is its own permission; without it, the original.
  const can = useCan();
  const newLayout = can("popup.new_layout");
  // 2026-10-30 (owner): berth names and TD/berth codes only with `popup.berth_codes`.
  const showBerths = can("popup.berth_codes");

  useEffect(() => {
    let cancelled = false;

    function fetchMember(member: RunPopupMember): void {
      const key = memberKey(member);
      const query = frozenAtIso === null ? "" : `?at=${encodeURIComponent(frozenAtIso)}`;
      fetch(
        `/api/v1/td/areas/${encodeURIComponent(member.tdArea)}/berths/${encodeURIComponent(member.berth)}/current-run${query}`,
      )
        .then(async (response) => {
          if (response.status === 404) {
            // Owner request (2026-09-13): a 404 here always means "nothing to show for this
            // member" — either it genuinely isn't occupied any more, or (anonymous,
            // `NO_PUBLIC_DETAIL`) the match isn't solid enough to show publicly. This member's
            // own section just omits itself; the whole popup closes only once every member does.
            // 2026-10-30: once shown, a member keeps its last answer — the train has usually just
            // stepped, and the map moves the popup after it (`followTrain`).
            if (!cancelled) {
              setStatesByKey((prev) =>
                prev[key]?.data
                  ? prev
                  : { ...prev, [key]: { data: null, error: null, occupied: false } },
              );
            }
            return null;
          }
          if (!response.ok) throw new Error(`Failed to load run detail (${response.status})`);
          return (await response.json()) as CurrentRunResponse;
        })
        .then((body) => {
          if (!cancelled && body) {
            if (body.matchStatus === "matched" && frozenAtIso === null) {
              setLastMatched({ headcode: body.headcode, data: body, at: Date.now() });
            }
            setStatesByKey((prev) => ({
              ...prev,
              [key]: { data: body, error: null, occupied: true },
            }));
          }
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setStatesByKey((prev) => ({
              ...prev,
              [key]: {
                data: null,
                error: err instanceof Error ? err.message : "Failed to load run detail",
                occupied: true, // shown, not silently dropped — a genuine fetch failure is worth surfacing
              },
            }));
          }
        });
    }

    // A lost popup keeps what it has: asking about its last berth now would describe whichever
    // train has since entered it.
    if (paused) {
      return () => {
        cancelled = true;
      };
    }
    for (const member of resolvedMembers) fetchMember(member);
    // Milestone 57: a historical answer can't change — the occupancy and its run link are
    // settled facts about a past instant, so polling would re-fetch identical rows forever. The
    // poll exists only because garner's mirror advances every ~20s underneath a *live* berth.
    if (isHistorical) {
      return () => {
        cancelled = true;
      };
    }
    const intervalId = setInterval(() => {
      for (const member of resolvedMembers) fetchMember(member);
    }, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
    // resolvedMembers/fetchMember are recreated every render — membersKey is the stable,
    // content-based dependency that actually decides when to restart polling (this project has
    // no react-hooks/exhaustive-deps lint rule configured to flag the omission). frozenAtIso and
    // isHistorical change only with membersKey, so they add nothing to restart on.
  }, [membersKey, paused]);

  const allSettled = resolvedMembers.every((m) => statesByKey[memberKey(m)] !== undefined);
  const anyOccupied = resolvedMembers.some((m) => statesByKey[memberKey(m)]?.occupied);
  const ready = allSettled && anyOccupied;

  useEffect(() => {
    if (ready) setShownMembers(resolvedMembers);
    // Only on reaching a fully answered member set, not for each render's fresh array.
  }, [ready, membersKey]);

  useEffect(() => {
    // Nothing to show where it was opened. After a step, the new berth not answering (a public
    // viewer's match there not being solid enough) leaves the previous berth's detail up instead.
    if (allSettled && !anyOccupied && shownMembers === null) onClose();
  }, [allSettled, anyOccupied, shownMembers, onClose]);

  // While every member's very first fetch is still in flight, render nothing at all rather than
  // a popup shell that might immediately vanish again. A non-solid public match 404s — usually
  // within well under a second — and a title bar + "Loading…" that flashes open then closes reads
  // as the popup being broken, not as "nothing to show" (reported against PX 0218/0214,
  // 2026-09-14). Once every member has settled, later poll ticks never make this go back to
  // false, so this only ever hides the opening frame, not a refresh.
  const displayMembers = ready ? resolvedMembers : shownMembers;
  if (!displayMembers) return null;
  // Where the journey bar puts the train: the playback instant, else now (re-read on each poll).
  const nowMs = frozenAtIso !== null ? Date.parse(frozenAtIso) : Date.now();

  return (
    <div
      role="status"
      className={[
        "map-inspector",
        "map-inspector--run",
        newLayout ? "map-inspector--new" : "map-inspector--classic",
        expanded ? "map-inspector--expanded" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {/* 2026-12-01 (owner): no "Following" label — following the train is simply what the panel
          does. With no berth codes and no playback instant to name, the bar is only the close
          button (and the phone's drag handle). */}
      <div
        className={`map-inspector__title${
          newLayout && !showBerths && frozenAtIso === null ? " map-inspector__title--quiet" : ""
        }`}
      >
        {/* 2026-10-30: on a phone the popup is a sheet along the bottom of the map, showing the
            train's header until this handle opens it to the full height. Hidden on wider screens. */}
        {newLayout ? (
          <button
            type="button"
            className="map-inspector__handle"
            aria-label={expanded ? "Show less" : "Show more"}
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          />
        ) : null}
        <span className="map-inspector__berth">
          {showBerths
            ? displayName || elementId
            : newLayout
              ? null
              : displayMembers
                  .map((m) => statesByKey[memberKey(m)]?.data?.headcode)
                  .filter(Boolean)
                  .join(" / ")}
          {showBerths && displayMembers.length === 1 ? (
            <span className="map-inspector__subtitle">
              {" "}
              · {displayMembers[0]!.tdArea} {displayMembers[0]!.berth}
            </span>
          ) : null}
          {/* Milestone 57: name the instant this describes. Without it a frozen popup is
              indistinguishable from a live one that has stopped updating. */}
          {frozenAtIso !== null ? (
            <span className="map-inspector__subtitle"> · at {formatLondonClock(frozenAtIso)}</span>
          ) : null}
        </span>
        <button type="button" className="map-inspector__close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="map-inspector__body">
        {lost ? <p className="map-inspector__lost">{LOST_TEXT[lost]}</p> : null}
        {displayMembers.map((member) => {
          const fetched = statesByKey[memberKey(member)];
          if (!fetched) return null;
          const carry =
            !isHistorical &&
            lastMatched !== null &&
            fetched.data !== null &&
            fetched.data.matchStatus !== "matched" &&
            fetched.data.headcode === lastMatched.headcode &&
            nowMs - lastMatched.at < CARRY_MATCH_MS;
          const state = carry ? { ...fetched, data: lastMatched.data } : fetched;
          return (
            <RunPopupMemberSection
              key={memberKey(member)}
              tdArea={member.tdArea}
              berth={member.berth}
              showHeading={showBerths && displayMembers.length > 1}
              nearbyTiplocs={nearbyTiplocs}
              platformTiploc={platformTiploc}
              berthPlatform={berthPlatform}
              delayColours={delayColours}
              nowMs={nowMs}
              newLayout={newLayout}
              state={state}
            />
          );
        })}
      </div>
    </div>
  );
}
