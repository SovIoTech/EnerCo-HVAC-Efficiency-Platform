"""Quick check that boto3 + AWS profile work before building backfill."""
import sys
try:
    import boto3
    print(f"boto3 version: {boto3.__version__}")
except ImportError:
    print("boto3 NOT installed")
    sys.exit(1)

try:
    session = boto3.Session(profile_name="enerco-dev", region_name="us-east-1")
    sts = session.client("sts")
    ident = sts.get_caller_identity()
    print(f"Account: {ident['Account']}")
    print(f"Arn:     {ident['Arn']}")
except Exception as e:
    print(f"Auth failed: {e}")
    sys.exit(1)

try:
    ddb = session.client("dynamodb")
    tables = ddb.list_tables()["TableNames"]
    iot_tables = [t for t in tables if "IotReading" in t]
    print(f"IotReading tables found: {iot_tables}")
except Exception as e:
    print(f"DynamoDB list failed: {e}")
    sys.exit(1)
