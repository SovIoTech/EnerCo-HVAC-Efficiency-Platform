import type { PreTokenGenerationV2TriggerHandler } from "aws-lambda";

export const handler: PreTokenGenerationV2TriggerHandler = async (event) => {
  const tenantId = event.request.userAttributes["custom:tenant_id"];

  const claimsToAddOrOverride: Record<string, string> = {};

  if (tenantId) {
    claimsToAddOrOverride["tenant_id"] = tenantId;
  }

  event.response = {
    claimsAndScopeOverrideDetails: {
      accessTokenGeneration: {
        claimsToAddOrOverride,
        scopesToAdd: [],
      },
      idTokenGeneration: {
        claimsToAddOrOverride,
      },
    },
  };

  return event;
};
