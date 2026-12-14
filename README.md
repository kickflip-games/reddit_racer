# The Daily Lap

A daily arcade time trial for r/theDailyLap. Everyone races the same UTC day's
course, learning where to accelerate and where to slow down. Courses mix fast
sweepers, switchbacks, compact bends and hills, with occasional deliberate jumps
and grade-separated overpasses.

## How to play

Open the race post and start the game. Hold either Shift key, Space, the primary mouse button, or touch to
accelerate; release to brake. The car follows the course, so speed and braking
timing are your controls. The countdown gives each attempt a timed start.

Each timed attempt ends after one valid full lap. Only Retry starts another attempt.
Finish a lap to request a verified result. Ranked results require a Reddit
account and server acceptance of the recorded driving inputs. Retry to improve
your personal best and compare today's standings. Practice mode offers other
courses without ranked results. Sound can be changed in Settings.

Daily races show one translucent Leader ghost by default when a replay exists.
Choose Leader, My best or Off in Settings or after a finish. Changes apply to the
next attempt. A ghost never changes race timing or score; Leader
is unavailable until the current first-place result has eligible recorded data.

## For moderators and reviewers

The app has a custom inline launch screen and an expanded game view. Installation
or upgrade prepares the current UTC day's race post, and a five-minute scheduled
check maintains daily availability. The moderator menu's **Create today's race**
action opens the existing race or creates a missing one. Daily publication is
guarded by app/community checks for r/theDailyLap.

The installation setting **Announce daily winners on their race post** defaults
to off. When explicitly enabled, the app posts one short winner comment on the
bound race post after that day's rollover grace, first eligible at 00:05 UTC.
Ties are credited and empty days skipped. Activation never backfills earlier
days; uncertain comment delivery is reconciled without blind reposting. See the
[winner and ghost notes](docs/winner-and-ranked-ghost.md) for rollout boundaries.

The maintained app is `the-daily-lap`. Keep the existing live service and records
in place while review is pending. Any required cutover must preserve that service
and ensure only one daily publisher is active. Review submission alone neither
installs the app nor creates a race post.

The daily course rotation is always on. It uses a deterministic mix of circuit
families in 30-day packs, with different layouts by date and occasional guest
courses. The rotation begins on the next UTC day after activation; any course
already saved, including today's, keeps its geometry and standings. See the
[monthly rotation and rollout notes](docs/monthly-daily-rotation.md).

## Data and permissions

Reddit identity is used for ranked submissions. Daily courses, race sessions,
verification receipts and per-account leaderboard results are stored in
Reddit-hosted Redis scoped to this app's subreddit installation. The server
replays submitted inputs before accepting a score. A valid replay does not prove
human play. The app uses Reddit's app APIs and Redis; no external fetch domains,
payments or user-action permissions are configured.

## Release and support

The intended launch is an approved **unlisted** app on r/theDailyLap, without an
App Directory listing. The guarded [review workflow](docs/reddit-review-release.md)
uploads an exact version and source for Reddit review. Approval and any later
public installation must be verified separately. This README does not claim that
the new app has been registered, approved or installed.

Report problems to the community moderators or the
[project issue tracker](https://github.com/kickflip-games/reddit_racer/issues).
See [development and validation notes](DEVELOPMENT.md),
[asset licenses](docs/assets.md), and the
[identity and cutover boundaries](docs/app-identity-migration.md).
