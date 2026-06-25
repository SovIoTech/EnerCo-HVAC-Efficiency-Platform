"""
Write backfilled EER records to DynamoDB.

Reads scripts/backfill-output/eer-preview.csv and writes each row as an
IotReading with deterministic IDs so the script is idempotent (re-runs
overwrite existing rows instead of duplicating).

Uses the live device IDs (m1-meter-eer-chiller1, m1-meter-eer-chiller2)
so the dashboard shows this history as continuous with live data.

Schema alignment notes:
  - Temperatures stored in Celsius to match the Lambda handler
  - IDs deterministic: backfill-<deviceId>-<epoch>
  - No ttl set (matches live Lambda's write path)

Usage:
    python scripts/backfill-eer-write.py --dry-run    # validate only
    python scripts/backfill-eer-write.py              # actually write
"""

from __future__ import annotations

import argparse
import csv
import sys
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path

import boto3

CSV_PATH = Path(__file__).parent / "backfill-output" / "eer-preview.csv"
TABLE_NAME = "IotReading-mudhvsjiczb6nd3iib24vlxzd4-NONE"
AWS_PROFILE = "enerco-dev"
AWS_REGION = "us-east-1"
TENANT_ID = "client_m1_ind"


def f_to_c(f: float) -> float:
    return (f - 32) * 5 / 9


def dec(v):
    """DynamoDB wants Decimal, not float, for numeric types."""
    return Decimal(str(round(v, 4)))


def build_item(row: dict) -> dict:
    epoch = int(row["epoch"])
    device_id = row["device_id"]
    now_iso = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    return {
        "id": f"backfill-{device_id}-{epoch}",
        "__typename": "IotReading",
        "tenantId": TENANT_ID,
        "deviceId": device_id,
        "timestamp": epoch,
        "eer": dec(float(row["eer"])),
        "tons": dec(float(row["tons"])),
        "powerKw": dec(float(row["power_kw"])),
        "supplyTemp": dec(f_to_c(float(row["supply_f"]))),
        "returnTemp": dec(f_to_c(float(row["return_f"]))),
        "flowRate": dec(float(row["flow_gpm"])),
        "createdAt": now_iso,
        "updatedAt": now_iso,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true",
                        help="Build items and summarize but do not write")
    parser.add_argument("--limit", type=int, default=None,
                        help="Only process the first N rows")
    args = parser.parse_args()

    # Load preview rows
    with CSV_PATH.open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    if args.limit:
        rows = rows[: args.limit]

    # Build items
    items = [build_item(r) for r in rows]

    # Summary
    print(f"Loaded {len(rows)} rows from {CSV_PATH.name}")
    by_device: dict = {}
    for it in items:
        by_device[it["deviceId"]] = by_device.get(it["deviceId"], 0) + 1
    print("Records per device:")
    for dev, n in by_device.items():
        print(f"  {dev}: {n}")

    # Show a couple sample items so we can eyeball the shape before writing
    print("\nSample items that will be written:")
    for it in items[:2]:
        pretty = {k: (str(v) if isinstance(v, Decimal) else v) for k, v in it.items()}
        print(f"  {pretty}")

    if args.dry_run:
        print("\n[DRY RUN] No writes performed.")
        return

    # Confirm
    print(f"\nAbout to write {len(items)} records to {TABLE_NAME}")

    # BatchWrite loop
    session = boto3.Session(profile_name=AWS_PROFILE, region_name=AWS_REGION)
    table = session.resource("dynamodb").Table(TABLE_NAME)

    written = 0
    failed = 0
    try:
        with table.batch_writer() as bw:
            for it in items:
                try:
                    bw.put_item(Item=it)
                    written += 1
                    if written % 500 == 0:
                        print(f"  wrote {written} / {len(items)}")
                except Exception as e:
                    failed += 1
                    print(f"  FAILED {it['id']}: {e}")
    except KeyboardInterrupt:
        print("\nInterrupted by user")
        sys.exit(1)

    print()
    print(f"DONE. Wrote {written} records, {failed} failures")
    print(f"Dashboard query: readingsByTenant(tenantId=\"{TENANT_ID}\", timestamp BETWEEN ...)")
    print(f"Device IDs: {', '.join(by_device.keys())}")


if __name__ == "__main__":
    main()
