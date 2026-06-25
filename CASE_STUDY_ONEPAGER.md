# Real-Time HVAC Efficiency Monitoring Platform

*Turning a monthly Excel spreadsheet into a 24/7 live energy intelligence dashboard.*

---

**Industry** Industrial HVAC and Building Automation
**Engagement** Full-stack IoT platform build, 2026
**Stack** Next.js · TypeScript · AWS IoT Core · Lambda · DynamoDB · AppSync · MQTT

---

### The problem

An industrial HVAC operator running 320-ton Carrier chiller systems had no live view of plant efficiency. A technician visited monthly, read power meters by hand, transcribed numbers into Excel, then computed EER (Energy Efficiency Ratio) through a psychrometric plugin. By the time inefficiency surfaced, weeks of excess energy had already been spent.

Three device families (Modbus power meters, LoRaWAN environmental sensors, flow meters) all published fragmented payloads onto a single shared MQTT topic with no common schema.

### What we built

```
Modbus Meters ─┐
Env Sensors    ┼── MQTT ── AWS IoT Core ── Lambda ── DynamoDB
Flow Meters   ─┘                                       │
                                                  AppSync (GraphQL + WS)
                                                       │
                                                Next.js Dashboard
```

- **Unified ingestion.** One Lambda handler detects device type from payload signature, reassembles the six-fragment Modbus reading cycle, and normalizes vendor-specific field names into a canonical schema.
- **ASHRAE psychrometric engine.** Full Buck-equation saturation pressure and enthalpy calculation pipeline. Both water-side (chiller) and air-side (air handler) EER methods, auto-selected from available inputs. Validated against ASHRAE Fundamentals, not approximated.
- **Real-time dashboard.** AppSync WebSocket subscriptions push every reading to the client within a second. Historical views with 1, 7, and 30-day ranges, EER trending with rolling averages, chart downsampling for smooth render at any data volume.
- **Multi-tenant from day one.** Per-site branding, per-device capacity config, tenant-isolated DynamoDB partitions, 90-day TTL with automated S3 archival.

### Results

| Metric | Value |
|---|---|
| Sensor readings ingested | 720+ per hour, per site |
| Data latency, sensor to dashboard | Sub-second |
| Manual monthly EER work | Eliminated |
| Device families supported | 3, extensible without code changes |
| Data retention | 90-day rolling plus S3 archive |
| EER coverage | Computed automatically on every reading cycle |

### Why this matters for your plant

The same ingestion, normalization, and KPI engine pattern applies cleanly to manufacturing OEE, process monitoring, and any multi-device industrial site where the data sits in heterogeneous protocols and never reaches a decision-maker fast enough to act on.

---

**Soviotech**  ·  SovIoTech  ·  soviotechsolutions@gmail.com
