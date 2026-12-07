import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const root = process.cwd();
const forbidden =
  /lootlocker|daily_lap_shift_v1|jam-name-form|VITE_LOOTLOCKER|html-classic\.itch\.zone/i;
function files(path) {
  return readdirSync(path, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(path, e.name)) : [join(path, e.name)]
  );
}
test('Reddit source and dependencies retain only the Devvit score service', () => {
  assert.equal(existsSync(join(root, 'src/client/itch')), false);
  for (const p of files(join(root, 'src')).filter((p) =>
    /\.(ts|html)$/.test(p)
  ))
    assert.doesNotMatch(readFileSync(p, 'utf8'), forbidden, p);
  assert.doesNotMatch(
    readFileSync(join(root, 'package.json'), 'utf8'),
    forbidden
  );
  const config = JSON.parse(readFileSync(join(root, 'devvit.json'), 'utf8'));
  assert.equal(config.name, 'the-daily-lap');
  assert.deepEqual(config.permissions, { redis: true, journeys: true });
});
test(
  'production artifacts contain no itch score, nickname or embed code',
  { skip: !existsSync(join(root, 'dist/client')) },
  () => {
    for (const folder of ['dist/client', 'dist/server'])
      for (const p of files(join(root, folder)).filter((p) =>
        /\.(js|cjs|html|css|map)$/.test(p)
      ))
        assert.doesNotMatch(readFileSync(p, 'utf8'), forbidden, p);
  }
);
