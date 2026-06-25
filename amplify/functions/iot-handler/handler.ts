import { Sha256 } from "@aws-crypto/sha256-js";
import { SignatureV4 } from "@aws-sdk/signature-v4";
import { HttpRequest } from "@aws-sdk/protocol-http";
import { defaultProvider } from "@aws-sdk/credential-provider-node";
import { computeEER, computeWaterSideEER, cToF } from "./psychrometrics";

function safeFloat(val: unknown): number | null {
  if (val === undefined || val === null) return null;
  const n = Number(val);
  return isFinite(n) ? n : null;
}

const DEFAULT_CFM = 4000;

const EER_CACHE: Record<string, {
  supplyTempC: number | null;
  returnTempC: number | null;
  flowRateGPM: number | null;
  powerKw: number | null;
  supplyTs: number;
  returnTs: number;
  flowTs: number;
  powerTs: number;
}> = {};

const STALE_MS = 15 * 60 * 1000;

function getEerCache(tenantId: string) {
  if (!EER_CACHE[tenantId]) {
    EER_CACHE[tenantId] = {
      supplyTempC: null, returnTempC: null, flowRateGPM: null, powerKw: null,
      supplyTs: 0, returnTs: 0, flowTs: 0, powerTs: 0,
    };
  }
  return EER_CACHE[tenantId];
}

function extractMetrics(metrics: Record<string, unknown>): {
  powerKw: number | null;
  supplyVoltage: number | null;
  supplyTemp: number | null;
  supplyHumidity: number | null;
  returnTemp: number | null;
  returnHumidity: number | null;
  ambientTemp: number | null;
  ambientHumidity: number | null;
  eer: number | null;
  tons: number | null;
  totalKwh: number | null;
  frequency: number | null;
  powerFactor: number | null;
  currentAmps: number | null;
  cfm: number | null;
  flowRate: number | null;
  flowTotal: number | null;
  flowVolume: number | null;
} {

  const totalActivePower = safeFloat(metrics.total_active_power);
  const powerKw =
    totalActivePower !== null
      ? totalActivePower / 1000
      : safeFloat(metrics.Power_Total) ?? safeFloat(metrics.powerKw);

  const supplyVoltage =
    safeFloat(metrics.l1_n_voltage) ??
    safeFloat(metrics.Voltage) ??
    safeFloat(metrics.supplyVoltage);

  const supplyTemp =
    safeFloat(metrics.TempC_TMP117) ??
    safeFloat(metrics.T_SUPPLY) ??
    safeFloat(metrics.t_supply) ??
    safeFloat(metrics.supplyTemp) ??
    safeFloat(metrics.supply_temp) ??
    safeFloat(metrics.TempC_Supply);

  const supplyHumidity =
    safeFloat(metrics.RH_SUPPLY) ??
    safeFloat(metrics.rh_supply) ??
    safeFloat(metrics.supplyHumidity) ??
    safeFloat(metrics.supply_humidity) ??
    safeFloat(metrics.Hum_Supply);

  const returnTemp =
    safeFloat(metrics.T_RETURN) ??
    safeFloat(metrics.t_return) ??
    safeFloat(metrics.returnTemp) ??
    safeFloat(metrics.return_temp) ??
    safeFloat(metrics.TempC_Return);

  const returnHumidity =
    safeFloat(metrics.RH_RETURN) ??
    safeFloat(metrics.rh_return) ??
    safeFloat(metrics.returnHumidity) ??
    safeFloat(metrics.return_humidity) ??
    safeFloat(metrics.Hum_Return);

  const ambientTemp =
    safeFloat(metrics.TempC_SHT) ??
    safeFloat(metrics.T_AMBIENT) ??
    safeFloat(metrics.t_ambient) ??
    safeFloat(metrics.ambientTemp);

  const ambientHumidity =
    safeFloat(metrics.Hum_SHT) ??
    safeFloat(metrics.RH_AMBIENT) ??
    safeFloat(metrics.rh_ambient) ??
    safeFloat(metrics.ambientHumidity);

  let eer =
    safeFloat(metrics.EER_Target) ?? safeFloat(metrics.eer);

  let tons = safeFloat(metrics.tons);

  const cfm = safeFloat(metrics.cfm) ?? safeFloat(metrics.CFM);

  const totalKwh =
    safeFloat(metrics.total_kwh) ?? safeFloat(metrics.totalKwh);

  const frequency =
    safeFloat(metrics.frequency) ?? safeFloat(metrics.Frequency);

  const powerFactor =
    safeFloat(metrics.total_power_factor) ?? safeFloat(metrics.powerFactor);

  const currentAmps =
    safeFloat(metrics.l1_current) ?? safeFloat(metrics.currentAmps);

  const flowRate =
    safeFloat(metrics.flowRate) ?? safeFloat(metrics.flow_rate);
  const flowTotal =
    safeFloat(metrics.flowTotal) ?? safeFloat(metrics.flow_total);
  const flowVolume =
    safeFloat(metrics.flowVolume) ?? safeFloat(metrics.flow_volume);

  if (
    eer === null &&
    returnTemp !== null && returnHumidity !== null &&
    supplyTemp !== null && supplyHumidity !== null &&
    powerKw !== null && powerKw > 0
  ) {
    const activeCfm = cfm ?? DEFAULT_CFM;
    const result = computeEER({
      returnTempC: returnTemp, returnRH: returnHumidity,
      supplyTempC: supplyTemp, supplyRH: supplyHumidity,
      powerKw, cfm: activeCfm,
    });
    if (result) {
      eer = result.eer;
      tons = result.tons;
    }
  }

  if (
    eer === null &&
    supplyTemp !== null && returnTemp !== null &&
    flowRate !== null && flowRate > 0 &&
    powerKw !== null && powerKw > 0
  ) {
    const result = computeWaterSideEER({
      supplyWaterTempC: supplyTemp, returnWaterTempC: returnTemp,
      flowRateGPM: flowRate, powerKw,
    });
    if (result) {
      eer = result.eer;
      tons = result.tons;
    }
  }

  return {
    powerKw, supplyVoltage,
    supplyTemp, supplyHumidity,
    returnTemp, returnHumidity,
    ambientTemp, ambientHumidity,
    eer, tons, totalKwh, frequency, powerFactor, currentAmps, cfm,
    flowRate, flowTotal, flowVolume,
  };
}

async function signAndSend(endpoint: URL, body: string) {
  const signer = new SignatureV4({
    credentials: defaultProvider(),
    region: process.env.AWS_REGION || "us-east-1",
    service: "appsync",
    sha256: Sha256,
  });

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

export const handler = async (event: unknown) => {
  const graphqlEndpoint = process.env.AMPLIFY_DATA_GRAPHQL_ENDPOINT;
  if (!graphqlEndpoint) {
    console.error("AMPLIFY_DATA_GRAPHQL_ENDPOINT not set");
    return { statusCode: 500, body: "Missing GraphQL endpoint config" };
  }

  const endpoint = new URL(graphqlEndpoint);
  const e = event as Record<string, unknown>;

  console.log("RAW_PAYLOAD:", JSON.stringify(event).slice(0, 500));

  if (
    typeof e.tenant_id === "string" &&
    typeof e.device_id === "string" &&
    e.metrics &&
    typeof e.metrics === "object"
  ) {
    const tenantId = e.tenant_id as string;
    const metrics = e.metrics as Record<string, unknown>;

    const originatorLabel = typeof e.originator_label === "string" ? e.originator_label : null;
    const deviceName = typeof e.device_name === "string" ? e.device_name : null;

    const baseDeviceId = e.device_id as string;
    const serial = safeFloat(metrics.serialNumber);
    let deviceId: string;
    if (serial) {
      deviceId = `${baseDeviceId}-${String(serial)}`;
    } else if (originatorLabel) {

      const labelLower = originatorLabel.toLowerCase();
      if (labelLower.includes("supply")) {
        deviceId = `${baseDeviceId}-supply-sensor`;
      } else if (labelLower.includes("return")) {
        deviceId = `${baseDeviceId}-return-sensor`;
      } else {
        deviceId = `${baseDeviceId}-${deviceName || "unknown"}`;
      }
    } else if (metrics.TempC_SHT !== undefined) {
      deviceId = `${baseDeviceId}-env-sensor`;
    } else if (metrics.flowRate !== undefined || metrics.flow_rate !== undefined) {
      deviceId = `${baseDeviceId}-flow-meter`;
    } else {
      deviceId = baseDeviceId;
    }
    const timestamp =
      safeFloat(metrics._override_timestamp) ??
      Math.floor(Date.now() / 1000);

    const extracted = extractMetrics(metrics);

    if (originatorLabel && originatorLabel.toLowerCase().includes("return")) {
      if (extracted.supplyTemp !== null && extracted.returnTemp === null) {
        extracted.returnTemp = extracted.supplyTemp;
        extracted.supplyTemp = null;
      }
    }

    if (originatorLabel) {
      console.log(
        `DEVICE_ID: ${deviceId} | label="${originatorLabel}" | name="${deviceName}" | supplyTemp=${extracted.supplyTemp} returnTemp=${extracted.returnTemp}`,
      );
    }

    const hasData =
      extracted.powerKw !== null ||
      extracted.supplyVoltage !== null ||
      extracted.supplyTemp !== null ||
      extracted.supplyHumidity !== null ||
      extracted.returnTemp !== null ||
      extracted.returnHumidity !== null ||
      extracted.ambientTemp !== null ||
      extracted.ambientHumidity !== null ||
      extracted.totalKwh !== null ||
      extracted.frequency !== null ||
      extracted.powerFactor !== null ||
      extracted.currentAmps !== null ||
      extracted.flowRate !== null;

    if (!hasData) {
      console.log(
        `No mappable metrics for ${deviceId}, fragment keys: ${Object.keys(metrics).join(",")}`,
      );
      return { statusCode: 200, body: "No mappable metrics — skipped" };
    }

    const input: Record<string, unknown> = {
      tenantId,
      deviceId,
      timestamp,
    };
    if (extracted.powerKw !== null) input.powerKw = extracted.powerKw;
    if (extracted.supplyVoltage !== null) input.supplyVoltage = extracted.supplyVoltage;
    if (extracted.supplyTemp !== null) input.supplyTemp = extracted.supplyTemp;
    if (extracted.supplyHumidity !== null) input.supplyHumidity = extracted.supplyHumidity;
    if (extracted.returnTemp !== null) input.returnTemp = extracted.returnTemp;
    if (extracted.returnHumidity !== null) input.returnHumidity = extracted.returnHumidity;
    if (extracted.ambientTemp !== null) input.ambientTemp = extracted.ambientTemp;
    if (extracted.ambientHumidity !== null) input.ambientHumidity = extracted.ambientHumidity;
    if (extracted.eer !== null) input.eer = extracted.eer;
    if (extracted.tons !== null) input.tons = extracted.tons;
    if (extracted.totalKwh !== null) input.totalKwh = extracted.totalKwh;
    if (extracted.frequency !== null) input.frequency = extracted.frequency;
    if (extracted.powerFactor !== null) input.powerFactor = extracted.powerFactor;
    if (extracted.currentAmps !== null) input.currentAmps = extracted.currentAmps;
    if (extracted.cfm !== null) input.cfm = extracted.cfm;
    if (extracted.flowRate !== null) input.flowRate = extracted.flowRate;
    if (extracted.flowTotal !== null) input.flowTotal = extracted.flowTotal;
    if (extracted.flowVolume !== null) input.flowVolume = extracted.flowVolume;

    if (extracted.ambientHumidity !== null && !input.humidity) {
      input.humidity = extracted.ambientHumidity;
    }

    const query = `mutation CreateIotReading($input: CreateIotReadingInput!) {
      createIotReading(input: $input) { id tenantId deviceId timestamp }
    }`;

    const body = JSON.stringify({ query, variables: { input } });

    try {
      const result = await signAndSend(endpoint, body);
      if (result.errors) {
        console.error("GraphQL errors:", JSON.stringify(result.errors));
        return { statusCode: 500, body: JSON.stringify(result.errors) };
      }
      console.log(
        `Reading stored: ${deviceId} power=${extracted.powerKw} voltage=${extracted.supplyVoltage} eer=${extracted.eer} tons=${extracted.tons}`,
      );

      const now = Date.now();
      const cache = getEerCache(tenantId);
      if (extracted.supplyTemp !== null) { cache.supplyTempC = extracted.supplyTemp; cache.supplyTs = now; }
      if (extracted.returnTemp !== null) { cache.returnTempC = extracted.returnTemp; cache.returnTs = now; }
      if (extracted.flowRate !== null && extracted.flowRate > 0) { cache.flowRateGPM = extracted.flowRate; cache.flowTs = now; }
      if (extracted.powerKw !== null && extracted.powerKw > 0) { cache.powerKw = extracted.powerKw; cache.powerTs = now; }

      const allFresh =
        cache.supplyTempC !== null && (now - cache.supplyTs) < STALE_MS &&
        cache.returnTempC !== null && (now - cache.returnTs) < STALE_MS &&
        cache.flowRateGPM !== null && (now - cache.flowTs) < STALE_MS &&
        cache.powerKw !== null && (now - cache.powerTs) < STALE_MS;

      if (allFresh && extracted.eer === null) {
        const eerResult = computeWaterSideEER({
          supplyWaterTempC: cache.supplyTempC!,
          returnWaterTempC: cache.returnTempC!,
          flowRateGPM: cache.flowRateGPM!,
          powerKw: cache.powerKw!,
        });
        if (eerResult) {
          console.log(
            `EER_CALC_WATER: tons=${eerResult.tons.toFixed(2)} eer=${eerResult.eer.toFixed(2)} kW/ton=${eerResult.kwPerTon.toFixed(2)} ` +
            `gpm=${cache.flowRateGPM} supplyC=${cache.supplyTempC} returnC=${cache.returnTempC} powerKw=${cache.powerKw}`,
          );

          const eerInput = {
            tenantId,
            deviceId: `${baseDeviceId}-eer`,
            timestamp: Math.floor(now / 1000),
            eer: eerResult.eer,
            tons: eerResult.tons,
            powerKw: cache.powerKw,
            supplyTemp: cache.supplyTempC,
            returnTemp: cache.returnTempC,
            flowRate: cache.flowRateGPM,
          };
          const eerBody = JSON.stringify({ query, variables: { input: eerInput } });
          try {
            const eerStore = await signAndSend(endpoint, eerBody);
            if (eerStore.errors) {
              console.error("EER store errors:", JSON.stringify(eerStore.errors));
            } else {
              console.log(`EER stored: ${eerResult.eer.toFixed(2)} (${eerResult.tons.toFixed(1)} tons)`);
            }
          } catch (err) {
            console.error("EER store failed:", err);
          }
        }
      }

      return { statusCode: 200, body: JSON.stringify(result.data) };
    } catch (err) {
      console.error("Request failed:", err);
      return { statusCode: 500, body: "Internal error" };
    }
  }

  console.error("Unknown payload format:", JSON.stringify(event).slice(0, 500));
  return { statusCode: 400, body: "Unknown payload format" };
};
