"""Verify backfilled EER records landed in DynamoDB."""
import boto3
from boto3.dynamodb.conditions import Key
from datetime import datetime, timezone

session = boto3.Session(profile_name="enerco-dev", region_name="us-east-1")
table = session.resource("dynamodb").Table("IotReading-mudhvsjiczb6nd3iib24vlxzd4-NONE")

# Query GSI for all records in the backfill range
resp = table.query(
    IndexName="iotReadingsByTenantIdAndTimestamp",
    KeyConditionExpression=Key("tenantId").eq("client_m1_ind")
    & Key("timestamp").between(1773792000, 1776384000),
    FilterExpression="deviceId = :d",
    ExpressionAttributeValues={":d": "m1-meter-eer-chiller1"},
    Limit=1000,
)

items = resp.get("Items", [])
while "LastEvaluatedKey" in resp:
    resp = table.query(
        IndexName="iotReadingsByTenantIdAndTimestamp",
        KeyConditionExpression=Key("tenantId").eq("client_m1_ind")
        & Key("timestamp").between(1773792000, 1776384000),
        FilterExpression="deviceId = :d",
        ExpressionAttributeValues={":d": "m1-meter-eer-chiller1"},
        ExclusiveStartKey=resp["LastEvaluatedKey"],
    )
    items.extend(resp.get("Items", []))

print(f"m1-meter-eer-chiller1 records in DDB: {len(items)}")
if items:
    items.sort(key=lambda x: int(x["timestamp"]))
    first = items[0]
    last = items[-1]
    print(f"Earliest: {datetime.fromtimestamp(int(first['timestamp']), tz=timezone.utc)}")
    print(f"  eer={first.get('eer')} tons={first.get('tons')} powerKw={first.get('powerKw')}")
    print(f"Latest:   {datetime.fromtimestamp(int(last['timestamp']), tz=timezone.utc)}")
    print(f"  eer={last.get('eer')} tons={last.get('tons')} powerKw={last.get('powerKw')}")

    # EER range
    eers = [float(x["eer"]) for x in items if x.get("eer") is not None]
    if eers:
        print(f"\nEER range: min={min(eers):.2f}  max={max(eers):.2f}  mean={sum(eers)/len(eers):.2f}")
