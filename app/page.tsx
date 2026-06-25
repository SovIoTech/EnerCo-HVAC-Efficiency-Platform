"use client";

import React, {
  useEffect,
  useState,
  useMemo,
  useCallback,
  useRef,
  lazy,
  Suspense,
} from "react";
import { LayoutDashboard, Thermometer } from "lucide-react";
import { fetchUserAttributes, fetchAuthSession } from "aws-amplify/auth";
import { generateClient } from "aws-amplify/data";
import type { Schema } from "@/amplify/data/resource";

import { formatNumber } from "@/lib/utils/formatters";
import type { SubmeterUI } from "@/lib/utils/dataMapper";

import Header from "@/components/layout/Header";
import MetricCard from "@/components/dashboard/MetricCard";
import SubmetersPanel from "@/components/dashboard/SubmetersPanel";
import TimeRangeSelector from "@/components/common/TimeRangeSelector";
import ErrorBoundary from "@/components/common/ErrorBoundary";

const EERChart = lazy(() => import("@/components/dashboard/EERChart"));
const EnergyChart = lazy(() => import("@/components/dashboard/EnergyChart"));
const TemperatureChart = lazy(
  () => import("@/components/dashboard/TemperatureChart"),
);
const HumidityChart = lazy(
  () => import("@/components/dashboard/HumidityChart"),
);

let _client: ReturnType<typeof generateClient<Schema>> | null = null;
function getClient() {
  if (!_client) _client = generateClient<Schema>({ authMode: "userPool" });
  return _client;
}

function downsample<T>(arr: T[], maxPoints: number): T[] {
  if (arr.length <= maxPoints) return arr;
  const step = arr.length / maxPoints;
  const result: T[] = [];
  for (let i = 0; i < maxPoints; i++) {
    result.push(arr[Math.floor(i * step)]);
  }

  if (result[result.length - 1] !== arr[arr.length - 1]) {
    result.push(arr[arr.length - 1]);
  }
  return result;
}

const MetricSkeleton = () => (
  <div className="animate-shimmer rounded-xl border border-gray-200 shadow-sm h-[140px] p-6 relative overflow-hidden">
    <div className="h-4 w-24 bg-gray-300/50 rounded mb-4"></div>
    <div className="h-8 w-32 bg-gray-300/50 rounded"></div>
  </div>
);

const ChartSkeleton = () => (
  <div className="animate-shimmer rounded-xl border border-gray-200 shadow-sm h-[400px] p-6 relative overflow-hidden">
    <div className="h-6 w-48 bg-gray-300/50 rounded mb-8"></div>
    <div className="h-full w-full bg-gray-200/50 rounded-lg"></div>
  </div>
);

interface SafeBranding {
  name: string;
  logoUrl: string;
  primaryColor: string;
  secondaryColor: string;
}

interface DeviceConfig {
  deviceId: string;
  name?: string | null;
  capacityTons?: number | null;
  baselineKw?: number | null;
}

interface RealTimeMetrics {
  totalEnergyKwh: number;
  averageEer: number;
  averagePowerKw: number;
  readingCount: number;
  latestTotalKwh: number | null;
  averagePowerFactor: number | null;
  latestFrequency: number | null;
}

interface AmbientConditions {
  temp: number | null;
  humidity: number | null;
  updatedAt: string | null;
}

const DEFAULT_BRANDING: SafeBranding = {
  name: "Ener.co HVAC",
  logoUrl: "",
  primaryColor: "#0f766e",
  secondaryColor: "#d4a373",
};

const LOADING_BRANDING: SafeBranding = {
  name: "Loading Client...",
  logoUrl: "",
  primaryColor: "#94a3b8",
  secondaryColor: "#e2e8f0",
};

const INITIAL_METRICS: RealTimeMetrics = {
  totalEnergyKwh: 0,
  averageEer: 0,
  averagePowerKw: 0,
  readingCount: 0,
  latestTotalKwh: null,
  averagePowerFactor: null,
  latestFrequency: null,
};

export default function DashboardPage() {
  const [isLoading, setIsLoading] = useState(true);
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("performance");

  const [branding, setBranding] = useState<SafeBranding>(LOADING_BRANDING);
  const [devices, setDevices] = useState<DeviceConfig[]>([]);

  const [energyData, setEnergyData] = useState<any[]>([]);
  const [temperatureData, setTemperatureData] = useState<any[]>([]);
  const [humidityData, setHumidityData] = useState<any[]>([]);
  const [eerData, setEerData] = useState<any[]>([]);
  const [submeters, setSubmeters] = useState<SubmeterUI[]>([]);
  const [metrics, setMetrics] = useState<RealTimeMetrics>(INITIAL_METRICS);
  const [ambient, setAmbient] = useState<AmbientConditions>({ temp: null, humidity: null, updatedAt: null });

  const [timeRange, setTimeRange] = useState("1d");
  const [isFetching, setIsFetching] = useState(false);
  const lastFetchRef = useRef<number>(0);

  const cacheRef = useRef<Map<string, { readings: any[]; fetchedAt: number }>>(new Map());

  const fetchAbortRef = useRef<AbortController | null>(null);

  const timeRangeSeconds = useMemo(() => {
    switch (timeRange) {
      case "1d": return 86400;
      case "7d": return 7 * 86400;
      case "30d": return 30 * 86400;
      default: return 86400;
    }
  }, [timeRange]);

  const processDataPoints = useCallback(
    (items: any[]) => {
      if (items.length === 0) return;

      const isEnvDeviceId = (id?: string) =>
        !!id && /-(env|supply|return)-sensor$/.test(id);
      const envItems = items.filter((i) => isEnvDeviceId(i.deviceId));
      const meterItems = items.filter((i) => !isEnvDeviceId(i.deviceId));

      if (envItems.length > 0) {
        const latestEnv = envItems.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))[0];
        const ts = new Date(latestEnv.timestamp * (latestEnv.timestamp < 10000000000 ? 1000 : 1));
        setAmbient({
          temp: latestEnv.ambientTemp ?? latestEnv.supplyTemp ?? null,
          humidity: latestEnv.ambientHumidity ?? latestEnv.humidity ?? null,
          updatedAt: ts.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        });
      }

      if (meterItems.length === 0) return;

      const sortedItems = [...meterItems].sort(
        (a, b) => (a.timestamp || 0) - (b.timestamp || 0),
      );

      let powerSum = 0;
      let powerCount = 0;
      let eerSum = 0;
      let eerCount = 0;
      let pfSum = 0;
      let pfCount = 0;
      let latestTotalKwh: number | null = null;
      let latestFrequency: number | null = null;

      const windowSize = 12;
      const eerWindow: number[] = [];

      const mappedData = sortedItems.map((item) => {
        const actual = item.powerKw ?? null;
        if (actual !== null && actual > 0) {
          powerSum += actual;
          powerCount++;
        }

        const itemEer = item.eer ?? null;
        if (itemEer !== null && itemEer > 0) {
          eerSum += itemEer;
          eerCount++;
        }

        if (item.totalKwh != null && item.totalKwh > 0) latestTotalKwh = item.totalKwh;
        if (item.frequency != null && item.frequency > 0) latestFrequency = item.frequency;
        const itemPf = item.powerFactor ?? null;
        if (itemPf !== null && itemPf > 0) { pfSum += itemPf; pfCount++; }

        if (itemEer !== null && itemEer > 0) {
          eerWindow.push(itemEer);
          if (eerWindow.length > windowSize) eerWindow.shift();
        }
        const eerAvg =
          eerWindow.length > 0
            ? eerWindow.reduce((a, b) => a + b, 0) / eerWindow.length
            : 0;

        const ts = new Date(
          item.timestamp * (item.timestamp < 10000000000 ? 1000 : 1),
        );

        let timeLabel: string;
        if (timeRange === "1d") {
          timeLabel = ts.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        } else if (timeRange === "7d") {
          timeLabel = ts.toLocaleDateString([], { month: "short", day: "numeric" }) +
            " " + ts.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        } else {
          timeLabel = ts.toLocaleDateString([], { month: "short", day: "numeric" });
        }

        return {
          time: timeLabel,
          timestampRaw: ts.getTime(),

          eer: itemEer,
          eerAvg: eerWindow.length > 0 ? Math.round(eerAvg * 100) / 100 : null,
          tons: item.tons ?? null,
          actual: actual,
          supplyTemp: item.supplyTemp ?? null,
          humidity: item.humidity ?? null,
          deviceId: item.deviceId,
          supplyVoltage: item.supplyVoltage ?? null,
        };
      });

      const eerOnly = mappedData.filter(
        (d: any) => d.eer !== null && d.eer !== undefined && d.eer > 0,
      );

      const smoothWindow = 3;
      const smoothedEerSeries = eerOnly.map((d: any, k: number) => {
        const lo = Math.max(0, k - smoothWindow);
        const hi = Math.min(eerOnly.length - 1, k + smoothWindow);
        let sum = 0;
        let count = 0;
        for (let j = lo; j <= hi; j++) {
          sum += eerOnly[j].eer as number;
          count++;
        }
        return { ...d, eer: Math.round((sum / count) * 100) / 100 };
      });

      const denseRollingWindow = 4;
      const denseRolling: number[] = [];
      const finalEerSeries = smoothedEerSeries.map((d: any) => {
        denseRolling.push(d.eer);
        if (denseRolling.length > denseRollingWindow) denseRolling.shift();
        const avg = denseRolling.reduce((a, b) => a + b, 0) / denseRolling.length;
        return { ...d, eerAvg: Math.round(avg * 100) / 100 };
      });

      setEerData(finalEerSeries);
      setEnergyData(mappedData);

      const sortedEnv = [...envItems].sort(
        (a, b) => (a.timestamp || 0) - (b.timestamp || 0),
      );
      const envMapped = sortedEnv.map((item) => {
        const ts = new Date(
          item.timestamp * (item.timestamp < 10000000000 ? 1000 : 1),
        );
        let timeLabel: string;
        if (timeRange === "1d") {
          timeLabel = ts.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        } else if (timeRange === "7d") {
          timeLabel = ts.toLocaleDateString([], { month: "short", day: "numeric" }) +
            " " + ts.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        } else {
          timeLabel = ts.toLocaleDateString([], { month: "short", day: "numeric" });
        }

        const isSupply = item.deviceId?.includes("supply-sensor");
        const supplyChartTemp = isSupply
          ? (item.supplyTemp ?? null)
          : null;
        return {
          time: timeLabel,
          ambientTemp: supplyChartTemp,
          ambientHumidity: item.ambientHumidity ?? item.humidity ?? null,
        };
      });

      const tempPoints = envMapped.filter((d) => d.ambientTemp !== null);
      const smoothedTemp = tempPoints.map((d, i) => {
        const w = 2;
        const slice = tempPoints.slice(Math.max(0, i - w), i + w + 1);
        const sum = slice.reduce((s, x) => s + (x.ambientTemp as number), 0);
        return { time: d.time, actual: Math.round((sum / slice.length) * 100) / 100 };
      });
      setTemperatureData(smoothedTemp);
      setHumidityData(
        envMapped
          .filter((d) => d.ambientHumidity !== null)
          .map((d) => ({
            time: d.time,
            actual: d.ambientHumidity,
          })),
      );

      const avgEer = eerCount > 0 ? eerSum / eerCount : 0;
      const avgPower = powerCount > 0 ? powerSum / powerCount : 0;

      const totalHours = timeRangeSeconds / 3600;
      const totalEnergyKwh = avgPower * totalHours;

      setMetrics({
        totalEnergyKwh: Math.round(totalEnergyKwh * 10) / 10,
        averageEer: Math.round(avgEer * 10) / 10,
        averagePowerKw: Math.round(avgPower * 10) / 10,
        readingCount: powerCount,
        latestTotalKwh: latestTotalKwh !== null ? Math.round(latestTotalKwh * 10) / 10 : null,
        averagePowerFactor: pfCount > 0 ? Math.round((pfSum / pfCount) * 10) / 10 : null,
        latestFrequency: latestFrequency !== null ? Math.round(latestFrequency * 100) / 100 : null,
      });

      const mergedByDevice = new Map<string, {
        actual: number;
        supplyVoltage: number | null;
        supplyTemp: number | null;
        humidity: number | null;
      }>();
      for (const d of mappedData) {
        const prev = mergedByDevice.get(d.deviceId) ?? {
          actual: 0, supplyVoltage: null, supplyTemp: null, humidity: null,
        };
        if (d.actual > 0) prev.actual = d.actual;
        if (d.supplyVoltage !== null) prev.supplyVoltage = d.supplyVoltage;
        if (d.supplyTemp !== null) prev.supplyTemp = d.supplyTemp;
        if (d.humidity !== null) prev.humidity = d.humidity;
        mergedByDevice.set(d.deviceId, prev);
      }

      setSubmeters((prev) => {
        const map = new Map(prev.map((p) => [p.id, p]));
        mergedByDevice.forEach((latest, deviceId) => {

          if (
            deviceId.includes("env-sensor") ||
            deviceId.includes("supply-sensor") ||
            deviceId.includes("return-sensor") ||
            deviceId.includes("-eer")
          ) return;
          map.set(deviceId, {
            id: deviceId,
            name:
              devices.find((d) => d.deviceId === deviceId)?.name || deviceId,
            status: "live",
            supply: latest.supplyVoltage !== null ? `${latest.supplyVoltage.toFixed(1)}V` : "--",
            power: latest.actual > 0 ? `${latest.actual.toFixed(2)} kW` : "--",
            lastUpdate: "Just now",
          });
        });
        return Array.from(map.values());
      });
    },
    [devices, timeRange, timeRangeSeconds],
  );

  useEffect(() => {
    async function initData() {
      try {
        const [attributes] = await Promise.all([
          fetchUserAttributes(),
          fetchAuthSession(),
        ]);
        const userTenant = attributes["custom:tenant_id"];

        if (!userTenant) {
          setTenantId("default_tenant");
          setBranding(DEFAULT_BRANDING);
          setIsLoading(false);
          return;
        }

        setTenantId(userTenant);

        const c = getClient();
        const [brandingResult, devicesResult] = await Promise.all([
          c.models.Tenant.list({
            filter: { tenantId: { eq: userTenant } },
          }),
          c.models.Device.list({
            filter: { tenantId: { eq: userTenant } },
          }),
        ]);

        if (brandingResult.data.length > 0) {
          const t = brandingResult.data[0];
          const isValidHex = (hex?: string | null) => hex?.startsWith("#");

          setBranding({
            name: t.name || DEFAULT_BRANDING.name,
            logoUrl: t.logoUrl || "",
            primaryColor: isValidHex(t.primaryColor)
              ? (t.primaryColor as string)
              : DEFAULT_BRANDING.primaryColor,
            secondaryColor: isValidHex(t.secondaryColor)
              ? (t.secondaryColor as string)
              : DEFAULT_BRANDING.secondaryColor,
          });

        } else {
          setBranding(DEFAULT_BRANDING);
        }

        if (devicesResult.data.length > 0) {
          setDevices(devicesResult.data);
          setSubmeters(
            devicesResult.data.map((d) => ({
              id: d.deviceId,
              name: d.name || d.deviceId,
              status: "offline" as const,
              supply: "--",
              power: "--",
              lastUpdate: "Waiting for stream...",
            })),
          );
        }
      } catch (error) {
        console.error("Init Error:", error);
        setBranding(DEFAULT_BRANDING);
      } finally {
        setIsLoading(false);
      }
    }
    initData();
  }, []);

  useEffect(() => {
    if (!tenantId || devices.length === 0) return;

    const c = getClient();

    const fetchHistory = async () => {

      fetchAbortRef.current?.abort();
      const controller = new AbortController();
      fetchAbortRef.current = controller;
      const signal = controller.signal;

      try {
        setIsFetching(true);
        const cutoff = Math.floor(Date.now() / 1000) - timeRangeSeconds;

        const cached = cacheRef.current.get(timeRange);
        const maxPoints = timeRange === "1d" ? 500 : timeRange === "7d" ? 500 : 600;
        if (cached && Date.now() - cached.fetchedAt < 60_000) {
          processDataPoints(downsample([...cached.readings], maxPoints));
          setIsFetching(false);
          return;
        }

        const useBuckets = true;

        const allReadings: any[] = [];
        let token: string | undefined;
        do {
          if (signal.aborted) return;
          let pageData: any[];
          let nextToken: string | undefined;
          if (useBuckets) {
            const result: any = await (c.models as any).IotReadingBucket
              .bucketsByTenant(
                { tenantId, bucketStart: { gt: cutoff } },
                { limit: 1000, nextToken: token, sortDirection: "DESC" },
              );

            pageData = (result.data || []).map((b: any) => ({
              tenantId: b.tenantId,
              deviceId: b.deviceId,
              timestamp: b.bucketStart,
              powerKw: b.avgPowerKw,
              supplyTemp: b.avgSupplyTemp,
              returnTemp: b.avgReturnTemp,
              flowRate: b.avgFlowRate,
              eer: b.avgEer,
              tons: b.avgTons,
              powerFactor: b.avgPowerFactor,
              frequency: b.avgFrequency,
              totalKwh: b.latestTotalKwh,
              supplyVoltage: null,
              supplyHumidity: null,
              returnHumidity: null,
              ambientTemp: null,
              ambientHumidity: null,
              humidity: null,
              currentAmps: null,
              cfm: null,
            }));
            nextToken = result.nextToken ?? undefined;
          } else {
            const result: any = await c.models.IotReading.readingsByTenant(
              { tenantId, timestamp: { gt: cutoff } },
              {
                limit: 1000,
                nextToken: token,

                sortDirection: "DESC",
              },
            );
            pageData = result.data || [];
            nextToken = result.nextToken ?? undefined;
          }
          allReadings.push(...pageData);
          token = nextToken;
        } while (token);

        if (signal.aborted) return;

        if (signal.aborted) return;
        try {
          const envCutoff = Math.floor(Date.now() / 1000) - 24 * 3600;
          const envBuf: any[] = [];
          let envToken: string | undefined;
          let envPages = 0;
          do {
            const envRes: any = await c.models.IotReading.readingsByTenant(
              { tenantId, timestamp: { gt: envCutoff } },
              {
                limit: 1000,
                nextToken: envToken,
                sortDirection: "DESC",
              },
            );
            const envOnly = (envRes.data || []).filter((r: any) =>
              r?.deviceId && /-(env|supply|return)-sensor$/.test(r.deviceId),
            );
            envBuf.push(...envOnly);
            envToken = envRes.nextToken ?? undefined;
            envPages++;
            if (signal.aborted) return;
          } while (envToken && envPages < 5);
          allReadings.push(...envBuf);
        } catch (e) {
          if (!signal.aborted) console.warn("Env fetch failed:", e);
        }

        const sorted = [...allReadings].sort((a, b) => a.timestamp - b.timestamp);
        processDataPoints(downsample(sorted, maxPoints));

        cacheRef.current.set(timeRange, { readings: allReadings, fetchedAt: Date.now() });
        lastFetchRef.current = Date.now();

        if (signal.aborted) return;
        try {
          const liveCutoff = Math.floor(Date.now() / 1000) - 3600;
          const live: any = await c.models.IotReading.readingsByTenant(
            { tenantId, timestamp: { gt: liveCutoff } },
            { limit: 1000, sortDirection: "DESC" },
          );
          if (!signal.aborted && Array.isArray(live.data) && live.data.length > 0) {
            const merged = new Map<string, {
              actual: number;
              supplyVoltage: number | null;
              ts: number;
            }>();
            for (const it of live.data) {
              if (!it?.deviceId) continue;
              if (it.deviceId.includes("env-sensor")) continue;
              if (it.deviceId.includes("supply-sensor")) continue;
              if (it.deviceId.includes("return-sensor")) continue;
              if (it.deviceId.includes("-eer")) continue;
              const prev = merged.get(it.deviceId) ?? {
                actual: 0, supplyVoltage: null, ts: 0,
              };
              if (it.powerKw != null && it.powerKw > 0) prev.actual = it.powerKw;
              if (it.supplyVoltage != null) prev.supplyVoltage = it.supplyVoltage;
              if ((it.timestamp ?? 0) > prev.ts) prev.ts = it.timestamp ?? 0;
              merged.set(it.deviceId, prev);
            }
            setSubmeters((prevList) => {
              const map = new Map(prevList.map((p) => [p.id, p]));
              merged.forEach((latest, deviceId) => {
                map.set(deviceId, {
                  id: deviceId,
                  name: devices.find((d) => d.deviceId === deviceId)?.name || deviceId,
                  status: "live",
                  supply: latest.supplyVoltage !== null
                    ? `${latest.supplyVoltage.toFixed(1)}V`
                    : (map.get(deviceId)?.supply ?? "--"),
                  power: latest.actual > 0
                    ? `${latest.actual.toFixed(2)} kW`
                    : (map.get(deviceId)?.power ?? "--"),
                  lastUpdate: "Just now",
                });
              });
              return Array.from(map.values());
            });
          }
        } catch (e) {
          if (!signal.aborted) console.warn("Live submeter fetch failed:", e);
        }
      } catch (e) {
        if (!signal.aborted) console.error("Error fetching history:", e);
      } finally {
        if (fetchAbortRef.current === controller) setIsFetching(false);
      }
    };

    fetchHistory();

    let sub: { unsubscribe: () => void } | undefined;
    try {
      sub = c.models.IotReading.onCreate().subscribe({
        next: () => {
          if (Date.now() - lastFetchRef.current > 10000) {
            fetchHistory();
          }
        },
        error: (err: any) => console.warn("Subscription unavailable:", err),
      });
    } catch {

    }

    return () => {

      fetchAbortRef.current?.abort();
      sub?.unsubscribe();
    };
  }, [tenantId, devices, timeRange, timeRangeSeconds, processDataPoints]);

  return (
    <ErrorBoundary>
      <div
        className="min-h-screen bg-gray-50 pb-12 text-gray-900"
        style={
          {
            "--primary": branding.primaryColor,
            "--secondary": branding.secondaryColor,
          } as React.CSSProperties
        }
      >
        <Header branding={branding} />

        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="mb-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h1
                className="text-2xl font-bold transition-colors duration-500"
                style={{ color: branding.primaryColor }}
              >
                {branding.name} Performance Monitoring
              </h1>
              <div className="flex items-center gap-2 mt-1">
                <span className="relative flex h-3 w-3">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 bg-green-400"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-green-500"></span>
                </span>
                <p className="text-sm text-gray-500">
                  {isLoading
                    ? "Connecting to Live Stream..."
                    : `Live Stream: ${tenantId || "Active"}`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 items-center">
              {isFetching && (
                <span className="inline-flex items-center gap-2 text-sm text-gray-500">
                  <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25"></circle>
                    <path fill="currentColor" className="opacity-75" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"></path>
                  </svg>
                  Loading…
                </span>
              )}
              <TimeRangeSelector
                activeRange={timeRange}
                onRangeChange={setTimeRange}
                disabled={isFetching}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            {isLoading ? (
              <>
                <MetricSkeleton />
                <MetricSkeleton />
                <MetricSkeleton />
                <MetricSkeleton />
              </>
            ) : (
              <>
                <MetricCard
                  title="Avg Power Draw"
                  value={metrics.averagePowerKw > 0 ? `${metrics.averagePowerKw.toFixed(1)}` : "--"}
                  unit="kW"
                  type="energy"
                  color={branding.primaryColor}
                />
                <MetricCard
                  title="Meter Total Energy"
                  value={metrics.latestTotalKwh !== null ? formatNumber(metrics.latestTotalKwh) : (metrics.totalEnergyKwh > 0 ? formatNumber(metrics.totalEnergyKwh) : "--")}
                  unit="kWh"
                  type="cost"
                  color={branding.primaryColor}
                />
                <MetricCard
                  title="Power Factor"
                  value={metrics.averagePowerFactor !== null ? `${metrics.averagePowerFactor.toFixed(1)}` : "--"}
                  unit="%"
                  type="efficiency"
                  color={branding.primaryColor}
                />
                <MetricCard
                  title="Grid Frequency"
                  value={metrics.latestFrequency !== null ? `${metrics.latestFrequency.toFixed(2)}` : "--"}
                  unit="Hz"
                  type="carbon"
                  color={branding.primaryColor}
                />
              </>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="col-span-1 lg:col-span-3 lg:sticky lg:top-4">
              <SubmetersPanel
                submeters={submeters}
                ambient={ambient}
                color={branding.primaryColor}
              />
            </div>

            <div className="col-span-1 lg:col-span-9 space-y-6">
              <div className="flex items-center gap-4 border-b border-gray-200 mb-4">
                <button
                  onClick={() => setActiveTab("performance")}
                  className={`pb-3 px-1 flex items-center gap-2 text-sm font-medium transition-colors border-b-2 ${
                    activeTab === "performance"
                      ? "border-[var(--primary)] text-[var(--primary)]"
                      : "border-transparent text-gray-500 hover:text-gray-700"
                  }`}
                >
                  <LayoutDashboard size={18} /> Performance
                </button>
                <button
                  onClick={() => setActiveTab("diagnostics")}
                  className={`pb-3 px-1 flex items-center gap-2 text-sm font-medium transition-colors border-b-2 ${
                    activeTab === "diagnostics"
                      ? "border-[var(--primary)] text-[var(--primary)]"
                      : "border-transparent text-gray-500 hover:text-gray-700"
                  }`}
                >
                  <Thermometer size={18} /> Diagnostics
                </button>
              </div>

              {isLoading ? (
                <div className="space-y-6">
                  <ChartSkeleton />
                  <div className="h-32 bg-white border border-gray-200 rounded-xl animate-shimmer"></div>
                </div>
              ) : (
                <Suspense fallback={<ChartSkeleton />}>
                  {activeTab === "performance" && (
                    <div className="space-y-6">
                      <EnergyChart
                        data={energyData}
                        color={branding.primaryColor}
                      />
                      <EERChart
                        data={eerData}
                        currentEER={eerData[eerData.length - 1]?.eer}
                        color={branding.primaryColor}
                      />
                    </div>
                  )}

                  {activeTab === "diagnostics" && (
                    <div className="space-y-6">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <TemperatureChart
                          data={temperatureData}
                          color={branding.primaryColor}
                        />
                        <HumidityChart
                          data={humidityData}
                          color={branding.primaryColor}
                        />
                      </div>
                    </div>
                  )}
                </Suspense>
              )}
            </div>
          </div>
        </main>
      </div>
    </ErrorBoundary>
  );
}
