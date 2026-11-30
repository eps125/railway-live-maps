import { describe, expect, it } from "vitest";
import { berthInfo } from "./liveCells.js";
import { followTrain, nearbyPlaceTiplocs, platformStationTiploc } from "./followTrain.js";
import type { BerthState } from "./types.js";

function berth(id: string, inhibitedBy?: string) {
  return { id, type: "berth", ...(inhibitedBy ? { inhibitedBy } : {}) };
}

function showing(entries: Record<string, string | null>): Record<string, BerthState> {
  return Object.fromEntries(
    Object.entries(entries).map(([id, description]) => [id, { description, enteredAt: null }]),
  );
}

const info = berthInfo([berth("a"), berth("b"), berth("c"), berth("d", "c")]);

describe("followTrain (sticky run popup, 2026-10-30)", () => {
  it("stays put while the berth still shows the headcode", () => {
    const result = followTrain(
      { elementId: "a", headcode: "1A23" },
      showing({ a: "1A23", b: "1A23" }),
      info,
    );
    expect(result).toEqual({ elementId: "a", lost: null });
  });

  it("moves to the one berth now showing the headcode", () => {
    const result = followTrain(
      { elementId: "a", headcode: "1A23" },
      showing({ a: null, b: "1A23" }),
      info,
    );
    expect(result).toEqual({ elementId: "b", lost: null });
  });

  it("does not follow a different train that entered the old berth", () => {
    const result = followTrain({ elementId: "a", headcode: "1A23" }, showing({ a: "2B45" }), info);
    expect(result).toEqual({ elementId: "a", lost: "gone" });
  });

  it("never guesses between two berths showing the headcode (rule 5)", () => {
    const result = followTrain(
      { elementId: "a", headcode: "1A23" },
      showing({ a: null, b: "1A23", c: "1A23" }),
      info,
    );
    expect(result).toEqual({ elementId: "a", lost: "ambiguous" });
  });

  it("does not count an inhibited fringe twin as a second sighting", () => {
    const result = followTrain(
      { elementId: "a", headcode: "1A23" },
      showing({ a: null, c: "1A23", d: "1A23" }),
      info,
    );
    expect(result).toEqual({ elementId: "c", lost: null });
  });
});

describe("nearbyPlaceTiplocs (popup position, 2026-10-30)", () => {
  it("lists stations and labels with a TIPLOC near the point, nearest first", () => {
    const elements = [
      { type: "station", x: 300, y: 0, tiploc: "FAR" },
      { type: "label", x: 50, y: 0, tiploc: "JUNC" },
      { type: "label", x: 10, y: 0 },
      { type: "berth", x: 0, y: 0, tiploc: "NOPE" },
      { type: "station", x: 900, y: 0, tiploc: "TOOFAR" },
    ];
    expect(nearbyPlaceTiplocs({ x: 0, y: 0 }, elements)).toEqual(["JUNC", "FAR"]);
  });
});

describe("platformStationTiploc (2026-11-30)", () => {
  // Preston, as drawn: the name above the top platform, platforms 5 off their tracks.
  const elements = [
    { type: "station", x: 920, y: -20, tiploc: "PRST" },
    {
      type: "platform",
      points: [
        { x: 820, y: 205 },
        { x: 1000, y: 205 },
        { x: 1000, y: 225 },
        { x: 820, y: 225 },
      ],
    },
    { type: "station", x: 3000, y: 0, tiploc: "FARAWAY" },
  ];

  it("finds the station whose platform the berth sits against", () => {
    // Track at y 200, berth box 190-210, platform 205-225.
    expect(platformStationTiploc({ x: 840, y: 190, width: 40, height: 20 }, elements)).toBe("PRST");
    // The other face of the island: track at 230, berth 220-240.
    expect(platformStationTiploc({ x: 840, y: 220, width: 40, height: 20 }, elements)).toBe("PRST");
  });

  it("ignores a berth on the next track out, or beyond the platform's end", () => {
    expect(platformStationTiploc({ x: 840, y: 160, width: 40, height: 20 }, elements)).toBeNull();
    expect(platformStationTiploc({ x: 1100, y: 190, width: 40, height: 20 }, elements)).toBeNull();
  });

  it("needs a station with a TIPLOC close enough to own the platform", () => {
    expect(
      platformStationTiploc({ x: 840, y: 190, width: 40, height: 20 }, elements.slice(1)),
    ).toBeNull();
  });
});
