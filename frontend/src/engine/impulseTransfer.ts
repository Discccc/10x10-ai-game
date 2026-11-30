import * as THREE from 'three';

export const IMPULSE_TRANSFER = Object.freeze({
  liftMs: 55, transferMs: 255, snapMs: 90,
  prototypeLift: 30, prototypeBrightness: 0.45,
});
export const AI_SPEEDS = [0.5, 1, 1.5, 2] as const;
export type AiSpeed = typeof AI_SPEEDS[number];

/** Elapsed time is in the current action's fixed speed, independent of the scene clock. */
export function sampleImpulseTransfer(
  target: THREE.Vector3, from: THREE.Vector3, to: THREE.Vector3,
  lift: number, elapsedMs: number,
): { blend: number; pulse: number; complete: boolean } {
  const { liftMs, transferMs, snapMs, prototypeBrightness } = IMPULSE_TRANSFER;
  if (elapsedMs < liftMs) {
    const t = elapsedMs / liftMs;
    target.copy(from);
    target.y += lift * (1 - (1 - t) ** 2);
    return { blend: 0, pulse: t * prototypeBrightness, complete: false };
  }
  if (elapsedMs < liftMs + transferMs) {
    const t = (elapsedMs - liftMs) / transferMs;
    const blend = t * t * (3 - 2 * t);
    target.lerpVectors(from, to, blend);
    target.y += lift;
    return { blend, pulse: (1 - blend * 0.75) * prototypeBrightness, complete: false };
  }
  const t = Math.min(1, (elapsedMs - liftMs - transferMs) / snapMs);
  target.copy(to);
  target.y += lift * (1 - t) ** 2;
  return { blend: 1, pulse: (1 - t) * prototypeBrightness * 0.25, complete: t === 1 };
}
