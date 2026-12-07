import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateLinkedCourseCandidate } from '../../src/shared/linked-course-generator';
import {
  QUICK_RECOVERY_TICKS,
  runtimeForTrack,
} from '../../src/shared/scored-runtime';
import {
  createSimulationState,
  stepSimulation,
} from '../../src/shared/simulation';
import { sampleTrack } from '../../src/shared/track';
import { createRecoveryFeedback } from '../../src/client/recovery-feedback';
import { formatStandingTime } from '../../src/client/standing-time';
import { smoothCarPitch } from '../../src/client/car-pitch';

const legacy = generateLinkedCourseCandidate(
  'grass-regression',
  1,
  'linked-circuits-v7'
).track!;
const quick = generateLinkedCourseCandidate('grass-regression', 1).track!;

test('new recovery does not change the tuned geometry or historical timing', () => {
  assert.notEqual(legacy.generatorVersion, quick.generatorVersion);
  assert.deepEqual(quick.samples, legacy.samples);
  assert.deepEqual(quick.jumps, legacy.jumps);
  assert.equal(runtimeForTrack(legacy).simulationVersion, 'fixed-step-v9');
  assert.equal(runtimeForTrack(quick).simulationVersion, 'fixed-step-v10');
  const state = {
    ...createSimulationState(quick),
    speed: 18,
    lateralOffset: 13,
  };
  const oldRecovery = stepSimulation(legacy, state, true);
  let reset = stepSimulation(quick, state, true);
  assert.equal(oldRecovery.recoveryTicksRemaining, 119);
  assert.equal(reset.recoveryTicksRemaining, QUICK_RECOVERY_TICKS - 1);
  for (let tick = 1; tick < QUICK_RECOVERY_TICKS; tick++) {
    assert.equal(reset.distance, state.distance);
    reset = stepSimulation(quick, reset, true);
  }
  assert.equal(reset.recovering, false);
  assert.equal(reset.lateralOffset, 0);
  assert.equal(reset.speed, 0);
  assert.equal(reset.tick - state.tick, QUICK_RECOVERY_TICKS);
  assert.ok(stepSimulation(quick, reset, true).speed > 0);
});

test('a clear fall is caught in the air, but not a jump or a shoulder brush', () => {
  const distance = quick.samples.find((p) => (p.y ?? 0) > 4)!.s;
  const frame = sampleTrack(quick, distance);
  const state = {
    ...createSimulationState(quick),
    tick: 500,
    distance,
    speed: 17,
    lateralOffset: frame.halfWidth + 2.7,
    vertical: {
      height: (frame.y ?? 0) - 0.8,
      velocity: -3,
      airborne: true,
      landings: 0,
      impact: 0,
    },
  };
  const rescue = stepSimulation(quick, state, true);
  assert.equal(rescue.recoveryTicksRemaining, QUICK_RECOVERY_TICKS - 1);
  assert.equal(rescue.distance, state.distance);
  assert.equal(rescue.vertical?.height, state.vertical.height);
  assert.equal(stepSimulation(legacy, state, true).recovering, false);
  for (const lateralOffset of [0, frame.halfWidth + 0.2]) {
    assert.equal(
      stepSimulation(quick, { ...state, lateralOffset }, true).recovering,
      false
    );
  }
});

test('short reset gives one visible pulse and reduced motion stays steady', () => {
  const feedback = createRecoveryFeedback();
  const at = (elapsed: number, reducedMotion = false) =>
    feedback.update(
      {
        attemptId: 1,
        phase: 'racing',
        state: {
          tick: 100 + elapsed,
          recovering: elapsed < 41,
          recoveryCount: 1,
          recoveryTicksRemaining: Math.max(0, 41 - elapsed),
        },
      },
      reducedMotion
    );
  assert.deepEqual(at(0), { active: true, visible: true });
  assert.equal(at(14).visible, false);
  assert.equal(at(14, true).visible, true);
  assert.equal(at(28).visible, true);
  assert.deepEqual(at(41), { active: false, visible: true });
});

test('hundredths round exact timing ticks without changing order, including second carry', () => {
  assert.equal(formatStandingTime(0), '0.00');
  assert.equal(formatStandingTime(1), '0.01');
  assert.equal(formatStandingTime(119), '0.99');
  assert.equal(formatStandingTime(120), '1.00');
  assert.equal(formatStandingTime(3627), '30.23');
});

test('render pitch damps a terrain or contact step, independent of frame rate', () => {
  const target = 0.42;
  const once = smoothCarPitch(0, target, 1 / 30);
  assert.ok(once > 0 && once < target);
  assert.ok(
    Math.abs(
      once - smoothCarPitch(smoothCarPitch(0, target, 1 / 60), target, 1 / 60)
    ) < 1e-10
  );
  assert.equal(smoothCarPitch(0, target, 0), 0);
  assert.equal(smoothCarPitch(0, target, 0, true), target);
});
