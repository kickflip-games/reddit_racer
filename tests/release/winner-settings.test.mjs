import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newProject } from '../../node_modules/@devvit/cli/dist/util/project.js';
test('pinned Devvit config loader recognizes the default-off subreddit winner checkbox', async () => {
  const project = await newProject('devvit.json', 'Dynamic');
  assert.deepEqual(project.appConfig.settings.subreddit.dailyWinnerComments, {
    name: 'dailyWinnerComments',
    type: 'boolean',
    label: 'Announce daily winners on their race post',
    defaultValue: false,
  });
  assert.equal(project.appConfig.permissions.settings, true);
});
