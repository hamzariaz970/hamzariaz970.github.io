"""Split the public DB-IP City Lite CSV into small, independently readable pages."""

import csv
import gzip
import json
import socket
import sys
from pathlib import Path


PAGE_SIZE = 8192


def write_pages(source, destination, version):
    folder = destination / version
    folder.mkdir(parents=True, exist_ok=True)
    index = {"version": version, "ipv4": [], "ipv6": []}
    rows = []
    previous_end = {}

    def flush():
        if not rows:
            return
        family = "ipv4" if len(rows[0][0]) == 8 else "ipv6"
        starts = index[family]
        page = folder / f"{family}-{len(starts)}.gz"
        with gzip.open(page, "wt", encoding="utf-8", compresslevel=4) as output:
            json.dump(rows, output, ensure_ascii=False, separators=(",", ":"))
        starts.append(rows[0][0])
        rows.clear()

    for start, end, _, country, region, city, *_ in csv.reader(source):
        family = socket.AF_INET6 if ":" in start else socket.AF_INET
        first = socket.inet_pton(family, start).hex()
        last = socket.inet_pton(family, end).hex()
        if first > last or first <= previous_end.get(family, ""):
            raise ValueError("Unsorted or overlapping DB-IP ranges")
        previous_end[family] = last
        if country in ("ZZ", "XX", ""):
            continue
        if len(rows) >= PAGE_SIZE or (rows and len(first) != len(rows[0][0])):
            flush()
        # Keep city-level labels only. Discard coordinates and neighborhood suffixes.
        rows.append([first, last, country, region.strip(), city.split(" (", 1)[0].strip()])
    flush()
    if not index["ipv4"] or not index["ipv6"]:
        raise ValueError("Incomplete address families")
    (destination / "index.json").write_text(json.dumps(index), encoding="utf-8")
    (destination / "NOTICE.txt").write_text(
        f"DB-IP City Lite {version} by DB-IP https://db-ip.com/\n"
        "Source: https://db-ip.com/db/download/ip-to-city-lite\n"
        "CC BY 4.0 https://creativecommons.org/licenses/by/4.0/\n"
        "Adapted into grouped ranges with country, region and city labels. "
        "Coordinates and parenthetical city suffixes removed.\n", encoding="utf-8")


if __name__ == "__main__":
    with gzip.open(sys.argv[1], "rt", encoding="utf-8") as source:
        write_pages(source, Path(sys.argv[2]), sys.argv[3])
