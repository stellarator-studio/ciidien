#!/usr/bin/env python3
"""Cut the 客委會 recordings into one file per reading and per example, for the audio sites.

The download page's zips (客語能力認證詞彙及音檔) read about ten entries per recording: the number,
each reading, the examples (in 四縣 and 饒平 again for the other places). data/audio/<year>-clips.tsv
says where each reading and example is in them; this cuts them out into the audio repos, one per
dialect, beside this one:

  ../ciidien-audio-<dialect>/<year>/<level>/<code>-w<i>.mp3      reading i (spokenReadings' order)
                             <year>/<level>/<code>-e<i>.mp3      example i
                             <year>/<level>/<code>-e<i>-<n>.mp3  example i read again (n = 1, 2)
                             clips.tsv                           the table's rows it was cut by

Mono, 24 kHz, 48 kbit/s mp3. Only recordings whose row differs from the repo's clips.tsv are cut
again (libmp3lame gives the same bytes for the same cut, so git sees only what changed); files no
row names are deleted. It does not commit or push. Each repo is published by its GitHub Pages
workflow, and keeps one year: for a new year, start its history afresh.

data/audio/<year>-clips.tsv: dialect, level, recording, clips.
- recording: "<zip name without spaces>/<mp3 name in it, / \\ : as _>" (mp3s in zips inside the zip
  too).
- clips: "<name> <from>-<to>" joined by ";", seconds in the recording; the cut is exactly this (the
  pauses around the sound included). Fix a wrong cut here and run this again.
The times come from matching the pauses of each recording to what the word list says it reads
(.work/notes/audio.md; checked against the per-entry recordings and by ear).

The zips are not fetched by fetch-raw.py: they are saved by hand in .work/raw/audio-zips/<year>/.
Usage: python3 -I scripts/audio-cut.py <dialect>... [--repos DIR]   (DIR: where the audio repos are)
"""
import argparse
import concurrent.futures as cf
import csv
import importlib.util
import os
import re
import subprocess
import sys
import tempfile
import zipfile

sys.dont_write_bytecode = True
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIALECTS = {"sixian": "四縣", "hailu": "海陸", "dabu": "大埔", "raoping": "饒平", "zhaoan": "詔安"}
COLS = ["dialect", "level", "recording", "clips"]
_spec = importlib.util.spec_from_file_location("fetch_raw", os.path.join(ROOT, "scripts", "fetch-raw.py"))
fetch_raw = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(fetch_raw)


def read_rows(path, dialect=None):
    if not os.path.exists(path):
        return {}
    with open(path, encoding="utf-8", newline="") as f:
        return {(r["level"], r["recording"]): r for r in csv.DictReader(f, delimiter="\t") if dialect is None or r["dialect"] == dialect}


def clips_of(row):
    """[(name, from, to)] of a row."""
    out = []
    for c in filter(None, row["clips"].split(";")):
        name, span = c.split(" ")
        a, b = span.split("-")
        out.append((name, float(a), float(b)))
    return out


def recordings(zips, dialect):
    """(key, read) for each mp3 of the dialect's zips, also in zips inside them."""
    def walk(z, group):
        for info in z.infolist():
            n = fetch_raw.entry_name(info)
            if "__MACOSX" in n:
                continue
            if n.lower().endswith(".mp3"):
                yield group + "/" + re.sub(r"[\\/:]+", "_", n), (lambda info=info: z.read(info))
            elif n.lower().endswith(".zip"):
                t = tempfile.TemporaryFile()
                with z.open(info) as s:
                    while b := s.read(1 << 22):
                        t.write(b)
                yield from walk(zipfile.ZipFile(t), group)

    for name in sorted(os.listdir(zips)):
        if name.endswith(".zip") and DIALECTS[dialect] in name:
            yield from walk(zipfile.ZipFile(os.path.join(zips, name)), re.sub(r"\s", "", name[:-4]))


def cut(data, clips, dest):
    """One ffmpeg for the recording: decode once, split, trim each clip. The channels are averaged
    with pan (aformat=channel_layouts=mono came out 3 dB louder in the mp3)."""
    probe = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=channels", "-of", "csv=p=0", "-"], input=data, capture_output=True)
    ch = int(probe.stdout.decode().strip() or 1)
    mix = "anull" if ch == 1 else "pan=mono|c0=" + "+".join(f"{1 / ch:.6f}*c{i}" for i in range(ch))
    graph = f"[0:a]{mix},aresample=24000,asplit={len(clips)}" + "".join(f"[s{i}]" for i in range(len(clips)))
    graph += "".join(f";[s{i}]atrim=start={a:.3f}:end={b:.3f},asetpts=PTS-STARTPTS[o{i}]" for i, (_, a, b) in enumerate(clips))
    cmd = ["ffmpeg", "-v", "error", "-nostdin", "-y", "-i", "-", "-filter_complex", graph]
    for i, (name, _, _) in enumerate(clips):
        cmd += ["-map", f"[o{i}]", "-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", "48k", dest(name)]
    r = subprocess.run(cmd, input=data, capture_output=True)
    return r.stderr.decode("utf-8", "replace").strip()


def run(dialect, year, table, repos):
    out = os.path.join(repos, f"ciidien-audio-{dialect}")
    if not os.path.isdir(out):
        sys.exit(f"no {out}: clone the audio repo there first")
    want = read_rows(table, dialect)
    have = read_rows(os.path.join(out, "clips.tsv"))
    todo = {k for k, r in want.items() if have.get(k, {}).get("clips") != r["clips"]}
    path = lambda level, name: os.path.join(out, year, level, name + ".mp3")
    # files of clips the table no longer has
    keep = {path(lv, n) for (lv, _), r in want.items() for n, _, _ in clips_of(r)}
    gone = [os.path.join(d, f) for d, _, fs in os.walk(os.path.join(out, year)) for f in fs if os.path.join(d, f) not in keep]
    for f in gone:
        os.remove(f)
    print(f"{dialect}: {len(want)} recordings, {len(todo)} to cut, {len(gone)} files deleted", flush=True)
    errors, failed, found = [], set(), set()
    by_key = {k[1]: k for k in todo}
    if todo:
        zips = os.path.join(ROOT, ".work", "raw", "audio-zips", year)
        # a few recordings read and waiting at a time: the 饒平 zips are 2.5 GB
        with cf.ThreadPoolExecutor(4) as ex:
            pending = {}

            def drain(n):
                while len(pending) > n:
                    done, _ = cf.wait(pending, return_when=cf.FIRST_COMPLETED)
                    for f in done:
                        if e := f.result():
                            errors.append(f"{pending[f][1]}: {e}")
                            failed.add(pending[f])
                        del pending[f]

            for key, read in recordings(zips, dialect):
                k = by_key.get(key)
                if k is None:
                    continue
                found.add(k)
                os.makedirs(os.path.join(out, year, k[0]), exist_ok=True)
                pending[ex.submit(cut, read(), clips_of(want[k]), lambda n, lv=k[0]: path(lv, n))] = k
                drain(4)
            drain(0)
    missing = todo - found
    with open(os.path.join(out, "clips.tsv"), "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, COLS, delimiter="\t", lineterminator="\n")
        w.writeheader()
        # a recording not found or not cut keeps its old row (none if new), so the next run tries it again
        stale = missing | failed
        rows = {k: (have[k] if k in stale else r) for k, r in want.items() if k not in stale or k in have}
        w.writerows(rows[k] for k in sorted(rows, key=lambda k: (int(k[0]), k[1])))
    print(f"{dialect}: cut {len(found)}, not in the zips {len(missing)}, ffmpeg errors {len(errors)}", *errors[:3], sep="\n" if errors else " ")
    return not missing and not errors


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("dialects", nargs="+", choices=list(DIALECTS))
    p.add_argument("--repos", default=os.path.dirname(ROOT), help="where the audio repos are (default: beside this one)")
    a = p.parse_args()
    tables = sorted(f for f in os.listdir(os.path.join(ROOT, "data", "audio")) if re.fullmatch(r"\d+-clips\.tsv", f))
    if not tables:
        sys.exit("no data/audio/<year>-clips.tsv")
    year = tables[-1].split("-")[0]
    ok = all([run(d, year, os.path.join(ROOT, "data", "audio", tables[-1]), a.repos) for d in a.dialects])
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
