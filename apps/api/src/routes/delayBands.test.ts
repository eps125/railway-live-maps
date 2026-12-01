import { describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { DEFAULT_DELAY_BAND_SETTINGS } from "@railway/domain";
import { appAs, viewerWith, OPEN_SITE_GUEST } from "../lib/testViewers.js";
import {
  DelayBandConfigCache,
  registerDelayBandAdminRoutes,
  registerDelayBandRoutes,
} from "./delayBands.js";

type Row = Record<string, unknown>;

/** A fake pool holding `delay_band_config` rows in memory, enough for the routes' queries. */
function fakeConfigPool(rows: Row[]) {
  const queries: string[] = [];
  const query = async (text: string, values?: unknown[]) => {
    queries.push(text);
    if (/^(begin|commit|rollback)$/.test(text)) return { rows: [] };
    if (text.includes("insert into admin_audit_log")) return { rows: [] };
    if (text.includes("select max(version)")) {
      return {
        rows: [{ version: rows.length ? Math.max(...rows.map((r) => r.version as number)) : null }],
      };
    }
    if (text.includes("insert into delay_band_config")) {
      const row = {
        version: values![0],
        bands: JSON.parse(values![1] as string),
        no_info: JSON.parse(values![2] as string),
        note: values![3],
        created_by: values![4],
        created_at: new Date("2026-12-01T12:00:00Z"),
      };
      rows.push(row);
      return { rows: [row] };
    }
    if (text.includes("from delay_band_config order by version desc")) {
      return { rows: [...rows].sort((a, b) => (b.version as number) - (a.version as number)) };
    }
    throw new Error(`unexpected query: ${text}`);
  };
  const pool = {
    query,
    connect: async () => ({ query, release: () => undefined }),
  } as unknown as Pool;
  return { pool, queries };
}

const V1: Row = {
  version: 1,
  bands: DEFAULT_DELAY_BAND_SETTINGS.bands,
  no_info: DEFAULT_DELAY_BAND_SETTINGS.noInfo,
  note: null,
  created_by: "migration 0065",
  created_at: new Date("2026-12-01T00:00:00Z"),
};

const EDITED = {
  bands: [
    { id: "on_time", fromMinutes: null, label: "On time", colour: "#3fb950" },
    { id: "minor", fromMinutes: 10, label: "Minor", colour: "#e8c93a" },
  ],
  noInfo: { label: "No report", colour: null },
};

async function adminApp(pool: Pool, permissions = viewerWith()) {
  const cache = new DelayBandConfigCache(pool);
  const app = appAs(permissions);
  await registerDelayBandRoutes(app, { pool, cache });
  await registerDelayBandAdminRoutes(app, { pool, cache });
  return app;
}

describe("delay band routes (ADR 0023)", () => {
  it("serves the bands in force to anyone", async () => {
    const { pool } = fakeConfigPool([V1]);
    const app = await adminApp(pool, viewerWith(OPEN_SITE_GUEST, null));
    const response = await app.inject({ method: "GET", url: "/api/v1/delay-bands" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ version: 1, ...DEFAULT_DELAY_BAND_SETTINGS });
  });

  it("saves a valid edit as the next version and serves it at once", async () => {
    const rows = [V1];
    const { pool, queries } = fakeConfigPool(rows);
    const app = await adminApp(pool);
    await app.inject({ method: "GET", url: "/api/v1/delay-bands" }); // warm the cache
    const saved = await app.inject({
      method: "PUT",
      url: "/api/v1/admin/delay-bands",
      payload: { expectedVersion: 1, ...EDITED, note: "yellow from 10" },
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({ version: 2, ...EDITED, note: "yellow from 10" });
    expect(queries.some((q) => q.includes("insert into admin_audit_log"))).toBe(true);
    const after = await app.inject({ method: "GET", url: "/api/v1/delay-bands" });
    expect(after.json()).toEqual({ version: 2, ...EDITED });
  });

  it("refuses an invalid edit with the validation messages, and saves nothing", async () => {
    const rows = [V1];
    const { pool } = fakeConfigPool(rows);
    const app = await adminApp(pool);
    const response = await app.inject({
      method: "PUT",
      url: "/api/v1/admin/delay-bands",
      payload: {
        expectedVersion: 1,
        bands: [EDITED.bands[0], { ...EDITED.bands[1], fromMinutes: null }],
        noInfo: EDITED.noInfo,
      },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.details.errors).toEqual([
      'Row 2: "From" must be a whole number of minutes.',
    ]);
    expect(rows).toHaveLength(1);
  });

  it("refuses a save made from a version someone else has replaced", async () => {
    const rows = [V1, { ...V1, version: 2 }];
    const { pool } = fakeConfigPool(rows);
    const app = await adminApp(pool);
    const response = await app.inject({
      method: "PUT",
      url: "/api/v1/admin/delay-bands",
      payload: { expectedVersion: 1, ...EDITED },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.details).toEqual({ currentVersion: 2 });
    expect(rows).toHaveLength(2);
  });

  it("needs admin.delay_bands to read the history or save", async () => {
    const { pool } = fakeConfigPool([V1]);
    const app = await adminApp(pool, viewerWith(["admin.users"]));
    expect((await app.inject({ method: "GET", url: "/api/v1/admin/delay-bands" })).statusCode).toBe(
      403,
    );
    expect(
      (
        await app.inject({
          method: "PUT",
          url: "/api/v1/admin/delay-bands",
          payload: { expectedVersion: 1, ...EDITED },
        })
      ).statusCode,
    ).toBe(403);
  });
});
