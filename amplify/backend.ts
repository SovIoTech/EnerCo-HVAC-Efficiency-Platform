import { defineBackend } from "@aws-amplify/backend";
import { auth } from "./auth/resource";
import { data } from "./data/resource";
import { iotHandler } from "./functions/iot-handler/resource";
import { metricsAggregator } from "./functions/metrics-aggregator/resource";
import { bucketAggregator } from "./functions/bucket-aggregator/resource";
import { Function as LambdaFunction } from "aws-cdk-lib/aws-lambda";
import { Rule, Schedule } from "aws-cdk-lib/aws-events";
import { LambdaFunction as LambdaTarget } from "aws-cdk-lib/aws-events-targets";
import { Duration, RemovalPolicy, Stack } from "aws-cdk-lib";
import * as iot from "aws-cdk-lib/aws-iot";
import * as iam from "aws-cdk-lib/aws-iam";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";

const backend = defineBackend({
  auth,
  data,
  iotHandler,
  metricsAggregator,
  bucketAggregator,
});

const graphqlUrl =
  backend.data.resources.cfnResources.cfnGraphqlApi.attrGraphQlUrl;

const iotLambda = backend.iotHandler.resources.lambda as LambdaFunction;
iotLambda.addEnvironment("AMPLIFY_DATA_GRAPHQL_ENDPOINT", graphqlUrl);

const aggregatorLambda = backend.metricsAggregator.resources
  .lambda as LambdaFunction;
aggregatorLambda.addEnvironment("AMPLIFY_DATA_GRAPHQL_ENDPOINT", graphqlUrl);

const bucketLambda = backend.bucketAggregator.resources.lambda as LambdaFunction;
bucketLambda.addEnvironment("AMPLIFY_DATA_GRAPHQL_ENDPOINT", graphqlUrl);

const archiveBucket = new s3.Bucket(aggregatorLambda.stack, "IoTArchiveBucket", {
  bucketName: undefined,
  encryption: s3.BucketEncryption.S3_MANAGED,
  blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
  versioned: false,
  removalPolicy: RemovalPolicy.RETAIN,
  lifecycleRules: [
    {

      transitions: [
        {
          storageClass: s3.StorageClass.INFREQUENT_ACCESS,
          transitionAfter: Duration.days(90),
        },
        {

          storageClass: s3.StorageClass.GLACIER,
          transitionAfter: Duration.days(365),
        },
      ],

      expiration: Duration.days(3650),
    },
  ],
});

archiveBucket.grantWrite(aggregatorLambda);
aggregatorLambda.addEnvironment("ARCHIVE_BUCKET", archiveBucket.bucketName);

const iotReadingTable = backend.data.resources.cfnResources.amplifyDynamoDbTables["IotReading"];
if (iotReadingTable) {
  (iotReadingTable as any).timeToLiveAttribute = { attributeName: "ttl", enabled: true };
}

const hourlyRule = new Rule(aggregatorLambda.stack, "HourlyAggregatorRule", {
  schedule: Schedule.rate(Duration.hours(1)),
});
hourlyRule.addTarget(new LambdaTarget(aggregatorLambda));

const bucketRule = new Rule(bucketLambda.stack, "BucketAggregatorRule", {
  schedule: Schedule.rate(Duration.minutes(15)),
});
bucketRule.addTarget(new LambdaTarget(bucketLambda));

const iotStack = Stack.of(iotLambda);

const iotRole = new iam.Role(iotStack, "IoTRuleRole", {
  assumedBy: new iam.ServicePrincipal("iot.amazonaws.com"),
});

iotLambda.grantInvoke(iotRole);

new iot.CfnTopicRule(iotStack, "EnercoIngestionRule", {
  ruleName: "enerco_telemetry_ingestion",
  topicRulePayload: {
    sql: `SELECT topic(2) as tenant_id, topic(3) as device_id, * as metrics FROM 'enerco/+/+/telemetry'`,
    awsIotSqlVersion: "2016-03-23",
    ruleDisabled: false,
    actions: [
      {
        lambda: {
          functionArn: iotLambda.functionArn,
        },
      },
    ],
    errorAction: {
      cloudwatchLogs: {
        logGroupName: `/aws/iot/enerco-errors`,
        roleArn: iotRole.roleArn,
      },
    },
  },
});

iotLambda.addPermission("AllowIoTInvoke", {
  principal: new iam.ServicePrincipal("iot.amazonaws.com"),
  action: "lambda:InvokeFunction",
});
