// A textbook estimate (resistive force theory, drag across the tail twice the drag
// along it, no head) of how fast a tail with a travelling sine wave swims.

/** Wave steepness (wavenumber times height) at the "1.0×" setting. */
export const BASE_STEEPNESS = 0.57;

/** Swimming speed as a fraction of the speed the wave travels down the tail. */
export function speedFraction(steepness: number) {
  const b = (steepness * steepness) / 2;
  return b / (1 + 2 * b);
}

/** Swimming speed compared with both controls at "1.0×". */
export function relativeSpeed(beatRate: number, waveSize: number) {
  return (beatRate * speedFraction(waveSize * BASE_STEEPNESS)) / speedFraction(BASE_STEEPNESS);
}
