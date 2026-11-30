# Hybrid course preview

Three local samples combine longer, fast arcs and taller ridges with technical
corners, short playable crests, and grassy woodland clearings. The ridge route
adds a canonical gap. The folded eight carries one road deck over another.
The hybrid is a separate preview recipe. It can be loaded locally as a daily
fixture with ordinary race controls.

| Seed date (UTC) | Sample            | Length | Searched lap | Key feature                           |
| --------------- | ----------------- | -----: | -----------: | ------------------------------------- |
| Dec 6, 2026     | Ridge Switchbacks |  946 m |     40.958 s | 8.48 m gap with 1.23 s flight         |
| Dec 5, 2026     | Folded Eight      |  934 m |     37.717 s | Overpass with 8.59 m minimum headroom |
| Dec 2, 2026     | Lobe and Hook     |  883 m |     42.183 s | 80 m continuous sweeping arc          |

The three seeds' median continuous sweeping arc measured 151 m in the
linked-circuit generator, 3 m in Playground, and 67 m in the hybrid.
The ranked simulator measured 10–15 braking events per hybrid lap across
these seeds. All three tested input strategies cleared the Ridge Switchbacks
gap. The searched lap cleared the landing lip by 0.95 m and recorded four
clean flights across the lap.

[Gameplay previews](evidence/hybrid-courses/gameplay-samples.jpg) ·
[Gap takeoff and landing](evidence/hybrid-courses/gameplay-gap-sequence.jpg) ·
[Comparable seed metrics and hashes](evidence/hybrid-courses/examples-summary.json)

## Seed sweep

The local sweep tried 60 consecutive daily-shaped seeds from December 2, 2026
through January 30, 2027 UTC. Fifty-seven generated distinct routes with exact
canonical serialization and ranked replay verification. Three seeds exhausted
the bounded candidate budget. Six sampled seeds produced byte-identical tracks
and matching input tapes on rerun.

Across accepted routes, the median searched lap took 38.28 s, with 12 braking
events, a longest held stretch of 7.52 s, and 2.47 s of airtime. Speed control
saved 5.52 s per lap at the median and 2.63 s after excluding each recovery
sector and its successor. That latter advantage was positive on all 57
accepted routes. The searched and independently timed lookahead policies
finished every accepted route without a recovery.

All three strategies landed all 16 canonical gaps. Gap widths ranged from
7.65 to 9.70 m, and the smallest searched clearance at a landing lip was
0.82 m. The 12 overpasses had at least 7.15 m of full-width headroom.

[Sweep metrics and failed seeds](evidence/hybrid-courses/sweep-summary.json)

## Reproduce

```sh
npx tsx scripts/hybrid-course-report.ts /tmp/course-hybrid 60
```

The command writes the sweep summary and the three canonical sample tracks
with speed traces, input transitions, airborne events and landing measurements.
The routes were driven from a common standing start in a 120 Hz simulation.
The independent policy uses a stopping envelope built from upcoming curvature.

Node, Chromium and WebKit produced identical canonical hashes and ranked
finish ticks for the 30 December seeds. See the [cross-engine results](evidence/hybrid-courses/determinism.json).

```sh
npx tsx scripts/experimental-determinism-check.ts /tmp/hybrid-determinism.json hybrid
```
