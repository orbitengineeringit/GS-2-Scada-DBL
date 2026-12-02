---
name: scada-ui-engineering
description: Designs and validates accessible responsive premium blue-white SCADA interfaces in React TypeScript, including animated SVG overhead water tanks, radial level gauges, live trends, history tables, alerts and polished DBL Gandhisagar project branding. Use for frontend components, UX, themes, motion and mobile visual QA.
---

# SCADA UI — Senior Product Designer + Frontend Engineer Protocol

**Read:** `PRD.md` §§2–4,8–9,12 and `docs/REFERENCE_MAP.md`. Use screenshots supplied by the user as inspiration while creating original implementation.

## Workflow

1. Define typed design tokens for light and dark themes, state colors, spacing, shadows, content widths and typography.
2. Build reusable, fully responsive primitives: AppHeader, StatusBadge, OHTMiniatureSvg, TankProcessSvg, RadialLevelGauge, MetricTile, EventTime, SensorQuality, ChartPanel, DataGrid, DateFilter, ExportDialog.
3. Connect these to the **shared normalized sensor state**; do not create component-level random sensor numbers or ad hoc timers.
4. Build routes in PRD order and verify 360/768/1440 screenshots; adjust actual visual defects before moving on.
5. Test empty, loading, LIVE, STALE, OFFLINE, BAD QUALITY, DEMO and alarming states independently.

## Visual criteria

- Premium blue/white municipal-water aesthetic, low-noise gradients, spacious credible control-room information hierarchy.
- Accurate branding `Dilip Buildcon Limited`, `Gandhisagar Package`, `District Neemuch`; no old logo/text copied blindly, and exact external logos only from approved asset files.
- Dashboard main OHT hero; 12 individual radial gauge cards; detail default `Process`; chart and alarms/history screens with functional filters.
- An SVG tank water surface follows **valid LT percentage**. Water/pipe movement follows valid measured flow. Stale telemetry freezes/stops effects; no fantasy PT gauge/FCV.
- Status text + symbol + color. Never put green LIVE label next to a metric with bad quality.
- Compelling mobile version: legible tank diagram rearranged vertically, good touch targets, no sideways scroll, correct chart labels and date-range dropdown sizes.
- Reduced-motion media query, high contrast, responsive headings and tabular numeric readouts.

## Performance criteria

- Store live data by OHT and memoize per-OHT selectors/cards.
- `React.lazy` chart-heavy routes and data tables, prefetch sensible route shells.
- SVG tank transitions through CSS transform/height with controlled state, avoiding expensive full-layout reflows.
- Charts cap points; pause subscriptions while route isn't active where appropriate.

## Visual review gate

Use Playwright desktop (1440px) and phone (360px) screenshots and inspect for overlap, clipping, inconsistent colors, too-small fonts, mobile scrollbars and chart legends. Produce an honest fix list before declaring any page visually finished. Test 200% browser zoom and a keyboard-only interaction pass.
