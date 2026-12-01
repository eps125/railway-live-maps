import { describe, expect, it } from "vitest";
import { buildStationBerthIndex } from "./stationBerths.js";

describe("buildStationBerthIndex (authored station berths, 2026-12-01)", () => {
  const bundle = {
    berthBindingIndex: {
      "WY|P001": "p1",
      "WY|X001": "x1",
      "WY|Q001": "q1",
      "PX|0235": "l1",
    },
    elementsById: {
      p1: { type: "berth", stationId: "eus" },
      x1: { type: "berth" },
      q1: { type: "berth", crs: "EUS" },
      l1: { type: "berth", stationId: "lan" },
      eus: { type: "station", tiploc: "EUSTON", crs: "EUS" },
      lan: { type: "station", crs: "LAN" },
    },
  };

  it("maps a berth to its station's TIPLOC, by stationId or by CRS", () => {
    const index = buildStationBerthIndex(
      [bundle],
      new Map([
        ["EUS", ["EUSTON"]],
        ["LAN", ["LANCSTR"]],
      ]),
    );
    expect(index.get("WY|P001")).toEqual(["EUSTON"]);
    expect(index.get("WY|Q001")).toEqual(["EUSTON"]);
    // A station element without a TIPLOC falls back to its CRS.
    expect(index.get("PX|0235")).toEqual(["LANCSTR"]);
    // A berth with no authored station has no entry: nothing changes for it.
    expect(index.has("WY|X001")).toBe(false);
  });

  it("joins a berth shared by two maps, and ignores a stationId that isn't a station", () => {
    const other = {
      berthBindingIndex: { "WY|P001": "p", "WY|P002": "p2" },
      elementsById: {
        p: { type: "berth", stationId: "s2" },
        s2: { type: "station", tiploc: "EUSTMET" },
        p2: { type: "berth", stationId: "lbl" },
        lbl: { type: "label", tiploc: "NOTASTN" },
      },
    };
    const index = buildStationBerthIndex([bundle, other], new Map());
    expect(index.get("WY|P001")).toEqual(["EUSTMET", "EUSTON"]);
    expect(index.has("WY|P002")).toBe(false);
  });
});
