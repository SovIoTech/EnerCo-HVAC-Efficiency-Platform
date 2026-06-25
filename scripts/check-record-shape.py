"""Inspect one existing IotReading record so backfill matches Amplify's shape."""
import boto3
import json
from boto3.dynamodb.conditions import Key

session = boto3.Session(profile_name="enerco-dev", region_name="us-east-1")
table = session.resource("dynamodb").Table("IotReading-mudhvsjiczb6nd3iib24vlxzd4-NONE")

resp = table.query(
    IndexName="iotReadingsByTenantIdAndTimestamp",
    KeyConditionExpression=Key("tenantId").eq("client_m1_ind"),
    Limit=3,
    ScanIndexForward=False,
)
for item in resp["Items"]:
    print(json.dumps({k: str(v) for k, v in item.items()}, indent=2))
    print("---")
