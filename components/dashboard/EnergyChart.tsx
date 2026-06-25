"use client";

import React, { useMemo } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";

interface EnergyChartProps {
  data: any[];
  color?: string;
}

const DEVICE_COLORS = [
  "#2563eb", "#dc2626", "#16a34a", "#d97706", "#7c3aed",
  "#0891b2", "#be185d", "#65a30d",
];

const EnergyChart = ({ data, color = "#2563eb" }: EnergyChartProps) => {

  const { chartData, deviceIds } = useMemo(() => {

    const powerData = data.filter((d) => d.actual > 0);

    const devices = new Set<string>();
    powerData.forEach((d) => devices.add(d.deviceId));
    const deviceIds = Array.from(devices);

    if (deviceIds.length <= 1) {
      return { chartData: powerData, deviceIds };
    }

    const bucketMs = 60_000;
    const byBucket = new Map<number, any>();
    for (const d of powerData) {
      const bucket = Math.round(d.timestampRaw / bucketMs) * bucketMs;
      if (!byBucket.has(bucket)) {
        byBucket.set(bucket, { time: d.time, timestampRaw: bucket });
      }
      const row = byBucket.get(bucket)!;
      row[d.deviceId] = d.actual;
    }

    const chartData = Array.from(byBucket.values()).sort(
      (a, b) => a.timestampRaw - b.timestampRaw,
    );

    return { chartData, deviceIds };
  }, [data]);

  if (data.length === 0) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-1">
          Power Consumption (kW)
        </h3>
        <p className="text-sm text-gray-500">No power data available yet</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
      <div className="mb-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-1">
          Power Consumption (kW)
        </h3>
        <p className="text-sm text-gray-500">Live metered power draw</p>
      </div>

      <ResponsiveContainer width="100%" height={300}>
        <LineChart
          data={chartData}
          margin={{ top: 10, right: 30, left: 0, bottom: 0 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
          <XAxis
            dataKey="time"
            stroke="#9ca3af"
            tick={{ fontSize: 12 }}
            tickLine={false}
            minTickGap={30}
          />
          <YAxis
            stroke="#9ca3af"
            tick={{ fontSize: 12 }}
            tickLine={false}
            axisLine={false}
            unit=" kW"
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "white",
              border: "1px solid #e5e7eb",
              borderRadius: "8px",
              fontSize: "12px",
            }}
            formatter={(value: any, name: string) => [
              `${Number(value).toFixed(2)} kW`,
              name,
            ]}
          />
          {deviceIds.length <= 1 ? (
            <Line
              type="monotone"
              dataKey="actual"
              name="Power (kW)"
              stroke={color}
              strokeWidth={2}
              dot={false}
              connectNulls
            />
          ) : (
            deviceIds.map((id, i) => (
              <Line
                key={id}
                type="monotone"
                dataKey={id}
                name={id.replace("m1-meter-", "Meter ")}
                stroke={DEVICE_COLORS[i % DEVICE_COLORS.length]}
                strokeWidth={2}
                dot={false}
                connectNulls
              />
            ))
          )}
          {deviceIds.length > 1 && <Legend />}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

export default EnergyChart;
