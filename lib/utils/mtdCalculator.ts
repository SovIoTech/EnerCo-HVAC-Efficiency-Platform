import { calculateDailyCapExSavings } from "./capexCalculator";

export const getCurrentMonth = (): string => {
  const now = new Date();
  return now.toLocaleString("default", { month: "long" });
};

export interface MTDConfig {
  dailyEnergySavingsKwh?: number;
  costPerKwh?: number;
}

export const calculateMTD = (config?: MTDConfig) => {
  const costPerKwh = config?.costPerKwh || 0.12;
  const dailyEnergy = config?.dailyEnergySavingsKwh || 0;
  const dailyCost = dailyEnergy * costPerKwh;

  const now = new Date();
  const dayOfMonth = now.getDate();
  const daysInMonth = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    0,
  ).getDate();

  const progressPercent = (dayOfMonth / daysInMonth) * 100;

  const energySaved = dayOfMonth * dailyEnergy;
  const costSaved = dayOfMonth * dailyCost;

  const dailyCapEx = calculateDailyCapExSavings(1);
  const capExSaved = dayOfMonth * dailyCapEx;

  const grandTotal = costSaved + capExSaved;

  return {
    month: getCurrentMonth(),
    dayOfMonth,
    daysInMonth,
    progressPercent,
    metrics: {
      energySaved,
      costSaved,
      capExSaved,
      grandTotal,
    },
    projected: {
      cost: daysInMonth * dailyCost,
      grandTotal: daysInMonth * dailyCost + daysInMonth * dailyCapEx,
    },
  };
};
