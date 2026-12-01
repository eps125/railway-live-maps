import { shownDescription, type BerthInfo } from "./liveCells.js";
import type { BerthState } from "./types.js";

/** The train an open run popup is showing: the berth it was last seen in, and the headcode it
 * showed there when the popup was opened (or last followed). */
export interface FollowedTrain {
  elementId: string;
  headcode: string | null;
}

/** Where the popup's train is now. `lost` says the popup can no longer tell: `gone` when no berth
 * on the map shows the headcode (stepped off the map, or into an unmapped gap), `ambiguous` when
 * more than one does. A lost popup keeps showing what it last knew and stops asking the API. */
export interface FollowResult {
  elementId: string;
  lost: "gone" | "ambiguous" | null;
}

/**
 * 2026-10-30 (owner request): a popup is sticky — when its train steps, it moves with it rather
 * than closing. The train is followed by its headcode, with the same rule the delay colours use
 * to carry a band forward (`matchDelayBands`): it moves to another berth only when exactly one
 * berth on the map shows that headcode. Two berths showing it is never resolved by guessing
 * which train is which (CLAUDE.md rule 5); the popup says so and waits until only one does.
 * Uses what each berth *shows* (`shownDescription`), so an inhibited fringe twin never counts as
 * a second sighting.
 */
export function followTrain(
  followed: FollowedTrain,
  berths: Record<string, BerthState>,
  info: BerthInfo,
): FollowResult {
  const { elementId, headcode } = followed;
  if (!headcode) return { elementId, lost: null };
  const here = info.berths.get(elementId);
  if (here && shownDescription(here, berths) === headcode) return { elementId, lost: null };
  const showing: string[] = [];
  for (const [id, berth] of info.berths) {
    if (shownDescription(berth, berths) === headcode) showing.push(id);
  }
  if (showing.length === 1) return { elementId: showing[0]!, lost: null };
  return { elementId, lost: showing.length === 0 ? "gone" : "ambiguous" };
}

/** How far (map units) a station or labelled place may be from the train's berth to count as
 * "near" it: about four berth cells, so a station's name, drawn over its platforms, reaches the
 * berths along them. */
export const NEAR_PLACE_DISTANCE = 400;

/**
 * 2026-10-30 (owner): the places on the map near the popup's train, for the journey to say where
 * it is in place names rather than berth codes — the TIPLOCs of station and label elements that
 * carry one, within `NEAR_PLACE_DISTANCE` of `point` (the berth's centre), nearest first.
 */
export function nearbyPlaceTiplocs(
  point: { x: number; y: number },
  elements: Iterable<{ type: string; x?: number; y?: number; tiploc?: string }>,
  maxDistance = NEAR_PLACE_DISTANCE,
): string[] {
  const found: Array<{ tiploc: string; distance: number }> = [];
  for (const element of elements) {
    if (element.type !== "station" && element.type !== "label") continue;
    if (!element.tiploc || element.x === undefined || element.y === undefined) continue;
    const distance = Math.hypot(element.x - point.x, element.y - point.y);
    if (distance <= maxDistance) found.push({ tiploc: element.tiploc, distance });
  }
  found.sort((a, b) => a.distance - b.distance);
  return [...new Set(found.map((f) => f.tiploc))];
}

/** How far (map units) a station's name may be from a platform for that platform to be its: a
 * big station's name sits above the top platform, so the bottom one can be ~500 below it. */
export const PLATFORM_STATION_DISTANCE = 700;

type PlaceElement = {
  type: string;
  x?: number;
  y?: number;
  tiploc?: string;
  text?: string;
  arrow?: string;
  points?: ReadonlyArray<{ x: number; y: number }>;
};

/**
 * 2026-11-30 (owner: a train standing at Preston said "Near Preston"): the station whose platform
 * the train's berth is drawn against. A platform berth sits on a track whose platform edge is 5
 * units off it, so its box touches or overlaps the platform's; the next track out, with no platform
 * face, is 20+ units clear. The station is the nearest station element with a TIPLOC to that
 * platform.
 *
 * 2026-12-01 (owner: a train in Preston platform 3 with no TRUST report yet showed its booked
 * platform 6): also which platform it is, read from the map's platform numbers (ADR 0005 E3) on
 * that platform — the face the berth is on decides between an island's two numbers: the lowest
 * number when the berth is above the platform, the highest when below. A number whose arrow
 * points the other way (it names the other face) is never picked.
 */
export function platformAtBerth(
  rect: { x: number; y: number; width: number; height: number },
  elements: Iterable<PlaceElement>,
  maxDistance = PLATFORM_STATION_DISTANCE,
): { tiploc: string | null; platform: string | null } | null {
  const all = [...elements];
  const stations = all.filter(
    (e): e is PlaceElement & { x: number; tiploc: string } =>
      e.type === "station" && !!e.tiploc && e.x !== undefined,
  );
  const numbers = all.filter(
    (e): e is PlaceElement & { x: number; y: number; text: string } =>
      e.type === "platformNumber" && !!e.text && e.x !== undefined && e.y !== undefined,
  );
  let touched: { left: number; right: number; top: number; bottom: number } | null = null;
  for (const element of all) {
    if (element.type !== "platform" || !element.points || element.points.length === 0) continue;
    const xs = element.points.map((p) => p.x);
    const ys = element.points.map((p) => p.y);
    const box = {
      left: Math.min(...xs),
      right: Math.max(...xs),
      top: Math.min(...ys),
      bottom: Math.max(...ys),
    };
    // Most of the berth alongside the platform, and its box touching the platform's.
    const overlapX = Math.min(box.right, rect.x + rect.width) - Math.max(box.left, rect.x);
    const gapY = Math.max(box.top - (rect.y + rect.height), rect.y - box.bottom);
    if (overlapX >= rect.width / 2 && gapY <= 2) {
      touched = box;
      break;
    }
  }
  if (!touched) return null;

  const cx = (touched.left + touched.right) / 2;
  const cy = (touched.top + touched.bottom) / 2;
  let tiploc: string | null = null;
  let bestDistance = Infinity;
  for (const station of stations) {
    const distance = Math.hypot(station.x - cx, (station.y ?? 0) - cy);
    if (distance <= maxDistance && distance < bestDistance) {
      tiploc = station.tiploc;
      bestDistance = distance;
    }
  }

  const berthBelow = rect.y + rect.height / 2 > cy;
  const wrongArrow = berthBelow ? "up" : "down";
  const slack = 12;
  const onPlatform = numbers.filter(
    (n) =>
      n.x >= touched.left - slack &&
      n.x <= touched.right + slack &&
      n.y >= touched.top - slack &&
      n.y <= touched.bottom + slack &&
      n.arrow !== wrongArrow,
  );
  onPlatform.sort((a, b) => (berthBelow ? b.y - a.y : a.y - b.y));
  return { tiploc, platform: onPlatform[0]?.text ?? null };
}

/** The station TIPLOC only (see `platformAtBerth`). */
export function platformStationTiploc(
  rect: { x: number; y: number; width: number; height: number },
  elements: Iterable<PlaceElement>,
  maxDistance = PLATFORM_STATION_DISTANCE,
): string | null {
  return platformAtBerth(rect, elements, maxDistance)?.tiploc ?? null;
}
