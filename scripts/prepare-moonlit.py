"""Cut the approved Moonlit Paws A recording and measure the shipped MP3, or verify it with --check."""
import argparse
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "audio-source/moonlit-paws-suno-a.mp3"
AUDIO = ROOT / "public/audio/moonlit-paws.mp3"
OUTPUT = ROOT / "src/moonlit.ts"
START = 12.778  # 32 ms of room before the first bass note of bar 5.
DURATION = 72
RATE = 48000
# Zero-based beat index to seconds in the source. The band slows in the last bar.
ANCHORS = {0: 12.810, 12: 21.692, 24: 30.630, 36: 39.580, 56: 54.596,
           80: 72.610, 92: 81.650, 94: 83.232, 95: 84.064}
# Bars with audible triplet accents in both halves.
FILLS = (9, 10, 15, 16, 17)


def render(destination):
    # Keep the performance intact. Fade only the two edges of the continuous cut.
    subprocess.run([
        "ffmpeg", "-nostdin", "-v", "error", "-i", str(SOURCE), "-map", "0:a:0", "-map_metadata", "-1",
        "-af", f"atrim=start={START}:duration={DURATION},asetpts=PTS-STARTPTS,"
               f"afade=in:d=0.008:curve=hsin,afade=out:st={DURATION - 0.52}:d=0.52:curve=hsin",
        "-c:a", "libmp3lame", "-b:a", "192k", "-ar", str(RATE), "-write_xing", "1",
        "-metadata", "title=月光猫步 · Moonlit Paws", "-metadata", "album=Mallow 的夜灯工坊",
        "-metadata", "comment=Suno take A / 80 BPM / 24 bars", str(destination),
    ], check=True)


def measure(path):
    music, rate = sf.read(path, dtype="float32")
    if rate != RATE or music.shape != (DURATION * RATE, 2):
        raise ValueError("Expected the 72-second stereo game recording at 48 kHz.")
    size, hop = 1536, 96
    x = np.pad(music.mean(axis=1), size // 2)
    frames = np.lib.stride_tricks.sliding_window_view(x, size)[::hop]
    freq = np.fft.rfftfreq(size, 1 / rate)
    bands = [(freq >= lo) & (freq < hi) for lo, hi in [(20, 160), (160, 2700), (2700, 12000)]]
    flux = np.zeros((3, len(frames)))
    # Balance bass, lead and brush transients. Overlap chunks by one frame for the derivative.
    for i in range(1, len(frames), 512):
        batch = frames[i - 1:i + 512]
        spec = np.sqrt(np.abs(np.fft.rfft(batch * np.hanning(size))))
        rise = np.maximum(np.diff(spec, axis=0), 0)
        for band, mask in enumerate(bands):
            flux[band, i:i + len(rise)] = rise[:, mask].sum(axis=1)
    for row in flux:
        row[:] = np.convolve(row, np.hanning(13), "same")
        row /= np.percentile(row, 99.5)
    envelope = np.array([0.34, 0.36, 0.30]) @ flux
    times = np.arange(len(envelope)) * hop / rate

    def attack(beat, radius, threshold):
        estimate = np.interp(beat, list(ANCHORS), list(ANCHORS.values())) - START
        lo, hi = np.searchsorted(times, [max(0, estimate - radius), estimate + radius])
        at = lo + np.argmax(envelope[lo:hi])
        if envelope[at] < threshold:
            raise ValueError(f"Weak attack at {times[at]:.3f}s ({envelope[at]:.2f}). Check the edit.")
        return round(times[at] * 1000)

    lines = [
        "// Generated from the game MP3 by scripts/prepare-moonlit.py. All positions in milliseconds.",
        f"export const TRACK_DURATION_MS = {DURATION * 1000};",
        "export const attacksMs = [",
    ]
    for bar in range(1, 25):
        beats = [attack(4 * (bar - 1) + beat, 0.055, 0.28) for beat in range(4)]
        lines.append(f"  {beats}, // {bar}")
    lines.extend([
        "] as const;", "",
        "// Two inner accents for each half of the bar, in playing order.",
        "export const tripletsMs: Record<number, readonly [number, number, number, number]> = {",
    ])
    for bar in FILLS:
        accents = [attack(4 * (bar - 1) + step / 3, 0.044, 0.22) for step in (2, 4, 8, 10)]
        lines.append(f"  {bar}: {accents},")
    return "\n".join([*lines, "};", ""])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    if parser.parse_args().check:
        if OUTPUT.read_text(encoding="utf-8") != measure(AUDIO):
            raise SystemExit("Timing map is out of date. Run scripts/prepare-moonlit.py.")
        print("Verified game MP3 attacks against", OUTPUT)
    else:
        with TemporaryDirectory(dir=AUDIO.parent) as work:
            edit = Path(work) / AUDIO.name
            render(edit)
            content = measure(edit)
            edit.replace(AUDIO)
        OUTPUT.write_text(content, encoding="utf-8", newline="\n")
        print(AUDIO, OUTPUT)
