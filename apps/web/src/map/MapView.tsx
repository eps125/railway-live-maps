import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { CompiledMapBundle } from "@railway/map-schema";
import { useCan } from "../auth/permissions.js";
import { useMapData } from "./useMapData.js";
import { MapRenderer } from "./MapRenderer.js";
import { LiveStatusBanner } from "./LiveStatusBanner.js";
import { PlaybackControls } from "./PlaybackControls.js";
import { PLAYBACK_SPEEDS, usePlayback } from "./usePlayback.js";
import { SClassMiniPanel } from "./SClassMiniPanel.js";
import { DelayKey } from "./DelayKey.js";
import { matchDelayBands, useDelayBands } from "./delayBands.js";
import { delayBandCssVars, useDelayBandConfig } from "./delayBandConfig.js";
import { SHORT_NOTICE } from "../notice.js";

/**
 * 2026-10-30 (owner request: on a phone half the screen was buttons and panels): the map and what
 * floats over it — a "Key" chip that opens the delay colour key, and the short unofficial notice
 * (only without `map.hide_notice`, owner's choice; the full notice is always in the header menu
 * and the map options).
 */
function MapStage({
  children,
  delayColours,
  showNotice,
}: {
  children: ReactNode;
  delayColours: boolean;
  showNotice: boolean;
}): JSX.Element {
  const [keyOpen, setKeyOpen] = useState(false);
  // ADR 0023: the configured bands' colours, as CSS custom properties the berths read — only
  // while Delay colours is on, so "no information"'s own colour never shows otherwise.
  const config = useDelayBandConfig();
  const style = useMemo(
    () => (delayColours ? delayBandCssVars(config) : undefined),
    [delayColours, config],
  );
  return (
    <div className="map-page__stage" style={style}>
      {children}
      {showNotice ? <p className="map-page__notice">{SHORT_NOTICE}</p> : null}
      {delayColours ? (
        <div className="map-page__key">
          {keyOpen ? (
            <div className="map-page__key-pop">
              <DelayKey />
            </div>
          ) : null}
          <button
            type="button"
            className="map-page__key-btn"
            aria-expanded={keyOpen}
            onClick={() => setKeyOpen((open) => !open)}
          >
            Key
          </button>
        </div>
      ) : null}
    </div>
  );
}

export interface MapViewProps {
  slug: string;
  /** Milestone 31: from a places-search click-through (`?center=<elementId>`) — jump to and
   * centre the initial view on this element instead of the remembered/default view. */
  centerElementId?: string | null;
  /** Milestone 32: from a boundary click-through on the adjacent map (`?boundary=<name>`) —
   * resolved below to this map's own boundary element of that name (if any) and passed through
   * as `centerElementId`. Unresolved (stale/renamed boundary, or no match) falls back to the
   * remembered/default view — never a hard error. */
  centerBoundaryName?: string | null;
  /** Milestone 65: arrived by a boundary link from a map in playback — open in playback at the
   * same moment (`?at=&speed=&play=1`) rather than live. */
  initialPlayback?: { atMs: number; speed: number; playing: boolean } | null;
}

const S_CLASS_PANEL_KEY = "rlm.sClassPanelOpen";

/** The mini explorer stays open across maps within a tab (a boundary link remounts the view). */
function readPanelOpen(): boolean {
  try {
    return window.sessionStorage.getItem(S_CLASS_PANEL_KEY) === "true";
  } catch {
    return false;
  }
}

function writePanelOpen(open: boolean): void {
  try {
    window.sessionStorage.setItem(S_CLASS_PANEL_KEY, String(open));
  } catch {
    /* ignore — the panel still works for this page */
  }
}

/** 2026-09-30 (owner): while playback is open, its clock, speed and play/pause live in the URL
 * (`?at=&speed=&play=1` — the same parameters a boundary link carries, which App already reads
 * on load), so a refresh reopens playback exactly where it was. Written with `replaceState`, so
 * it adds no history entries, and only when something actually changed. */
export function writePlaybackParams(state: {
  atIso: string;
  speed: number;
  playing: boolean;
}): void {
  try {
    const url = new URL(window.location.href);
    const at = new Date(Math.floor(Date.parse(state.atIso) / 1000) * 1000).toISOString();
    url.searchParams.set("at", at);
    url.searchParams.set("speed", String(state.speed));
    if (state.playing) url.searchParams.set("play", "1");
    else url.searchParams.delete("play");
    if (url.toString() !== window.location.href) {
      window.history.replaceState(window.history.state, "", url.toString());
    }
  } catch {
    /* ignore — playback still works, a refresh just returns to live */
  }
}

/** How often the playback URL is refreshed — the clock runs continuously while playing, and
 * browsers throttle a page that calls `replaceState` too often. */
const PLAYBACK_URL_INTERVAL_MS = 1000;

/** Drop the playback position from the URL, so a refresh after returning to live stays live. */
function clearPlaybackParams(): void {
  try {
    const url = new URL(window.location.href);
    if (!["at", "speed", "play"].some((key) => url.searchParams.has(key))) return;
    for (const key of ["at", "speed", "play"]) url.searchParams.delete(key);
    window.history.replaceState(window.history.state, "", url.toString());
  } catch {
    /* ignore */
  }
}

const EMPTY_BERTHS_KEY = "rlm.showEmptyBerths";

/** ADR 0004 D5: per-viewer "show empty berths" preference, remembered across reloads. Reads
 * fail closed to the default (`true`) — a private window or blocked storage must not break the
 * map. */
function readShowEmptyBerths(): boolean {
  try {
    return window.localStorage.getItem(EMPTY_BERTHS_KEY) !== "false";
  } catch {
    return true;
  }
}

function writeShowEmptyBerths(value: boolean): void {
  try {
    window.localStorage.setItem(EMPTY_BERTHS_KEY, String(value));
  } catch {
    /* ignore — the toggle still works for this session via React state */
  }
}

const SIGNAL_NUMBERS_KEY = "rlm.showSignalNumbers";

/** ADR 0017: an admin's "Signal numbers" choice, remembered in this browser. Off by default. */
function readShowSignalNumbers(): boolean {
  try {
    return window.localStorage.getItem(SIGNAL_NUMBERS_KEY) === "true";
  } catch {
    return false;
  }
}

function writeShowSignalNumbers(value: boolean): void {
  try {
    window.localStorage.setItem(SIGNAL_NUMBERS_KEY, String(value));
  } catch {
    /* ignore — the toggle still works for this session via React state */
  }
}

const DELAY_COLOURS_KEY = "rlm.delayColours";

/** Milestone 82: a viewer's "Delay colours" choice, remembered in this browser. Off by default;
 * open to every visitor (owner, 2026-09-29). */
function readDelayColours(): boolean {
  try {
    return window.localStorage.getItem(DELAY_COLOURS_KEY) === "true";
  } catch {
    return false;
  }
}

function writeDelayColours(value: boolean): void {
  try {
    window.localStorage.setItem(DELAY_COLOURS_KEY, String(value));
  } catch {
    /* ignore — the toggle still works for this session via React state */
  }
}

/** docs/PROJECT_SPEC.md §5: the public map shows live berth activity with a clear
 * connected/stale/data-gap status, and (Milestone 10) can switch to historical playback of a
 * chosen time. */
export function MapView({
  slug,
  centerElementId = null,
  centerBoundaryName = null,
  initialPlayback = null,
}: MapViewProps): JSX.Element {
  // Milestone 99 (docs/adr/0022): each map control is a permission. The API enforces each one
  // too (no events without playback, no bands without delay colours, no numbers in the
  // definition without signal numbers) — this only hides controls that would do nothing.
  const can = useCan();
  const canPlayback = can("map.playback");
  const canDelayColours = can("map.delay_colours");
  const canSignalNumbers = can("map.signal_numbers");
  const canSClassPanel = can("map.s_class_panel");
  const { definition, state, error, loading, connectionStatus, delays, liveRevision } =
    useMapData(slug);
  const [playbackFrom, setPlaybackFrom] = useState<number | null>(
    canPlayback ? (initialPlayback?.atMs ?? null) : null,
  );
  // The speed/play state this page arrived with (a boundary link or a refreshed playback URL)
  // applies to that first playback only: once the visitor returns to live, the Playback button
  // starts fresh at 1x, paused — not at whatever the page was loaded with.
  const [arrivalPlayback, setArrivalPlayback] = useState(initialPlayback);
  const [sClassOpen, setSClassOpen] = useState<boolean>(() => canSClassPanel && readPanelOpen());
  const [highlight, setHighlight] = useState<string[]>([]);
  const onHighlight = useCallback((ids: string[]) => setHighlight(ids), []);

  function toggleSClass(): void {
    setSClassOpen((prev) => {
      writePanelOpen(!prev);
      return !prev;
    });
  }
  const [showEmptyBerths, setShowEmptyBerths] = useState<boolean>(readShowEmptyBerths);
  const [signalNumbersChosen, setSignalNumbersChosen] = useState<boolean>(readShowSignalNumbers);
  // ADR 0017 / Milestone 99: the choice only takes effect with `map.signal_numbers`.
  const showSignalNumbers = canSignalNumbers && signalNumbersChosen;

  function toggleSignalNumbers(): void {
    setSignalNumbersChosen((prev) => {
      const next = !prev;
      writeShowSignalNumbers(next);
      return next;
    });
  }

  const [delayColoursChosen, setDelayColours] = useState<boolean>(readDelayColours);
  const delayColours = canDelayColours && delayColoursChosen;
  // Live bands arrive on the map's WebSocket (snapshot + pushes when openrail-eps reports);
  // playback asks for its own moment inside PlaybackView.
  const liveBerths = state?.berths;
  // ADR 0023: banded with the admin's current bands (a change of boundaries re-bands here).
  const { bands: delayBandDefs } = useDelayBandConfig();
  const liveDelayBands = useMemo(
    () => (delayColours ? matchDelayBands(delays, liveBerths ?? {}, delayBandDefs) : {}),
    // The live berths record is patched in place (Milestone 94): its revision says it changed.
    [delayColours, delays, liveBerths, liveRevision, delayBandDefs],
  );

  function toggleDelayColours(): void {
    setDelayColours((prev) => {
      const next = !prev;
      writeDelayColours(next);
      return next;
    });
  }

  function toggleEmptyBerths(): void {
    setShowEmptyBerths((prev) => {
      const next = !prev;
      writeShowEmptyBerths(next);
      return next;
    });
  }

  // 2026-10-30: on a phone the checkboxes, key and S-Class open from one options button.
  const [optionsOpen, setOptionsOpen] = useState(false);
  const showNotice = !can("map.hide_notice");
  function returnToLive(): void {
    clearPlaybackParams();
    setArrivalPlayback(null);
    setPlaybackFrom(null);
  }

  if (loading && !definition) {
    return <p className="app-loading">Loading map…</p>;
  }
  if (!definition) {
    return (
      <p role="alert" className="app-error">
        {error ?? "Map not available."}
      </p>
    );
  }

  // Milestone 32: `?boundary=<name>` names a boundary as authored on the *source* map — look up
  // this map's own boundary/label element with that name (folded into `label` 2026-09-13, so a
  // match can be either type). `centerElementId` (Milestone 31, an actual elementId) takes
  // priority if somehow both are present; no match just means no centering, not an error
  // (docs/IMPLEMENTATION_PLAN.md Milestone 32 acceptance).
  const resolvedCenterElementId =
    centerElementId ??
    (centerBoundaryName
      ? (Object.values(definition.definition.elementsById).find(
          (el) =>
            (el.type === "boundary" && el.name === centerBoundaryName) ||
            (el.type === "label" && el.text === centerBoundaryName),
        )?.id ?? null)
      : null);

  return (
    <section className="map-page" aria-label="Live map">
      {/* 2026-10-30: one row — the map's name, Live / Playback, and (on a phone) an options
          button; on a wider screen the options sit in the row itself. */}
      <div className="map-page__toolbar">
        <span className="map-page__title">{definition.definition.mapName}</span>
        <div className="map-page__modes" role="group" aria-label="Live or playback">
          {playbackFrom === null ? (
            <LiveStatusBanner
              connectionStatus={connectionStatus}
              qualityStatus={state?.quality.status ?? "unknown"}
            />
          ) : (
            <button
              type="button"
              className="map-page__mode map-page__mode--live"
              aria-label="Return to live"
              onClick={returnToLive}
            >
              <span className="status-banner__dot" aria-hidden="true" />
              Live
            </button>
          )}
          {canPlayback ? (
            playbackFrom === null ? (
              <button
                type="button"
                className="map-page__mode"
                onClick={() => setPlaybackFrom(Date.now() - 15 * 60_000)}
              >
                Playback
              </button>
            ) : (
              <span className="map-page__mode map-page__mode--playback">Playback</span>
            )
          ) : null}
        </div>
        <button
          type="button"
          className="map-page__options-btn"
          aria-label="Map options"
          aria-expanded={optionsOpen}
          aria-controls="map-options"
          onClick={() => setOptionsOpen((open) => !open)}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path
              d="M3 5h8M15 5h2M3 10h2M9 10h8M3 15h10M17 15h0"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <circle cx="13" cy="5" r="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <circle cx="7" cy="10" r="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <circle cx="15" cy="15" r="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </button>
        {optionsOpen ? (
          <div
            className="map-page__options-backdrop"
            aria-hidden="true"
            onClick={() => setOptionsOpen(false)}
          />
        ) : null}
        {/* On a wider screen this box disappears (`display: contents`) and its controls sit in
            the toolbar; on a phone it is a sheet from the bottom, opened by the options button. */}
        <div
          id="map-options"
          className={`map-page__options${optionsOpen ? " map-page__options--open" : ""}`}
        >
          {/* 2026-10-30 (owner): closed with an X (or a tap outside), not a Done button. */}
          <div className="map-page__options-head">
            <span>Map options</span>
            <button
              type="button"
              className="map-page__options-close"
              aria-label="Close map options"
              onClick={() => setOptionsOpen(false)}
            >
              ×
            </button>
          </div>
          <div className="map-page__toggles">
            <label className="map-page__toggle">
              <input type="checkbox" checked={showEmptyBerths} onChange={toggleEmptyBerths} />
              Show empty berths
            </label>
            {canDelayColours ? (
              <label className="map-page__toggle">
                <input type="checkbox" checked={delayColours} onChange={toggleDelayColours} />
                Delay colours
              </label>
            ) : null}
            {canSignalNumbers ? (
              <label className="map-page__toggle">
                <input
                  type="checkbox"
                  checked={signalNumbersChosen}
                  onChange={toggleSignalNumbers}
                />
                Signal numbers
              </label>
            ) : null}
          </div>
          {delayColours ? <DelayKey /> : null}
          {canSClassPanel ? (
            <button
              type="button"
              className="map-page__mode-btn"
              aria-pressed={sClassOpen}
              onClick={toggleSClass}
            >
              S-Class
            </button>
          ) : null}
        </div>
      </div>

      {playbackFrom === null ? (
        // Keyed by mapId (2026-09-16 fix): `navigate()` is a client-side pushState, so clicking
        // a boundary link or a places-search result from *within* an already-mounted map page
        // updates this component's props in place rather than remounting it. MapRenderer's
        // centering (and its per-map saved-view restore) is deliberately mount-only state — an
        // `useRef`/lazy `useState` initializer that intentionally does not react to a later prop
        // change, so the visitor's own panning isn't fought — so without a key tied to the map's
        // identity, navigating from one map to another left it centred on whatever the previous
        // map's mount had computed (in practice: the new map's plain bounding-box centre, not the
        // requested boundary/search point). The key forces a genuine remount on every map change.
        <MapStage delayColours={delayColours} showNotice={showNotice}>
          <MapRenderer
            key={definition.definition.mapId}
            bundle={definition.definition}
            berths={state?.berths ?? {}}
            signals={state?.signals ?? {}}
            crossings={state?.crossings ?? {}}
            routes={state?.routes ?? {}}
            trts={state?.trts ?? {}}
            showEmptyBerths={showEmptyBerths}
            showSignalNumbers={showSignalNumbers}
            delayBands={liveDelayBands}
            delayColours={delayColours}
            centerElementId={resolvedCenterElementId}
            highlightElementIds={highlight}
            syncViewWithUrl
          />
        </MapStage>
      ) : (
        <PlaybackView
          slug={slug}
          fromMs={playbackFrom}
          initialSpeed={arrivalPlayback?.speed ?? 1}
          initialPlaying={arrivalPlayback?.playing ?? false}
          bundle={definition.definition}
          showEmptyBerths={showEmptyBerths}
          showSignalNumbers={showSignalNumbers}
          delayColours={delayColours}
          showNotice={showNotice}
          centerElementId={resolvedCenterElementId}
          highlight={highlight}
          sClassPanel={
            canSClassPanel && sClassOpen
              ? (atIso) => (
                  <SClassMiniPanel
                    bundle={definition.definition}
                    atIso={atIso}
                    onHighlight={onHighlight}
                    onClose={toggleSClass}
                  />
                )
              : null
          }
        />
      )}
      {playbackFrom === null && canSClassPanel && sClassOpen ? (
        <SClassMiniPanel
          bundle={definition.definition}
          atIso={null}
          onHighlight={onHighlight}
          onClose={toggleSClass}
        />
      ) : null}
    </section>
  );
}

interface PlaybackViewProps {
  slug: string;
  fromMs: number;
  initialSpeed: number;
  initialPlaying: boolean;
  bundle: CompiledMapBundle;
  showEmptyBerths: boolean;
  showSignalNumbers: boolean;
  delayColours: boolean;
  showNotice: boolean;
  centerElementId: string | null;
  highlight: string[];
  /** The admin S-Class mini explorer, given the playback clock — or null when closed. */
  sClassPanel: ((atIso: string) => JSX.Element) | null;
}

function PlaybackView({
  slug,
  fromMs,
  initialSpeed,
  initialPlaying,
  bundle,
  showEmptyBerths,
  showSignalNumbers,
  delayColours,
  showNotice,
  centerElementId,
  highlight,
  sClassPanel,
}: PlaybackViewProps): JSX.Element {
  // A speed carried in a URL is only honoured if it's one the controls offer.
  const speed = (PLAYBACK_SPEEDS as readonly number[]).includes(initialSpeed) ? initialSpeed : 1;
  const pb = usePlayback(slug, fromMs, { speed, playing: initialPlaying });
  // Keep the URL in step with the playback box, at most once a second (see writePlaybackParams).
  const latest = useRef({ atIso: pb.atIso, speed: pb.speed, playing: pb.playing });
  latest.current = { atIso: pb.atIso, speed: pb.speed, playing: pb.playing };
  useEffect(() => {
    writePlaybackParams(latest.current);
    const timer = window.setInterval(
      () => writePlaybackParams(latest.current),
      PLAYBACK_URL_INTERVAL_MS,
    );
    return () => window.clearInterval(timer);
  }, []);
  // Milestone 82: each train's lateness as it stood at the playback clock's minute. ADR 0023
  // (owner, 2026-12-01): banded with the bands in force *now*, so the key always matches.
  const delays = useDelayBands(slug, delayColours, pb.atIso);
  const { bands: delayBandDefs } = useDelayBandConfig();
  const delayBands = useMemo(
    () => matchDelayBands(delays, pb.berths, delayBandDefs),
    [delays, pb.berths, delayBandDefs],
  );
  return (
    <>
      <PlaybackControls
        atIso={pb.atIso}
        playing={pb.playing}
        speed={pb.speed}
        loading={pb.loading}
        atLiveEdge={pb.atLiveEdge}
        quality={pb.quality}
        onPlay={pb.play}
        onPause={pb.pause}
        onSpeed={pb.setSpeed}
        onJump={pb.jumpTo}
        onStep={pb.step}
      />
      {pb.error ? (
        <p role="alert" className="app-error">
          {pb.error}
        </p>
      ) : null}
      <MapStage delayColours={delayColours} showNotice={showNotice}>
        <MapRenderer
          key={bundle.mapId}
          bundle={bundle}
          berths={pb.berths}
          signals={pb.signals}
          crossings={pb.crossings}
          routes={pb.routes}
          trts={pb.trts}
          showEmptyBerths={showEmptyBerths}
          showSignalNumbers={showSignalNumbers}
          delayBands={delayBands}
          delayColours={delayColours}
          atIso={pb.atIso}
          centerElementId={centerElementId}
          highlightElementIds={highlight}
          playbackLink={{ atIso: pb.atIso, speed: pb.speed, playing: pb.playing }}
          syncViewWithUrl
        />
      </MapStage>
      {sClassPanel ? sClassPanel(pb.atIso) : null}
    </>
  );
}
