/**
 * Quick MQTT listener — subscribe to the M1 telemetry topic and print raw messages.
 * Usage: node scripts/mqtt-listen.mjs
 *
 * Uses the existing m1-meter certs in /certs/m1-meter/
 */
import { readFileSync } from "fs";
import { connect } from "mqtt";

const ENDPOINT = "YOUR-ENDPOINT-ats.iot.YOUR-REGION.amazonaws.com";
const TOPIC = "enerco/client_m1_ind/m1-meter/telemetry";
const CERT_DIR = new URL("../certs/m1-meter/", import.meta.url).pathname;

const client = connect(`mqtts://${ENDPOINT}:8883`, {
  clientId: `debug-listener-${Date.now()}`,
  key: readFileSync(`${CERT_DIR}private.pem.key`),
  cert: readFileSync(`${CERT_DIR}certificate.pem.crt`),
  ca: readFileSync(`${CERT_DIR}AmazonRootCA1.pem`),
  protocolVersion: 4,
});

client.on("connect", () => {
  console.log(`Connected. Listening on: ${TOPIC}\n`);
  client.subscribe(TOPIC);
});

client.on("message", (_topic, buf) => {
  const raw = buf.toString();
  const ts = new Date().toISOString();
  console.log(`--- ${ts} ---`);
  try {
    const obj = JSON.parse(raw);
    console.log(JSON.stringify(obj, null, 2));
    console.log("Keys:", Object.keys(obj).sort().join(", "));
  } catch {
    console.log("RAW:", raw);
  }
  console.log();
});

client.on("error", (err) => console.error("MQTT error:", err.message));

console.log("Connecting to AWS IoT Core...");
