import { appAs } from "../lib/testViewers.js";
import { beforeEach, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { registerMapRoutes } from "./maps.js";
import { clearMapVersionCache } from "../lib/mapVersion.js";

type QueryHandler = (text: string, values?: unknown[]) => { rows: unknown[] };

function fakePool(handler: QueryHandler): Pool {
  return {
    query: async (text: string, values?: unknown[]) => handler(text, values),
  } as unknown as Pool;
}

const compiledBundle = {
  schemaVersion: 1,
  mapId: "lancaster",
  mapName: "Lancaster",
  canvas: { width: 100, height: 100, gridSize: 10 },
  timezone: "Europe/London",
  layers: [],
  elementsById: {
    "berth-1": { id: "berth-1", type: "berth" },
    "signal-1": { id: "signal-1", type: "signal" },
  },
  berthBindingIndex: { "PX|0512": "berth-1" },
  sBitBindingIndex: {},
  placeBindingIndex: [],
  boundingBox: { minX: 0, minY: 0, maxX: 10, maxY: 10 },
  topologyAdjacency: {},
  continuationLinks: [],
};

function mapVersionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "1",
    slug: "lancaster",
    name: "Lancaster",
    version_number: 1,
    compiled_runtime_bundle: compiledBundle,
    effective_from: new Date("2026-01-01T00:00:00Z"),
    effective_to: null,
    ...overrides,
  };
}

// Version content is cached by id (immutable in production); these tests reuse one id with
// different bundles, so start each from an empty cache.
beforeEach(() => clearMapVersionCache());

describe("map routes", () => {
  it("GET /api/v1/maps lists published maps with live-data status", async () => {
    const pool = fakePool((text) => {
      if (text.includes("from map_version mv")) return { rows: [mapVersionRow()] };
      if (text.includes("from td_heartbeat")) {
        return { rows: [{ last_activity_at: new Date() }] };
      }
      if (text.includes("from app_setting")) {
        return { rows: [{ key: "map_list_region_grouping", value: true }] };
      }
      throw new Error(`unexpected query: ${text}`);
    });

    const app = appAs();
    await registerMapRoutes(app, { pool });

    const response = await app.inject({ method: "GET", url: "/api/v1/maps" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      maps: [
        {
          slug: "lancaster",
          name: "Lancaster",
          description: null,
          visibility: "public",
          region: null,
          publishedAt: null,
          mapVersion: 1,
          liveDataStatus: "ok",
        },
      ],
      regionGrouping: true,
    });
  });

  it("Milestone 83: GET /api/v1/maps shows a guest public maps only, and carries the region", async () => {
    let listQuery = "";
    const pool = fakePool((text) => {
      if (text.includes("from map_version mv")) {
        listQuery = text;
        return {
          rows: [
            mapVersionRow({
              region_id: "4",
              region_name: "North West",
              region_sort_order: 10,
              published_at: new Date("2026-09-30T12:00:00Z"),
            }),
          ],
        };
      }
      if (text.includes("from td_heartbeat")) return { rows: [{ last_activity_at: null }] };
      if (text.includes("exists(select 1 from td_heartbeat"))
        return { rows: [{ observed: false }] };
      if (text.includes("from app_setting")) return { rows: [] };
      throw new Error(`unexpected query: ${text}`);
    });

    const app = appAs();
    await registerMapRoutes(app, { pool });

    const response = await app.inject({ method: "GET", url: "/api/v1/maps" });
    expect(listQuery).toContain("m.visibility = 'public'");
    expect(response.json()).toMatchObject({
      maps: [
        {
          region: { id: "4", name: "North West", sortOrder: 10 },
          publishedAt: "2026-09-30T12:00:00.000Z",
          liveDataStatus: "unknown",
        },
      ],
      regionGrouping: false,
    });
  });

  it("GET /api/v1/maps/:slug/definition returns the compiled bundle", async () => {
    const pool = fakePool((text) => {
      if (text.includes("from map_version mv")) return { rows: [mapVersionRow()] };
      throw new Error(`unexpected query: ${text}`);
    });

    const app = appAs();
    await registerMapRoutes(app, { pool });

    const response = await app.inject({ method: "GET", url: "/api/v1/maps/lancaster/definition" });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.mapSlug).toBe("lancaster");
    expect(body.mapVersion).toBe(1);
    expect(body.definition.berthBindingIndex).toEqual({ "PX|0512": "berth-1" });
  });

  it("GET /api/v1/maps/:slug/definition 404s when no version is effective", async () => {
    const pool = fakePool(() => ({ rows: [] }));
    const app = appAs();
    await registerMapRoutes(app, { pool });

    const response = await app.inject({ method: "GET", url: "/api/v1/maps/nowhere/definition" });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe("MAP_NOT_FOUND");
  });

  it("GET /api/v1/maps/:slug/state returns current berth/signal state", async () => {
    const pool = fakePool((text) => {
      if (text.includes("from map_version mv")) return { rows: [mapVersionRow()] };
      if (text.includes("from berth_current_state")) {
        return {
          rows: [
            {
              td_area: "PX",
              berth_code: "0512",
              description: "2A16",
              occupancy_id: null,
              occupancy_entered_at: new Date("2026-08-04T12:00:00Z"),
              source_ingestion_sequence: "42",
            },
          ],
        };
      }
      if (text.includes("from td_heartbeat")) return { rows: [{ last_heartbeat_at: new Date() }] };
      if (text.includes("from feed_gap")) return { rows: [] };
      throw new Error(`unexpected query: ${text}`);
    });

    const app = appAs();
    await registerMapRoutes(app, { pool });

    const response = await app.inject({ method: "GET", url: "/api/v1/maps/lancaster/state" });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.mode).toBe("live");
    expect(body.berths["berth-1"]).toEqual({
      description: "2A16",
      enteredAt: "2026-08-04T12:00:00.000Z",
    });
    expect(body.signals["signal-1"]).toEqual({ state: "blank" });
    expect(body.sourceSequence).toBe(42);
  });

  it("joins a combined berth's occupied members into one element's state (owner request 2026-09-17)", async () => {
    // Two tdBerth bindings ("PX|A001", "PX|B001") sharing one map element ("berth-combined") â€”
    // a split-berth group for permissive working. Both currently occupied; the join must show
    // both, in combinedOrder, not silently drop one (the exact regression this milestone fixed).
    const combinedBundle = {
      ...compiledBundle,
      elementsById: { "berth-combined": { id: "berth-combined", type: "berth" } },
      berthBindingIndex: { "PX|A001": "berth-combined", "PX|B001": "berth-combined" },
      berthBindingOrder: { "PX|A001": 1, "PX|B001": 2 },
    };
    const pool = fakePool((text) => {
      if (text.includes("from map_version mv")) {
        return { rows: [mapVersionRow({ compiled_runtime_bundle: combinedBundle })] };
      }
      if (text.includes("from berth_current_state")) {
        return {
          rows: [
            {
              td_area: "PX",
              berth_code: "A001",
              description: "1A23",
              occupancy_id: null,
              occupancy_entered_at: new Date("2026-08-04T12:00:00Z"),
              source_ingestion_sequence: "10",
            },
            {
              td_area: "PX",
              berth_code: "B001",
              description: "1B99",
              occupancy_id: null,
              occupancy_entered_at: new Date("2026-08-04T12:05:00Z"),
              source_ingestion_sequence: "11",
            },
          ],
        };
      }
      if (text.includes("from td_heartbeat")) return { rows: [{ last_heartbeat_at: new Date() }] };
      if (text.includes("from feed_gap")) return { rows: [] };
      throw new Error(`unexpected query: ${text}`);
    });

    const app = appAs();
    await registerMapRoutes(app, { pool });

    const response = await app.inject({ method: "GET", url: "/api/v1/maps/lancaster/state" });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.berths["berth-combined"]).toEqual({
      description: "1A23 1B99",
      enteredAt: "2026-08-04T12:05:00.000Z",
    });
  });

  it("GET /api/v1/maps/:slug/state?at= reconstructs historical state from berth_occupancy", async () => {
    const pool = fakePool((text) => {
      if (text.includes("from map_version mv")) return { rows: [mapVersionRow()] };
      if (text.includes("from berth_occupancy bo")) {
        return {
          rows: [
            {
              td_area: "PX",
              berth_code: "0512",
              description: "1S99",
              entered_at: new Date("2026-05-01T09:58:00Z"),
              left_at: null,
            },
          ],
        };
      }
      if (text.includes("from td_berth_event be")) return { rows: [{ source_sequence: "77" }] };
      if (text.includes("from feed_gap")) return { rows: [] };
      throw new Error(`unexpected query: ${text}`);
    });
    const app = appAs();
    await registerMapRoutes(app, { pool });

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/maps/lancaster/state?at=2026-05-01T10:00:00Z",
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.mode).toBe("historical");
    expect(body.asOf).toBe("2026-05-01T10:00:00.000Z");
    expect(body.berths["berth-1"]).toEqual({
      description: "1S99",
      enteredAt: "2026-05-01T09:58:00.000Z",
    });
    expect(body.sourceSequence).toBe(77);
  });

  it("GET /api/v1/maps/:slug/state?at= 404s when no version was effective then", async () => {
    const pool = fakePool(() => ({ rows: [] }));
    const app = appAs();
    await registerMapRoutes(app, { pool });

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/maps/lancaster/state?at=2020-01-01T00:00:00Z",
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe("MAP_NOT_FOUND");
  });

  it("GET /api/v1/maps/:slug/state?at= rejects a future timestamp", async () => {
    const pool = fakePool(() => ({ rows: [] }));
    const app = appAs();
    await registerMapRoutes(app, { pool });

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/maps/lancaster/state?at=${new Date(Date.now() + 3_600_000).toISOString()}`,
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("INVALID_TIME_RANGE");
  });

  it("GET /api/v1/maps/:slug/events returns element-resolved deltas ordered by sequence", async () => {
    const pool = fakePool((text) => {
      if (text.includes("from map_version mv")) return { rows: [mapVersionRow()] };
      if (text.includes("from td_berth_event be")) {
        return {
          rows: [
            {
              ingestion_sequence: "100",
              sort_sequence: "100",
              event_at: new Date("2026-05-01T10:00:00Z"),
              message_type: "CC",
              td_area: "PX",
              from_berth: null,
              to_berth: "0512",
              description: "1S99",
            },
            {
              ingestion_sequence: "101",
              sort_sequence: "101",
              event_at: new Date("2026-05-01T10:01:00Z"),
              message_type: "CB",
              td_area: "PX",
              from_berth: "0512",
              to_berth: null,
              description: null,
            },
          ],
        };
      }
      throw new Error(`unexpected query: ${text}`);
    });
    const app = appAs();
    await registerMapRoutes(app, { pool });

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/maps/lancaster/events?from=2026-05-01T10:00:00Z&to=2026-05-01T10:05:00Z",
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.events).toEqual([
      {
        type: "berth.updated",
        sequence: 100,
        eventAt: "2026-05-01T10:00:00.000Z",
        elementId: "berth-1",
        tdArea: "PX",
        berth: "0512",
        description: "1S99",
        enteredAt: "2026-05-01T10:00:00.000Z",
      },
      {
        type: "berth.cleared",
        sequence: 101,
        eventAt: "2026-05-01T10:01:00.000Z",
        elementId: "berth-1",
        tdArea: "PX",
        berth: "0512",
      },
    ]);
    expect(body.nextCursor).toBeNull();
  });

  describe("GET /api/v1/maps/:slug/delays (Milestone 82)", () => {
    const bundleWithTwoBerths = {
      ...compiledBundle,
      elementsById: {
        ...compiledBundle.elementsById,
        "berth-2": { id: "berth-2", type: "berth" },
      },
      berthBindingIndex: { "PX|0512": "berth-1", "PX|0514": "berth-2" },
    };
    it("returns the recorded band of each linked berth, as a band and never minutes", async () => {
      let delayQueryValues: unknown[] | undefined;
      const pool = fakePool((text, values) => {
        if (text.includes("from map_version mv")) {
          return {
            rows: [mapVersionRow({ id: "delays-1", compiled_runtime_bundle: bundleWithTwoBerths })],
          };
        }
        if (text.includes("from trust_movement m")) {
          delayQueryValues = values;
          return {
            rows: [
              {
                td_area: "PX",
                berth_code: "0512",
                description: "1S99",
                run_key: "41",
                match_confidence: "weak",
                estimate_minutes: null,
                timetable_variation: 42,
                flags: 2 << 3, // late
                has_report: true,
              },
              // A berth not bound on this map is ignored rather than invented an element for.
              {
                td_area: "PX",
                berth_code: "9999",
                description: "5Z99",
                run_key: "42",
                match_confidence: "solid",
                estimate_minutes: 75,
                timetable_variation: null,
                flags: null,
                has_report: false,
              },
            ],
          };
        }
        throw new Error(`unexpected query: ${text}`);
      });

      const app = appAs();
      await registerMapRoutes(app, { pool });
      const response = await app.inject({ method: "GET", url: "/api/v1/maps/lancaster/delays" });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.mapSlug).toBe("lancaster");
      // A weak match is banded too (owner, 2026-09-29), with its confidence alongside.
      expect(body.delays).toEqual([
        {
          runKey: "41",
          elementId: "berth-1",
          description: "1S99",
          band: "moderate",
          minutesLate: 42,
          matchConfidence: "weak",
        },
      ]);
      expect(body.mode).toBe("live");
      // Asks about exactly the map's bound berths, in the TD berth projection.
      expect(delayQueryValues?.[0]).toEqual(["PX", "PX"]);
      expect(delayQueryValues?.[1]).toEqual(["0512", "0514"]);
    });

    it("404s for a map with no published version", async () => {
      const pool = fakePool((text) => {
        if (text.includes("from map_version mv")) return { rows: [] };
        throw new Error(`unexpected query: ${text}`);
      });
      const app = appAs();
      await registerMapRoutes(app, { pool });
      const response = await app.inject({ method: "GET", url: "/api/v1/maps/nowhere/delays" });
      expect(response.statusCode).toBe(404);
      expect(response.json().error.code).toBe("MAP_NOT_FOUND");
    });

    it("shares one answer per map between viewers for a few seconds", async () => {
      let delayQueries = 0;
      const pool = fakePool((text) => {
        if (text.includes("from map_version mv")) {
          return {
            rows: [mapVersionRow({ id: "delays-2", compiled_runtime_bundle: bundleWithTwoBerths })],
          };
        }
        if (text.includes("from trust_movement m")) {
          delayQueries += 1;
          return { rows: [] };
        }
        throw new Error(`unexpected query: ${text}`);
      });
      const app = appAs();
      await registerMapRoutes(app, { pool });
      await app.inject({ method: "GET", url: "/api/v1/maps/lancaster/delays" });
      await app.inject({ method: "GET", url: "/api/v1/maps/lancaster/delays" });
      expect(delayQueries).toBe(1);
    });

    it("answers playback for the whole minute of `at`, shared across the minute", async () => {
      const asked: unknown[] = [];
      const pool = fakePool((text, values) => {
        if (text.includes("from map_version mv")) {
          return {
            rows: [mapVersionRow({ id: "delays-3", compiled_runtime_bundle: bundleWithTwoBerths })],
          };
        }
        if (text.includes("from trust_movement m")) {
          asked.push(values?.[3]);
          return { rows: [] };
        }
        throw new Error(`unexpected query: ${text}`);
      });
      const app = appAs();
      await registerMapRoutes(app, { pool });
      const first = await app.inject({
        method: "GET",
        url: "/api/v1/maps/lancaster/delays?at=2026-05-01T10:15:42.500Z",
      });
      await app.inject({
        method: "GET",
        url: "/api/v1/maps/lancaster/delays?at=2026-05-01T10:15:05.000Z",
      });
      expect(first.statusCode).toBe(200);
      expect(first.json().mode).toBe("historical");
      expect(first.json().asOf).toBe("2026-05-01T10:15:00.000Z");
      expect(asked).toEqual(["2026-05-01T10:15:00.000Z"]);
    });

    it("rejects an unparseable or future `at`", async () => {
      const pool = fakePool((text) => {
        throw new Error(`unexpected query: ${text}`);
      });
      const app = appAs();
      await registerMapRoutes(app, { pool });
      const bad = await app.inject({ method: "GET", url: "/api/v1/maps/lancaster/delays?at=nope" });
      const future = await app.inject({
        method: "GET",
        url: `/api/v1/maps/lancaster/delays?at=${new Date(Date.now() + 3_600_000).toISOString()}`,
      });
      expect(bad.statusCode).toBe(400);
      expect(future.statusCode).toBe(400);
    });
  });
});
