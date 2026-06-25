import { defineFunction } from "@aws-amplify/backend";

export const metricsAggregator = defineFunction({
  name: "metrics-aggregator",
  entry: "./handler.ts",
  memoryMB: 512,
  timeoutSeconds: 300,
  resourceGroupName: "data",
});
