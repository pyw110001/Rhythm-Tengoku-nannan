/** Start and end are on the recording clock. A tap has no duration. */
export interface Gesture {
  atMs: number;
  endMs: number;
  /** Number of consecutive taps or short puffs left, including this one. */
  run: number;
}

export function note(atMs: number, endMs = atMs, run = 1): Gesture {
  return { atMs, endMs, run };
}

export function burst(...times: number[]) {
  return times.map((atMs, i) => note(atMs, atMs, times.length - i));
}

type Pending<T> = { note: Gesture; event: T; start: number };
type Outcome<T> = Pending<T> & { ok: boolean; timeMs: number };

/** Reserve the attack, but award a hold only at its tail. A late frame or a
 * release between frames must settle it exactly once. No release beat required. */
export class Sustain<T> {
  pending: Pending<T> | null = null;
  last: Outcome<T> | null = null;
  playedThrough = -Infinity;

  accept(note: Gesture, event: T, start: number) {
    this.playedThrough = note.atMs;
    if (note.endMs === note.atMs) return false;
    this.pending = { note, event, start };
    this.last = null;
    return true;
  }

  settle(ms: number, release = false, reportedMs = ms): Outcome<T> | null {
    const held = this.pending;
    if (!held || Number.isNaN(ms)) return null;
    const ok = ms >= held.note.endMs;
    if (!ok && !release) return null;
    this.pending = null;
    this.last = { ...held, ok, timeMs: ok ? held.note.endMs : reportedMs };
    return this.last;
  }

  reset() {
    this.pending = this.last = null;
    this.playedThrough = -Infinity;
  }
}
