"""Analyze a local recording and export its beat times and a click preview."""

import argparse
import csv
import math
import subprocess
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory

import librosa
import numpy as np
from scipy.ndimage import median_filter


SAMPLE_RATE = 22050
HOP_LENGTH = 256


@dataclass(frozen=True)
class BeatMap:
    times: np.ndarray
    bpm: float
    local_bpms: np.ndarray
    reviews: list[str]


def ffmpeg(*args: str, audio: bytes | None = None) -> bytes:
    result = subprocess.run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", *args],
        input=audio, capture_output=True, check=True,
    )
    return result.stdout


def decode(source: Path) -> np.ndarray:
    raw = ffmpeg(
        "-i", str(source), "-map", "0:a:0", "-ac", "1", "-ar", str(SAMPLE_RATE),
        "-f", "f32le", "pipe:1",
    )
    return np.frombuffer(raw, dtype="<f4")


def track_beats(samples: np.ndarray, fixed_bpm: float | None) -> BeatMap:
    if not np.any(samples):
        raise ValueError("音频没有可用于提取节拍的声音。")
    onset = librosa.onset.onset_strength(y=samples, sr=SAMPLE_RATE, hop_length=HOP_LENGTH)
    rhythm_args = {"sr": SAMPLE_RATE, "hop_length": HOP_LENGTH}
    bpm = fixed_bpm
    tempo_guide = fixed_bpm
    if fixed_bpm is None:
        tempogram = librosa.feature.tempogram(
            onset_envelope=onset, win_length=round(4 * SAMPLE_RATE / HOP_LENGTH), **rhythm_args,
        )
        bpm = float(librosa.feature.tempo(tg=tempogram, **rhythm_args).item())
        local_tempo = librosa.feature.tempo(tg=tempogram, aggregate=None, **rhythm_args)
        # Suppress brief tempo jumps while keeping changes that last across beats.
        tempo_guide = median_filter(local_tempo, size=87, mode="nearest")

    _, frames = librosa.beat.beat_track(onset_envelope=onset, bpm=tempo_guide, **rhythm_args)
    times = librosa.frames_to_time(frames, **rhythm_args)
    times_in_recording = times < len(samples) / SAMPLE_RATE
    times, frames = times[times_in_recording], frames[times_in_recording]
    if len(times) < 2:
        raise ValueError("可辨认的拍点少于两拍，无法生成节拍表。")

    intervals = np.diff(times)
    strengths = np.array([onset[max(0, frame - 4):frame + 5].max() for frame in frames])
    weak_threshold = np.percentile(strengths, 75) * 0.28
    local_bpms = np.empty(len(times))
    reviews = []
    for index, strength in enumerate(strengths):
        nearby = intervals[max(0, index - 2):index + 2]
        local_bpms[index] = 60 / np.median(nearby)
        reasons = []
        if strength < weak_threshold:
            reasons.append("起音较弱")
        if nearby.max() / nearby.min() > 1.16:
            reasons.append("拍距变化")
        reviews.append("、".join(reasons))
    return BeatMap(times, bpm, local_bpms, reviews)


def find_downbeat(times: np.ndarray, confirmed_ms: float) -> int:
    distance = np.abs(times * 1000 - confirmed_ms)
    index = int(np.argmin(distance))
    tolerance_ms = min(125, np.median(np.diff(times)) * 350)
    if distance[index] > tolerance_ms:
        raise ValueError(f"{confirmed_ms:g} ms 附近没有检测到拍点，请参照对拍试听确认首拍。")
    return index


def save_table(path: Path, beat_map: BeatMap, first_downbeat: int | None, beats_per_bar: int | None):
    with path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file)
        writer.writerow(["beat", "time_ms", "local_bpm", "bar", "beat_in_bar", "review"])
        for index, time in enumerate(beat_map.times):
            bar = in_bar = ""
            if first_downbeat is not None and index >= first_downbeat:
                bar_index, beat_index = divmod(index - first_downbeat, beats_per_bar)
                bar, in_bar = bar_index + 1, beat_index + 1
            writer.writerow([index + 1, round(time * 1000), f"{beat_map.local_bpms[index]:.1f}",
                             bar, in_bar, beat_map.reviews[index]])


def save_preview(source: Path, path: Path, times: np.ndarray, length: int,
                 first_downbeat: int | None, beats_per_bar: int | None):
    downbeats = np.zeros(len(times), dtype=bool)
    if first_downbeat is not None:
        downbeats[first_downbeat::beats_per_bar] = True

    click_args = {"sr": SAMPLE_RATE, "length": length}
    soft = librosa.clicks(times=times[~downbeats], click_freq=1100, click_duration=0.044, **click_args)
    accent = librosa.clicks(times=times[downbeats], click_freq=1860, click_duration=0.060, **click_args)
    ticks = np.asarray(soft * 0.14 + accent * 0.22, dtype="<f4")
    ffmpeg(
        "-y", "-i", str(source), "-f", "f32le", "-ac", "1", "-ar", str(SAMPLE_RATE), "-i", "pipe:0",
        "-filter_complex", "[0:a:0]volume=0.77[music];[music][1:a:0]amix=inputs=2:duration=first:normalize=0[mix]",
        "-map", "[mix]", "-c:a", "libmp3lame", "-b:a", "192k", str(path), audio=ticks.tobytes(),
    )


def main():
    parser = argparse.ArgumentParser(description="提取本地音频的逐拍时间和对拍试听。")
    parser.add_argument("source", type=Path, help="原始 MP3")
    parser.add_argument("--out-dir", type=Path, required=True, help="节拍表和试听的输出目录")
    parser.add_argument("--bpm", type=float, help="已经确认的固定 BPM，用于纠正半速或倍速识别")
    parser.add_argument("--downbeat-ms", type=float, help="已经确认的小节第一拍时间，单位毫秒")
    parser.add_argument("--beats-per-bar", type=int, help="已经确认的固定每小节拍数")
    args = parser.parse_args()

    if not args.source.is_file():
        parser.error(f"找不到音频文件 {args.source}")
    if args.bpm is not None and (not math.isfinite(args.bpm) or args.bpm <= 0):
        parser.error("BPM 必须为正数。")
    if (args.downbeat_ms is None) != (args.beats_per_bar is None):
        parser.error("请同时提供 --downbeat-ms 和 --beats-per-bar。")
    if args.downbeat_ms is not None and (not math.isfinite(args.downbeat_ms) or args.downbeat_ms < 0
                                        or args.beats_per_bar < 1):
        parser.error("小节首拍时间必须为非负数，每小节拍数必须为正整数。")

    try:
        samples = decode(args.source)
        beat_map = track_beats(samples, args.bpm)
        first_downbeat = None if args.downbeat_ms is None else find_downbeat(beat_map.times, args.downbeat_ms)
        args.out_dir.mkdir(parents=True, exist_ok=True)
        table_name = f"{args.source.stem}-beats.csv"
        preview_name = f"{args.source.stem}-clicks.mp3"
        with TemporaryDirectory(dir=args.out_dir) as working:
            table = Path(working) / table_name
            preview = Path(working) / preview_name
            save_table(table, beat_map, first_downbeat, args.beats_per_bar)
            save_preview(args.source, preview, beat_map.times, len(samples), first_downbeat, args.beats_per_bar)
            table.replace(args.out_dir / table_name)
            preview.replace(args.out_dir / preview_name)
    except subprocess.CalledProcessError as error:
        parser.exit(1, f"FFmpeg 处理失败\n{error.stderr.decode(errors='replace').strip()}\n")
    except (OSError, ValueError) as error:
        parser.exit(1, f"节拍提取失败\n{error}\n")

    print(f"主 BPM {beat_map.bpm:.1f}，共 {len(beat_map.times)} 拍，首拍 {round(beat_map.times[0] * 1000)} ms。")
    if first_downbeat is None:
        print("小节位置待确认。对拍试听使用普通拍点声。")
    print(args.out_dir / table_name)
    print(args.out_dir / preview_name)


if __name__ == "__main__":
    main()
