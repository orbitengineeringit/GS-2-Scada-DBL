# Image Reference Map — DBL Gandhisagar WebSCADA

The original screenshots will be supplied to Antigravity by the user. These are design references, **not** source-of-truth telemetry.

| Uploaded image | Relevant screen | Reuse guidance |
|---|---|---|
| `loginpage.png` | **New project Login** | Main Gandhisagar/DBL sunset dam, reservoir, intake, OHT montage and central login-card **style reference**. Rebuild as responsive HTML. Request official logo sources. |
| `Screenshot (7).png` | Existing login concept | Alternate blue-daylight infrastructure landscape and login placement; do not copy prior operator/project labels. |
| `Screenshot (5).png` | Home upper | Brand masthead, old project hero, telemetry summary block as inspiration. |
| `Screenshot (6).png` | Home lower | Old section cards, status/footer; redesign to the 12-OHT workflow. |
| `Screenshot (8).png` | Full old home | Overall whitespace/layout density at zoomed-out view. |
| `Screenshot (1).png` | OHT process (Bichhiya) | Existing silver overhead tank, empty/offline levels, pipes and readings; omit unsupported PT/FCV signals. |
| `Screenshot (9).png` | OHT process (Mohgaon) | Alternative tank water fill and process mimic layout; omit unsupported PT/FCV signals. |
| `Screenshot (2).png` | Trends modal | Realtime/historical tabs, color trend, min-max-avg, rate-of-change, no-data states. |
| `Screenshot (4).png` | Alarm page | Severity summary, filters, alarms table and acknowledge actions. |
| `Screenshot (3).png` | Historical data | Date range, OHT filters, export toolbar and no-record state. |

## Important exceptions

1. Screenshots show older/other SCADA projects. Do **not** copy specific project names, old operator names, sensor counts, alarm numbers or readings.
2. This new project has exactly 12 OHTs; each has LT + chlorine + a flow meter that reports instantaneous flow and totalizer. Do not invent pressure, FCV or pumps.
3. The image `loginpage.png` is a **visual reference**; actual username/password controls must be real HTML elements with accessibility and responsive layout. Do not use whole screenshot as rendered login UI.
4. If an image contains outdated raster text/labels, rebuild clean current DBL Gandhisagar text separately.
5. Deliver original, professional vector-based OHT process drawings, not traced/rasterized old screenshots.
