import { describe, expect, it } from "vitest";
import { DEFAULT_DELAY_BAND_SETTINGS, type DelayBandDefinition } from "@railway/domain";
import { delayMinutes, matchDelayBands, type BerthDelay } from "./delayBands.js";
import type { BerthState } from "./types.js";
import { applyDelayUpdate } from "./useLiveMapSocket.js";

const occupied = (description: string): BerthState => ({ description, enteredAt: null });
const empty: BerthState = { description: null, enteredAt: null };
const MINUTES = { on_time: 3, minor: 20, moderate: 40, severe: 90 } as const;
const BANDS = DEFAULT_DELAY_BAND_SETTINGS.bands;
const delay = (elementId: string, description: string, band: BerthDelay["band"]): BerthDelay => ({
  runKey: `run-${elementId}`,
  elementId,
  description,
  band,
  minutesLate: MINUTES[band],
  matchConfidence: "solid",
});

describe("matchDelayBands (Milestone 82)", () => {
  it("bands a berth still showing the description the band was given for", () => {
    expect(
      matchDelayBands(
        [delay("a", "1A01", "moderate")],
        {
          a: occupied("1A01"),
          b: occupied("2B02"),
        },
        BANDS,
      ),
    ).toEqual({ a: "moderate" });
  });

  it("follows a train that stepped on since the answer, when its headcode is unique on the map", () => {
    expect(
      matchDelayBands([delay("a", "1A01", "severe")], { a: empty, b: occupied("1A01") }, BANDS),
    ).toEqual({ b: "severe" });
  });

  it("carries nothing when the headcode is on more than one berth", () => {
    expect(
      matchDelayBands(
        [delay("a", "1A01", "severe")],
        {
          a: empty,
          b: occupied("1A01"),
          c: occupied("1A01"),
        },
        BANDS,
      ),
    ).toEqual({});
  });

  it("does not colour a berth that now shows a different train", () => {
    expect(matchDelayBands([delay("a", "1A01", "minor")], { a: occupied("5Z99") }, BANDS)).toEqual(
      {},
    );
  });

  it("returns nothing when there are no bands", () => {
    expect(matchDelayBands([], { a: occupied("1A01") }, BANDS)).toEqual({});
  });
});

describe("matchDelayBands with configured bands (ADR 0023)", () => {
  const custom: DelayBandDefinition[] = [
    { id: "green", fromMinutes: null, label: "Green", colour: "#00ff00" },
    { id: "yellow", fromMinutes: 5, label: "Yellow", colour: "#ffff00" },
    { id: "red", fromMinutes: 25, label: "Red", colour: "#ff0000" },
  ];
  const berths = { a: occupied("1A01"), b: occupied("1B02"), c: occupied("1C03") };

  it("bands each train's minutes with the bands in force, not the fixed names", () => {
    const delays = [
      { ...delay("a", "1A01", "minor"), minutesLate: 20 },
      { ...delay("b", "1B02", "on_time"), minutesLate: 6 },
      { ...delay("c", "1C03", "on_time"), minutesLate: -2 },
    ];
    expect(matchDelayBands(delays, berths, custom)).toEqual({
      a: "yellow",
      b: "yellow",
      c: "green",
    });
    expect(matchDelayBands(delays, berths, BANDS)).toEqual({
      a: "minor",
      b: "on_time",
      c: "on_time",
    });
  });

  it("leaves a berth uncoloured when its minutes say nothing", () => {
    const unknown = { ...delay("a", "1A01", "minor"), minutesLate: null };
    expect(matchDelayBands([unknown], berths, custom)).toEqual({});
  });

  it("falls back to the band name from a server that predates minutesLate", () => {
    const legacy: BerthDelay = {
      runKey: "r",
      elementId: "a",
      description: "1A01",
      band: "moderate",
      matchConfidence: "weak",
    };
    expect(delayMinutes(legacy)).toBe(30);
    expect(matchDelayBands([legacy], berths, BANDS)).toEqual({ a: "moderate" });
    expect(matchDelayBands([legacy], berths, custom)).toEqual({ a: "red" });
  });
});

describe("applyDelayUpdate (Milestone 82)", () => {
  it("replaces a run's entry wherever the train now is, and `none` removes it", () => {
    const first = applyDelayUpdate({}, delay("a", "1A01", "minor"));
    const moved = applyDelayUpdate(first, { ...delay("b", "1A01", "severe"), runKey: "run-a" });
    expect(Object.values(moved)).toEqual([{ ...delay("b", "1A01", "severe"), runKey: "run-a" }]);
    expect(applyDelayUpdate(moved, { runKey: "run-a", band: "none" })).toEqual({});
  });
});
