/**
 * ADR 0023 (owner, 2026-12-01): the delay colour bands are configuration, not code. What is stored
 * and served is a train's **minutes late**; a band is picked from those minutes only where it is
 * drawn, from the configuration in force now. So changing the bands never rebuilds anything, and
 * the live map, playback, the key and the train panel always agree with each other.
 *
 * A configuration is an ordered list of bands. Each starts at `fromMinutes` and runs up to the next
 * band's `fromMinutes − 1`; the last is open-ended, and the first has no lower bound at all
 * (`fromMinutes: null`), so it also covers early running. There is nowhere for a gap or an overlap
 * to come from: the shape guarantees every known lateness falls in exactly one band. "No
 * information" (no report, off route, or a report with no minutes) is not in the list; it always
 * exists, with its own label and an optional colour (null = the normal occupied-berth blue).
 */

export interface DelayBandDefinition {
  /** Stable slug, kept across renames and recolours of the same band. */
  id: string;
  /** Lowest whole minutes late in this band; null only (and always) for the first band. */
  fromMinutes: number | null;
  label: string;
  /** `#rrggbb` fill. */
  colour: string;
}

export interface DelayBandNoInfo {
  label: string;
  /** `#rrggbb`, or null for the normal occupied-berth blue (which has its own light-mode shade). */
  colour: string | null;
}

/** What an admin edits and saves. */
export interface DelayBandSettings {
  bands: DelayBandDefinition[];
  noInfo: DelayBandNoInfo;
}

/** A saved version, as served. */
export interface DelayBandConfig extends DelayBandSettings {
  version: number;
}

export const MAX_DELAY_BANDS = 8;
export const MIN_BAND_FROM_MINUTES = -60;
export const MAX_BAND_FROM_MINUTES = 1440;
export const MAX_BAND_LABEL_LENGTH = 40;

/** Milestone 82's bands (owner, 2026-09-29) — version 1, seeded by migration 0065. Keep the two
 * in step. */
export const DEFAULT_DELAY_BAND_SETTINGS: DelayBandSettings = {
  bands: [
    { id: "on_time", fromMinutes: null, label: "On time", colour: "#3fb950" },
    { id: "minor", fromMinutes: 15, label: "Minor", colour: "#e8c93a" },
    { id: "moderate", fromMinutes: 30, label: "Moderate", colour: "#ec8a1c" },
    { id: "severe", fromMinutes: 60, label: "Severe", colour: "#dc4a3d" },
  ],
  noInfo: { label: "No report", colour: null },
};

export const DEFAULT_DELAY_BAND_CONFIG: DelayBandConfig = {
  version: 1,
  ...DEFAULT_DELAY_BAND_SETTINGS,
};

const COLOUR_PATTERN = /^#[0-9a-f]{6}$/i;
const ID_PATTERN = /^[a-z0-9_-]{1,40}$/;

export type DelayBandValidation =
  { ok: true; value: DelayBandSettings } | { ok: false; errors: string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Checks an edited configuration — used by the admin page as you type and by the API before it
 * saves, so both give the same messages. Returns a cleaned copy (labels trimmed, colours lower
 * case) when it is valid. Rows are numbered from 1 as the page shows them.
 */
export function validateDelayBandSettings(input: unknown): DelayBandValidation {
  const errors: string[] = [];
  if (!isRecord(input)) return { ok: false, errors: ["Send { bands, noInfo }."] };
  const { bands, noInfo } = input;
  if (!Array.isArray(bands)) return { ok: false, errors: ["`bands` must be a list."] };
  if (bands.length < 1) errors.push("Keep at least one band.");
  if (bands.length > MAX_DELAY_BANDS) errors.push(`Up to ${MAX_DELAY_BANDS} bands.`);

  const cleaned: DelayBandDefinition[] = [];
  const labels = new Set<string>();
  const ids = new Set<string>();
  let previousFrom: number | null = null;
  bands.forEach((raw, i) => {
    const row = `Row ${i + 1}`;
    if (!isRecord(raw)) {
      errors.push(`${row}: not a band.`);
      return;
    }
    const id = typeof raw.id === "string" ? raw.id : "";
    if (!ID_PATTERN.test(id)) errors.push(`${row}: the band id must be a short slug.`);
    else if (ids.has(id)) errors.push(`${row}: two bands share the id "${id}".`);
    ids.add(id);

    let fromMinutes: number | null = null;
    if (i === 0) {
      if (raw.fromMinutes !== null && raw.fromMinutes !== undefined) {
        errors.push(`${row}: the first band has no lower bound (it covers early running too).`);
      }
    } else if (typeof raw.fromMinutes !== "number" || !Number.isInteger(raw.fromMinutes)) {
      errors.push(`${row}: "From" must be a whole number of minutes.`);
    } else if (raw.fromMinutes < MIN_BAND_FROM_MINUTES || raw.fromMinutes > MAX_BAND_FROM_MINUTES) {
      errors.push(
        `${row}: "From" must be between ${MIN_BAND_FROM_MINUTES} and ${MAX_BAND_FROM_MINUTES}.`,
      );
    } else {
      fromMinutes = raw.fromMinutes;
      if (previousFrom !== null && fromMinutes <= previousFrom) {
        errors.push(
          `${row}: starts at ${fromMinutes}, which isn't after row ${i}'s ${previousFrom}.`,
        );
      }
      previousFrom = fromMinutes;
    }

    const label = typeof raw.label === "string" ? raw.label.trim() : "";
    if (label.length === 0) errors.push(`${row}: give the band a label.`);
    else if (label.length > MAX_BAND_LABEL_LENGTH) {
      errors.push(`${row}: keep the label to ${MAX_BAND_LABEL_LENGTH} characters.`);
    } else if (labels.has(label.toLowerCase())) {
      errors.push(`Two bands are called "${label}".`);
    }
    labels.add(label.toLowerCase());

    const colour = typeof raw.colour === "string" ? raw.colour.toLowerCase() : "";
    if (!COLOUR_PATTERN.test(colour)) errors.push(`${row}: the colour must be #rrggbb.`);

    cleaned.push({ id, fromMinutes, label, colour });
  });

  let cleanedNoInfo: DelayBandNoInfo = DEFAULT_DELAY_BAND_SETTINGS.noInfo;
  if (!isRecord(noInfo)) {
    errors.push("`noInfo` is missing.");
  } else {
    const label = typeof noInfo.label === "string" ? noInfo.label.trim() : "";
    if (label.length === 0) errors.push('Give "no information" a label.');
    else if (label.length > MAX_BAND_LABEL_LENGTH) {
      errors.push(`Keep the "no information" label to ${MAX_BAND_LABEL_LENGTH} characters.`);
    }
    let colour: string | null = null;
    if (noInfo.colour !== null && noInfo.colour !== undefined) {
      colour = typeof noInfo.colour === "string" ? noInfo.colour.toLowerCase() : "";
      if (!COLOUR_PATTERN.test(colour)) {
        errors.push('The "no information" colour must be #rrggbb, or the normal blue.');
      }
    }
    cleanedNoInfo = { label, colour };
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: { bands: cleaned, noInfo: cleanedNoInfo } };
}

/**
 * The band `minutesLate` falls in, or null for no information. `minutesLate` is signed (negative
 * = early); a fraction is floored, so 14.9 minutes late is not yet in a band starting at 15. Expects a valid configuration (bounds increasing); with none it says null.
 */
export function delayBandFor(
  bands: ReadonlyArray<DelayBandDefinition>,
  minutesLate: number | null | undefined,
): DelayBandDefinition | null {
  if (minutesLate === null || minutesLate === undefined || !Number.isFinite(minutesLate)) {
    return null;
  }
  const minutes = Math.floor(minutesLate);
  let found: DelayBandDefinition | null = bands[0] ?? null;
  for (const band of bands) {
    if (band.fromMinutes !== null && minutes >= band.fromMinutes) found = band;
  }
  return found;
}

/** The minutes a band covers, for the key and the admin page: "under 15", "15–29", "60+", or
 * "any" for a single band. */
export function delayBandRangeText(
  bands: ReadonlyArray<DelayBandDefinition>,
  index: number,
): string {
  const band = bands[index];
  if (!band) return "";
  const next = bands[index + 1];
  if (index === 0) return next?.fromMinutes != null ? `under ${next.fromMinutes}` : "any";
  if (!next || next.fromMinutes === null) return `${band.fromMinutes}+`;
  return `${band.fromMinutes}–${next.fromMinutes - 1}`;
}

/**
 * The config's `bands` stored in `delay_band_config` (migration 0065) read back defensively: a
 * stored version that somehow no longer validates (e.g. a hand edit) falls back to the default
 * rather than breaking every map.
 */
export function delayBandConfigFromStored(
  version: number,
  bands: unknown,
  noInfo: unknown,
): DelayBandConfig {
  const checked = validateDelayBandSettings({ bands, noInfo });
  return checked.ok ? { version, ...checked.value } : DEFAULT_DELAY_BAND_CONFIG;
}
