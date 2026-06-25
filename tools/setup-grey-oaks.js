const { Sha256 } = require("@aws-crypto/sha256-js");
const { SignatureV4 } = require("@aws-sdk/signature-v4");
const { HttpRequest } = require("@aws-sdk/protocol-http");
const { fromIni } = require("@aws-sdk/credential-providers");

const REGION = process.env.AWS_REGION || "us-east-1";
const PROFILE = process.env.AWS_PROFILE || "enerco-dev";

const outputs = require("../amplify_outputs.json");
const GRAPHQL_URL = outputs.data.url;

const TENANT_ID = "client_grey_oaks";

const TENANT_RECORD = {
  tenantId: TENANT_ID,
  name: "Grey Oaks Country Club",
  logoUrl: "",
  primaryColor: "#1a5632",
  secondaryColor: "#c4a747",
};

const DEVICE_RECORDS = [
  {
    tenantId: TENANT_ID,
    deviceId: "GO-CLUBHOUSE-01",
    name: "Clubhouse Main AHU",
    capacityTons: 50,
    baselineKw: 42,
  },
  {
    tenantId: TENANT_ID,
    deviceId: "GO-GYM-02",
    name: "Fitness Center RTU",
    capacityTons: 15,
    baselineKw: 14,
  },
  {
    tenantId: TENANT_ID,
    deviceId: "GO-POOL-03",
    name: "Pool Dehumidification",
    capacityTons: 25,
    baselineKw: 28,
  },
  {
    tenantId: TENANT_ID,
    deviceId: "GO-MAIN-METER-01",
    name: "Main Electrical Meter #1",
    baselineKw: 75,
  },
  {
    tenantId: TENANT_ID,
    deviceId: "GO-MAIN-METER-02",
    name: "Main Electrical Meter #2",
    baselineKw: 75,
  },
];

async function graphqlRequest(query, variables) {
  const endpoint = new URL(GRAPHQL_URL);
  const body = JSON.stringify({ query, variables });

  const signer = new SignatureV4({
    credentials: fromIni({ profile: PROFILE }),
    region: REGION,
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

  const result = await response.json();

  if (result.errors) {
    console.error("GraphQL errors:", JSON.stringify(result.errors, null, 2));
  }

  return result;
}

async function setup() {
  console.log(`\nSetting up Grey Oaks Country Club (${TENANT_ID})\n`);
  console.log(`GraphQL endpoint: ${GRAPHQL_URL}\n`);

  console.log("Creating Tenant record...");
  const tenantResult = await graphqlRequest(
    `mutation CreateTenant($input: CreateTenantInput!) {
      createTenant(input: $input) { id tenantId name }
    }`,
    { input: TENANT_RECORD }
  );

  if (tenantResult.data?.createTenant) {
    console.log(
      `  Created: ${tenantResult.data.createTenant.name} (${tenantResult.data.createTenant.id})`
    );
  } else {
    console.log("  Tenant may already exist (or schema needs redeployment)");
  }

  for (const device of DEVICE_RECORDS) {
    console.log(`Creating Device: ${device.deviceId}...`);
    const deviceResult = await graphqlRequest(
      `mutation CreateDevice($input: CreateDeviceInput!) {
        createDevice(input: $input) { id deviceId name }
      }`,
      { input: device }
    );

    if (deviceResult.data?.createDevice) {
      console.log(
        `  Created: ${deviceResult.data.createDevice.name} (${deviceResult.data.createDevice.id})`
      );
    } else {
      console.log("  Device may already exist");
    }
  }

  console.log("\nSetup complete! Now run seed-grey-oaks.js to populate readings.");
}

setup().catch((err) => {
  console.error("Setup failed:", err);
  process.exit(1);
});
