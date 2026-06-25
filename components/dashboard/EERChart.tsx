"use client";

import React, { useState } from "react";
import {
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { Activity } from "lucide-react";

interface EERChartProps {
  data: any[];
  currentEER?: number;
  comparisonMode?: boolean;
  color?: string;
}

const EERChart = ({
  data,
  currentEER = 0,
  comparisonMode = false,
  color = "#2563eb",
}: EERChartProps) => {
  const [showSecondary, setShowSecondary] = useState(true);

  const getStatusColor = (val: number) => {
    if (!val) return "text-gray-600 bg-gray-50 border-gray-200";
    if (val >= 11) return "text-green-600 bg-green-50 border-green-200";
    if (val >= 9) return "text-yellow-600 bg-yellow-50 border-yellow-200";
    return "text-red-600 bg-red-50 border-red-200";
  };

  const primaryName = comparisonMode ? "Engineer CSV" : "Live EER";
  const secondaryName = comparisonMode ? "App Calc (Verified)" : "60m Avg";
  const checkboxLabel = comparisonMode
    ? "Show App Calculation"
    : "Show 60-min Rolling Avg";

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 sm:p-6">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-6">
        <div>
          <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
            {}
            <Activity style={{ color: color }} size={20} />
            {comparisonMode ? "Data Verification" : "System Efficiency (EER)"}
          </h3>
          <p className="text-sm text-gray-500 mt-1">
            {comparisonMode
              ? "Comparing CSV vs. App Logic"
              : "Real-time psychrometric tracking"}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 w-full lg:w-auto">
          <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer select-none bg-gray-50 px-3 py-2 rounded-lg border border-gray-200 hover:bg-gray-100 transition-colors w-full sm:w-auto justify-center">
            <input
              type="checkbox"
              checked={showSecondary}
              onChange={(e) => setShowSecondary(e.target.checked)}

              style={{ accentColor: color }}
              className="rounded h-4 w-4"
            />
            {checkboxLabel}
          </label>

          <div
            className={`px-4 py-2 rounded-lg border flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-start ${getStatusColor(
              currentEER,
            )}`}
          >
            <div>
              <div className="text-[10px] uppercase font-bold tracking-wider opacity-80">
                {comparisonMode ? "Last Value" : "Current"}
              </div>
              <div className="text-xl font-bold leading-none mt-1">
                {currentEER?.toFixed(1) || "--"}
              </div>
            </div>
            <div className="h-8 w-px bg-current opacity-20 mx-2"></div>
            <div className="text-sm font-medium whitespace-nowrap">
              {currentEER >= 11
                ? "Excellent"
                : currentEER >= 9
                  ? "Normal"
                  : "Low Eff."}
            </div>
          </div>
        </div>
      </div>

      <div className="h-[300px] w-full relative">
        {(() => {
          const hasEer = Array.isArray(data)
            && data.some((d: any) => d?.eer !== null && d?.eer !== undefined && d.eer > 0);
          if (!hasEer) {
            return (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                <div className="text-center text-sm text-gray-500 bg-white/80 px-4 py-3 rounded-lg border border-gray-200">
                  <div className="font-medium text-gray-700 mb-1">No EER readings in this window</div>
                  <div>Waiting on flow meter calibration — once BMS flow data is live, EER will backfill automatically.</div>
                </div>
              </div>
            );
          }
          return null;
        })()}
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="#f0f0f0"
              vertical={false}
            />
            <XAxis
              dataKey="time"
              stroke="#9ca3af"
              tick={{ fontSize: 11 }}
              tickLine={false}
              minTickGap={30}
            />
            <YAxis
              yAxisId="left"
              stroke="#9ca3af"
              tick={{ fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              domain={[0, 20]}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "white",
                border: "1px solid #e5e7eb",
                borderRadius: "8px",
                fontSize: "12px",
                boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.1)",
              }}
            />
            <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "10px" }} />

            {}
            <Line
              yAxisId="left"
              name={primaryName}
              type="monotone"
              dataKey="eer"
              stroke={color}
              strokeOpacity={0.6}
              strokeWidth={comparisonMode ? 4 : 2}
              dot={false}
              activeDot={{ r: 4 }}
              connectNulls
            />

            {showSecondary && (

              <Line
                yAxisId="left"
                name={secondaryName}
                type="monotone"
                dataKey="eerAvg"
                stroke={color}
                strokeWidth={2}
                strokeDasharray={comparisonMode ? "5 5" : ""}
                dot={false}
              />
            )}

            <Line
              yAxisId="left"
              name="Target (10.0)"
              type="linear"
              dataKey={() => 10}
              stroke="#16a34a"
              strokeDasharray="4 4"
              strokeWidth={1}
              dot={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default EERChart;
