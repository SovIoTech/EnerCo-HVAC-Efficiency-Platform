const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const { fromIni } = require("@aws-sdk/credential-providers");

const REGION = process.env.AWS_REGION || "us-east-1";
const FUNCTION_NAME = process.env.LAMBDA_NAME || "";
const PROFILE = process.env.AWS_PROFILE || "enerco-dev";
const INTERVAL_MS = parseInt(process.env.INTERVAL_MS || "5000", 10);

if (!FUNCTION_NAME) {
  console.error("Error: Set LAMBDA_NAME env var to the IoT handler function name.");
  console.error("Example: LAMBDA_NAME=amplify-xxx-iothandler node tools/simulate-iot.js");
  process.exit(1);
}

const client = new LambdaClient({
  region: REGION,
  credentials: fromIni({ profile: PROFILE }),
});

const DEVICES = [
  {
    tenantId: "client_grey_oaks",
    deviceId: "GO-CLUB-01",
    basePower: 35.0,
    volatility: 5.0,
    profile: "commercial",
  },
  {
    tenantId: "client_grey_oaks",
    deviceId: "GO-GYM-02",
    basePower: 12.0,
    volatility: 2.0,
    profile: "commercial",
  },
  {
    tenantId: "client_m1_ind",
    deviceId: "M1-CHILLER-A",
    basePower: 125.0,
    volatility: 15.0,
    profile: "industrial",
  },
  {
    tenantId: "client_m1_ind",
    deviceId: "M1-CHILLER-B",
    basePower: 70.0,
    volatility: 8.0,
    profile: "industrial",
  },
  {
    tenantId: "client_enerco",
    deviceId: "ENER-HQ-01",
    basePower: 10.5,
    volatility: 0.5,
    profile: "server",
  },
];

function generateMetrics(device) {
  const now = new Date();
  const hour = now.getHours();
  const timeOffset = (hour - 4) * (Math.PI / 12);
  let ambientTemp = 22 + 5 * Math.sin(timeOffset);

  let power = device.basePower;
  if (device.profile === "commercial") {
    if (hour >= 8 && hour <= 20) power *= 1.5;
  } else if (device.profile === "industrial") {
    if (Math.random() > 0.9) power += 25;
  }

  power += (Math.random() - 0.5) * device.volatility;

  return {
    Power_Total: parseFloat(power.toFixed(2)),
    TempC_SHT: parseFloat(ambientTemp.toFixed(1)),
    Hum_SHT: parseFloat((45 + Math.random() * 10).toFixed(1)),
    Voltage: parseFloat((230 + (Math.random() * 4 - 2)).toFixed(1)),
    EER_Target: parseFloat((10 + Math.random() * 2).toFixed(1)),
  };
}

async function sendData() {
  console.log(
    `\n--- Injecting Data [${new Date().toLocaleTimeString()}] ---`,
  );

  const promises = DEVICES.map(async (device) => {
    const metrics = generateMetrics(device);
    const payload = {
      device_id: device.deviceId,
      tenant_id: device.tenantId,
      metrics: metrics,
    };

    try {
      const command = new InvokeCommand({
        FunctionName: FUNCTION_NAME,
        Payload: JSON.stringify(payload),
      });

      await client.send(command);
      console.log(
        `  [${device.tenantId}] ${device.deviceId}: ${metrics.Power_Total}kW`,
      );
    } catch (err) {
      console.error(`  FAIL ${device.deviceId}:`, err.message);
    }
  });

  await Promise.all(promises);
}

console.log(`Starting IoT Simulator (interval: ${INTERVAL_MS}ms)...`);
console.log(`Lambda: ${FUNCTION_NAME}`);
console.log(`Devices: ${DEVICES.length}`);
sendData();
setInterval(sendData, INTERVAL_MS);
