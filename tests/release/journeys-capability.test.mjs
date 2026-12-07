import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { newProject } from '../../node_modules/@devvit/cli/dist/util/project.js';

test('pinned SDK loader and packages support Journeys with no other new capability', async () => {
  const project = await newProject('devvit.json', 'Dynamic');
  assert.equal(project.appConfig.permissions.journeys, true);
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
  for (const name of ['@devvit/analytics', '@devvit/web', '@devvit/start']) {
    assert.equal(pkg.dependencies[name], '0.15.4');
    assert.equal(lock.packages[`node_modules/${name}`].version, '0.15.4');
    assert.equal(
      JSON.parse(
        readFileSync(
          fileURLToPath(import.meta.resolve(`${name}/package.json`)),
          'utf8'
        )
      ).version,
      '0.15.4'
    );
  }
  // Build alias is the SDK's unchanged singleton, not a replacement analytics implementation.
  const singleton = new URL(
    './server/reddit/telemetry.js',
    import.meta.resolve('@devvit/analytics/package.json')
  );
  assert.match(
    readFileSync(fileURLToPath(singleton), 'utf8'),
    /export const telemetry = new TelemetryClient\(\)/
  );
  const implementation = new URL(
    './server/reddit/TelemetryClient.js',
    import.meta.resolve('@devvit/analytics/package.json')
  );
  const code = readFileSync(fileURLToPath(implementation), 'utf8');
  assert.match(code, /userProgressStateHeader/);
  assert.match(code, /shouldNotifyClient/);
});
