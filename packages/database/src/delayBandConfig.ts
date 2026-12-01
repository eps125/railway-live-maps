import {
  DEFAULT_DELAY_BAND_CONFIG,
  delayBandConfigFromStored,
  type DelayBandConfig,
  type DelayBandSettings,
} from "@railway/domain";
import type { Queryable } from "./checkpoint.js";

/**
 * ADR 0023: the saved versions of the delay colour bands (`delay_band_config`, migration 0065).
 * Append-only; the highest version is in force. A missing table or row reads as the default
 * (Milestone 82's bands), so the maps keep working before the migration is applied.
 */

export interface DelayBandConfigVersion extends DelayBandConfig {
  note: string | null;
  createdBy: string;
  createdAt: Date;
}

interface ConfigRow {
  version: number;
  bands: unknown;
  no_info: unknown;
  note: string | null;
  created_by: string;
  created_at: Date;
}

function toVersion(row: ConfigRow): DelayBandConfigVersion {
  return {
    ...delayBandConfigFromStored(row.version, row.bands, row.no_info),
    note: row.note,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

/** PostgreSQL's "relation does not exist": the migration hasn't been applied yet. */
function isMissingTable(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === "42P01";
}

/** The configuration in force now. */
export async function getCurrentDelayBandConfig(db: Queryable): Promise<DelayBandConfig> {
  try {
    const { rows } = await db.query<ConfigRow>(
      `select version, bands, no_info, note, created_by, created_at
         from delay_band_config order by version desc limit 1`,
    );
    const row = rows[0];
    if (!row) return DEFAULT_DELAY_BAND_CONFIG;
    const { version, bands, noInfo } = toVersion(row);
    return { version, bands, noInfo };
  } catch (error) {
    if (isMissingTable(error)) return DEFAULT_DELAY_BAND_CONFIG;
    throw error;
  }
}

/** Every saved version, newest first (the admin page's history). */
export async function listDelayBandConfigVersions(
  db: Queryable,
  limit = 50,
): Promise<DelayBandConfigVersion[]> {
  const { rows } = await db.query<ConfigRow>(
    `select version, bands, no_info, note, created_by, created_at
       from delay_band_config order by version desc limit $1`,
    [limit],
  );
  return rows.map(toVersion);
}

/** Someone else saved since the editor loaded `expectedVersion`. */
export class DelayBandVersionConflictError extends Error {
  constructor(readonly currentVersion: number) {
    super(`delay bands are now at version ${currentVersion}`);
  }
}

/**
 * Saves `settings` (already validated) as the next version. `expectedVersion` is the version the
 * editor started from: if another save got in first, nothing is written and
 * `DelayBandVersionConflictError` says which version is current — never a silent overwrite.
 * The primary key settles a race between two saves of the same next version.
 */
export async function saveDelayBandConfig(
  db: Queryable,
  settings: DelayBandSettings,
  opts: {
    expectedVersion: number;
    createdBy: string;
    createdByUserId: string | null;
    note: string | null;
  },
): Promise<DelayBandConfigVersion> {
  const current = await db.query<{ version: number | null }>(
    `select max(version) as version from delay_band_config`,
  );
  const currentVersion = current.rows[0]?.version ?? 0;
  if (currentVersion !== opts.expectedVersion) {
    throw new DelayBandVersionConflictError(currentVersion);
  }
  try {
    const { rows } = await db.query<ConfigRow>(
      `insert into delay_band_config
         (version, bands, no_info, note, created_by, created_by_user_id)
       values ($1, $2::jsonb, $3::jsonb, $4, $5, $6)
       returning version, bands, no_info, note, created_by, created_at`,
      [
        currentVersion + 1,
        JSON.stringify(settings.bands),
        JSON.stringify(settings.noInfo),
        opts.note,
        opts.createdBy,
        opts.createdByUserId,
      ],
    );
    return toVersion(rows[0]!);
  } catch (error) {
    if ((error as { code?: string } | null)?.code === "23505") {
      throw new DelayBandVersionConflictError(currentVersion + 1);
    }
    throw error;
  }
}
