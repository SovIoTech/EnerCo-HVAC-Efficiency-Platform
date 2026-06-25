import { defineFunction } from "@aws-amplify/backend";

export const bucketAggregator = defineFunction({
  name: "bucket-aggregator",
  entry: "./handler.ts",
  memoryMB: 512,
  timeoutSeconds: 300,
  resourceGroupName: "data",
});
