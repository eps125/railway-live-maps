import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAP_STYLE, type CompiledMapBundle, mapColour } from "@railway/map-schema";
import {
  MapRenderer,
  boundaryLinkUrl,
  elementCenterPoint,
  viewBoxAfterPinch,
  viewBoxToView,
  viewToViewBox,
  clampScale,
  wheelZoomFactor,
  zoomAroundPoint,
  readUrlView,
  writeUrlView,
  MIN_ZOOM_WIDTH,
  WORLD_MARGIN,
  ZOOM_SETTLE_MS,
} from "./MapRenderer.js";
import { syntheticBundle } from "../bench/syntheticMap.js";
import { PermissionsProvider } from "../auth/permissions.js";

/** 2026-10-30: the popup names berths only with `popup.berth_codes`. */
function WithBerthCodes({ children }: { children: React.ReactNode }) {
  return (
    <PermissionsProvider permissions={new Set(["popup.berth_codes"])}>
      {children}
    </PermissionsProvider>
  );
}

// jsdom has no PointerEvent, so fireEvent.pointer* would build events with no clientX/clientY.
if (typeof window.PointerEvent === "undefined") {
  class TestPointerEvent extends MouseEvent {
    pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
    }
  }
  (window as unknown as { PointerEvent: typeof TestPointerEvent }).PointerEvent = TestPointerEvent;
}

function jsonResponse(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as unknown as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
  // MapRenderer persists the pan/zoom view per map to localStorage — clear it so tests don't
  // start from a view a previous test saved.
  try {
    window.localStorage.clear();
  } catch {
    /* ignore */
  }
});

function bundle(overrides: Partial<CompiledMapBundle> = {}): CompiledMapBundle {
  return {
    schemaVersion: 1,
    mapId: "lancaster",
    mapName: "Lancaster",
    canvas: { width: 200, height: 200, gridSize: 10 },
    timezone: "Europe/London",
    layers: [
      { id: "layer-visible", name: "Visible", order: 0, visible: true, locked: false },
      { id: "layer-hidden", name: "Hidden", order: 1, visible: false, locked: false },
    ],
    elementsById: {},
    berthBindingIndex: {},
    berthBindingOrder: {},
    sBitBindingIndex: {},
    placeBindingIndex: [],
    boundingBox: { minX: 0, minY: 0, maxX: 100, maxY: 100 },
    topologyAdjacency: {},
    continuationLinks: [],
    ...overrides,
  };
}

describe("MapRenderer", () => {
  it("does not render elements on a layer marked not visible, matching the editor canvas", () => {
    const doc = bundle({
      elementsById: {
        "label-shown": {
          id: "label-shown",
          layerId: "layer-visible",
          zIndex: 0,
          type: "label",
          x: 10,
          y: 10,
          text: "Shown Label",
          align: "left",
          fontSize: 12,
        },
        "label-hidden": {
          id: "label-hidden",
          layerId: "layer-hidden",
          zIndex: 0,
          type: "label",
          x: 20,
          y: 20,
          text: "Hidden Label",
          align: "left",
          fontSize: 12,
        },
      },
    });

    render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);

    expect(screen.getByText("Shown Label")).toBeInTheDocument();
    expect(screen.queryByText("Hidden Label")).not.toBeInTheDocument();
  });

  it("paints elements in sortElementsForPaint order, not elementsById's own key order", () => {
    // Deliberately inserted with the higher zIndex element first in elementsById, so a bug that
    // trusted Object.values()'s key-insertion order instead of explicitly sorting would paint
    // this in the wrong order.
    const doc = bundle({
      elementsById: {
        "label-front": {
          id: "label-front",
          layerId: "layer-visible",
          zIndex: 10,
          type: "label",
          x: 10,
          y: 10,
          text: "Front",
          align: "left",
          fontSize: 12,
        },
        "label-back": {
          id: "label-back",
          layerId: "layer-visible",
          zIndex: 0,
          type: "label",
          x: 20,
          y: 20,
          text: "Back",
          align: "left",
          fontSize: 12,
        },
      },
    });

    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    const texts = Array.from(container.querySelectorAll("text")).map((el) => el.textContent);
    expect(texts).toEqual(["Back", "Front"]);
  });

  it("opens the run popup when clicking a populated, bound berth (docs/PROJECT_SPEC.md §5)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          jsonResponse({
            tdArea: "PX",
            berth: "0512",
            description: "2A16",
            headcode: "2A16",
            occupancyEnteredAt: null,
            matchStatus: "unmatched",
            matchBasis: null,
            positionScoped: false,
            note: "No candidate schedule found for this headcode today, mirrored from openrail-eps (garner).",
            effective: null,
            candidateSchedules: [],
            unitAllocation: [],
          }),
        ),
      ),
    );

    const doc = bundle({
      elementsById: {
        "berth-1": {
          id: "berth-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "berth",
          x: 10,
          y: 10,
          width: 40,
          height: 20,
          textAlign: "center",
          fontSize: 12,
          displayName: "Berth 1",
        },
      },
      berthBindingIndex: { "PX|0512": "berth-1" },
    });

    render(
      <MapRenderer
        bundle={doc}
        berths={{ "berth-1": { description: "2A16", enteredAt: null } }}
        signals={{}}
      />,
    );

    fireEvent.click(screen.getByText("2A16"));

    expect(
      await screen.findByText("No garner schedule matches headcode 2A16 today."),
    ).toBeInTheDocument();
  });

  it("opens the run popup with every combined-berth member's detail (Milestone 50)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url.includes("/A001/")) {
          return Promise.resolve(
            jsonResponse({
              tdArea: "PX",
              berth: "A001",
              description: "1A11",
              headcode: "1A11",
              occupancyEnteredAt: null,
              matchStatus: "unmatched",
              matchBasis: null,
              positionScoped: false,
              note: "No candidate schedule found for this headcode today, mirrored from openrail-eps (garner).",
              effective: null,
              candidateSchedules: [],
              unitAllocation: [],
            }),
          );
        }
        if (url.includes("/B001/")) {
          return Promise.resolve(
            jsonResponse({
              tdArea: "PX",
              berth: "B001",
              description: "1B22",
              headcode: "1B22",
              occupancyEnteredAt: null,
              matchStatus: "unmatched",
              matchBasis: null,
              positionScoped: false,
              note: "No candidate schedule found for this headcode today, mirrored from openrail-eps (garner).",
              effective: null,
              candidateSchedules: [],
              unitAllocation: [],
            }),
          );
        }
        throw new Error(`unexpected fetch: ${url}`);
      }),
    );

    const doc = bundle({
      elementsById: {
        "berth-combined": {
          id: "berth-combined",
          layerId: "layer-visible",
          zIndex: 0,
          type: "berth",
          x: 10,
          y: 10,
          width: 40,
          height: 20,
          textAlign: "center",
          fontSize: 12,
          displayName: "Combined",
        },
      },
      berthBindingIndex: { "PX|A001": "berth-combined", "PX|B001": "berth-combined" },
      berthBindingOrder: { "PX|A001": 1, "PX|B001": 2 },
    });

    render(
      <MapRenderer
        bundle={doc}
        berths={{ "berth-combined": { description: "1A11 1B22", enteredAt: null } }}
        signals={{}}
      />,
      { wrapper: WithBerthCodes },
    );

    fireEvent.click(screen.getByText("1A11 1B22"));

    expect(await screen.findByText("PX A001")).toBeInTheDocument();
    expect(await screen.findByText("PX B001")).toBeInTheDocument();
  });

  it("closes the popup via its close button", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          jsonResponse({
            tdArea: "PX",
            berth: "0512",
            description: "2A16",
            headcode: "2A16",
            occupancyEnteredAt: null,
            matchStatus: "unmatched",
            matchBasis: null,
            positionScoped: false,
            note: "No candidate schedule found for this headcode today, mirrored from openrail-eps (garner).",
            effective: null,
            candidateSchedules: [],
            unitAllocation: [],
          }),
        ),
      ),
    );

    const doc = bundle({
      elementsById: {
        "berth-1": {
          id: "berth-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "berth",
          x: 10,
          y: 10,
          width: 40,
          height: 20,
          textAlign: "center",
          fontSize: 12,
          displayName: "Berth 1",
        },
      },
      berthBindingIndex: { "PX|0512": "berth-1" },
    });

    const { container } = render(
      <MapRenderer
        bundle={doc}
        berths={{ "berth-1": { description: "2A16", enteredAt: null } }}
        signals={{}}
      />,
    );

    fireEvent.click(screen.getByText("2A16"));
    await screen.findByText("No garner schedule matches headcode 2A16 today.");
    expect(container.querySelector(".map-inspector--run")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(container.querySelector(".map-inspector--run")).not.toBeInTheDocument();
  });

  it("keeps the popup open and moves it with the train when it steps (sticky, 2026-10-30)", async () => {
    const fetchMock = vi.fn((url: string) => {
      const berth = /berths\/(\w+)\//.exec(url)![1];
      return Promise.resolve(
        jsonResponse({
          tdArea: "PX",
          berth,
          description: "2A16",
          headcode: "2A16",
          occupancyEnteredAt: null,
          matchStatus: "unmatched",
          effective: null,
          unitAllocation: [],
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    const berthEl = (id: string, x: number, displayName: string) => ({
      id,
      layerId: "layer-visible",
      zIndex: 0,
      type: "berth" as const,
      x,
      y: 10,
      width: 40,
      height: 20,
      textAlign: "center" as const,
      fontSize: 12,
      displayName,
    });
    const doc = bundle({
      elementsById: {
        "berth-1": berthEl("berth-1", 10, "Berth 1"),
        "berth-2": berthEl("berth-2", 60, "Berth 2"),
      },
      berthBindingIndex: { "PX|0512": "berth-1", "PX|0514": "berth-2" },
    });

    const { container, rerender } = render(
      <MapRenderer
        bundle={doc}
        berths={{ "berth-1": { description: "2A16", enteredAt: null } }}
        signals={{}}
      />,
      { wrapper: WithBerthCodes },
    );
    fireEvent.click(screen.getByText("2A16"));
    expect(await screen.findByText(/PX 0512/)).toBeInTheDocument();

    rerender(
      <MapRenderer
        bundle={doc}
        berths={{
          "berth-1": { description: null, enteredAt: null },
          "berth-2": { description: "2A16", enteredAt: null },
        }}
        signals={{}}
      />,
    );

    expect(await screen.findByText(/PX 0514/)).toBeInTheDocument();
    expect(container.querySelector(".map-inspector--run")).toBeInTheDocument();
  });

  it("centerElementId centres the initial view on that element's (x, y), overriding the default view (Milestone 31)", () => {
    const doc = bundle({
      boundingBox: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      elementsById: {
        "station-1": {
          id: "station-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "station",
          x: 900,
          y: 900,
          name: "Somewhere Else",
          fontSize: 16,
        },
      },
    });
    const { container } = render(
      <MapRenderer bundle={doc} berths={{}} signals={{}} centerElementId="station-1" />,
    );
    const svg = container.querySelector("svg")!;
    const [x, y, width, height] = svg
      .closest(".map-frame__scroll")!
      .getAttribute("data-view")!
      .split(" ")
      .map(Number);
    // Centred means the element's point sits in the middle of the viewBox, not at the
    // bounding-box centre (500, 500) the default view would have used instead.
    expect(x! + width! / 2).toBeCloseTo(900);
    expect(y! + height! / 2).toBeCloseTo(900);
  });

  it("ignores an unresolvable centerElementId (unknown id, or a points-based track/platform) and falls back to the default view", () => {
    const doc = bundle({ boundingBox: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 } });
    const { container } = render(
      <MapRenderer bundle={doc} berths={{}} signals={{}} centerElementId="does-not-exist" />,
    );
    const svg = container.querySelector("svg")!;
    const [x, y, width, height] = svg
      .closest(".map-frame__scroll")!
      .getAttribute("data-view")!
      .split(" ")
      .map(Number);
    expect(x! + width! / 2).toBeCloseTo(500);
    expect(y! + height! / 2).toBeCloseTo(500);
  });

  it("centres the default view on bundle.homePoint when set, instead of the bounding-box centre (2026-09-16)", () => {
    const doc = bundle({
      boundingBox: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      homePoint: { x: 250, y: 300 },
    });
    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    const svg = container.querySelector("svg")!;
    const [x, y, width, height] = svg
      .closest(".map-frame__scroll")!
      .getAttribute("data-view")!
      .split(" ")
      .map(Number);
    expect(x! + width! / 2).toBeCloseTo(250);
    expect(y! + height! / 2).toBeCloseTo(300);
  });

  it("an explicit centerElementId still takes priority over bundle.homePoint", () => {
    const doc = bundle({
      boundingBox: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      homePoint: { x: 250, y: 300 },
      elementsById: {
        "station-1": {
          id: "station-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "station",
          x: 900,
          y: 900,
          name: "Somewhere Else",
          fontSize: 16,
        },
      },
    });
    const { container } = render(
      <MapRenderer bundle={doc} berths={{}} signals={{}} centerElementId="station-1" />,
    );
    const svg = container.querySelector("svg")!;
    const [x, y, width, height] = svg
      .closest(".map-frame__scroll")!
      .getAttribute("data-view")!
      .split(" ")
      .map(Number);
    expect(x! + width! / 2).toBeCloseTo(900);
    expect(y! + height! / 2).toBeCloseTo(900);
  });

  it("a single-finger touch still pans (proves pointer-based interaction is wired up)", () => {
    const doc = bundle();
    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    const svg = container.querySelector("svg")!;
    const initialViewBox = svg.closest(".map-frame__scroll")!.getAttribute("data-view")!;
    const initialWidth = Number(initialViewBox.split(" ")[2]);

    fireEvent.pointerDown(svg, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(svg, { pointerId: 1, clientX: 60, clientY: 100 });

    const newViewBox = svg.closest(".map-frame__scroll")!.getAttribute("data-view")!;
    const newWidth = Number(newViewBox.split(" ")[2]);
    // Panning moves x/y, never changes width/height.
    expect(newWidth).toBe(initialWidth);
    expect(newViewBox).not.toBe(initialViewBox);
  });

  it("centres a berth vertically on its bound track (ADR 0004 D1)", () => {
    const doc = bundle({
      elementsById: {
        trk: {
          id: "trk",
          layerId: "layer-visible",
          zIndex: 0,
          type: "trackPath",
          points: [
            { x: 0, y: 100 },
            { x: 200, y: 100 },
          ],
        },
        "berth-1": {
          id: "berth-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "berth",
          x: 40,
          y: 10,
          width: 40,
          height: 20,
          textAlign: "center",
          fontSize: 12,
          displayName: "Berth 1",
          trackElementId: "trk",
        },
      },
    });

    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    const rect = container.querySelector("rect")!;
    // track y 100, berth height 20 -> top at 90 so the box straddles the rail
    expect(rect.getAttribute("y")).toBe("90");
  });

  it("renders a legacy 2-point platform as an orange bar and ignores its .number (ADR 0005 rev.)", () => {
    const doc = bundle({
      elementsById: {
        "plat-1": {
          id: "plat-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "platform",
          points: [
            { x: 0, y: 50 },
            { x: 120, y: 50 },
          ],
          number: "2",
        },
      },
    });

    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    const bar = container.querySelector("rect")!;
    expect(bar.getAttribute("fill")).toBe("var(--map-platform-fill, #ffa500)");
    // number is no longer auto-rendered — only standalone platformNumber elements draw one
    expect(screen.queryByText("2")).not.toBeInTheDocument();
  });

  it("renders a 3+ point platform as a filled polygon (ADR 0005 rev.)", () => {
    const doc = bundle({
      elementsById: {
        "plat-2": {
          id: "plat-2",
          layerId: "layer-visible",
          zIndex: 0,
          type: "platform",
          points: [
            { x: 0, y: 40 },
            { x: 120, y: 40 },
            { x: 120, y: 60 },
            { x: 0, y: 52 },
          ],
        },
      },
    });

    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    const poly = container.querySelector("polygon")!;
    expect(poly).not.toBeNull();
    expect(poly.getAttribute("fill")).toBe("var(--map-platform-fill, #ffa500)");
    expect(poly.getAttribute("points")).toBe("0,40 120,40 120,60 0,52");
  });

  it("renders a station name with its CRS (ADR 0004 D6)", () => {
    const doc = bundle({
      elementsById: {
        "stn-1": {
          id: "stn-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "station",
          x: 100,
          y: 20,
          name: "Lancaster",
          crs: "LAN",
          fontSize: 16,
        },
      },
    });

    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    expect(container.querySelector("text")?.textContent).toBe("Lancaster [LAN]");
  });

  it("stacks a multi-line station name and puts the CRS on the last line (2026-09-20)", () => {
    const doc = bundle({
      elementsById: {
        "stn-1": {
          id: "stn-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "station",
          x: 100,
          y: 20,
          name: "Lancaster\nCastle Junction",
          crs: "LAN",
          fontSize: 16,
        },
      },
    });

    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    const spans = [...container.querySelectorAll("text tspan")];
    expect(spans.map((span) => span.textContent)).toEqual(["Lancaster", "Castle Junction [LAN]"]);
    // Every line is re-anchored at the element's own x, so the block stays centred.
    expect(spans.every((span) => span.getAttribute("x") === "100")).toBe(true);
    expect(spans[1]?.getAttribute("dy")).toBe("1.2em");
  });

  it("draws a neutral section as the AJ02 board plus its four symbol bars (Milestone 53)", () => {
    const doc = bundle({
      elementsById: {
        "ns-1": {
          id: "ns-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "neutralSection",
          x: 100,
          y: 50,
          size: 20,
          label: "Carnforth NS",
          labelPosition: "below",
          fontSize: 10,
        },
      },
    });

    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    const rects = [...container.querySelectorAll("rect")];
    // One white board centred on the element's x/y, plus the four black bars.
    expect(rects).toHaveLength(5);
    const board = rects[0]!;
    expect(board.getAttribute("x")).toBe("90");
    expect(board.getAttribute("y")).toBe("40");
    expect(board.getAttribute("width")).toBe("20");
    expect(board.getAttribute("height")).toBe("20");
    // The two vertical bars are 70/600 of the board wide and sit either side of its centre.
    expect(rects[1]!.getAttribute("width")).toBeCloseTo(20 * (70 / 600), 6);
    expect(container.querySelector("text")?.textContent).toBe("Carnforth NS");
  });

  it("draws a switched diamond's marks fitted to the crossing, per corner and style (Milestone 63)", () => {
    const tracks = {
      horizontal: {
        id: "horizontal",
        layerId: "layer-visible",
        zIndex: 0,
        type: "trackPath" as const,
        points: [
          { x: 0, y: 50 },
          { x: 200, y: 50 },
        ],
      },
      diagonal: {
        id: "diagonal",
        layerId: "layer-visible",
        zIndex: 0,
        type: "trackPath" as const,
        points: [
          { x: 50, y: 100 },
          { x: 150, y: 0 },
        ],
      },
    };
    const diamond = (corners: Array<"a" | "b">, style: "knuckle" | "ticks", x = 100) =>
      bundle({
        elementsById: {
          ...tracks,
          "sd-1": {
            id: "sd-1",
            layerId: "layer-visible",
            zIndex: 1,
            type: "switchedDiamond",
            x,
            y: 50,
            corners,
            style,
          },
        },
      });

    const knuckles = render(
      <MapRenderer bundle={diamond(["a", "b"], "knuckle")} berths={{}} signals={{}} />,
    );
    const both = knuckles.getByTestId("switched-diamond-sd-1");
    expect(both.querySelectorAll("polygon")).toHaveLength(2);
    expect(both.querySelector("polygon")!.getAttribute("fill")).toBe(
      mapColour("track", MAP_STYLE.track.color),
    );
    knuckles.unmount();

    const ticks = render(<MapRenderer bundle={diamond(["b"], "ticks")} berths={{}} signals={{}} />);
    const oneSide = ticks.getByTestId("switched-diamond-sd-1");
    expect(oneSide.querySelectorAll("polygon")).toHaveLength(0);
    expect(oneSide.querySelectorAll("line")).toHaveLength(2);
    ticks.unmount();

    // Off any crossing: nothing is drawn rather than a mark at a guessed angle.
    const off = render(
      <MapRenderer bundle={diamond(["a"], "knuckle", 20)} berths={{}} signals={{}} />,
    );
    expect(off.queryByTestId("switched-diamond-sd-1")).toBeNull();
    off.unmount();
  });

  it("draws a route only while it is set, as a green line under a dark dash (Milestone 64)", () => {
    const doc = bundle({
      elementsById: {
        "route-1": {
          id: "route-1",
          layerId: "layer-visible",
          zIndex: 2,
          type: "route",
          entrySignalId: "sig-1",
          points: [
            { x: 10, y: 50 },
            { x: 190, y: 50 },
          ],
          trackIds: [],
        },
      },
    });
    const draw = (state?: "blank" | "set" | "unset") =>
      render(
        <MapRenderer
          bundle={doc}
          berths={{}}
          signals={{}}
          routes={state ? { "route-1": { state } } : {}}
        />,
      );

    const set = draw("set");
    const lines = set.getByTestId("route-route-1").querySelectorAll("polyline");
    // A fine edge (light mode only — transparent on dark), the white line, then its dash.
    expect(lines[0]!.getAttribute("stroke")).toBe(mapColour("markOutline", "transparent"));
    expect(lines[1]!.getAttribute("stroke")).toBe(mapColour("routeLine", MAP_STYLE.route.color));
    expect(lines[2]!.getAttribute("stroke-dasharray")).toBe(MAP_STYLE.route.dash.join(" "));
    expect(lines[0]!.getAttribute("points")).toBe("10,50 190,50");
    set.unmount();

    // Unset, unknown (blank) and missing all draw nothing: never a guessed route.
    for (const state of ["unset", "blank", undefined] as const) {
      const view = draw(state);
      expect(view.queryByTestId("route-route-1")).toBeNull();
      view.unmount();
    }
  });

  it("never draws a hidden track, nor a set route along it (flyover, 2026-09-27)", () => {
    const doc = bundle({
      elementsById: {
        under: {
          id: "under",
          layerId: "layer-visible",
          zIndex: 0,
          type: "trackPath",
          points: [
            { x: 80, y: 50 },
            { x: 120, y: 50 },
          ],
          hidden: true,
        },
        "route-1": {
          id: "route-1",
          layerId: "layer-visible",
          zIndex: 2,
          type: "route",
          entrySignalId: "sig-1",
          points: [
            { x: 10, y: 50 },
            { x: 190, y: 50 },
          ],
          trackIds: ["under"],
        },
      },
    });
    const { container, getByTestId } = render(
      <MapRenderer
        bundle={doc}
        berths={{}}
        signals={{}}
        routes={{ "route-1": { state: "set" } }}
      />,
    );
    const routeLines = getByTestId("route-route-1").querySelectorAll("polyline");
    // Two runs (either side of the flyover), each an edge, a line and its dash.
    expect(Array.from(routeLines).map((line) => line.getAttribute("points"))).toEqual([
      "10,50 80,50",
      "10,50 80,50",
      "10,50 80,50",
      "120,50 190,50",
      "120,50 190,50",
      "120,50 190,50",
    ]);
    // Nothing else is drawn: the hidden track itself isn't.
    expect(container.querySelectorAll("polyline")).toHaveLength(6);
  });

  it("draws a detached neutral section label at its offset from the board centre", () => {
    const doc = bundle({
      elementsById: {
        "ns-1": {
          id: "ns-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "neutralSection",
          x: 100,
          y: 50,
          size: 20,
          label: "Carnforth NS",
          labelPosition: "below",
          labelOffset: { x: -35, y: -15 },
          fontSize: 10,
        },
      },
    });

    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    const text = container.querySelector("text");
    expect(text?.textContent).toBe("Carnforth NS");
    expect(text?.getAttribute("x")).toBe("65");
    expect(text?.getAttribute("y")).toBe("35");
    // The board itself is untouched by detaching the label.
    const board = container.querySelectorAll("rect")[0]!;
    expect(board.getAttribute("x")).toBe("90");
    expect(board.getAttribute("y")).toBe("40");
  });

  it("stacks a multi-line neutral section label, one tspan per line (2026-09-29)", () => {
    const doc = bundle({
      elementsById: {
        "ns-1": {
          id: "ns-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "neutralSection",
          x: 100,
          y: 50,
          size: 20,
          label: "Carnforth\nNS",
          labelPosition: "below",
          labelOffset: { x: -35, y: -15 },
          fontSize: 10,
        },
      },
    });

    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    const tspans = container.querySelectorAll("text tspan");
    expect([...tspans].map((t) => t.textContent)).toEqual(["Carnforth", "NS"]);
    expect([...tspans].map((t) => t.getAttribute("x"))).toEqual(["65", "65"]);
    expect([...tspans].map((t) => t.getAttribute("dy"))).toEqual(["0", "1.2em"]);
    expect(container.querySelector("text")?.getAttribute("y")).toBe("35");
  });

  it("renders a neutral section with no label at all when it has none", () => {
    const doc = bundle({
      elementsById: {
        "ns-1": {
          id: "ns-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "neutralSection",
          x: 10,
          y: 10,
          size: 20,
          labelPosition: "below",
          fontSize: 10,
        },
      },
    });

    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    expect(container.querySelector("text")).toBeNull();
    expect(container.querySelectorAll("rect")).toHaveLength(5);
  });

  it("draws the Milestone 55 scenery shapes and labels them (tunnel, viaduct, water)", () => {
    const el = (id: string, type: "tunnel" | "viaduct" | "water", label: string) => ({
      id,
      layerId: "layer-visible",
      zIndex: -1,
      type,
      points: [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
        { x: 40, y: 20 },
      ],
      label,
      labelPosition: "below" as const,
      fontSize: 10,
    });
    const doc = bundle({
      elementsById: {
        "tun-1": el("tun-1", "tunnel", "Morecambe Tunnel"),
        "via-1": el("via-1", "viaduct", "Lune Viaduct"),
        "wat-1": el("wat-1", "water", "River Lune"),
      },
    });

    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    // Tunnel and water are filled polygons; a viaduct is a polyline deck.
    expect(container.querySelectorAll("polygon")).toHaveLength(2);
    expect(container.querySelectorAll("polyline")).toHaveLength(1);
    // A tunnel is dashed, which is what makes it read as a bore rather than a block of colour.
    const tunnel = container.querySelectorAll("polygon")[0]!;
    expect(tunnel.getAttribute("stroke-dasharray")).toBeTruthy();
    expect([...container.querySelectorAll("text")].map((t) => t.textContent)).toEqual([
      "Morecambe Tunnel",
      "Lune Viaduct",
      "River Lune",
    ]);
  });

  it("draws a control boundary as a chain-dot line with its names (Milestone 95)", () => {
    const doc = bundle({
      elementsById: {
        "cb-1": {
          id: "cb-1",
          layerId: "layer-visible",
          zIndex: -1,
          type: "controlBoundary",
          points: [
            { x: 340, y: 40 },
            { x: 340, y: 130 },
            { x: 450, y: 130 },
            { x: 450, y: 210 },
          ],
          leftName: "Winsford SB",
          rightName: "Crewe PSB",
          nameEnds: "start",
          fontSize: 11,
        },
      },
    });

    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    const line = container.querySelector(".control-boundary polyline")!;
    expect(line.getAttribute("points")).toBe("340,40 340,130 450,130 450,210");
    // Dash, gap, dot, gap: the chain-dot of a control-area limit.
    expect(line.getAttribute("stroke-dasharray")).toBe("10 4 2 4");
    const names = [...container.querySelectorAll("text.control-boundary-name")];
    expect(names.map((t) => [t.textContent, t.getAttribute("text-anchor")])).toEqual([
      ["Winsford SB", "end"],
      ["Crewe PSB", "start"],
    ]);
  });

  it("anchors a detached scenery label at its offset from the shape's centre", () => {
    const doc = bundle({
      elementsById: {
        "wat-1": {
          id: "wat-1",
          layerId: "layer-visible",
          zIndex: -1,
          type: "water",
          points: [
            { x: 80, y: 0 },
            { x: 120, y: 0 },
            { x: 120, y: 100 },
            { x: 80, y: 100 },
          ],
          label: "River Lune",
          labelPosition: "below",
          labelOffset: { x: 30, y: -10 },
          fontSize: 10,
        },
      },
    });

    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    const text = container.querySelector("text")!;
    // bounds centre is (100, 50)
    expect(text.getAttribute("x")).toBe("130");
    expect(text.getAttribute("y")).toBe("40");
  });

  it("draws a buffer stop at its track end, mirrored for a line ending on the left", () => {
    const stop = {
      id: "bs-1",
      layerId: "layer-visible",
      zIndex: 1,
      type: "bufferStop" as const,
      x: 300,
      y: 40,
      facing: "right" as const,
    };
    const { container } = render(
      <MapRenderer bundle={bundle({ elementsById: { "bs-1": stop } })} berths={{}} signals={{}} />,
    );
    const g = container.querySelector("g.buffer-stop")!;
    expect(g.getAttribute("transform")).toBe("translate(300 40) scale(-1 1)");
    // Rawie by default: the red frame sloping back.
    expect(g.querySelector("polygon")!.getAttribute("fill")).toBe("#d7263d");
  });

  it("draws a schematic crossing's barriers from its state, blank when it has none (ADR 0014)", () => {
    // Milestone 59: realistic is the default; the schematic lines are the opt-out.
    const crossing = {
      id: "lx-1",
      layerId: "layer-visible",
      zIndex: 0,
      type: "levelCrossing" as const,
      x: 100,
      y: 50,
      orientation: 0,
      roadLength: 34,
      roadWidth: 16,
      labelPosition: "below" as const,
      fontSize: 10,
      schematicBarriers: true,
    };
    const doc = bundle({ elementsById: { "lx-1": crossing } });

    // Two road edges + two barrier arms, always.
    const blank = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    expect(blank.container.querySelectorAll("line")).toHaveLength(4);
    const blankBarrier = blank.container.querySelectorAll("line")[2]!;
    expect(blankBarrier.getAttribute("stroke")).toBe(MAP_STYLE.levelCrossing.stateColors.blank);
    blank.unmount();

    const down = render(
      <MapRenderer
        bundle={doc}
        berths={{}}
        signals={{}}
        crossings={{ "lx-1": { state: "down" } }}
      />,
    );
    const downBarrier = down.container.querySelectorAll("line")[2]!;
    expect(downBarrier.getAttribute("stroke")).toBe(MAP_STYLE.levelCrossing.stateColors.down);
    // Down: the arm lies across the road, i.e. along the railway (a horizontal bar here).
    expect(downBarrier.getAttribute("y1")).toBe(downBarrier.getAttribute("y2"));
    down.unmount();

    const up = render(
      <MapRenderer bundle={doc} berths={{}} signals={{}} crossings={{ "lx-1": { state: "up" } }} />,
    );
    const upBarrier = up.container.querySelectorAll("line")[2]!;
    expect(upBarrier.getAttribute("stroke")).toBe(MAP_STYLE.levelCrossing.stateColors.up);
    // Up: swung back alongside the railway, so it is no longer a horizontal bar.
    expect(upBarrier.getAttribute("y1")).not.toBe(upBarrier.getAttribute("y2"));
  });

  describe("realistic crossing barriers (Milestones 58/59)", () => {
    const crossing = {
      id: "lx-1",
      layerId: "layer-visible",
      zIndex: 0,
      type: "levelCrossing" as const,
      x: 100,
      y: 50,
      orientation: 0,
      roadLength: 34,
      roadWidth: 16,
      labelPosition: "below" as const,
      fontSize: 10,
    };
    const look = MAP_STYLE.levelCrossing.realistic;
    const doc = bundle({ elementsById: { "lx-1": crossing } });
    const drawn = (state?: "up" | "down" | "blank") =>
      render(
        <MapRenderer
          bundle={doc}
          berths={{}}
          signals={{}}
          {...(state ? { crossings: { "lx-1": { state } } } : {})}
        />,
      ).container;
    const arms = (container: HTMLElement) =>
      [...container.querySelectorAll("line")].filter(
        (l) => l.getAttribute("stroke") === look.armWhite,
      );

    it("is the default: asphalt, a centreline and banded arms with a picket skirt", () => {
      const container = drawn();
      const surfaces = container.querySelectorAll("polygon");
      expect(surfaces).toHaveLength(2);
      for (const surface of surfaces) expect(surface.getAttribute("fill")).toBe(look.surfaceColor);

      const lines = [...container.querySelectorAll("line")];
      const stroke = (colour: string) => lines.filter((l) => l.getAttribute("stroke") === colour);
      const centreline = stroke(look.centrelineColor);
      expect(centreline).toHaveLength(2);
      for (const line of centreline) expect(line.getAttribute("stroke-dasharray")).toBeTruthy();
      expect(stroke(look.armWhite)).toHaveLength(2);
      const bands = stroke(look.armRed);
      expect(bands).toHaveLength(2);
      for (const band of bands) expect(band.getAttribute("stroke-dasharray")).toBeTruthy();
      expect(stroke(look.skirtColor).length).toBeGreaterThan(4);
      // Position is shown by pose, never by the schematic state colours.
      for (const colour of Object.values(MAP_STYLE.levelCrossing.stateColors)) {
        expect(stroke(colour)).toHaveLength(0);
      }
    });

    it("raises the arms when the crossing is up", () => {
      for (const arm of arms(drawn("up"))) {
        expect(arm.getAttribute("x1")).toBe(arm.getAttribute("x2"));
      }
    });

    it("lowers the arms when down, and when the state is unknown or the crossing unbound", () => {
      // Owner decision 2026-09-21: an unknown crossing is drawn lowered, in full colour.
      for (const state of ["down", "blank", undefined] as const) {
        for (const arm of arms(drawn(state))) {
          expect(arm.getAttribute("y1")).toBe(arm.getAttribute("y2"));
        }
      }
    });

    it("draws the plain schematic lines when the crossing opts out", () => {
      const schematic = bundle({
        elementsById: { "lx-1": { ...crossing, schematicBarriers: true } },
      });
      const { container } = render(<MapRenderer bundle={schematic} berths={{}} signals={{}} />);
      expect(container.querySelectorAll("polygon")).toHaveLength(0);
      expect(container.querySelectorAll("line")).toHaveLength(4);
    });
  });

  it("renders an unknown schematic crossing as blank rather than assuming the barriers are up", () => {
    // ADR 0014 decision 1: blank means "no information". A crossing absent from `crossings`
    // must never be drawn as up.
    const doc = bundle({
      elementsById: {
        "lx-1": {
          id: "lx-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "levelCrossing",
          x: 100,
          y: 50,
          orientation: 0,
          roadLength: 34,
          roadWidth: 16,
          labelPosition: "below",
          fontSize: 10,
          schematicBarriers: true,
        },
      },
    });
    const { container } = render(
      <MapRenderer bundle={doc} berths={{}} signals={{}} crossings={{ other: { state: "up" } }} />,
    );
    const barrier = container.querySelectorAll("line")[2]!;
    expect(barrier.getAttribute("stroke")).toBe(MAP_STYLE.levelCrossing.stateColors.blank);
  });

  it("hides vacant berths when showEmptyBerths is false but keeps occupied ones (ADR 0004 D5)", () => {
    const berthEl = (id: string, x: number) => ({
      id,
      layerId: "layer-visible",
      zIndex: 0,
      type: "berth" as const,
      x,
      y: 10,
      width: 40,
      height: 20,
      textAlign: "center" as const,
      fontSize: 12,
      displayName: id,
    });
    const doc = bundle({
      elementsById: {
        "berth-empty": berthEl("berth-empty", 0),
        "berth-full": berthEl("berth-full", 80),
      },
    });

    const { container } = render(
      <MapRenderer
        bundle={doc}
        berths={{ "berth-full": { description: "1A01", enteredAt: null } }}
        signals={{}}
        showEmptyBerths={false}
      />,
    );

    expect(container.querySelectorAll("rect")).toHaveLength(1);
    expect(screen.getByText("1A01")).toBeInTheDocument();
  });

  it("renders a standalone platformNumber element (ADR 0005 E3)", () => {
    const doc = bundle({
      elementsById: {
        "pn-1": {
          id: "pn-1",
          layerId: "layer-visible",
          zIndex: 1,
          type: "platformNumber",
          x: 50,
          y: 30,
          text: "4",
          fontSize: 10,
        },
      },
    });
    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    expect(screen.getByText("4")).toBeInTheDocument();
    // 2026-09-30: a 10-unit square by default, centred on x/y, with no arrow.
    const box = container.querySelector("rect")!;
    expect([box.getAttribute("x"), box.getAttribute("width")]).toEqual(["45", "10"]);
    expect(container.querySelector("polygon")).toBeNull();
  });

  it("draws a large platform number with an up arrow above its text (2026-09-30)", () => {
    const doc = bundle({
      elementsById: {
        "pn-1": {
          id: "pn-1",
          layerId: "layer-visible",
          zIndex: 1,
          type: "platformNumber",
          x: 50,
          y: 30,
          text: "1A",
          fontSize: 10,
          size: "large",
          arrow: "up",
        },
      },
    });
    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    expect(container.querySelector("rect")!.getAttribute("width")).toBe("16");
    const arrow = container.querySelector("polygon")!;
    const tipY = Number(arrow.getAttribute("points")!.split(" ")[0]!.split(",")[1]);
    const textY = Number(screen.getByText("1A").getAttribute("y"));
    expect(tipY).toBeLessThan(textY);
  });

  it("draws a stem for an offset-mode signal, none for inline (ADR 0005 E4)", () => {
    const mk = (id: string, renderMode?: "inline" | "offset") => ({
      id,
      layerId: "layer-visible",
      zIndex: 0,
      type: "signal" as const,
      x: 20,
      y: 20,
      orientation: 0,
      symbolStyle: "signal-blank" as const,
      ...(renderMode ? { renderMode } : {}),
    });

    const inline = render(
      <MapRenderer bundle={bundle({ elementsById: { s: mk("s") } })} berths={{}} signals={{}} />,
    );
    expect(inline.container.querySelector("line")).toBeNull();

    const offset = render(
      <MapRenderer
        bundle={bundle({ elementsById: { s: mk("s", "offset") } })}
        berths={{}}
        signals={{}}
      />,
    );
    expect(offset.container.querySelector("line")).not.toBeNull();
  });

  describe("signal posts, types and numbers (ADR 0017)", () => {
    const mk = (id: string, extra: Record<string, unknown> = {}) => ({
      id,
      layerId: "layer-visible",
      zIndex: 0,
      type: "signal" as const,
      x: 20,
      y: 20,
      orientation: 0,
      symbolStyle: "signal-blank" as const,
      label: "CE0451",
      ...extra,
    });
    const renderSignal = (
      element: ReturnType<typeof mk>,
      state: "blank" | "on" | "off",
      showSignalNumbers = false,
    ) =>
      render(
        <MapRenderer
          bundle={bundle({ elementsById: { [element.id]: element } as never })}
          berths={{}}
          signals={{ [element.id]: { state } } as never}
          showSignalNumbers={showSignalNumbers}
        />,
      ).container;

    it("draws a lit TRTS dot beside its signal, and nothing when unlit (Milestone 92)", () => {
      const element = mk("s", { appliesTo: "left", side: "below" });
      const draw = (state: "blank" | "lit" | "unlit") =>
        render(
          <MapRenderer
            bundle={bundle({ elementsById: { s: element } as never })}
            berths={{}}
            signals={{ s: { state: "on" } }}
            trts={{ s: { state } }}
          />,
        ).container;
      const lit = draw("lit").querySelector("[data-testid=trts-s]")!;
      expect(lit.getAttribute("class")).toBe("trts-lit");
      expect([lit.getAttribute("cx"), lit.getAttribute("cy")]).toEqual(["25.625", "28.5"]);
      expect(draw("unlit").querySelector("[data-testid=trts-s]")).toBeNull();
      expect(draw("blank").querySelector("[data-testid=trts-s]")).toBeNull();
    });

    it("draws a signal with a direction on an L-shaped post, touching track and head", () => {
      const c = renderSignal(mk("s", { appliesTo: "right" }), "on");
      const post = c.querySelector("polyline:not(.signal-cutout)")!;
      expect(post.getAttribute("points")).toBe("0,-1.5 0,-8.5 3,-8.5");
      const head = c.querySelector("circle:not(.signal-cutout)")!;
      expect(head).toMatchObject({});
      expect(head.getAttribute("cx")).toBe("8");
      expect(head.getAttribute("cy")).toBe("-8.5");
      expect(head.getAttribute("fill")).toBe("#f85149");
      expect(post.closest("g")!.getAttribute("transform")).toBe("translate(20 20)");
    });

    it("draws a subsidiary as a quarter-circle, white when off; a distant yellow when on", () => {
      const sub = renderSignal(mk("s", { appliesTo: "left", signalType: "subsidiary" }), "off");
      const quadrant = sub.querySelector("path:not(.signal-cutout)")!;
      expect(quadrant.getAttribute("d")).toBe("M -3 3.5 L -3 13.5 A 10 10 0 0 1 -13 3.5 Z");
      expect(quadrant.getAttribute("fill")).toBe("#e6edf3");
      expect(sub.querySelector("circle")).toBeNull();

      const distant = renderSignal(mk("d", { appliesTo: "right", signalType: "distant" }), "on");
      expect(distant.querySelector("circle:not(.signal-cutout)")!.getAttribute("fill")).toBe(
        "#e3b341",
      );
    });

    it("cuts a thin background-coloured gap round the post and head, beneath them", () => {
      const c = renderSignal(mk("s", { appliesTo: "right" }), "on");
      const [cutPost, cutHead] = [
        c.querySelector("polyline.signal-cutout")!,
        c.querySelector("circle.signal-cutout")!,
      ];
      expect(cutPost.getAttribute("stroke")).toBe(mapColour("signalCutout", "#0d1117"));
      expect(cutPost.getAttribute("stroke-width")).toBe("3.5");
      expect(cutPost.getAttribute("points")).toBe("0,-1.5 0,-8.5 3,-8.5");
      expect(cutHead.getAttribute("stroke-width")).toBe("1.5");
      // Drawn before (under) the real post.
      const nodes = Array.from(c.querySelectorAll("polyline"));
      expect(nodes.indexOf(cutPost as SVGPolylineElement)).toBe(0);
    });

    it("draws a stop board with no post, turned so its disc leads, always red", () => {
      const c = renderSignal(mk("s", { appliesTo: "left", signalType: "stopBoard" }), "off");
      expect(c.querySelector("polyline")).toBeNull();
      const board = c.querySelector('g[transform^="translate(-6.5 7.25)"]')!;
      expect(board.getAttribute("transform")).toBe("translate(-6.5 7.25) rotate(-90)");
      expect(board.querySelector("circle")!.getAttribute("fill")).toBe("#d7263d");
      expect(board.querySelector("text")!.textContent).toBe("Stop");
    });

    it("keeps the old drawing for a signal without a direction", () => {
      const c = renderSignal(mk("s"), "off");
      expect(c.querySelector("polyline")).toBeNull();
      expect(c.querySelector("circle")!.getAttribute("cx")).toBe("20");
    });

    it("draws numbers only when asked (admins), at the default place or the dragged one", () => {
      expect(renderSignal(mk("s", { appliesTo: "right" }), "on").textContent).not.toContain(
        "CE0451",
      );
      const shown = renderSignal(mk("s", { appliesTo: "right" }), "on", true);
      const number = shown.querySelector("text.signal-number")!;
      expect(number.textContent).toBe("CE0451");
      expect([number.getAttribute("x"), number.getAttribute("y")]).toEqual(["-1", "-15"]);
      expect(number.getAttribute("text-anchor")).toBe("end");

      const moved = renderSignal(
        mk("s", { appliesTo: "right", labelOffset: { x: 12, y: -24 } }),
        "on",
        true,
      ).querySelector("text.signal-number")!;
      expect([moved.getAttribute("x"), moved.getAttribute("y")]).toEqual(["12", "-24"]);

      // Old-style signals' labels are admin-only too.
      expect(renderSignal(mk("s"), "on").textContent).not.toContain("CE0451");
      expect(renderSignal(mk("s"), "on", true).textContent).toContain("CE0451");
    });

    it("hides numbers when zoomed out too far to read them, and shows them zoomed in", async () => {
      const element = mk("s", { appliesTo: "right" });
      const { container } = render(
        <MapRenderer
          bundle={bundle({
            boundingBox: { minX: 0, minY: 0, maxX: 20000, maxY: 800 },
            elementsById: { s: element } as never,
          })}
          berths={{}}
          signals={{ s: { state: "on" } } as never}
          showSignalNumbers
        />,
      );
      const svg = container.querySelector("svg")!;
      // The default view is 1.4 map units per pixel: a 6-unit number would be ~4 px.
      expect(svg.getAttribute("class")).toBe("map--signal-numbers-hidden");
      const scroller = container.querySelector(".map-frame__scroll")!;
      for (let i = 0; i < 4; i++) fireEvent.wheel(scroller, { deltaY: -100 });
      await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
      // Milestone 94: decided once the zoom is drawn at its real size.
      await act(() => new Promise<void>((resolve) => setTimeout(resolve, ZOOM_SETTLE_MS + 50)));
      expect(svg.getAttribute("class")).toBeNull();
    });
  });

  it("colours an occupied berth by its delay band — green when on time — and leaves the rest blue (Milestone 82)", () => {
    const berthEl = (id: string, x: number) => ({
      id,
      layerId: "layer-visible",
      zIndex: 0,
      type: "berth" as const,
      x,
      y: 10,
      width: 40,
      height: 20,
      textAlign: "center" as const,
      fontSize: 12,
      displayName: id,
    });
    const doc = bundle({
      elementsById: {
        "b-minor": berthEl("b-minor", 0),
        "b-severe": berthEl("b-severe", 50),
        "b-none": berthEl("b-none", 100),
        "b-empty": berthEl("b-empty", 150),
        "b-green": berthEl("b-green", 200),
      },
    });

    const { container } = render(
      <MapRenderer
        bundle={doc}
        berths={{
          "b-minor": { description: "1A01", enteredAt: null },
          "b-severe": { description: "1A02", enteredAt: null },
          "b-none": { description: "1A03", enteredAt: null },
          "b-empty": { description: null, enteredAt: null },
          "b-green": { description: "1A04", enteredAt: null },
        }}
        signals={{}}
        // A band for an empty berth is ignored: there is no train to colour.
        delayBands={{
          "b-minor": "minor",
          "b-severe": "severe",
          "b-empty": "moderate",
          "b-green": "on_time",
        }}
      />,
    );

    // ADR 0023: a band's colour is a CSS custom property the map's container sets from the
    // admin's configuration (`delayBandCssVars`); "no information" keeps the normal blue unless
    // the container gives it a colour.
    const fills = [...container.querySelectorAll("rect")].map((r) => r.getAttribute("fill"));
    const blue = mapColour("berthFill", "#3d7fc4");
    expect(fills).toEqual([
      `var(--map-delay-minor-fill, ${blue})`,
      `var(--map-delay-severe-fill, ${blue})`,
      `var(--map-delay-noinfo-fill, ${blue})`,
      mapColour("berthEmptyFill", "#161d27"),
      `var(--map-delay-on_time-fill, ${blue})`,
    ]);
  });

  it("renders a berth blank when its inhibiting berth shows the identical description (TD-area fringe pair)", () => {
    const berthEl = (id: string, x: number, inhibitedBy?: string) => ({
      id,
      layerId: "layer-visible",
      zIndex: 0,
      type: "berth" as const,
      x,
      y: 10,
      width: 40,
      height: 20,
      textAlign: "center" as const,
      fontSize: 12,
      displayName: id,
      ...(inhibitedBy ? { inhibitedBy } : {}),
    });
    const doc = bundle({
      elementsById: {
        "berth-px": berthEl("berth-px", 0, "berth-cl"),
        "berth-cl": berthEl("berth-cl", 80),
      },
    });

    const { container, rerender } = render(
      <MapRenderer
        bundle={doc}
        berths={{
          "berth-px": { description: "1S56", enteredAt: null },
          "berth-cl": { description: "1S56", enteredAt: null },
        }}
        signals={{}}
      />,
    );

    // Both berths carry the same real headcode, but berth-px is inhibited by berth-cl, so it
    // renders as if vacant — only one "1S56" text node, and berth-px's rect is the vacant fill.
    expect(screen.getAllByText("1S56")).toHaveLength(1);
    const rects = container.querySelectorAll("rect");
    expect(rects[0]!.getAttribute("fill")).toBe(mapColour("berthEmptyFill", "#161d27")); // vacant
    expect(rects[1]!.getAttribute("fill")).toBe(
      `var(--map-delay-noinfo-fill, ${mapColour("berthFill", "#3d7fc4")})`,
    ); // occupied

    // Once the descriptions genuinely differ (the train has moved on from one side), both show
    // their real, distinct state — inhibition only applies to a real match.
    rerender(
      <MapRenderer
        bundle={doc}
        berths={{
          "berth-px": { description: "1S56", enteredAt: null },
          "berth-cl": { description: "2A16", enteredAt: null },
        }}
        signals={{}}
      />,
    );
    expect(screen.getByText("1S56")).toBeInTheDocument();
    expect(screen.getByText("2A16")).toBeInTheDocument();
  });

  it("does nothing when clicking an unbound or empty berth — only occupied berths are clickable", () => {
    const doc = bundle({
      elementsById: {
        "berth-1": {
          id: "berth-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "berth",
          x: 10,
          y: 10,
          width: 40,
          height: 20,
          textAlign: "center",
          fontSize: 12,
          displayName: "Berth 1",
        },
      },
    });

    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    const rect = container.querySelector("rect")!;
    fireEvent.click(rect);

    expect(container.querySelector(".map-inspector")).not.toBeInTheDocument();
  });

  it("clicking a boundary with adjacentMapSlug navigates using adjacentBoundaryName, not its own name (Milestone 32 — sides name a boundary differently)", () => {
    window.history.pushState(null, "", "/map/preston");
    const doc = bundle({
      elementsById: {
        "boundary-1": {
          id: "boundary-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "boundary",
          x: 5,
          y: 5,
          name: "Preston PSB",
          adjacentMapSlug: "carlisle",
          adjacentBoundaryName: "Carlisle PSB",
        },
      },
    });

    render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    fireEvent.click(screen.getByText("Preston PSB"));

    expect(window.location.pathname).toBe("/map/carlisle");
    expect(window.location.search).toBe("?boundary=Carlisle%20PSB");
  });

  it("in playback, a boundary link carries the clock, speed and play state (Milestone 65)", () => {
    window.history.pushState(null, "", "/map/preston");
    const doc = bundle({
      elementsById: {
        "boundary-1": {
          id: "boundary-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "boundary",
          x: 5,
          y: 5,
          name: "Preston PSB",
          adjacentMapSlug: "carlisle",
          adjacentBoundaryName: "Carlisle PSB",
        },
      },
    });
    render(
      <MapRenderer
        bundle={doc}
        berths={{}}
        signals={{}}
        atIso="2026-09-20T10:00:00.000Z"
        playbackLink={{ atIso: "2026-09-20T10:00:00.000Z", speed: 5, playing: true }}
      />,
    );
    fireEvent.click(screen.getByText("Preston PSB"));
    const params = new URLSearchParams(window.location.search);
    expect(window.location.pathname).toBe("/map/carlisle");
    expect(params.get("boundary")).toBe("Carlisle PSB");
    expect(params.get("at")).toBe("2026-09-20T10:00:00.000Z");
    expect(params.get("speed")).toBe("5");
    expect(params.get("play")).toBe("1");
  });

  it("builds a live boundary link with no playback position (Milestone 65)", () => {
    expect(boundaryLinkUrl("carlisle", "Carlisle PSB")).toBe(
      "/map/carlisle?boundary=Carlisle%20PSB",
    );
    expect(
      boundaryLinkUrl("carlisle", "X", {
        atIso: "2026-09-20T10:00:00.000Z",
        speed: 1,
        playing: false,
      }),
    ).toBe("/map/carlisle?boundary=X&at=2026-09-20T10%3A00%3A00.000Z&speed=1");
  });

  it("draws the S-Class highlight round a point element and along a route (Milestone 65)", () => {
    const doc = bundle({
      elementsById: {
        "sig-1": {
          id: "sig-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "signal",
          x: 40,
          y: 50,
          orientation: 0,
          symbolStyle: "signal-blank",
        },
        "route-1": {
          id: "route-1",
          layerId: "layer-visible",
          zIndex: 2,
          type: "route",
          entrySignalId: "sig-1",
          points: [
            { x: 40, y: 50 },
            { x: 150, y: 50 },
          ],
          trackIds: [],
        },
      },
    });
    const { getByTestId } = render(
      <MapRenderer
        bundle={doc}
        berths={{}}
        signals={{}}
        highlightElementIds={["sig-1", "route-1", "missing"]}
      />,
    );
    const layer = getByTestId("map-highlight");
    expect(layer.querySelector("circle")!.getAttribute("cx")).toBe("40");
    expect(layer.querySelector("polyline")!.getAttribute("points")).toBe("40,50 150,50");
  });

  it("falls back to the boundary's own name when adjacentBoundaryName is unset", () => {
    window.history.pushState(null, "", "/map/preston");
    const doc = bundle({
      elementsById: {
        "boundary-1": {
          id: "boundary-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "boundary",
          x: 5,
          y: 5,
          name: "North",
          adjacentMapSlug: "carnforth",
        },
      },
    });

    render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    fireEvent.click(screen.getByText("North"));

    expect(window.location.pathname).toBe("/map/carnforth");
    expect(window.location.search).toBe("?boundary=North");
  });

  it("a boundary with no adjacentMapSlug is inert — no click handler, default cursor", () => {
    const doc = bundle({
      elementsById: {
        "boundary-1": {
          id: "boundary-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "boundary",
          x: 5,
          y: 5,
          name: "North",
        },
      },
    });

    window.history.pushState(null, "", "/map/preston");
    render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    fireEvent.click(screen.getByText("North"));

    expect(window.location.pathname).toBe("/map/preston");
  });

  it("a label carrying adjacentMapSlug is clickable and navigates like a boundary, but keeps the normal label style (Milestone 32, folded into label 2026-09-13)", () => {
    window.history.pushState(null, "", "/map/preston");
    const doc = bundle({
      elementsById: {
        "label-1": {
          id: "label-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "label",
          x: 5,
          y: 5,
          text: "Preston PSB",
          align: "left",
          fontSize: 12,
          adjacentMapSlug: "carlisle",
          adjacentBoundaryName: "Carlisle PSB",
        },
      },
    });

    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    // Normal label style: a plain <text>, no <circle> marker the legacy boundary type drew.
    expect(container.querySelector("circle")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Preston PSB"));

    expect(window.location.pathname).toBe("/map/carlisle");
    expect(window.location.search).toBe("?boundary=Carlisle%20PSB");
  });

  it("a label with no adjacentMapSlug is a plain, non-clickable label as always", () => {
    window.history.pushState(null, "", "/map/preston");
    const doc = bundle({
      elementsById: {
        "label-1": {
          id: "label-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "label",
          x: 5,
          y: 5,
          text: "Just a label",
          align: "left",
          fontSize: 12,
        },
      },
    });

    render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    fireEvent.click(screen.getByText("Just a label"));

    expect(window.location.pathname).toBe("/map/preston");
  });
});

describe("native scrolling (Milestone 73)", () => {
  const view = (svg: SVGSVGElement) =>
    svg.closest(".map-frame__scroll")!.getAttribute("data-view")!.split(" ").map(Number);

  it("draws the whole map at a fixed viewBox; a pan moves the view, never the drawing", () => {
    const doc = bundle({ boundingBox: { minX: 0, minY: 0, maxX: 5000, maxY: 400 } });
    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("viewBox")).toBe("-120 -120 5240 640");
    const width = svg.getAttribute("width");
    const before = view(svg);

    fireEvent.pointerDown(svg, { pointerId: 1, clientX: 300, clientY: 100 });
    fireEvent.pointerMove(svg, { pointerId: 1, clientX: 200, clientY: 100 });
    fireEvent.pointerUp(svg, { pointerId: 1, clientX: 200, clientY: 100 });

    const after = view(svg);
    expect(svg.getAttribute("viewBox")).toBe("-120 -120 5240 640");
    expect(svg.getAttribute("width")).toBe(width);
    // Dragged 100 px left: the view moved right by 100 px worth of map units.
    expect(after[0]! - before[0]!).toBeCloseTo(100 * (before[2]! / 1200));
    expect(after[2]).toBeCloseTo(before[2]!);
  });

  it("never clips things that overhang the bounding box (2026-09-27 Blackpool report)", () => {
    // The box holds anchor points only: a label starting at the left edge, text rising above the
    // top row, and berths/posts past the last anchor all extend beyond it.
    const doc = bundle({ boundingBox: { minX: 280, minY: 90, maxX: 4260, maxY: 350 } });
    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    const svg = container.querySelector("svg")!;
    const [x, y, w, h] = svg.getAttribute("viewBox")!.split(" ").map(Number);
    expect([x, y]).toEqual([280 - WORLD_MARGIN, 90 - WORLD_MARGIN]);
    expect([x! + w!, y! + h!]).toEqual([4260 + WORLD_MARGIN, 350 + WORLD_MARGIN]);
    // Anything further out still draws, into the scroll padding, rather than being cut off.
    expect(svg.style.overflow).toBe("visible");
  });

  it("does not re-render the map's elements when the view pans", () => {
    const doc = bundle({
      elementsById: {
        "berth-1": {
          id: "berth-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "berth",
          x: 10,
          y: 10,
          width: 40,
          height: 16,
          displayName: "0001",
          fontSize: 10,
          textAlign: "center",
        },
      },
    });
    const { container } = render(
      <MapRenderer
        bundle={doc}
        berths={{ "berth-1": { description: "1A01" } as never }}
        signals={{}}
      />,
    );
    const svg = container.querySelector("svg")!;
    const text = screen.getByText("1A01");
    const observer = new MutationObserver(() => undefined);
    observer.observe(svg, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    fireEvent.pointerDown(svg, { pointerId: 1, clientX: 300, clientY: 100 });
    fireEvent.pointerMove(svg, { pointerId: 1, clientX: 250, clientY: 120 });
    const mutations = observer.takeRecords();
    observer.disconnect();
    // Nothing in the drawing changes at all (Milestone 94: the view is published on the scroll
    // container, since an attribute write on the SVG made Chrome repaint the whole map).
    expect(mutations).toEqual([]);
    expect(svg.closest(".map-frame__scroll")!.getAttribute("data-view")).not.toBeNull();
    expect(screen.getByText("1A01")).toBe(text);
  });

  it("zooms on a vertical wheel by resizing the drawing, and leaves a sideways swipe to the browser", async () => {
    const doc = bundle({ boundingBox: { minX: 0, minY: 0, maxX: 5000, maxY: 400 } });
    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    const svg = container.querySelector("svg")!;
    const scroller = container.querySelector(".map-frame__scroll")!;
    const width = Number(svg.getAttribute("width"));
    const before = view(svg);
    const nextFrame = () =>
      act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));

    const sideways = new WheelEvent("wheel", {
      deltaX: 40,
      deltaY: 5,
      cancelable: true,
      bubbles: true,
    });
    scroller.dispatchEvent(sideways);
    await nextFrame();
    expect(sideways.defaultPrevented).toBe(false);
    expect(Number(svg.getAttribute("width"))).toBe(width);

    // Several notches in one frame are gathered into a single zoom.
    fireEvent.wheel(scroller, { deltaY: -100 });
    fireEvent.wheel(scroller, { deltaY: -100 });
    await nextFrame();
    // Milestone 94: while the wheel is moving, the drawing on screen is only scaled — not
    // re-laid out — and the view already reflects the zoom.
    expect(Number(svg.getAttribute("width"))).toBe(width);
    expect(Number(/scale\(([^)]+)\)/.exec(svg.style.transform)?.[1])).toBeCloseTo(Math.exp(0.2));
    const after = view(svg);
    expect(after[2]).toBeLessThan(before[2]!);
    // With no measurable pointer offset (jsdom), the middle of the window stays put.
    expect(after[0]! + after[2]! / 2).toBeCloseTo(before[0]! + before[2]! / 2);

    // Once it rests, the map is drawn at the new size and the transform dropped.
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, ZOOM_SETTLE_MS + 50)));
    expect(Number(svg.getAttribute("width"))).toBeCloseTo(width * Math.exp(0.2));
    expect(svg.style.transform).toBe("");
    expect(view(svg)).toEqual(after);
  });

  it("a drag straight after a wheel zoom draws the zoom first, so the pan starts from it", async () => {
    const doc = bundle({ boundingBox: { minX: 0, minY: 0, maxX: 5000, maxY: 400 } });
    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    const svg = container.querySelector("svg")!;
    const scroller = container.querySelector(".map-frame__scroll")!;
    const width = Number(svg.getAttribute("width"));
    fireEvent.wheel(scroller, { deltaY: -100 });
    await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    const zoomed = view(svg);

    fireEvent.pointerDown(svg, { pointerId: 1, clientX: 300, clientY: 100 });
    expect(Number(svg.getAttribute("width"))).toBeCloseTo(width * Math.exp(0.1));
    expect(svg.style.transform).toBe("");
    fireEvent.pointerMove(svg, { pointerId: 1, clientX: 200, clientY: 100 });
    fireEvent.pointerUp(svg, { pointerId: 1, clientX: 200, clientY: 100 });
    const panned = view(svg);
    expect(panned[2]).toBeCloseTo(zoomed[2]!);
    expect(panned[0]! - zoomed[0]!).toBeCloseTo(100 * (zoomed[2]! / 1200));
  });

  it("restores a view remembered before Milestone 73 (same stored shape)", () => {
    window.localStorage.setItem(
      "mtm.mapView.lancaster",
      JSON.stringify({ x: 100, y: 50, width: 1200, height: 700 }),
    );
    const doc = bundle({ boundingBox: { minX: 0, minY: 0, maxX: 5000, maxY: 2000 } });
    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    const [x, y, width, height] = view(container.querySelector("svg")!);
    expect([x, y, width, height].map((n) => Math.round(n!))).toEqual([100, 50, 1200, 700]);
  });

  describe("view in the address (Milestone 98)", () => {
    afterEach(() => window.history.replaceState(null, "", "/"));
    const doc = () =>
      bundle({
        boundingBox: { minX: 0, minY: 0, maxX: 5000, maxY: 2000 },
        elementsById: {
          "boundary-1": {
            id: "boundary-1",
            layerId: "layer-visible",
            zIndex: 0,
            type: "boundary",
            x: 4000,
            y: 100,
            name: "Carlisle PSB",
          },
        },
      });
    const settle = () =>
      act(() => new Promise<void>((resolve) => setTimeout(resolve, 450 /* save debounce */)));

    it("opens at the view a shared link carries, ahead of a boundary and a remembered view", () => {
      window.localStorage.setItem(
        "mtm.mapView.lancaster",
        JSON.stringify({ x: 100, y: 50, width: 1200, height: 700 }),
      );
      window.history.replaceState(null, "", "/map/lancaster?x=2500&y=1000&z=200");
      const { container } = render(
        <MapRenderer
          bundle={doc()}
          berths={{}}
          signals={{}}
          centerElementId="boundary-1"
          syncViewWithUrl
        />,
      );
      const [x, y, width, height] = view(container.querySelector("svg")!);
      // z=200: twice the default magnification (1.4 map units per pixel → 0.7).
      expect(width).toBeCloseTo(1200 * 0.7);
      expect(height).toBeCloseTo(700 * 0.7);
      expect(x! + width! / 2).toBeCloseTo(2500);
      expect(y! + height! / 2).toBeCloseTo(1000);
    });

    it("after arriving by a boundary link, the address holds the view instead of the boundary", async () => {
      window.history.replaceState(
        null,
        "",
        "/map/lancaster?boundary=Carlisle%20PSB&at=2026-09-20T10%3A00%3A00.000Z&speed=5",
      );
      const before = window.history.length;
      const { container } = render(
        <MapRenderer
          bundle={doc()}
          berths={{}}
          signals={{}}
          centerElementId="boundary-1"
          syncViewWithUrl
        />,
      );
      const svg = container.querySelector("svg")!;
      fireEvent.pointerDown(svg, { pointerId: 1, clientX: 300, clientY: 100 });
      fireEvent.pointerMove(svg, { pointerId: 1, clientX: 200, clientY: 100 });
      fireEvent.pointerUp(svg, { pointerId: 1, clientX: 200, clientY: 100 });
      await settle();

      const params = new URLSearchParams(window.location.search);
      const [x, y, width, height] = view(svg);
      expect(params.has("boundary")).toBe(false);
      expect(Number(params.get("x"))).toBe(Math.round(x! + width! / 2));
      expect(Number(params.get("y"))).toBe(Math.round(y! + height! / 2));
      expect(params.get("z")).toBe("100");
      // The playback position is left alone, and nothing was added to the history.
      expect(params.get("at")).toBe("2026-09-20T10:00:00.000Z");
      expect(params.get("speed")).toBe("5");
      expect(window.history.length).toBe(before);
    });

    it("never writes this map's view into another map's address", async () => {
      window.history.replaceState(null, "", "/map/lancaster");
      const { container } = render(
        <MapRenderer bundle={doc()} berths={{}} signals={{}} syncViewWithUrl />,
      );
      const svg = container.querySelector("svg")!;
      fireEvent.pointerDown(svg, { pointerId: 1, clientX: 300, clientY: 100 });
      fireEvent.pointerMove(svg, { pointerId: 1, clientX: 200, clientY: 100 });
      window.history.pushState(null, "", "/map/carlisle?boundary=Lancaster");
      await settle();
      expect(window.location.search).toBe("?boundary=Lancaster");
    });

    it("leaves the address alone unless asked (the editor and tests)", async () => {
      window.history.replaceState(null, "", "/map/lancaster?boundary=Carlisle%20PSB");
      render(<MapRenderer bundle={doc()} berths={{}} signals={{}} />);
      await settle();
      expect(window.location.search).toBe("?boundary=Carlisle%20PSB");
    });
  });

  it("keeps a finite view in a container that has no size yet (hidden panel)", () => {
    const { container } = render(<MapRenderer bundle={bundle()} berths={{}} signals={{}} />);
    const svg = container.querySelector("svg")!;
    fireEvent.pointerDown(svg, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(svg, { pointerId: 1, clientX: 40, clientY: 90 });
    expect(view(svg).every(Number.isFinite)).toBe(true);
  });
});

describe("readUrlView / writeUrlView (Milestone 98)", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("reads the centre and zoom, defaulting the zoom and ignoring a broken view", () => {
    expect(readUrlView("?x=2500&y=-40&z=150")).toEqual({ cx: 2500, cy: -40, scale: 1.5 / 1.4 });
    expect(readUrlView("?x=10&y=20")).toEqual({ cx: 10, cy: 20, scale: 1 / 1.4 });
    expect(readUrlView("?x=10&y=20&z=0")?.scale).toBeCloseTo(1 / 1.4);
    expect(readUrlView("?x=10")).toBeNull();
    expect(readUrlView("?x=&y=20")).toBeNull();
    expect(readUrlView("?x=abc&y=20")).toBeNull();
    expect(readUrlView("?boundary=Carlisle")).toBeNull();
  });

  it("round-trips through the address, rounded, dropping boundary and center", () => {
    window.history.replaceState(null, "", "/map/preston?boundary=North&center=el-1&speed=2");
    writeUrlView({ cx: 1234.6, cy: 55.2, scale: 2 / 1.4 });
    const url = new URL(window.location.href);
    expect(url.pathname).toBe("/map/preston");
    expect(url.searchParams.has("boundary")).toBe(false);
    expect(url.searchParams.has("center")).toBe(false);
    expect(url.searchParams.get("speed")).toBe("2");
    expect(url.search).toContain("x=1235&y=55&z=200");
    expect(readUrlView(url.search)?.scale).toBeCloseTo(2 / 1.4);
  });
});

describe("view maths (Milestone 73)", () => {
  it("zooms towards the pointer: the map point under it stays under it", () => {
    const v = { cx: 1000, cy: 300, scale: 1 };
    // Pointer 400 px right of the middle of the window, over map x = 1400.
    const next = zoomAroundPoint(v, 400, -100, 2);
    expect(next.cx + 400 / 2).toBeCloseTo(1400);
    expect(next.cy - 100 / 2).toBeCloseTo(200);
    expect(next.scale).toBe(2);
  });

  it("zooms in proportion to how far the wheel moved, capped per event", () => {
    const notch = wheelZoomFactor({ deltaY: -100, deltaMode: 0, ctrlKey: false }, 800);
    expect(notch).toBeCloseTo(Math.exp(0.1));
    expect(wheelZoomFactor({ deltaY: 4, deltaMode: 0, ctrlKey: false }, 800)).toBeCloseTo(
      Math.exp(-0.004),
    );
    // Line mode (Firefox mouse wheel): 3 lines ≈ 48 px.
    expect(wheelZoomFactor({ deltaY: 3, deltaMode: 1, ctrlKey: false }, 800)).toBeCloseTo(
      Math.exp(-0.048),
    );
    // A touchpad pinch arrives as ctrl+wheel with small deltas and is more sensitive.
    expect(wheelZoomFactor({ deltaY: -10, deltaMode: 0, ctrlKey: true }, 800)).toBeCloseTo(
      Math.exp(0.1),
    );
    expect(wheelZoomFactor({ deltaY: -10_000, deltaMode: 0, ctrlKey: false }, 800)).toBe(2);
  });

  it("round-trips a view through its viewBox", () => {
    const v = { cx: 500, cy: 200, scale: 0.8 };
    expect(viewBoxToView(viewToViewBox(v, 1400, 650), 1400, 650)).toEqual(v);
  });

  it("clamps zoom between MIN_ZOOM_WIDTH across the window and a quarter of 'fit the map'", () => {
    const world = { width: 20000, height: 500 };
    expect(clampScale(1000, 1400, 700, world)).toBe(700 / MIN_ZOOM_WIDTH);
    expect(clampScale(0.00001, 1400, 700, world)).toBeCloseTo((1400 / 20000) * 0.25);
    expect(Number.isFinite(clampScale(Number.NaN, 1400, 700, world))).toBe(true);
  });
});

describe("viewBoxAfterPinch", () => {
  const origin = { x: 0, y: 0, width: 1000, height: 1000 };

  it("fingers moving apart (distance grows) zooms in — smaller viewBox, same center", () => {
    const result = viewBoxAfterPinch({ startDistance: 20, origin }, 60);
    expect(result).not.toBeNull();
    expect(result!.width).toBeCloseTo(333.333); // 1000 * (20/60)
    expect(result!.height).toBeCloseTo(333.333);
    // Center stays fixed: origin's center was (500,500); new box must still center there.
    expect(result!.x + result!.width / 2).toBeCloseTo(500);
    expect(result!.y + result!.height / 2).toBeCloseTo(500);
  });

  it("fingers moving together (distance shrinks) zooms out — larger viewBox", () => {
    const result = viewBoxAfterPinch({ startDistance: 20, origin }, 10);
    expect(result).not.toBeNull();
    expect(result!.width).toBeCloseTo(2000); // 1000 * (20/10)
  });

  it("never zooms in past MIN_ZOOM_WIDTH", () => {
    const result = viewBoxAfterPinch({ startDistance: 20, origin }, 10_000);
    expect(result!.width).toBe(MIN_ZOOM_WIDTH);
    expect(result!.height).toBe(MIN_ZOOM_WIDTH);
  });

  it("returns null for a zero distance rather than dividing by zero", () => {
    expect(viewBoxAfterPinch({ startDistance: 20, origin }, 0)).toBeNull();
  });
});

describe("elementCenterPoint", () => {
  it("returns (x, y) for a point-shaped element", () => {
    expect(
      elementCenterPoint({
        id: "s",
        layerId: "l",
        zIndex: 0,
        type: "station",
        x: 5,
        y: 7,
        name: "X",
        fontSize: 16,
      }),
    ).toEqual({ x: 5, y: 7 });
  });

  it("returns null for a points-based element (trackPath/platform) and for undefined", () => {
    expect(
      elementCenterPoint({
        id: "t",
        layerId: "l",
        zIndex: 0,
        type: "trackPath",
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      }),
    ).toBeNull();
    expect(elementCenterPoint(undefined)).toBeNull();
  });
});

describe("large maps (Milestone 94)", () => {
  it("in playback, a boundary label drawn once still links to the current clock", () => {
    window.history.pushState(null, "", "/map/preston");
    const doc = bundle({
      elementsById: {
        "label-1": {
          id: "label-1",
          layerId: "layer-visible",
          zIndex: 0,
          type: "label",
          x: 5,
          y: 5,
          text: "To Carlisle",
          align: "center",
          fontSize: 12,
          adjacentMapSlug: "carlisle",
        },
      },
    });
    const props = { bundle: doc, berths: {}, signals: {} };
    const { rerender } = render(
      <MapRenderer
        {...props}
        playbackLink={{ atIso: "2026-09-20T10:00:00.000Z", speed: 5, playing: true }}
      />,
    );
    const label = screen.getByText("To Carlisle");
    rerender(
      <MapRenderer
        {...props}
        playbackLink={{ atIso: "2026-09-20T10:05:00.000Z", speed: 5, playing: false }}
      />,
    );
    // The same node, not redrawn for the new playback position...
    expect(screen.getByText("To Carlisle")).toBe(label);
    // ...but its link carries the position as it is now.
    fireEvent.click(label);
    const params = new URLSearchParams(window.location.search);
    expect(params.get("at")).toBe("2026-09-20T10:05:00.000Z");
    expect(params.get("play")).toBeNull();
  });

  it("draws only what is near the view, and draws more as the view moves there", () => {
    const doc = syntheticBundle(5000);
    const berths = {
      b0: { description: "0L00", enteredAt: null },
      b75: { description: "7M75", enteredAt: null },
    };
    const { container, rerender } = render(
      <MapRenderer bundle={doc} berths={berths} signals={{}} />,
    );
    // The view starts on the middle of a 15,000-unit-wide map, so its left end is not drawn.
    expect(screen.getByText("7M75")).toBeTruthy();
    expect(screen.queryByText("0L00")).toBeNull();
    // Drawn in full there would be 4,500 polylines: 1,500 tracks and two per signal post.
    expect(container.querySelectorAll("svg[role=img] polyline").length).toBeLessThan(2250);

    // A live update to an undrawn berth is kept, and shown once the view gets there.
    rerender(
      <MapRenderer
        bundle={doc}
        berths={{ ...berths, b0: { description: "0L01", enteredAt: null } }}
        signals={{}}
      />,
    );
    const scroller = container.querySelector<HTMLElement>(".map-frame__scroll")!;
    scroller.scrollLeft = 0;
    fireEvent.scroll(scroller);
    expect(screen.getByText("0L01")).toBeTruthy();
    expect(screen.queryByText("7M75")).toBeNull();
  }, 30_000);

  it("draws every element of a map below the size threshold", () => {
    const doc = syntheticBundle(900);
    const { container } = render(<MapRenderer bundle={doc} berths={{}} signals={{}} />);
    // 270 tracks and two polylines per signal post: all of them.
    expect(container.querySelectorAll("svg[role=img] polyline")).toHaveLength(270 + 2 * 270);
  });
});
