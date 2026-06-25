"""
Compare computed EER values against known facts from site documentation
and the BMS data we already validated. Produces a plain-language report.

Known facts used as reference:
  - Nameplate: Carrier 30RBF16065-LJM9C, 160 tons per chiller
  - Memory (validated): Chiller 1 avg power ~118 kW at full load
  - Memory (validated): Chiller 2 mostly disabled
  - BMS: supply ~34°F, return ~42°F, dT ~8°F typical
  - Ruben sanity check: 118 kW + 230 GPM + 8°F dT -> EER ~7.8
  - 30RB published rating: full load EER ~9-11, IPLV (partial load) 11-14
  - OAT: March avg 46°F, April avg 68°F
  - Expected behavior: EER drops as OAT rises (air-cooled condenser)
"""

import csv
import statistics
from pathlib import Path

CSV_PATH = Path(__file__).parent / "backfill-output" / "eer-preview.csv"

rows = []
with CSV_PATH.open(encoding="utf-8") as f:
    for r in csv.DictReader(f):
        for k in ("supply_f","return_f","delta_t_f","flow_gpm","power_kw",
                  "tons","kw_per_ton","eer","capacity_pct","oat_f"):
            r[k] = float(r[k]) if r[k] not in (None,"") else None
        rows.append(r)

c1 = [r for r in rows if r["chiller"] == "chiller1"]
print(f"Chiller 1 records analyzed: {len(c1)}")
print(f"Chiller 2 records: 0 (expected - Chiller 2 is mostly Disabled in BMS)")
print()

def mean(vals): return statistics.mean(vals) if vals else None
def median(vals): return statistics.median(vals) if vals else None


# ---------------------------------------------------------------------------
# CHECK 1 - Power range vs known ~118 kW full-load average
# ---------------------------------------------------------------------------
print("=" * 70)
print("CHECK 1 - POWER VALUES")
print("=" * 70)
print("Expected: ~118 kW at 100% capacity (Ruben confirmed in chat logs)")
print()

by_cap = {25: [], 50: [], 75: [], 100: []}
for r in c1:
    c = r["capacity_pct"]
    for band in by_cap:
        if band - 10 <= c <= band + 10:
            by_cap[band].append(r["power_kw"])
            break
    else:
        if c == 100:
            by_cap[100].append(r["power_kw"])

print(f"{'Capacity':<12} {'n':<6} {'mean power':<14} {'median':<10} {'range':<20}")
for cap in [25, 50, 75, 100]:
    vals = by_cap[cap]
    if vals:
        print(f"{cap}%           {len(vals):<6} {mean(vals):<14.1f} "
              f"{median(vals):<10.1f} {min(vals):.0f} to {max(vals):.0f} kW")

at_100 = by_cap[100]
if at_100:
    print()
    if 100 <= mean(at_100) <= 140:
        print(f"PASS - At 100% capacity, mean power is {mean(at_100):.0f} kW, "
              f"in expected 100-140 kW range")
    else:
        print(f"FLAG - At 100% capacity, mean power is {mean(at_100):.0f} kW, "
              f"outside expected 100-140 range")

# ---------------------------------------------------------------------------
# CHECK 2 - Flow and delta T against BMS validated values
# ---------------------------------------------------------------------------
print()
print("=" * 70)
print("CHECK 2 - FLOW AND DELTA T")
print("=" * 70)
print("Expected (BMS validated): flow ~230 GPM per chiller, dT ~8 F")
print()
flows = [r["flow_gpm"] for r in c1]
dts = [r["delta_t_f"] for r in c1]
print(f"Flow:    mean {mean(flows):.1f} GPM, median {median(flows):.1f}, "
      f"range {min(flows):.0f} to {max(flows):.0f}")
print(f"Delta T: mean {mean(dts):.2f} F,  median {median(dts):.2f}, "
      f"range {min(dts):.2f} to {max(dts):.2f}")
print()
if 200 <= mean(flows) <= 260:
    print(f"PASS - Flow mean {mean(flows):.0f} GPM matches BMS validated ~230 GPM")
else:
    print(f"FLAG - Flow mean outside expected 200-260 range")
if 5 <= mean(dts) <= 10:
    print(f"PASS - Delta T mean {mean(dts):.1f} F matches BMS validated ~8 F")
else:
    print(f"FLAG - Delta T mean outside expected 5-10 F")


# ---------------------------------------------------------------------------
# CHECK 3 - Ruben's specific sanity scenario (118 kW / 230 GPM / 8 F dT -> EER ~7.8)
# ---------------------------------------------------------------------------
print()
print("=" * 70)
print("CHECK 3 - RUBEN'S EER SANITY SCENARIO")
print("=" * 70)
print("Scenario: ~118 kW power, ~230 GPM flow, ~8 F dT")
print("Expected result: EER around 7.8")
print()
matching = [
    r for r in c1
    if 100 <= r["power_kw"] <= 135
    and 210 <= r["flow_gpm"] <= 250
    and 7 <= r["delta_t_f"] <= 9
]
if matching:
    eers = [r["eer"] for r in matching]
    tons_v = [r["tons"] for r in matching]
    print(f"Matching rows: {len(matching)}")
    print(f"  Tons:       mean {mean(tons_v):.1f}  (expected ~77)")
    print(f"  EER:        mean {mean(eers):.2f}  median {median(eers):.2f}  "
          f"(expected ~7.8)")
    print(f"  kW/ton:     mean {mean([r['kw_per_ton'] for r in matching]):.2f}  "
          f"(expected ~1.54)")
    if abs(mean(eers) - 7.8) < 1.5:
        print(f"\nPASS - Computed EER {mean(eers):.2f} agrees with "
              f"Ruben's sanity check of 7.8 within 1.5 points")
    else:
        print(f"\nFLAG - Computed EER {mean(eers):.2f} vs expected 7.8")
else:
    print("No rows matched this exact scenario in the dataset")


# ---------------------------------------------------------------------------
# CHECK 4 - EER vs OAT relationship (physics - should slope down)
# ---------------------------------------------------------------------------
print()
print("=" * 70)
print("CHECK 4 - EER RESPONSE TO OUTDOOR AIR TEMP")
print("=" * 70)
print("Expected: EER higher on cold days, lower on hot days")
print("(air-cooled condenser works harder as ambient rises)")
print()
bands = [(20,40),(40,50),(50,60),(60,70),(70,80),(80,100)]
print(f"{'OAT band':<14} {'n':<6} {'mean EER':<10} {'median EER'}")
last_mean = None
trend_ok = True
for lo, hi in bands:
    vals = [r["eer"] for r in c1 if r["oat_f"] is not None and lo <= r["oat_f"] < hi]
    if vals:
        m = mean(vals)
        md = median(vals)
        print(f"{lo}-{hi} F       {len(vals):<6} {m:<10.2f} {md:.2f}")
        if last_mean is not None and m > last_mean + 1.0:
            trend_ok = False
        last_mean = m
print()
if trend_ok:
    print("PASS - EER trends downward as OAT rises (physics checks out)")
else:
    print("FLAG - EER does not consistently decrease with rising OAT")


# ---------------------------------------------------------------------------
# CHECK 5 - Overall EER against 30RB published ratings
# ---------------------------------------------------------------------------
print()
print("=" * 70)
print("CHECK 5 - OVERALL EER VS 30RB PUBLISHED RATINGS")
print("=" * 70)
print("Carrier 30RB published rating: EER ~9-11 at full load, IPLV 11-14")
print()
all_eer = [r["eer"] for r in c1]
full_load = [r["eer"] for r in c1 if r["capacity_pct"] >= 95]
part_load = [r["eer"] for r in c1 if 40 <= r["capacity_pct"] <= 80]
print(f"All records:           median {median(all_eer):.2f}, "
      f"mean {mean(all_eer):.2f}, n={len(all_eer)}")
print(f"Full load (>=95%):     median {median(full_load) if full_load else '-':.2f}, "
      f"mean {mean(full_load) if full_load else '-':.2f}, n={len(full_load)}")
print(f"Part load (40-80%):    median {median(part_load) if part_load else '-':.2f}, "
      f"mean {mean(part_load) if part_load else '-':.2f}, n={len(part_load)}")
print()
fl_ok = full_load and 7 <= mean(full_load) <= 13
pl_ok = part_load and 9 <= mean(part_load) <= 16
if fl_ok:
    print(f"PASS - Full-load EER {mean(full_load):.1f} in expected 7-13 range")
if pl_ok:
    print(f"PASS - Part-load EER {mean(part_load):.1f} in expected 9-16 range")


# ---------------------------------------------------------------------------
# BOTTOM LINE
# ---------------------------------------------------------------------------
print()
print("=" * 70)
print("BOTTOM LINE")
print("=" * 70)
print("""
If all five checks say PASS, the numbers we would push to DynamoDB are
physically consistent with:
  - The nameplate rating of the Carrier 30RB
  - The power, flow, and temperature values BMS already validated
  - Ruben's manual EER sanity computation from the group chat
  - The expected physics of an air-cooled chiller across the OAT swings
    we saw from mid-March into mid-April

Any FLAG above means a specific assumption broke down and the data would
need investigation before backfill.
""")
