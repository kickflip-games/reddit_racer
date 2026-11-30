# Playground course evaluation

The forecast compares the same 30 consecutive UTC days, December 2–31, 2026,
for subreddit seed prefix `daily:t5_kyc33w:`. It compares the retained
`linked-circuits-v6` generator against `playground-circuits-v1` using the local
game build and its ranked physics.

## Previews

Each sheet pairs the two routes at a common physical scale and includes
elevation, speed, released inputs, air segments and automatic recoveries.

- [December 2–7](evidence/experimental-courses/comparison-01.png)
- [December 8–13](evidence/experimental-courses/comparison-02.png)
- [December 14–19](evidence/experimental-courses/comparison-03.png)
- [December 20–25](evidence/experimental-courses/comparison-04.png)
- [December 26–31](evidence/experimental-courses/comparison-05.png)

[Braking, airtime and curvature overview](evidence/experimental-courses/comparison-metrics.png)
and [shape comparisons](evidence/experimental-courses/similarity-comparison.png)
summarize the full month.

Gameplay-camera previews pair the same dates in the local browser build.
The [first](evidence/experimental-courses/gameplay-01.jpg),
[second](evidence/experimental-courses/gameplay-02.jpg) and
[third](evidence/experimental-courses/gameplay-03.jpg) sheets cover all 30
paired days.

The December 7 trefoil took 40.033 s when its ranked input tape was driven
through touch events in a 393 × 568 browser viewport. The narrower camera view
kept the underpass and landing visible.
[Trefoil underpass](evidence/experimental-courses/gameplay-trefoil-underpass.png) ·
[Trefoil flight](evidence/experimental-courses/gameplay-trefoil-flight.png)

The December 3 cloverleaf was driven from the gameplay camera with a keyboard
in 42.158 s and three landings. The second apex was readable in time to brake
from 96 to 59 km/h and accelerate into the next landing. A later release at
104 km/h still led to a brief off-road slowdown.
[Cloverleaf woodland](evidence/experimental-courses/gameplay-cloverleaf-woodland.png) ·
[Cloverleaf result](evidence/experimental-courses/gameplay-cloverleaf-manual-result.png)

Accepted input tapes also completed the December 2 accordion, December 4
figure-eight and December 8 spiral escape through the browser's normal
keyboard controls. Across the 30 routes, the number of trees rose from 56 to
180 per course on average, and bushes rose from 113 to 250. The mobile
chase-camera audit found zero opaque obstructions at 924 edge and center
positions across the 22 overpasses.
[Camera audit](evidence/experimental-courses/gameplay-camera-audit.json)

Physical-device playtesting remains pending.

## Results

All 30 daily seeds generated distinct, valid primary routes in both versions.
All five input strategies finished all 60 courses. The strongest controlled
strategy finished every lap with zero recoveries.

| Metric                                            | Current v6 | Playground v1 |
| ------------------------------------------------- | ---------: | ------------: |
| Route length, median                              |      759 m |         819 m |
| Footprint bounding-box diagonal, median           |      308 m |         300 m |
| Always hold lap, median                           |    35.24 s |       48.15 s |
| Best controlled lap, median                       |    29.20 s |       38.26 s |
| Paired time saved by control, median              |     6.63 s |       10.21 s |
| Time saved in sectors clear of recoveries, median |     0.41 s |        6.40 s |
| Days faster in those sectors                      |      17/30 |         30/30 |
| Meaningful braking events, median                 |          5 |            14 |
| Throttle held / released, median                  |  87% / 13% |     76% / 24% |
| Longest held input stretch, median                |     7.48 s |        3.40 s |
| Automatic recoveries on always hold, median       |          2 |             1 |
| Clean flights per controlled lap, median          |          0 |             3 |
| Airborne time per controlled lap, median          |     0.00 s |        2.09 s |
| Days with a clean controlled flight               |       7/30 |         30/30 |
| Elevated crossings / days with a crossing         |      5 / 5 |       22 / 14 |
| Maximum projected lobes                           |          2 |             4 |
| Closest shape match, median distance              |      0.018 |         0.094 |
| Consecutive days, median shape distance           |      0.330 |         0.754 |

The typical controlled lap is about nine seconds longer. Tighter corners
account for more of the route even as the physical footprint shrinks. The
portion of road with curvature above 0.04 per metre rose from 4.9% to 22.4%.
The trial's conservative strategy took 54.35 s at the median. The late
stopping-envelope strategy took 39.43 s and beat the searched strategy on six
days, leaving room to refine the release timing. The recovery-free paired gain
was positive across all 30 days and covers 92.2% of the trial's measured
sectors.

The trial uses continuous hills. Median flight duration was 0.67 s, and the
longest measured flight on a controlled lap lasted 0.93 s. The five accepted
layout families appeared between four and ten times each. The smallest
full-width bridge headroom among the 30 routes was 7.13 m.

The first 400-seed trial exposed two bounded primary failures. The tightened
braking and airtime checks and the reserved alternate-family search changed
six of the 30 routes. In the final 400-seed run, 399 passed on their primary
seed. One word seed exhausted its candidates and used the validated
deterministic reserve. All 400 accepted routes had airtime and replayed
without a fast-line recovery. The smallest bridge clearance was 7.05 m.
All 20 repeat samples reproduced their exact serialized tracks. Node,
Chromium and WebKit agreed on geometry hashes and ranked finish ticks for the
30 daily seeds.

[Forecast metrics](evidence/experimental-courses/forecast-summary.json),
[stress-test metrics](evidence/experimental-courses/stress-summary.json) and
[cross-engine checks](evidence/experimental-courses/determinism.json) record
the measurements.

## Measurement

Each course runs five strategies from an identical standing start. The hold
strategy keeps the input down. The other strategies use the production search
tape, conservative curvature lookahead, or one of two stopping-envelope
timings. The fastest controlled lap prioritizes fewer recoveries and then
elapsed time. The production search tape is also replayed by the verifier.

A brake event requires 12 ticks of grounded, moving deceleration with the
button released. Pulses separated by at most half a second are grouped into a
single event. Throttle time measures raw held input. To measure the advantage
outside recoveries, the comparison sums the time difference over shared 25 m
sectors, excluding each recovery sector and its successor from both laps.
This leaves the speed and runoff costs of taking corners too fast in the
comparison.

A clean flight in this report spends at least 0.10 s airborne, clears the road
by at least 5 cm and lands on the road without a recovery. The raw flight
profiles also keep shorter and off-road events. A lap recovery is an
automatic physics rescue after leaving the drivable route.

Curvature uses 256 equally spaced samples per lap. Projected lobes count
bounded regions in plan view. The driving route remains a single ordered road.
The shape distance uses 64 equally spaced samples, centers each lap and
normalizes its radius. It aligns rotation and checks both directions, mirroring
and discrete start positions. A lower distance means a closer plan-view match.

## Reproduce locally

```sh
npx tsx scripts/experimental-course-report.ts compare /tmp/course-evaluation
python3 scripts/render-experimental-course-report.py \
  /tmp/course-evaluation/comparison.json /tmp/course-evaluation/plots
npx tsx scripts/experimental-course-report.ts stress /tmp/course-stress 400
npx tsx scripts/crossover-render-check.ts \
  /tmp/course-evaluation/comparison.json /tmp/course-evaluation/camera-audit.json
```

With `npm run dev:local` serving the game, capture the paired gameplay previews
with `npx tsx scripts/capture-experimental-courses.ts /tmp/course-captures`.

The plotting command requires Matplotlib and NumPy. The stress sweep alternates
between two daily seed prefixes and named word seeds. It checks canonical
serialization, replay finish parity, deck headroom and recoveries, and repeats
generation for every twentieth seed and for the fixed reserve. Generation times
in the local stress evidence include concurrently running shards.
