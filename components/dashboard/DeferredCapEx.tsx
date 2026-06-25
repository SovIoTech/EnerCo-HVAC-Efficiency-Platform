"use client";

import React from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { PiggyBank, TrendingUp, DollarSign } from "lucide-react";
import { formatCurrency } from "@/lib/utils/formatters";

interface DeferredCapExProps {
  data: any[];
  totals: { deferred: number; pv: number };
  color?: string;
}

const DeferredCapEx = ({
  data,
  totals,
  color = "#2563eb",
}: DeferredCapExProps) => {
  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
            {}
            <PiggyBank style={{ color: color }} size={20} />
            Deferred Capital Expense (CapEx)
          </h3>
          <p className="text-sm text-gray-500">
            Standardized value from equipment lifespan extension
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
        {}
        <div
          className="p-4 rounded-lg border"
          style={{
            backgroundColor: `${color}15`,
            borderColor: `${color}30`,
          }}
        >
          <div
            className="flex items-center gap-2 font-medium mb-1"
            style={{ color: color }}
          >
            <DollarSign size={16} />
            Total Deferred
          </div>
          <div className="text-2xl font-bold text-gray-900">
            {formatCurrency(totals?.deferred || 0)}
          </div>
          <div className="text-xs mt-1 opacity-80" style={{ color: color }}>
            Over 12-year schedule
          </div>
        </div>

        {}
        <div className="p-4 bg-green-50 rounded-lg border border-green-100">
          <div className="flex items-center gap-2 text-green-800 font-medium mb-1">
            <TrendingUp size={16} />
            Present Value (PV)
          </div>
          <div className="text-2xl font-bold text-green-900">
            {formatCurrency(totals?.pv || 0)}
          </div>
          <div className="text-xs text-green-600 mt-1">
            Discounted cash flow
          </div>
        </div>

        <div className="p-4 bg-gray-50 rounded-lg border border-gray-100 flex flex-col justify-center">
          <p className="text-sm text-gray-600 leading-snug">
            <span className="font-semibold text-gray-900">How this works:</span>{" "}
            Optimized cycling reduces wear on compressors, extending asset life
            by ~3 years.
          </p>
        </div>
      </div>

      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={data}
            margin={{ top: 10, right: 30, left: 0, bottom: 0 }}
          >
            <defs>
              {}
              <linearGradient id="colorPv" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={color} stopOpacity={0.1} />
                <stop offset="95%" stopColor={color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="#f0f0f0"
              vertical={false}
            />
            <XAxis
              dataKey="year"
              stroke="#9ca3af"
              tick={{ fontSize: 12 }}
              tickLine={false}
              tickFormatter={(value) => `Yr ${value}`}
            />
            <YAxis
              stroke="#9ca3af"
              tick={{ fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(value) => `$${value / 1000}k`}
            />
            <Tooltip
              formatter={(value: any) => formatCurrency(Number(value) || 0)}
              contentStyle={{
                backgroundColor: "white",
                border: "1px solid #e5e7eb",
                borderRadius: "8px",
              }}
            />
            <Area
              type="monotone"
              dataKey="deferredCapEx"
              name="Nominal Value"
              stroke="#94a3b8"
              strokeDasharray="5 5"
              fill="transparent"
              strokeWidth={2}
            />
            <Area
              type="monotone"
              dataKey="presentValue"
              name="Present Value"
              stroke={color}
              fill="url(#colorPv)"
              strokeWidth={2}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default DeferredCapEx;
