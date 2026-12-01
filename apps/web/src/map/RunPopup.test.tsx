import { act, fireEvent, render as rtlRender, screen, within } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CARRY_MATCH_MS,
  RunPopup,
  journeyProgress,
  placeCase,
  trainPosition,
  variation,
} from "./RunPopup.js";
import { PermissionsProvider } from "../auth/permissions.js";

/** 2026-10-30: berth and TD references are `popup.berth_codes`; the tests written before it hold
 * it, as every viewer effectively did then. */
function WithBerthCodes({ children }: { children: ReactNode }) {
  return (
    <PermissionsProvider permissions={new Set(["popup.berth_codes"])}>
      {children}
    </PermissionsProvider>
  );
}

function render(ui: ReactElement) {
  return rtlRender(ui, { wrapper: WithBerthCodes });
}

/** 2026-10-30: the redesigned popup is the `popup.new_layout` permission. */
function NewLayout({ children, berthCodes = true }: { children: ReactNode; berthCodes?: boolean }) {
  return (
    <PermissionsProvider
      permissions={new Set(["popup.new_layout", ...(berthCodes ? ["popup.berth_codes"] : [])])}
    >
      {children}
    </PermissionsProvider>
  );
}

function jsonResponse(body: unknown, status = 200): Response {
  return { ok: status < 400, status, json: async () => body } as unknown as Response;
}

const NOTE =
  "Matched by garner's TRUST activation for a schedule scoped to schedules " +
  "calling near this berth (SMART data) — not a confirmed RLM identification.";
const UNMATCHED_NOTE =
  "No candidate schedule found for this headcode today, mirrored from openrail-eps (garner).";

function baseBody(overrides: Record<string, unknown> = {}) {
  return {
    tdArea: "PX",
    berth: "0512",
    description: "2A16",
    headcode: "2A16",
    occupancyEnteredAt: "2026-08-10T10:00:00.000Z",
    matchStatus: "unmatched",
    matchBasis: null,
    positionScoped: false,
    note: UNMATCHED_NOTE,
    effective: null,
    candidateSchedules: [],
    unitAllocation: [],
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("RunPopup", () => {
  it("renders the effective schedule, its activation and its latest movement", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          jsonResponse(
            baseBody({
              matchStatus: "matched",
              matchBasis: "trust_activation",
              positionScoped: true,
              note: NOTE,
              effective: {
                scheduleId: "42",
                trainUid: "U12345",
                stpIndicator: "P",
                operatorCode: "NT",
                trainStatus: "P",
                serviceCode: "22222000",
                category: "OO",
                originTiploc: "PRST",
                originName: "Preston",
                destinationTiploc: "LANCSTR",
                destinationName: "Lancaster",
                activation: {
                  trustId: "729S93MT10",
                  deduced: false,
                  activatedAt: "2026-08-10T09:30:00.000Z",
                  trainUid: "U12345",
                  tocId: "NT",
                  scheduleWttId: "U12345",
                  scheduleType: "P",
                  originDepartureAt: "2026-08-10T10:00:00.000Z",
                },
                latestMovement: {
                  trustId: "729S93MT10",
                  locStanox: "11224",
                  locName: "Preston",
                  platform: "4",
                  actualTimestamp: "2026-08-10T10:01:00.000Z",
                  plannedTimestamp: "2026-08-10T09:58:00.000Z",
                  gbttTimestamp: "2026-08-10T10:00:00.000Z",
                  eventKind: "departure",
                  variationStatus: "late",
                  variationMinutes: 3,
                  terminated: false,
                  offRoute: false,
                  manual: false,
                  correction: false,
                  nextReportStanox: "11225",
                },
                locations: [
                  {
                    seqNo: 1,
                    locationType: "origin",
                    tiploc: "PRST",
                    locationName: "Preston",
                    arrivalPublic: null,
                    arrivalWorking: null,
                    departurePublic: "1000",
                    departureWorking: "0958",
                    passWorking: null,
                    platform: "4",
                    path: null,
                    line: "UF",
                    dayOffset: 0,
                  },
                  {
                    seqNo: 2,
                    locationType: "pass",
                    tiploc: "WRKGJN",
                    locationName: "Working Junction",
                    arrivalPublic: null,
                    arrivalWorking: null,
                    departurePublic: null,
                    departureWorking: null,
                    passWorking: "1215",
                    platform: null,
                    path: "DS",
                    line: "DF",
                    dayOffset: 0,
                  },
                  {
                    seqNo: 3,
                    locationType: "destination",
                    tiploc: "LANCSTR",
                    locationName: "Lancaster",
                    arrivalPublic: "1030",
                    arrivalWorking: "1029",
                    departurePublic: null,
                    departureWorking: null,
                    passWorking: null,
                    platform: "3",
                    path: null,
                    line: null,
                    dayOffset: 0,
                  },
                ],
              },
              candidateSchedules: [
                {
                  scheduleId: "42",
                  trainUid: "U12345",
                  stpIndicator: "P",
                  operatorCode: "NT",
                  trainStatus: "P",
                  serviceCode: "22222000",
                  category: "OO",
                  signallingId: "2A16",
                  scheduleStartDate: "2026-01-01",
                  scheduleEndDate: "2026-12-31",
                  originTiploc: "PRST",
                  destinationTiploc: "LANCSTR",
                  activatedToday: true,
                  trustId: "729S93MT10",
                  activationDeduced: false,
                  isEffective: true,
                },
              ],
            }),
          ),
        ),
      ),
    );

    render(
      <RunPopup
        elementId="berth-1"
        displayName="Berth 1"
        tdArea="PX"
        berth="0512"
        onClose={() => {}}
      />,
    );

    expect(
      (await screen.findAllByText(/U12345 · Permanent \(WTT\)/)).length,
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("TRUST activation today")).toBeInTheDocument();
    expect(screen.getByText("729S93MT10")).toBeInTheDocument();
    expect(screen.getAllByText("Preston (PRST)").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Lancaster (LANCSTR)").length).toBeGreaterThanOrEqual(1);
    // late by 3 min
    expect(screen.getByText(/late \(3 min\)/)).toBeInTheDocument();
    // a calling point shows its arrival; a passing point shows its working pass time
    expect(screen.getByText("10:30")).toBeInTheDocument();
    expect(screen.getByText("pass 12:15")).toBeInTheDocument();
    // the honesty note is always shown verbatim
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });

  it("lists candidate schedules without an effective pick when the headcode is ambiguous", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          jsonResponse(
            baseBody({
              berth: "0513",
              description: "3A16",
              headcode: "3A16",
              matchStatus: "ambiguous",
              matchBasis: "headcode_only",
              positionScoped: false,
              note: "More than one candidate schedule remains tied.",
              effective: null,
              candidateSchedules: [
                {
                  scheduleId: "100",
                  trainUid: "C17206",
                  stpIndicator: "P",
                  operatorCode: "NT",
                  trainStatus: "P",
                  serviceCode: "1",
                  category: "OO",
                  signallingId: "3A16",
                  scheduleStartDate: "2026-01-01",
                  scheduleEndDate: "2026-12-31",
                  originTiploc: null,
                  destinationTiploc: null,
                  activatedToday: false,
                  trustId: null,
                  activationDeduced: false,
                  isEffective: false,
                },
                {
                  scheduleId: "101",
                  trainUid: "C17207",
                  stpIndicator: "O",
                  operatorCode: "NT",
                  trainStatus: "P",
                  serviceCode: "1",
                  category: "OO",
                  signallingId: "3A16",
                  scheduleStartDate: "2026-01-01",
                  scheduleEndDate: "2026-12-31",
                  originTiploc: null,
                  destinationTiploc: null,
                  activatedToday: true,
                  trustId: "723A16MG11",
                  activationDeduced: true,
                  isEffective: false,
                },
              ],
            }),
          ),
        ),
      ),
    );

    render(
      <RunPopup
        elementId="berth-2"
        displayName="Berth 2"
        tdArea="PX"
        berth="0513"
        onClose={() => {}}
      />,
    );

    expect(await screen.findByText(/2 schedules match headcode 3A16 today/)).toBeInTheDocument();
    expect(screen.getByText(/C17206 · Permanent \(WTT\)/)).toBeInTheDocument();
    expect(
      screen.getByText(/C17207 · STP overlay — activated \(deduced\) as 723A16MG11/),
    ).toBeInTheDocument();
    // no effective section
    expect(screen.queryByText("Picked by")).not.toBeInTheDocument();
  });

  it("says so plainly when no garner schedule matches the headcode today", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          jsonResponse(baseBody({ berth: "0514", description: "4A16", headcode: "4A16" })),
        ),
      ),
    );

    render(
      <RunPopup
        elementId="berth-3"
        displayName="Berth 3"
        tdArea="PX"
        berth="0514"
        onClose={() => {}}
      />,
    );

    expect(
      await screen.findByText("No garner schedule matches headcode 4A16 today."),
    ).toBeInTheDocument();
  });

  it("does not crash (blank page) when the API sends unitAllocation: null instead of [] (regression, 2026-09-14 — PX 0127/0133, both unmatched)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          jsonResponse(
            baseBody({
              berth: "0127",
              description: "2140",
              headcode: "2140",
              unitAllocation: null,
            }),
          ),
        ),
      ),
    );

    render(
      <RunPopup
        elementId="berth-4"
        displayName="Berth 4"
        tdArea="PX"
        berth="0127"
        onClose={() => {}}
      />,
    );

    expect(
      await screen.findByText("No garner schedule matches headcode 2140 today."),
    ).toBeInTheDocument();
  });

  it("has a close button that calls onClose", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse(baseBody()))),
    );

    const onClose = vi.fn();
    render(
      <RunPopup
        elementId="berth-4"
        displayName="Berth 4"
        tdArea="PX"
        berth="0515"
        onClose={onClose}
      />,
    );

    const closeButton = await screen.findByRole("button", { name: "Close" });
    closeButton.click();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("polls, so an activation that lands after the popup opened still shows up (regression)", async () => {
    vi.useFakeTimers();
    const before = baseBody({ berth: "0226", description: "9S93", headcode: "9S93" });
    const after = baseBody({
      berth: "0226",
      description: "9S93",
      headcode: "9S93",
      matchStatus: "matched",
      matchBasis: "trust_activation",
      positionScoped: true,
      effective: {
        scheduleId: "1",
        trainUid: "U99999",
        stpIndicator: "P",
        operatorCode: "GW",
        trainStatus: "P",
        serviceCode: "9S93000",
        category: "XX",
        originTiploc: null,
        originName: null,
        destinationTiploc: null,
        destinationName: null,
        activation: {
          trustId: "729S93MT10",
          deduced: false,
          activatedAt: "2026-08-10T15:40:21.000Z",
          trainUid: "U99999",
          tocId: "GW",
          scheduleWttId: "U99999",
          scheduleType: "P",
          originDepartureAt: null,
        },
        latestMovement: null,
        locations: [],
      },
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(before))
      .mockResolvedValue(jsonResponse(after));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <RunPopup
        elementId="berth-px-0226"
        displayName="0226"
        tdArea="PX"
        berth="0226"
        onClose={() => {}}
      />,
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByText("No garner schedule matches headcode 9S93 today.")).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(screen.getByText("729S93MT10")).toBeInTheDocument();
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);

    vi.useRealTimers();
  });

  it("shows unit allocation, ordered by formation position, when garner has reported one (owner request 2026-09-13)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          jsonResponse(
            baseBody({
              unitAllocation: [
                { unitNo: "465029", position: 1, fleetId: "465/0", vehicles: [], reportedAt: null },
                { unitNo: "465004", position: 2, fleetId: "465/0", vehicles: [], reportedAt: null },
              ],
            }),
          ),
        ),
      ),
    );

    render(
      <RunPopup
        elementId="berth-5"
        displayName="Berth 5"
        tdArea="PX"
        berth="0516"
        onClose={() => {}}
      />,
    );

    expect(await screen.findByText("465029 (465/0) + 465004 (465/0)")).toBeInTheDocument();
  });

  it("closes quietly (no error shown) when the API 404s NO_PUBLIC_DETAIL — anonymous, not a solid match", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          jsonResponse({ error: { code: "NO_PUBLIC_DETAIL", message: "no detail" } }, 404),
        ),
      ),
    );

    const onClose = vi.fn();
    render(
      <RunPopup
        elementId="berth-6"
        displayName="Berth 6"
        tdArea="PX"
        berth="0517"
        onClose={onClose}
      />,
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/Failed to load/)).not.toBeInTheDocument();
  });

  it("reflects a TRUST Change of Origin/Identity and a part-cancellation's new destination (docs/adr/0009)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          jsonResponse(
            baseBody({
              berth: "0519",
              description: "2A16",
              headcode: "2A16",
              matchStatus: "matched",
              matchBasis: "trust_activation",
              positionScoped: true,
              note: NOTE,
              effective: {
                scheduleId: "42",
                trainUid: "U12345",
                stpIndicator: "P",
                operatorCode: "NT",
                trainStatus: "P",
                serviceCode: "22222000",
                category: "OO",
                // Effective (current) values — already revised, per docs/adr/0009.
                originTiploc: "PRST",
                originName: "Preston",
                originChange: {
                  previousTiploc: "CARLILE",
                  previousName: "Carlisle",
                  changedAt: "2026-09-17T08:00:00.000Z",
                  reason: "OP",
                },
                destinationTiploc: "OXENHLM",
                destinationName: "Oxenholme Lake District",
                destinationChange: {
                  previousTiploc: "LANCSTR",
                  previousName: "Lancaster",
                  changedAt: "2026-09-17T08:10:00.000Z",
                  reason: "OP",
                },
                identityChange: {
                  previousTrustId: "623A16MT09",
                  newTrustId: "729S93MT10",
                  changedAt: "2026-09-17T08:05:00.000Z",
                  previousHeadcode: "3A16",
                  newHeadcode: "9S93",
                },
                activation: {
                  trustId: "623A16MT09",
                  deduced: false,
                  activatedAt: "2026-09-17T07:30:00.000Z",
                  trainUid: "U12345",
                  tocId: "NT",
                  scheduleWttId: "U12345",
                  scheduleType: "P",
                  originDepartureAt: "2026-09-17T07:30:00.000Z",
                },
                latestMovement: null,
                locations: [],
              },
              candidateSchedules: [],
            }),
          ),
        ),
      ),
    );

    render(
      <RunPopup
        elementId="berth-8"
        displayName="Berth 8"
        tdArea="PX"
        berth="0519"
        onClose={() => {}}
      />,
    );

    // Origin/destination shown are the new (effective) ones, not the schedule's original.
    expect(await screen.findByText(/Preston \(PRST\)/)).toBeInTheDocument();
    expect(screen.getByText(/Oxenholme Lake District \(OXENHLM\)/)).toBeInTheDocument();
    // ...with what they used to be named alongside, not silently overwritten.
    expect(screen.getByText(/was Carlisle \(CARLILE\)/)).toBeInTheDocument();
    expect(screen.getByText(/was Lancaster \(LANCSTR\)/)).toBeInTheDocument();
    // The new TRUST identity is shown against the original activation's own TRUST ID.
    expect(screen.getByText(/623A16MT09/)).toBeInTheDocument();
    expect(screen.getByText(/now 729S93MT10/)).toBeInTheDocument();
    // ...and its decoded headcode change (docs/adr/0010).
    expect(screen.getByText(/headcode 3A16 → 9S93/)).toBeInTheDocument();
  });

  it("renders the reduced, departure-board-style view for an anonymous solid match — no Picked by, no candidate list", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          jsonResponse({
            tdArea: "PX",
            berth: "0518",
            headcode: "1A23",
            occupancyEnteredAt: "2026-08-10T10:00:00.000Z",
            matchStatus: "matched",
            // No `note` field — the API never sends one to anonymous visitors (owner request,
            // 2026-09-14): the resolver-internal "matched by TRUST activation/STP precedence"
            // language stays backend-only, on the full (logged-in) response.
            effective: {
              originTiploc: "PRST",
              originName: "Preston",
              destinationTiploc: "LANCSTR",
              destinationName: "Lancaster",
              operatorCode: "NT",
              locations: [],
            },
            unitAllocation: [],
          }),
        ),
      ),
    );

    render(
      <RunPopup
        elementId="berth-7"
        displayName="Berth 7"
        tdArea="PX"
        berth="0518"
        onClose={() => {}}
      />,
    );

    expect(await screen.findByText("Preston (PRST)")).toBeInTheDocument();
    expect(screen.getByText("Lancaster (LANCSTR)")).toBeInTheDocument();
    expect(screen.queryByText("Picked by")).not.toBeInTheDocument();
    expect(screen.queryByText("Schedule")).not.toBeInTheDocument();
    expect(screen.queryByText("TRUST ID")).not.toBeInTheDocument();
    // Owner request (2026-09-14): no resolver-mechanics explanation shown to anonymous visitors.
    expect(document.querySelector(".map-inspector__note")).not.toBeInTheDocument();
  });
});

describe("RunPopup combined berths (Milestone 50)", () => {
  it("shows every occupied member successively, each under its own tdArea/berth heading", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url.includes("/A001/")) {
          return Promise.resolve(jsonResponse(baseBody({ berth: "A001", headcode: "1A11" })));
        }
        if (url.includes("/B001/")) {
          return Promise.resolve(jsonResponse(baseBody({ berth: "B001", headcode: "1B22" })));
        }
        throw new Error(`unexpected fetch: ${url}`);
      }),
    );

    render(
      <RunPopup
        elementId="berth-combined"
        displayName="Combined berth"
        tdArea="PX"
        berth="A001"
        members={[
          { tdArea: "PX", berth: "A001" },
          { tdArea: "PX", berth: "B001" },
        ]}
        onClose={() => {}}
      />,
    );

    expect(await screen.findByText("1A11")).toBeInTheDocument();
    expect(await screen.findByText("1B22")).toBeInTheDocument();
    expect(screen.getByText("PX A001")).toBeInTheDocument();
    expect(screen.getByText("PX B001")).toBeInTheDocument();
    // A single-member popup shows "· PX A001" in the title bar instead — a combined one can't
    // name more than one area/berth there, so each member's own heading carries it instead.
    expect(screen.queryByText(/· PX/)).not.toBeInTheDocument();
  });

  it("omits a vacant member's section without closing the popup while another member stays occupied", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url.includes("/A001/")) {
          return Promise.resolve(jsonResponse(baseBody({ berth: "A001", headcode: "1A11" })));
        }
        if (url.includes("/B001/")) {
          return Promise.resolve(
            jsonResponse({ error: { code: "BERTH_NOT_OCCUPIED", message: "not occupied" } }, 404),
          );
        }
        throw new Error(`unexpected fetch: ${url}`);
      }),
    );

    const onClose = vi.fn();
    render(
      <RunPopup
        elementId="berth-combined"
        displayName="Combined berth"
        tdArea="PX"
        berth="A001"
        members={[
          { tdArea: "PX", berth: "A001" },
          { tdArea: "PX", berth: "B001" },
        ]}
        onClose={onClose}
      />,
    );

    expect(await screen.findByText("1A11")).toBeInTheDocument();
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByText("PX B001")).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes the whole popup once every member has gone vacant", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          jsonResponse({ error: { code: "BERTH_NOT_OCCUPIED", message: "not occupied" } }, 404),
        ),
      ),
    );

    const onClose = vi.fn();
    render(
      <RunPopup
        elementId="berth-combined"
        displayName="Combined berth"
        tdArea="PX"
        berth="A001"
        members={[
          { tdArea: "PX", berth: "A001" },
          { tdArea: "PX", berth: "B001" },
        ]}
        onClose={onClose}
      />,
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(onClose).toHaveBeenCalled();
  });
});

/** Milestone 57: clicking a train on the playback map used to do nothing at all — the popup
 * asked the API who was in the berth *now*, got a 404 for a berth that had since gone vacant,
 * and closed itself before its first paint (the `allSettled` guard). `atIso` is what makes the
 * question historical. */
describe("RunPopup in playback (Milestone 57)", () => {
  it("asks the API about the playback instant, not now", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(jsonResponse(baseBody({ berth: "0512", occupancyEnteredAt: null }))),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <RunPopup
        elementId="berth-px-0512"
        displayName="0512"
        tdArea="PX"
        berth="0512"
        atIso="2026-09-19T22:50:00.000Z"
        onClose={() => {}}
      />,
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/td/areas/PX/berths/0512/current-run?at=2026-09-19T22%3A50%3A00.000Z",
    );
  });

  it("omits `at` entirely when live, so the live path is byte-for-byte unchanged", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse(baseBody({ berth: "0512" }))));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <RunPopup
        elementId="berth-px-0512"
        displayName="0512"
        tdArea="PX"
        berth="0512"
        onClose={() => {}}
      />,
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledWith("/api/v1/td/areas/PX/berths/0512/current-run");
  });

  it("does not poll a historical answer — a past instant's occupancy can't change", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse(baseBody({ berth: "0512" }))));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <RunPopup
        elementId="berth-px-0512"
        displayName="0512"
        tdArea="PX"
        berth="0512"
        atIso="2026-09-19T22:50:00.000Z"
        onClose={() => {}}
      />,
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.useRealTimers();
  });

  it("stays frozen at the instant clicked while the playback clock runs on", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse(baseBody({ berth: "0512" }))));
    vi.stubGlobal("fetch", fetchMock);

    const { rerender } = render(
      <RunPopup
        elementId="berth-px-0512"
        displayName="0512"
        tdArea="PX"
        berth="0512"
        atIso="2026-09-19T22:50:00.000Z"
        onClose={() => {}}
      />,
    );
    await act(async () => {
      await Promise.resolve();
    });

    // The playback clock advances several times a second; the popup must not chase it.
    rerender(
      <RunPopup
        elementId="berth-px-0512"
        displayName="0512"
        tdArea="PX"
        berth="0512"
        atIso="2026-09-19T22:50:12.000Z"
        onClose={() => {}}
      />,
    );
    await act(async () => {
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/td/areas/PX/berths/0512/current-run?at=2026-09-19T22%3A50%3A00.000Z",
    );
  });

  it("names the London instant it describes, so a frozen popup isn't mistaken for a stalled live one", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse(baseBody({ berth: "0512" })))),
    );

    render(
      <RunPopup
        elementId="berth-px-0512"
        displayName="0512"
        tdArea="PX"
        berth="0512"
        // 22:50Z in September is BST, so London reads 23:50 — the exact overnight case that
        // makes the traffic-day handling matter (docs/adr/0008).
        atIso="2026-09-19T22:50:00.000Z"
        onClose={() => {}}
      />,
    );

    expect(await screen.findByText("· at 23:50:00")).toBeInTheDocument();
  });
});

describe("RunPopup delay line (Milestone 97c)", () => {
  function renderPopup() {
    render(
      <RunPopup
        elementId="berth-7"
        displayName="Berth 7"
        tdArea="PX"
        berth="0518"
        onClose={() => {}}
      />,
    );
  }

  it("shows an anonymous visitor the estimated delay, marked Estimated, with its working", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          jsonResponse({
            tdArea: "PX",
            berth: "0518",
            headcode: "1S66",
            occupancyEnteredAt: "2026-11-02T14:00:00.000Z",
            matchStatus: "matched",
            effective: {
              originTiploc: "MNCRIAP",
              originName: "Manchester Airport",
              destinationTiploc: "EDINBUR",
              destinationName: "Edinburgh",
              operatorCode: "TP",
              locations: [],
            },
            delay: {
              minutesLate: 32,
              band: "moderate",
              estimated: true,
              estimate: {
                basis: "held_in_berth",
                carried: false,
                standingSince: "2026-11-02T14:00:00.000Z",
              },
              lastReport: {
                minutesLate: 5,
                eventKind: "departure",
                locationName: "Preston",
                at: "2026-11-02T13:58:00.000Z",
              },
            },
            unitAllocation: [],
          }),
        ),
      ),
    );
    renderPopup();

    expect(await screen.findByText("Delay")).toBeInTheDocument();
    expect(screen.getByText("Estimated")).toBeInTheDocument();
    expect(screen.getByText("32 min late")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Standing since 14:00, longer than trains normally take here. Last report: departed Preston 13:58, 5 min late",
      ),
    ).toBeInTheDocument();
  });

  it("shows TRUST's own lateness, unmarked, on the full view", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          jsonResponse(
            baseBody({
              delay: {
                minutesLate: -3,
                band: "on_time",
                estimated: false,
                estimate: null,
                lastReport: {
                  minutesLate: -3,
                  eventKind: "arrival",
                  locationName: "Lancaster",
                  at: "2026-11-02T13:58:00.000Z",
                },
              },
            }),
          ),
        ),
      ),
    );
    renderPopup();

    expect(await screen.findByText("3 min early")).toBeInTheDocument();
    expect(screen.queryByText("Estimated")).not.toBeInTheDocument();
    expect(
      screen.getByText("Last report: arrived Lancaster 13:58, 3 min early"),
    ).toBeInTheDocument();
  });

  it("shows no delay line when the API has none", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse(baseBody()))),
    );
    renderPopup();
    expect(await screen.findByText("2A16")).toBeInTheDocument();
    expect(screen.queryByText("Delay")).not.toBeInTheDocument();
  });
});

describe("RunPopup delay line without an explanation (non-admin, 2026-10-26)", () => {
  it("shows just the estimated delay when the API sends no working", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          jsonResponse({
            tdArea: "PX",
            berth: "0518",
            headcode: "4Z55",
            occupancyEnteredAt: "2026-11-02T14:00:00.000Z",
            matchStatus: "matched",
            effective: null,
            delay: {
              minutesLate: 72,
              band: "severe",
              estimated: true,
              estimate: null,
              lastReport: null,
            },
            unitAllocation: [],
          }),
        ),
      ),
    );
    render(
      <RunPopup
        elementId="berth-7"
        displayName="Berth 7"
        tdArea="PX"
        berth="0518"
        onClose={() => {}}
      />,
    );
    expect(await screen.findByText("72 min late")).toBeInTheDocument();
    expect(screen.getByText("Estimated")).toBeInTheDocument();
    expect(document.querySelector(".run-popup__delay-detail")).not.toBeInTheDocument();
  });
});

/** 2026-10-30 (owner request): the popup is sticky — it follows its train from berth to berth
 * (the map tells it where, `followTrain`) instead of closing when the train steps. */
describe("RunPopup following its train (sticky)", () => {
  it("keeps showing the train when its berth 404s on a poll after a step", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(baseBody()))
      .mockResolvedValue(
        jsonResponse({ error: { code: "BERTH_NOT_OCCUPIED", message: "not occupied" } }, 404),
      );
    vi.stubGlobal("fetch", fetchMock);
    const onClose = vi.fn();

    render(
      <RunPopup elementId="b" displayName="0512" tdArea="PX" berth="0512" onClose={onClose} />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText("2A16")).toBeInTheDocument();
    vi.useRealTimers();
  });

  it("moves to the berth the train stepped into, without blanking in between", async () => {
    let resolveSecond: (r: Response) => void = () => {};
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(baseBody()))
      .mockReturnValueOnce(new Promise<Response>((resolve) => (resolveSecond = resolve)));
    vi.stubGlobal("fetch", fetchMock);

    const { rerender } = render(
      <RunPopup elementId="b1" displayName="0512" tdArea="PX" berth="0512" onClose={() => {}} />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    rerender(
      <RunPopup elementId="b2" displayName="0514" tdArea="PX" berth="0514" onClose={() => {}} />,
    );
    // Still the previous berth's detail while the new one is fetched.
    expect(screen.getByText(/PX 0512/)).toBeInTheDocument();
    expect(String(fetchMock.mock.calls[1]![0])).toContain("/berths/0514/current-run");

    await act(async () => {
      resolveSecond(jsonResponse(baseBody({ berth: "0514" })));
      await Promise.resolve();
    });
    expect(screen.getByText(/PX 0514/)).toBeInTheDocument();
  });

  it("says when it has lost the train, and stops asking the API", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn((_url: string) => Promise.resolve(jsonResponse(baseBody())));
    vi.stubGlobal("fetch", fetchMock);

    const { rerender } = render(
      <RunPopup elementId="b" displayName="0512" tdArea="PX" berth="0512" onClose={() => {}} />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    rerender(
      <RunPopup
        elementId="b"
        displayName="0512"
        tdArea="PX"
        berth="0512"
        lost="ambiguous"
        onClose={() => {}}
      />,
    );
    const calls = fetchMock.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15000);
    });

    expect(screen.getByText(/More than one train on the map shows this headcode/)).toBeVisible();
    expect(screen.getByText("2A16")).toBeInTheDocument();
    expect(fetchMock.mock.calls.length).toBe(calls);
    vi.useRealTimers();
  });

  it("takes a fresh playback instant for the berth it steps into", async () => {
    const fetchMock = vi.fn((_url: string) => Promise.resolve(jsonResponse(baseBody())));
    vi.stubGlobal("fetch", fetchMock);

    const { rerender } = render(
      <RunPopup
        elementId="b1"
        displayName="0512"
        tdArea="PX"
        berth="0512"
        atIso="2026-08-10T10:00:00.000Z"
        onClose={() => {}}
      />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    rerender(
      <RunPopup
        elementId="b2"
        displayName="0514"
        tdArea="PX"
        berth="0514"
        atIso="2026-08-10T10:02:00.000Z"
        onClose={() => {}}
      />,
    );
    await act(async () => {
      await Promise.resolve();
    });

    expect(String(fetchMock.mock.calls.at(-1)![0])).toContain(
      `0514/current-run?at=${encodeURIComponent("2026-08-10T10:02:00.000Z")}`,
    );
  });
});

/** 2026-10-30 (owner request): the schedule as a journey timeline, with TRUST's actual times and
 * an expected time, carried forward from the delay, for the stops still to come. */
describe("RunPopup journey timeline", () => {
  const stop = (
    seqNo: number,
    tiploc: string,
    locationName: string,
    locationType: "origin" | "intermediate" | "pass" | "destination",
    times: { arr?: string; dep?: string; pass?: string },
    running?: unknown,
  ) => ({
    seqNo,
    locationType,
    tiploc,
    locationName,
    arrivalPublic: times.arr ?? null,
    arrivalWorking: times.arr ?? null,
    departurePublic: times.dep ?? null,
    departureWorking: times.dep ?? null,
    passWorking: times.pass ?? null,
    platform: "1",
    path: null,
    line: null,
    dayOffset: 0,
    ...(running === undefined ? {} : { running }),
  });

  function body(locations: unknown[]) {
    return baseBody({
      headcode: "1S07",
      description: "1S07",
      matchStatus: "matched",
      positionScoped: true,
      effective: {
        operatorCode: "VT",
        originTiploc: "WIGANNW",
        originName: "Wigan North Western",
        destinationTiploc: "LANCSTR",
        destinationName: "Lancaster",
        locations,
      },
      delay: {
        minutesLate: 9,
        band: "on_time",
        estimated: false,
        estimate: null,
        lastReport: null,
      },
      unitAllocation: [
        { unitNo: "390119", position: 1, fleetId: "390", vehicles: [], reportedAt: null },
      ],
    });
  }

  it("leads with the headcode, route, operator and units", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse(body([])))),
    );
    render(
      <NewLayout>
        <RunPopup elementId="b" displayName="0512" tdArea="PX" berth="0512" onClose={() => {}} />
      </NewLayout>,
    );

    expect(await screen.findByText("Lancaster")).toHaveClass("run-popup__route");
    expect(screen.getByText("Wigan North Western")).toHaveClass("run-popup__place");
    expect(screen.getByText("1S07")).toHaveClass("run-popup__headcode");
    expect(screen.getByText("Avanti West Coast")).toBeInTheDocument();
    // 2026-12-01 (owner, "F2"): plain unit numbers; the vehicle table only behind Unit details.
    expect(screen.getByLabelText("Units")).toHaveTextContent("390119");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Unit details" }));
    expect(screen.getByRole("table")).toHaveTextContent("390119");
    // …and never in the Details tab.
    fireEvent.click(screen.getByRole("button", { name: "Hide unit details" }));
    fireEvent.click(screen.getByRole("tab", { name: "Details" }));
    expect(screen.getByRole("region", { name: "Details" })).not.toHaveTextContent("390119");
  });

  it("shows actual times where TRUST reported, the train's position, then expected times", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          jsonResponse(
            body([
              stop(
                1,
                "WIGANNW",
                "Wigan North Western",
                "origin",
                { dep: "1214" },
                {
                  arrival: null,
                  departure: { actual: "2026-11-02T12:22:00.000Z", minutesLate: 8, platform: "4" },
                },
              ),
              stop(
                2,
                "PRST",
                "Preston",
                "intermediate",
                { arr: "1236", dep: "1238" },
                {
                  arrival: null,
                  departure: { actual: "2026-11-02T12:47:00.000Z", minutesLate: 9, platform: null },
                },
              ),
              stop(3, "LANCSTR", "Lancaster", "destination", { arr: "1252" }, null),
            ]),
          ),
        ),
      ),
    );
    render(
      <NewLayout>
        <RunPopup
          elementId="b"
          displayName="Garstang"
          tdArea="PX"
          berth="0512"
          onClose={() => {}}
        />
      </NewLayout>,
    );

    expect(await screen.findByText("12:47")).toHaveClass("run-popup__late");
    // Wigan, behind the last stop called at, folds away (it is still named as the origin above).
    const journey = screen.getByRole("region", { name: "Journey" });
    expect(within(journey).queryByText("Wigan North Western")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "1 earlier stop" }));
    expect(within(journey).getByText("Wigan North Western")).toBeInTheDocument();
    // In the status block, and as the train's place on the line.
    expect(
      screen.getByText("Between Preston and Lancaster", { selector: ".run-popup__where" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Between Preston and Lancaster", { selector: ".run-popup__now" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Departed Preston 12:47")).toBeInTheDocument();
    expect(screen.getByText("13:01")).toHaveClass("run-popup__expected");
    expect(screen.getByText("Expected times assume the delay holds")).toBeInTheDocument();
  });

  it("says a train standing in a platform is At the station, with its platform (2026-11-30)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          jsonResponse(
            body([
              stop(
                1,
                "WIGANNW",
                "Wigan North Western",
                "origin",
                { dep: "1214" },
                {
                  arrival: null,
                  departure: { actual: "2026-11-02T12:22:00.000Z", minutesLate: 8, platform: "4" },
                },
              ),
              stop(
                2,
                "PRST",
                "PRESTON",
                "intermediate",
                { arr: "1236", dep: "1238" },
                {
                  arrival: { actual: "2026-11-02T12:44:00.000Z", minutesLate: 8, platform: " 3" },
                  departure: null,
                },
              ),
              stop(3, "LANCSTR", "Lancaster", "destination", { arr: "1252" }, null),
            ]),
          ),
        ),
      ),
    );
    render(
      <NewLayout>
        <RunPopup
          elementId="b"
          displayName="0107"
          tdArea="PX"
          berth="0107"
          nearbyTiplocs={["PRST"]}
          onClose={() => {}}
        />
      </NewLayout>,
    );

    expect(await screen.findByText("At Preston, platform 3")).toHaveClass("run-popup__where");
    expect(screen.getByText("Arrived 12:44")).toBeInTheDocument();
    expect(screen.queryByText(/Near Preston/)).not.toBeInTheDocument();
    expect(screen.getByText("Preston").closest("li")).toHaveAttribute("aria-current", "location");
    // The origin with its booked time; it left 8 late, so its actual time too.
    expect(screen.getByText("Wigan North Western")).toHaveClass("run-popup__place");
    expect(screen.getByText("act 12:22")).toHaveClass("run-popup__late");
    // 2026-12-01 (owner): coloured by its delay band, not red for any lateness — 8 late is in
    // the default "On time" band, so green.
    expect(screen.getByText("act 12:22").getAttribute("style")).toContain("#3fb950");
  });

  it("shows booked times only when the API sends no TRUST times", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          jsonResponse(body([stop(1, "PRST", "Preston", "origin", { dep: "1238" })])),
        ),
      ),
    );
    render(
      <NewLayout>
        <RunPopup elementId="b" displayName="0512" tdArea="PX" berth="0512" onClose={() => {}} />
      </NewLayout>,
    );

    expect((await screen.findAllByText("12:38")).length).toBeGreaterThan(0);
    expect(screen.queryByText("Act/Exp")).not.toBeInTheDocument();
  });
});

describe("RunPopup layout permission (2026-10-30)", () => {
  it("shows the original layout without popup.new_layout, and the new one with it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse(baseBody()))),
    );
    const popup = (
      <RunPopup elementId="b" displayName="0512" tdArea="PX" berth="0512" onClose={() => {}} />
    );
    const { container, unmount } = render(popup);
    await screen.findByText("2A16");
    expect(container.querySelector(".map-inspector--classic")).toBeInTheDocument();
    expect(screen.getByText("Headcode")).toBeInTheDocument();
    unmount();

    const again = render(<NewLayout>{popup}</NewLayout>);
    await screen.findByText("2A16");
    expect(again.container.querySelector(".map-inspector--new")).toBeInTheDocument();
    expect(screen.getByText("2A16")).toHaveClass("run-popup__headcode");
    expect(screen.getByRole("tab", { name: "Details" })).toBeInTheDocument();
  });

  it("shows the held-train estimate in the new layout too, and says expected times carry it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          jsonResponse(
            baseBody({
              matchStatus: "matched",
              positionScoped: true,
              effective: {
                locations: [
                  {
                    seqNo: 1,
                    locationType: "origin",
                    tiploc: "PRST",
                    locationName: "Preston",
                    arrivalPublic: null,
                    arrivalWorking: null,
                    departurePublic: "1400",
                    departureWorking: "1400",
                    passWorking: null,
                    platform: "4",
                    path: null,
                    line: null,
                    dayOffset: 0,
                    running: null,
                  },
                ],
              },
              delay: {
                minutesLate: 32,
                band: "moderate",
                estimated: true,
                estimate: {
                  basis: "held_in_berth",
                  carried: false,
                  standingSince: "2026-11-02T14:00:00.000Z",
                },
                lastReport: null,
              },
            }),
          ),
        ),
      ),
    );
    render(
      <NewLayout>
        <RunPopup elementId="b" displayName="0512" tdArea="PX" berth="0512" onClose={() => {}} />
      </NewLayout>,
    );

    expect(await screen.findByText("Estimated")).toBeInTheDocument();
    expect(screen.getByText("32 min late")).toBeInTheDocument();
    expect(
      screen.getByText("Standing since 14:00, longer than trains normally take here"),
    ).toBeInTheDocument();
    // No origin or destination names in this response, so the panel opens on Details.
    fireEvent.click(screen.getByRole("tab", { name: "Journey" }));
    expect(screen.getByText("14:32")).toHaveClass("run-popup__expected");
    expect(screen.getByText("Expected times assume the estimated delay holds")).toBeInTheDocument();
  });
});

describe("RunPopup place names and position (2026-10-30)", () => {
  it("writes CORPUS names in normal capitalisation, keeping abbreviations", () => {
    expect(placeCase("SHIELDS TMD(E)")).toBe("Shields TMD(E)");
    expect(placeCase("GLASGOW CENTRAL LOW LEVEL")).toBe("Glasgow Central Low Level");
    expect(placeCase("SHIELDS JN NO.1 LINE")).toBe("Shields Jn No.1 Line");
    expect(placeCase("WC POLMADIE FLT MAIN SHED CI")).toBe("WC Polmadie FLT Main Shed Ci");
    expect(placeCase("STOKE ON TRENT")).toBe("Stoke on Trent");
    expect(placeCase("Glasgow Central")).toBe("Glasgow Central");
  });

  const rows = [
    { index: 0, loc: { tiploc: "NEWTON", locationName: "NEWTON" } },
    { index: 1, loc: { tiploc: "NEWTWJN", locationName: "NEWTON WEST JN" } },
    { index: 2, loc: { tiploc: "CMBSLNG", locationName: "CAMBUSLANG" } },
  ];

  it("names a nearby place on the schedule, passing points included", () => {
    expect(trainPosition(rows, 0, ["NOTONIT", "NEWTWJN"])).toEqual({
      text: "Near Newton West Jn",
      after: 0,
    });
  });

  it("otherwise says between the last report and the next point of the schedule", () => {
    expect(trainPosition(rows, 0, [])).toEqual({
      text: "Between Newton and Newton West Jn",
      after: 0,
    });
    expect(trainPosition(rows, 2, [])).toEqual({ text: "At Cambuslang", after: 2, atIndex: 2 });
  });

  it("puts a nearby place before it when nothing has been reported yet", () => {
    expect(trainPosition(rows, -1, ["CMBSLNG"])).toEqual({ text: "Near Cambuslang", after: 1 });
    expect(trainPosition(rows, -1, [])).toBeNull();
  });

  // Owner report 2026-11-30: 1Y63 standing in Preston platform 2 (TRUST: arrived 11:48, no
  // departure yet) said "Near Preston".
  const preston = [
    {
      index: 0,
      isCall: false,
      loc: {
        tiploc: "PRSTNFJ",
        locationName: "FYLDE JN",
        running: { arrival: null, departure: {} },
      },
    },
    {
      index: 1,
      isCall: true,
      loc: { tiploc: "PRST", locationName: "PRESTON", running: { arrival: {}, departure: null } },
    },
    { index: 2, isCall: false, loc: { tiploc: "PRSTRJN", locationName: "RIBBLE JUNCTION" } },
    { index: 3, isCall: true, loc: { tiploc: "LEYLAND", locationName: "LEYLAND" } },
  ];

  it("says At, not Near, when TRUST has it arrived and not departed at a place by its berth", () => {
    expect(trainPosition(preston, 1, ["PRST"])).toEqual({
      text: "At Preston",
      after: 1,
      atIndex: 1,
    });
  });

  it("doesn't take TRUST's word alone: the place must be by the train's berth", () => {
    expect(trainPosition(preston, 1, [])).toEqual({
      text: "Between Preston and Ribble Junction",
      after: 1,
    });
  });

  it("says At when the berth is on the station's platform, even before TRUST reports", () => {
    expect(trainPosition(preston, 0, [], "PRST")).toEqual({
      text: "At Preston",
      after: 1,
      atIndex: 1,
    });
  });

  it("says Passing for a platform the train is booked to pass", () => {
    const passing = preston.map((row) => (row.index === 1 ? { ...row, isCall: false } : row));
    expect(trainPosition(passing, 0, [], "PRST")).toEqual({
      text: "Passing Preston",
      after: 1,
      atIndex: 1,
    });
  });

  it("stays Near once the train has departed from a place still close by", () => {
    const departed = preston.map((row) =>
      row.index === 1
        ? { ...row, loc: { ...row.loc, running: { arrival: {}, departure: {} } } }
        : row,
    );
    expect(trainPosition(departed, 1, ["PRST"])).toEqual({ text: "Near Preston", after: 1 });
  });
});

describe("RunPopup without popup.berth_codes (2026-10-30)", () => {
  it("names no berth or TD area anywhere, in either layout", async () => {
    vi.stubGlobal(
      "fetch",
      // What the API sends without the permission: no tdArea, berth or occupancyEnteredAt.
      vi.fn(() =>
        Promise.resolve(
          jsonResponse({
            headcode: "2A16",
            description: "2A16",
            matchStatus: "matched",
            effective: null,
            unitAllocation: [],
          }),
        ),
      ),
    );
    const popup = (
      <RunPopup elementId="b" displayName="GP15" tdArea="G1" berth="GP15" onClose={() => {}} />
    );

    const classic = rtlRender(popup);
    await screen.findAllByText("2A16");
    expect(classic.container.textContent).not.toMatch(/GP15|G1|Entered/);
    classic.unmount();

    const fresh = rtlRender(<NewLayout berthCodes={false}>{popup}</NewLayout>);
    await screen.findByText("2A16");
    expect(fresh.container.textContent).not.toMatch(/GP15|G1|Entered/);
  });
});

describe("RunPopup final design (2026-12-01)", () => {
  const loc = (
    seqNo: number,
    tiploc: string,
    name: string,
    locationType: "origin" | "intermediate" | "destination",
    times: { arr?: string; dep?: string },
    running: unknown = null,
  ) => ({
    seqNo,
    locationType,
    tiploc,
    locationName: name,
    arrivalPublic: times.arr ?? null,
    arrivalWorking: times.arr ?? null,
    departurePublic: times.dep ?? null,
    departureWorking: times.dep ?? null,
    passWorking: null,
    platform: "2",
    path: null,
    line: null,
    dayOffset: 0,
    running,
  });
  const report = (iso: string, minutesLate: number) => ({
    actual: iso,
    minutesLate,
    platform: null,
  });
  const y63 = (late: number, band: string) =>
    baseBody({
      headcode: "1Y63",
      description: "1Y63",
      matchStatus: "matched",
      effective: {
        operatorCode: "NT",
        originTiploc: "BLCKPLN",
        originName: "BLACKPOOL NORTH",
        destinationTiploc: "MNCRIAP",
        destinationName: "MANCHESTER AIRPORT",
        locations: [
          loc(
            1,
            "BLCKPLN",
            "BLACKPOOL NORTH",
            "origin",
            { dep: "1124" },
            {
              arrival: null,
              departure: report("2026-11-30T11:24:00.000Z", 0),
            },
          ),
          loc(
            2,
            "PRST",
            "PRESTON",
            "intermediate",
            { arr: "1149", dep: "1151" },
            {
              arrival: report(`2026-11-30T12:${String(7 + late).padStart(2, "0")}:00.000Z`, late),
              departure: report(`2026-11-30T12:${String(9 + late).padStart(2, "0")}:00.000Z`, late),
            },
          ),
          loc(3, "LEYLAND", "LEYLAND", "intermediate", { arr: "1156", dep: "1157" }),
          loc(4, "MNCRIAP", "MANCHESTER AIRPORT", "destination", { arr: "1300" }),
        ],
      },
      delay: { minutesLate: late, band, estimated: false, estimate: null, lastReport: null },
      unitAllocation: [
        {
          unitNo: "323239",
          position: 1,
          fleetId: "323/0",
          vehicles: ["64039", "72239", "65039"],
          reportedAt: null,
        },
        {
          unitNo: "323213",
          position: 2,
          fleetId: "323/0",
          vehicles: ["64013", "72213", "65013"],
          reportedAt: null,
        },
      ],
    });

  function show(body: unknown, delayColours: boolean) {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse(body))),
    );
    return render(
      <NewLayout berthCodes={false}>
        <RunPopup
          elementId="b"
          displayName="0107"
          tdArea="PX"
          berth="0107"
          delayColours={delayColours}
          onClose={() => {}}
        />
      </NewLayout>,
    );
  }

  it("never calls a matched train 'not identified' when the viewer can't see its route", async () => {
    // Without popup.origin_destination the API leaves the route out of a matched answer.
    const body = y63(0, "on_time") as unknown as { effective: Record<string, unknown> };
    for (const key of [
      "originTiploc",
      "originName",
      "destinationTiploc",
      "destinationName",
      "operatorCode",
    ]) {
      delete body.effective[key];
    }
    show(body, false);
    expect(await screen.findByText("1Y63")).toHaveClass("run-popup__headcode");
    expect(screen.queryByText("Train not identified")).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Journey" })).toHaveAttribute("aria-selected", "true");
  });

  it("keeps a followed train identified across a step while the server catches up", async () => {
    const ambiguous = baseBody({
      headcode: "1Y63",
      description: "1Y63",
      matchStatus: "ambiguous",
      candidateSchedules: [],
    });
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        Promise.resolve(jsonResponse(url.includes("/0107/") ? y63(0, "on_time") : ambiguous)),
      ),
    );
    const popup = (berth: string) => (
      <NewLayout berthCodes={false}>
        <RunPopup
          elementId={berth}
          displayName={berth}
          tdArea="PX"
          berth={berth}
          onClose={() => {}}
        />
      </NewLayout>
    );
    const { rerender } = render(popup("0107"));
    expect(
      await screen.findByText("Manchester Airport", { selector: ".run-popup__route" }),
    ).toBeInTheDocument();

    // The train steps into 0111, whose link isn't written yet: the server says ambiguous.
    rerender(popup("0111"));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(
      screen.getByText("Manchester Airport", { selector: ".run-popup__route" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("More than one possible train")).not.toBeInTheDocument();

    // Still ambiguous long after the step: that is real, and shows.
    const now = Date.now();
    const spy = vi.spyOn(Date, "now").mockReturnValue(now + CARRY_MATCH_MS + 1000);
    rerender(popup("0111"));
    expect(await screen.findByText("More than one possible train")).toBeInTheDocument();
    spy.mockRestore();
  });

  it("lists a stop's arrival and departure as separate lines, each with its own times", async () => {
    show(y63(18, "minor"), false);
    await screen.findByText("Blackpool North");
    const journey = screen.getByRole("region", { name: "Journey" });
    const preston = within(journey).getByText("Preston").closest("li")!;
    expect(preston).toHaveTextContent("arr");
    expect(preston).toHaveTextContent("11:49");
    expect(preston).toHaveTextContent("12:25");
    const dep = preston.nextElementSibling!;
    expect(dep).toHaveTextContent("dep");
    expect(dep).toHaveTextContent("11:51");
    expect(dep).toHaveTextContent("12:27");
    expect(dep).toHaveTextContent("+18");
  });

  it("shows the platform the map has the train's berth on, ahead of its booked one", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse(y63(0, "on_time")))),
    );
    render(
      <NewLayout berthCodes={false}>
        <RunPopup
          elementId="b"
          displayName="0108"
          tdArea="PX"
          berth="0108"
          platformTiploc="LEYLAND"
          berthPlatform="3"
          onClose={() => {}}
        />
      </NewLayout>,
    );
    // Booked platform 2 at Leyland; the berth is on platform 3 and TRUST hasn't reported one.
    expect(await screen.findByText("At Leyland, platform 3")).toHaveClass("run-popup__where");
    expect(screen.getByTitle("Booked platform 2")).toHaveTextContent("3");
  });

  it("writes variation the railway way: +18, RT, and a minus sign for early", () => {
    expect(variation(18)).toBe("+18");
    expect(variation(0)).toBe("RT");
    expect(variation(-1)).toBe("−1");
  });

  it("has no Following label, and says 6 coaches before the unit numbers", async () => {
    show(y63(0, "on_time"), false);
    expect(await screen.findByLabelText("Units")).toHaveTextContent("6 coaches · 323239 + 323213");
    expect(screen.queryByText("Following")).not.toBeInTheDocument();
  });

  it("shows act or exp at the ends only when the time differs from booked", async () => {
    show(y63(0, "on_time"), false);
    await screen.findByText("Blackpool North");
    // Left on time and running on time: just the booked times.
    expect(screen.queryByText(/^act /)).not.toBeInTheDocument();
    expect(screen.queryByText(/^exp /)).not.toBeInTheDocument();
  });

  it("expects the destination late when the train is running late", async () => {
    show(y63(18, "minor"), false);
    expect(await screen.findByText("exp 13:18")).toHaveClass("run-popup__late");
    // 2026-12-01 (owner): 18 late is the default "Minor" band, so yellow — in the header's exp
    // time and in the journey's expected times and variations alike.
    expect(screen.getByText("exp 13:18").getAttribute("style")).toContain("#e8c93a");
    for (const el of screen.getAllByText("+18")) {
      expect(el.getAttribute("style")).toContain("#e8c93a");
    }
  });

  it("draws delay colour (top edge, bar, lateness) only while Delay colours is on", async () => {
    const off = show(y63(18, "minor"), false);
    await screen.findByText("Blackpool North");
    expect(off.container.querySelector(".run-popup__edge")).toBeNull();
    expect(off.container.querySelector(".run-popup__strip-fill")).not.toHaveAttribute(
      "style",
      expect.stringContaining("background"),
    );
    expect(screen.getByLabelText("Delay").getAttribute("style")).toBeNull();
    off.unmount();

    const on = show(y63(18, "minor"), true);
    await screen.findByText("Blackpool North");
    expect(on.container.querySelector(".run-popup__edge")).not.toBeNull();
    expect(on.container.querySelector(".run-popup__strip-fill")).toHaveAttribute(
      "style",
      expect.stringContaining("background"),
    );
    // ADR 0023: in the configured band's colour (the default "minor" yellow here).
    expect(screen.getByLabelText("Delay").getAttribute("style")).toContain("#e8c93a");
  });

  it("marks only intermediate calls on the bar, and puts no names or marker on it", async () => {
    const { container } = show(y63(18, "minor"), false);
    await screen.findByText("Blackpool North");
    const strip = container.querySelector(".run-popup__strip")!;
    expect(strip.querySelectorAll(".run-popup__strip-stop")).toHaveLength(2);
    expect(strip.textContent).toBe("");
  });

  describe("journeyProgress", () => {
    const rows = (
      y63(18, "minor") as unknown as { effective: { locations: never[] } }
    ).effective.locations.map(
      (
        l: {
          locationType: string;
          departurePublic: string | null;
          arrivalPublic: string | null;
          running: unknown;
        },
        index: number,
      ) => ({
        loc: l,
        index,
        isCall: true,
        booked:
          l.locationType === "destination"
            ? l.arrivalPublic
            : (l.departurePublic ?? l.arrivalPublic),
        report: null,
      }),
    ) as never;
    // 11:24 to 13:00 is 96 minutes.
    const at = (hhmm: string) => Date.parse(`2026-11-30T${hhmm}:00.000Z`); // GMT in November

    it("is the booked arrival of the stop the train is standing at", () => {
      expect(journeyProgress(rows, 1, 1, 0, at("11:49"))).toBeCloseTo(25 / 96);
    });

    it("is now less its lateness, kept between its last report and the next stop", () => {
      // 12:12 and 18 late is 11:54 booked: between Preston (11:51) and Leyland (11:56).
      expect(journeyProgress(rows, 1, null, 18, at("12:12"))).toBeCloseTo(30 / 96);
      // Much later with no new report: held short of Leyland, never past it.
      expect(journeyProgress(rows, 1, null, 18, at("13:30"))!).toBeLessThan(32 / 96);
    });

    it("is the start before any report", () => {
      expect(journeyProgress(rows, -1, null, null, at("11:00"))).toBe(0);
    });
  });
});
