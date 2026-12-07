# Monthly daily rotation (draft, not deployed)

The Reddit daily selector uses a date-seeded 30-day running pack, not a weekday
schedule. Shapes repeat as families, but each date gets its own route geometry.
Upcoming packs reshuffle and favor a different featured family. Guest dates can
add vetted types without immediately granting a permanent slot to experimental
families. The first guest, a folded eight, is scheduled for January 17 in this
draft. The long-stem lollipop is new; a two-overpass prototype did not clear
the unchanged validation gates and isn't in ranked generation.

The moderator variation setting is removed. A new installation-local journal
sets the first monthly date to the next UTC day after observation. Old active
mixed dates retain their recipe before that boundary, paused/off installs retain
classic until the boundary, and already-written records of any date take
precedence. There are no physics, replay dispatch, standings, or linked V8 word
practice changes. Do not downgrade to a binary lacking the scheduled readers.

Preview only; the date range isn't a deployment promise. Generate the initial
30 with `node --import tsx scripts/monthly-course-preview.ts /tmp/month.json 30`
and render the boards with
`python scripts/render-monthly-course-preview.py /tmp/month.json /tmp/month`.
To audit the next block independently pass a final argument of 30. Generated
routes independently pass canonical daily-record approval and the fast ranked
replay. A structurally unsuitable or unsafe primary candidate is not used: a
same-date, same-family reserve is preferred, then a date-specific classic rather
than recycling a fixed map. Human play and an actual installed Reddit launch
still need checking before release.

## Park-course additions

The first preview pack is unchanged. The second pack adds Corkscrew Hill
(January 20), Boomerang Gap (January 23), and Braided Bridges (February 3).
Later 30-day packs shuffle one slot per new family into early, middle and late
windows; no family is bound to a weekday. All three remain deterministic
one-lap tracks. A candidate that fails unchanged generation gates is replaced
by a same-date, same-family reserve first.

- **Corkscrew Hill** has an infield mound, a grade-separated summit and a
  descent toward a tight turn. Start staging stays clear of the crossing
  and the mound stays outside the recoverable road envelope.
- **Boomerang Gap** requires a gap on a straight after a meaningful bend;
  clear takeoff and landing are judged by existing replay checks.
- **Braided Bridges** travels beneath the crossing early, then takes the upper
  deck later. Red fascia marks the upper span without changing collision,
  handling or geometry used by the ranked replay.

`node --import tsx scripts/park-course-preview.ts 2027-01-20 /tmp/park.json`
validates one draft date and records geometry, fast replay lifts, flight and
bridge information. Existing saved courses, linked word-seed practice, and
the first preview pack are not altered. No rollout is implied by these
preview dates.

## Freeform track additions

The curated draft adds Paperclip (Feb 6), Lightning Bolt (Feb 8), and Pretzel
(Feb 11). Paperclip and Lightning Bolt recur once per subsequent pack in
slots separate from the park tracks. Pretzel is a curated cameo on Feb 11,
Feb 18 and Mar 21 only: its Feb 18 and Mar 21 primary streams did not pass,
but a unique dated reserve met the unchanged ranked gates on each date.
The first 30-day preview remains unchanged.

Lightning Bolt grows a seeded open chain of varying turn signs, lengths and
radii, then routes the return around the chain's outer envelope. The existing
rounding, structure, seam and quality checks must all pass. Paperclip uses two
opposite hairpins with a short viable crest between them. Pretzel nests a
small curved infield inside a wide outer loop with one separated crossing.
All use the unchanged one-lap handling and replay readers. See the data from
`node --import tsx scripts/freeform-course-preview.ts 2027-02-08 /tmp/bolt.json`.
