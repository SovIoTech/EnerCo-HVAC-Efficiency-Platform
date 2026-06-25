#!/usr/bin/env node

const { CloudWatchLogsClient, FilterLogEventsCommand } = require("@aws-sdk/client-cloudwatch-logs");
const { LambdaClient, GetFunctionCommand } = require("@aws-sdk/client-lambda");
const { IoTClient, GetTopicRuleCommand } = require("@aws-sdk/client-iot");
const { DynamoDBClient, ScanCommand } = require("@aws-sdk/client-dynamodb");
const { fromIni } = require("@aws-sdk/credential-providers");

const PROFILE = process.env.AWS_PROFILE || "enerco-dev";
const REGION = process.env.AWS_REGION || "us-east-1";

const creds = fromIni({ profile: PROFILE });
const logs = new CloudWatchLogsClient({ region: REGION, credentials: creds });
const lambda = new LambdaClient({ region: REGION, credentials: creds });
const iot = new IoTClient({ region: REGION, credentials: creds });
const ddb = new DynamoDBClient({ region: REGION, credentials: creds });

const LAMBDA_NAME = "amplify-dh08xvlptj4ss-fix-iothandlerlambda7F496783-CpeBdDuPJKjd";
const IOT_RULE = "EnercoIotIngestionRule";
const LOG_GROUP = `/aws/lambda/${LAMBDA_NAME}`;
const IOT_LOG_GROUP = "AWSIotLogsV2";
const READINGS_TABLE = "IotReading-mudhvsjiczb6nd3iib24vlxzd4-NONE";

async function checkLambda() {
  try {
    const res = await lambda.send(new GetFunctionCommand({ FunctionName: LAMBDA_NAME }));
    console.log(`  Lambda: ${res.Configuration.State} (last modified ${res.Configuration.LastModified})`);
    return true;
  } catch (e) {
    console.log(`  Lambda: MISSING - ${e.message}`);
    return false;
  }
}

async function checkIotRule() {
  try {
    const res = await iot.send(new GetTopicRuleCommand({ ruleName: IOT_RULE }));
    const targetArn = res.rule.actions[0]?.lambda?.functionArn || "none";
    const pointsToCorrect = targetArn.includes(LAMBDA_NAME);
    console.log(`  IoT Rule: ${res.rule.ruleDisabled ? "DISABLED" : "active"}`);
    console.log(`  Target: ${pointsToCorrect ? "OK" : "WRONG"} (${targetArn.split(":function:")[1] || targetArn})`);
    return pointsToCorrect;
  } catch (e) {
    console.log(`  IoT Rule: ERROR - ${e.message}`);
    return false;
  }
}

async function checkLambdaLogs(hours) {
  const startTime = Date.now() - hours * 3600 * 1000;
  try {
    const res = await logs.send(new FilterLogEventsCommand({
      logGroupName: LOG_GROUP,
      startTime,
      limit: 50,
    }));
    const events = res.events || [];
    const errors = events.filter(e => e.message.includes("ERROR") || e.message.includes("error") || e.message.includes("GraphQL errors"));
    const invocations = events.filter(e => e.message.includes("START RequestId"));
    const successes = events.filter(e => e.message.includes("statusCode: 200") || e.message.includes('"statusCode":200'));
    console.log(`  Lambda logs (last ${hours}h): ${invocations.length} invocations, ${errors.length} errors`);
    if (errors.length > 0) {
      console.log("  Recent errors:");
      errors.slice(0, 3).forEach(e => console.log(`    ${new Date(e.timestamp).toISOString()} ${e.message.trim().substring(0, 120)}`));
    }
    return invocations.length;
  } catch (e) {
    if (e.name === "ResourceNotFoundException") {
      console.log(`  Lambda logs: No log group (Lambda never invoked)`);
    } else {
      console.log(`  Lambda logs: ${e.message}`);
    }
    return 0;
  }
}

async function checkIotCoreLogs(hours) {
  const startTime = Date.now() - hours * 3600 * 1000;
  try {
    const res = await logs.send(new FilterLogEventsCommand({
      logGroupName: IOT_LOG_GROUP,
      startTime,
      limit: 20,
    }));
    const events = res.events || [];
    const connects = events.filter(e => e.message.includes("CONNECT") || e.message.includes("connect"));
    const publishes = events.filter(e => e.message.includes("PUBLISH") || e.message.includes("publish"));
    const disconnects = events.filter(e => e.message.includes("DISCONNECT") || e.message.includes("disconnect"));
    console.log(`  IoT Core logs (last ${hours}h): ${connects.length} connects, ${publishes.length} publishes, ${disconnects.length} disconnects`);
    if (events.length > 0) {
      console.log("  Recent activity:");
      events.slice(-3).forEach(e => {
        const msg = e.message.trim().substring(0, 150);
        console.log(`    ${new Date(e.timestamp).toISOString()} ${msg}`);
      });
    }
    return events.length;
  } catch (e) {
    if (e.name === "ResourceNotFoundException") {
      console.log(`  IoT Core logs: No logs yet (logging just enabled, may take a few minutes)`);
    } else {
      console.log(`  IoT Core logs: ${e.message}`);
    }
    return 0;
  }
}

async function checkRecentReadings(hours) {
  const cutoff = Math.floor((Date.now() - hours * 3600 * 1000) / 1000);
  try {
    const res = await ddb.send(new ScanCommand({
      TableName: READINGS_TABLE,
      FilterExpression: "#ts > :cutoff",
      ExpressionAttributeNames: { "#ts": "timestamp" },
      ExpressionAttributeValues: { ":cutoff": { N: String(cutoff) } },
      Select: "COUNT",
    }));
    console.log(`  New readings (last ${hours}h): ${res.Count}`);

    if (res.Count > 0) {

      const sample = await ddb.send(new ScanCommand({
        TableName: READINGS_TABLE,
        FilterExpression: "#ts > :cutoff",
        ExpressionAttributeNames: { "#ts": "timestamp" },
        ExpressionAttributeValues: { ":cutoff": { N: String(cutoff) } },
        Limit: 5,
      }));
      const tenants = [...new Set(sample.Items.map(i => i.tenantId.S))];
      const devices = [...new Set(sample.Items.map(i => i.deviceId.S))];
      console.log(`  Tenants: ${tenants.join(", ")}`);
      console.log(`  Devices: ${devices.join(", ")}`);
    }
    return res.Count;
  } catch (e) {
    console.log(`  DynamoDB: ${e.message}`);
    return 0;
  }
}

async function main() {
  const hours = parseInt(process.argv[2]) || 24;

  console.log(`\n=== Ener.co Pipeline Health Check ===\n`);
  console.log(`Checking last ${hours} hours...\n`);

  console.log("[1] Lambda Function");
  await checkLambda();

  console.log("\n[2] IoT Rule");
  await checkIotRule();

  console.log("\n[3] Lambda Activity");
  const invocations = await checkLambdaLogs(hours);

  console.log("\n[4] IoT Core Connections");
  await checkIotCoreLogs(hours);

  console.log("\n[5] DynamoDB Readings");
  const readings = await checkRecentReadings(hours);

  const totalRes = await ddb.send(new ScanCommand({ TableName: READINGS_TABLE, Select: "COUNT" }));
  console.log(`  Total readings all time: ${totalRes.Count}`);

  console.log("\n=== Summary ===");
  if (readings > 0) {
    console.log(`Live data flowing! ${readings} new readings in the last ${hours}h.`);
  } else if (invocations > 0) {
    console.log("Lambda is being invoked but no new readings stored — check for errors above.");
  } else {
    console.log("No activity. Devices may not be publishing yet.");
  }
  console.log("");
}

main().catch(err => {
  console.error("Check failed:", err.message);
  process.exit(1);
});
