# Curved hybrid course evaluation

Both hybrid versions generated and passed ranked replay verification for the
same 30 daily-shaped seeds, December 2–31, 2026 UTC. The revised version retains
the Folded Eight overpass and Ridge Switchbacks gap on their original sample
dates. The retained version reproduced its recorded hashes on all 30 dates.

[Gameplay comparison](evidence/hybrid-v2-courses/gameplay-curves.jpg) ·
[Gap approach, flight and landing](evidence/hybrid-v2-courses/gameplay-gap-sequence.jpg) ·
[Full comparison data](evidence/hybrid-v2-courses/flow-comparison.json)

All three showcased courses completed with ordinary touch events in a
393 × 568 browser viewport. The Folded Eight audit sampled 42 camera positions
through the crossing and found zero opaque obstructions.
[Gameplay manifest](evidence/hybrid-v2-courses/gameplay-hybrid.json) ·
[Camera audit](evidence/hybrid-v2-courses/gameplay-camera-audit.json)

## Curvature

The chase camera fits roughly 25–36 m of road ahead during play. As a geometric
proxy for that view, the report samples the range of road headings across the
next 30 m every 2 m along each route. A low-heading position has less than
12° of heading change in that window. Near-straight length measures consecutive
road samples with curvature of at most 0.004 per metre.

| Course                           | Longest near-straight, v1 → v2 | Low-heading positions, v1 → v2 |
| -------------------------------- | -----------------------------: | -----------------------------: |
| Dec 2 · Lobe and Hook            |                    64 m → 50 m |                      23% → 18% |
| Dec 5 · Folded Eight             |                   166 m → 46 m |                      46% → 32% |
| Dec 6 · Ridge Switchbacks        |                   128 m → 80 m |                      43% → 37% |
| Dec 9 · former long-hold outlier |                    78 m → 42 m |                      39% → 29% |
| Median across 30 routes          |                   111 m → 46 m |                      38% → 23% |

The Dec 6 longest near-straight outside the jump approach and landing shortened
from 100 m to 42 m. The median 30 m heading span across the full month rose from
20.1° to 25.4°. Median searched laps went from 38.16 s to 38.72 s, braking zones
from 11.5 to 14, and airtime from 2.46 s to 2.00 s. The median braking gain
in sectors clear of recoveries moved from 2.66 s to 1.99 s.

The revised recipe caps runs with curvature of at most 0.005 per metre at
60 m outside the marked jump runway. The complete run containing a gap
approach may reach 105 m. The ranked checks verify the clear landing as
well as the approach.

## Full-throttle checks

The simulator held the accelerator for 10 seconds starting every 20 m, then
allowed the same adaptive driver to resume its normal inputs. A qualifying
trial completed the whole hold and lap with zero recoveries and missed gaps,
under 0.25 s of extra runoff, and under 0.25 s of additional lap time relative
to the reference input. The showcased courses also had 15-second and
20-second holds tested at 10 m spacing.

On the 28 matched dates with clean adaptive reference laps in both versions,
the total qualifying 10-second starts fell from **38 of 952 to 20 of 950**.
Five courses qualified at least once in each version. Starts on the grid can
overlap along the same section. The late adaptive driver recovered once on
each of two revised courses. Their searched replays completed cleanly.

The Dec 9 route went from 17 qualifying 10-second starts to five, 19
15-second starts to zero, and five 20-second starts to zero. The revised
Dec 6 route admitted three 10-second starts, including one that spanned its
gap approach and landing. It admitted zero 15-second holds. Its 8.86 m gap
was crossed in the ranked replay with 1.23 s airborne and 1.24 m of clearance
at the landing lip. The Dec 5 overpass retained 7.50 m of full-width headroom.

## Braking cadence

Skipping one zone at a time on the 28 clean adaptive reference laps found
a median of seven consequential braking zones per lap, with a range of five
to eleven. That is one zone per 5.32 s of lap time at the median. When the
test held through the entire longest interval between those zones, two
revised courses supported at least 10 s of full throttle under the road
and pace thresholds. Four earlier courses did so on the same dates.

[Per-course braking tests](evidence/hybrid-v2-courses/braking-ablation.json)

## Reproduce

```sh
npx tsx scripts/hybrid-flow-report.ts /tmp/hybrid-flow-report month both
npx tsx scripts/hybrid-braking-check.ts /tmp/hybrid-v2-braking.json 30 v2
npx tsx scripts/experimental-determinism-check.ts /tmp/hybrid-v2-determinism.json hybrid-v2
```

Node, Chromium, and WebKit produced identical track hashes and ranked
finish ticks on all 30 revised dates. [Cross-engine results](evidence/hybrid-v2-courses/determinism.json)
