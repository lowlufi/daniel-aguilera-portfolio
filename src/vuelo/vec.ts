/*
 * Small vector math for the hot loops. `Math.hypot` is exact for huge or tiny
 * values, and pays for it: in V8 it's ~3.5× slower than the plain square root,
 * and the game calls it thousands of times a frame (collisions, AI, missiles).
 * Game distances are a few px to a few hundred km, so the plain form is exact
 * to the last bit that matters.
 */

/** Length of (x, y): the same as `Math.hypot` with two numbers, for game-sized values. */
export function hyp(x: number, y: number): number {
  return Math.sqrt(x * x + y * y);
}
