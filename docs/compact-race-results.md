# Compact Reddit race results

The finish card keeps one millisecond-precision lap time and the server-confirmed position together. A slower lap labels the position **best rank**, rather than implying that the slower attempt earned that position. An unconfirmed save, missing/stale outcome or practice lap cannot inherit a confirmed rank. Personal-best improvement appears once; the existing leader celebration still runs once per attempt.

Portrait has a full-width Retry followed by a small native Ghost selector. Short landscape places those actions alongside each other. Ghost remains Off initially; the existing Leader / My best selection only applies to explicit Retry. Share track, Practice tracks and expandable Daily standings remain available. The finished HUD timer and top reset are hidden. Touch does not move focus into the result card; keyboard users retain visible focus without focusing an actionable button at the finish. A touch that began on the track cannot activate an action when released over the newly appeared card: pointer actions require a fresh press on the card. This adds no delay to results or Retry.

The new styles are scoped to the Reddit edition and finished card. Scene framing, physics, replay ticks, score authority, course generation, server routes and the separately deployed itch edition are unchanged.

## Rendered comparison

These are actual built-game renders after driving a deterministic lap through native inline Play into the expanded player. Reddit APIs were mocked and the submitted replay was checked locally; no live score was written. Before is release `6fc6b96`, after is this branch. Phone dimensions are Chromium touch emulation, not a physical Android device.

| Viewport            | Before                                                                | After                                                               |
| ------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------- |
| 320 × 568 portrait  | ![Before portrait](screenshots/compact-results/before-portrait.png)   | ![After portrait](screenshots/compact-results/after-portrait.png)   |
| 851 × 393 landscape | ![Before landscape](screenshots/compact-results/before-landscape.png) | ![After landscape](screenshots/compact-results/after-landscape.png) |
| 1280 × 800 desktop  | ![Before desktop](screenshots/compact-results/before-desktop.png)     | ![After desktop](screenshots/compact-results/after-desktop.png)     |

[Slower lap with explicitly labelled best rank](screenshots/compact-results/after-slower-lap.png) · [Expanded narrow standings](screenshots/compact-results/after-standings.png)

## Validation

`tests/production/results.spec.ts` enters via inline Play, drives the unchanged simulation with real keyboard/CDP touch input and checks PB, slower lap, pending save, rejected save and signed-out practice. It covers 320 × 568, 393 × 700, 851 × 393, 960 × 540 and 1280 × 800; expanded standings, exact displayed precision, missing leader data, keyboard focus and held-input single submission are checked. Existing ranked ghost tests cover Off, local PB and Leader snapshots on Retry. Unit tests reject mismatched result identities and stale rankings.

No public UI deployment is part of this patch. Native Android system controls and physical-device rendering remain untested.
