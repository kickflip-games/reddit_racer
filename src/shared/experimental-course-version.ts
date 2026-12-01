export const EXPERIMENTAL_COURSE_VERSION = 'playground-circuits-v1';
export const EXPERIMENTAL_QUALITY_VERSION = 'playground-quality-v1';
export const EXPERIMENTAL_MAX_ELEVATION = 14;
export const EXPERIMENTAL_CROSSING_HEADROOM = 7;
export const EXPERIMENTAL_CROSSING_ANGLE = 0.55;
export const EXPERIMENTAL_PRIMARY_CANDIDATES = 24;
export const HYBRID_COURSE_VERSION = 'playground-hybrid-v1';
export const HYBRID_QUALITY_VERSION = 'playground-hybrid-quality-v1';
export const CURVED_HYBRID_COURSE_VERSION = 'playground-hybrid-v2';
export const CURVED_HYBRID_QUALITY_VERSION = 'playground-hybrid-quality-v2';
export const HYBRID_NEAR_STRAIGHT_CURVATURE = 0.005;
export const CURVED_HYBRID_MAX_NEAR_STRAIGHT = 60;
export const CURVED_HYBRID_MAX_RUNWAY = 105;
export type HybridCourseVersion =
  | typeof HYBRID_COURSE_VERSION
  | typeof CURVED_HYBRID_COURSE_VERSION
  | typeof SCHEDULED_HYBRID_VERSION;

export function isHybridCourseVersion(
  version: string
): version is HybridCourseVersion {
  return (
    version === HYBRID_COURSE_VERSION ||
    version === CURVED_HYBRID_COURSE_VERSION ||
    version === SCHEDULED_HYBRID_VERSION
  );
}

export function isPlaygroundCourseVersion(version: string): boolean {
  return (
    version === EXPERIMENTAL_COURSE_VERSION ||
    version === SCHEDULED_PLAYGROUND_VERSION ||
    isHybridCourseVersion(version)
  );
}

export const SCHEDULED_PLAYGROUND_VERSION = 'playground-circuits-v2';
export const SCHEDULED_HYBRID_VERSION = 'playground-hybrid-v3';
export function isCurvedHybridVersion(version: string): boolean {
  return (
    version === CURVED_HYBRID_COURSE_VERSION ||
    version === SCHEDULED_HYBRID_VERSION
  );
}

/** Scheduled families adopt the already shipped V8 scored runtime; retained prototypes keep their original runtime. */
export function isScheduledCourseVersion(version: string): boolean {
  return (
    version === SCHEDULED_PLAYGROUND_VERSION ||
    version === SCHEDULED_HYBRID_VERSION
  );
}
