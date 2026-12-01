import { matchRankedGhost, type RankedGhost } from '../../shared/ranked-ghost';
import type { VerificationReceiptRecord } from './ranked-races';
export function ghostRecordKey(personalBestKey: string): string {
  return `${personalBestKey}:ghost-v1`;
}
/** Sidecar is watched with the PB/score write; existing PB and receipt schemas stay unchanged. */
export function serializeGhostRecord(
  ghost: RankedGhost,
  receipt: VerificationReceiptRecord
): string {
  const checked = matchRankedGhost(ghost, receipt.session);
  if (checked.ticks !== receipt.response.finishTicks)
    throw Error('Ghost score mismatch');
  return JSON.stringify({
    schemaVersion: 1,
    sessionId: receipt.session.sessionId,
    replayFingerprint: receipt.replayFingerprint,
    ghost: checked,
  });
}
export function readGhostRecord(
  raw: string | undefined,
  receipt: VerificationReceiptRecord
): RankedGhost | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (
      !value ||
      typeof value !== 'object' ||
      Object.keys(value).length !== 4 ||
      !('schemaVersion' in value) ||
      value.schemaVersion !== 1 ||
      !('sessionId' in value) ||
      value.sessionId !== receipt.session.sessionId ||
      !('replayFingerprint' in value) ||
      value.replayFingerprint !== receipt.replayFingerprint ||
      !('ghost' in value)
    )
      return null;
    const ghost = matchRankedGhost(value.ghost, receipt.session);
    return ghost.ticks === receipt.response.finishTicks ? ghost : null;
  } catch {
    return null;
  }
}
