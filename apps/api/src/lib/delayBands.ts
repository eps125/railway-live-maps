import type { Pool } from "pg";
import { findMapDelaysAt } from "@railway/database";
import type { BerthDelay } from "@railway/protocol";
import type { CompiledMapBundle } from "@railway/map-schema";

/**
 * Milestone 82: every berth on a map whose train's lateness is known at `at` — the WebSocket snapshot's `delays`
 * (live), and `GET /api/v1/maps/:slug/delays` (live or `?at=` for playback).
 *
 * ADR 0023: carries each train's minutes late (its latest TRUST report, or the held-train
 * estimate); the browser picks the band from the admin's current configuration. Nothing here
 * matches a timetable, so the cost is a few index lookups per occupied, linked berth and nothing
 * at all per berth step. See
 * `findMapDelaysAt` for exactly which berths qualify.
 */
export async function computeDelayBands(
  pool: Pool,
  bundle: CompiledMapBundle,
  at: Date,
): Promise<BerthDelay[]> {
  const berths = Object.keys(bundle.berthBindingIndex).map((key) => {
    const [tdArea, berth] = key.split("|");
    return { tdArea: tdArea ?? "", berth: berth ?? "" };
  });
  const rows = await findMapDelaysAt(pool, berths, at);

  const delays: BerthDelay[] = [];
  for (const row of rows) {
    if (row.minutesLate === null) continue;
    const elementId = bundle.berthBindingIndex[`${row.tdArea}|${row.berth}`];
    if (!elementId) continue;
    delays.push({
      runKey: row.runKey,
      elementId,
      description: row.description,
      band: row.band as BerthDelay["band"],
      minutesLate: row.minutesLate,
      matchConfidence: row.matchConfidence,
      ...(row.estimated ? { estimated: true } : {}),
    });
  }
  return delays;
}
