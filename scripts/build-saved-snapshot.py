"""Build a private district snapshot from an authorized Maharashtra UDYAM CSV."""
import argparse
import csv
import gzip
import hashlib
import json
import re
import sqlite3
from collections import Counter, defaultdict
from itertools import islice
from pathlib import Path
from tempfile import TemporaryDirectory

COLUMNS = ["LG_ST_Code", "State", "LG_DT_Code", "District", "Pincode", "RegistrationDate",
           "EnterpriseName", "CommunicationAddress", "Activities"]
CHUNK_ROWS = 1000
MAX_ASSET_BYTES = 1_000_000
DISTRICT_ALIASES = {
    "chhatrapati sambhajinagar": ("aurangabad", "Aurangabad (Chhatrapati Sambhajinagar)"),
    "aurangabad": ("aurangabad", "Aurangabad (Chhatrapati Sambhajinagar)"),
    "ahilyanagar": ("ahmednagar", "Ahmednagar (Ahilyanagar)"),
    "ahmednagar": ("ahmednagar", "Ahmednagar (Ahilyanagar)"),
    "ahmadnagar": ("ahmednagar", "Ahmednagar (Ahilyanagar)"),
}


def district_identity(value):
    name = " ".join(value.split())
    key = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    if not key or len(key) > 80:
        raise ValueError("Missing or invalid source district name.")
    return DISTRICT_ALIASES.get(name.lower(), (key, name.title()))


def encoded(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()


def write_chunk(output, prefix, number, batch):
    payload = gzip.compress(encoded(batch), mtime=0)
    path = f"{prefix}-{number:04d}.json.gz"
    if len(payload) > MAX_ASSET_BYTES:
        raise ValueError("A compressed chunk exceeds the GitHub Contents API limit.")
    (output / path).write_bytes(payload)
    return {"path": path, "rows": len(batch), "sha256": hashlib.sha256(payload).hexdigest()}


def write_chunks(output, prefix, rows):
    parts = []
    while batch := list(islice(rows, CHUNK_ROWS)):
        parts.append(write_chunk(output, prefix, len(parts) + 1, batch))
    return parts


SECTOR_RANGES = {
    "manufacturing": (10, 33),
    "services": (49, 99),
    "trading": (45, 47),
}


def write_sectors(output, rows):
    sectors = {key: {"rows": 0, "parts": []} for key in SECTOR_RANGES}
    buffers = {key: [] for key in sectors}

    def flush(key):
        batch = buffers[key]
        if batch:
            entry = sectors[key]
            entry["parts"].append(write_chunk(output, f"sector-{key}", len(entry["parts"]) + 1, batch))
            entry["rows"] += len(batch)
            batch.clear()

    for row in rows:
        try:
            activities = json.loads(row[8]) if row[8].strip() else []
        except json.JSONDecodeError:
            continue
        if not isinstance(activities, list):
            continue
        divisions = set()
        for activity in activities:
            if not isinstance(activity, dict):
                continue
            code = str(activity.get("NIC5DigitId", "")).strip()
            if re.fullmatch(r"[0-9]{5}", code):
                divisions.add(int(code[:2]))
        for key, (lower, upper) in SECTOR_RANGES.items():
            if any(lower <= division <= upper for division in divisions):
                buffers[key].append(row)
                if len(buffers[key]) == CHUNK_ROWS:
                    flush(key)
    for key in sectors:
        flush(key)
    return sectors


def build(source, output, source_label="district-source"):
    district = None
    output.mkdir()
    descriptions = defaultdict(Counter)
    coverage = Counter()
    with TemporaryDirectory() as scratch, sqlite3.connect(Path(scratch) / "index.sqlite") as db:
        db.executescript("""
            CREATE TABLE records (id INTEGER PRIMARY KEY, payload TEXT NOT NULL);
            CREATE TABLE activities (code TEXT NOT NULL, id INTEGER NOT NULL, PRIMARY KEY(code, id));
        """)
        with source.open(encoding="utf-8-sig", newline="") as stream:
            reader = csv.reader(stream, strict=True)
            if next(reader, None) != COLUMNS:
                raise ValueError("The CSV header does not match the UDYAM source schema.")
            for index, row in enumerate(reader, 1):
                if len(row) != len(COLUMNS) or row[1].strip().upper() != "MAHARASHTRA":
                    raise ValueError(f"Unexpected layout or state on data row {index}.")
                identity = district_identity(row[3])
                if district is not None and identity != district:
                    raise ValueError(f"Multiple districts in one CSV near data row {index}.")
                district = identity
                db.execute("INSERT INTO records VALUES (?, ?)", (index, encoded(row).decode()))
                try:
                    values = json.loads(row[8]) if row[8].strip() else []
                except json.JSONDecodeError:
                    coverage["invalid"] += 1
                    continue
                codes = set()
                if isinstance(values, list):
                    for item in values:
                        if not isinstance(item, dict):
                            continue
                        code = str(item.get("NIC5DigitId", "")).strip()
                        if re.fullmatch(r"[0-9]{5}", code):
                            codes.add(code)
                            label = item.get("Description")
                            if isinstance(label, str) and label.strip():
                                descriptions[code][label.strip()] += 1
                coverage["reported" if codes else "missing"] += 1
                db.executemany("INSERT INTO activities VALUES (?, ?)", ((code, index) for code in sorted(codes)))
        all_rows = db.execute("SELECT payload FROM records ORDER BY id")
        parts = write_chunks(output, "rows", (json.loads(payload) for (payload,) in all_rows))
        total = sum(part["rows"] for part in parts)
        if not total:
            raise ValueError("The CSV does not contain any data rows.")
        activities = {}
        for code, count in db.execute("SELECT code, count(*) FROM activities GROUP BY code ORDER BY count(*) DESC, code"):
            rows = db.execute("""
                SELECT records.payload FROM activities
                JOIN records ON records.id = activities.id
                WHERE activities.code = ? ORDER BY activities.id
            """, (code,))
            activity_parts = write_chunks(output, f"nic-{code}", (json.loads(payload) for (payload,) in rows))
            if sum(part["rows"] for part in activity_parts) != count:
                raise ValueError(f"Activity count mismatch: {code}")
            label = descriptions[code].most_common(1)[0][0] if descriptions[code] else code
            activities[code] = {"description": label, "rows": count, "parts": activity_parts}
        sector_rows = db.execute("SELECT payload FROM records ORDER BY id")
        sectors = write_sectors(output, (json.loads(payload) for (payload,) in sector_rows))
    catalog = {
        "name": f"{district[1]} UDYAM snapshot", "source": source_label, "state": "MAHARASHTRA", "district": district[1],
        "columns": COLUMNS, "total": total, "coverage": dict(coverage),
        "parts": parts, "activities": activities, "sectors": sectors,
    }
    catalog_bytes = encoded(catalog)
    if len(catalog_bytes) > MAX_ASSET_BYTES:
        raise ValueError("The catalog exceeds the GitHub Contents API limit.")
    (output / "catalog.json").write_bytes(catalog_bytes)
    print(f"Built {district[1]}: {total:,} rows and {len(activities):,} activity indices.")
    return {"id": district[0], "label": district[1], "path": f"districts/{district[0]}"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path, help="New directory for generated artifacts")
    parser.add_argument("--source-label", default="district-source")
    args = parser.parse_args()
    csv.field_size_limit(4 * 1024 * 1024)
    build(args.source, args.output, args.source_label)
