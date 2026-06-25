"use client";

import React from "react";
import { Radio, Thermometer, Droplets } from "lucide-react";
import { SubmeterUI } from "@/lib/utils/dataMapper";

interface AmbientConditions {
  temp: number | null;
  humidity: number | null;
  updatedAt: string | null;
}

interface SubmetersPanelProps {
  submeters: SubmeterUI[];
  ambient?: AmbientConditions;
  color?: string;
}

const SubmetersPanel = ({
  submeters,
  ambient,
  color = "#2563eb",
}: SubmetersPanelProps) => {
  const hasAmbient = ambient && (ambient.temp !== null || ambient.humidity !== null);

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-2">
          <Radio size={20} style={{ color: color }} />
          <h3 className="text-lg font-semibold text-gray-900">
            Live Status
          </h3>
        </div>
        <span className="px-2 py-1 bg-green-100 text-green-700 text-xs font-medium rounded-full uppercase">
          Live
        </span>
      </div>

      {hasAmbient && (
        <div className="mb-5 p-3 rounded-lg bg-gradient-to-r from-blue-50 to-teal-50 border border-blue-100">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-gray-500 uppercase tracking-wide">
              Ambient Conditions
            </span>
            {ambient.updatedAt && (
              <span className="text-[10px] text-gray-400">
                {ambient.updatedAt}
              </span>
            )}
          </div>
          <div className="flex items-center gap-4">
            {ambient.temp !== null && (
              <div className="flex items-center gap-1.5">
                <Thermometer size={14} className="text-orange-500" />
                <span className="text-sm font-semibold text-gray-900">
                  {ambient.temp.toFixed(1)}°C
                </span>
              </div>
            )}
            {ambient.humidity !== null && (
              <div className="flex items-center gap-1.5">
                <Droplets size={14} className="text-blue-500" />
                <span className="text-sm font-semibold text-gray-900">
                  {ambient.humidity.toFixed(1)}%
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="space-y-3">
        {submeters.map((submeter) => (
          <div
            key={submeter.id}
            className={`p-4 rounded-lg border-2 transition-all ${
              submeter.status === "live"
                ? "border-green-200 bg-green-50/30"
                : "border-gray-200 bg-gray-50"
            }`}
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div
                  className={`w-2 h-2 rounded-full ${
                    submeter.status === "live" ? "bg-green-500" : "bg-gray-400"
                  }`}
                />
                <span className="font-medium text-gray-900">
                  {submeter.name}
                </span>
              </div>
              <span className="text-xs text-gray-500">
                {submeter.lastUpdate}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-xs text-gray-500 uppercase mb-1">
                  Voltage
                </div>
                <div className="text-sm font-semibold text-gray-900">
                  {submeter.supply}
                </div>
              </div>
              <div>
                <div className="text-xs text-gray-500 uppercase mb-1">
                  Power
                </div>
                <div className="text-sm font-semibold text-gray-900">
                  {submeter.power}
                </div>
              </div>
            </div>
          </div>
        ))}

        {submeters.length === 0 && (
          <div className="text-center py-4 text-gray-500 text-sm">
            No active meters found.
          </div>
        )}
      </div>
    </div>
  );
};

export default SubmetersPanel;
