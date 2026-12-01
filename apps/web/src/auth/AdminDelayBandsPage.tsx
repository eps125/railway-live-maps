import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DEFAULT_DELAY_BAND_SETTINGS,
  MAX_DELAY_BANDS,
  delayBandFor,
  delayBandRangeText,
  validateDelayBandSettings,
  type DelayBandConfig,
  type DelayBandDefinition,
  type DelayBandSettings,
} from "@railway/domain";
import { readApiJson } from "../editor/apiJson.js";
import { formatLondon } from "./accessCodeFormat.js";
import { DelayKey } from "../map/DelayKey.js";
import { delayStroke, setDelayBandConfig } from "../map/delayBandConfig.js";

/** The dark headcode text drawn on a berth (MapRenderer); colours are checked against it. */
const HEADCODE_TEXT = "#04101f";
/** The normal occupied-berth blue, which "no information" uses unless given a colour. */
const NORMAL_BLUE = "#3d7fc4";
const NEW_BAND_COLOUR = "#a371f7";
/** Sample trains for the preview: minutes late (negative = early, null = no report). */
const SAMPLES: Array<{ headcode: string; minutes: number | null }> = [
  { headcode: "1S48", minutes: -3 },
  { headcode: "9H21", minutes: 7 },
  { headcode: "4M11", minutes: 18 },
  { headcode: "1A62", minutes: 27 },
  { headcode: "6K05", minutes: 44 },
  { headcode: "5C48", minutes: 75 },
  { headcode: "1M99", minutes: 130 },
  { headcode: "2Y32", minutes: null },
];

interface DraftBand {
  id: string;
  /** As typed, so a half-typed number ("-", "") doesn't jump about. */
  fromText: string;
  label: string;
  colour: string;
}

interface Draft {
  bands: DraftBand[];
  noInfoLabel: string;
  noInfoColour: string | null;
}

interface SavedVersion extends DelayBandSettings {
  version: number;
  note: string | null;
  createdBy: string;
  createdAt: string;
}

interface AdminResponse {
  current: DelayBandConfig;
  versions: SavedVersion[];
}

function toDraft(settings: DelayBandSettings): Draft {
  return {
    bands: settings.bands.map((band) => ({
      id: band.id,
      fromText: band.fromMinutes === null ? "" : String(band.fromMinutes),
      label: band.label,
      colour: band.colour,
    })),
    noInfoLabel: settings.noInfo.label,
    noInfoColour: settings.noInfo.colour,
  };
}

/** What the draft would save. A "From" that isn't a whole number is passed through as NaN so
 * validation names the row. Exported for tests. */
export function draftSettings(draft: Draft): DelayBandSettings {
  return {
    bands: draft.bands.map((band, i) => ({
      id: band.id,
      fromMinutes:
        i === 0 ? null : band.fromText.trim() === "" ? Number.NaN : Number(band.fromText),
      label: band.label,
      colour: band.colour,
    })),
    noInfo: { label: draft.noInfoLabel, colour: draft.noInfoColour },
  };
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** WCAG contrast ratio between two `#rrggbb` colours. Exported for tests. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** A slug for a new band that no other band in the draft uses. */
function newBandId(bands: readonly DraftBand[]): string {
  const taken = new Set(bands.map((b) => b.id));
  for (let n = bands.length + 1; ; n++) if (!taken.has(`band_${n}`)) return `band_${n}`;
}

/** Same bands and "no information", ignoring anything else a served config carries (its
 * version). */
function sameSettings(a: DelayBandSettings, b: DelayBandSettings): boolean {
  return (
    JSON.stringify({ bands: a.bands, noInfo: a.noInfo }) ===
    JSON.stringify({ bands: b.bands, noInfo: b.noInfo })
  );
}

function ContrastCell({ colour }: { colour: string }): JSX.Element {
  if (!/^#[0-9a-f]{6}$/i.test(colour)) return <td />;
  const ratio = contrastRatio(colour, HEADCODE_TEXT);
  const low = ratio < 4.5;
  return (
    <td className={`delay-bands__contrast${low ? " delay-bands__contrast--low" : ""}`}>
      {ratio.toFixed(1)}:1{low ? " low" : ""}
    </td>
  );
}

/**
 * ADR 0023 (owner, 2026-12-01): Admin › Delay colours. An ordered list of bands, each from a
 * number of minutes late up to the next, with a label and a colour; plus "no information", which
 * always exists. Checked as you type with the same rules the API applies; saving makes a new
 * version that the map, its key, playback and the train panel pick up without a redeploy (open
 * maps within a minute). Every version is kept and can be loaded back into the editor.
 */
export function AdminDelayBandsPage(): JSX.Element {
  const [loaded, setLoaded] = useState<AdminResponse | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [tryText, setTryText] = useState("22");

  const load = useCallback(async (resetDraft: boolean) => {
    try {
      const response = await fetch("/api/v1/admin/delay-bands");
      const body = await readApiJson<AdminResponse & { error?: { message: string } }>(response);
      if (!response.ok) throw new Error(body.error?.message ?? `HTTP ${response.status}`);
      setLoaded(body);
      setDelayBandConfig(body.current);
      if (resetDraft) setDraft(toDraft(body.current));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void load(true);
  }, [load]);

  const settings = useMemo(() => (draft ? draftSettings(draft) : null), [draft]);
  const validation = useMemo(
    () => (settings ? validateDelayBandSettings(settings) : null),
    [settings],
  );
  const valid = validation?.ok ? validation.value : null;
  const unchanged = valid && loaded ? sameSettings(valid, loaded.current) : true;

  if (error && !loaded) {
    return (
      <div className="admin-users-page delay-bands">
        <h2>Delay colours</h2>
        <p role="alert" className="app-error">
          {error}
        </p>
      </div>
    );
  }
  if (!loaded || !draft || !settings) return <p className="app-loading">Loading…</p>;

  const current = loaded.current;
  const errors = validation && !validation.ok ? validation.errors : [];
  const previewBands: DelayBandDefinition[] = valid?.bands ?? [];

  function update(change: (draft: Draft) => Draft): void {
    setDraft((prev) => (prev ? change(prev) : prev));
    setStatus(null);
  }
  function updateBand(index: number, patch: Partial<DraftBand>): void {
    update((d) => ({
      ...d,
      bands: d.bands.map((band, i) => (i === index ? { ...band, ...patch } : band)),
    }));
  }
  function addBand(): void {
    update((d) => {
      const last = d.bands[d.bands.length - 1];
      const lastFrom = last && last.fromText.trim() !== "" ? Number(last.fromText) : 0;
      const from = Number.isInteger(lastFrom) ? lastFrom + 30 : 30;
      return {
        ...d,
        bands: [
          ...d.bands,
          {
            id: newBandId(d.bands),
            fromText: String(from),
            label: `${from}+ late`,
            colour: NEW_BAND_COLOUR,
          },
        ],
      };
    });
  }
  function removeBand(index: number): void {
    update((d) => {
      const bands = d.bands.filter((_, i) => i !== index);
      // The first band never has a lower bound: removing the first promotes the next.
      if (bands[0]) bands[0] = { ...bands[0], fromText: "" };
      return { ...d, bands };
    });
  }

  async function save(): Promise<void> {
    if (!valid) return;
    setSaving(true);
    setStatus(null);
    try {
      const response = await fetch("/api/v1/admin/delay-bands", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          expectedVersion: current.version,
          ...valid,
          note: note.trim() || null,
        }),
      });
      const body = await readApiJson<SavedVersion & { error?: { message: string } }>(response);
      if (!response.ok) throw new Error(body.error?.message ?? `HTTP ${response.status}`);
      setDelayBandConfig({ version: body.version, bands: body.bands, noInfo: body.noInfo });
      setNote("");
      setStatus(`Saved as version ${body.version}. Open maps pick it up within a minute.`);
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  const tryMinutes = tryText.trim() === "" ? null : Math.floor(Number(tryText));
  const tryBand =
    tryMinutes !== null && Number.isFinite(tryMinutes)
      ? delayBandFor(previewBands, tryMinutes)
      : null;

  return (
    <div className="admin-users-page delay-bands">
      <h2>Delay colours</h2>
      <p className="delay-bands__intro">
        Each band starts at a number of minutes late and runs up to the next band; the first also
        covers trains running early. Saving applies the bands to the live map, playback, the delay
        key and the train panel. Nothing is recalculated, so you can change them back at any time.
      </p>
      {error ? (
        <p role="alert" className="app-error">
          {error}
        </p>
      ) : null}

      <div className="delay-bands__table-wrap">
        <table className="users-table delay-bands__table">
          <thead>
            <tr>
              <th>From (min late)</th>
              <th>Covers</th>
              <th>Label</th>
              <th>Colour</th>
              <th>Headcode contrast</th>
              <th>
                <span className="visually-hidden">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {draft.bands.map((band, i) => (
              <tr key={band.id}>
                <td>
                  {i === 0 ? (
                    <span className="delay-bands__muted">any (incl. early)</span>
                  ) : (
                    <input
                      id={`delay-band-from-${band.id}`}
                      type="number"
                      step={1}
                      className="delay-bands__from"
                      value={band.fromText}
                      aria-label={`Band ${i + 1} starts at minutes late`}
                      onChange={(e) => updateBand(i, { fromText: e.target.value })}
                    />
                  )}
                </td>
                <td className="delay-bands__muted">
                  {valid ? `${delayBandRangeText(valid.bands, i)} min` : ""}
                </td>
                <td>
                  <input
                    id={`delay-band-label-${band.id}`}
                    type="text"
                    value={band.label}
                    aria-label={`Band ${i + 1} label`}
                    onChange={(e) => updateBand(i, { label: e.target.value })}
                  />
                </td>
                <td>
                  <span className="delay-bands__colour">
                    <input
                      id={`delay-band-colour-${band.id}`}
                      type="color"
                      value={band.colour}
                      aria-label={`Band ${i + 1} colour`}
                      onChange={(e) => updateBand(i, { colour: e.target.value })}
                    />
                    <code>{band.colour}</code>
                  </span>
                </td>
                <ContrastCell colour={band.colour} />
                <td>
                  <button
                    type="button"
                    className="btn"
                    disabled={draft.bands.length <= 1}
                    aria-label={`Remove band ${i + 1}`}
                    onClick={() => removeBand(i)}
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))}
            <tr className="delay-bands__noinfo">
              <td className="delay-bands__muted">—</td>
              <td className="delay-bands__muted">no report, or no minutes</td>
              <td>
                <input
                  id="delay-band-label-noinfo"
                  type="text"
                  value={draft.noInfoLabel}
                  aria-label="No information label"
                  onChange={(e) => update((d) => ({ ...d, noInfoLabel: e.target.value }))}
                />
              </td>
              <td>
                <span className="delay-bands__colour">
                  <input
                    id="delay-band-colour-noinfo"
                    type="color"
                    value={draft.noInfoColour ?? NORMAL_BLUE}
                    aria-label="No information colour"
                    onChange={(e) => update((d) => ({ ...d, noInfoColour: e.target.value }))}
                  />
                  {draft.noInfoColour ? (
                    <>
                      <code>{draft.noInfoColour}</code>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => update((d) => ({ ...d, noInfoColour: null }))}
                      >
                        Use normal blue
                      </button>
                    </>
                  ) : (
                    <span className="delay-bands__muted">normal blue</span>
                  )}
                </span>
              </td>
              <ContrastCell colour={draft.noInfoColour ?? NORMAL_BLUE} />
              <td />
            </tr>
          </tbody>
        </table>
      </div>

      {errors.length > 0 ? (
        <ul className="delay-bands__errors" role="alert">
          {errors.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      ) : null}

      <div className="delay-bands__actions">
        <button
          type="button"
          className="btn"
          disabled={draft.bands.length >= MAX_DELAY_BANDS}
          onClick={addBand}
        >
          Add band
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => update(() => toDraft(DEFAULT_DELAY_BAND_SETTINGS))}
        >
          Load the defaults
        </button>
        <button type="button" className="btn" onClick={() => update(() => toDraft(current))}>
          Undo changes
        </button>
        <input
          id="delay-band-note"
          type="text"
          className="delay-bands__note"
          placeholder="Note (optional)"
          maxLength={200}
          value={note}
          aria-label="Note for this version"
          onChange={(e) => setNote(e.target.value)}
        />
        <button
          type="button"
          className="btn btn--primary"
          disabled={!valid || unchanged || saving}
          onClick={() => void save()}
        >
          {saving ? "Saving…" : `Save as version ${current.version + 1}`}
        </button>
      </div>
      {status ? (
        <p className="delay-bands__status" role="status">
          {status}
        </p>
      ) : null}
      <p className="field-hint">
        {draft.bands.length} of {MAX_DELAY_BANDS} bands. Bounds are whole minutes and must go up
        from row to row; a band ends where the next begins, so there can&apos;t be gaps. Contrast is
        against the dark headcode text; under 4.5:1 is flagged but allowed.
      </p>

      <section className="delay-bands__panel" aria-labelledby="delay-bands-preview">
        <h3 id="delay-bands-preview">Preview</h3>
        {valid ? (
          <>
            <DelayKey config={valid} />
            <div className="delay-bands__trains">
              {SAMPLES.map((sample) => {
                const band = delayBandFor(previewBands, sample.minutes);
                const fill = band?.colour ?? draft.noInfoColour ?? NORMAL_BLUE;
                return (
                  <span key={sample.headcode} className="delay-bands__train">
                    <span
                      className="delay-bands__berth"
                      style={{ background: fill, borderColor: delayStroke(fill) }}
                    >
                      {sample.headcode}
                    </span>
                    <span className="delay-bands__muted">
                      {sample.minutes === null
                        ? "no report"
                        : sample.minutes < 0
                          ? `${-sample.minutes} early`
                          : `${sample.minutes} late`}
                    </span>
                  </span>
                );
              })}
            </div>
            <label className="delay-bands__try">
              Try minutes late{" "}
              <input
                id="delay-band-try"
                type="number"
                value={tryText}
                onChange={(e) => setTryText(e.target.value)}
              />{" "}
              <span>{tryBand ? `→ ${tryBand.label}` : ""}</span>
            </label>
          </>
        ) : (
          <p className="delay-bands__muted">Fix the problems above to see the preview.</p>
        )}
      </section>

      <section className="delay-bands__panel" aria-labelledby="delay-bands-history">
        <h3 id="delay-bands-history">History</h3>
        <ul className="delay-bands__history">
          {loaded.versions.map((version) => (
            <li key={version.version}>
              <span className="delay-bands__version">v{version.version}</span>
              <span>
                {version.bands.length} band{version.bands.length === 1 ? "" : "s"}:{" "}
                {version.bands
                  .map((band, i) => `${band.label} ${delayBandRangeText(version.bands, i)}`)
                  .join(", ")}
                {version.note ? ` (${version.note})` : ""}
              </span>
              <span className="delay-bands__muted">
                {version.createdBy} · {formatLondon(version.createdAt)}
              </span>
              {version.version === current.version ? (
                <span className="delay-bands__muted">in force</span>
              ) : (
                <button
                  type="button"
                  className="btn"
                  onClick={() => update(() => toDraft(version))}
                >
                  Load into editor
                </button>
              )}
            </li>
          ))}
        </ul>
        <p className="field-hint">
          Every save is a new version and goes in the audit log. To go back, load an old version and
          save it.
        </p>
      </section>
    </div>
  );
}
