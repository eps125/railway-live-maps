import { describe, expect, it } from "vitest";
import {
  delayBandForMinutesLate,
  legacyMinutesForBand,
  minutesLateForMovement,
} from "./delayBand.js";
import {
  DEFAULT_DELAY_BAND_CONFIG,
  DEFAULT_DELAY_BAND_SETTINGS,
  delayBandConfigFromStored,
  delayBandFor,
  delayBandRangeText,
  validateDelayBandSettings,
  type DelayBandDefinition,
} from "./delayBandConfig.js";

const LATE = 2 << 3;
const EARLY = 0 << 3;
const OFF_ROUTE = 3 << 3;

const DEFAULT_BANDS = DEFAULT_DELAY_BAND_SETTINGS.bands;

function band(id: string, fromMinutes: number | null, colour = "#112233"): DelayBandDefinition {
  return { id, fromMinutes, label: id, colour };
}

describe("delayBandFor", () => {
  it("matches Milestone 82's fixed bands under the default configuration", () => {
    for (const minutes of [-45, -1, 0, 14, 15, 29, 30, 59, 60, 240]) {
      expect(delayBandFor(DEFAULT_BANDS, minutes)?.id).toBe(delayBandForMinutesLate(minutes));
    }
  });

  it("says no information when nothing is known", () => {
    expect(delayBandFor(DEFAULT_BANDS, null)).toBeNull();
    expect(delayBandFor(DEFAULT_BANDS, undefined)).toBeNull();
    expect(delayBandFor(DEFAULT_BANDS, Number.NaN)).toBeNull();
    expect(delayBandFor([], 10)).toBeNull();
  });

  it("follows edited boundaries and added bands", () => {
    const bands = [band("a", null), band("b", 5), band("c", 20), band("d", 45), band("e", 120)];
    expect(delayBandFor(bands, -10)?.id).toBe("a");
    expect(delayBandFor(bands, 4)?.id).toBe("a");
    expect(delayBandFor(bands, 5)?.id).toBe("b");
    expect(delayBandFor(bands, 19)?.id).toBe("b");
    expect(delayBandFor(bands, 20)?.id).toBe("c");
    expect(delayBandFor(bands, 119)?.id).toBe("d");
    expect(delayBandFor(bands, 600)?.id).toBe("e");
  });

  it("floors fractions, so a band starts exactly at its whole minute", () => {
    expect(delayBandFor(DEFAULT_BANDS, 14.9)?.id).toBe("on_time");
    expect(delayBandFor(DEFAULT_BANDS, -0.5)?.id).toBe("on_time");
  });

  it("can split early running into its own band with a negative bound", () => {
    const bands = [band("early", null), band("on_time", 0), band("late", 10)];
    expect(delayBandFor(bands, -3)?.id).toBe("early");
    expect(delayBandFor(bands, 0)?.id).toBe("on_time");
  });

  it("puts everything in a single band when there is only one", () => {
    expect(delayBandFor([band("all", null)], 500)?.id).toBe("all");
  });
});

describe("delayBandRangeText", () => {
  it("describes each default band's minutes", () => {
    expect(DEFAULT_BANDS.map((_, i) => delayBandRangeText(DEFAULT_BANDS, i))).toEqual([
      "under 15",
      "15–29",
      "30–59",
      "60+",
    ]);
    expect(delayBandRangeText([band("all", null)], 0)).toBe("any");
    expect(delayBandRangeText(DEFAULT_BANDS, 9)).toBe("");
  });
});

describe("validateDelayBandSettings", () => {
  const valid = {
    bands: [
      { id: "on_time", fromMinutes: null, label: " Green ", colour: "#3FB950" },
      { id: "minor", fromMinutes: 10, label: "Yellow", colour: "#e8c93a" },
    ],
    noInfo: { label: "No report", colour: null },
  };

  it("accepts the default and returns a cleaned copy", () => {
    expect(validateDelayBandSettings(DEFAULT_DELAY_BAND_SETTINGS)).toEqual({
      ok: true,
      value: DEFAULT_DELAY_BAND_SETTINGS,
    });
    const result = validateDelayBandSettings(valid);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.bands[0]).toEqual({
        id: "on_time",
        fromMinutes: null,
        label: "Green",
        colour: "#3fb950",
      });
    }
  });

  function errorsFor(input: unknown): string[] {
    const result = validateDelayBandSettings(input);
    return result.ok ? [] : result.errors;
  }

  it("rejects bounds that don't increase", () => {
    const input = {
      ...valid,
      bands: [...valid.bands, { id: "x", fromMinutes: 10, label: "Same", colour: "#000000" }],
    };
    expect(errorsFor(input)).toEqual(["Row 3: starts at 10, which isn't after row 2's 10."]);
    const down = {
      ...valid,
      bands: [...valid.bands, { id: "x", fromMinutes: 5, label: "Down", colour: "#000000" }],
    };
    expect(errorsFor(down)).toHaveLength(1);
  });

  it("requires the first band to be unbounded and every other bound to be a whole minute", () => {
    expect(
      errorsFor({ ...valid, bands: [{ ...valid.bands[0], fromMinutes: 0 }, valid.bands[1]] }),
    ).toEqual(["Row 1: the first band has no lower bound (it covers early running too)."]);
    expect(
      errorsFor({ ...valid, bands: [valid.bands[0], { ...valid.bands[1], fromMinutes: 7.5 }] }),
    ).toEqual(['Row 2: "From" must be a whole number of minutes.']);
    expect(
      errorsFor({ ...valid, bands: [valid.bands[0], { ...valid.bands[1], fromMinutes: null }] }),
    ).toEqual(['Row 2: "From" must be a whole number of minutes.']);
    expect(
      errorsFor({ ...valid, bands: [valid.bands[0], { ...valid.bands[1], fromMinutes: 5000 }] }),
    ).toEqual(['Row 2: "From" must be between -60 and 1440.']);
  });

  it("limits the number of bands to between 1 and 8", () => {
    expect(errorsFor({ ...valid, bands: [] })).toEqual(["Keep at least one band."]);
    const nine = Array.from({ length: 9 }, (_, i) => ({
      id: `b${i}`,
      fromMinutes: i === 0 ? null : i * 10,
      label: `Band ${i}`,
      colour: "#123456",
    }));
    expect(errorsFor({ ...valid, bands: nine })).toEqual(["Up to 8 bands."]);
    expect(errorsFor({ ...valid, bands: nine.slice(0, 8) })).toEqual([]);
  });

  it("requires unique labels and ids, and real colours", () => {
    expect(
      errorsFor({ ...valid, bands: [valid.bands[0], { ...valid.bands[1], label: "green" }] }),
    ).toEqual(['Two bands are called "green".']);
    expect(
      errorsFor({ ...valid, bands: [valid.bands[0], { ...valid.bands[1], id: "on_time" }] }),
    ).toEqual(['Row 2: two bands share the id "on_time".']);
    expect(
      errorsFor({ ...valid, bands: [valid.bands[0], { ...valid.bands[1], colour: "red" }] }),
    ).toEqual(["Row 2: the colour must be #rrggbb."]);
    expect(
      errorsFor({ ...valid, bands: [valid.bands[0], { ...valid.bands[1], label: "  " }] }),
    ).toEqual(["Row 2: give the band a label."]);
  });

  it("lets 'no information' have a label and an optional colour", () => {
    expect(errorsFor({ ...valid, noInfo: { label: "Unknown", colour: "#445566" } })).toEqual([]);
    expect(errorsFor({ ...valid, noInfo: { label: "", colour: null } })).toEqual([
      'Give "no information" a label.',
    ]);
    expect(errorsFor({ ...valid, noInfo: { label: "x", colour: "blue" } })).toEqual([
      'The "no information" colour must be #rrggbb, or the normal blue.',
    ]);
    expect(errorsFor({ bands: valid.bands })).toEqual(["`noInfo` is missing."]);
  });

  it("rejects things that aren't a configuration", () => {
    expect(errorsFor(null)).toEqual(["Send { bands, noInfo }."]);
    expect(errorsFor({ bands: "x", noInfo: {} })).toEqual(["`bands` must be a list."]);
  });
});

describe("delayBandConfigFromStored", () => {
  it("falls back to the default when a stored version doesn't validate", () => {
    expect(delayBandConfigFromStored(7, [], { label: "x", colour: null })).toEqual(
      DEFAULT_DELAY_BAND_CONFIG,
    );
    expect(
      delayBandConfigFromStored(7, DEFAULT_DELAY_BAND_SETTINGS.bands, { label: "x", colour: null })
        .version,
    ).toBe(7);
  });
});

describe("minutesLateForMovement / legacyMinutesForBand", () => {
  it("keeps minutes signed and says null when TRUST gave none", () => {
    expect(minutesLateForMovement(20, LATE)).toBe(20);
    expect(minutesLateForMovement(3, EARLY)).toBe(-3);
    expect(minutesLateForMovement(null, LATE)).toBeNull();
    expect(minutesLateForMovement(5, OFF_ROUTE)).toBeNull();
  });

  it("maps each legacy band to minutes in the same default band", () => {
    for (const name of ["on_time", "minor", "moderate", "severe"] as const) {
      expect(delayBandFor(DEFAULT_BANDS, legacyMinutesForBand(name))?.id).toBe(name);
    }
    expect(legacyMinutesForBand("none")).toBeNull();
  });
});
