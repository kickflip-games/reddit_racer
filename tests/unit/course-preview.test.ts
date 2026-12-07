import assert from 'node:assert/strict';
import test from 'node:test';
import {
  courseNames,
  dailyCourseName,
  practiceLayouts,
} from '../../src/client/course-preview';
import { generateLayoutPracticeCourse } from '../../src/client/practice-course';

test('the preview name follows actual saved geometry, including reserves', () => {
  const track = {
    generatorVersion: 'placeholder',
    seed: 'daily:t5_test:2026-12-08|month-v2|ridge-switchbacks',
  };
  assert.equal(dailyCourseName(track), courseNames['ridge-switchbacks']);
  assert.equal(
    dailyCourseName({
      ...track,
      seed: 'month-v2:safety:2026-12-08:braided-bridges:1',
    }),
    courseNames['braided-bridges']
  );
  assert.equal(
    dailyCourseName({ ...track, seed: 'month-v2:safety:2026-12-08:classic' }),
    'Classic circuit'
  );
  assert.equal(
    dailyCourseName({ ...track, seed: 'older-circuit' }),
    'Daily circuit'
  );
});

test('every named practice layout is checked and has distinct, non-daily geometry', async () => {
  const results = await Promise.all(
    practiceLayouts.map(generateLayoutPracticeCourse)
  );
  assert.equal(
    new Set(results.map((course) => course.trackHash)).size,
    practiceLayouts.length
  );
  for (const [i, result] of results.entries()) {
    assert.ok(
      result.seed.startsWith(`practice-layout-v1:${practiceLayouts[i]}:`)
    );
    assert.equal(result.track.seed, result.seed);
  }
});
