import { useEffect, useSyncExternalStore, type CSSProperties } from "react";
import {
  DEFAULT_DELAY_BAND_CONFIG,
  validateDelayBandSettings,
  type DelayBandConfig,
} from "@railway/domain";

/**
 * ADR 0023: the delay colour bands in force, as the admin last saved them
 * (`GET /api/v1/delay-bands`). One copy for the whole page, shared by the map, its key, playback
 * and the train panel, so they always agree. Re-read once a minute while something on the page
 * uses it, and when the tab comes back into view, so an admin's change reaches open maps without
 * a reload or a redeploy. Until the first answer (or if it fails) the defaults are used, which are
 * Milestone 82's bands.
 */

const REFRESH_MS = 60_000;

let current: DelayBandConfig = DEFAULT_DELAY_BAND_CONFIG;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let inFlight: Promise<void> | null = null;

function emit(): void {
  for (const listener of listeners) listener();
}

/** A served configuration, checked with the same rules the admin page and API use; null when it
 * isn't one (so a bad answer can never break the map). Exported for tests. */
export function parseDelayBandConfig(body: unknown): DelayBandConfig | null {
  if (typeof body !== "object" || body === null) return null;
  const { version, bands, noInfo } = body as Record<string, unknown>;
  if (typeof version !== "number") return null;
  const checked = validateDelayBandSettings({ bands, noInfo });
  return checked.ok ? { version, ...checked.value } : null;
}

/** Replaces the bands in force on this page (the admin page, right after a save). */
export function setDelayBandConfig(config: DelayBandConfig): void {
  if (JSON.stringify(config) === JSON.stringify(current)) return;
  current = config;
  emit();
}

/** Fetches the bands in force now. Quiet on failure: the page keeps what it has. */
export function refreshDelayBandConfig(): Promise<void> {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const response = await fetch("/api/v1/delay-bands");
      if (!response.ok) return;
      const config = parseDelayBandConfig(await response.json());
      if (config) setDelayBandConfig(config);
    } catch {
      /* keep the last answer */
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

function onVisible(): void {
  if (document.visibilityState === "visible") void refreshDelayBandConfig();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    void refreshDelayBandConfig();
    timer = setInterval(() => void refreshDelayBandConfig(), REFRESH_MS);
    document.addEventListener("visibilitychange", onVisible);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      if (timer) clearInterval(timer);
      timer = null;
      document.removeEventListener("visibilitychange", onVisible);
    }
  };
}

function snapshot(): DelayBandConfig {
  return current;
}

/** The bands in force; re-renders when an admin's change arrives. */
export function useDelayBandConfig(): DelayBandConfig {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Fetch once on mount even if nothing else on the page subscribes yet (the admin page). */
export function useFreshDelayBandConfig(): DelayBandConfig {
  const config = useDelayBandConfig();
  useEffect(() => {
    void refreshDelayBandConfig();
  }, []);
  return config;
}

/**
 * A band's edge colour from its fill: a lighter tint on the dark map, a darker shade on the light
 * one (`--map-delay-stroke-toward` in styles.css), as the 2026-10-30 light-mode audit set by hand
 * for the four original bands.
 */
export function delayStroke(fill: string): string {
  return `color-mix(in srgb, ${fill} 62%, var(--map-delay-stroke-toward, #ffffff))`;
}

/** A band's colour as text (the train panel's lateness): the fill itself on the dark theme, a
 * darker shade on the light one (`--map-delay-text-darken`), where yellow and amber text would
 * otherwise be unreadable. */
export function delayTextColour(fill: string): string {
  return `color-mix(in srgb, ${fill}, #000000 var(--map-delay-text-darken, 0%))`;
}

/** The CSS custom property holding band `id`'s fill (`stroke` for its edge). Ids are slugs. */
export function delayBandVar(id: string, part: "fill" | "stroke"): string {
  return `--map-delay-${id}-${part}`;
}

/**
 * The CSS custom properties the map's berths read their delay colours from, set on the map's
 * container while "Delay colours" is on. Berths carry only a band id, so a change of colours or
 * boundaries repaints through these without re-rendering a berth. "No information" overrides the
 * normal occupied-berth blue only when the admin has given it a colour.
 */
export function delayBandCssVars(config: DelayBandConfig): CSSProperties {
  const vars: Record<string, string> = {};
  for (const band of config.bands) {
    vars[delayBandVar(band.id, "fill")] = band.colour;
    vars[delayBandVar(band.id, "stroke")] = delayStroke(band.colour);
  }
  if (config.noInfo.colour) {
    vars["--map-delay-noinfo-fill"] = config.noInfo.colour;
    vars["--map-delay-noinfo-stroke"] = delayStroke(config.noInfo.colour);
  }
  return vars as CSSProperties;
}
