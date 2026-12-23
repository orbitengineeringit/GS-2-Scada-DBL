# SCADA navigation and first paint

## What ships

- The login route starts the original sunset photo in parallel with the app. A small embedded version of the same photo covers the first frame, even when the full image fails. Home uses the same approach for the dam and station pictures. External fonts no longer block rendering.
- The signed-in layout and dashboard can load while the operator signs in. Only public UI code and artwork are prepared. Authentication still gates the layout, station data and live connection. A direct plant URL skips the login photo.
- Each plant, OHT detail, history and alarms can load separately. Hover, keyboard focus and touch start a likely route early. Signed-in idle time prepares the plant views one at a time. The browser's Data Saver, 2G, offline and hidden-tab signals suppress optional requests when available. Missing deployment files leave a manual reload action.
- WTP reuses the sand and gravel geometry across 16 filter beds. Wave paths use a bounded in-memory cache of drawing geometry. Incoming readings, stale handling, animations and station selection remain independent of that cache. Hidden plant screens do not stay mounted.

## Intake, IPS and OHT navigation after the WTP changes

The live screens now load the history and alarm query provider with the first records or alarm panel. The query cache stays scoped to that mounted station. Upon switching plants the old view releases only its unfinished speculative Intake image requests. Completed public images remain reusable. A new visit retries cancelled requests. WTP starts its existing import once a major Intake surface finishes and loads dialog-only styles with the dialog. The OHT list can prepare both the shared background and the ladder for the first light-theme tank on eligible connections.

The Intake and WTP diagrams reuse static turbine artwork. IPS reuses stationary fittings and skips redrawing the diagram when all displayed inputs are unchanged. Wave sampling reuses the endpoints of straight horizontal and vertical stretches, keeping the original spacing and native SVG tangent measurements at bends. Each motor still has its own state and each station uses its existing live data.

The saved WTP-optimized build is the baseline for this section. Network emulation uses 120 ms latency at 2 Mbps and 35 ms at 30 Mbps. The test visits Intake, WTP, IPS-01, the OHT list and OHT-01 in order. The two production builds were interleaved with three fresh sessions per build and profile. Home directly to WTP is a separate three-session series. Values below are milliseconds, before → after. First visits use the median. Repeat visits use 60 return clicks per build and profile across three sessions, 12 per view. The p95 is the 57th fastest of those 60 clicks.

| Screen or measure | 2 Mbps desktop | 2 Mbps mobile | 30 Mbps desktop | 30 Mbps mobile |
| --- | ---: | ---: | ---: | ---: |
| Home → WTP (separate) | 2383 → 1737 | 1755 → 1717 | 381 → 336 | 320 → 318 |
| Intake → WTP | 595 → 438 | 832 → 632 | 438 → 501 | 424 → 475 |
| Intake first frame | 132 → 128 | 159 → 122 | 162 → 152 | 151 → 142 |
| Intake with images | 3005 → 3058 | 3409 → 3357 | 162 → 152 | 151 → 142 |
| IPS | 191 → 149 | 115 → 111 | 165 → 175 | 138 → 115 |
| OHT list | 74 → 70 | 65 → 69 | 69 → 69 | 68 → 70 |
| OHT list with images | 74 → 70 | 65 → 69 | 69 → 69 | 68 → 70 |
| OHT-01 first frame | 51 → 48 | 46 → 64 | 50 → 46 | 58 → 50 |
| OHT-01 with images | 621 → 109 | 954 → 322 | 88 → 46 | 99 → 50 |
| Sign-in form | 2688 → 2682 | 2684 → 2695 | 344 → 377 | 369 → 335 |
| Home | 228 → 231 | 739 → 696 | 168 → 180 | 157 → 155 |
| Repeat median | 89 → 80 | 80 → 79 | 101 → 89 | 82 → 86 |
| Repeat mean | 155 → 135 | 119 → 118 | 174 → 152 | 127 → 125 |
| Repeat p95 | 436 → 382 | 344 → 313 | 519 → 380 | 342 → 341 |
| Repeat WTP | 362 → 345 | 300 → 290 | 364 → 367 | 325 → 306 |
| Repeat Intake | 89 → 79 | 80 → 79 | 87 → 85 | 82 → 86 |
| Repeat IPS | 169 → 159 | 127 → 125 | 173 → 160 | 133 → 125 |
| Repeat OHT list | 44 → 50 | 40 → 36 | 59 → 47 | 55 → 48 |
| Repeat OHT-01 | 28 → 29 | 23 → 24 | 33 → 29 | 23 → 24 |

The runs are in the local `test-results/navigation-perf` directory. The baseline uses `control`, `reference2` and `reference3`. The new build uses `render`, `render2` and `render3`. Direct WTP runs use `compare*-wtp-*` and `render*-wtp-*`. The interactive report is `test-results/navigation-perf/speed-comparison.html`. It includes all three first visits, separate image response times, repeat timings and screenshots. These timings exclude any wait for a new telemetry sample. Production network, hardware, cache and browser scheduling can produce different results.

All 130 public image files matched byte for byte. The 25 Intake WebPs still total 557,642 bytes. Initial WTP and FluidDetails JS and CSS fell from 174,264 to 167,233 bytes before compression. The previous and new builds use the same original IPS ladder and motor fin paths. A trial that combined these strokes was discarded after it changed edge shading at high zoom.

All 17 controlled visual comparisons passed. Fit checks cover Intake, IPS-01, IPS-07.1, WTP, filter and OHT-01 on desktop and 360 px mobile. Desktop checks repeat at 300% for the same set except the WTP overview. The comparison pins the clock, disconnects telemetry, requests reduced motion and uses software rendering for consistent image sampling. The permitted difference is under 0.1% of pixels with a change above eight intensity steps in any channel. The largest measured difference was below 0.001%. The separate animation, navigation and timing runs use Chrome's default renderer.

## WTP first opening

The overview prepares the equipment dialog and filter guide on demand. It shares vector geometry for the filter drains, pipe fittings, rotors and railings. Chrome counted 10,579 descendants in the desktop WTP overview, down from 12,223. The WTP overview and FluidDetails JS and CSS fell from 194,759 to 174,264 bytes before compression (58,588 to 52,619 bytes with local gzip). The separate detail chunk still needs to load on first use. All 130 image files in the production assets folder matched the saved build byte for byte. The SVG checks also covered CLF and filter equipment at 300%.

When navigation suspends Home, unfinished Home photo requests are cancelled during layout cleanup. The signed-in queue prepares Intake first and bounds idle waits for the following plants. It can prepare the tank gallery and a shared light-mode tank background on eligible connections. A hidden tab, Data Saver, offline state or a reported 2G connection suppresses optional work. Chrome reported 4G during the throttled tests. The extra requests can compete for bandwidth on real devices that also report 4G over a slow link.

The table compares the saved production build immediately before the WTP changes with this build. Each cell is in milliseconds, before → after. Each first visit uses the median of three fresh Chrome sessions at 1440 × 900 or 360 × 800. Home → WTP uses a separate set of three sessions. The normal path starts with one second on Home, then Intake, WTP, IPS, the OHT list and OHT-01. Repeat statistics come from the 20 return clicks in the full run of each profile.

| Screen or measure | 2 Mbps desktop | 2 Mbps mobile | 30 Mbps desktop | 30 Mbps mobile |
| --- | ---: | ---: | ---: | ---: |
| Home → WTP | 3770 → 2383 | 3209 → 1755 | 360 → 381 | 365 → 320 |
| Intake → WTP | 1019 → 472 | 929 → 793 | 514 → 440 | 417 → 384 |
| Intake frame | 131 → 128 | 136 → 170 | 147 → 156 | 138 → 141 |
| Intake with images | 2908 → 3030 | 3448 → 3418 | 147 → 156 | 138 → 141 |
| IPS | 151 → 236 | 101 → 138 | 140 → 178 | 119 → 109 |
| OHT list frame | 146 → 68 | 301 → 81 | 64 → 67 | 63 → 55 |
| OHT list with images | 853 → 68 | 820 → 81 | 64 → 67 | 63 → 55 |
| OHT-01 frame | 105 → 47 | 198 → 45 | 48 → 46 | 44 → 44 |
| OHT-01 with images | 951 → 1032 | 971 → 923 | 92 → 86 | 133 → 88 |
| Sign-in form | 2695 → 2686 | 2693 → 2678 | 348 → 347 | 345 → 340 |
| Home | 220 → 234 | 741 → 747 | 162 → 167 | 144 → 149 |
| Repeat median | 81 → 86 | 76 → 81 | 83 → 82 | 82 → 82 |
| Repeat mean | 151 → 135 | 118 → 113 | 140 → 145 | 124 → 132 |
| Repeat p95 | 410 → 400 | 336 → 285 | 383 → 343 | 332 → 298 |
| WTP repeat median | 367 → 309 | 331 → 276 | 330 → 322 | 332 → 273 |

Opening WTP after Intake improved in all four profiles. On desktop at 30 Mbps both WTP modules were ready before the direct click, and rendering took 21 ms longer in the updated direct test. At 2 Mbps desktop, the last Intake image took 122 ms longer and IPS took 85 ms longer. The IPS trace showed its code already loaded. Testing one additional idle window of up to 400 ms did not consistently improve Intake, so the extra wait was discarded. Browser scheduling, CPU load and the active equipment on each diagram can change the results. No repeat Intake image transfers were recorded. Recheck on Hostinger with the actual cache and compression settings.

The local offline report `test-results/navigation-perf/wtp-comparison.html` includes individual times, repeat statistics and screenshots. The source runs have prefixes `prior` and `compare` with suffixes 2 and 3 for additional sessions. The direct path adds `-wtp` to the prefix before the network speed.

## Intake and repeat navigation follow-up

The comparison uses the previous optimized build that took about 6.3 seconds for all Intake images. A saved copy was served at the same loopback endpoint as the new production build, in separate Chrome sessions with the test simulator. The runs allow one second on Home after the sign-in and theme checks. Times are from the click, in milliseconds. They include the benefit of any preparation during sign-in. Direct entry, a faster sign-in and a real cellular link can give different results.

| Network and viewport | Intake first frame | Intake including image responses | Mean first frame across 5 views | Repeat median | Repeat mean | Repeat p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 Mbps desktop | 1040 → 131 | 6318 → 2969 | 426 → 230 | 147 → 104 | 203 → 203 | 532 → 551 |
| 2 Mbps mobile | 988 → 149 | 6343 → 3350 | 383 → 298 | 117 → 93 | 147 → 138 | 364 → 345 |
| 30 Mbps desktop | 191 → 159 | 286 → 159 | 209 → 176 | 189 → 89 | 231 → 144 | 582 → 346 |
| 30 Mbps mobile | 254 → 138 | 349 → 138 | 261 → 163 | 115 → 74 | 147 → 123 | 418 → 368 |

At 2 Mbps the first WTP frame took 754 / 1075 ms on desktop / mobile, previously 594 / 413 ms. Giving Intake priority and leaving it sooner leaves less time to prepare WTP. Home took 228 / 673 ms after submit, previously 252 / 543 ms. The 2 Mbps desktop repeat mean was flat and the slowest repeats were still WTP. Each profile has only 20 repeat clicks, so a few slow frames can shift p95. Host load varied, including build activity during the earlier 30 Mbps run. These are indicative local measurements.

On the test connection Chrome reported an effective type of 4g even at a throttled 2 Mbps. On that type, the login page can prepare public Intake code with the dashboard. Three initial images get a head start. The other textures load with limited concurrency while the signed-in layout prepares the next plant. Navigation still works if the hints are disabled. Home aborts unfinished high-resolution photo requests on exit and releases the object URLs. The deployment CSP must continue to allow same-origin fetches and blob images.

The same 25 original Intake WebPs total 557,642 bytes and compared byte-for-byte equal. The tab retains at most 25 public image references so the browser can reuse them across SVG mounts. Repeat image transfer was zero bytes in all four runs. Memory pressure can evict decoded artwork. No readings are stored with these objects. Only the sample age labels subscribe to the one-second clock. Reused number formatters and fewer forced layout passes reduce work when navigating. Changing plant from a scrolled list starts at the top, with station tabs and browser Back left alone.

The comparison files are in the local `test-results/navigation-perf` directory. See `v1-2mbps`, `v1-30mbps`, `final-2mbps` and `final-30mbps` for the JSON measurements. `demo.mp4` and `updated-2mbps/switching.mp4` use separate real-time recordings. The recorder adds overhead. It starts after sign-in and does not capture the login form.

## Handoff for Antigravity

Include all new source files, especially `RecordTabs.tsx`, `RecordClient.tsx`, `WtpDetail.tsx`, `wtpDetail.css`, `FilterGuide.tsx`, `wtpAreas.ts` and the ten WebP files in `apps/web/src/assets`. The optional generator is `node apps/web/scripts/prepare-display-assets.mjs`. A normal build uses the checked-in artwork directly. No new environment variables, packages, server settings, migrations or MQTT changes are needed.

Publish the complete production build together, including `/startup.js`, `index.html` and every Vite chunk. Keep the existing HTML revalidation and compression settings. Do not make arbitrary unversioned images or authenticated responses immutable. Check the deployed login with a cold cache, open each plant and verify the browser loads the new chunks without 404s. Test a tab that was open before deployment as well.

## Earlier optimization results

Each cell below shows the previous build followed by the updated build, in milliseconds. The first five visits are Intake, WTP, IPS, OHT grid and OHT-01. The repeat measurements include both light and dark modes.

| Connection and viewport | Average first visit | Average repeat | Repeat median | Repeat 95th percentile | Sign-in photo lag after card |
| --- | ---: | ---: | ---: | ---: | ---: |
| 2 Mbps desktop | 1491 → 438 | 319 → 254 | 181 → 184 | 1021 → 602 | 2516 → 229 |
| 2 Mbps mobile | 1594 → 422 | 247 → 223 | 151 → 180 | 814 → 571 | 2522 → 252 |
| 30 Mbps desktop | 358 → 346 | 308 → 250 | 146 → 201 | 1027 → 629 | 161 → 0 |
| 30 Mbps mobile | 385 → 293 | 296 → 228 | 164 → 175 | 1103 → 714 | 172 → 0 |

The largest wins were on slow initial connections and the slowest WTP switches. Some shorter switches took longer, including the median repeat in this run. The dashboard itself appeared after sign-in in 291 / 392 ms on the 2 Mbps desktop / mobile runs, previously 224 / 222 ms. At 30 Mbps the corresponding times were 261 / 250 ms, previously 241 / 146 ms. Treat small timing differences with caution given host load and the sample size.

| First view at 2 Mbps | Desktop | Mobile |
| --- | ---: | ---: |
| Intake | 2194 → 1021 | 2207 → 890 |
| WTP | 3330 → 692 | 3741 → 750 |
| IPS | 733 → 270 | 681 → 255 |
| OHT grid | 95 → 118 | 55 → 120 |
| OHT-01 | 1105 → 91 | 1288 → 93 |

Initial Intake artwork remained bandwidth-limited. The last texture response at 2 Mbps was 6323 / 6277 ms after navigation, previously 8030 / 7967 ms. OHT-01 reached its last image response in 933 / 1394 ms, previously 2787 / 3414 ms. The mobile run recorded one cancelled Home station photo after navigation away. The separate Home check verified both photos when staying on the page.

The sign-in card appeared at 2766 / 2777 ms on 2 Mbps, previously 3334 / 3330 ms. The original sunset file is unchanged. The PNG and WebP versions of the DBL mark, wave, OHT gallery and both OHT diagrams matched in dimensions, alpha and all visible RGB values. The small Orbit logo variants use four display pixels per CSS pixel with the originals available at higher densities.

The timings above were captured before a final display guard for the simulator. The initial WebSocket snapshot calls `getFleetSummary()` with the default false demo flag. Home could briefly show a LIVE OHT summary despite simulated tanks. The displayed fleet summary now respects both the server flag and each tank's demo marker on first paint. A real-only update clears the derived marker. The received summary, source selection, telemetry mapping and server behavior are unchanged.

## Local reproduction

Run `pnpm build` first. Both checks use the existing Playwright harness in `scripts/verify_intake.cjs` and an isolated loopback simulator. Supply `CHROME_PATH` and `PLAYWRIGHT_MODULE_PATH` if Chrome and Playwright are outside the default locations.

| Command | Coverage |
| --- | --- |
| `node scripts/verify_navigation_perf.cjs` | 2 Mbps and 120 ms network latency |
| `$env:NAV_MBPS='30'` then `node scripts/verify_navigation_perf.cjs` | 30 Mbps and 35 ms network latency in PowerShell |
| `node scripts/verify_navigation_recovery.cjs` | Failed or delayed photo, data saver, retired route chunk, rapid navigation, socket continuity, records, alarms, reduced motion, all six WTP sections, filter guide, CWR meter and mobile direct entry |
| `node scripts/verify_navigation_visuals.cjs` | Compare the previous production build in `NAV_WEB_DIST` with the current build. Both use a fixed daytime clock, disconnected telemetry and reduced motion. Check the captured diagrams in `test-results/navigation-perf/visuals` for any changes. |

For the WTP comparison run each build three times per connection with distinct `NAV_SERIES` names. Keep the first run at the default five rounds and set `NAV_ROUNDS=1` for the two additional sessions. Use three separate sessions with `NAV_ENTRY=wtp` and `NAV_ROUNDS=1` to time the first visit from Home directly. Clear both variables before resuming the normal sequence. Use `NAV_PROFILE=1` to capture a separate desktop CPU profile of WTP, or add `NAV_PROFILE_ROUTE=ips` to trace IPS. Profiling adds overhead and should stay off for the comparison.

Use `--baseline` or set `NAV_SERIES` to name a run. Set `NAV_WEB_DIST` to serve a saved build instead of the current dist directory, then clear it for the new build. Set `NAV_PROBE=1` to stop after desktop Intake or `NAV_RECORD=1` for separate desktop recordings with FFmpeg on PATH. Leave both unset for the timing runs. Results and screenshots go under `test-results/navigation-perf/`. Review timing distributions on the same hardware. Chrome emulation uses 1440 × 900 and 360 × 800 viewports with external requests blocked. The local Fastify server bypasses Hostinger and Nginx.

The timer starts on the actual click and ends one animation frame after the requested scene acquires a visible width. Loading indicators do not count. The first visit to each of five routes records the last referenced scene image response separately. Four more rotations produce 20 repeat timings per viewport and network profile. Cancellations of off-screen Home photos after leaving Home are logged separately. HTTP image completion does not measure image decoding, telemetry freshness or end-to-end MQTT delay.
