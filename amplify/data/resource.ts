import { type ClientSchema, a, defineData } from "@aws-amplify/backend";
import { iotHandler } from "../functions/iot-handler/resource";
import { metricsAggregator } from "../functions/metrics-aggregator/resource";
import { bucketAggregator } from "../functions/bucket-aggregator/resource";

const schema = a
  .schema({
    Tenant: a
      .model({
        tenantId: a.string().required(),
        name: a.string().required(),
        logoUrl: a.string().required(),
        primaryColor: a.string(),
        secondaryColor: a.string(),
        costPerKwh: a.float(),
        carbonFactorPerKwh: a.float(),
      })
      .authorization((allow) => [
        allow
          .ownerDefinedIn("tenantId")
          .identityClaim("tenant_id")
          .to(["read"]),
      ]),

    Device: a
      .model({
        tenantId: a.string().required(),
        deviceId: a.string().required(),
        name: a.string(),
        capacityTons: a.float(),
        baselineKw: a.float(),
        targetTempC: a.float(),
        targetHumidity: a.float(),
      })
      .secondaryIndexes((index) => [index("tenantId").sortKeys(["deviceId"])])
      .authorization((allow) => [
        allow
          .ownerDefinedIn("tenantId")
          .identityClaim("tenant_id")
          .to(["read"]),
      ]),

    IotReading: a
      .model({
        tenantId: a.string().required(),
        deviceId: a.string().required(),
        timestamp: a.integer().required(),
        supplyVoltage: a.float(),
        supplyTemp: a.float(),
        supplyHumidity: a.float(),
        returnTemp: a.float(),
        returnHumidity: a.float(),
        ambientTemp: a.float(),
        ambientHumidity: a.float(),
        humidity: a.float(),
        powerKw: a.float(),
        tons: a.float(),
        eer: a.float(),
        totalKwh: a.float(),
        frequency: a.float(),
        powerFactor: a.float(),
        currentAmps: a.float(),
        cfm: a.float(),
        flowRate: a.float(),
        flowTotal: a.float(),
        flowVolume: a.float(),
        ttl: a.integer(),
      })
      .secondaryIndexes((index) => [
        index("tenantId").sortKeys(["timestamp"]).queryField("readingsByTenant"),
      ])
      .authorization((allow) => [
        allow
          .ownerDefinedIn("tenantId")
          .identityClaim("tenant_id")
          .to(["read"]),
      ]),

    IotReadingBucket: a
      .model({
        tenantId: a.string().required(),
        deviceId: a.string().required(),
        bucketStart: a.integer().required(),
        bucketSize: a.integer().required(),
        sampleCount: a.integer(),
        avgPowerKw: a.float(),
        maxPowerKw: a.float(),
        minPowerKw: a.float(),
        avgSupplyTemp: a.float(),
        avgReturnTemp: a.float(),
        avgFlowRate: a.float(),
        avgEer: a.float(),
        maxEer: a.float(),
        minEer: a.float(),
        avgTons: a.float(),
        avgPowerFactor: a.float(),
        avgFrequency: a.float(),
        latestTotalKwh: a.float(),
        ttl: a.integer(),
      })
      .secondaryIndexes((index) => [
        index("tenantId").sortKeys(["bucketStart"]).queryField("bucketsByTenant"),
      ])
      .authorization((allow) => [
        allow
          .ownerDefinedIn("tenantId")
          .identityClaim("tenant_id")
          .to(["read"]),
      ]),

    TenantMonthlyCache: a
      .model({
        tenantId: a.string().required(),
        monthYear: a.string().required(),
        totalEnergyKwh: a.float(),
        totalEnergySavedKwh: a.float(),
        totalCostSavedUsd: a.float(),
        totalCapexDeferredUsd: a.float(),
        averageEer: a.float(),
        readingCount: a.integer(),
      })
      .secondaryIndexes((index) => [index("tenantId").sortKeys(["monthYear"])])
      .authorization((allow) => [
        allow
          .ownerDefinedIn("tenantId")
          .identityClaim("tenant_id")
          .to(["read"]),
      ]),
  })
  .authorization((allow) => [
    allow.resource(iotHandler).to(["mutate", "query"]),
    allow.resource(metricsAggregator).to(["query", "mutate"]),
    allow.resource(bucketAggregator).to(["query", "mutate"]),
  ]);

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: "userPool",
  },
});
