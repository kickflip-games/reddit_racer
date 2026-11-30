import type { CircuitCandidate, GeneratorConfig } from './circuit-generator.ts';
import {
  assessTrackQuality,
  type ValidatedCircuit,
} from './circuit-quality.ts';
import {
  EXPERIMENTAL_COURSE_CONFIG,
  generateExperimentalCourseCandidate,
} from './experimental-course-generator.ts';
import {
  CURVED_HYBRID_COURSE_VERSION,
  EXPERIMENTAL_COURSE_VERSION,
  EXPERIMENTAL_PRIMARY_CANDIDATES,
} from './experimental-course-version.ts';

export const EXPERIMENTAL_COURSE_RESERVE_SEED = 'playground-course-reserve-4';
const MAX_QUALITY_ATTEMPTS = 12;
const MAX_PRIMARY_QUALITY_ATTEMPTS = 8;

export function normalizeExperimentalCourseConfig(
  input: Partial<GeneratorConfig> = {}
): GeneratorConfig {
  return normalizePlaygroundCourseConfig(EXPERIMENTAL_COURSE_CONFIG, input);
}

export function normalizePlaygroundCourseConfig(
  defaults: Readonly<GeneratorConfig>,
  input: Partial<GeneratorConfig>
): GeneratorConfig {
  const config = { ...defaults, ...input };
  if (
    Object.keys(input).some((key) => !Object.hasOwn(defaults, key)) ||
    Object.entries(defaults).some(
      ([key, value]) =>
        Object.entries(config).find(([actual]) => actual === key)?.[1] !== value
    )
  )
    throw new Error(
      'Playground course audit configuration does not match the generator.'
    );
  return config;
}

export function generateExperimentalDailyCircuit(
  seed: string
): ValidatedCircuit {
  return validatePlaygroundCandidates(seed, {
    config: normalizeExperimentalCourseConfig(),
    version: EXPERIMENTAL_COURSE_VERSION,
    generateCandidate: generateExperimentalCourseCandidate,
  });
}

type PlaygroundRecipe = {
  config: GeneratorConfig;
  version: string;
  generateCandidate: (seed: string, attempt: number) => CircuitCandidate;
};

export function validatePlaygroundCandidates(
  seed: string,
  { config, version, generateCandidate }: PlaygroundRecipe
): ValidatedCircuit {
  const budgetDrivingOnly = version === CURVED_HYBRID_COURSE_VERSION;
  let budgetedAssessments = 0;
  const rejections: ValidatedCircuit['diagnostics']['rejections'] = [];
  const qualityRejections: ValidatedCircuit['diagnostics']['qualityRejections'] =
    [];
  const validationWork = {
    candidates: 0,
    qualityAssessments: 0,
    reserveAssessments: 0,
    controllerRuns: 0,
    simulatedTicks: 0,
    replayChecks: 0,
  };
  for (
    let attempt = 1;
    attempt <= config.maxAttempts && budgetedAssessments < MAX_QUALITY_ATTEMPTS;
    attempt++
  ) {
    validationWork.candidates++;
    const { track, diagnostics } = generateCandidate(seed, attempt);
    const { codes, ...accepted } = diagnostics;
    if (!track || codes.length) {
      rejections.push({ attempt, codes });
      continue;
    }
    if (
      attempt <= EXPERIMENTAL_PRIMARY_CANDIDATES &&
      budgetedAssessments >= MAX_PRIMARY_QUALITY_ATTEMPTS
    ) {
      rejections.push({ attempt, codes: ['primary-family-quality-budget'] });
      continue;
    }
    const quality = assessTrackQuality(track, { structure: config });
    validationWork.qualityAssessments++;
    // Curved hybrids can fail inexpensive heading checks before driving.
    // Preserve the simulation budget for candidates that reach the controllers.
    if (!budgetDrivingOnly || quality.work.controllerRuns > 0)
      budgetedAssessments++;
    validationWork.controllerRuns += quality.work.controllerRuns;
    validationWork.simulatedTicks += quality.work.simulatedTicks;
    validationWork.replayChecks += quality.work.replayChecks;
    if (!quality.valid) {
      rejections.push({
        attempt,
        codes: quality.codes.map((code) => `quality:${code}`),
      });
      qualityRejections.push({
        attempt,
        candidateSeed: accepted.candidateSeed,
        codes: quality.codes,
      });
      continue;
    }
    return {
      track,
      quality,
      diagnostics: {
        requestedSeed: seed,
        version,
        config,
        attempts: attempt,
        fallbackUsed: false,
        rejections,
        accepted,
        qualityVersion: quality.version,
        qualityAttempts: validationWork.qualityAssessments,
        qualityRejections,
        validationWork,
      },
    };
  }
  const counts = new Map<string, number>();
  for (const { codes } of rejections)
    for (const code of codes) counts.set(code, (counts.get(code) ?? 0) + 1);
  const reasons = Array.from(
    counts,
    ([code, count]) => `${code}=${count}`
  ).join(', ');
  throw new Error(`Playground course failed bounded generation (${reasons}).`);
}
