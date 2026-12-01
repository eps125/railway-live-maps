import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
// 2026-12-01 (train panel redesign): Overpass, self-hosted so no visitor's browser contacts a
// font host. Latin only; the panel's place names are British.
import "@fontsource/overpass/latin-400.css";
import "@fontsource/overpass/latin-600.css";
import "@fontsource/overpass/latin-700.css";
import "@fontsource/overpass-mono/latin-500.css";
import "@fontsource/overpass-mono/latin-600.css";
import "./styles.css";
import { applyTheme, readStoredTheme } from "./theme.js";

// Paint a remembered light choice before the first render, so the page doesn't flash dark;
// `App` puts it back to dark once it knows the visitor lacks `site.light_mode`.
applyTheme(readStoredTheme());

const container = document.getElementById("root");
if (!container) {
  throw new Error("#root element not found");
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
