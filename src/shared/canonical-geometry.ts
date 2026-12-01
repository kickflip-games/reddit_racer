/** Geometry authoring uses fixed arithmetic so browser and server math-library
 * approximations cannot move a generated coordinate across a quantization tie. */
export const geometryHypot = (x: number, z: number): number =>
  Math.sqrt(x * x + z * z);

export function geometrySin(angle: number): number {
  let radians = angle % (2 * Math.PI);
  if (radians > Math.PI) radians -= 2 * Math.PI;
  if (radians < -Math.PI) radians += 2 * Math.PI;
  if (radians > Math.PI / 2) radians = Math.PI - radians;
  if (radians < -Math.PI / 2) radians = -Math.PI - radians;
  const square = radians * radians;
  let term = radians;
  let sum = term;
  for (let index = 1; index <= 12; index++) {
    term *= -square / (2 * index * (2 * index + 1));
    sum += term;
  }
  return sum;
}

export const geometryCos = (angle: number): number =>
  geometrySin(angle + Math.PI / 2);

export function geometryAtan2(y: number, x: number): number {
  if (x === 0) return Math.sign(y) * (Math.PI / 2);
  const ratio = Math.abs(y / x);
  const reciprocal = ratio > 1;
  let t = reciprocal ? 1 / ratio : ratio;
  const offset = t > 0.414213562373095;
  if (offset) t = (t - 1) / (t + 1);
  const square = t * t;
  let term = t;
  let sum = term;
  for (let index = 1; index <= 20; index++) {
    term *= -square;
    sum += term / (2 * index + 1);
  }
  if (offset) sum += Math.PI / 4;
  if (reciprocal) sum = Math.PI / 2 - sum;
  return (y < 0 ? -1 : 1) * (x < 0 ? Math.PI - sum : sum);
}
