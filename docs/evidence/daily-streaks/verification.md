# Daily streaks and native Journeys verification

Verified on Avi's Mac on 2026-12-07, from isolated branch `feature/daily-streaks-journeys`, based on `a13775f` (`release/daily-lap`). PR: [#137](https://github.com/kickflip-games/reddit_racer/pull/137).

Feature commits are independent:

- `099f103` — verified daily streaks. Tested in a detached worktree without the Journeys changes: types, 26 targeted streak/ranked/storage tests and production build passed.
- `77e866f` — native daily Journeys. Its complete patch applied cleanly with Git's three-way application to `a13775f` without streaks. In that isolated worktree, types, four Journey/native-SDK tests and production build passed.
- The acceptance/evidence commit combines the browser tests and screenshots; it is not needed to ship either feature alone.

## Checks

| Check                            | Result                                                                                                                                                                                                                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run test:types`             | Passed                                                                                                                                                                                                                                                                               |
| `npm run lint`                   | Passed                                                                                                                                                                                                                                                                               |
| `npm run format:check`           | Passed                                                                                                                                                                                                                                                                               |
| `npm run test:unit`              | **608 unit tests + 96 release/contract tests passed**, zero failures/skips                                                                                                                                                                                                           |
| `npm run tracks:check`           | Passed; no track/physics/procgen changes                                                                                                                                                                                                                                             |
| `npm run build`                  | Passed; existing chunk-size/dynamic-import warnings remain                                                                                                                                                                                                                           |
| GitHub PR CI                     | Passed for feature commits; final acceptance commit is checked separately in the PR                                                                                                                                                                                                  |
| Real pinned SDK HTTP integration | Passed: native STARTED/COMPLETED headers only on accepted events; completion requires a stored verified receipt; anonymous/wrong-account/forged-journey and missing-receipt requests fail closed; duplicate starts suppressed; analytics exception/denial emits no completion header |
| Production browser cases         | **32 distinct cases passed** across the regression run and targeted reruns, on desktop Chromium and Pixel 7 Chromium                                                                                                                                                                 |

Browser coverage: eight home/settings viewport cases (320×568, 412×839, 1280×800, 640×360 in both projects); six ranked-ghost cases including original-day rollover, immutable snapshots and actual full laps; ten inline/share-entry cases; eight streak/Journey cases covering touch-driven verified completion, ordered milestones, reduced motion, abandonment/retry, analytics outage, anonymous, archive and practice exclusions. The final full-lap screenshots also assert that the existing leaderboard still renders the verified self row.

The first broad regression run exposed two existing test-harness problems: presentation assertions still located sharing buttons in Settings even though the release HTML already places them on the card, and a fixed synthetic touch point activated Practice when the landscape results appeared before touchEnd. Only those tests changed: assertions match the existing layout and the touch point avoids result controls. All nine affected cases passed on rerun. No product sharing, input, ghost or leaderboard behavior changed.

## Screenshots

These are screenshots of the **built production client with mocked API responses**, not live Reddit installs or ingested analytics. A replay is driven through the actual input/simulation and the mock submission route re-verifies it with the authoritative replay runner. Home starts at a three-day account streak and verified results show four. Images were visually inspected; results capture waits for the existing reveal transition to finish. Badge, primary action and ghost selector fit without card scrolling.

| View                       | Screenshot                                    |
| -------------------------- | --------------------------------------------- |
| Home, 320×568              | [Mobile home](mobile-chromium-home.png)       |
| Verified results, 320×568  | [Mobile results](mobile-chromium-results.png) |
| Home, 1280×800             | [Desktop home](chromium-home.png)             |
| Verified results, 1280×800 | [Desktop results](chromium-results.png)       |

## Release status and limits

Code is ready for review. [Journey map/setup](../../devvit-journeys.md) documents the **required Reddit map approval and app allowlisting**, receipt statuses and native Games tab signaling. Approval/allowlist status, actual hosted Redis transactions/authentication, actual ingestion and Games tab updates on published Reddit clients remain unverified. Browser coverage here is Chromium, not iOS Safari. Streak storage/retry and prolonged-outage recovery limits are in [daily streaks](../../daily-streaks.md).

No upload, installation, playtest deployment, publish, release dispatch, merge, Devpost submission or live-app replacement was performed. The separate course-only **0.0.20261206** review remains untouched. No physics, procgen, ghost implementation or leaderboard transaction changes.
