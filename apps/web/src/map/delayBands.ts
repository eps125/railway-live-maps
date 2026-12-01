import { useEffect, useState } from "react";
import { delayBandFor, legacyMinutesForBand, type DelayBandDefinition } from "@railway/domain";
import type { BerthDelay } from "@railway/protocol";
import type { BerthState } from "./types.js";

export type { BerthDelay };

/** ADR 0023: a configured delay band's id (`DelayBandDefinition.id`). The map's berths carry only
 * this; its colours come from CSS custom properties (`delayBandCssVars`). */
export type DelayBand = string;

export interface MapDelaysResponse {
  mapSlug: string;
  mapVersion: number;
  asOf: string;
  mode: "live" | "historical";
  delays: BerthDelay[];
}

/** ADR 0023: how late a delay entry says its train is. A server from before `minutesLate` sends
 * only Milestone 82's band name; that band's lower bound stands in for it. */
export function delayMinutes(delay: Pick<BerthDelay, "minutesLate" | "band">): number | null {
  return delay.minutesLate !== undefined ? delay.minutesLate : legacyMinutesForBand(delay.band);
}

/**
 * Which drawn berth gets which band. A band is only re-stated when openrail-eps reports on the
 * train (owner, 2026-09-29: nothing is looked up per berth step), while the train keeps stepping
 * between reports, so:
 *
 *   - a berth still showing the description the band was given for keeps it;
 *   - a band whose berth no longer shows its description follows that description to the berth
 *     now showing it — but only when exactly one berth on the map shows it and exactly one band
 *     was given for it. This is a display carry-forward in the browser only (the train's next
 *     report re-states it where it really is); if a description is on more than one berth,
 *     nothing is carried and those berths stay in the normal colour, rather than guessing which
 *     train is which (CLAUDE.md rule 5).
 */
export function matchDelayBands(
  delays: ReadonlyArray<BerthDelay>,
  berths: Record<string, BerthState>,
  /** ADR 0023: the configured bands in force; each delay's minutes are banded with these. */
  bands: ReadonlyArray<DelayBandDefinition>,
): Record<string, DelayBand> {
  const result: Record<string, DelayBand> = {};
  if (delays.length === 0) return result;

  const berthsShowing = new Map<string, string[]>();
  for (const [elementId, state] of Object.entries(berths)) {
    if (!state.description) continue;
    const list = berthsShowing.get(state.description) ?? [];
    list.push(elementId);
    berthsShowing.set(state.description, list);
  }
  const bandsFor = new Map<string, BerthDelay[]>();
  for (const delay of delays) {
    const list = bandsFor.get(delay.description) ?? [];
    list.push(delay);
    bandsFor.set(delay.description, list);
  }

  for (const delay of delays) {
    const band = delayBandFor(bands, delayMinutes(delay));
    if (!band) continue;
    if (berths[delay.elementId]?.description === delay.description) {
      result[delay.elementId] = band.id;
      continue;
    }
    const showing = berthsShowing.get(delay.description) ?? [];
    const given = bandsFor.get(delay.description) ?? [];
    if (showing.length === 1 && given.length === 1) result[showing[0]!] = band.id;
  }
  return result;
}

/**
 * Milestone 82: playback's delay bands for `slug` while `enabled`, asked once per minute of the
 * playback clock (the server answers per whole minute, from recorded band changes — never
 * recomputed from TRUST). The live map doesn't use this: its bands arrive on the WebSocket.
 * Failures are quiet: the map keeps its last answer until the next minute's.
 */
export function useDelayBands(slug: string, enabled: boolean, atIso: string): BerthDelay[] {
  const [delays, setDelays] = useState<BerthDelay[]>([]);
  const atMinute = Math.floor(Date.parse(atIso) / 60_000);

  useEffect(() => {
    if (!enabled) {
      setDelays([]);
      return;
    }
    let cancelled = false;
    const url = `/api/v1/maps/${slug}/delays?at=${new Date(atMinute * 60_000).toISOString()}`;
    async function load(): Promise<void> {
      try {
        const response = await fetch(url);
        if (!response.ok) return;
        const body = (await response.json()) as MapDelaysResponse;
        if (!cancelled) setDelays(body.delays);
      } catch {
        /* quiet: keep the last answer until the next one arrives */
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [slug, enabled, atMinute]);

  return delays;
}
