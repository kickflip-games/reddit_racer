import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium, webkit } from '@playwright/test';
import { format } from 'prettier';
import { createServer } from 'vite';
import { runReplay } from '../src/shared/replay';
import { hashTrack } from '../src/shared/track';

import { generateMixedDailyCourse } from '../src/shared/mixed-daily-course';
function generate(seed: string, day: string) {
  try {
    return generateMixedDailyCourse(seed, day);
  } catch {
    return generateMixedDailyCourse(seed, day, true);
  }
}
const rows = await Promise.all(
  Array.from({ length: 42 }, async (_, index) => {
    const day = new Date(Date.UTC(2026, 11, index + 7))
      .toISOString()
      .slice(0, 10);
    const seed = `daily:t5_kyc33w:${day}`;
    const { track, quality, diagnostics } = generate(seed, day);
    assert(quality.fastReplay);
    return {
      seed,
      day,
      hash: await hashTrack(track),
      acceptedAttempt: diagnostics.attempts,
      finishTicks: runReplay(track, quality.fastReplay).finishTicks,
    };
  })
);
const server = await createServer({
  configFile: false,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0 },
});
const engines = [`Node ${process.versions.node}`];
try {
  await server.listen();
  const url = server.resolvedUrls?.local[0];
  assert(url);
  for (const browserType of [chromium, webkit]) {
    const browser = await browserType.launch();
    try {
      const page = await browser.newPage();
      await page.route(`${url}determinism`, (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: '<title>Course determinism</title>',
        })
      );
      await page.goto(`${url}determinism`);
      for (const row of rows) {
        const actual: typeof row = await page.evaluate(
          async ({ seed, day, base }) => {
            const [generator, { hashTrack }, { runReplay }] = await Promise.all(
              [
                import(`${base}src/shared/mixed-daily-course.ts`),
                import(`${base}src/shared/track.ts`),
                import(`${base}src/shared/replay.ts`),
              ]
            );
            let result;
            try {
              result = generator.generateMixedDailyCourse(seed, day);
            } catch {
              result = generator.generateMixedDailyCourse(seed, day, true);
            }
            const { track, quality, diagnostics } = result;
            return {
              seed,
              day,
              hash: await hashTrack(track),
              acceptedAttempt: diagnostics.attempts,
              finishTicks: runReplay(track, quality.fastReplay).finishTicks,
            };
          },
          { seed: row.seed, day: row.day, base: url }
        );
        assert.deepEqual(actual, row, `${browserType.name()}: ${row.seed}`);
      }
      engines.push(`${browserType.name()} ${browser.version()}`);
      console.log(
        `${browserType.name()}: ${rows.length} exact hash and ranked replay matches`
      );
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
const output = process.argv[2];
if (output)
  await writeFile(
    output,
    await format(JSON.stringify({ engines, rows }), { parser: 'json' })
  );
