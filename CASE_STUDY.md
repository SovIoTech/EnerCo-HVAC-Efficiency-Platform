# Real-Time HVAC Energy Monitoring & Efficiency Platform

## Building an IoT Pipeline That Turns Raw Sensor Data Into Actionable Energy Intelligence

---

### Overview

| | |
|---|---|
| **Client** | Industrial HVAC services company |
| **Industry** | Energy Management / Building Automation |
| **Role** | Full-Stack IoT Platform Engineer |
| **Timeline** | January 2026 — Present |
| **Stack** | Next.js · TypeScript · AWS IoT Core · Lambda · DynamoDB · AppSync · MQTT |

---

### The Challenge

An HVAC services company managing 320-ton Carrier chiller systems across industrial sites had zero visibility into real-time energy efficiency. Their workflow looked like this:

- A technician visits the site once a month to manually read power meters
- Sensor readings get entered into an Excel spreadsheet
- EER (Energy Efficiency Ratio) is calculated using a psychrometric Excel plugin that costs time and requires specialized knowledge
- By the time inefficiency is detected, the client has already wasted weeks of excess energy

The company needed a platform that could ingest live sensor data from multiple device types, automatically calculate energy efficiency, and present it in a dashboard their clients could monitor 24/7.

The technical complexity: the site uses a mix of Modbus power meters, LoRaWAN environmental sensors, and flow meters — all publishing fragmented data over a single MQTT topic. There's no standardized payload format. Each meter sends its data in 6 separate fragments every 30 seconds. The environmental sensor sends a completely different payload shape. And future sites may use entirely different equipment.

---

### The Solution

#### Architecture

```
Modbus Meters ─┐
Dragino Sensors ┼── MQTT ── AWS IoT Core ── Lambda ── DynamoDB
Flow Meters ───┘              (IoT Rule)     (Handler)    │
                                                           │
                                              AppSync (GraphQL + WebSocket)
                                                           │
                                                    Next.js Dashboard
                                                   (Real-time subscriptions)
```

#### 1. Unified Sensor Ingestion

The core challenge was building a single Lambda handler that could process completely different device types arriving on the same MQTT topic.

The handler auto-detects device type from the payload signature:
- Payload has `serialNumber` → it's a Modbus power meter
- Payload has `TempC_SHT` → it's a Dragino environmental sensor
- Payload has flow rate fields → it's a water flow meter

Each Modbus meter sends 6 fragmented payloads per reading cycle. Fragment 1 carries voltages, Fragment 2 carries current and frequency, Fragment 4 carries total power, Fragment 6 carries cumulative energy. The handler normalizes all fragments into a single unified reading per device.

Field name mapping handles vendor differences. The same metric might arrive as `total_active_power`, `Power_Total`, or `powerKw` depending on the gateway configuration. The handler maps all variants to a canonical schema.

#### 2. Psychrometric EER Engine

Energy Efficiency Ratio is the key metric for HVAC performance. Calculating it from raw sensor data requires thermodynamic formulas that most software engineers never touch.

I implemented the full ASHRAE psychrometric calculation pipeline:

**Air-side EER** (for air handler systems):
```
Saturation pressure → Humidity ratio → Enthalpy (BTU/lb)
QT = air density × CFM × 60 × (h_return − h_supply)
Tons = QT / 12,000
EER = 12 / (kW / ton)
```

**Water-side EER** (for chiller systems):
```
QT = 500 × GPM × (T_return − T_supply)
Tons = QT / 12,000
EER = 12 / (kW / ton)
```

The engine auto-calculates EER on every incoming reading when the required inputs are present. No manual Excel work. No psychrometric chart lookups. Results are stored alongside the raw reading for historical trending.

#### 3. Real-Time Dashboard

The dashboard serves two purposes: live monitoring and historical analysis.

**Live monitoring:**
- Ambient conditions bar showing temperature and humidity from the environmental sensor
- Per-meter status cards with voltage and power draw
- 4 metric cards: average power, total energy, power factor, grid frequency

**Historical analysis:**
- Energy consumption charts with 1-day, 7-day, and 30-day views
- EER efficiency trending with 12-point rolling averages
- Temperature and humidity diagnostics from environmental sensors
- Chart downsampling (max 600 points) for smooth rendering regardless of data volume

**Real-time updates** flow through AppSync WebSocket subscriptions with a 10-second throttle to balance responsiveness with performance.

#### 4. Multi-Tenant Architecture

The platform is designed for multiple client sites from day one:

- Tenant-isolated data access via DynamoDB partition keys
- Per-tenant branding (logo, colors, company name)
- Per-device configuration (capacity in tons, baseline kW, target temperatures)
- 90-day TTL with automated S3 archival for long-term storage
- Monthly aggregation cache for fast reporting without scanning raw data

---

### Technical Challenges Solved

**Fragmented Modbus Payloads**
Each power meter sends its full reading across 6 separate MQTT messages over ~3 minutes. The handler merges non-null values across fragments, ensuring no data is lost even if a fragment is delayed or dropped.

**Device Polymorphism on a Shared Topic**
A single MQTT topic carries power meter data, environmental sensor data, and flow meter data — each with completely different field structures. The handler uses field-signature detection rather than explicit device registration, so new device types can be onboarded without code changes.

**ASHRAE-Validated Calculations**
The psychrometric engine uses the Buck equation for saturation vapor pressure and ASHRAE Fundamentals formulas for enthalpy — not simplified approximations. Input validation rejects out-of-range values, and the engine correctly handles edge cases like when supply enthalpy exceeds return enthalpy (system not cooling).

**Dual EER Methods**
The M1 site uses Carrier 30RB air-cooled chillers (water-based cooling), while future sites may use direct-expansion air handlers. The platform supports both water-side and air-side EER calculations, automatically selecting the appropriate method based on available sensor data.

---

### Results

| Metric | Value |
|--------|-------|
| Sensor readings processed | 720+ per hour per site |
| Data delivery latency | Sub-second (sensor to dashboard) |
| Manual work eliminated | Monthly Excel-based EER calculations |
| Device types supported | 3 (meters, env sensors, flow meters) |
| EER calculation | Automated on every reading cycle |
| Data retention | 90-day rolling window + S3 archive |

---

### What I'd Do Next

1. **Alerting** — push notifications when EER drops below threshold or power factor degrades, indicating equipment issues before they become failures
2. **Predictive maintenance** — trend analysis on THD (Total Harmonic Distortion) and power factor to predict compressor degradation
3. **Multi-site rollout** — onboard additional client sites with the existing multi-tenant architecture
4. **Monthly reporting** — automated PDF reports showing energy usage, efficiency trends, and cost savings for facility managers
5. **Baseline comparison** — compare measured EER against manufacturer-rated efficiency to quantify equipment degradation over time

---

### Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 14, React, TypeScript, Recharts, Tailwind CSS |
| API | AWS AppSync (GraphQL + WebSocket subscriptions) |
| Backend | AWS Lambda (Node.js), AWS IoT Core |
| Database | Amazon DynamoDB (with GSI, TTL, S3 archival) |
| Auth | Amazon Cognito (multi-tenant user pools) |
| Protocols | MQTT, Modbus RTU, LoRaWAN |
| Infrastructure | AWS Amplify Gen 2 (IaC) |
