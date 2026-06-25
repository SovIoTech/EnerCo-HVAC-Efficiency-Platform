#!/bin/bash

# Configuration
FUNCTION_NAME="amplify-enercoiotsaas-big-iothandlerlambda7F496783-4UOkRzlLtx9E" # Check your actual function name in AWS Console
PROFILE="enerco-dev"

echo "Starting Live Data Stream for M1 Industries & Grey Oaks..."
echo "Press [CTRL+C] to stop."

while true; do
  # --- M1 INDUSTRIES (Industrial Load) ---
  # Heavy load, efficient EER (~10-12)
  aws lambda invoke --function-name $FUNCTION_NAME \
    --payload '{"device_id": "M1-CHILLER-A", "tenant_id": "client_m1_ind", "metrics": {"Power_Total": 125.5, "TempC_SHT": 7.2, "Hum_SHT": 45.0}}' \
    --cli-binary-format raw-in-base64-out --profile $PROFILE /dev/null &

  aws lambda invoke --function-name $FUNCTION_NAME \
    --payload '{"device_id": "M1-CHILLER-B", "tenant_id": "client_m1_ind", "metrics": {"Power_Total": 68.2, "TempC_SHT": 8.5, "Hum_SHT": 50.1}}' \
    --cli-binary-format raw-in-base64-out --profile $PROFILE /dev/null &

  # --- GREY OAKS (Commercial Load) ---
  # Lighter load, varying usage
  aws lambda invoke --function-name $FUNCTION_NAME \
    --payload '{"device_id": "GO-CLUB-01", "tenant_id": "client_grey_oaks", "metrics": {"Power_Total": 22.1, "TempC_SHT": 21.0, "Hum_SHT": 55.0}}' \
    --cli-binary-format raw-in-base64-out --profile $PROFILE /dev/null &

  aws lambda invoke --function-name $FUNCTION_NAME \
    --payload '{"device_id": "GO-GYM-02", "tenant_id": "client_grey_oaks", "metrics": {"Power_Total": 14.8, "TempC_SHT": 20.5, "Hum_SHT": 60.2}}' \
    --cli-binary-format raw-in-base64-out --profile $PROFILE /dev/null &

  echo "$(date): Batched data sent to 4 devices."
  sleep 5 # Wait 5 seconds before next reading
done