#!/usr/bin/env python3
"""Fetch 客委會 客語能力認證 vocabulary files into .work/raw/.

Source: https://elearning.hakka.gov.tw/hakka/mooc/download.php?page=N
Each vocabulary item is a large zip (audio + documents). The server supports
HTTP Range requests, so only the zip central directory and the document
entries (pdf/ods/xlsx/...) are downloaded; audio is listed but not fetched.

Output (relative to <repo>/.work/raw/):
  _source/pages/download-p<N>.html      page snapshots
  _source/data.gov.tw-176002.csv        dataset list from data.gov.tw
  _source/zip-listings/<zip>.tsv        full entry listing of every zip (incl. audio)
  <year>/<zip stem>/<document>          extracted documents, original names
  manifest.tsv                          one row per extracted document

Stdlib only. Re-runnable: documents already saved with the right size are skipped.
Usage: python3 -I scripts/fetch-raw.py [--dry-run]   (or: npm run fetch-raw)
"""
import concurrent.futures as cf
import csv
import datetime as dt
import hashlib
import html
import io
import re
import sys
import time
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

BASE = "https://elearning.hakka.gov.tw/hakka/mooc/download.php?page={}"
DATASET_CSV = "https://cloud.hakka.gov.tw/Pub/Opendata/DTST20251200010.csv"
UA = {"User-Agent": "Mozilla/5.0 (ciidien raw fetcher)"}
DOC_EXT = (".pdf", ".ods", ".xls", ".xlsx", ".csv", ".doc", ".docx", ".odt")
ROOT = Path(__file__).resolve().parent.parent / ".work" / "raw"


def get(url, headers=None, retries=4):
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={**UA, **(headers or {})})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read(), r.headers
        except Exception:
            if i == retries - 1:
                raise
            time.sleep(2 ** i)


class HttpFile(io.RawIOBase):
    """Seekable read-only file over HTTP Range requests."""

    def __init__(self, url):
        self.url, self.pos = url, 0
        _, h = get(url, {"Range": "bytes=0-0"})
        self.size = int(h["Content-Range"].rsplit("/", 1)[1])
        self.last_modified = h.get("Last-Modified", "")

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, off, whence=0):
        self.pos = off if whence == 0 else self.pos + off if whence == 1 else self.size + off
        return self.pos

    def read(self, n=-1):
        if n < 0:
            n = self.size - self.pos
        if n == 0 or self.pos >= self.size:
            return b""
        end = min(self.pos + n, self.size) - 1
        b, _ = get(self.url, {"Range": f"bytes={self.pos}-{end}"})
        self.pos += len(b)
        return b

    def readinto(self, buf):
        d = self.read(len(buf))
        buf[: len(d)] = d
        return len(d)


def entry_name(info):
    n = info.filename
    if info.flag_bits & 0x800:
        return n
    try:
        raw = n.encode("cp437")
    except UnicodeEncodeError:  # zipfile already decoded it (Info-ZIP Unicode Path extra field)
        return n
    for enc in ("utf-8", "cp950", "big5"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            pass
    return n


def scan_pages():
    """Return [(year_label, zip_name, url)] in page order, saving page snapshots."""
    out, seen = [], set()
    pages = ROOT / "_source" / "pages"
    pages.mkdir(parents=True, exist_ok=True)
    for p in range(1, 30):
        body, _ = get(BASE.format(p))
        s = body.decode("utf-8", "replace")
        links = list(re.finditer(r'href="([^"]+\.zip)"', s))
        if not links:
            break
        (pages / f"download-p{p}.html").write_text(s, encoding="utf-8")
        # Walk the page text in order; the latest "NNN年…" heading labels following links.
        tokens = re.finditer(r'href="([^"]+\.zip)"|>([^<>]*?(\d{3})\s*年[^<>]*)<', s)
        year = None
        for m in tokens:
            if m.group(3):
                year = m.group(3)
                continue
            url = html.unescape(m.group(1))
            if url in seen:
                continue
            seen.add(url)
            name = urllib.parse.unquote(url.rsplit("/", 1)[1])
            y = re.match(r"\s*(\d{3})", name)
            out.append((y.group(1) if y else (year or "unknown"), name, url))
    return out


def safe(name):
    return re.sub(r'[\\/:*?"<>|]', "_", name).strip()


def process(item, dry):
    year, zname, url = item
    hf = HttpFile(url)
    z = zipfile.ZipFile(io.BufferedReader(hf, buffer_size=1 << 16))
    stem = safe(zname[:-4] if zname.lower().endswith(".zip") else zname)
    listing = ROOT / "_source" / "zip-listings" / f"{stem}.tsv"
    listing.parent.mkdir(parents=True, exist_ok=True)
    infos = [(entry_name(i), i) for i in z.infolist()]
    with listing.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, delimiter="\t", lineterminator="\n")
        w.writerow(["path", "size", "compressed", "crc32", "date_time"])
        for n, i in infos:
            w.writerow([n, i.file_size, i.compress_size, f"{i.CRC:08x}", "%04d-%02d-%02d %02d:%02d:%02d" % i.date_time])
    rows = []
    for n, i in infos:
        if n.endswith("/") or not n.lower().endswith(DOC_EXT):
            continue
        dest = ROOT / year / stem / safe(n.rsplit("/", 1)[-1])
        status = "skip-exists"
        if not (dest.exists() and dest.stat().st_size == i.file_size):
            status = "dry-run"
            if not dry:
                data = z.read(i)
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(data)
                status = "fetched"
        sha = hashlib.sha256(dest.read_bytes()).hexdigest() if dest.exists() else ""
        rows.append({
            "year": year, "zip_name": zname, "zip_url": url, "zip_size": hf.size,
            "zip_last_modified": hf.last_modified, "entry_path": n, "entry_size": i.file_size,
            "entry_crc32": f"{i.CRC:08x}", "saved_path": str(dest.relative_to(ROOT)),
            "sha256": sha, "status": status,
        })
    return zname, rows


def main():
    dry = "--dry-run" in sys.argv
    started = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    src = ROOT / "_source"
    src.mkdir(parents=True, exist_ok=True)
    (src / "data.gov.tw-176002.csv").write_bytes(get(DATASET_CSV)[0])

    items = scan_pages()
    # 112 大埔's 基礎級暨初級 is titled 「辭彙」
    is_vocab = lambda name: "詞彙" in name or "辭彙" in name
    vocab = [it for it in items if is_vocab(it[1])]
    skipped = [it for it in items if not is_vocab(it[1])]
    print(f"zips on pages: {len(items)}, vocabulary zips: {len(vocab)}")
    for y, n, _ in skipped:
        print(f"  not vocabulary, skipped: [{y}] {n}")

    all_rows, errors = [], []
    with cf.ThreadPoolExecutor(max_workers=6) as ex:
        futs = {ex.submit(process, it, dry): it for it in vocab}
        for f in cf.as_completed(futs):
            y, n, _ = futs[f]
            try:
                _, rows = f.result()
                all_rows += rows
                print(f"  ok [{y}] {n}: {len(rows)} documents")
            except Exception as e:  # report and continue with the other zips
                errors.append((y, n, repr(e)))
                print(f"  ERROR [{y}] {n}: {e!r}")

    all_rows.sort(key=lambda r: (r["year"], r["zip_name"], r["entry_path"]))
    with (ROOT / "manifest.tsv").open("w", encoding="utf-8", newline="") as f:
        cols = ["year", "zip_name", "entry_path", "saved_path", "entry_size", "entry_crc32",
                "sha256", "zip_size", "zip_last_modified", "zip_url", "status"]
        w = csv.DictWriter(f, fieldnames=cols, delimiter="\t", lineterminator="\n", extrasaction="ignore")
        w.writeheader()
        w.writerows(all_rows)
    (ROOT / "FETCHED_AT").write_text(started + "\n", encoding="utf-8")
    print(f"documents: {len(all_rows)}, errors: {len(errors)}")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
