import {
  compareCornerBraking,
  type CornerEvidence,
} from './preview-corner-braking';
import { playableJumpFlight } from './jump-flight';
import { findTrackCrossings, crossingHeadroom } from './track-crossings';
import {
  FALLBACK_CIRCUIT_ATTEMPT,
  FALLBACK_CIRCUIT_SEED,
  generateCircuitCandidate,
  GENERATOR_VERSION,
  normalizeGeneratorConfig,
} from './circuit-generator.ts';
import type {
  GenerationDiagnostics,
  GeneratorConfig,
} from './circuit-generator.ts';
import {
  assessTrackStructure,
  findLongestStraight,
  MIN_START_STRAIGHT,
} from './circuit-validation.ts';
import type {
  StructuralAssessment,
  StructuralOptions,
} from './circuit-validation.ts';
import {
  MAX_CONTROLLER_RUNS,
  searchDrivingInputs,
  searchExperimentalDrivingInputs,
} from './driving-bots.ts';
import type { BotRun, BotRunSummary, BrakingPeak } from './driving-bots.ts';
import { runCourseQualityReplay, runReplay } from './replay.ts';
import type { Replay } from './replay.ts';
import { MAX_SIMULATION_TICKS } from './simulation.ts';
import type { Track } from './track.ts';
import {
  isVarietyCourseVersion,
  LINKED_QUALITY_VERSION,
  rhythmLimitsFor,
  longestThrottleTicks,
} from './course-rhythm';
import {
  EXPERIMENTAL_CROSSING_ANGLE,
  EXPERIMENTAL_CROSSING_HEADROOM,
  EXPERIMENTAL_COURSE_VERSION,
  EXPERIMENTAL_QUALITY_VERSION,
  HYBRID_COURSE_VERSION,
  HYBRID_QUALITY_VERSION,
  SCHEDULED_PLAYGROUND_VERSION,
  isCurvedHybridVersion,
  CURVED_HYBRID_QUALITY_VERSION,
  CURVED_HYBRID_MAX_NEAR_STRAIGHT,
  CURVED_HYBRID_MAX_RUNWAY,
  HYBRID_NEAR_STRAIGHT_CURVATURE,
  isHybridCourseVersion,
  isPlaygroundCourseVersion,
} from './experimental-course-version.ts';

export const QUALITY_VERSION = 'quality-v1';
export const ELEVATED_QUALITY_VERSION = 'quality-v3';
const linkedQualityVersionForTrack = (track: Track): string =>
  isVarietyCourseVersion(track.generatorVersion)
    ? LINKED_QUALITY_VERSION
    : track.generatorVersion === 'linked-circuits-v5' ||
        track.generatorVersion === 'linked-circuits-v4' ||
        track.generatorVersion === 'linked-circuits-v3' ||
        track.generatorVersion === 'linked-circuits-v2'
      ? 'linked-quality-v2'
      : track.generatorVersion === 'linked-circuits-v1'
        ? 'linked-quality-v1'
        : track.schemaVersion === 2
          ? ELEVATED_QUALITY_VERSION
          : QUALITY_VERSION;
export function qualityVersionForTrack(track: Track): string {
  if (isCurvedHybridVersion(track.generatorVersion))
    return CURVED_HYBRID_QUALITY_VERSION;
  if (track.generatorVersion === HYBRID_COURSE_VERSION)
    return HYBRID_QUALITY_VERSION;
  if (
    track.generatorVersion === EXPERIMENTAL_COURSE_VERSION ||
    track.generatorVersion === SCHEDULED_PLAYGROUND_VERSION
  )
    return EXPERIMENTAL_QUALITY_VERSION;
  return linkedQualityVersionForTrack(track);
}
export const MAX_QUALITY_ASSESSMENTS = 4;
export const MAX_REPLAY_CHECKS = 3;
export const MAX_QUALITY_TICKS =
  (MAX_CONTROLLER_RUNS + MAX_REPLAY_CHECKS) * MAX_SIMULATION_TICKS;
export type QualityThresholds = {
  minFastSeconds: number;
  maxFastSeconds: number;
  minGainTicks: number;
  minMeaningfulLifts: number;
  maxMeaningfulLifts: number;
  minLiftTicks: number;
  maxFastOffRoadFraction: number;
  minDirectionChanges: number;
  maxCurvatureSlope: number;
  maxSeamTangentAngle: number;
  maxSeamCurvatureSlope: number;
};
export const DEFAULT_QUALITY_THRESHOLDS: Readonly<QualityThresholds> =
  Object.freeze({
    minFastSeconds: 20,
    maxFastSeconds: 40,
    minGainTicks: 60,
    minMeaningfulLifts: 3,
    maxMeaningfulLifts: 8,
    minLiftTicks: 12,
    maxFastOffRoadFraction: 0.15,
    minDirectionChanges: 2,
    maxCurvatureSlope: 0.05,
    maxSeamTangentAngle: 0.02,
    maxSeamCurvatureSlope: 0.005,
  });
export const EXPERIMENTAL_QUALITY_THRESHOLDS = Object.freeze({
  ...DEFAULT_QUALITY_THRESHOLDS,
  minFastSeconds: 19,
  maxFastSeconds: 47,
  minGainTicks: 180,
  minMeaningfulLifts: 4,
  maxMeaningfulLifts: 16,
  maxFastOffRoadFraction: 0.08,
});
export const HYBRID_QUALITY_THRESHOLDS = Object.freeze({
  ...EXPERIMENTAL_QUALITY_THRESHOLDS,
  maxFastSeconds: 52,
});
const EXPERIMENTAL_RHYTHM_LIMITS = Object.freeze({
  longestStraight: 150,
  longestThrottleTicks: 8.5 * 120,
  minElevation: 1,
});
export type QualityWork = {
  controllerRuns: number;
  simulatedTicks: number;
  replayChecks: number;
};
export type QualityMetrics = {
  hold: BotRunSummary;
  cautious: BotRunSummary;
  fast: BotRunSummary;
  gainTicks: number;
  meaningfulLifts: number;
  maxCurvatureSlope: number;
  seamTangentAngle: number;
  seamCurvatureSlope: number;
};
export type QualityAssessment = {
  valid: boolean;
  codes: string[];
  version: string;
  thresholds: QualityThresholds;
  structure: StructuralAssessment;
  metrics: QualityMetrics | null;
  fastReplay: Replay | null;
  cornerEvidence?: CornerEvidence[];
  work: QualityWork;
  search: { peaks: BrakingPeak[]; widths: number[] };
};
export type QualityOptions = {
  previewCornerBraking?: boolean;
  thresholds?: Partial<QualityThresholds>;
  structure?: StructuralOptions;
};
export type ValidatedGeneratorOptions = {
  generator?: Partial<GeneratorConfig>;
  quality?: Partial<QualityThresholds>;
  maxQualityAttempts?: number;
};
export type ValidatedDiagnostics = GenerationDiagnostics & {
  qualityVersion: string;
  qualityAttempts: number;
  qualityRejections: {
    attempt: number;
    candidateSeed: string;
    codes: string[];
  }[];
  validationWork: QualityWork & {
    candidates: number;
    qualityAssessments: number;
    reserveAssessments: number;
  };
};
export type ValidatedCircuit = {
  track: Track;
  diagnostics: ValidatedDiagnostics;
  quality: QualityAssessment;
};

function thresholdsFor(
  overrides: Partial<QualityThresholds> = {},
  experimental = false
): QualityThresholds {
  const thresholds = {
    ...(experimental
      ? EXPERIMENTAL_QUALITY_THRESHOLDS
      : DEFAULT_QUALITY_THRESHOLDS),
    ...overrides,
  };
  if (
    Object.keys(overrides).some(
      (key) => !Object.hasOwn(DEFAULT_QUALITY_THRESHOLDS, key)
    ) ||
    !Object.values(thresholds).every(Number.isFinite) ||
    thresholds.minFastSeconds < 10 ||
    thresholds.maxFastSeconds > 120 ||
    thresholds.maxFastSeconds < thresholds.minFastSeconds ||
    !Number.isInteger(thresholds.minGainTicks) ||
    thresholds.minGainTicks < 1 ||
    thresholds.minGainTicks > 1200 ||
    !Number.isInteger(thresholds.minMeaningfulLifts) ||
    thresholds.minMeaningfulLifts < 1 ||
    !Number.isInteger(thresholds.maxMeaningfulLifts) ||
    thresholds.maxMeaningfulLifts > (experimental ? 16 : 8) ||
    thresholds.maxMeaningfulLifts < thresholds.minMeaningfulLifts ||
    !Number.isInteger(thresholds.minLiftTicks) ||
    thresholds.minLiftTicks < 12 ||
    thresholds.minLiftTicks > 120 ||
    thresholds.maxFastOffRoadFraction < 0 ||
    thresholds.maxFastOffRoadFraction > 0.5 ||
    !Number.isInteger(thresholds.minDirectionChanges) ||
    thresholds.minDirectionChanges < 1 ||
    thresholds.minDirectionChanges > 16 ||
    thresholds.maxCurvatureSlope <= 0 ||
    thresholds.maxCurvatureSlope > 1 ||
    thresholds.maxSeamTangentAngle <= 0 ||
    thresholds.maxSeamTangentAngle > 0.2 ||
    thresholds.maxSeamCurvatureSlope <= 0 ||
    thresholds.maxSeamCurvatureSlope > 0.1
  )
    throw new Error('Quality thresholds exceed supported bounds');
  return thresholds;
}
function unsafeCrestRun(run: BotRunSummary): boolean {
  return (
    (run.airborneCornerTicks ?? 0) > 0 ||
    run.airborneEvents?.some(
      (flight) =>
        !flight.onRoad ||
        flight.ticks > (flight.crossesGap ? 180 : 156) ||
        flight.peakHeight > (flight.crossesGap ? 3.5 : 2.5)
    ) === true
  );
}

function clearsHybridGaps(run: BotRunSummary, count: number): boolean {
  return (
    count === 0 ||
    (run.jumpFlights?.length === count &&
      run.jumpFlights.every(
        (flight) =>
          playableJumpFlight(flight) &&
          (flight.landingEdgeClearance ?? 0) >= 0.15
      ))
  );
}

function experimentalFastCodes(
  run: BotRun,
  thresholds: QualityThresholds,
  hold: BotRunSummary,
  hybridGapCount: number,
  previewCornerBraking = false
): string[] {
  const summary = run.summary;
  const codes: string[] = [];
  if (unsafeCrestRun(summary)) codes.push('unsafe-crest-flight');
  if (
    !previewCornerBraking &&
    (summary.airborneEvents?.filter(
      (flight) =>
        !flight.crossesGap &&
        flight.onRoad &&
        flight.ticks >= 18 &&
        flight.peakHeight >= 0.03
    ).length ?? 0) < 2
  )
    codes.push('too-few-crest-flights');
  if (!clearsHybridGaps(summary, hybridGapCount)) codes.push('uncleared-gap');
  if (
    longestThrottleTicks(run.replay, thresholds.minLiftTicks) >
    EXPERIMENTAL_RHYTHM_LIMITS.longestThrottleTicks
  )
    codes.push('passive-driving');
  let cleanGain = 0;
  for (const [index, fastTicks] of (summary.cleanSectorTicks ?? []).entries()) {
    const holdTicks = hold.cleanSectorTicks?.[index];
    if (typeof holdTicks === 'number' && fastTicks !== null)
      cleanGain += holdTicks - fastTicks;
  }
  if (!previewCornerBraking && cleanGain < 60)
    codes.push('no-recovery-free-braking-gain');
  return codes;
}
function smoothness(track: Track): {
  maxCurvatureSlope: number;
  seamTangentAngle: number;
  seamCurvatureSlope: number;
} {
  let maxCurvatureSlope = 0;
  for (let index = 0; index < track.samples.length; index++) {
    const current = track.samples[index],
      next = track.samples[(index + 1) % track.samples.length];
    if (!current || !next) throw new Error('Incomplete smoothness sample');
    const distance =
      index + 1 === track.samples.length
        ? track.totalLength - current.s
        : next.s - current.s;
    maxCurvatureSlope = Math.max(
      maxCurvatureSlope,
      Math.abs(next.curvature - current.curvature) / distance
    );
  }
  const first = track.samples[0],
    last = track.samples.at(-1);
  if (!first || !last) throw new Error('Missing seam samples');
  return {
    maxCurvatureSlope,
    seamTangentAngle: Math.acos(
      Math.max(-1, Math.min(1, first.tx * last.tx + first.tz * last.tz))
    ),
    seamCurvatureSlope:
      Math.abs(first.curvature - last.curvature) / (track.totalLength - last.s),
  };
}

/** Structural + real race-model controls; no alternate vehicle dynamics are used. */
export function assessTrackQuality(
  track: Track,
  options: QualityOptions = {}
): QualityAssessment {
  if (
    Object.keys(options).some(
      (key) =>
        !['thresholds', 'structure', 'previewCornerBraking'].includes(key)
    )
  )
    throw new Error('Unknown track quality option');
  const hybrid = isHybridCourseVersion(track.generatorVersion);
  const experimental = isPlaygroundCourseVersion(track.generatorVersion);
  const cornerBraking = hybrid && options.previewCornerBraking === true;
  const hybridGapCount = hybrid ? (track.jumps?.length ?? 0) : 0;
  const limits = hybrid
    ? { ...EXPERIMENTAL_RHYTHM_LIMITS, longestStraight: 170, minElevation: 6 }
    : experimental
      ? EXPERIMENTAL_RHYTHM_LIMITS
      : rhythmLimitsFor(track.generatorVersion);
  const thresholds = thresholdsFor(
    {
      ...(track.schemaVersion === 2 && !experimental
        ? { minMeaningfulLifts: 2 }
        : {}),
      ...(hybrid ? HYBRID_QUALITY_THRESHOLDS : {}),
      ...options.thresholds,
    },
    experimental
  );
  const structure = assessTrackStructure(track, options.structure);
  const codes = [...structure.codes];
  const result: QualityAssessment = {
    valid: false,
    codes,
    version: qualityVersionForTrack(track),
    thresholds,
    structure,
    metrics: null,
    fastReplay: null,
    work: { controllerRuns: 0, simulatedTicks: 0, replayChecks: 0 },
    search: { peaks: [], widths: [] },
  };
  if (!structure.valid) return result;
  if (hybridGapCount > 1) codes.push('too-many-gaps');
  if (isCurvedHybridVersion(track.generatorVersion)) {
    const gap = track.jumps?.[0];
    const longest = findLongestStraight(
      track,
      HYBRID_NEAR_STRAIGHT_CURVATURE
    ).length;
    const outsideRunway = gap
      ? findLongestStraight(track, HYBRID_NEAR_STRAIGHT_CURVATURE, {
          from: gap.rampStart - 14,
          to: gap.rampEnd + 12,
        }).length
      : longest;
    if (
      outsideRunway > CURVED_HYBRID_MAX_NEAR_STRAIGHT ||
      (gap && longest > CURVED_HYBRID_MAX_RUNWAY)
    )
      codes.push('long-near-straight');
  }
  if (experimental || isVarietyCourseVersion(track.generatorVersion)) {
    const crossings = findTrackCrossings(track);
    const gapApproachBuffer = hybrid ? 45 : 60;
    if (
      crossings.length &&
      (crossings.length > (experimental ? 3 : 1) ||
        crossingHeadroom(track) <
          (experimental ? EXPERIMENTAL_CROSSING_HEADROOM : 10) ||
        crossings.some(
          (c) =>
            c.angle <
              (experimental ? EXPERIMENTAL_CROSSING_ANGLE : Math.PI * 0.22) ||
            [c.lowerS, c.upperS].some((s) =>
              track.jumps?.some(
                (j) =>
                  j.rampStart < s + gapApproachBuffer &&
                  j.rampEnd > s - gapApproachBuffer
              )
            )
        ))
    )
      codes.push('unsafe-overpass');
  }
  if (
    hybrid &&
    track.jumps?.some(
      (gap) =>
        gap.landing - gap.takeoff > 10.01 ||
        track.samples.some(
          (point) =>
            point.s >= gap.rampStart &&
            point.s <= gap.rampEnd + 12 &&
            Math.abs(point.curvature) > 0.0015
        )
    )
  )
    codes.push('jump-runout');
  if (structure.metrics.startStraight < MIN_START_STRAIGHT)
    codes.push('start-straight');
  if (structure.metrics.directionChanges < thresholds.minDirectionChanges)
    codes.push('corner-diversity');
  if (
    experimental ||
    isVarietyCourseVersion(track.generatorVersion) ||
    track.generatorVersion === 'linked-circuits-v5' ||
    track.generatorVersion === 'linked-circuits-v4' ||
    track.generatorVersion === 'linked-circuits-v3' ||
    track.generatorVersion === 'linked-circuits-v2'
  ) {
    if (structure.metrics.longestStraight > limits.longestStraight)
      codes.push('passive-straight');
    if (Math.max(...track.samples.map((p) => p.y ?? 0)) < limits.minElevation)
      codes.push('missing-elevation');
  }
  const smooth = smoothness(track);
  if (smooth.maxCurvatureSlope > thresholds.maxCurvatureSlope)
    codes.push('curvature-smoothness');
  if (
    smooth.seamTangentAngle > thresholds.maxSeamTangentAngle ||
    smooth.seamCurvatureSlope > thresholds.maxSeamCurvatureSlope
  )
    codes.push('seam-smoothness');
  if (codes.length) return result;
  const search = experimental
    ? searchExperimentalDrivingInputs(
        track,
        thresholds.minLiftTicks,
        (run, hold) => {
          const summary = run.summary;
          return (
            summary.seconds !== null &&
            summary.seconds >= thresholds.minFastSeconds &&
            summary.seconds <= thresholds.maxFastSeconds &&
            summary.recoveryCount === 0 &&
            summary.offRoadTicks <=
              summary.elapsedTicks * thresholds.maxFastOffRoadFraction &&
            summary.meaningfulLifts >= thresholds.minMeaningfulLifts &&
            summary.meaningfulLifts <= thresholds.maxMeaningfulLifts &&
            experimentalFastCodes(
              run,
              thresholds,
              hold,
              hybridGapCount,
              cornerBraking
            ).length === 0
          );
        }
      )
    : searchDrivingInputs(track, thresholds.minLiftTicks);
  result.search = { peaks: search.peaks, widths: search.widths };
  result.work.controllerRuns = search.work.controllerRuns;
  result.work.simulatedTicks = search.work.simulatedTicks;
  const hold = search.hold.summary,
    cautious = search.cautious.summary,
    fast = search.fast.summary;
  const gainTicks =
    hold.finishTicks !== null && fast.finishTicks !== null
      ? hold.finishTicks - fast.finishTicks
      : 0;
  result.metrics = {
    hold,
    cautious,
    fast,
    gainTicks,
    meaningfulLifts: fast.meaningfulLifts,
    ...smooth,
  };
  if (experimental) {
    codes.push(
      ...experimentalFastCodes(
        search.fast,
        thresholds,
        hold,
        hybridGapCount,
        cornerBraking
      )
    );
    if (cautious.recoveryCount || unsafeCrestRun(cautious))
      codes.push('unsafe-cautious-line');
    if (!clearsHybridGaps(cautious, hybridGapCount))
      codes.push('unsafe-cautious-gap');
  }
  if (isVarietyCourseVersion(track.generatorVersion) && track.jumps?.length) {
    if (
      [fast, cautious].some(
        (run) =>
          !run.jumpFlights ||
          run.jumpFlights.length !== track.jumps?.length ||
          run.jumpFlights.some((f) => !playableJumpFlight(f))
      )
    )
      codes.push('uncleared-gap');
    for (const j of track.jumps) {
      if (
        track.samples.some(
          (p) =>
            p.s >= j.rampStart &&
            p.s <= j.rampEnd + 35 &&
            Math.abs(p.curvature) > 0.0015
        )
      )
        codes.push('jump-runout');
    }
  }
  if (track.schemaVersion === 2) {
    if (
      track.jumps?.length &&
      ((fast.airborneTicks ?? 0) < 12 || (fast.landings ?? 0) < 1)
    )
      codes.push('no-playable-jump');
    if ((fast.airborneCornerTicks ?? 0) > 0 || (fast.maxAirHeight ?? 0) > 6)
      codes.push('unsafe-jump-landing');
  }
  if (!cornerBraking && !hold.finished) codes.push('hold-unfinished');
  if (!cautious.finished) codes.push('cautious-unfinished');
  if (!fast.finished || fast.seconds === null) codes.push('fast-unfinished');
  else if (
    fast.seconds < thresholds.minFastSeconds ||
    fast.seconds > thresholds.maxFastSeconds
  )
    codes.push('fast-duration');
  if (!cornerBraking && gainTicks < thresholds.minGainTicks)
    codes.push('no-braking-benefit');
  if (
    fast.meaningfulLifts < thresholds.minMeaningfulLifts ||
    fast.meaningfulLifts > thresholds.maxMeaningfulLifts
  )
    codes.push('braking-opportunities');
  if (fast.recoveryCount > 0 || fast.recoveryTicks > 0)
    codes.push('fast-recovery');
  if (
    fast.finishTicks !== null &&
    fast.offRoadTicks / fast.finishTicks > thresholds.maxFastOffRoadFraction
  )
    codes.push('fast-off-road');
  const verify = experimental ? runReplay : runCourseQualityReplay;
  for (const run of [search.hold, search.cautious, search.fast]) {
    if (!run.summary.finished) continue;
    result.work.replayChecks++;
    // Count the replay's bounded tick budget even if verification rejects it.
    result.work.simulatedTicks += run.replay.endTick;
    try {
      const verified = verify(track, run.replay);
      if (verified.finishTicks !== run.summary.finishTicks)
        codes.push('replay-mismatch');
    } catch {
      codes.push('replay-mismatch');
    }
  }
  result.fastReplay = fast.finished ? search.fast.replay : null;
  if (cornerBraking && !codes.length && result.fastReplay) {
    result.cornerEvidence = compareCornerBraking(track, result.fastReplay);
    if (result.cornerEvidence.length < 2)
      codes.push('insufficient-corner-braking');
  }
  if (
    (isVarietyCourseVersion(track.generatorVersion) ||
      track.generatorVersion === 'linked-circuits-v5' ||
      track.generatorVersion === 'linked-circuits-v4' ||
      track.generatorVersion === 'linked-circuits-v3' ||
      track.generatorVersion === 'linked-circuits-v2') &&
    longestThrottleTicks(search.fast.replay, thresholds.minLiftTicks) >
      limits.longestThrottleTicks
  )
    codes.push('passive-driving');
  result.valid = codes.length === 0;
  return result;
}

/** At most12 structural candidates,4 requested quality assessments, then one reserve. */
export function generateValidatedCircuit(
  seed: string,
  options: ValidatedGeneratorOptions = {}
): ValidatedCircuit {
  if (
    Object.keys(options).some(
      (key) => !['generator', 'quality', 'maxQualityAttempts'].includes(key)
    )
  )
    throw new Error('Unknown validated generator option');
  const generator = normalizeGeneratorConfig(options.generator);
  const thresholds = thresholdsFor(options.quality);
  const qualityLimit = options.maxQualityAttempts ?? MAX_QUALITY_ASSESSMENTS;
  if (
    !Number.isInteger(qualityLimit) ||
    qualityLimit < 1 ||
    qualityLimit > MAX_QUALITY_ASSESSMENTS
  )
    throw new Error('Quality attempt limit must be1–4');
  const diagnostics: ValidatedDiagnostics = {
    requestedSeed: seed,
    version: GENERATOR_VERSION,
    config: generator,
    attempts: 0,
    fallbackUsed: false,
    rejections: [],
    accepted: {
      candidateSeed: '',
      motifs: [],
      controlPoints: [],
      length: 0,
      minRadius: 0,
      minClearance: 0,
      longestStraight: 0,
      startStraight: 0,
      directionChanges: 0,
      curvatureProfile: [],
    },
    qualityVersion: QUALITY_VERSION,
    qualityAttempts: 0,
    qualityRejections: [],
    validationWork: {
      candidates: 0,
      qualityAssessments: 0,
      reserveAssessments: 0,
      controllerRuns: 0,
      simulatedTicks: 0,
      replayChecks: 0,
    },
  };
  const assess = (track: Track): QualityAssessment => {
    const quality = assessTrackQuality(track, {
      thresholds,
      structure: {
        minRadius: generator.minRadius,
        clearance: generator.clearance,
        shoulder: generator.shoulder,
      },
    });
    diagnostics.validationWork.qualityAssessments++;
    diagnostics.validationWork.controllerRuns += quality.work.controllerRuns;
    diagnostics.validationWork.simulatedTicks += quality.work.simulatedTicks;
    diagnostics.validationWork.replayChecks += quality.work.replayChecks;
    return quality;
  };
  for (
    let attempt = 1;
    attempt <= generator.maxAttempts &&
    diagnostics.qualityAttempts < qualityLimit;
    attempt++
  ) {
    const candidate = generateCircuitCandidate(seed, attempt, generator);
    diagnostics.attempts = attempt;
    diagnostics.validationWork.candidates++;
    if (!candidate.track || candidate.diagnostics.codes.length) {
      diagnostics.rejections.push({
        attempt,
        codes: candidate.diagnostics.codes,
      });
      continue;
    }
    diagnostics.qualityAttempts++;
    const quality = assess(candidate.track);
    if (!quality.valid) {
      diagnostics.rejections.push({
        attempt,
        codes: quality.codes.map((code) => `quality:${code}`),
      });
      diagnostics.qualityRejections.push({
        attempt,
        candidateSeed: candidate.diagnostics.candidateSeed,
        codes: quality.codes,
      });
      continue;
    }
    const { codes: _codes, ...accepted } = candidate.diagnostics;
    diagnostics.accepted = accepted;
    return { track: candidate.track, diagnostics, quality };
  }
  const reserve = generateCircuitCandidate(
    FALLBACK_CIRCUIT_SEED,
    FALLBACK_CIRCUIT_ATTEMPT,
    generator
  );
  diagnostics.validationWork.candidates++;
  if (!reserve.track || reserve.diagnostics.codes.length)
    throw new Error(
      `Validated reserve fails structural configuration (${reserve.diagnostics.codes.join(', ')})`
    );
  const quality = assess(reserve.track);
  diagnostics.validationWork.reserveAssessments = 1;
  if (!quality.valid)
    throw new Error(
      `Validated reserve fails quality configuration (${quality.codes.join(', ')})`
    );
  const { codes: _codes, ...accepted } = reserve.diagnostics;
  diagnostics.accepted = accepted;
  diagnostics.fallbackUsed = true;
  return { track: reserve.track, diagnostics, quality };
}
