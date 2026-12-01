import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { generateMixedDailyCourse } from '../src/shared/mixed-daily-course';
import { hashTrack } from '../src/shared/track';
const evidence: { rows: { day: string; hash: string; crossings: number }[] } =
  JSON.parse(
    await readFile('docs/evidence/mixed-daily/six-week-sweep.json', 'utf8')
  );
const rows = [];
for (const row of evidence.rows.filter((r) => r.crossings)) {
  const seed = `daily:t5_kyc33w:${row.day}`;
  let result;
  try {
    result = generateMixedDailyCourse(seed, row.day);
  } catch {
    result = generateMixedDailyCourse(seed, row.day, true);
  }
  assert.equal(await hashTrack(result.track), row.hash);
  rows.push({ day: row.day, track: result.track });
}
await writeFile(
  process.argv[2] ?? '/tmp/mixed-camera-fixture.json',
  JSON.stringify({ rows })
);
