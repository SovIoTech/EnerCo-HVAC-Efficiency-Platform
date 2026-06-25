const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const { fromIni } = require("@aws-sdk/credential-providers");

const REGION = process.env.AWS_REGION || "us-east-1";
const FUNCTION_NAME = process.env.LAMBDA_NAME || "";
const PROFILE = process.env.AWS_PROFILE || "enerco-dev";

if (!FUNCTION_NAME) {
  console.error("Error: Set LAMBDA_NAME env var.");
  console.error(
    "Example: LAMBDA_NAME=amplify-xxx-iothandler node tools/seed-grey-oaks.js"
  );
  process.exit(1);
}

const lambda = new LambdaClient({
  region: REGION,
  credentials: fromIni({ profile: PROFILE }),
});

const TENANT_ID = "client_grey_oaks";

const DEVICES = [
  {
    deviceId: "GO-CLUBHOUSE-01",
    name: "Clubhouse Main AHU",
    capacityTons: 50,
    baselineKw: 42,
    targetTempC: 22,
    targetHumidity: 50,
    basePower: 35,
    profile: "clubhouse",
  },
  {
    deviceId: "GO-GYM-02",
    name: "Fitness Center RTU",
    capacityTons: 15,
    baselineKw: 14,
    targetTempC: 20,
    targetHumidity: 45,
    basePower: 10.5,
    profile: "gym",
  },
  {
    deviceId: "GO-POOL-03",
    name: "Pool Dehumidification",
    capacityTons: 25,
    baselineKw: 28,
    targetTempC: 28,
    targetHumidity: 55,
    basePower: 22,
    profile: "pool",
  },
];

function generateMetrics(device, date) {
  const hour = date.getHours();
  const dayOfWeek = date.getDay();
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

  const dayOfYear = Math.floor(
    (date - new Date(date.getFullYear(), 0, 0)) / 86400000
  );
  const seasonalOffset =
    5 * Math.sin(((dayOfYear - 80) * (2 * Math.PI)) / 365);
  const diurnalOffset = 6 * Math.sin(((hour - 5) * Math.PI) / 12);
  const outdoorTemp = 26 + seasonalOffset + diurnalOffset;
  const outdoorHumidity =
    65 + 15 * Math.cos(((hour - 5) * Math.PI) / 12);

  let power = device.basePower;
  let supplyTemp = device.targetTempC;
  let humidity = device.targetHumidity;

  if (device.profile === "clubhouse") {
    const occ = (() => {
      if (hour < 6) return 0.3;
      if (hour < 8) return 0.5;
      if (hour < 11) return 0.8;
      if (hour < 14) return 1.0;
      if (hour < 17) return 0.7;
      if (hour < 21) return 0.95;
      return 0.4;
    })();
    const wknd = isWeekend ? 1.15 : 1.0;
    const tempLoad = Math.max(0, (outdoorTemp - 22) * 0.03);
    power = device.basePower * occ * wknd * (1 + tempLoad);
    supplyTemp = device.targetTempC + (Math.random() - 0.3) * 2;
    humidity =
      device.targetHumidity +
      (outdoorHumidity - 60) * 0.1 +
      (Math.random() - 0.5) * 3;
  } else if (device.profile === "gym") {
    const occ = (() => {
      if (hour < 5) return 0.1;
      if (hour < 8) return 0.9;
      if (hour < 11) return 0.6;
      if (hour < 14) return 0.4;
      if (hour < 18) return 0.85;
      if (hour < 21) return 0.5;
      return 0.15;
    })();
    power =
      device.basePower *
      occ *
      (1 + Math.max(0, (outdoorTemp - 20) * 0.025));
    supplyTemp = device.targetTempC + (occ - 0.5) * 1.5;
    humidity =
      device.targetHumidity + occ * 5 + (Math.random() - 0.5) * 2;
  } else if (device.profile === "pool") {
    const poolFactor = (() => {
      if (hour < 6) return 0.7;
      if (hour < 9) return 0.85;
      if (hour < 18) return 1.0;
      if (hour < 22) return 0.9;
      return 0.65;
    })();
    power = device.basePower * poolFactor;
    supplyTemp = device.targetTempC + (Math.random() - 0.5) * 1;
    humidity =
      device.targetHumidity +
      (outdoorHumidity - 55) * 0.15 +
      (Math.random() - 0.5) * 4;
  }

  power += (Math.random() - 0.5) * power * 0.08;
  const voltage = 228 + Math.random() * 4;

  if (Math.random() < 0.01) {
    power *= 1.3;
    supplyTemp += 3;
  }

  const tons = power * 0.28;
  const eer = power > 0 ? (tons * 12000) / (power * 1000) : 0;

  return {
    Power_Total: parseFloat(Math.max(0.5, power).toFixed(2)),
    TempC_SHT: parseFloat(supplyTemp.toFixed(1)),
    Hum_SHT: parseFloat(Math.max(20, Math.min(85, humidity)).toFixed(1)),
    Voltage: parseFloat(voltage.toFixed(1)),
    EER_Target: parseFloat(
      Math.max(2, eer + (Math.random() - 0.5) * 0.5).toFixed(2)
    ),
  };
}

async function invokeLambda(device, metrics, timestamp) {
  const payload = {
    tenant_id: TENANT_ID,
    device_id: device.deviceId,
    metrics,
    _override_timestamp: timestamp,
  };

  const command = new InvokeCommand({
    FunctionName: FUNCTION_NAME,
    Payload: JSON.stringify(payload),
  });

  const result = await lambda.send(command);
  const responsePayload = JSON.parse(
    new TextDecoder().decode(result.Payload)
  );
  return responsePayload;
}

async function seedData() {
  const now = new Date();
  const oneMonthAgo = new Date(now);
  oneMonthAgo.setDate(oneMonthAgo.getDate() - 30);

  const intervalMinutes = 15;
  const totalPerDevice = Math.floor((30 * 24 * 60) / intervalMinutes);

  console.log(
    `\nSeeding ${totalPerDevice} readings/device (${intervalMinutes}-min intervals, 30 days)`
  );
  console.log(`Total: ${totalPerDevice * DEVICES.length} readings`);
  console.log(`Tenant: ${TENANT_ID}`);
  console.log(
    `Devices: ${DEVICES.map((d) => d.deviceId).join(", ")}\n`
  );

  let successCount = 0;
  let errorCount = 0;

  const BATCH_SIZE = 10;
  const allInvocations = [];

  for (let i = 0; i < totalPerDevice; i++) {
    const ts = new Date(
      oneMonthAgo.getTime() + i * intervalMinutes * 60 * 1000
    );
    const epochSec = Math.floor(ts.getTime() / 1000);

    for (const device of DEVICES) {
      const metrics = generateMetrics(device, ts);
      allInvocations.push({ device, metrics, timestamp: epochSec });
    }
  }

  console.log(
    `Generated ${allInvocations.length} invocations. Sending in batches of ${BATCH_SIZE}...\n`
  );

  const startTime = Date.now();

  for (
    let batchStart = 0;
    batchStart < allInvocations.length;
    batchStart += BATCH_SIZE
  ) {
    const batch = allInvocations.slice(batchStart, batchStart + BATCH_SIZE);

    const results = await Promise.allSettled(
      batch.map(({ device, metrics, timestamp }) =>
        invokeLambda(device, metrics, timestamp)
      )
    );

    for (const r of results) {
      if (r.status === "fulfilled" && r.value?.statusCode === 200) {
        successCount++;
      } else {
        errorCount++;
        if (errorCount <= 5) {
          console.error(
            "  Error:",
            r.status === "rejected"
              ? r.reason?.message
              : JSON.stringify(r.value)
          );
        }
      }
    }

    if (
      (batchStart + BATCH_SIZE) % 500 < BATCH_SIZE ||
      batchStart + BATCH_SIZE >= allInvocations.length
    ) {
      const pct = Math.min(
        100,
        Math.round(((batchStart + BATCH_SIZE) / allInvocations.length) * 100)
      );
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
      console.log(
        `  ${pct}% | ${successCount} ok, ${errorCount} err | ${elapsed}s elapsed`
      );
    }

    if (batchStart % (BATCH_SIZE * 20) === 0 && batchStart > 0) {
      await new Promise((r) => setTimeout(r, 500));
    }
  }

  const totalTime = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(
    `\nDone in ${totalTime}s! ${successCount} readings created, ${errorCount} errors.`
  );
}

seedData().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
