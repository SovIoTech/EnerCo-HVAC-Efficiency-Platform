"""Investigate the EER outliers and power coverage gaps."""

import csv
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import boto3
from boto3.dynamodb.conditions import Key

OUT_DIR = Path(__file__).parent / "backfill-output"
CSV_PATH = OUT_DIR / "eer-preview.csv"

rows = []
with CSV_PATH.open(encoding="utf-8") as f:
    for r in csv.DictReader(f):
        for k in ("supply_f", "return_f", "delta_t_f", "flow_gpm",
                  "power_kw", "tons", "kw_per_ton", "eer", "capacity_pct"):
            r[k] = float(r[k]) if r[k] else None
        rows.append(r)

print(f"Total rows: {len(rows)}")
print()

# --- Distribution of EER ---
buckets = [(0, 5), (5, 8), (8, 11), (11, 14), (14, 17), (17, 20), (20, 30), (30, 100), (100, 1000)]
print("EER distribution:")
for lo, hi in buckets:
    n = sum(1 for r in rows if lo <= r["eer"] < hi)
    pct = n / len(rows) * 100 if rows else 0
    print(f"  {lo:>3}-{hi:<4} EER: {n:>5} ({pct:.1f}%)")

# --- High-EER outliers ---
print()
print("Top 10 highest EER rows (likely transient / bad data):")
top = sorted(rows, key=lambda r: -r["eer"])[:10]
for r in top:
    print(f"  EER={r['eer']:7.2f}  tons={r['tons']:6.2f}  powerKw={r['power_kw']:6.2f}"
          f"  flow={r['flow_gpm']:6.1f}  dT={r['delta_t_f']:5.2f}  cap={r['capacity_pct']:5.1f}%"
          f"  {r['timestamp_utc']}")

# --- Lowest power rows (where tiny power + any flow = inflated EER) ---
print()
print("Low-power rows (power_kw < 20, often suggests chiller transient):")
low_power = [r for r in rows if r["power_kw"] < 20]
print(f"  count: {len(low_power)}")

# --- Power coverage check: for a 24h window pick a day and count our power records ---
print()
print("Power coverage check - our meter data for last 24h of BMS range")
sess = boto3.Session(profile_name="enerco-dev", region_name="us-east-1")
table = sess.resource("dynamodb").Table("IotReading-mudhvsjiczb6nd3iib24vlxzd4-NONE")
# Last day of BMS: approximately 2026-04-15 17:28 UTC to 2026-04-16 17:28 UTC
end_ts = 1744824480  # 2026-04-16 17:28 UTC
start_ts = end_ts - 24 * 3600

device_counts = Counter()
power_minutes_c1 = set()
power_minutes_c2 = set()
last_key = None
while True:
    kwargs = dict(
        IndexName="iotReadingsByTenantIdAndTimestamp",
        KeyConditionExpression=Key("tenantId").eq("client_m1_ind")
        & Key("timestamp").between(start_ts, end_ts),
    )
    if last_key:
        kwargs["ExclusiveStartKey"] = last_key
    resp = table.query(**kwargs)
    for it in resp["Items"]:
        device_counts[it.get("deviceId", "?")] += 1
        if it.get("powerKw") is not None:
            minute = (int(it["timestamp"]) // 60) * 60
            if it.get("deviceId") == "m1-meter-251510832":
                power_minutes_c1.add(minute)
            elif it.get("deviceId") == "m1-meter-251510818":
                power_minutes_c2.add(minute)
    last_key = resp.get("LastEvaluatedKey")
    if not last_key:
        break

print("  Records per deviceId in last 24h:")
for dev, n in device_counts.most_common():
    print(f"    {dev:<45}: {n}")

print(f"\n  Unique minutes with Chiller 1 power: {len(power_minutes_c1)} / 1440")
print(f"  Unique minutes with Chiller 2 power: {len(power_minutes_c2)} / 1440")

# Check time-of-day histogram for Chiller 1 power
from collections import Counter
hours = Counter()
for m in power_minutes_c1:
    h = datetime.fromtimestamp(m, tz=timezone.utc).hour
    hours[h] += 1
print("\n  Chiller 1 power readings by UTC hour:")
for h in range(24):
    bar = "#" * hours.get(h, 0)
    print(f"    {h:02d}: {hours.get(h, 0):3} {bar}")
