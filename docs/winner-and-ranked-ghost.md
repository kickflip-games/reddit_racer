# Winner comments and ranked daily ghosts — review only

Base: verified GitHub `main` d35bdd6b2cad41e95f369c87dd3167246d9594a7.
This work intentionally excludes other local main commits, itch/LootLocker,
release-branch changes, deployment, existing posts and live scores.

## Daily winner

A scheduler task first becomes eligible at 00:05 UTC, after the existing
three-minute ranked rollover grace. Later five-minute opportunities retry during
the following UTC day only. It selects yesterday internally, reads that day's
registered and permanently bound post, and consumes existing receipt-checked
standings. Empty is terminal; missing posts are skipped; storage/API failures
remain retryable instead of being marked empty. It never creates a post.

The live gate is absent/off by default. There is no browser endpoint or automatic
enablement. A separate explicitly approved operator action would create the
`winnerGateKey(subredditId)` Redis value `{schemaVersion:1, enabled:true,
subredditId:<exact trusted installation ID>, enabledAtMs:<activation UTC time>}`.
The activation UTC date is the earliest eligible race day; enabling this today
cannot announce yesterday or backfill older days. The adapter additionally checks
the existing app/community allowlist and live subreddit identity. Disabling is
`enabled:false`; no gate writes are part of this PR or its tests.

A watched CAS journal reserves the frozen post/copy/unique operation before the
single external comment request (`runAs: APP`). Concurrent workers cannot submit
again. A failed receipt write or lost HTTP reply is recovered by finding the
exact app-authored top-level comment on the exact post. A bounded scan miss stays
uncertain, never permission to repost. Reddit's comment API has no idempotency
key or atomic transaction with Redis: a crash after reservation but before HTTP,
a delayed/deleted comment, or a comment outside the first 100 newest app-authored comments
can require operator investigation. This chooses duplicate prevention over blind
redelivery. Do not clear an uncertain journal without separately checking Reddit.

Copy examples:

> 🏁 2026-11-30 UTC winner: u/Avi — 25.000s. Nice lap!

> 🏁 2026-11-30 UTC joint winners: u/Avi, u/Speed — 25.000s. Nice laps!

Large ties name at most five racers and credit the other joint winners together,
keeping a single short comment. All named accounts come from checked standings;
invalid Markdown/account names fail closed. No extra notifications, pings to
other recipients, standalone posts or repeated result announcements are added.

## Ranked daily ghost

After a completed ranked lap the results offer Off (initial default), Leader or
My best, applied only on the next explicit Retry. Choosing does not drive or
start. Practice keeps its existing behavior. Ranked daily scenes ignore the old
persisted default-on preference and hide the old settings toggle.

The server resimulates the already accepted exact replay with the unchanged
fixed-step rules and samples at most 256 quantized positions, capped at 12 KB.
Optional samples are stored in a separate, bounded sidecar linked to the exact
PB receipt session and replay fingerprint, atomically with the matching personal
best and score using the existing watched transaction and retention. Existing
PB and receipt schemas remain unchanged for older readers/rollback. They cannot accept a
score or alter tie ordering. Legacy records remain readable without ghost data;
damaged optional samples are ignored without invalidating authoritative scores.

Leader reads check the actual first sorted member's PB/receipt/score and stable
board revision; ties use that existing deterministic ordering. A missing trace
for that leader is unavailable, never a substitute second-place ghost. Public
responses contain day, course/hash/runtime identity, ticks and positions only:
no account IDs, session tokens, input tape, receipts or private metadata. The
client independently rejects mismatched hashes, days, versions or invalid points.
The selected record is snapshotted before the attempt and never replaced mid-race.
A real UTC rollover prevents another ranked ghost lookup on the archived course.

My best uses a dedicated local key containing the frozen challenge SHA-256,
track SHA-256 and simulation/handling versions. Existing practice storage stays
unchanged. Older ranked records have only a non-cryptographic fingerprint, so
this implementation conservatively starts a new ranked cache rather than claim
those trajectories match. A faster local time without its matching trajectory
is unavailable rather than relabeling a slower trajectory as best.
Exactly one existing semitransparent car renderer is used, with no line, trail,
collision, shadows, camera coupling or race-authority side effects.

## Verification boundaries

All comments, scores and account roles in tests are mocks. Production browser
checks load the actual built splash, click native Play through an emulated Reddit
host and load its requested expanded game entry. Keyboard and Chromium touch
inputs drive real local races; screenshots cover desktop and phone dimensions.
No public Devvit installation, live comment, live score or physical phone is
used or changed. Native cross-account Reddit delivery and hosted Redis/Reddit
reconciliation cannot be established without a separately authorized private
fixture/deployment. This branch must not be merged or released in this pass.

Official API references:

- https://developers.reddit.com/docs/capabilities/server/scheduler
- https://developers.reddit.com/docs/api/redditapi/clients/RedditClient

## Local results

- Full `npm run check`: 543 unit cases, 91 release contracts, all 200 flat
  track samples, formatting, TypeScript, ESLint and production build passed.
- Targeted score/ghost/winner regression: 54 cases passed; 26 focused
  winner/ghost/storage/visual tests passed (19 new feature cases included in the
  full unit suite).
- Five new production-entry cases passed across desktop Chromium and Pixel 7
  touch emulation. Completed Off, My best and Leader laps produced the same exact
  input replay and authoritative finish ticks. The attempt snapshot survived a
  mocked leader disappearance. Missing/mismatched public samples stayed off.
- Results were visually checked at 320×568, 393×851, 851×393, 960×540 and
  1280×800. A short-landscape clipping failure was fixed by removing a redundant
  label line; the entire native selector now fits without scrolling.
- The explicit mobile midnight case kept its admitted leader/course through
  rollover, then Retry on that archived post used no new ranked session, ghost
  lookup or submission. Four existing daily admission/signed-out/midnight browser
  cases also passed after updating their old default-on ghost assertions.
- Source inspection confirms no edits to shared physics, race rules, generators,
  replay verifier, runtime versions, dependency manifests or release workflows.

Logs are saved in ignored `dist/feature-evidence/`; viewport images are in ignored
`test-results/ranked-ghost-final/` and `test-results/ranked-ghost-mobile-final/`.
These are local/emulated results, not claims about a public or physical-device
release. Uncertain external comment delivery intentionally requires reconciliation
rather than another submit; hosted API delivery was not exercised here.
