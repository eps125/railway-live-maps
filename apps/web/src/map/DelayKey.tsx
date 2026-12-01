import { delayBandRangeText, type DelayBandConfig } from "@railway/domain";
import { delayStroke, useDelayBandConfig } from "./delayBandConfig.js";

/**
 * Milestone 82: what each delay colour means, shown beside the toggle while it is on. ADR 0023:
 * built from the admin's current bands — each band's name and the minutes late it covers, then
 * "no information" (no report, or off route): a swatch when the admin has given it a colour,
 * otherwise said in words rather than as another swatch that looks the same as every other
 * occupied berth.
 */
export function DelayKey({
  config,
}: {
  /** A configuration to show instead of the one in force (the admin page's preview). */
  config?: Pick<DelayBandConfig, "bands" | "noInfo">;
} = {}): JSX.Element {
  const inForce = useDelayBandConfig();
  const { bands, noInfo } = config ?? inForce;
  return (
    <span className="map-page__delay-key" aria-label="Delay colour key">
      {bands.map((band, i) => (
        <span key={band.id} className="map-page__delay-key-item">
          <span
            className="map-page__delay-swatch"
            style={{ background: band.colour, borderColor: delayStroke(band.colour) }}
            aria-hidden="true"
          />
          {band.label} ({delayBandRangeText(bands, i)} min)
        </span>
      ))}
      {noInfo.colour ? (
        <span className="map-page__delay-key-item">
          <span
            className="map-page__delay-swatch"
            style={{ background: noInfo.colour, borderColor: delayStroke(noInfo.colour) }}
            aria-hidden="true"
          />
          {noInfo.label}
        </span>
      ) : (
        <span className="map-page__delay-key-item">(blue: {noInfo.label.toLowerCase()})</span>
      )}
    </span>
  );
}
