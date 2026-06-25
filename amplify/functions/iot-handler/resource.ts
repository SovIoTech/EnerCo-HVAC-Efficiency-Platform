import { defineFunction } from "@aws-amplify/backend";

export const iotHandler = defineFunction({
  name: "iot-handler",
  entry: "./handler.ts",
  resourceGroupName: "data",

  memoryMB: 512,
  timeoutSeconds: 10,
});
