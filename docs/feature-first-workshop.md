# Feature-first course workshop

This experiment is opt-in through offline tooling. Public seeds cannot trigger it, and the ranked scheduler, existing practice recipes, and scored physics are unchanged. The workshop graphs are previews, not the ranked calendar.

- Reserve the jump-side bank before adding the remaining footprint, then protect a long run-in and landing during curvature smoothing. Bridge routes reserve local crossing lanes, keep the old crossing headroom and check the order of the two passes. The spiral retains two separated arms rather than requiring a road crossing.
- Keep the structural radius, clearance, start, and signed crossing gates. Keep real safe landing and cautious/fast driving checks. Do not require a minimum of two separate airborne crests or a continuous sweeper in the workshop.
- From an identical race state, delay an existing throttle release by 30 ticks while preserving its duration. A distinct corner contributes evidence only if braking early clears the same exit on-road and late braking causes a road miss, adds measurable corner penalty, or is slower. Exclude jump overlap and accidental airborne comparisons. Require two independent corners and an authoritative replay.

## Reproduce

Run the paired audit on any of `spiral`, `switchbacks`, `boomerang`, `footprint`, `footprintgap`, `under`, `double`, or `fold`:

```sh
npx --no-install tsx scripts/feature-first-audit.ts spiral 70 3200 paired
npx --no-install tsx scripts/feature-first-calendar-check.ts /path/to/daily-lap-feature-first-dated.json
```

On 560 identical candidate seeds, the earlier workshop rules accepted 10 and the combined experiment accepted 59. Switchbacks rose from 2 to 21, bridge boomerangs from 1 to 15, and jump outlines from 1 to 8 (70 raw attempts each). Spirals stayed at 1/70. This does not measure production fallback behavior or player enjoyment. The 30 selected tracks regenerated and had 83 distinct measured braking successes in total. They have not been human-playtested.
