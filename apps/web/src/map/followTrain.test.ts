import { describe, expect, it } from "vitest";
import { berthInfo } from "./liveCells.js";
import {
  followTrain,
  nearbyPlaceTiplocs,
  platformAtBerth,
  platformStationTiploc,
} from "./followTrain.js";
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

describe("platformAtBerth (2026-12-01)", () => {
  // Preston as drawn: island 205–225 with "1" above "2"; island 265–345 with "3" at the top and
  // "4" at the bottom (and 3c/4c between).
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
    {
      type: "platform",
      points: [
        { x: 820, y: 265 },
        { x: 1000, y: 265 },
        { x: 1000, y: 345 },
        { x: 820, y: 345 },
      ],
    },
    { type: "platformNumber", x: 925, y: 210, text: "1" },
    { type: "platformNumber", x: 895, y: 220, text: "2" },
    { type: "platformNumber", x: 925, y: 270, text: "3" },
    { type: "platformNumber", x: 900, y: 290, text: "3c" },
    { type: "platformNumber", x: 900, y: 320, text: "4c" },
    { type: "platformNumber", x: 895, y: 340, text: "4" },
  ];

  it("reads the platform off the face the berth is on", () => {
    // Below the first island (PX 0107): platform 2. Above the second (PX 0108): platform 3.
    expect(platformAtBerth({ x: 840, y: 220, width: 40, height: 20 }, elements)).toEqual({
      tiploc: "PRST",
      platform: "2",
    });
    expect(platformAtBerth({ x: 840, y: 250, width: 40, height: 20 }, elements)).toEqual({
      tiploc: "PRST",
      platform: "3",
    });
    // Below the second island: platform 4.
    expect(platformAtBerth({ x: 840, y: 340, width: 40, height: 20 }, elements)?.platform).toBe(
      "4",
    );
  });

  it("never picks a number whose arrow names the other face, and is null off a platform", () => {
    const arrowed = [
      ...elements.filter((e) => e.text !== "2"),
      { type: "platformNumber", x: 895, y: 222, text: "2", arrow: "up" },
    ];
    // The only number at the bottom now points up (it names the track above): fall back to "1"? No —
    // "1" is the top number; nothing names the bottom face except arrows that say otherwise.
    expect(platformAtBerth({ x: 840, y: 220, width: 40, height: 20 }, arrowed)?.platform).toBe("1");
    expect(platformAtBerth({ x: 840, y: 160, width: 40, height: 20 }, elements)).toBeNull();
  });
});
