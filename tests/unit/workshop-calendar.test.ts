import assert from 'node:assert/strict';
import test from 'node:test';
import { loadWorkshopPractice } from '../../src/client/track-workshop';
import { workshopCalendar } from '../../src/client/track-workshop-calendar';

test('dated workshop reconstructs exactly thirty validated layouts, without taking over normal seeds', async () => {
  const dates = Object.keys(workshopCalendar);
  assert.equal(dates.length, 30);
  const hashes = new Set<string>();
  for (const day of dates) {
    const course = await loadWorkshopPractice(`workshop-${day}`);
    assert(course);
    assert(!course.wordCourse);
    assert(!course.fallbackUsed);
    assert(!hashes.has(course.trackHash));
    hashes.add(course.trackHash);
  }
  assert.equal(await loadWorkshopPractice('banana'), null);
  await assert.rejects(
    loadWorkshopPractice('workshop-2027-01-07'),
    /Choose a workshop date/
  );
});
