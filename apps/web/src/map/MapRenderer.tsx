import {
  memo,
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  MAP_CSS_TOKENS,
  mapColour,
  MAP_STYLE,
  berthRenderRect,
  horizontalTrackIndex,
  bufferStopDrawing,
  hiddenTracks,
  visibleRouteRuns,
  levelCrossingGeometry,
  realisticLevelCrossingGeometry,
  neutralSectionGeometry,
  placedLabelAnchor,
  platformNumberGeometry,
  pointOnPathAtX,
  pointsBounds,
  switchedDiamondGeometry,
  viaductWidth,
  controlBoundaryGeometry,
  sortElementsForPaint,
  signalColor,
  signalLabelPosition,
  signalPostGeometry,
  trtsPosition,
  type CompiledMapBundle,
  type MapElement,
  type BarrierDisplayState,
  type BufferStopElement,
  type ControlBoundaryElement,
  type DrawPrimitive,
  type LevelCrossingElement,
  type NeutralSectionElement,
  type PlacedLabel,
  type PlatformElement,
  type PlatformNumberElement,
  type RouteElement,
  type SignalElement,
  type SwitchedDiamondElement,
  type TrackPathElement,
  type TunnelElement,
  type ViaductElement,
  type WaterElement,
} from "@railway/map-schema";
import type { BerthState, SignalState } from "./types.js";
import type { DelayBand } from "./delayBands.js";
import { delayBandVar } from "./delayBandConfig.js";
import { RunPopup } from "./RunPopup.js";
import {
  followTrain,
  nearbyPlaceTiplocs,
  platformAtBerth,
  type FollowResult,
  type FollowedTrain,
} from "./followTrain.js";
import {
  LiveCells,
  bandCell,
  berthCell,
  berthInfo,
  crossingCell,
  routeCell,
  signalCell,
  syncCells,
  trtsCell,
  useCell,
  type LiveRecords,
  type SyncedRecords,
} from "./liveCells.js";
import { navigate } from "../useRoute.js";
import {
  CULL_MIN_ELEMENTS,
  buildCullIndex,
  cullRegionFor,
  needsRecull,
  nextCullRegion,
  type Box,
} from "./culling.js";

export interface MapRendererProps {
  bundle: CompiledMapBundle;
  berths: Record<string, BerthState>;
  signals: Record<string, SignalState>;
  /** Milestone 55 / ADR 0014: each bound level crossing's barrier position. A crossing missing
   * from this record renders `blank` — exactly like an unbound signal, and never a guess. */
  crossings?: Record<string, { state: BarrierDisplayState }>;
  /** Milestone 64 / ADR 0016: each route's state. Only a route that is `set` is drawn; a route
   * missing from this record draws nothing. */
  routes?: Record<string, { state: "blank" | "set" | "unset" }>;
  /** Milestone 92: each starting signal's TRTS state, keyed by the signal. The dot is drawn only
   * while `lit`; a signal missing from this record draws no dot. */
  trts?: Record<string, { state: "blank" | "lit" | "unlit" }>;
  /** ADR 0004 D5: when false, vacant berths draw nothing (berthmaps behaviour); occupied
   * berths are unaffected. Defaults to true — parity with the pre-ADR renderer. */
  showEmptyBerths?: boolean;
  /** ADR 0017: draw signal numbers. The public map passes this only for an admin who has ticked
   * "Signal numbers"; numbers are also hidden when zoomed out too far to read them. */
  showSignalNumbers?: boolean;
  /** Milestone 82: berths to colour by their train's lateness band (the public "Delay colours"
   * toggle). ADR 0023: the value is a configured band's id; its colours come from CSS custom
   * properties on an ancestor (`delayBandCssVars`). A berth absent here keeps the normal
   * occupied colour (or "no information"'s, when the admin has given it one). */
  delayBands?: Record<string, DelayBand>;
  /** 2026-12-01: the "Delay colours" option itself, for the train panel — it draws delay colour
   * only while this is on. */
  delayColours?: boolean;
  /** Milestone 31: jump to and centre the initial view on this element (a places-search
   * click-through) instead of the remembered/default view. Only evaluated on first mount —
   * subsequent identical prop values don't re-centre a view the visitor has since panned away
   * from. Silently ignored if the element doesn't exist in this bundle or has no single (x, y)
   * point (e.g. a `trackPath`/`platform`, which are polylines). */
  centerElementId?: string | null;
  /** Milestone 57: in playback, the instant currently being displayed. Passed straight through
   * to `RunPopup`, which asks the API about the berth's occupancy *then* rather than now — the
   * whole reason a click on the playback map used to do nothing. `null`/omitted means live. */
  atIso?: string | null;
  /** Milestone 65: elements to mark on the map for the admin S-Class mini explorer — an amber
   * ring round a signal, crossing or other point element, an amber band under a route. A visual
   * reference only; it never changes any element's state. */
  highlightElementIds?: ReadonlyArray<string>;
  /** Milestone 65: in playback, the position a boundary link carries to the adjacent map so it
   * opens in playback at the same moment, instead of going back to live. Null or absent: live. */
  playbackLink?: { atIso: string; speed: number; playing: boolean } | null;
  /** Milestone 98: keep the view in the address bar (`?x=&y=&z=`), so a copied link opens at
   * the same place and zoom, and start from a view the address already carries. The public map
   * only. */
  syncViewWithUrl?: boolean;
}

export interface ViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Milestone 32 (folded into `label` 2026-09-13): shared click-through for a boundary link,
 * used by both a `label` carrying `adjacentMapSlug` (the current, preferred way to author one)
 * and the legacy standalone `boundary` element type still found in already-published immutable
 * map versions. Looks up the same physical boundary on the adjacent map by
 * `adjacentBoundaryName`, since the two sides typically name it differently (one map's "Carlisle
 * PSB" is the other's "Preston PSB" for the identical crossing) — falls back to this element's
 * own name/text when unset. `undefined` (no `adjacentMapSlug`) means "not a boundary link" — no
 * click handler at all. */
function boundaryClickHandler(
  adjacentMapSlug: string | undefined,
  adjacentBoundaryName: string | undefined,
  ownName: string,
  playbackLink: () => MapRendererProps["playbackLink"],
): (() => void) | undefined {
  if (!adjacentMapSlug) return undefined;
  // Milestone 94: the playback position is read when clicked, not when drawn, so a label is
  // drawn once rather than again on every playback tick.
  return () => {
    navigate(boundaryLinkUrl(adjacentMapSlug, adjacentBoundaryName ?? ownName, playbackLink()));
  };
}

/** Milestone 65 (owner request 2026-09-22): the adjacent map's URL for a boundary link. In
 * playback it carries the clock (`at`), `speed` and whether it was playing, so the adjacent map
 * opens in playback at the same moment rather than dropping back to live. */
export function boundaryLinkUrl(
  adjacentMapSlug: string,
  boundaryName: string,
  playbackLink: MapRendererProps["playbackLink"] = null,
): string {
  // Built by hand rather than with URLSearchParams, which would write spaces as "+": existing
  // links (and bookmarks of them) use %20.
  let url = `/map/${encodeURIComponent(adjacentMapSlug)}?boundary=${encodeURIComponent(boundaryName)}`;
  if (playbackLink) {
    url += `&at=${encodeURIComponent(playbackLink.atIso)}&speed=${playbackLink.speed}`;
    if (playbackLink.playing) url += "&play=1";
  }
  return url;
}

/** 2026-10-30 (light-mode audit): a signal's green ("off") in a deeper shade on the light map,
 * where the dark theme's green is too pale to read. Still only the bound bit's state (rule 9). */
function themedSignalColour(colour: string): string {
  return colour === MAP_STYLE.signal.stateColors.off ? mapColour("signalGreen", colour) : colour;
}

/** Occupied vs vacant. Every occupied berth is the one light blue — run-match colouring was
 * removed with the berth-run resolver (ADR 0002) and there's no matched/ambiguous distinction
 * worth showing until run↔schedule correlation is rebuilt. */
function berthColors(
  description: string | undefined,
  delayBand: DelayBand | undefined,
): { fill: string; stroke: string } {
  if (!description) {
    return {
      fill: mapColour("berthEmptyFill", "#161d27"),
      stroke: mapColour("berthEmptyStroke", "#2d3644"),
    };
  }
  // ADR 0023: a configured band's colours, from CSS custom properties the map's container sets
  // (`delayBandCssVars`), so an admin's change repaints without re-rendering a berth. Its edge is
  // derived from the fill (lighter on the dark map, darker on the light one).
  if (delayBand) {
    return {
      fill: `var(${delayBandVar(delayBand, "fill")}, ${mapColour("berthFill", "#3d7fc4")})`,
      stroke: `var(${delayBandVar(delayBand, "stroke")}, ${mapColour("berthStroke", "#6aa4de")})`,
    };
  }
  // "No information" keeps the normal blue unless the admin gave it a colour, which the
  // container sets only while "Delay colours" is on.
  return {
    fill: `var(--map-delay-noinfo-fill, ${mapColour("berthFill", "#3d7fc4")})`,
    stroke: `var(--map-delay-noinfo-stroke, ${mapColour("berthStroke", "#6aa4de")})`,
  };
}

/** ADR 0004 D6 / ADR 0005 E2-E3 (rev. 2026-09-08): a platform is a **filled shape**, Traksy
 * orange (`#FFA500`). With 3+ points its `points` are the polygon outline, so vertices vary its
 * width and shape (L-shaped platforms, bays). A legacy 2-point platform is drawn as a bar of
 * the standard height, still offset to the far side of a bound `trackElementId`. Platform
 * numbers are their own `platformNumber` elements — `element.number` is no longer rendered. */
function renderPlatform(
  element: PlatformElement,
  elementsById: Record<string, MapElement>,
): JSX.Element {
  if (element.points.length >= 3) {
    return (
      <polygon
        key={element.id}
        points={element.points.map((p) => `${p.x},${p.y}`).join(" ")}
        fill="var(--map-platform-fill, #ffa500)"
        stroke={mapColour("platformStroke", "none")}
        strokeWidth={0.75}
      />
    );
  }

  // Legacy 2-point platform → a standard-height bar (optionally offset onto a bound track).
  const a = element.points[0]!;
  const b = element.points[1] ?? a;
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const selfY = a.y;
  let barY = selfY - MAP_STYLE.platform.height / 2;
  const boundTrack = element.trackElementId ? elementsById[element.trackElementId] : undefined;
  if (boundTrack?.type === "trackPath") {
    const trackY = pointOnPathAtX(boundTrack.points, (minX + maxX) / 2);
    if (trackY !== null) {
      barY =
        selfY >= trackY
          ? trackY + MAP_STYLE.platform.offset
          : trackY - MAP_STYLE.platform.offset - MAP_STYLE.platform.height;
    }
  }
  return (
    <rect
      key={element.id}
      x={minX}
      y={barY}
      width={Math.max(maxX - minX, MAP_STYLE.platform.numberBox)}
      height={MAP_STYLE.platform.height}
      fill="var(--map-platform-fill, #ffa500)"
      stroke={mapColour("platformStroke", "none")}
      strokeWidth={0.75}
    />
  );
}

/** ADR 0005 E3: standalone platform number — the author places it near its platform. A square
 * (10 units, or 16 at `size: "large"`) with an optional arrow towards the platform it names
 * (owner, 2026-09-30); geometry shared with the editor via `platformNumberGeometry`. */
function renderPlatformNumber(element: PlatformNumberElement): JSX.Element {
  const g = platformNumberGeometry(element);
  const textColour = "var(--map-platform-number-text, #04101f)";
  return (
    <g key={element.id}>
      <rect
        x={g.box.x}
        y={g.box.y}
        width={g.box.width}
        height={g.box.height}
        fill="var(--map-platform-number-fill, #ffffff)"
        stroke="var(--map-platform-number-border, #2d3644)"
        strokeWidth={g.box.width <= MAP_STYLE.platform.numberBoxSmall ? 0.6 : 1}
      />
      {g.arrow ? (
        <polygon points={g.arrow.map((p) => `${p.x},${p.y}`).join(" ")} fill={textColour} />
      ) : null}
      <text
        x={g.textArea.x + g.textArea.width / 2}
        y={g.textArea.y + g.textArea.height / 2}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={g.fontSize}
        fontWeight={700}
        fill={textColour}
      >
        {element.text}
      </text>
    </g>
  );
}

/** Milestone 55: the caption a piece of map furniture carries, at the anchor
 * `placedLabelAnchor` worked out (attached to a side, or detached to a free offset). One
 * implementation so a tunnel, viaduct, water body, neutral section and level crossing all label
 * identically. Returns nothing when the element has no label. Each `\n` starts a new line
 * (2026-09-29), like a plain label; `at` is the first line's baseline. */
function placedLabelText(at: PlacedLabel, text: string | undefined, fontSize: number) {
  if (!text) return null;
  const lines = text.split("\n");
  return (
    <text
      x={at.x}
      y={at.y}
      textAnchor={at.anchor}
      fontSize={fontSize}
      fill={mapColour("labelText", MAP_STYLE.placedLabel.fill)}
    >
      {lines.length === 1
        ? text
        : lines.map((line, i) => (
            <tspan key={i} x={at.x} dy={i === 0 ? 0 : `${MAP_STYLE.placedLabel.lineHeight}em`}>
              {line}
            </tspan>
          ))}
    </text>
  );
}

/** Milestone 55: track in tunnel — a dark bore with a dashed portal outline, painted under the
 * rails. Scenery: no binding, no state, nothing inferred. */
function renderTunnel(element: TunnelElement): JSX.Element {
  const style = MAP_STYLE.tunnel;
  return (
    <g key={element.id}>
      <polygon
        points={element.points.map((p) => `${p.x},${p.y}`).join(" ")}
        fill={`var(${MAP_CSS_TOKENS.tunnelFill}, ${style.fill})`}
        stroke={mapColour("tunnelStroke", style.stroke)}
        strokeWidth={style.strokeWidth}
        strokeDasharray={style.dash.join(" ")}
        strokeLinejoin="round"
      />
      {placedLabelText(
        placedLabelAnchor(pointsBounds(element.points), element),
        element.label,
        element.fontSize,
      )}
    </g>
  );
}

/** Milestone 95: the limit between two signal boxes, panels or workstations: a chain-dot line,
 * painted under the rails, with each side's name at its ends (`controlBoundaryGeometry`). The
 * names hide with the signal numbers when the map is zoomed out too far to read them
 * (styles.css), while the line stays. Furniture only: no binding, no state. */
function renderControlBoundary(element: ControlBoundaryElement): JSX.Element {
  const style = MAP_STYLE.controlBoundary;
  const colour = `var(${MAP_CSS_TOKENS.controlBoundaryColor}, ${style.color})`;
  const names = controlBoundaryGeometry(element);
  return (
    <g key={element.id} className="control-boundary">
      <polyline
        points={element.points.map((p) => `${p.x},${p.y}`).join(" ")}
        fill="none"
        stroke={colour}
        strokeWidth={style.strokeWidth}
        strokeDasharray={style.dash.join(" ")}
        strokeLinejoin="miter"
        strokeLinecap="butt"
      />
      {names.map((name) => (
        <text
          key={`${name.end}-${name.side}`}
          className="control-boundary-name"
          x={name.x}
          y={name.y}
          textAnchor={name.anchor}
          fontSize={element.fontSize}
          fill={colour}
        >
          {name.text}
        </text>
      ))}
    </g>
  );
}

/** Milestone 55: a viaduct deck — the same polyline shape as a track path, but wider and
 * stone-coloured, and painted *beneath* the rails so the line runs over it. Never welded into
 * track geometry and never part of topology: scenery that follows the track, not track. */
function renderViaduct(element: ViaductElement): JSX.Element {
  const style = MAP_STYLE.viaduct;
  return (
    <g key={element.id}>
      <polyline
        points={element.points.map((p) => `${p.x},${p.y}`).join(" ")}
        fill="none"
        stroke={`var(${MAP_CSS_TOKENS.viaductColor}, ${style.color})`}
        strokeWidth={viaductWidth(element)}
        strokeLinejoin="round"
        strokeLinecap="butt"
        shapeRendering="geometricPrecision"
      />
      {placedLabelText(
        placedLabelAnchor(pointsBounds(element.points), element),
        element.label,
        element.fontSize,
      )}
    </g>
  );
}

/** Milestone 55: a river, dock or coastline — any orientation, painted below the track so the
 * railway crosses over it. */
function renderWater(element: WaterElement): JSX.Element {
  const style = MAP_STYLE.water;
  return (
    <g key={element.id}>
      <polygon
        points={element.points.map((p) => `${p.x},${p.y}`).join(" ")}
        fill={`var(${MAP_CSS_TOKENS.waterFill}, ${style.fill})`}
        stroke={mapColour("waterStroke", style.stroke)}
        strokeWidth={style.strokeWidth}
        strokeLinejoin="round"
      />
      {placedLabelText(
        placedLabelAnchor(pointsBounds(element.points), element),
        element.label,
        element.fontSize,
      )}
    </g>
  );
}

/**
 * Milestone 55 / ADR 0014: a level crossing — the road across the railway, plus a barrier arm
 * each side, drawn parallel to the railway (owner preference 2026-09-20). Only their colour
 * reflects the state: red = down, green = up, grey = `blank` (unbound, or a bit not currently
 * trustworthy), so the crossing still reads as a crossing without claiming a position.
 *
 * The state is whatever the bound S-Class bit says and nothing else — never derived from train
 * movements, routes, timetables or nearby signals (CLAUDE.md rule 10). These are barrier
 * positions, not signal aspects; rule 9's blank/on/off vocabulary is untouched by them.
 */
function renderLevelCrossing(
  element: LevelCrossingElement,
  barrierState: BarrierDisplayState,
): JSX.Element {
  const style = MAP_STYLE.levelCrossing;
  const geometry = levelCrossingGeometry(element, barrierState);
  const barrierColor = style.stateColors[barrierState];
  // Milestone 59 (owner decision 2026-09-21): realistic is the default for every crossing, and the
  // position is shown by the arms' pose. `up` raises them; `down` and `blank` both lower them —
  // the owner chose to draw an unknown (or unbound) crossing lowered, in full colour. The schematic
  // lines, with their grey-for-unknown, are now the per-crossing opt-out.
  if (!element.schematicBarriers) {
    return renderRealisticLevelCrossing(element, geometry, barrierState === "up" ? "up" : "down");
  }
  return (
    <g key={element.id}>
      {geometry.road.map((segment, index) => (
        <line
          key={`road-${index}`}
          x1={segment.x1}
          y1={segment.y1}
          x2={segment.x2}
          y2={segment.y2}
          stroke={`var(${MAP_CSS_TOKENS.levelCrossingRoad}, ${style.roadColor})`}
          strokeWidth={style.roadStrokeWidth}
          strokeLinecap="butt"
        />
      ))}
      {geometry.barriers.map((segment, index) => (
        <line
          key={`barrier-${index}`}
          x1={segment.x1}
          y1={segment.y1}
          x2={segment.x2}
          y2={segment.y2}
          stroke={barrierColor}
          strokeWidth={style.barrierStrokeWidth}
          strokeLinecap="round"
        />
      ))}
      {placedLabelText(geometry.label, element.label, element.fontSize)}
    </g>
  );
}

/**
 * Milestone 58/59: a level crossing drawn "realistically" — asphalt approaches with a dashed white
 * centreline, and on each side of the railway a red/white banded arm with a white picket skirt,
 * lowered across the road or raised along its edge (`realisticLevelCrossingGeometry`, shared with
 * the editor canvas per CLAUDE.md rule 13). The road edges stay the schematic ones, so the
 * crossing keeps the same outline whichever style it is drawn in.
 */
function renderRealisticLevelCrossing(
  element: LevelCrossingElement,
  geometry: ReturnType<typeof levelCrossingGeometry>,
  pose: "down" | "up",
): JSX.Element {
  const style = MAP_STYLE.levelCrossing;
  const look = style.realistic;
  const realistic = realisticLevelCrossingGeometry(element, pose);
  const line = (
    key: string,
    segment: { x1: number; y1: number; x2: number; y2: number },
    stroke: string,
    strokeWidth: number,
    extra: Record<string, string | number> = {},
  ) => (
    <line
      key={key}
      x1={segment.x1}
      y1={segment.y1}
      x2={segment.x2}
      y2={segment.y2}
      stroke={stroke}
      strokeWidth={strokeWidth}
      {...extra}
    />
  );
  return (
    <g key={element.id}>
      {realistic.surfaces.map((surface, index) => (
        <polygon
          key={`surface-${index}`}
          points={surface.map((p) => `${p.x},${p.y}`).join(" ")}
          fill={look.surfaceColor}
        />
      ))}
      {geometry.road.map((segment, index) =>
        line(
          `road-${index}`,
          segment,
          `var(${MAP_CSS_TOKENS.levelCrossingRoad}, ${style.roadColor})`,
          style.roadStrokeWidth,
          { strokeLinecap: "butt" },
        ),
      )}
      {realistic.centreline.map((segment, index) =>
        line(`centreline-${index}`, segment, look.centrelineColor, look.centrelineWidth, {
          strokeDasharray: look.centrelineDash.join(" "),
        }),
      )}
      {realistic.barriers.map((barrier, index) => (
        <g key={`barrier-${index}`}>
          {barrier.pickets.map((picket, p) =>
            line(`picket-${p}`, picket, look.skirtColor, look.picketWidth),
          )}
          {line("rail", barrier.skirtRail, look.skirtColor, look.skirtRailWidth, {
            strokeLinecap: "round",
          })}
          {line("arm", barrier.arm, look.armWhite, look.armWidth, { strokeLinecap: "butt" })}
          {line("bands", barrier.arm, look.armRed, look.armWidth, {
            strokeLinecap: "butt",
            strokeDasharray: `${barrier.bandLength} ${barrier.bandLength}`,
          })}
          <rect
            x={barrier.post.x - look.postSize / 2}
            y={barrier.post.y - look.postSize / 2}
            width={look.postSize}
            height={look.postSize}
            fill={look.postColor}
          />
        </g>
      ))}
      {placedLabelText(geometry.label, element.label, element.fontSize)}
    </g>
  );
}

/**
 * Milestone 53: an AC neutral section, drawn as Sign AJ02 Issue 1's own board — a white
 * rounded square carrying the black two-bar symbol, to the real drawing's proportions
 * (`neutralSectionGeometry`). Static authored furniture: no binding, no live state, no click
 * behaviour, nothing inferred from it (CLAUDE.md rules 9/10).
 */
function renderNeutralSection(element: NeutralSectionElement): JSX.Element {
  const style = MAP_STYLE.neutralSection;
  const geometry = neutralSectionGeometry(element);
  const symbolFill = `var(${MAP_CSS_TOKENS.neutralSectionSymbol}, ${style.symbolFill})`;
  return (
    <g key={element.id}>
      <rect
        x={geometry.board.x}
        y={geometry.board.y}
        width={geometry.board.width}
        height={geometry.board.height}
        rx={geometry.board.rx}
        fill={`var(${MAP_CSS_TOKENS.neutralSectionBoard}, ${style.boardFill})`}
        stroke={mapColour("neutralSectionBoardStroke", style.boardStroke)}
        strokeWidth={0.5}
      />
      {geometry.bars.map((bar, index) => (
        <rect
          key={index}
          x={bar.x}
          y={bar.y}
          width={bar.width}
          height={bar.height}
          fill={symbolFill}
        />
      ))}
      {placedLabelText(geometry.label, element.label, element.fontSize)}
    </g>
  );
}

/**
 * Milestone 63 (revised): a switched diamond's marks — a filled knuckle or blade ticks in each
 * switched obtuse corner — fitted to the crossing from the drawn tracks (`switchedDiamondGeometry`,
 * shared with the editor). Not on a crossing: nothing. Static: it says the diamond has movable
 * blades, never which way they lie.
 */
function renderSwitchedDiamond(
  element: SwitchedDiamondElement,
  tracks: ReadonlyArray<{ points: ReadonlyArray<{ x: number; y: number }> }>,
): JSX.Element | null {
  const geometry = switchedDiamondGeometry(element, tracks);
  if (!geometry) return null;
  const color = mapColour("track", MAP_STYLE.track.color);
  return (
    <g key={element.id} data-testid={`switched-diamond-${element.id}`}>
      {geometry.knuckles.map((knuckle, index) => (
        <polygon
          key={index}
          points={knuckle.map((p) => `${p.x},${p.y}`).join(" ")}
          fill={color}
          shapeRendering="geometricPrecision"
        />
      ))}
      {geometry.ticks.map((tick, index) => (
        <line
          key={index}
          x1={tick.x1}
          y1={tick.y1}
          x2={tick.x2}
          y2={tick.y2}
          stroke={color}
          strokeWidth={MAP_STYLE.switchedDiamond.tickWidth}
          strokeLinecap="butt"
        />
      ))}
    </g>
  );
}

/**
 * Milestone 64 / ADR 0016 decision 5: a set route, laid over its track as a solid off-white line
 * with a dark dash on top, the width of the track — green-and-black dashes along the rail. Pure
 * display of the traced line; the renderer does no path-finding.
 */
function renderSetRoute(
  element: RouteElement,
  hidden: ReadonlyArray<TrackPathElement>,
): JSX.Element {
  const style = MAP_STYLE.route;
  // 2026-09-27: not drawn along a hidden track (the piece of a line under a flyover).
  const runs = visibleRouteRuns(element.points, hidden).map((run) =>
    run.map((p) => `${p.x},${p.y}`).join(" "),
  );
  return (
    <g key={element.id} data-testid={`route-${element.id}`}>
      {runs.map((points, i) => (
        <g key={i}>
          {/* Light mode (2026-10-29): a fine dark edge so the white line shows on a light
              background; transparent on the dark one. */}
          <polyline
            points={points}
            fill="none"
            stroke={mapColour("markOutline", "transparent")}
            strokeWidth={MAP_STYLE.track.strokeWidth + 1}
            strokeLinejoin="round"
            strokeLinecap="butt"
          />
          <polyline
            points={points}
            fill="none"
            stroke={mapColour("routeLine", style.color)}
            strokeWidth={MAP_STYLE.track.strokeWidth}
            strokeLinejoin="round"
            strokeLinecap="butt"
          />
          <polyline
            points={points}
            fill="none"
            stroke={mapColour("routeDash", style.dashColor)}
            strokeWidth={MAP_STYLE.track.strokeWidth}
            strokeDasharray={style.dash.join(" ")}
            strokeLinejoin="round"
            strokeLinecap="butt"
          />
        </g>
      ))}
    </g>
  );
}

/** 2026-09-27: draws the shared `DrawPrimitive` shapes (buffer stops, stop boards) as SVG. */
function SvgPrimitives({ parts }: { parts: readonly DrawPrimitive[] }): JSX.Element {
  return (
    <>
      {parts.map((part, i) => {
        switch (part.kind) {
          case "rect":
            return (
              <rect
                key={i}
                x={part.x}
                y={part.y}
                width={part.width}
                height={part.height}
                rx={part.rx}
                fill={part.fill}
                stroke={part.stroke}
                strokeWidth={part.strokeWidth}
              />
            );
          case "polygon":
            return (
              <polygon
                key={i}
                points={part.points.join(" ")}
                fill={part.fill}
                stroke={part.stroke}
                strokeWidth={part.strokeWidth}
              />
            );
          case "circle":
            return <circle key={i} cx={part.cx} cy={part.cy} r={part.r} fill={part.fill} />;
          case "polyline":
            return (
              <polyline
                key={i}
                points={part.points.join(" ")}
                fill="none"
                stroke={part.stroke}
                strokeWidth={part.strokeWidth}
              />
            );
          case "path":
            return (
              <path
                key={i}
                d={part.d}
                fill={part.fill}
                stroke={part.stroke}
                strokeWidth={part.strokeWidth}
              />
            );
          case "text":
            return (
              <text
                key={i}
                x={part.x}
                y={part.y}
                textAnchor="middle"
                fontFamily="Arial, Helvetica, sans-serif"
                fontWeight={part.bold ? 700 : 400}
                fontSize={part.fontSize}
                fill={part.fill}
              >
                {part.text}
              </text>
            );
        }
      })}
    </>
  );
}

/** 2026-09-27: a buffer stop, top-down, in the level crossing's realistic style. */
function renderBufferStop(element: BufferStopElement): JSX.Element {
  const drawing = bufferStopDrawing(element);
  return (
    <g
      key={element.id}
      className="buffer-stop"
      transform={`translate(${drawing.x} ${drawing.y}) scale(${drawing.scaleX} 1)`}
    >
      <SvgPrimitives parts={drawing.parts} />
    </g>
  );
}

/** ADR 0017: a signal with a direction stands on an L-shaped post beside the track — the stem
 * touching the track edge, the arm pointing the way it applies, the head touching the arm — in its
 * type's colours for the bound bit's state (never an aspect: rule 9 as amended). A signal without
 * a direction keeps its pre-ADR 0017 drawing: ADR 0005 E4's `inline` head on the track or
 * `offset` stem. The number is drawn only when `showNumber` (admins, zoomed in). */
function renderSignal(
  element: SignalElement,
  state: SignalState["state"],
  showNumber: boolean,
): JSX.Element {
  const color = themedSignalColour(signalColor(element.signalType, state));
  const r = MAP_STYLE.signal.radius;
  const geometry = signalPostGeometry(element);

  if (geometry) {
    const label = signalLabelPosition(element, geometry);
    const { post, number } = MAP_STYLE.signal;
    const { cutout, head } = geometry;
    const postPoints = geometry.post
      ? `${geometry.post[0]},${geometry.post[1]} ${geometry.post[2]},${geometry.post[3]} ${geometry.post[4]},${geometry.post[5]}`
      : null;
    return (
      <g key={element.id} transform={`translate(${element.x} ${element.y})`}>
        {/* The cut-out: a thin gap in the background colour round the post and head. */}
        {postPoints ? (
          <polyline
            className="signal-cutout"
            points={postPoints}
            fill="none"
            stroke={mapColour("signalCutout", cutout.color)}
            strokeWidth={cutout.postWidth}
            strokeLinecap="butt"
            strokeLinejoin="miter"
          />
        ) : null}
        {head.kind === "circle" ? (
          <circle
            className="signal-cutout"
            cx={head.cx}
            cy={head.cy}
            r={head.r}
            fill={mapColour("signalCutout", cutout.color)}
            stroke={mapColour("signalCutout", cutout.color)}
            strokeWidth={cutout.headStroke}
          />
        ) : head.kind === "quadrant" ? (
          <path
            className="signal-cutout"
            d={head.path}
            fill={mapColour("signalCutout", cutout.color)}
            stroke={mapColour("signalCutout", cutout.color)}
            strokeWidth={cutout.headStroke}
            strokeLinejoin="miter"
          />
        ) : null}
        {postPoints ? (
          <polyline
            points={postPoints}
            fill="none"
            stroke={mapColour("signalPost", post.color)}
            strokeWidth={post.width}
            strokeLinecap="butt"
            strokeLinejoin="miter"
          />
        ) : null}
        {head.kind === "circle" ? (
          <circle
            cx={head.cx}
            cy={head.cy}
            r={head.r}
            fill={color}
            stroke={mapColour("markOutline", "none")}
            strokeWidth={0.4}
          />
        ) : head.kind === "quadrant" ? (
          <path
            d={head.path}
            fill={color}
            stroke={mapColour("markOutline", "none")}
            strokeWidth={0.4}
          />
        ) : (
          <g transform={`translate(${head.x} ${head.y}) rotate(${head.rotation})`}>
            <SvgPrimitives parts={head.parts} />
          </g>
        )}
        {showNumber && element.label ? (
          <text
            className="signal-number"
            x={label.x}
            y={label.y}
            textAnchor={geometry.label.anchor}
            dominantBaseline="middle"
            fontSize={number.fontSize}
            fill={mapColour("signalNumber", number.fill)}
          >
            {element.label}
          </text>
        ) : null}
      </g>
    );
  }

  if (element.renderMode === "offset") {
    const up = element.orientation >= 90 && element.orientation < 270;
    const dir = up ? -1 : 1;
    const headY = element.y + dir * MAP_STYLE.signal.offset;
    return (
      <g key={element.id}>
        <line
          x1={element.x}
          y1={element.y}
          x2={element.x}
          y2={headY}
          stroke={mapColour("signalPost", "#8b949e")}
          strokeWidth={2}
        />
        <circle
          cx={element.x}
          cy={headY}
          r={r}
          fill={color}
          stroke={mapColour("signalCutout", "#0d1117")}
          strokeWidth={1}
        />
        {showNumber && element.label ? (
          <text
            className="signal-number"
            x={element.x}
            y={headY + dir * (r + 8)}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize={10}
            fill={mapColour("signalNumber", "#8b949e")}
          >
            {element.label}
          </text>
        ) : null}
      </g>
    );
  }

  return (
    <g key={element.id}>
      <circle
        cx={element.x}
        cy={element.y}
        r={r}
        fill={color}
        stroke={mapColour("markOutline", "none")}
        strokeWidth={0.4}
      />
      {showNumber && element.label ? (
        <text
          className="signal-number"
          x={element.x + 10}
          y={element.y + 4}
          fontSize={10}
          fill={mapColour("signalNumber", "#8b949e")}
        >
          {element.label}
        </text>
      ) : null}
    </g>
  );
}

export const MIN_ZOOM_WIDTH = 100;

/** Public map view state (pan/zoom), remembered per map so returning to a map restores where
 * you were looking — like traksy.uk. `localStorage`, keyed by map id. */
const VIEW_KEY_PREFIX = "mtm.mapView.";
/** First visit renders at this fixed magnification (map units per CSS pixel) regardless of how
 * big the map is — a consistent default zoom rather than "fit everything". */
const DEFAULT_UNITS_PER_PX = 1.4;
const VIEW_SAVE_DEBOUNCE_MS = 400;

function readSavedView(mapId: string): ViewBox | null {
  try {
    const raw = window.localStorage.getItem(VIEW_KEY_PREFIX + mapId);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<ViewBox>;
    if (
      typeof v.x === "number" &&
      typeof v.y === "number" &&
      typeof v.width === "number" &&
      typeof v.height === "number" &&
      v.width >= MIN_ZOOM_WIDTH &&
      Number.isFinite(v.x + v.y + v.width + v.height)
    ) {
      return { x: v.x, y: v.y, width: v.width, height: v.height };
    }
  } catch {
    /* private window / blocked storage — fall through to the default view */
  }
  return null;
}

function writeSavedView(mapId: string, v: ViewBox): void {
  try {
    window.localStorage.setItem(VIEW_KEY_PREFIX + mapId, JSON.stringify(v));
  } catch {
    /* ignore — panning still works this session */
  }
}

/** Milestone 98 (owner request 2026-10-27, "like traksy"): the view as it appears in the address
 * bar — `x`/`y` the map point in the middle of the window, in whole map units, and `z` the zoom
 * as a percentage of the default magnification (`z=100` is how a first visit opens). Zoom is a
 * magnification, not an area, so a link opened on a phone shows the same place at the same
 * readable size rather than squeezing a desktop-sized area into a small screen. */
export function readUrlView(search: string): MapView | null {
  const params = new URLSearchParams(search);
  const x = params.get("x");
  const y = params.get("y");
  if (x === null || y === null || x.trim() === "" || y.trim() === "") return null;
  const cx = Number(x);
  const cy = Number(y);
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
  const z = Number(params.get("z") ?? "100");
  const percent = Number.isFinite(z) && z > 0 ? z : 100;
  // The renderer clamps the magnification to what this map and window allow.
  return { cx, cy, scale: percent / 100 / DEFAULT_UNITS_PER_PX };
}

/** Milestone 98: write the view into the address bar with `replaceState` (no history entries),
 * dropping the arrival-only `boundary`/`center` parameters — once the map has opened there, the
 * address says where the visitor is looking, not where they came in. */
export function writeUrlView(view: MapView): void {
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete("boundary");
    url.searchParams.delete("center");
    url.searchParams.set("x", String(Math.round(view.cx)));
    url.searchParams.set("y", String(Math.round(view.cy)));
    url.searchParams.set("z", String(Math.round(view.scale * DEFAULT_UNITS_PER_PX * 100)));
    if (url.toString() !== window.location.href) {
      window.history.replaceState(window.history.state, "", url.toString());
    }
  } catch {
    /* ignore — the map still works, a copied link just opens at the default view */
  }
}

/** A fixed-magnification view centred on the map's content. `pxW/pxH` are the real container
 * pixel size when known (so the zoom is genuinely constant across screens); before the
 * container is measured, nominal values keep the first paint sensible. Centres on the author-set
 * `bundle.homePoint` (owner request, 2026-09-16 — "used when you click on the map from the home
 * page") when set, falling back to the bounding-box centre otherwise. */
function defaultView(bundle: CompiledMapBundle, pxW = 1200, pxH = 700): ViewBox {
  const { minX, minY, maxX, maxY } = bundle.boundingBox;
  const cx = bundle.homePoint?.x ?? (minX + maxX) / 2;
  const cy = bundle.homePoint?.y ?? (minY + maxY) / 2;
  const width = Math.max(pxW * DEFAULT_UNITS_PER_PX, MIN_ZOOM_WIDTH);
  const height = Math.max(pxH * DEFAULT_UNITS_PER_PX, MIN_ZOOM_WIDTH);
  return { x: cx - width / 2, y: cy - height / 2, width, height };
}

/** A fixed-magnification view centred on an arbitrary point rather than the map's bounding box —
 * used for Milestone 31's "jump to this place from search" click-through. Same magnification
 * convention as `defaultView`. */
function pointCenteredView(x: number, y: number, pxW = 1200, pxH = 700): ViewBox {
  const width = Math.max(pxW * DEFAULT_UNITS_PER_PX, MIN_ZOOM_WIDTH);
  const height = Math.max(pxH * DEFAULT_UNITS_PER_PX, MIN_ZOOM_WIDTH);
  return { x: x - width / 2, y: y - height / 2, width, height };
}

/** The single (x, y) point of an element that has one. A points-based element (trackPath,
 * platform, and Milestone 55's tunnel/viaduct/water) has no single point, so it can't be
 * centred on — tested structurally rather than against a type list, which had already fallen
 * out of date once. Exported for Milestone 31's centering logic and unit tests. */
export function elementCenterPoint(
  element: MapElement | undefined,
): { x: number; y: number } | null {
  if (!element) return null;
  if ("points" in element) return null;
  return { x: element.x, y: element.y };
}

/** Pure zoom math for a two-finger pinch, factored out so it's directly unit-testable — jsdom
 * (this project's test environment) doesn't implement the `PointerEvent` constructor at all, so
 * a genuine two-distinct-pointer gesture can't be reliably simulated through fireEvent; this is
 * the part of the gesture handling that actually matters to get right. Mirrors onWheel's
 * "zoom around a fixed center" approach, just driven by pinch distance ratio instead of wheel
 * delta. */
export function viewBoxAfterPinch(
  pinch: { startDistance: number; origin: ViewBox },
  currentDistance: number,
): ViewBox | null {
  if (currentDistance === 0) return null;
  const scale = pinch.startDistance / currentDistance;
  const newWidth = Math.max(pinch.origin.width * scale, MIN_ZOOM_WIDTH);
  const newHeight = Math.max(pinch.origin.height * scale, MIN_ZOOM_WIDTH);
  const cx = pinch.origin.x + pinch.origin.width / 2;
  const cy = pinch.origin.y + pinch.origin.height / 2;
  return { x: cx - newWidth / 2, y: cy - newHeight / 2, width: newWidth, height: newHeight };
}

/** Map units drawn around the bounding box, so things that overhang their anchor point (text,
 * berth boxes, signal posts) are never cut off at the edge of the map. */
export const WORLD_MARGIN = 120;

/** Milestone 73: nominal container size used before the real one is measured (first render, and
 * a hidden or zero-size container, where dividing by the real width would give NaN). */
const NOMINAL_WIDTH = 1200;
const NOMINAL_HEIGHT = 700;
/** How far out the viewer may zoom, as a fraction of "the whole map fits the window". */
const MIN_FIT_FRACTION = 0.25;

/** Milestone 73: the view as the renderer tracks it — the map point at the middle of the window,
 * and the magnification in CSS pixels per map unit. */
export interface MapView {
  cx: number;
  cy: number;
  scale: number;
}

/** Pure: the map-unit rectangle a view shows in a window of `w` × `h` pixels. This is also the
 * shape the remembered view is stored in, so views saved before Milestone 73 still restore. */
export function viewToViewBox(view: MapView, w: number, h: number): ViewBox {
  const width = w / view.scale;
  const height = h / view.scale;
  return { x: view.cx - width / 2, y: view.cy - height / 2, width, height };
}

/** Pure: the view that shows `box` in a `w` × `h` window — centred on it, fitted the way SVG's
 * `xMidYMid meet` fitted the old viewBox. */
export function viewBoxToView(box: ViewBox, w: number, h: number): MapView {
  return {
    cx: box.x + box.width / 2,
    cy: box.y + box.height / 2,
    scale: Math.min(w / box.width, h / box.height),
  };
}

/** Pure: keep the magnification between "`MIN_ZOOM_WIDTH` map units fill the window" and "the
 * whole map fits in `MIN_FIT_FRACTION` of it". */
export function clampScale(
  scale: number,
  w: number,
  h: number,
  world: { width: number; height: number },
): number {
  const max = Math.min(w, h) / MIN_ZOOM_WIDTH;
  const fit = Math.min(w / Math.max(world.width, 1), h / Math.max(world.height, 1));
  const min = Math.min(fit * MIN_FIT_FRACTION, max);
  if (!Number.isFinite(scale)) return Math.min(Math.max(fit, min), max);
  return Math.min(Math.max(scale, min), max);
}

/** Pure: how much one wheel event zooms, as a factor on the magnification (> 1 zooms in). In
 * proportion to the distance scrolled, so a mouse notch (~100 px) zooms about 10% and a
 * touchpad's small deltas zoom smoothly; a touchpad pinch (reported as ctrl+wheel) is more
 * sensitive. Line- and page-mode deltas are converted to pixels. Capped per event. */
export function wheelZoomFactor(
  event: { deltaY: number; deltaMode: number; ctrlKey: boolean },
  pageHeight: number,
): number {
  const px =
    event.deltaMode === 1
      ? event.deltaY * 16
      : event.deltaMode === 2
        ? event.deltaY * pageHeight
        : event.deltaY;
  const factor = Math.exp(-px * (event.ctrlKey ? 0.01 : 0.001));
  return Math.min(Math.max(factor, 0.5), 2);
}

/** Pure: the view after zooming to `scale`, keeping the map point `(dx, dy)` pixels from the
 * middle of the window where it is — zoom towards the pointer. */
export function zoomAroundPoint(view: MapView, dx: number, dy: number, scale: number): MapView {
  const x = view.cx + dx / view.scale;
  const y = view.cy + dy / view.scale;
  return { cx: x - dx / scale, cy: y - dy / scale, scale };
}

/** Milestone 94: how long after the last wheel or pinch step the zoom is drawn at its real size.
 * Until then the drawing already on screen is scaled by the compositor, which costs no layout or
 * repaint however big the map is — but is soft when zoomed in. */
export const ZOOM_SETTLE_MS = 80;
/** During a long zoom gesture (a touchpad's momentum keeps sending wheel events for a second or
 * more after the fingers stop) the map is also drawn sharp at least this often, or every two real
 * redraws' time when a redraw takes longer than that, so it is never soft for long (owner,
 * 2026-10-18: "a zoom leaves the map out of focus for a second or two"). */
export const ZOOM_REDRAW_MIN_MS = 200;

const EMPTY_RECORD = {};
const EMPTY_IDS: ReadonlyArray<string> = [];

/** Milestone 73: one berth, memoised so a live update only re-renders the berths whose display
 * actually changed. `description` is what is shown (already blanked if inhibited). */
const BerthNode = memo(function BerthNode({
  id,
  rect,
  description,
  delayBand,
  fontSize,
  onSelect,
}: {
  id: string;
  rect: { x: number; y: number; width: number; height: number };
  description: string | undefined;
  delayBand: DelayBand | undefined;
  fontSize: number;
  onSelect: (id: string) => void;
}): JSX.Element {
  const colors = berthColors(description, delayBand);
  // An empty berth has nothing to show a popup for — only occupied berths respond to clicks
  // (docs/PROJECT_SPEC.md §5: "click a populated berth"). Re-enabled in Milestone 34 (ADR 0006).
  const isOccupied = Boolean(description);
  return (
    <g
      onClick={isOccupied ? () => onSelect(id) : undefined}
      style={{ cursor: isOccupied ? "pointer" : "default" }}
    >
      <rect
        x={rect.x}
        y={rect.y}
        width={rect.width}
        height={rect.height}
        fill={colors.fill}
        stroke={colors.stroke}
        strokeWidth={1}
        rx={2}
      />
      <text
        x={rect.x + rect.width / 2}
        y={rect.y + rect.height / 2}
        textAnchor="middle"
        dominantBaseline="middle"
        fontFamily="ui-monospace, 'Roboto Mono', Consolas, monospace"
        fontSize={fontSize}
        fill={
          description ? mapColour("berthText", "#04101f") : mapColour("berthEmptyText", "#8b96a5")
        }
        fontWeight={description ? 700 : 400}
      >
        {description ?? ""}
      </text>
    </g>
  );
});

/** Milestone 92 (option C): a lit TRTS indicator — a white dot beside its starting signal,
 * flashing (CSS `trts-lit`). Drawn only while lit; nothing at all otherwise (rule 10: the bound bit
 * alone decides it). */
function TrtsDot({ signal }: { signal: SignalElement }): JSX.Element | null {
  const at = trtsPosition(signal);
  if (!at) return null;
  return (
    <circle
      className="trts-lit"
      data-testid={`trts-${signal.id}`}
      cx={at.x}
      cy={at.y}
      r={MAP_STYLE.trts.radius}
      fill={mapColour("trtsLit", MAP_STYLE.trts.litColor)}
      stroke={mapColour("markOutline", "none")}
      strokeWidth={0.5}
      style={{ animationDuration: `${MAP_STYLE.trts.flashPeriodMs}ms` }}
      pointerEvents="none"
    />
  );
}

/** Milestone 73: one signal, memoised on its state. */
const SignalNode = memo(function SignalNode({
  element,
  state,
  showNumber,
}: {
  element: SignalElement;
  state: SignalState["state"];
  showNumber: boolean;
}): JSX.Element {
  return renderSignal(element, state, showNumber);
});

/** Milestone 94: a berth drawn from its own live cell, so only it re-renders when it changes. */
const LiveBerth = memo(function LiveBerth({
  cells,
  id,
  rect,
  fontSize,
  showEmpty,
  onSelect,
}: {
  cells: LiveCells;
  id: string;
  rect: { x: number; y: number; width: number; height: number };
  fontSize: number;
  showEmpty: boolean;
  onSelect: (id: string) => void;
}): JSX.Element | null {
  const description = useCell<string>(cells, berthCell(id));
  const band = useCell<DelayBand>(cells, bandCell(id));
  // ADR 0004 D5: a vacant berth can be hidden entirely (berthmaps style).
  if (!description && !showEmpty) return null;
  return (
    <BerthNode
      id={id}
      rect={rect}
      description={description}
      delayBand={description ? band : undefined}
      fontSize={fontSize}
      onSelect={onSelect}
    />
  );
});

const LiveSignal = memo(function LiveSignal({
  cells,
  element,
  showNumber,
}: {
  cells: LiveCells;
  element: SignalElement;
  showNumber: boolean;
}): JSX.Element {
  const state = useCell<SignalState["state"]>(cells, signalCell(element.id)) ?? "blank";
  // Milestone 92: the TRTS dot rides with its signal, only while lit.
  const lit = useCell<boolean>(cells, trtsCell(element.id)) === true;
  const node = <SignalNode element={element} state={state} showNumber={showNumber} />;
  if (!lit) return node;
  return (
    <g>
      {node}
      <TrtsDot signal={element} />
    </g>
  );
});

const LiveCrossing = memo(function LiveCrossing({
  cells,
  element,
}: {
  cells: LiveCells;
  element: LevelCrossingElement;
}): JSX.Element {
  const state = useCell<BarrierDisplayState>(cells, crossingCell(element.id)) ?? "blank";
  return renderLevelCrossing(element, state);
});

/** Milestone 64 / ADR 0016: drawn only while its bound bit says it is set. Blank and unset draw
 * nothing — the plain track underneath is the "no route" picture. */
const LiveRoute = memo(function LiveRoute({
  cells,
  element,
  hidden,
}: {
  cells: LiveCells;
  element: RouteElement;
  hidden: ReadonlyArray<TrackPathElement>;
}): JSX.Element | null {
  const set = useCell<boolean>(cells, routeCell(element.id)) === true;
  return set ? renderSetRoute(element, hidden) : null;
});

/** The drawn elements, as one memoised child, so a render of the renderer itself (for a live
 * update) does not even walk the list. */
const MapContent = memo(function MapContent({
  nodes,
}: {
  nodes: ReadonlyArray<JSX.Element | null>;
}): JSX.Element {
  return <>{nodes}</>;
});

/** An element that never changes while the map is shown — drawn once per bundle. Anything with
 * live state (berths, signals, crossings, routes) or a playback-dependent click (labels,
 * boundaries) is drawn separately. Returns `undefined` for those. */
function renderStaticElement(
  element: MapElement,
  elementsById: Record<string, MapElement>,
  trackPaths: ReadonlyArray<TrackPathElement>,
): JSX.Element | null | undefined {
  switch (element.type) {
    case "trackPath":
      // 2026-09-27: a hidden track (under a flyover) is only there for route tracing.
      if (element.hidden) return null;
      // ADR 0004 D2/D4: the compiler has already welded topology-joined segments into single
      // polylines, so a round `stroke-linejoin` closes every diagonal↔horizontal corner — no
      // junction dots, matching OpenTrainTimes. Caps stay `butt`.
      return (
        <polyline
          key={element.id}
          points={element.points.map((p) => `${p.x},${p.y}`).join(" ")}
          fill="none"
          stroke={mapColour("track", MAP_STYLE.track.color)}
          strokeWidth={MAP_STYLE.track.strokeWidth}
          strokeLinejoin="round"
          strokeLinecap="butt"
          shapeRendering="geometricPrecision"
        />
      );
    case "platform":
      return renderPlatform(element, elementsById);
    case "platformNumber":
      return renderPlatformNumber(element);
    case "station": {
      const lines = element.name.split("\n");
      return (
        <text
          key={element.id}
          x={element.x}
          y={element.y}
          textAnchor="middle"
          fontSize={element.fontSize}
          fontWeight={700}
          fill="var(--map-station-label, #58a6ff)"
        >
          {lines.map((line, i) => (
            <tspan key={i} x={element.x} dy={i === 0 ? 0 : "1.2em"}>
              {line}
              {i === lines.length - 1 && element.crs ? ` [${element.crs}]` : ""}
            </tspan>
          ))}
        </text>
      );
    }
    case "neutralSection":
      return renderNeutralSection(element);
    case "tunnel":
      return renderTunnel(element);
    case "viaduct":
      return renderViaduct(element);
    case "water":
      return renderWater(element);
    case "controlBoundary":
      return renderControlBoundary(element);
    case "bufferStop":
      return renderBufferStop(element);
    case "switchedDiamond":
      return renderSwitchedDiamond(element, trackPaths);
    default:
      return undefined;
  }
}

/** Basic SVG public map renderer (docs/IMPLEMENTATION_PLAN.md Milestone 5,
 * docs/MAP_EDITOR_SPEC.md §12): plain SVG, semantic style tokens for signals.
 *
 * Milestone 73 (owner report 2026-09-26: "scrolling is very slow, particularly on Carlisle"):
 * the map is drawn once, at a fixed `viewBox` covering the whole map, inside a native scroll
 * container — the way traksy.uk does it. Panning is the browser's own scrolling (a drag just sets
 * `scrollLeft`/`scrollTop`), so it runs no React at all; zooming changes only the SVG's pixel
 * size. Previously every mouse move re-rendered and re-measured all ~1,400 elements (measured
 * ~380 ms per step on Carlisle). Static elements are now drawn once per bundle, and berths and
 * signals are memoised so a live update re-renders only what changed.
 *
 * The canvas is padded by half the window on every side, so any map point can be scrolled to
 * the middle, and a view maps to the scroll position exactly: `scrollLeft = (cx − minX) × scale`.
 */
export function MapRenderer({
  bundle,
  berths,
  signals,
  crossings = EMPTY_RECORD,
  routes = EMPTY_RECORD,
  trts = EMPTY_RECORD,
  showEmptyBerths = true,
  showSignalNumbers = false,
  delayBands = EMPTY_RECORD,
  delayColours = false,
  centerElementId,
  atIso = null,
  highlightElementIds = EMPTY_IDS,
  playbackLink = null,
  syncViewWithUrl = false,
}: MapRendererProps): JSX.Element {
  // 2026-09-27 (owner report: labels, station names and a shunt neck clipped on Blackpool): the
  // bounding box holds only element anchor points — a berth's top-left, where text starts, a
  // signal's point on the track — so anything extending past them fell outside the SVG and was cut
  // off. A margin covers ordinary overhang, and the SVG draws past its own edge for the rest.
  const world = useMemo(() => {
    const { minX, minY, maxX, maxY } = bundle.boundingBox;
    return {
      x: minX - WORLD_MARGIN,
      y: minY - WORLD_MARGIN,
      width: Math.max(maxX - minX, 1) + 2 * WORLD_MARGIN,
      height: Math.max(maxY - minY, 1) + 2 * WORLD_MARGIN,
    };
  }, [bundle]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  /** The real window size, or the nominal one while it can't be measured. */
  function windowSize(): { w: number; h: number } {
    const el = scrollRef.current;
    return { w: el?.clientWidth || NOMINAL_WIDTH, h: el?.clientHeight || NOMINAL_HEIGHT };
  }

  /** Where to start: a view in the address (Milestone 98 — a shared link, a refresh, or switching
   * between live and playback, which remounts the renderer), else an explicit element to centre
   * on (Milestone 31), else the remembered view, else the fixed-magnification default. The
   * address view comes first because it is the visitor's latest position: `boundary`/`center` are
   * dropped from the address once it holds a view. Worked out for a given window size. */
  function startingView(w: number, h: number): { view: MapView; remembered: boolean } {
    const fromUrl = syncViewWithUrl ? readUrlView(window.location.search) : null;
    if (fromUrl) return { view: fromUrl, remembered: true };
    const centre = centerElementId
      ? elementCenterPoint(bundle.elementsById[centerElementId])
      : null;
    if (centre)
      return {
        view: viewBoxToView(pointCenteredView(centre.x, centre.y, w, h), w, h),
        remembered: true,
      };
    const saved = readSavedView(bundle.mapId);
    if (saved) return { view: viewBoxToView(saved, w, h), remembered: true };
    return { view: viewBoxToView(defaultView(bundle, w, h), w, h), remembered: false };
  }

  const view = useRef<MapView | null>(null);
  if (view.current === null) {
    view.current = startingView(NOMINAL_WIDTH, NOMINAL_HEIGHT).view;
  }
  const [scale, setScale] = useState(view.current.scale);
  const [windowPx, setWindowPx] = useState({ w: NOMINAL_WIDTH, h: NOMINAL_HEIGHT });
  // 2026-10-30: the open run popup follows its train from berth to berth (`followTrain`).
  const [selection, setSelection] = useState<{
    train: FollowedTrain;
    lost: FollowResult["lost"];
    /** Which click opened it: a new click is a new popup, a step keeps the same one. */
    opened: number;
  } | null>(null);
  const selectedElementId = selection?.train.elementId ?? null;

  const gesture = useRef<
    | { kind: "drag"; startX: number; startY: number; origin: MapView }
    | { kind: "pinch"; startDistance: number; origin: MapView }
    | null
  >(null);
  const activePointers = useRef<Map<number, { x: number; y: number }>>(new Map());
  const saveTimer = useRef<number | undefined>(undefined);

  /** Publishes the current view (for tests and debugging) and remembers it — and, on the public
   * map, puts it in the address (Milestone 98) — debounced so a drag doesn't hammer localStorage
   * or `replaceState` (traksy.uk behaviour). */
  function viewChanged(): void {
    const { w, h } = windowSize();
    const box = viewToViewBox(view.current!, w, h);
    // Milestone 94: published on the scroll container, not the SVG — an attribute write on the
    // SVG made Chrome repaint the whole map on every scroll step.
    scrollRef.current?.setAttribute("data-view", `${box.x} ${box.y} ${box.width} ${box.height}`);
    maybeRecull(box);
    window.clearTimeout(saveTimer.current);
    const v = { ...view.current! };
    const path = window.location.pathname;
    saveTimer.current = window.setTimeout(() => {
      writeSavedView(bundle.mapId, box);
      // A boundary link may have moved to another map before this map unmounted: never write
      // this map's view into that map's address.
      if (syncViewWithUrl && window.location.pathname === path) writeUrlView(v);
    }, VIEW_SAVE_DEBOUNCE_MS);
  }

  /** Scrolls the window to the current view. The browser clamps at the edges; the scroll event
   * that follows reads the clamped position back into the view. */
  function applyScroll(): void {
    const el = scrollRef.current;
    const v = view.current!;
    if (el) {
      el.scrollLeft = (v.cx - world.x) * v.scale;
      el.scrollTop = (v.cy - world.y) * v.scale;
    }
    viewChanged();
  }

  // Milestone 94 (fix 3): a wheel or pinch zoom is shown by scaling the drawing already on screen
  // (a compositor transform: no layout, no repaint) and drawn sharp at its real size every
  // `redrawEveryMs` while the gesture goes on, and `ZOOM_SETTLE_MS` after it rests. Zooming used
  // to re-lay out and repaint every element on every step (211 ms per step on a 20k-element map).
  const zoomSettleTimer = useRef<number | undefined>(undefined);
  /** When the current gesture started, or the map was last drawn sharp during it. */
  const zoomSharpAt = useRef(0);
  /** When the last sharp redraw was asked for, to time it. */
  const redrawAskedAt = useRef<number | null>(null);
  const redrawEveryMs = useRef(ZOOM_REDRAW_MIN_MS);

  function clearZoomPreview(): void {
    const svg = svgRef.current;
    if (svg && svg.style.transform) {
      svg.style.transform = "";
      svg.style.willChange = "";
    }
  }

  /** Moves and scales the drawing (made at the drawn scale) so map point (cx, cy) sits in the
   * middle of the window at the view's scale. The SVG starts after the half-window padding. */
  function drawPreview(): void {
    const { w, h } = windowSize();
    const v = view.current!;
    const svg = svgRef.current;
    const el = scrollRef.current;
    if (!svg || !el) return;
    const k = v.scale / renderedScale.current;
    const tx = w / 2 - windowPx.w / 2 + el.scrollLeft - (v.cx - world.x) * v.scale;
    const ty = h / 2 - windowPx.h / 2 + el.scrollTop - (v.cy - world.y) * v.scale;
    svg.style.transformOrigin = "0 0";
    svg.style.willChange = "transform";
    svg.style.transform = `translate(${tx}px, ${ty}px) scale(${k})`;
  }

  function previewView(next: MapView): void {
    const { w, h } = windowSize();
    const gestureStarting = zoomSettleTimer.current === undefined;
    view.current = { ...next, scale: clampScale(next.scale, w, h, world) };
    drawPreview();
    viewChanged();
    const now = performance.now();
    if (gestureStarting) zoomSharpAt.current = now;
    window.clearTimeout(zoomSettleTimer.current);
    zoomSettleTimer.current = window.setTimeout(settleZoom, ZOOM_SETTLE_MS);
    if (now - zoomSharpAt.current >= redrawEveryMs.current) {
      zoomSharpAt.current = now;
      drawSharp();
    }
  }

  /** Draws the view at its real size; the layout effect below drops the transform in the same
   * frame. */
  function drawSharp(): void {
    const v = view.current!;
    if (v.scale !== renderedScale.current) {
      redrawAskedAt.current = performance.now();
      setScale(v.scale);
    } else {
      clearZoomPreview();
      applyScroll();
    }
  }

  /** The gesture has rested: draw it sharp. */
  function settleZoom(): void {
    window.clearTimeout(zoomSettleTimer.current);
    zoomSettleTimer.current = undefined;
    drawSharp();
  }

  /** Before anything that reads or moves the scroll position, which only means anything at the
   * drawn scale. */
  function settlePendingZoom(): void {
    if (zoomSettleTimer.current !== undefined) settleZoom();
  }

  // Once mounted: measure the real window, and settle the starting view for it (a first-ever
  // visit snaps to the fixed default zoom sized to the real window; a remembered view keeps its
  // magnification). Then keep the window size current.
  useLayoutEffect(() => {
    const { w, h } = windowSize();
    setWindowPx({ w, h });
    const start = startingView(w, h);
    view.current = { ...start.view, scale: clampScale(start.view.scale, w, h, world) };
    setScale(view.current.scale);
    applyScroll();
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const size = windowSize();
      setWindowPx((current) => (current.w === size.w && current.h === size.h ? current : size));
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      window.clearTimeout(saveTimer.current);
    };
  }, [bundle.mapId]);

  // Whenever the magnification or the window changes, the canvas has been resized: scroll so the
  // same map point stays in the middle.
  const renderedScale = useRef(scale);
  useLayoutEffect(() => {
    renderedScale.current = scale;
    const v = view.current!;
    const el = scrollRef.current;
    if (v.scale !== scale && el) {
      // The zoom went on while this size was being drawn: scroll to the view at the drawn size,
      // and show the rest of the way with the transform until the next sharp redraw.
      el.scrollLeft = (v.cx - world.x) * scale;
      el.scrollTop = (v.cy - world.y) * scale;
      drawPreview();
      viewChanged();
    } else {
      clearZoomPreview();
      applyScroll();
    }
    // How long a sharp redraw takes here (to the frame after it), so a slow device is not asked
    // for one more often than it can draw them.
    const asked = redrawAskedAt.current;
    if (asked !== null) {
      redrawAskedAt.current = null;
      requestAnimationFrame(() =>
        setTimeout(() => {
          redrawEveryMs.current = Math.min(
            Math.max(ZOOM_REDRAW_MIN_MS, 2 * (performance.now() - asked)),
            1000,
          );
        }, 0),
      );
    }
  }, [scale, windowPx.w, windowPx.h]);
  useEffect(() => () => window.clearTimeout(zoomSettleTimer.current), []);

  function onScroll(): void {
    const el = scrollRef.current;
    const v = view.current;
    if (!el || !v || gesture.current?.kind === "pinch") return;
    // A zoom is waiting to be drawn: this scroll position belongs to the old size, so reading it
    // at the new scale would move the view. The zoom's own scroll follows once it is drawn.
    if (v.scale !== renderedScale.current) return;
    v.cx = world.x + el.scrollLeft / v.scale;
    v.cy = world.y + el.scrollTop / v.scale;
    viewChanged();
  }

  // The wheel zooms towards the mouse pointer (2026-09-26: zooming round the middle of the window
  // made the map seem to jump about on a PC). Each event zooms in proportion to how far the wheel
  // or touchpad actually moved, and events are gathered into one zoom per animation frame, so a
  // touchpad's stream of tiny events is smooth rather than a queue of full-map redraws. A mainly
  // sideways swipe (or shift+wheel) is left to the browser, so it scrolls natively. A real,
  // non-passive listener, because React's synthetic onWheel is passive and can't preventDefault.
  const pendingZoom = useRef<{ factor: number; dx: number; dy: number } | null>(null);
  // The latest render's zoom step, so the listener below can be registered once.
  const zoomStep = useRef<(pending: { factor: number; dx: number; dy: number }) => void>(
    () => undefined,
  );
  zoomStep.current = (pending) => {
    const v = view.current!;
    const { w, h } = windowSize();
    const target = clampScale(v.scale * pending.factor, w, h, world);
    previewView(zoomAroundPoint(v, pending.dx, pending.dy, target));
  };
  // Milestone 94: registered once per mount. It used to be re-added on every render, and adding a
  // blocking wheel listener makes Chrome recompute the scroller's hit-test regions — a repaint of
  // the whole map on every live update, even one that changed nothing on screen.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let frame = 0;
    function applyZoom(): void {
      frame = 0;
      const pending = pendingZoom.current;
      pendingZoom.current = null;
      if (pending) zoomStep.current(pending);
    }
    function onWheel(event: WheelEvent): void {
      if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      event.preventDefault();
      const rect = el!.getBoundingClientRect();
      const { w, h } = windowSize();
      const factor = wheelZoomFactor(event, h);
      // The pointer's offset from the middle of the window (0 when it can't be measured).
      const dx = rect.width > 0 ? event.clientX - rect.left - w / 2 : 0;
      const dy = rect.height > 0 ? event.clientY - rect.top - h / 2 : 0;
      pendingZoom.current = {
        factor: (pendingZoom.current?.factor ?? 1) * factor,
        dx: Number.isFinite(dx) ? dx : 0,
        dy: Number.isFinite(dy) ? dy : 0,
      };
      if (!frame) frame = requestAnimationFrame(applyZoom);
    }
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  function pointerDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function setGrabbing(on: boolean): void {
    if (scrollRef.current) scrollRef.current.style.cursor = on ? "grabbing" : "grab";
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>): void {
    if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
    settlePendingZoom();
    // Deliberately no setPointerCapture here (tried it, reverted 2026-08-11): capturing on
    // every pointerdown — including a plain tap that lands on a berth — broke the click event a
    // berth's own onClick depends on to open the popup.
    activePointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (activePointers.current.size === 2) {
      // A second finger landing supersedes any single-finger pan already in progress.
      const [a, b] = [...activePointers.current.values()];
      gesture.current = {
        kind: "pinch",
        startDistance: pointerDistance(a!, b!),
        origin: { ...view.current! },
      };
    } else if (activePointers.current.size === 1) {
      gesture.current = {
        kind: "drag",
        startX: event.clientX,
        startY: event.clientY,
        origin: { ...view.current! },
      };
      setGrabbing(true);
    }
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>): void {
    if (!activePointers.current.has(event.pointerId)) return;
    if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
    activePointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const g = gesture.current;
    if (g?.kind === "pinch" && activePointers.current.size === 2) {
      const [a, b] = [...activePointers.current.values()];
      const { w, h } = windowSize();
      const next = viewBoxAfterPinch(
        { startDistance: g.startDistance, origin: viewToViewBox(g.origin, w, h) },
        pointerDistance(a!, b!),
      );
      if (next) previewView({ ...g.origin, scale: viewBoxToView(next, w, h).scale });
      return;
    }
    if (g?.kind === "drag" && activePointers.current.size === 1) {
      // Pixels map straight onto scroll: no React render, just a scroll position.
      view.current = {
        ...g.origin,
        cx: g.origin.cx - (event.clientX - g.startX) / g.origin.scale,
        cy: g.origin.cy - (event.clientY - g.startY) / g.origin.scale,
      };
      applyScroll();
    }
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>): void {
    if (gesture.current?.kind === "pinch") settlePendingZoom();
    activePointers.current.delete(event.pointerId);
    gesture.current = null;
    setGrabbing(false);
    // One finger still down after the other lifts — resume panning from where it is now rather
    // than jumping back to wherever the very first pointerdown in this gesture happened.
    if (activePointers.current.size === 1) {
      const [remaining] = [...activePointers.current.values()];
      gesture.current = {
        kind: "drag",
        startX: remaining!.x,
        startY: remaining!.y,
        origin: { ...view.current! },
      };
    }
  }

  // For a combined berth (docs/MAP_EDITOR_SPEC.md's berth section) more than one key maps to the
  // same elementId — the click-a-berth run popup shows every member's detail (Milestone 50), so
  // this collects all of them per element, sorted into combinedOrder.
  const elementIdToMembers = useMemo(() => {
    const byElement = new Map<string, Array<{ tdArea: string; berth: string; order: number }>>();
    for (const [key, elementId] of Object.entries(bundle.berthBindingIndex)) {
      const [tdArea, berth] = key.split("|");
      const list = byElement.get(elementId) ?? [];
      list.push({
        tdArea: tdArea ?? "",
        berth: berth ?? "",
        order: bundle.berthBindingOrder?.[key] ?? 1,
      });
      byElement.set(elementId, list);
    }
    const map = new Map<string, Array<{ tdArea: string; berth: string }>>();
    for (const [elementId, members] of byElement) {
      map.set(
        elementId,
        [...members]
          .sort((a, b) => a.order - b.order)
          .map(({ tdArea, berth }) => ({ tdArea, berth })),
      );
    }
    return map;
  }, [bundle]);

  // Paint order and layer visibility must match the editor canvas exactly (CLAUDE.md rule 13:
  // public renderer and editor preview share the same domain model/state semantics) — paint
  // order is computed explicitly via the same shared function EditorCanvas.tsx uses. A layer with
  // no explicit `visible: false` (including one this bundle doesn't list at all) still renders.
  const layersById = useMemo(
    () => new Map(bundle.layers.map((layer) => [layer.id, layer])),
    [bundle],
  );
  const elements = useMemo(
    () =>
      sortElementsForPaint(
        Object.values(bundle.elementsById).filter(
          (element) => layersById.get(element.layerId)?.visible !== false,
        ),
        bundle.layers,
      ),
    [bundle, layersById],
  );
  // Milestone 63: switched diamonds fit themselves to the crossing of the drawn tracks — only
  // the drawn ones, so a hidden track under a flyover never makes a crossing.
  const trackPaths = useMemo(
    () =>
      Object.values(bundle.elementsById).filter(
        (element): element is TrackPathElement => element.type === "trackPath" && !element.hidden,
      ),
    [bundle],
  );
  const hidden = useMemo(() => hiddenTracks(Object.values(bundle.elementsById)), [bundle]);

  // Milestone 73: everything that can't change while the map is shown, drawn once per bundle.
  const staticNodes = useMemo(() => {
    const nodes = new Map<string, JSX.Element | null>();
    for (const element of elements) {
      const node = renderStaticElement(element, bundle.elementsById, trackPaths);
      if (node !== undefined) nodes.set(element.id, node);
    }
    return nodes;
  }, [elements, bundle, trackPaths]);

  // ADR 0004 D1: each berth is centred on its bound track rather than trusting the authored top-
  // left y. Worked out once per bundle — for a berth with no bound track it searches every track.
  const berthRects = useMemo(() => {
    const rects = new Map<string, ReturnType<typeof berthRenderRect>>();
    const tracks = horizontalTrackIndex(bundle.elementsById);
    for (const element of elements) {
      if (element.type === "berth")
        rects.set(element.id, berthRenderRect(element, bundle.elementsById, tracks));
    }
    return rects;
  }, [elements, bundle]);

  // Read when a berth is clicked, to learn which train the popup is about.
  const berthsRef = useRef(berths);
  berthsRef.current = berths;
  const opens = useRef(0);
  const selectBerth = useCallback(
    (id: string) =>
      setSelection({
        train: { elementId: id, headcode: berthsRef.current[id]?.description ?? null },
        lost: null,
        opened: (opens.current += 1),
      }),
    [],
  );

  // Milestone 94 (fix 2): a large map draws only what is within about a window of the view.
  const cullIndex = useMemo(
    () => (elements.length >= CULL_MIN_ELEMENTS ? buildCullIndex(elements, berthRects) : null),
    [elements, berthRects],
  );
  const cullIndexRef = useRef(cullIndex);
  cullIndexRef.current = cullIndex;
  // Culled from the first render, at the starting view (the window is measured just after, and
  // the region renewed then if it needs to be), so a large map never mounts in full.
  const [cullRegion, setCullRegion] = useState<Box | null>(() =>
    cullIndex ? cullRegionFor(viewToViewBox(view.current!, NOMINAL_WIDTH, NOMINAL_HEIGHT)) : null,
  );
  const cullRegionRef = useRef<Box | null>(cullRegion);

  function maybeRecull(box: ViewBox): void {
    if (!cullIndexRef.current || !needsRecull(cullRegionRef.current, box)) return;
    cullRegionRef.current = nextCullRegion(cullRegionRef.current, box);
    const region = cullRegionRef.current;
    // A low-priority render, worked on between frames, so a drag or zoom never waits for it; the
    // margin already drawn round the view covers the moment until it lands.
    startTransition(() => setCullRegion(region));
  }

  // What is drawn, in paint order: worked out when the region changes, so a live update walks
  // only the drawn elements.
  const drawList = useMemo(() => {
    if (!cullIndex || !cullRegion) return elements;
    const visible = cullIndex.query(cullRegion);
    return elements.filter((element) => visible.has(element.id));
  }, [elements, cullIndex, cullRegion]);

  // Labels and boundaries read the playback position when clicked (see boundaryClickHandler).
  const playbackLinkRef = useRef(playbackLink);
  playbackLinkRef.current = playbackLink;
  const getPlaybackLink = useCallback(() => playbackLinkRef.current, []);

  // Milestone 94 (fix 4): live state reaches each element through its own cell. The records
  // are compared with the last ones after every render and only the cells that differ are
  // updated, so a live update re-renders the changed elements and nothing else.
  const berthsInfo = useMemo(() => berthInfo(elements), [elements]);
  const liveRecords: LiveRecords = { berths, signals, crossings, routes, trts, delayBands };
  const synced = useRef<SyncedRecords | null>(null);
  const cells = useMemo(() => {
    const created = new LiveCells();
    synced.current = syncCells(created, berthsInfo, null, liveRecords);
    return created;
    // Created once per element set; later changes arrive through the layout effect below.
  }, [berthsInfo]);
  useLayoutEffect(() => {
    synced.current = syncCells(cells, berthsInfo, synced.current, liveRecords);
    // The live records are patched in place, so this runs after every update, not on a change.
    if (selection) {
      const next = followTrain(selection.train, berths, berthsInfo);
      if (next.elementId !== selection.train.elementId || next.lost !== selection.lost)
        setSelection({
          ...selection,
          train: { ...selection.train, elementId: next.elementId },
          lost: next.lost,
        });
    }
  });

  // The map's content: rebuilt only when the bundle, the drawn region or a display setting
  // changes — never for a live update, a scroll or a zoom step.
  const content = useMemo(
    () =>
      drawList.map((element) => {
        if (staticNodes.has(element.id)) return staticNodes.get(element.id)!;
        if (element.type === "berth") {
          return (
            <LiveBerth
              key={element.id}
              cells={cells}
              id={element.id}
              rect={berthRects.get(element.id)!}
              fontSize={element.fontSize}
              showEmpty={showEmptyBerths}
              onSelect={selectBerth}
            />
          );
        }
        if (element.type === "signal") {
          return (
            <LiveSignal
              key={element.id}
              cells={cells}
              element={element}
              showNumber={showSignalNumbers}
            />
          );
        }
        if (element.type === "label") {
          // Labels wrap on explicit newlines (`\n`) — each becomes a <tspan> on the next line.
          const lines = element.text.split("\n");
          // Milestone 32 (folded into `label` 2026-09-13): a label carrying `adjacentMapSlug`
          // is a boundary link — clickable, normal label style (owner preference).
          const handleClick = boundaryClickHandler(
            element.adjacentMapSlug,
            element.adjacentBoundaryName,
            element.text,
            getPlaybackLink,
          );
          return (
            <text
              key={element.id}
              x={element.x}
              y={element.y}
              textAnchor={
                element.align === "center" ? "middle" : element.align === "right" ? "end" : "start"
              }
              fontSize={element.fontSize}
              fill={mapColour("labelText", "#c9d1d9")}
              onClick={handleClick}
              style={{ cursor: handleClick ? "pointer" : undefined }}
            >
              {lines.map((line, i) => (
                <tspan key={i} x={element.x} dy={i === 0 ? 0 : "1.2em"}>
                  {line === "" ? " " : line}
                </tspan>
              ))}
            </text>
          );
        }
        if (element.type === "levelCrossing") {
          return <LiveCrossing key={element.id} cells={cells} element={element} />;
        }
        if (element.type === "route") {
          return <LiveRoute key={element.id} cells={cells} element={element} hidden={hidden} />;
        }
        if (element.type === "boundary") {
          // Legacy — superseded by `label`'s adjacent* fields (see boundaryClickHandler);
          // kept rendering only for already-published immutable versions that still have one.
          const handleClick = boundaryClickHandler(
            element.adjacentMapSlug,
            element.adjacentBoundaryName,
            element.name,
            getPlaybackLink,
          );
          return (
            <g
              key={element.id}
              onClick={handleClick}
              style={{ cursor: handleClick ? "pointer" : "default" }}
            >
              <circle
                cx={element.x}
                cy={element.y}
                r={4}
                fill={mapColour("boundaryMarker", "#8b949e")}
              />
              <text
                x={element.x + 8}
                y={element.y + 4}
                fontSize={10}
                fill={mapColour("boundaryMarker", "#8b949e")}
              >
                {element.name}
              </text>
            </g>
          );
        }
        return null;
      }),
    [
      drawList,
      staticNodes,
      berthRects,
      cells,
      hidden,
      showEmptyBerths,
      showSignalNumbers,
      getPlaybackLink,
      selectBerth,
    ],
  );

  const highlight = useMemo(
    () =>
      highlightElementIds.length > 0 ? (
        <g className="map-highlight" data-testid="map-highlight" pointerEvents="none">
          {highlightElementIds.map((id) => {
            const element = bundle.elementsById[id];
            if (!element) return null;
            if ("points" in element) {
              return (
                <polyline
                  key={id}
                  points={element.points.map((p) => `${p.x},${p.y}`).join(" ")}
                  fill="none"
                  stroke="#f0b429"
                  strokeWidth={MAP_STYLE.track.strokeWidth + 6}
                  strokeOpacity={0.55}
                  strokeLinejoin="round"
                />
              );
            }
            return (
              <circle
                key={id}
                cx={element.x}
                cy={element.y}
                r={14}
                fill="none"
                stroke="#f0b429"
                strokeWidth={2.5}
              />
            );
          })}
        </g>
      ) : null,
    [highlightElementIds, bundle],
  );

  const selectedMembers = selectedElementId ? elementIdToMembers.get(selectedElementId) : undefined;
  const selectedElement = selectedElementId ? bundle.elementsById[selectedElementId] : undefined;
  // 2026-10-30: the places drawn near the followed train, so its popup can say where it is
  // without naming a berth.
  const selectedRect = selectedElementId ? berthRects.get(selectedElementId) : undefined;
  const nearbyTiplocs = useMemo(
    () =>
      selectedRect
        ? nearbyPlaceTiplocs(
            {
              x: selectedRect.x + selectedRect.width / 2,
              y: selectedRect.y + selectedRect.height / 2,
            },
            elements as Iterable<{ type: string; x?: number; y?: number; tiploc?: string }>,
          )
        : [],
    [selectedRect, elements],
  );
  // 2026-11-30: the station whose platform the train's berth is drawn against, if any — so its
  // popup says "At Preston", not "Near Preston", when it is standing in the platform. 2026-12-01:
  // and which platform, from the map's platform numbers, for before TRUST reports one.
  const atPlatform = useMemo(
    () =>
      selectedRect
        ? platformAtBerth(
            selectedRect,
            elements as Iterable<{
              type: string;
              x?: number;
              y?: number;
              tiploc?: string;
              text?: string;
              arrow?: string;
              points?: Array<{ x: number; y: number }>;
            }>,
          )
        : null,
    [selectedRect, elements],
  );
  const platformTiploc = atPlatform?.tiploc ?? null;

  return (
    <div className="map-frame">
      <div
        ref={scrollRef}
        className="map-frame__scroll"
        style={{ cursor: "grab", touchAction: "none" }}
        onScroll={onScroll}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={onPointerUp}
      >
        <div
          className="map-frame__canvas"
          style={{ padding: `${windowPx.h / 2}px ${windowPx.w / 2}px` }}
        >
          <svg
            ref={svgRef}
            role="img"
            aria-label={`${bundle.mapName} schematic map`}
            viewBox={`${world.x} ${world.y} ${world.width} ${world.height}`}
            // ADR 0017: signal numbers are fixed at a small size; when zoomed out too far to read
            // them they are hidden rather than drawn as specks.
            className={
              scale * MAP_STYLE.signal.number.fontSize < MAP_STYLE.signal.number.minScreenPx
                ? "map--signal-numbers-hidden"
                : undefined
            }
            width={world.width * scale}
            height={world.height * scale}
            style={{ background: mapColour("background", "#0d1117"), overflow: "visible" }}
          >
            <MapContent nodes={content} />
            {highlight}
          </svg>
        </div>
      </div>

      {selectedElementId && selectedMembers && selectedMembers.length > 0 ? (
        // docs/PROJECT_SPEC.md §5: "Click a populated berth to open a train/run popup".
        <RunPopup
          key={selection?.opened}
          elementId={selectedElementId}
          displayName={
            selectedElement?.type === "berth" ? selectedElement.displayName : selectedElementId
          }
          tdArea={selectedMembers[0]!.tdArea}
          berth={selectedMembers[0]!.berth}
          members={selectedMembers}
          atIso={atIso}
          lost={selection?.lost ?? null}
          nearbyTiplocs={nearbyTiplocs}
          platformTiploc={platformTiploc}
          berthPlatform={atPlatform?.platform ?? null}
          delayColours={delayColours}
          onClose={() => setSelection(null)}
        />
      ) : null}
    </div>
  );
}
