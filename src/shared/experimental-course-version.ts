export const EXPERIMENTAL_COURSE_VERSION = 'playground-circuits-v1';
export const EXPERIMENTAL_QUALITY_VERSION = 'playground-quality-v1';
export const EXPERIMENTAL_MAX_ELEVATION = 14;
export const EXPERIMENTAL_CROSSING_HEADROOM = 7;
export const EXPERIMENTAL_CROSSING_ANGLE = 0.55;
export const EXPERIMENTAL_PRIMARY_CANDIDATES = 24;
export const HYBRID_COURSE_VERSION = 'playground-hybrid-v1';
export const HYBRID_QUALITY_VERSION = 'playground-hybrid-quality-v1';

export function isPlaygroundCourseVersion(version: string): boolean {
  return (
    version === EXPERIMENTAL_COURSE_VERSION || version === HYBRID_COURSE_VERSION
  );
}
