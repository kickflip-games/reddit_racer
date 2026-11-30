# Unpublished Reddit follow-up

The controls release is separate: release commit 18fd441, submitted version
0.0.20261130. This branch must not be installed or published as that release.

## Sharing and post preview

The inline preview projects the immutable, validated daily course returned for
this post with the existing minimap geometry. It never regenerates from UTC or
from a seed. Unavailable or mismatched records hide the preview and preserve Play.
The complete schematic and finish marker appear above Play, including short
inline views; this adds no Three.js scene or model downloads to the splash.

Daily results share their dated Reddit post using the native share sheet with no
seed data. Seeded starts and results share the exact seed, supported generator,
and SHA-256 course hash captured before the attempt. The existing native
same-post splash/expanded handoff is retained; its temporary storage is consumed
once and expires after 120 seconds. Unknown versions, malformed payloads and hash
mismatches fail closed with an unavailable message, never a replacement course.
Native payloads remain within Reddit's documented 1,024-character limit:
https://developers.reddit.com/docs/guides/logged-out-users

No challenge post is created. The share sheet is a player action, not a claim
that a message was delivered. Copy seed remains an honest fallback. Archived
daily links preserve the stored course subject to existing record retention;
expired records remain unavailable rather than loading today's course.

## Seed leaderboards: design only

Use a separate Redis namespace keyed by canonical course identity (generator,
SHA-256 geometry and compatible simulation/handling versions), never the daily
board. Lazily create after the first server-accepted finish; retain one best time
per Reddit user with existing tie ordering and validated replay rules. Hash the
canonical serialization rather than concatenate ambiguous seed strings. Reuse
server replay validation and bounded leaderboard reads; bound challenge creation
per user and apply a documented retention window (proposed 90 days after last
valid finish). Repeated shares must reuse the same identity without creating a
post or board; idempotent session receipts must not submit twice. This requires
storage, abuse, retention and concurrency tests before implementation/deployment.

## Optional ghost: design only

Results offer Off (default), Leader or My PB, with one selected option applied on
the next explicit Retry. No selection starts or controls a race. Render exactly
one semi-transparent car, using the existing personal ghost visual. No path,
trail, tyre mark or breadcrumb effects. Do not restore an enabled preference by
default. Ghosts must never affect physics, camera, score or replay.

Derive the leader's bounded trace on the server from the exact accepted replay,
not uploaded client positions. Store/reference it atomically with the winning
leaderboard entry and canonical course/runtime identity. Return no leader ghost
for a legacy leader without a trace; never substitute the second-place driver.
Use existing tie ordering. Snapshot the selected record for each new attempt;
subsequent standings changes cannot replace a car mid-race. Reject missing,
invalid, stale, oversized or incompatible traces gracefully. Required tests:
ties, simultaneous improvements, atomic winner/trace consistency, retry snapshots,
legacy/malformed data and versions, Off default, one-car/no-trail rendering, and
identical race/replay output with each selection. This is not implemented here.

## Delivery limits

Local production-entry tests emulate Reddit host messages and Android touch.
They do not establish native share delivery between real Reddit accounts,
physical keyboard/device behavior or a public preview of this unpublished build.
No public challenge posts or leaderboard test entries are authorized or needed.

## Verification on the Personal Laptop, 2026-11-30

- TypeScript, ESLint, changed-file Prettier and production build passed.
- Three exact-share unit cases passed (including retained v3 geometry).
- 32 Chromium desktop/Pixel 7 emulation sharing/history browser cases passed.
  Two original assertions used the obsolete label `Seed`; corrected to the
  existing `Track seed` label and reran both cases successfully.
- Five production-entry Android emulation cases passed: three post-preview
  sizes (320×280, 640×320, 393×851), an archived daily touch finish and dated-post
  recipient launch, and a seeded touch finish/result share/recipient launch.
  The seeded results were checked at 320×568 and 851×393 after date rollover;
  the final rerun also cleared the earlier share message before results sharing,
  proving a fresh native message was emitted. Daily results were also checked
  after rotation at 393×851 and 851×393. This exposed and fixed a short-landscape
  overflow: Share track and the other secondary actions now precede the archived
  race message/standings, directly after Retry. Ten relevant desktop/mobile
  browser cases passed again after moving the actions.
- All 93 release guards passed, including absence of itch/LootLocker code in
  Reddit source and built artifacts. Server, shared physics/generator/replay,
  Devvit configuration, dependencies and lockfiles remain unchanged.
- Screenshots in ignored `test-results/`: `post-preview-*.png`,
  `share-result-*.png`, and `daily-share-result-*.png`.
- No public posts, installations, score writes or follow-up publication occurred.
  The separately submitted controls version 0.0.20261130 remains pending review;
  the installation was 0.0.20261128 at the last check.

Separate itch copy patch: branch `fix/itch-standings-copy`, commit `270a4c4` in
`../daily-lap-itch-copy`. It removes the leaderboard subtitle and the PB tooltip's
ranking disclaimer only. Mock-configured production build, types and lint passed;
three read-only mocked standings smoke checks passed at 1280×720, 393×851 and
851×393. Source/bundle scans found no removed replay-verification/ranking wording
in the itch artifact. This copy patch and its mock build have not been uploaded.
The live itch worktree remains at 528cd03.
