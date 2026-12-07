import type { GeneratorConfig } from './circuit-generator.ts';
import type { ValidatedCircuit } from './circuit-quality.ts';
import {
  normalizePlaygroundCourseConfig,
  validatePlaygroundCandidates,
} from './experimental-daily-course.ts';
import {
  CURVED_HYBRID_COURSE_VERSION,
  type HybridCourseVersion,
} from './experimental-course-version.ts';
import {
  generateHybridCourseCandidate,
  HYBRID_COURSE_CONFIG,
} from './hybrid-course-candidate.ts';

export function normalizeHybridCourseConfig(
  input: Partial<GeneratorConfig> = {}
): GeneratorConfig {
  return normalizePlaygroundCourseConfig(HYBRID_COURSE_CONFIG, input);
}

export function generateHybridCircuit(
  seed: string,
  version: HybridCourseVersion = CURVED_HYBRID_COURSE_VERSION
): ValidatedCircuit {
  return validatePlaygroundCandidates(seed, {
    config: normalizeHybridCourseConfig(),
    version,
    generateCandidate: (requestedSeed, attempt) =>
      generateHybridCourseCandidate(requestedSeed, attempt, version),
  });
}
