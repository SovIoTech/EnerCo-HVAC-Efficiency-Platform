import { Sha256 } from "@aws-crypto/sha256-js";
import { SignatureV4 } from "@aws-sdk/signature-v4";
import { HttpRequest } from "@aws-sdk/protocol-http";
import { defaultProvider } from "@aws-sdk/credential-provider-node";

const BUCKET_SIZE_SECONDS = 15 * 60;
const TTL_DAYS = 365;

const LOOKBACK_SECONDS = 30 * 24 * 3600;

async function graphqlRequest(
  endpoint: URL,
  query: string,
  variables: Record<string, unknown>,
) {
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

function bucketStartFor(ts: number): number {
  return Math.floor(ts / BUCKET_SIZE_SECONDS) * BUCKET_SIZE_SECONDS;
}

type Reading = {
  deviceId: string;
  timestamp: number;
  powerKw?: number | null;
  supplyTemp?: number | null;
  returnTemp?: number | null;
  flowRate?: number | null;
  eer?: number | null;
  tons?: number | null;
  powerFactor?: number | null;
  frequency?: number | null;
  totalKwh?: number | null;
};

type BucketAgg = {
  tenantId: string;
  deviceId: string;
  bucketStart: number;
  samples: number;
  power: number[];
  supplyTemp: number[];
  returnTemp: number[];
  flowRate: number[];
  eer: number[];
  tons: number[];
  powerFactor: number[];
  frequency: number[];
  latestTotalKwh: number | null;
  latestTotalKwhTs: number;
};

function mean(arr: number[]): number | null {
  if (arr.length === 0) return null;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function round(n: number | null, d = 4): number | null {
  if (n === null || !isFinite(n)) return null;
  const p = Math.pow(10, d);
  return Math.round(n * p) / p;
}

async function processTenant(endpoint: URL, tenantId: string) {
  const now = Math.floor(Date.now() / 1000);
  const windowStart = now - LOOKBACK_SECONDS;

  const latestResult = await graphqlRequest(
    endpoint,
    `query LatestBucket($tenantId: String!) {
      bucketsByTenant(
        tenantId: $tenantId,
        sortDirection: DESC,
        limit: 1
      ) { items { bucketStart } }
    }`,
    { tenantId },
  );

  const latest = latestResult.data?.bucketsByTenant?.items?.[0];
  const resumeFrom = latest
    ? latest.bucketStart + BUCKET_SIZE_SECONDS
    : windowStart;
  const from = Math.max(resumeFrom, windowStart);

  if (from >= now - BUCKET_SIZE_SECONDS) {
    console.log(`[${tenantId}] Up to date (from=${from}, now=${now}) — skipping`);
    return 0;
  }

  const buckets = new Map<string, BucketAgg>();
  let token: string | undefined;
  let pages = 0;
  do {
    const r = await graphqlRequest(
      endpoint,
      `query R($tenantId: String!, $ts: ModelIntKeyConditionInput, $nextToken: String) {
        readingsByTenant(
          tenantId: $tenantId,
          timestamp: $ts,
          limit: 1000,
          nextToken: $nextToken
        ) {
          items {
            deviceId timestamp powerKw supplyTemp returnTemp
            flowRate eer tons powerFactor frequency totalKwh
          }
          nextToken
        }
      }`,
      { tenantId, ts: { between: [from, now] }, nextToken: token },
    );

    const items: Reading[] = r.data?.readingsByTenant?.items ?? [];
    for (const rd of items) {
      const bs = bucketStartFor(rd.timestamp);
      const key = `${rd.deviceId}#${bs}`;
      let b = buckets.get(key);
      if (!b) {
        b = {
          tenantId, deviceId: rd.deviceId, bucketStart: bs,
          samples: 0,
          power: [], supplyTemp: [], returnTemp: [], flowRate: [],
          eer: [], tons: [], powerFactor: [], frequency: [],
          latestTotalKwh: null, latestTotalKwhTs: 0,
        };
        buckets.set(key, b);
      }
      b.samples += 1;
      if (rd.powerKw != null && rd.powerKw > 0) b.power.push(rd.powerKw);
      if (rd.supplyTemp != null) b.supplyTemp.push(rd.supplyTemp);
      if (rd.returnTemp != null) b.returnTemp.push(rd.returnTemp);
      if (rd.flowRate != null && rd.flowRate > 0) b.flowRate.push(rd.flowRate);
      if (rd.eer != null && rd.eer > 0) b.eer.push(rd.eer);
      if (rd.tons != null && rd.tons > 0) b.tons.push(rd.tons);
      if (rd.powerFactor != null && rd.powerFactor > 0) b.powerFactor.push(rd.powerFactor);
      if (rd.frequency != null && rd.frequency > 0) b.frequency.push(rd.frequency);
      if (rd.totalKwh != null && rd.timestamp > b.latestTotalKwhTs) {
        b.latestTotalKwh = rd.totalKwh;
        b.latestTotalKwhTs = rd.timestamp;
      }
    }
    token = r.data?.readingsByTenant?.nextToken ?? undefined;
    pages++;
  } while (token && pages < 200);

  const currentBucket = bucketStartFor(now);
  let written = 0;
  for (const b of Array.from(buckets.values())) {
    if (b.bucketStart >= currentBucket) continue;

    const ttl = Math.floor(Date.now() / 1000) + TTL_DAYS * 24 * 3600;
    const input = {
      tenantId: b.tenantId,
      deviceId: b.deviceId,
      bucketStart: b.bucketStart,
      bucketSize: BUCKET_SIZE_SECONDS,
      sampleCount: b.samples,
      avgPowerKw: round(mean(b.power), 3),
      maxPowerKw: b.power.length ? round(Math.max(...b.power), 3) : null,
      minPowerKw: b.power.length ? round(Math.min(...b.power), 3) : null,
      avgSupplyTemp: round(mean(b.supplyTemp), 3),
      avgReturnTemp: round(mean(b.returnTemp), 3),
      avgFlowRate: round(mean(b.flowRate), 2),
      avgEer: round(mean(b.eer), 3),
      maxEer: b.eer.length ? round(Math.max(...b.eer), 3) : null,
      minEer: b.eer.length ? round(Math.min(...b.eer), 3) : null,
      avgTons: round(mean(b.tons), 3),
      avgPowerFactor: round(mean(b.powerFactor), 2),
      avgFrequency: round(mean(b.frequency), 3),
      latestTotalKwh: round(b.latestTotalKwh, 3),
      ttl,
    };

    const createRes = await graphqlRequest(
      endpoint,
      `mutation Create($input: CreateIotReadingBucketInput!) {
        createIotReadingBucket(input: $input) { id }
      }`,
      { input },
    );

    if (createRes.errors) {

      const msg = JSON.stringify(createRes.errors);
      if (msg.includes("ConditionalCheck") || msg.includes("already exists") || msg.includes("DynamoDB:ConditionalCheckFailedException")) {

      } else {
        console.error(`[${tenantId}] bucket write failed:`, msg.slice(0, 300));
      }
    } else {
      written++;
    }
  }

  console.log(`[${tenantId}] wrote ${written} buckets from ${from} (pages=${pages}, raw=${Array.from(buckets.values()).reduce((s, b) => s + b.samples, 0)})`);
  return written;
}

export const handler = async () => {
  const graphqlEndpoint = process.env.AMPLIFY_DATA_GRAPHQL_ENDPOINT;
  if (!graphqlEndpoint) {
    console.error("AMPLIFY_DATA_GRAPHQL_ENDPOINT not set");
    return { statusCode: 500, body: "Missing config" };
  }
  const endpoint = new URL(graphqlEndpoint);

  const tenantsRes = await graphqlRequest(
    endpoint,
    `query { listTenants { items { tenantId } } }`,
    {},
  );
  if (tenantsRes.errors) {
    console.error("listTenants failed:", JSON.stringify(tenantsRes.errors));
    return { statusCode: 500, body: "List failed" };
  }

  const tenants = tenantsRes.data?.listTenants?.items ?? [];
  let total = 0;
  for (const t of tenants) {
    try {
      total += await processTenant(endpoint, t.tenantId);
    } catch (e) {
      console.error(`[${t.tenantId}] error:`, e);
    }
  }
  return { statusCode: 200, body: `Wrote ${total} buckets across ${tenants.length} tenants` };
};
