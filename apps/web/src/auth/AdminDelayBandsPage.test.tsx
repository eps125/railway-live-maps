import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_DELAY_BAND_CONFIG, DEFAULT_DELAY_BAND_SETTINGS } from "@railway/domain";
import { AdminDelayBandsPage, contrastRatio, draftSettings } from "./AdminDelayBandsPage.js";

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status < 400,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

const ADMIN_RESPONSE = {
  current: DEFAULT_DELAY_BAND_CONFIG,
  versions: [
    {
      version: 1,
      ...DEFAULT_DELAY_BAND_SETTINGS,
      note: "Milestone 82 defaults",
      createdBy: "migration 0065",
      createdAt: "2026-12-01T00:00:00.000Z",
    },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("contrastRatio / draftSettings", () => {
  it("measures contrast the WCAG way", () => {
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 0);
    expect(contrastRatio("#3fb950", "#04101f")).toBeGreaterThan(4.5);
  });

  it("turns a half-typed bound into something validation names, and the first into null", () => {
    expect(
      draftSettings({
        bands: [
          { id: "a", fromText: "99", label: "A", colour: "#000000" },
          { id: "b", fromText: "", label: "B", colour: "#000000" },
        ],
        noInfoLabel: "None",
        noInfoColour: null,
      }).bands.map((b) => b.fromMinutes),
    ).toEqual([null, Number.NaN]);
  });
});

describe("AdminDelayBandsPage (ADR 0023)", () => {
  it("shows the bands in force with what each covers, and the history", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse(ADMIN_RESPONSE)),
    );
    render(<AdminDelayBandsPage />);
    expect(await screen.findByDisplayValue("Moderate")).toBeInTheDocument();
    expect(screen.getByText("under 15 min")).toBeInTheDocument();
    expect(screen.getByText("60+ min")).toBeInTheDocument();
    expect(screen.getByDisplayValue("No report")).toBeInTheDocument();
    expect(screen.getByText("v1")).toBeInTheDocument();
    // Nothing changed yet: nothing to save.
    expect(screen.getByRole("button", { name: "Save as version 2" })).toBeDisabled();
  });

  it("names a bound that doesn't go up, and won't save until it does", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse(ADMIN_RESPONSE)),
    );
    render(<AdminDelayBandsPage />);
    const moderate = await screen.findByLabelText("Band 3 starts at minutes late");
    fireEvent.change(moderate, { target: { value: "10" } });
    expect(
      await screen.findByText("Row 3: starts at 10, which isn't after row 2's 15."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save as version 2" })).toBeDisabled();
    fireEvent.change(moderate, { target: { value: "25" } });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save as version 2" })).toBeEnabled(),
    );
  });

  it("adds and removes bands, up to eight, and the first band never has a bound", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse(ADMIN_RESPONSE)),
    );
    render(<AdminDelayBandsPage />);
    await screen.findByDisplayValue("Moderate");
    const add = screen.getByRole("button", { name: "Add band" });
    for (let i = 0; i < 4; i++) fireEvent.click(add);
    expect(screen.getAllByRole("button", { name: /^Remove band/ })).toHaveLength(8);
    expect(add).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Remove band 1" }));
    expect(screen.getAllByRole("button", { name: /^Remove band/ })).toHaveLength(7);
    // "Minor" is first now: shown as covering early running, with no bound to type.
    expect(screen.queryByLabelText("Band 1 starts at minutes late")).toBeNull();
  });

  it("saves the edited bands against the version it started from", async () => {
    const saved = {
      version: 2,
      ...DEFAULT_DELAY_BAND_SETTINGS,
      bands: DEFAULT_DELAY_BAND_SETTINGS.bands.map((b) =>
        b.id === "minor" ? { ...b, fromMinutes: 10 } : b,
      ),
      note: null,
      createdBy: "owner",
      createdAt: "2026-12-01T12:00:00.000Z",
    };
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "PUT" ? jsonResponse(saved) : jsonResponse(ADMIN_RESPONSE),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<AdminDelayBandsPage />);
    fireEvent.change(await screen.findByLabelText("Band 2 starts at minutes late"), {
      target: { value: "10" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save as version 2" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Saved as version 2");
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!;
    const body = JSON.parse(put[1]!.body as string);
    expect(body.expectedVersion).toBe(1);
    expect(body.bands[1]).toMatchObject({ id: "minor", fromMinutes: 10 });
    expect(body.noInfo).toEqual({ label: "No report", colour: null });
  });

  it("lets 'no information' have its own colour, and go back to the normal blue", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse(ADMIN_RESPONSE)),
    );
    render(<AdminDelayBandsPage />);
    fireEvent.change(await screen.findByLabelText("No information colour"), {
      target: { value: "#445566" },
    });
    expect(screen.getByText("#445566")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Use normal blue" }));
    expect(screen.getByText("normal blue")).toBeInTheDocument();
  });

  it("says why when someone else saved first", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) =>
        init?.method === "PUT"
          ? jsonResponse(
              { error: { message: "Someone else saved version 2 while you were editing." } },
              409,
            )
          : jsonResponse(ADMIN_RESPONSE),
      ),
    );
    render(<AdminDelayBandsPage />);
    fireEvent.change(await screen.findByLabelText("Band 2 label"), { target: { value: "Late" } });
    fireEvent.click(screen.getByRole("button", { name: "Save as version 2" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Someone else saved version 2");
  });
});
