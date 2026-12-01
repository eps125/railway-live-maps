import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import {
  DelayBandVersionConflictError,
  getCurrentDelayBandConfig,
  listDelayBandConfigVersions,
  saveDelayBandConfig,
  type DelayBandConfigVersion,
} from "@railway/database";
import { validateDelayBandSettings, type DelayBandConfig } from "@railway/domain";
import { apiError } from "../lib/queryRange.js";
import { audit } from "../lib/audit.js";
import { actorName, needs } from "../lib/viewer.js";

export interface DelayBandRoutesDeps {
  pool: Pool;
  cache: DelayBandConfigCache;
}

/** The bands in force are read on every map load and by every open map once a minute, so one
 * answer is shared for this long. A save clears it at once on this API instance. */
const CONFIG_CACHE_MS = 15_000;
const NOTE_MAX_LENGTH = 200;

function versionResponse(version: DelayBandConfigVersion) {
  return {
    version: version.version,
    bands: version.bands,
    noInfo: version.noInfo,
    note: version.note,
    createdBy: version.createdBy,
    createdAt: version.createdAt.toISOString(),
  };
}

/** The bands in force, shared between requests for `CONFIG_CACHE_MS`. */
export class DelayBandConfigCache {
  private cached: { config: DelayBandConfig; at: number } | null = null;

  constructor(private readonly pool: Pool) {}

  async current(): Promise<DelayBandConfig> {
    if (this.cached && Date.now() - this.cached.at < CONFIG_CACHE_MS) return this.cached.config;
    const config = await getCurrentDelayBandConfig(this.pool);
    this.cached = { config, at: Date.now() };
    return config;
  }

  invalidate(): void {
    this.cached = null;
  }
}

/**
 * ADR 0023: `GET /api/v1/delay-bands`, the bands in force. Public: the map, its key, playback and
 * the train panel all draw from it, and nothing in it is private.
 */
export async function registerDelayBandRoutes(
  app: FastifyInstance,
  deps: DelayBandRoutesDeps,
): Promise<void> {
  app.get("/api/v1/delay-bands", async (_request, reply) => {
    reply.header("cache-control", "no-cache");
    return deps.cache.current();
  });
}

/**
 * ADR 0023: the admin side, registered in the admin scope (which resolves the viewer).
 *
 *  - `GET /api/v1/admin/delay-bands`: the bands in force plus saved versions, for the admin page.
 *  - `PUT /api/v1/admin/delay-bands`: save a new version (`admin.delay_bands`), checked by the
 *    same `validateDelayBandSettings` the page uses, against the version the editor started from
 *    (409 if someone else saved first). Audited in the same transaction.
 */
export async function registerDelayBandAdminRoutes(
  app: FastifyInstance,
  deps: DelayBandRoutesDeps,
): Promise<void> {
  const { pool, cache } = deps;

  app.get("/api/v1/admin/delay-bands", { preHandler: needs("admin.delay_bands") }, async () => ({
    current: await getCurrentDelayBandConfig(pool),
    versions: (await listDelayBandConfigVersions(pool)).map(versionResponse),
  }));

  app.put<{
    Body: { expectedVersion?: unknown; bands?: unknown; noInfo?: unknown; note?: unknown };
  }>(
    "/api/v1/admin/delay-bands",
    { preHandler: needs("admin.delay_bands") },
    async (request, reply) => {
      const body = request.body ?? {};
      if (typeof body.expectedVersion !== "number" || !Number.isInteger(body.expectedVersion)) {
        reply.code(400);
        return apiError("VALIDATION_ERROR", "expectedVersion (the version you edited) is required");
      }
      if (
        body.note !== undefined &&
        body.note !== null &&
        (typeof body.note !== "string" || body.note.length > NOTE_MAX_LENGTH)
      ) {
        reply.code(400);
        return apiError("VALIDATION_ERROR", `note must be text of at most ${NOTE_MAX_LENGTH}`);
      }
      const checked = validateDelayBandSettings({ bands: body.bands, noInfo: body.noInfo });
      if (!checked.ok) {
        reply.code(400);
        return apiError("VALIDATION_ERROR", checked.errors.join(" "), { errors: checked.errors });
      }
      const note = typeof body.note === "string" && body.note.trim() ? body.note.trim() : null;
      const before = await getCurrentDelayBandConfig(pool);

      const client = await pool.connect();
      try {
        await client.query("begin");
        const saved = await saveDelayBandConfig(client, checked.value, {
          expectedVersion: body.expectedVersion,
          createdBy: actorName(request) ?? "unknown",
          createdByUserId: request.viewer?.user?.id ?? null,
          note,
        });
        await audit(
          client,
          request,
          "delay_bands.save",
          { type: "delay_band_config", id: String(saved.version) },
          {
            from: { version: before.version, bands: before.bands, noInfo: before.noInfo },
            to: { version: saved.version, bands: saved.bands, noInfo: saved.noInfo },
            ...(note ? { note } : {}),
          },
        );
        await client.query("commit");
        cache.invalidate();
        return versionResponse(saved);
      } catch (error) {
        await client.query("rollback");
        if (error instanceof DelayBandVersionConflictError) {
          reply.code(409);
          return apiError(
            "VERSION_CONFLICT",
            `Someone else saved version ${error.currentVersion} while you were editing. Reload to see it.`,
            { currentVersion: error.currentVersion },
          );
        }
        throw error;
      } finally {
        client.release();
      }
    },
  );
}
