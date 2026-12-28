/** Deterministic absolute time and calibrated accents, shared with the offline viewer. */
export interface WorldFrame {
  time: number;
  beat: number;
  pulse: number;
  hit: number;
  progress: number;
  reduced: boolean;
}
