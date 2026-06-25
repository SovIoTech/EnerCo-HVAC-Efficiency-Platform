import { Sha256 } from "@aws-crypto/sha256-js";
import { SignatureV4 } from "@aws-sdk/signature-v4";
import { HttpRequest } from "@aws-sdk/protocol-http";
import { defaultProvider } from "@aws-sdk/credential-provider-node";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

const s3 = new S3Client({ region: process.env.AWS_REGION || "us-east-1" });

async function graphqlRequest(endpoint: URL, query: string, variables: Record<string, unknown>) {
  const signer = new SignatureV4({
    credentials: defaultProvider(),
    region: process.env.AWS_REGION || "us-east-1",
    service: "appsync",
    sha256: Sha256,
  });

  const body = JSON.stringify({ query, variables });

  const request = new HttpRequest({
    method: "POST",
    hostname: endpoint.hostname,
    path: endpoint.pathname,
    body,
    headers: {
      "Content-Type": "application/json",
      host: endpoint.hostname,
    },
  });

  const signed = await signer.sign(request);

  const response = await fetch(endpoint.toString(), {
    method: signed.method,
    headers: signed.headers,
    body: signed.body,
  });

  return response.json();
}

async function archiveToS3(tenantId: string, monthYear: string, readings: any[]) {
  const bucket = process.env.ARCHIVE_BUCKET;
  if (!bucket || readings.length === 0) return;

  const now = new Date();
  const key = `readings/${tenantId}/${monthYear}/${now.toISOString().slice(0, 13)}.json`;

  try {
    await s3.send(new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: JSON.stringify(readings),
      ContentType: "application/json",
    }));
    console.log(`Archived ${readings.length} readings to s3://${bucket}/${key}`);
  } catch (err) {
    console.error(`S3 archive failed for ${tenantId}:`, err);
  }
}

export const handler = async () => {
  const graphqlEndpoint = process.env.AMPLIFY_DATA_GRAPHQL_ENDPOINT;
  if (!graphqlEndpoint) {
    console.error("AMPLIFY_DATA_GRAPHQL_ENDPOINT not set");
    return { statusCode: 500, body: "Missing config" };
  }

  const endpoint = new URL(graphqlEndpoint);

  const tenantsResult = await graphqlRequest(
    endpoint,
    `query ListTenants { listTenants { items { tenantId costPerKwh carbonFactorPerKwh } } }`,
    {},
  );

  if (tenantsResult.errors) {
    console.error("Failed to list tenants:", JSON.stringify(tenantsResult.errors));
    return { statusCode: 500, body: "Failed to list tenants" };
  }

  const tenants = tenantsResult.data?.listTenants?.items || [];
  const now = new Date();
  const monthYear = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  const monthStart = Math.floor(new Date(now.getFullYear(), now.getMonth(), 1).getTime() / 1000);

  const oneHourAgo = Math.floor(Date.now() / 1000) - 3600;

  for (const tenant of tenants) {
    const { tenantId } = tenant;
    const costPerKwh = tenant.costPerKwh || 0.12;

    try {

      const devicesResult = await graphqlRequest(
        endpoint,
        `query ListDevices($filter: ModelDeviceFilterInput) {
          listDevices(filter: $filter) { items { deviceId baselineKw } }
        }`,
        { filter: { tenantId: { eq: tenantId } } },
      );

      const devices = devicesResult.data?.listDevices?.items || [];
      const baselineMap = new Map<string, number>();
      for (const d of devices) {
        baselineMap.set(d.deviceId, d.baselineKw || 20);
      }

      const readingsResult = await graphqlRequest(
        endpoint,
        `query ReadingsByTenant($tenantId: String!, $timestamp: ModelIntKeyConditionInput) {
          readingsByTenant(tenantId: $tenantId, timestamp: $timestamp) {
            items { deviceId powerKw eer timestamp supplyTemp humidity supplyVoltage }
          }
        }`,
        {
          tenantId,
          timestamp: { ge: monthStart },
        },
      );

      const readings = readingsResult.data?.readingsByTenant?.items || [];

      if (readings.length === 0) continue;

      const recentReadings = readings.filter((r: any) => r.timestamp >= oneHourAgo);
      await archiveToS3(tenantId, monthYear, recentReadings);

      let totalEnergyKwh = 0;
      let totalEnergySavedKwh = 0;
      let eerSum = 0;
      let eerCount = 0;

      for (const r of readings) {
        const intervalHours = 5 / 3600;
        const power = r.powerKw || 0;
        const baseline = baselineMap.get(r.deviceId) || 20;

        totalEnergyKwh += power * intervalHours;
        totalEnergySavedKwh += Math.max(0, baseline - power) * intervalHours;

        if (r.eer && r.eer > 0) {
          eerSum += r.eer;
          eerCount++;
        }
      }

      const totalCostSavedUsd = totalEnergySavedKwh * costPerKwh;
      const averageEer = eerCount > 0 ? eerSum / eerCount : 0;

      const createResult = await graphqlRequest(
        endpoint,
        `mutation UpsertCache($input: CreateTenantMonthlyCacheInput!) {
          createTenantMonthlyCache(input: $input) { tenantId monthYear }
        }`,
        {
          input: {
            tenantId,
            monthYear,
            totalEnergyKwh: Math.round(totalEnergyKwh * 100) / 100,
            totalEnergySavedKwh: Math.round(totalEnergySavedKwh * 100) / 100,
            totalCostSavedUsd: Math.round(totalCostSavedUsd * 100) / 100,
            averageEer: Math.round(averageEer * 100) / 100,
            readingCount: readings.length,
          },
        },
      );

      if (createResult.errors) {
        await graphqlRequest(
          endpoint,
          `mutation UpdateCache($input: UpdateTenantMonthlyCacheInput!) {
            updateTenantMonthlyCache(input: $input) { tenantId monthYear }
          }`,
          {
            input: {
              tenantId,
              monthYear,
              totalEnergyKwh: Math.round(totalEnergyKwh * 100) / 100,
              totalEnergySavedKwh: Math.round(totalEnergySavedKwh * 100) / 100,
              totalCostSavedUsd: Math.round(totalCostSavedUsd * 100) / 100,
              averageEer: Math.round(averageEer * 100) / 100,
              readingCount: readings.length,
            },
          },
        );
      }

      console.log(`Aggregated ${readings.length} readings for ${tenantId} (${monthYear})`);
    } catch (err) {
      console.error(`Failed to aggregate for ${tenantId}:`, err);
    }
  }

  return { statusCode: 200, body: "Aggregation complete" };
};
