# EnerCo HVAC Efficiency Platform

A multi tenant IoT SaaS platform that monitors Carrier chillers in commercial buildings. Devices on site stream Modbus, LoRaWAN and flow meter feeds into AWS IoT Core. A Lambda reassembles the fragmented messages, computes the energy efficiency ratio per device per fifteen minute window, writes the result into DynamoDB, and pushes it live to a Next.js console over AppSync.

Read `CASE_STUDY.pdf` first for the engineering write up.

## What it solves

The project sits in commercial HVAC, energy management and ESG reporting for chiller fleets. A building operator running ten or twenty Carrier chillers across a real estate portfolio cannot know which ones are drifting off their design efficiency without instrumenting every unit and computing the energy efficiency ratio over a meaningful window. The chillers themselves do not stream it, the device level telemetry comes in across three different transports, and the data arrives in fragments of six over thirty seconds because Modbus messages are small. This platform takes the fragmented stream, reassembles it, computes the efficiency, stores it partitioned per device with timestamp sort, and pushes it to a live dashboard the operator opens on a phone. The same pipeline produces the rolled up monthly numbers the operator hands to the ESG report.

## Folders

| Folder | What it is |
|---|---|
| `amplify/` | AWS Amplify Gen 2 backend definition. Auth, data and function definitions in TypeScript. |
| `app/` | Next.js App Router frontend. Operator console, fleet view, per device view. |
| `components/` | Shared React components. |
| `lib/`, `tools/`, `scripts/` | Helper code, deployment scripts, local utilities. |
| `psychrolib.d.ts` | TypeScript types for the psychrometric library used in the efficiency calc. |
| `architecture-diagram.html` | The architecture diagram in standalone HTML for review. |

## Stack

Next.js 14 App Router with React 18 and TypeScript, AWS Amplify Gen 2 for the backend, AWS IoT Core for the device side MQTT, AWS Lambda for the reassembly and the efficiency calc, DynamoDB single table for storage, AppSync WebSocket subscription for the live push, Amazon Cognito for multi tenant auth with a `custom:tenant_id` user pool attribute.

## Build sketch

Install dependencies with `npm install` from the project root. Run `npx ampx sandbox` to deploy a personal sandbox backend tied to your AWS account, then `npm run dev` to start the frontend pointed at it. The production deploy goes through Amplify Hosting.
