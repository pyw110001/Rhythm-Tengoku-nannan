"""Rebuild the 24-bar game edit from the approved Suno B recording."""

import argparse
import csv
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import soundfile as sf


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "audio-source"
RATE = 48000
BPM = 110
BEATS = 24 * 4
PREROLL = 0.014


def render():
    audio, rate = sf.read(SOURCE / "brass-button-starlight-suno-b.mp3", dtype="float32")
    with (SOURCE / "starlight-edits.csv").open(encoding="utf-8") as table:
        edits = list(csv.DictReader(table))
    if rate != RATE or audio.shape[1:] != (2,) or len(edits) != BEATS:
        raise ValueError("Expected the stereo 48 kHz Suno B source and 96 edits.")

    grid = np.rint(np.arange(BEATS + 1) * RATE * 60 / BPM).astype(int)
    result = np.empty((grid[-1], 2), dtype="float32")
    # Keep the leading edge of the first attack. Each join falls between attacks,
    # on similar waveform cycles in both channels. No global pitch shift.
    src = round((float(edits[0]["source_beat_s"]) - PREROLL) * RATE)
    width = round(0.018 * RATE)
    fade = (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, width)))[:, None]
    for i, edit in enumerate(edits):
        length = grid[i + 1] - grid[i]
        at, trim = int(edit["join_offset_samples"]), int(edit["trim_samples"])
        anchor = round((float(edit["source_beat_s"]) - PREROLL) * RATE)
        if int(edit["beat"]) != i + 1 or abs(src - anchor) > RATE * 0.004 or not 0 < at < length - width:
            raise ValueError(f"Invalid timing edit at beat {i + 1}")
        before = audio[src:src + length]
        after = audio[src + trim:src + trim + length]
        out = result[grid[i]:grid[i + 1]]
        out[:at] = before[:at]
        join = slice(at, at + width)
        out[join] = (1 - fade) * before[join] + fade * after[join]
        out[at + width:] = after[at + width:]
        src += length + trim
    result[:288] *= np.sin(np.linspace(0, np.pi / 2, 288))[:, None] ** 2
    result[-8400:] *= np.cos(np.linspace(0, np.pi / 2, 8400))[:, None] ** 2
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=SOURCE / "brass-button-starlight.mp3")
    output = parser.parse_args().output
    with TemporaryDirectory(dir=output.parent) as work:
        master, encoded = Path(work) / "master.wav", Path(work) / "edit.mp3"
        sf.write(master, render(), RATE, subtype="PCM_24")
        subprocess.run([
            "ffmpeg", "-nostdin", "-v", "error", "-i", str(master), "-map", "0:a:0", "-map_metadata", "-1",
            "-c:a", "libmp3lame", "-b:a", "192k", "-ar", str(RATE), "-write_xing", "1",
            "-metadata", "title=铜钮与星光 · Brass Button Starlight", "-metadata", "album=Mallow 的夜灯工坊",
            "-metadata", "comment=Suno take B / 110 BPM / 24 bars", str(encoded),
        ], check=True)
        if sf.info(encoded).frames != round(BEATS * RATE * 60 / BPM):
            raise ValueError("Encoded duration does not match the game chart.")
        encoded.replace(output)
    print(output)
