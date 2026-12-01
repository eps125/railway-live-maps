import type { Queryable } from "./checkpoint.js";

/**
 * 2026-12-01 (owner, docs/adr/0006 addendum "Authored station berths"): the map-authored station
 * berths — a berth element's `stationId` (or `crs`) hook from ADR 0004 D6 — as position evidence
 * for the run resolver where SMART has nothing for a berth.
 *
 * Why: SMART lags resignalling. At Euston, Network Rail's SMART covers only the arrival (X0nn)
 * and departure (A0nn) berths; the 52 other platform-area berths TD reports trains standing in
 * (B/C/P/Q) have no SMART rows at all, so a train set up in a platform was matched by headcode
 * alone — nationwide — and came back ambiguous.
 *
 * The index is read from the currently effective published map versions — only published maps
 * (CLAUDE.md rule 11: published versions are what is live; drafts never feed resolution). It
 * never limits ingestion or resolution anywhere a map doesn't reach (rule 17): a berth with no
 * authored station simply has no entry and behaves exactly as before.
 *
 * Cost: every live map's compiled bundle together is ~1 MB (17 versions on 2026-12-01, 18 ms to
 * read). Read once per `CACHE_MS` per process and turned into a small in-memory map, never per
 * resolution. A map published since the last load takes effect within `CACHE_MS`.
 */
export const STATION_BERTH_CACHE_MS = 5 * 60_000;

interface BundleLike {
  berthBindingIndex?: Record<string, string>;
  elementsById?: Record<
    string,
    { type?: string; stationId?: string; crs?: string; tiploc?: string }
  >;
}

/** `tdArea|berth` → the TIPLOCs of the station its map element is authored as part of. Pure.
 * A berth bound on several maps (shared modules) gets the union. A station given only by CRS
 * resolves through `tiplocsByCrs` (a CRS can carry more than one TIPLOC). */
export function buildStationBerthIndex(
  bundles: readonly BundleLike[],
  tiplocsByCrs: ReadonlyMap<string, readonly string[]>,
): Map<string, string[]> {
  const out = new Map<string, Set<string>>();
  for (const bundle of bundles) {
    const elements = bundle.elementsById ?? {};
    for (const [key, elementId] of Object.entries(bundle.berthBindingIndex ?? {})) {
      const berth = elements[elementId];
      if (!berth || berth.type !== "berth") continue;
      const station = berth.stationId ? elements[berth.stationId] : undefined;
      let tiplocs: readonly string[] = [];
      if (station?.type === "station" && station.tiploc) tiplocs = [station.tiploc];
      else {
        const crs = (station?.type === "station" ? station.crs : undefined) ?? berth.crs;
        if (crs) tiplocs = tiplocsByCrs.get(crs) ?? [];
      }
      if (tiplocs.length === 0) continue;
      const set = out.get(key) ?? new Set<string>();
      for (const tiploc of tiplocs) set.add(tiploc);
      out.set(key, set);
    }
  }
  return new Map([...out].map(([key, set]) => [key, [...set].sort()]));
}

/** CRS codes an index will need resolving, so they can be fetched in one query. Pure. */
function crsNeeded(bundles: readonly BundleLike[]): string[] {
  const needed = new Set<string>();
  for (const bundle of bundles) {
    const elements = bundle.elementsById ?? {};
    for (const elementId of Object.values(bundle.berthBindingIndex ?? {})) {
      const berth = elements[elementId];
      if (!berth || berth.type !== "berth") continue;
      const station = berth.stationId ? elements[berth.stationId] : undefined;
      if (station?.type === "station" && station.tiploc) continue;
      const crs = (station?.type === "station" ? station.crs : undefined) ?? berth.crs;
      if (crs) needed.add(crs);
    }
  }
  return [...needed];
}

export async function loadStationBerthIndex(pool: Queryable): Promise<Map<string, string[]>> {
  const { rows } = await pool.query<{ bundle: BundleLike }>(
    `select compiled_runtime_bundle as bundle from map_version
     where effective_from <= now() and (effective_to is null or effective_to > now())`,
  );
  const bundles = rows.map((row) => row.bundle);
  const crs = crsNeeded(bundles);
  const tiplocsByCrs = new Map<string, string[]>();
  if (crs.length > 0) {
    const result = await pool.query<{ crs: string; tiploc: string }>(
      `select crs, tiploc from location_reference where crs = any($1::text[])`,
      [crs],
    );
    for (const row of result.rows) {
      const list = tiplocsByCrs.get(row.crs) ?? [];
      list.push(row.tiploc);
      tiplocsByCrs.set(row.crs, list);
    }
  }
  return buildStationBerthIndex(bundles, tiplocsByCrs);
}

let cached: { index: Map<string, string[]>; loadedAt: number } | null = null;
let loading: Promise<Map<string, string[]>> | null = null;

/** The authored station TIPLOCs for one berth, from the cached index (empty when none). */
export async function stationBerthTiplocs(
  pool: Queryable,
  tdArea: string,
  berth: string,
  nowMs: number = Date.now(),
): Promise<string[]> {
  if (!cached || nowMs - cached.loadedAt >= STATION_BERTH_CACHE_MS) {
    loading ??= loadStationBerthIndex(pool)
      .then((index) => {
        cached = { index, loadedAt: Date.now() };
        return index;
      })
      .finally(() => {
        loading = null;
      });
    try {
      await loading;
    } catch (error) {
      // A failed reload keeps the last good index rather than dropping every station berth.
      if (!cached) throw error;
    }
  }
  return cached?.index.get(`${tdArea}|${berth}`) ?? [];
}

/** Tests only: forget the cached index. */
export function resetStationBerthCache(): void {
  cached = null;
  loading = null;
}
