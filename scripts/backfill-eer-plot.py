"""Visual eyeball for the EER backfill preview. Produces a multi-panel PNG."""

import csv
from datetime import datetime, timezone
from pathlib import Path

import matplotlib.dates as mdates
import matplotlib.pyplot as plt

OUT_DIR = Path(__file__).parent / "backfill-output"
CSV_PATH = OUT_DIR / "eer-preview.csv"
PNG_PATH = OUT_DIR / "eer-preview.png"

rows = []
with CSV_PATH.open(encoding="utf-8") as f:
    for r in csv.DictReader(f):
        for k in ("supply_f", "return_f", "delta_t_f", "flow_gpm",
                  "power_kw", "tons", "kw_per_ton", "eer",
                  "capacity_pct", "oat_f"):
            r[k] = float(r[k]) if r[k] not in (None, "") else None
        r["dt"] = datetime.fromisoformat(r["timestamp_utc"])
        rows.append(r)

c1 = [r for r in rows if r["chiller"] == "chiller1"]
print(f"Chiller 1 rows: {len(c1)}")

times = [r["dt"] for r in c1]
eer = [r["eer"] for r in c1]
power = [r["power_kw"] for r in c1]
flow = [r["flow_gpm"] for r in c1]
deltat = [r["delta_t_f"] for r in c1]
tons = [r["tons"] for r in c1]
oat = [r["oat_f"] for r in c1 if r["oat_f"] is not None]
oat_eer = [r["eer"] for r in c1 if r["oat_f"] is not None]
capacity = [r["capacity_pct"] for r in c1]

fig, axes = plt.subplots(3, 2, figsize=(16, 11))
fig.suptitle("EER Backfill Preview - Chiller 1 (m1-meter-eer-chiller1)",
             fontsize=14, fontweight="bold")

# 1. EER over time
ax = axes[0, 0]
ax.scatter(times, eer, s=4, alpha=0.5, c=capacity, cmap="viridis")
ax.set_title("EER over time (color = capacity %)")
ax.set_ylabel("EER")
ax.xaxis.set_major_formatter(mdates.DateFormatter("%m-%d"))
ax.grid(True, alpha=0.3)
ax.set_ylim(0, 26)

# 2. EER vs OAT (expected inverse relationship)
ax = axes[0, 1]
ax.scatter(oat, oat_eer, s=6, alpha=0.4, c="steelblue")
ax.set_title("EER vs Outdoor Air Temp (expect downward trend on hot days)")
ax.set_xlabel("OAT (°F)")
ax.set_ylabel("EER")
ax.grid(True, alpha=0.3)

# 3. Power and Tons over time (twin axis)
ax = axes[1, 0]
ax.scatter(times, power, s=4, alpha=0.5, c="tab:red", label="Power (kW)")
ax2 = ax.twinx()
ax2.scatter(times, tons, s=4, alpha=0.5, c="tab:blue", label="Tons")
ax.set_title("Power (red) + Cooling Tons (blue) over time")
ax.set_ylabel("Power (kW)", color="tab:red")
ax2.set_ylabel("Tons", color="tab:blue")
ax.xaxis.set_major_formatter(mdates.DateFormatter("%m-%d"))
ax.grid(True, alpha=0.3)

# 4. Tons vs Power scatter (should be roughly linear)
ax = axes[1, 1]
sc = ax.scatter(power, tons, s=6, alpha=0.5, c=capacity, cmap="plasma")
ax.set_title("Cooling Tons vs Power (color = capacity %)")
ax.set_xlabel("Power (kW)")
ax.set_ylabel("Tons")
plt.colorbar(sc, ax=ax, label="Capacity %")
ax.grid(True, alpha=0.3)

# 5. Delta T over time
ax = axes[2, 0]
ax.scatter(times, deltat, s=4, alpha=0.5, c="tab:green")
ax.axhline(8, color="gray", linestyle="--", alpha=0.5, label="Typical design dT")
ax.set_title("Supply/Return Delta T over time")
ax.set_ylabel("Delta T (°F)")
ax.xaxis.set_major_formatter(mdates.DateFormatter("%m-%d"))
ax.grid(True, alpha=0.3)
ax.legend()

# 6. EER distribution histogram
ax = axes[2, 1]
ax.hist(eer, bins=40, color="steelblue", edgecolor="white", alpha=0.85)
ax.set_title("EER distribution (all records)")
ax.set_xlabel("EER")
ax.set_ylabel("Count")
ax.grid(True, alpha=0.3)

plt.tight_layout()
plt.savefig(PNG_PATH, dpi=110, bbox_inches="tight")
print(f"Saved: {PNG_PATH}")
