import { useEffect, useState } from "react";

export type Route =
  | { name: "landing" }
  | { name: "map"; slug: string }
  | { name: "editor"; slug: string }
  // A bare `/editor` with no slug — nothing to load; App.tsx redirects this to the landing page.
  | { name: "editorPicker" }
  | { name: "login" }
  | { name: "adminHub" }
  | { name: "adminMaps" }
  | { name: "adminAuditLog" }
  | { name: "adminAccess" }
  | { name: "adminUsers" }
  | { name: "adminTdBoundaries" }
  | { name: "adminBerths" }
  | { name: "adminBerthQuery" }
  | { name: "adminBerthSteps" }
  | { name: "adminBerthExplorer" }
  | { name: "adminSClass" }
  | { name: "adminMaintenance" }
  | { name: "adminOutages" }
  | { name: "adminDelayBands" }
  | { name: "adminUserTypes" };

/** Minimal hand-rolled router for the small set of route shapes this app needs (`/` the Milestone
 * 30 map-list landing page, `/map/:slug` the public map, `/editor/:slug` the Milestone 11/12
 * editor for a given map, `/rlm-login` and `/admin/users` added in Milestone 29, `/admin/
 * td-boundaries` added in Milestone 39, `/admin/berths` and `/admin/berths/query` added in
 * Milestone 51) — deliberately not `react-router-dom`, matching this repo's established
 * "hand-roll over dependency" style (the STOMP client) for a genuinely tiny routing need. Revisit
 * if the editor ever needs its own sub-navigation. */
export function useRoute(): Route {
  const [pathname, setPathname] = useState(() => window.location.pathname);

  useEffect(() => {
    const onPopState = (): void => setPathname(window.location.pathname);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  if (pathname.startsWith("/rlm-login")) return { name: "login" };
  if (pathname.startsWith("/admin/user-types")) return { name: "adminUserTypes" };
  if (pathname.startsWith("/admin/users")) return { name: "adminUsers" };
  // Milestone 83.
  if (pathname.startsWith("/admin/maps")) return { name: "adminMaps" };
  if (pathname.startsWith("/admin/audit-log")) return { name: "adminAuditLog" };
  // Milestone 84.
  if (pathname.startsWith("/admin/access")) return { name: "adminAccess" };
  if (pathname.startsWith("/admin/td-boundaries")) return { name: "adminTdBoundaries" };
  // Milestone 97a.
  if (pathname.startsWith("/admin/maintenance")) return { name: "adminMaintenance" };
  // 2026-10-30.
  if (pathname.startsWith("/admin/outages")) return { name: "adminOutages" };
  // ADR 0023.
  if (pathname.startsWith("/admin/delay-colours")) return { name: "adminDelayBands" };
  if (pathname.startsWith("/admin/berths/query")) return { name: "adminBerthQuery" };
  if (pathname.startsWith("/admin/berths/steps")) return { name: "adminBerthSteps" };
  // Milestone 72.
  if (pathname.startsWith("/admin/berths/explorer")) return { name: "adminBerthExplorer" };
  // Milestone 36c: the S-Class explorer, under the same admin "Berths" hub.
  if (pathname.startsWith("/admin/berths/s-class")) return { name: "adminSClass" };
  if (pathname.startsWith("/admin/berths")) return { name: "adminBerths" };
  if (pathname === "/admin" || pathname === "/admin/") return { name: "adminHub" };

  const editorMatch = /^\/editor\/([^/]+)\/?$/.exec(pathname);
  if (editorMatch) return { name: "editor", slug: decodeURIComponent(editorMatch[1]!) };
  if (pathname === "/editor" || pathname === "/editor/") return { name: "editorPicker" };

  const mapMatch = /^\/map\/([^/]+)\/?$/.exec(pathname);
  if (mapMatch) return { name: "map", slug: decodeURIComponent(mapMatch[1]!) };

  return { name: "landing" };
}

/** Client-side navigation without a full page reload — pushes history state and notifies
 * `useRoute` via a synthetic `popstate` event (the real event only fires on browser
 * back/forward, not on `pushState` itself). */
/**
 * Counts real navigations (`navigate()` and browser back/forward — both arrive as `popstate`).
 * A page that rewrites its own query string with `replaceState` (the playback clock, 2026-09-30)
 * doesn't count, so a component keyed on this remounts only when the visitor actually goes
 * somewhere — not whenever something it wrote to the URL happens to be read back.
 */
export function useNavigationCount(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const onPopState = (): void => setCount((n) => n + 1);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
  return count;
}

export function navigate(path: string): void {
  window.history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}
