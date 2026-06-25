import { defineAuth, defineFunction } from "@aws-amplify/backend";

export const auth = defineAuth({
  loginWith: {
    email: true,
  },
  userAttributes: {
    "custom:tenant_id": {
      dataType: "String",
      mutable: true,
    },
  },
  triggers: {

    preTokenGeneration: defineFunction({
      entry: "./pre-token-generation/handler.ts",
      resourceGroupName: "auth",
    }),
  },
});
