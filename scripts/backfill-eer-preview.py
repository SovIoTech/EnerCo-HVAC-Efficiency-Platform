"""
EER backfill preview. Reads BMS trend data + queries our DynamoDB power readings,
joins by minute, computes per-chiller EER using the same water-side formula the
Lambda handler uses, and writes a CSV for review BEFORE any DynamoDB writes.

This is a dry run. Nothing is written back to DynamoDB.

Usage:
    python scripts/backfill-eer-preview.py

Output:
    scripts/backfill-output/eer-preview.csv    - full per-minute records
    scripts/backfill-output/eer-summary.txt    - stats summary
"""

from __future__ import annotations

import csv
import os
import re
import statistics
from datetime import datetime, timedelta, timezone
from pathlib import Path

import boto3
import openpyxl
from boto3.dynamodb.conditions import Key

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------

BMS_XLSX = Path(r"C:\Users\ALM TRADER\Downloads\M1_Trend_Data.xlsx")
TABLE_NAME = "IotReading-mudhvsjiczb6nd3iib24vlxzd4-NONE"
GSI_NAME = "iotReadingsByTenantIdAndTimestamp"
AWS_PROFILE = "enerco-dev"
AWS_REGION = "us-east-1"

TENANT_ID = "client_m1_ind"
CHILLER1_DEVICE_ID = "m1-meter-251510832"
CHILLER2_DEVICE_ID = "m1-meter-251510818"

OUT_DIR = Path(__file__).parent / "backfill-output"
OUT_DIR.mkdir(exist_ok=True)

# BMS file uses EDT (UTC-4) during April
EDT = timezone(timedelta(hours=-4))

# ---------------------------------------------------------------------------
# Water-side EER (mirror of amplify/functions/iot-handler/psychrometrics.ts
#   computeWaterSideEER). Uses identical formula so backfill values match
#   what the live Lambda would produce for the same inputs.
# ---------------------------------------------------------------------------


def c_to_f(c: float) -> float:
    return c * 9 / 5 + 32


def compute_water_side_eer(
    supply_c: float, return_c: float, flow_gpm: float, power_kw: float
):
    if flow_gpm <= 0 or power_kw <= 0:
        return None
    supply_f = c_to_f(supply_c)
    return_f = c_to_f(return_c)
    delta_t = return_f - supply_f
    if delta_t <= 0:
        return None
    q_total = 500.0 * flow_gpm * delta_t  # BTU/hr
    tons = q_total / 12000.0
    if tons <= 0:
        return None
    kw_per_ton = power_kw / tons
    eer = 12.0 / kw_per_ton
    return {"tons": tons, "eer": eer, "kw_per_ton": kw_per_ton}


# ---------------------------------------------------------------------------
# BMS parsing
# ---------------------------------------------------------------------------


def parse_bms_value(raw):
    if raw is None:
        return None
    if isinstance(raw, (int, float)):
        return float(raw)
    m = re.search(r"-?\d+\.?\d*", str(raw))
    return float(m.group()) if m else None


def parse_bms_timestamp(raw) -> int | None:
    """Parse '16-Apr-26 1:28:00 PM EDT' -> UTC epoch seconds, aligned to minute."""
    if raw is None:
        return None
    s = re.sub(r"\s+(EDT|EST)$", "", str(raw))
    try:
        dt = datetime.strptime(s, "%d-%b-%y %I:%M:%S %p")
    except ValueError:
        return None
    dt = dt.replace(tzinfo=EDT, second=0, microsecond=0)
    return int(dt.timestamp())


def load_bms_sheet(wb, name: str) -> dict[int, float]:
    """Return {epoch_min_utc: value} for a single BMS sheet."""
    ws = wb[name]
    out: dict[int, float] = {}
    for i, row in enumerate(ws.iter_rows(values_only=True)):
        if i < 4:
            continue
        ts = parse_bms_timestamp(row[0])
        v = parse_bms_value(row[3])
        if ts is not None and v is not None:
            out[ts] = v
    return out


def load_bms_status(wb, name: str) -> dict[int, str]:
    ws = wb[name]
    out: dict[int, str] = {}
    for i, row in enumerate(ws.iter_rows(values_only=True)):
        if i < 4:
            continue
        ts = parse_bms_timestamp(row[0])
        v = row[3]
        if ts is not None and v is not None:
            out[ts] = str(v)
    return out


# ---------------------------------------------------------------------------
# DynamoDB power fetch
# ---------------------------------------------------------------------------


def fetch_power_by_minute(start_ts: int, end_ts: int) -> tuple[dict, dict]:
    """Query DDB GSI for all M1 readings in [start_ts, end_ts],
    bucket powerKw per minute per chiller. Returns (chiller1_map, chiller2_map)."""
    session = boto3.Session(profile_name=AWS_PROFILE, region_name=AWS_REGION)
    ddb = session.resource("dynamodb")
    table = ddb.Table(TABLE_NAME)

    chiller1: dict[int, list[float]] = {}
    chiller2: dict[int, list[float]] = {}

    page = 0
    total = 0
    last_key = None
    while True:
        kwargs = {
            "IndexName": GSI_NAME,
            "KeyConditionExpression": Key("tenantId").eq(TENANT_ID)
            & Key("timestamp").between(start_ts, end_ts),
            "ProjectionExpression": "deviceId, #ts, powerKw",
            "ExpressionAttributeNames": {"#ts": "timestamp"},
        }
        if last_key:
            kwargs["ExclusiveStartKey"] = last_key
        resp = table.query(**kwargs)
        items = resp.get("Items", [])
        total += len(items)
        page += 1
        for it in items:
            dev = it.get("deviceId")
            pw = it.get("powerKw")
            ts = it.get("timestamp")
            if pw is None or ts is None:
                continue
            minute = (int(ts) // 60) * 60
            if dev == CHILLER1_DEVICE_ID:
                chiller1.setdefault(minute, []).append(float(pw))
            elif dev == CHILLER2_DEVICE_ID:
                chiller2.setdefault(minute, []).append(float(pw))
        last_key = resp.get("LastEvaluatedKey")
        if not last_key:
            break
        if page % 5 == 0:
            print(f"  queried {total} records so far...")

    print(f"  total items scanned: {total}")
    c1_avg = {m: sum(v) / len(v) for m, v in chiller1.items()}
    c2_avg = {m: sum(v) / len(v) for m, v in chiller2.items()}
    return c1_avg, c2_avg


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------


def main():
    print("=== EER Backfill Preview ===")
    print(f"BMS file: {BMS_XLSX}")
    print(f"DDB table: {TABLE_NAME}")
    print()

    # Step 1: Load BMS sheets
    print("[1/4] Loading BMS sheets...")
    wb = openpyxl.load_workbook(str(BMS_XLSX), read_only=True, data_only=True)
    chw_sup = load_bms_sheet(wb, "ChwSupTemp")        # degF
    chw_ret = load_bms_sheet(wb, "ChwRetTemp")        # degF
    flow_c1 = load_bms_sheet(wb, "Chiller1FlowRate")  # GPM
    flow_c2 = load_bms_sheet(wb, "Chiller2FlowRate")  # GPM
    cap_c1 = load_bms_sheet(wb, "Chiller1Capacity")   # 0-1
    cap_c2 = load_bms_sheet(wb, "Chiller2Capacity")   # 0-1
    oat = load_bms_sheet(wb, "OutdoorAirTemp")        # degF
    status_c1 = load_bms_status(wb, "Chiller1Status")  # Enable/Disable
    status_c2 = load_bms_status(wb, "Chiller2Status")  # Enable/Disable
    print(f"  ChwSupTemp: {len(chw_sup)} minutes")
    print(f"  ChwRetTemp: {len(chw_ret)} minutes")
    print(f"  Chiller1 flow: {len(flow_c1)} minutes")
    print(f"  Chiller2 flow: {len(flow_c2)} minutes")

    # Step 2: Determine overlap range
    bms_min = min(chw_sup.keys())
    bms_max = max(chw_ret.keys())
    print(f"  BMS range: {datetime.fromtimestamp(bms_min, tz=timezone.utc)} to "
          f"{datetime.fromtimestamp(bms_max, tz=timezone.utc)}")

    # Step 3: Fetch power from DynamoDB
    print()
    print("[2/4] Fetching power from DynamoDB (this queries ~60k records)...")
    power_c1, power_c2 = fetch_power_by_minute(bms_min, bms_max)
    print(f"  Chiller 1 power minutes: {len(power_c1)}")
    print(f"  Chiller 2 power minutes: {len(power_c2)}")

    # Step 4: Join per minute, compute EER per chiller
    print()
    print("[3/4] Computing EER per minute per chiller...")
    all_minutes = sorted(set(chw_sup.keys()) & set(chw_ret.keys()))
    rows = []
    c1_stats: list[float] = []
    c2_stats: list[float] = []
    skipped_reasons = {
        "no_power": 0, "no_flow": 0, "chiller_off": 0,
        "zero_flow": 0, "zero_delta_t": 0, "zero_power": 0,
        "low_capacity": 0, "low_flow": 0, "eer_too_low": 0, "eer_too_high": 0,
    }

    # Clean-data filters. Drop transient and implausible readings so the
    # dashboard shows a smooth curve. Adjust thresholds here if needed.
    MIN_CAPACITY_PCT = 10.0
    MIN_FLOW_GPM = 50.0
    MIN_EER = 4.0
    MAX_EER = 25.0

    for minute in all_minutes:
        sup_f = chw_sup.get(minute)
        ret_f = chw_ret.get(minute)
        if sup_f is None or ret_f is None:
            continue
        sup_c = (sup_f - 32) * 5 / 9
        ret_c = (ret_f - 32) * 5 / 9
        oat_f = oat.get(minute)

        for chiller_id, flow_map, power_map, cap_map, status_map in (
            ("chiller1", flow_c1, power_c1, cap_c1, status_c1),
            ("chiller2", flow_c2, power_c2, cap_c2, status_c2),
        ):
            flow = flow_map.get(minute)
            power = power_map.get(minute)
            cap = cap_map.get(minute, 0)
            status = status_map.get(minute, "")

            if status.lower() != "enable":
                skipped_reasons["chiller_off"] += 1
                continue
            if flow is None:
                skipped_reasons["no_flow"] += 1
                continue
            if power is None:
                skipped_reasons["no_power"] += 1
                continue
            if flow <= 0:
                skipped_reasons["zero_flow"] += 1
                continue
            if power <= 0:
                skipped_reasons["zero_power"] += 1
                continue

            result = compute_water_side_eer(sup_c, ret_c, flow, power)
            if result is None:
                skipped_reasons["zero_delta_t"] += 1
                continue

            # Clean-data filters
            if cap * 100 < MIN_CAPACITY_PCT:
                skipped_reasons["low_capacity"] += 1
                continue
            if flow < MIN_FLOW_GPM:
                skipped_reasons["low_flow"] += 1
                continue
            if result["eer"] < MIN_EER:
                skipped_reasons["eer_too_low"] += 1
                continue
            if result["eer"] > MAX_EER:
                skipped_reasons["eer_too_high"] += 1
                continue

            rows.append({
                "timestamp_utc": datetime.fromtimestamp(minute, tz=timezone.utc).isoformat(),
                "epoch": minute,
                "chiller": chiller_id,
                "device_id": "m1-meter-eer-chiller1" if chiller_id == "chiller1"
                             else "m1-meter-eer-chiller2",
                "supply_f": round(sup_f, 2),
                "return_f": round(ret_f, 2),
                "delta_t_f": round(ret_f - sup_f, 2),
                "flow_gpm": round(flow, 2),
                "power_kw": round(power, 2),
                "tons": round(result["tons"], 2),
                "kw_per_ton": round(result["kw_per_ton"], 3),
                "eer": round(result["eer"], 3),
                "capacity_pct": round(cap * 100, 1),
                "oat_f": round(oat_f, 1) if oat_f is not None else None,
            })
            if chiller_id == "chiller1":
                c1_stats.append(result["eer"])
            else:
                c2_stats.append(result["eer"])

    # Step 5: Write CSV
    print()
    print(f"[4/4] Writing output CSV ({len(rows)} rows)...")
    out_csv = OUT_DIR / "eer-preview.csv"
    if rows:
        with out_csv.open("w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
            w.writeheader()
            w.writerows(rows)
    print(f"  CSV -> {out_csv}")

    # Summary
    summary_lines = []
    summary_lines.append(f"EER Backfill Preview Summary\n")
    summary_lines.append(f"Generated: {datetime.now(tz=timezone.utc).isoformat()}\n")
    summary_lines.append(f"BMS range: {datetime.fromtimestamp(bms_min, tz=timezone.utc)}"
                          f" to {datetime.fromtimestamp(bms_max, tz=timezone.utc)}\n")
    summary_lines.append(f"\nValid EER records: {len(rows)}\n")
    summary_lines.append(f"  Chiller 1: {len(c1_stats)}\n")
    summary_lines.append(f"  Chiller 2: {len(c2_stats)}\n")
    summary_lines.append(f"\nSkipped (expected, not errors):\n")
    for k, v in skipped_reasons.items():
        summary_lines.append(f"  {k}: {v}\n")

    def stat_block(label, vals):
        if not vals:
            return f"\n{label}: no valid records\n"
        return (
            f"\n{label} (n={len(vals)}):\n"
            f"  min:    {min(vals):.2f}\n"
            f"  median: {statistics.median(vals):.2f}\n"
            f"  mean:   {statistics.mean(vals):.2f}\n"
            f"  max:    {max(vals):.2f}\n"
            f"  p5:     {statistics.quantiles(vals, n=20)[0]:.2f}\n"
            f"  p95:    {statistics.quantiles(vals, n=20)[-1]:.2f}\n"
        )

    summary_lines.append(stat_block("Chiller 1 EER", c1_stats))
    summary_lines.append(stat_block("Chiller 2 EER", c2_stats))

    # Sanity checks
    summary_lines.append("\nSanity checks (expected ranges for Carrier 30RB at current OAT):\n")
    summary_lines.append("  EER typically 5-14 (higher when cooler OAT, lower on hot days)\n")
    summary_lines.append("  Tons per chiller should be <= 160 (nameplate)\n")
    summary_lines.append("  kW/ton typically 0.9-2.0\n")
    if c1_stats:
        over_nameplate = sum(1 for r in rows
                             if r["chiller"] == "chiller1" and r["tons"] > 160)
        summary_lines.append(f"  Chiller 1 rows exceeding 160 tons: {over_nameplate}\n")

    out_summary = OUT_DIR / "eer-summary.txt"
    out_summary.write_text("".join(summary_lines), encoding="utf-8")
    print(f"  Summary -> {out_summary}\n")
    print("".join(summary_lines))

    # Sample rows for quick inspection
    if rows:
        print("\n--- SAMPLE ROWS (first 5 per chiller) ---")
        c1_rows = [r for r in rows if r["chiller"] == "chiller1"][:5]
        c2_rows = [r for r in rows if r["chiller"] == "chiller2"][:5]
        for r in c1_rows + c2_rows:
            print(r)


if __name__ == "__main__":
    main()
