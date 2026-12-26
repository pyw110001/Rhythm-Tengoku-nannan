"""Print or verify the timing map for the uncut Dandelion Hill A recording."""
import argparse
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[1]
AUDIO = ROOT / "audio-source/dandelion-hill-suno-a.mp3"
CHART = ROOT / "src/hill-rhythm.ts"

# Zero-based pulse index to approximate milliseconds. The first sound is a
# pickup. Follow the main pulse through the slowing outro, stopping at the
# final audible attack. No fourth attack is present in bar 22.
ANCHORS = {
    0: 706, 4: 3842, 16: 13364, 24: 19810, 32: 26262, 40: 32708, 48: 39160,
    56: 45626, 64: 52090, 72: 58562, 78: 63438, 80: 65188, 84: 68448, 86: 70192,
}


def measure(path):
    audio, rate = sf.read(path, dtype="float32")
    if rate != 48000 or audio.ndim != 2 or audio.shape[1] != 2:
        raise ValueError("Expected the stereo Hill recording at 48 kHz.")
    duration = 1000 * len(audio) / rate

    # Match the workshop measurement: a 32 ms window every 2 ms. Normalize
    # each band independently so soft high-frequency attacks remain visible.
    size, hop = 1536, 96
    window = np.hanning(size)
    mono = np.pad(audio.mean(axis=1), size // 2)
    frames = np.lib.stride_tricks.sliding_window_view(mono, size)[::hop]
    freq = np.fft.rfftfreq(size, 1 / rate)
    bands = [(freq >= lo) & (freq < hi) for lo, hi in [(20, 160), (160, 2700), (2700, 12000)]]
    flux = np.zeros((3, len(frames)))
    for i in range(1, len(frames), 512):
        spectrum = np.sqrt(np.abs(np.fft.rfft(frames[i - 1:i + 512] * window)))
        rise = np.maximum(0, np.diff(spectrum, axis=0))
        for row, mask in zip(flux, bands):
            row[i:i + len(rise)] = rise[:, mask].sum(axis=1)
    for row in flux:
        row[:] = np.convolve(row, np.hanning(13), "same")
        row /= max(np.percentile(row, 99.5), 1e-9)
    strength = np.array([0.34, 0.36, 0.30]) @ flux
    times = np.arange(len(strength)) * hop * 1000 / rate

    # Restrict each search to the local pulse. This excludes the syncopated
    # transient near 18.0 s just ahead of the softer third beat in bar 6.
    beats = []
    estimates = np.interp(np.arange(max(ANCHORS) + 1), list(ANCHORS), list(ANCHORS.values()))
    for index, estimate in enumerate(estimates):
        lo, hi = np.searchsorted(times, [estimate - 80, estimate + 80])
        if lo >= hi or strength[lo:hi].max() < 0.28:
            raise ValueError(f"Missing pulse in bar {index // 4 + 1}, beat {index % 4 + 1}")
        beats.append(round(times[lo + np.argmax(strength[lo:hi])]))

    lines = [
        f"export const HILL_DURATION_MS = {duration};",
        f"export const HILL_BEAT_MS = {round(np.median(np.diff(beats)))};",
        "const attacksMs = [",
    ]
    for start in range(0, len(beats), 4):
        lines.append(f"  {beats[start:start + 4]}, // {start // 4 + 1}")
    return "\n".join([*lines, "] as const;"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Verify the checked-in timings.")
    parser.add_argument("--audio", type=Path, default=AUDIO, help="A local copy of the same recording.")
    args = parser.parse_args()
    timing = measure(args.audio)
    if args.check:
        if timing not in CHART.read_text(encoding="utf-8"):
            raise SystemExit("Hill timing map differs. Run scripts/prepare-hill.py to inspect the measurements.")
        print("Verified Hill duration, median beat and 87 measured attacks against", CHART)
    else:
        print(timing)
