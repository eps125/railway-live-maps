import { afterAll, describe, expect, it } from "vitest";
import { DEFAULT_DELAY_BAND_SETTINGS } from "@railway/domain";
import { createPool } from "./pool.js";
import {
  DelayBandVersionConflictError,
  getCurrentDelayBandConfig,
  listDelayBandConfigVersions,
  saveDelayBandConfig,
} from "./delayBandConfig.js";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required for integration tests`);
  return value;
}

const pool = createPool({ connectionString: requireEnv("DATABASE_URL") });

describe("delay band configuration (integration, migration 0065)", () => {
  afterAll(async () => {
    await pool.end();
  });

  it("saves each change as a new version, the newest in force, and refuses a stale save", async () => {
    // Inside a transaction that is rolled back: the bands in force are shared by every test.
    const client = await pool.connect();
    try {
      await client.query("begin");
      const before = await getCurrentDelayBandConfig(client);
      expect(before.version).toBeGreaterThanOrEqual(1);

      const edited = {
        bands: [
          ...DEFAULT_DELAY_BAND_SETTINGS.bands,
          { id: "extreme", fromMinutes: 120, label: "Extreme", colour: "#8250df" },
        ],
        noInfo: { label: "Unknown", colour: "#445566" },
      };
      const saved = await saveDelayBandConfig(client, edited, {
        expectedVersion: before.version,
        createdBy: "test",
        createdByUserId: null,
        note: "integration test",
      });
      expect(saved).toMatchObject({ version: before.version + 1, ...edited, createdBy: "test" });
      expect(await getCurrentDelayBandConfig(client)).toEqual({
        version: before.version + 1,
        ...edited,
      });
      const history = await listDelayBandConfigVersions(client, 2);
      expect(history.map((v) => v.version)).toEqual([before.version + 1, before.version]);

      await expect(
        saveDelayBandConfig(client, DEFAULT_DELAY_BAND_SETTINGS, {
          expectedVersion: before.version,
          createdBy: "test",
          createdByUserId: null,
          note: null,
        }),
      ).rejects.toBeInstanceOf(DelayBandVersionConflictError);
    } finally {
      await client.query("rollback");
      client.release();
    }
  });

  it("seeds version 1 with Milestone 82's bands (keep migration 0065 and the domain in step)", async () => {
    const { rows } = await pool.query<{ bands: unknown; no_info: unknown }>(
      `select bands, no_info from delay_band_config where version = 1`,
    );
    expect(rows[0]).toEqual({
      bands: DEFAULT_DELAY_BAND_SETTINGS.bands,
      no_info: DEFAULT_DELAY_BAND_SETTINGS.noInfo,
    });
  });
});
