import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium, webkit } from '@playwright/test';
import { format } from 'prettier';
import { createServer } from 'vite';
import {
  CURVED_HYBRID_COURSE_VERSION,
  HYBRID_COURSE_VERSION,
} from '../src/shared/experimental-course-version';
import { runReplay } from '../src/shared/replay';
import { hashTrack } from '../src/shared/track';

const variant = process.argv[3] ?? 'playground';
assert(
  variant === 'playground' || variant === 'hybrid' || variant === 'hybrid-v2'
);
const hybrid = variant !== 'playground';
const version =
  variant === 'hybrid-v2'
    ? CURVED_HYBRID_COURSE_VERSION
    : HYBRID_COURSE_VERSION;
const source = hybrid
  ? 'hybrid-course-generator.ts'
  : 'experimental-daily-course.ts';
const exportName = hybrid
  ? 'generateHybridCircuit'
  : 'generateExperimentalDailyCircuit';
const generate = hybrid
  ? (await import('../src/shared/hybrid-course-generator'))
      .generateHybridCircuit
  : (await import('../src/shared/experimental-daily-course'))
      .generateExperimentalDailyCircuit;
const rows = await Promise.all(
  Array.from({ length: 30 }, async (_, index) => {
    const day = new Date(Date.UTC(2026, 11, index + 2))
      .toISOString()
      .slice(0, 10);
    const seed = `daily:t5_kyc33w:${day}`;
    const { track, quality, diagnostics } = generate(seed, version);
    assert(quality.fastReplay);
    return {
      seed,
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
          async ({ seed, base, source, exportName, version }) => {
            const [generator, { hashTrack }, { runReplay }] = await Promise.all(
              [
                import(`${base}src/shared/${source}`),
                import(`${base}src/shared/track.ts`),
                import(`${base}src/shared/replay.ts`),
              ]
            );
            const { track, quality, diagnostics } = generator[exportName](
              seed,
              version
            );
            return {
              seed,
              hash: await hashTrack(track),
              acceptedAttempt: diagnostics.attempts,
              finishTicks: runReplay(track, quality.fastReplay).finishTicks,
            };
          },
          { seed: row.seed, base: url, source, exportName, version }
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
