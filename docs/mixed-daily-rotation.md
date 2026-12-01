# Mixed daily rotation

This branch starts from verified GitHub main `660c9d5` (including #130) and merges
the protected release `6060fda` before adding the new rotation. Main alone lacked
shipped V7/V8 tuning, quick recovery, controls, one-lap practice, exact-post shares,
post-bound preview and compact results. Those release features are preserved.
The user's clean local prototype branch at `481db40` is unchanged.

## Calendar and versions

`mixed-daily-v1` repeats one full UTC week, anchored to Monday, December 7, 2026.
The anchor selects weekdays; it is **not** a deployment/activation date.

| UTC weekday | Scheduled family                              | Generator                |
| ----------- | --------------------------------------------- | ------------------------ |
| Monday      | Normal current course                         | `linked-circuits-v8`     |
| Tuesday     | Cloverleaf                                    | `playground-circuits-v2` |
| Wednesday   | Ridge switchbacks                             | `playground-hybrid-v3`   |
| Thursday    | Accordion                                     | `playground-circuits-v2` |
| Friday      | Normal current course                         | `linked-circuits-v8`     |
| Saturday    | Figure eight, with a grade-separated crossing | `playground-circuits-v2` |
| Sunday      | Lobe and hook                                 | `playground-hybrid-v3`   |

Each complete week deliberately has two familiar days, three technical playground
days and two flowing hybrid days. Neighbors have different families, including
the Sunday/Monday seam. Date/subreddit-derived seeds vary dimensions, rotation,
curvature, elevations and eligible gaps. There is no family picker in the game;
this is a daily calendar. Word-seed practice retains the current linked generator.

All newly scheduled versions use the **already shipped** quick-recovery scored
runtime (`fixed-step-v10` / `quick-recovery-v1`), never a new physics
implementation. Retained playground V1 and hybrid V1/V2 remain on their original
runtime for exact reconstruction. Normal V6/V7/V8 version dispatch is unchanged.
The earlier experimental respawn-threshold candidate is not included.

Spiral escape is excluded: twelve independently seeded bounded searches found
no eligible route under current recovery and the unchanged quality gates.
Folded eight and trefoil could pass, but initial six-week trials depended heavily
on repeated common reserves (most folded-eight primaries and all sampled trefoil primaries fell back). They are also excluded from ranked rotation rather
than weaken safety/braking checks, repeat those routes, or restore slow recovery.
Their earlier prototype evidence remains explicitly historical, not launch proof.

## Seeded generation and fallback

The family comes from the calendar, not random chance. Candidate search stays
in that family for all 32 structural candidates, with at most 12 driving
assessments per stream (each at most 20 controllers plus replay checks). Curved
hybrids retain their near-straight, runway, crossing and landing checks.

After primary exhaustion, the service tries a dated same-family safety stream,
then its independently audited named safety seed. Neither stage substitutes a
normal course or another family. Every returned geometry must pass the same
quality gates and independent canonical record-creation revalidation. A final
failure leaves the daily unavailable. Seed names, not course hashes or saved
geometry, identify reserves. Wall-clock timing never chooses a candidate.

The fast and cautious driving references must finish safely without recovery;
full throttle must finish slower. Braking opportunities, clean-sector benefit,
readable crests, grounded cornering, landing clearance and ranked replay checks
remain required. The environment is grass countryside, with no water. Scenery
is deterministic, bounded and has no collision or scoring role.

## Activation, pause and immutable history

The standard subreddit moderator setting `mixedDailyCourses` defaults **off**.
Only the authorized r/theDailyLap installation should be enabled after its exact
approved release is installed and checked. A permanent watched CAS journal records
the next UTC day when the enabled setting is first observed. Concurrent requests
share one cutoff. Install/upgrade and the existing five-minute publication check
observe the switch even when today's course already exists. The internal
`DAILY_COURSE_RECIPE` log records the effective `mixedFromDay` (or null while off),
so the operator can verify the cutoff without creating a post or score. If observation is
late, activation is delayed safely; there is no retroactive activation.

Today always stays on its existing route. Existing records are read first and
returned byte-for-byte without generator calls. Existing bindings, posts, scores,
keys, retention and race deadlines are untouched. Even an already-created future
date wins over a new recipe. Primary and reserve share one request-local activation
snapshot. Turning the setting off pauses mixed generation for uncreated dates;
it does not change an already-published course. Observed re-enablement sets a new
next-day cutoff. Settings/storage failures fail closed.

A safe rollback is to disable this switch and retain the reader-capable binary
(or ship a forward fix retaining both version readers). **Do not downgrade to
0.0.20261202 after activation**: its older reader rejects these new generator/runtime
combinations. It does not regenerate/overwrite them, but those new days would be
unavailable on that older binary. Ghost selection remains tied to the frozen day,
challenge/track hashes and simulation/handling tuple; no trace is relabeled across
courses or versions. Existing scores and server-held leader traces remain authoritative. Devvit changes
the webview origin across app versions, so browser-local My best recordings may
not survive an upgrade; no cross-origin localStorage migration is claimed.

## Verification and release sequence

The committed evidence directory records the final six-family schedule. Earlier
playground/hybrid evidence describes prototype recipes, not the scheduled update.
The checks use private in-memory services or local browser fixtures, with no public
test comments, scores, posts, installs or edits to itch/LootLocker.

Reproduction:

```sh
npm run check
npx tsx scripts/mixed-course-report.ts /tmp/mixed-sweep.json 42
npx tsx scripts/mixed-determinism-check.ts /tmp/mixed-engines.json
BASELINE_CHECKOUT=/path/to/approved-release npx tsx scripts/mixed-compatibility-check.ts /tmp/mixed-compatibility.json
CI=1 npx playwright test -c playwright.production.config.ts tests/production/mixed-courses.spec.ts --project chromium --project mobile-chromium --workers=1
```

Browser races enter the built inline splash and click Play through an emulated
Reddit host, then load its requested expanded entry. Native Space or Chromium
touch events drive an actual full fixed-step race. Presentation cadence is
controlled at 20 Hz for repeatability; simulation and replays remain 120 Hz.
Screenshots include start, a racing view, finish and portrait/landscape results.
Physical phones, hosted performance and cross-account public delivery are not
established by these fixtures.

Devvit documents a [30-second maximum request time](https://developers.reddit.com/docs/capabilities/devvit-web/devvit_web_overview).
The report measures generation **plus** record validation and records payload
sizes; local CPU/wall timing does not guarantee hosted latency. Generation is
performed once per date and persisted; ordinary reads do not run the solver.
The [subreddit setting](https://developers.reddit.com/docs/capabilities/server/settings-and-secrets)
is an operational gate, not a player-controlled query.

At preparation time, `0.0.20261202` (#131, exact release `6060fda`) remains pending
Reddit review. No competing version is submitted or withdrawn. First complete
that authorized ghost/winner installation, then promote this tested update through
the protected release branch, submit a new unused exact version, wait for approval,
install in place, verify the public entry, and enable the mixed switch. No new
subreddit installation, backfill, scheduled standalone post or downgrade is needed.

## Final local evidence

- [Six-week sweep](evidence/mixed-daily/six-week-sweep.json): 42 dates,
  42 distinct hashes, six scheduled families, five same-family reserve uses,
  seven crossing courses and two gap courses. All fast reference laps finished
  without recovery. Airtime ranged from 0 to 491 ticks and meaningful braking
  from 4 to 16 lifts. No adjacent families repeat; the smallest normalized
  neighboring silhouette distance was 0.215 (rotation, scale, mirror and route
  direction removed), above the report's 0.1 distinctness check.
- [Cross-engine evidence](evidence/mixed-daily/cross-engine.json): Node 24.22.2,
  Chromium 159 and WebKit 27.2 matched all 42 hashes, accepted attempts and exact
  ranked finish ticks, including reserves.
- [Compatibility](evidence/mixed-daily/compatibility.json): 30 current V8 seeds
  retained byte-identical replay inputs and track hashes against the prior release.
  All six scheduled families round-tripped immutable records and exact-match
  bounded ghosts; changed track identities were rejected. The prior reader
  supported normal V8 and rejected new recipes without regeneration.
- [Crossing visibility](evidence/mixed-daily/camera-audit.json): seven crossing
  courses, 330 sampled camera/car positions at 393×568, no opaque obstruction,
  clear bridge piers/foliage and validated full-width headroom.
- `npm run check`: 582 unit tests, 94 release contracts, all 200 track samples,
  formatting, TypeScript, lint and build passed. The suite exposed an existing
  random-practice seed exhaustion bug: its existing three-word retry loop now
  continues after a known quality failure. Explicit entered words, generation,
  scoring and physics remain unchanged.
- Local generation plus independent record creation measured p95 3.95 s,
  maximum 6.48 s and maximum record size 137,328 bytes during concurrent checks.
  Those wall times include machine contention and are not hosted latency claims.
  Each validation stream stays bounded; no timeout-based recipe choice is used.

Twelve production-built entry tests passed: all six selected families on desktop
Chromium and Pixel 7 touch emulation. Each native-input lap finished once at its
expected ranked time, stayed finished under subsequent held input, submitted once
to the mock, and fit rotated results. The new server log received a final type/lint
check and rebuild after the full suite; it does not affect game assets. Physical Android, hosted runtime cost,
new hosted scores/ghosts and cross-account Reddit navigation remain untested.

## Native previews

These are unedited screenshots from the final built entry-point fixtures, not
concept art or screenshots of older prototype routes.

| Family            | Inline post-bound top-down                                  | Desktop race                                                  | Phone race                                                |
| ----------------- | ----------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------- |
| normal            | [Inline](evidence/mixed-daily/normal-inline.png)            | [Desktop](evidence/mixed-daily/normal-desktop.png)            | [Phone](evidence/mixed-daily/normal-phone.png)            |
| cloverleaf        | [Inline](evidence/mixed-daily/cloverleaf-inline.png)        | [Desktop](evidence/mixed-daily/cloverleaf-desktop.png)        | [Phone](evidence/mixed-daily/cloverleaf-phone.png)        |
| ridge-switchbacks | [Inline](evidence/mixed-daily/ridge-switchbacks-inline.png) | [Desktop](evidence/mixed-daily/ridge-switchbacks-desktop.png) | [Phone](evidence/mixed-daily/ridge-switchbacks-phone.png) |
| accordion         | [Inline](evidence/mixed-daily/accordion-inline.png)         | [Desktop](evidence/mixed-daily/accordion-desktop.png)         | [Phone](evidence/mixed-daily/accordion-phone.png)         |
| figure-eight      | [Inline](evidence/mixed-daily/figure-eight-inline.png)      | [Desktop](evidence/mixed-daily/figure-eight-desktop.png)      | [Phone](evidence/mixed-daily/figure-eight-phone.png)      |
| lobe-and-hook     | [Inline](evidence/mixed-daily/lobe-and-hook-inline.png)     | [Desktop](evidence/mixed-daily/lobe-and-hook-desktop.png)     | [Phone](evidence/mixed-daily/lobe-and-hook-phone.png)     |

[Rotated phone results](evidence/mixed-daily/results-landscape.png) retain Retry,
the off-by-default ghost choice, Share track and the collapsible standings.

<img src="evidence/mixed-daily/figure-eight-inline.png" width="420" alt="Native post-bound figure-eight preview above Play" />
<img src="evidence/mixed-daily/cloverleaf-phone.png" width="220" alt="Native cloverleaf race on an emulated phone" />
