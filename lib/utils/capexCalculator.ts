export interface CapExYear {
  year: number;
  deferredCapEx: number;
  presentValue: number;
}

export const CAPEX_SCHEDULE: CapExYear[] = [
  { year: 1, deferredCapEx: 45838, presentValue: 42442 },
  { year: 2, deferredCapEx: 44463, presentValue: 38119 },
  { year: 3, deferredCapEx: 43129, presentValue: 34237 },
  { year: 4, deferredCapEx: 41835, presentValue: 30750 },
  { year: 5, deferredCapEx: 40580, presentValue: 27618 },
  { year: 6, deferredCapEx: 39362, presentValue: 24805 },
  { year: 7, deferredCapEx: 38181, presentValue: 22279 },
  { year: 8, deferredCapEx: 37036, presentValue: 20009 },
  { year: 9, deferredCapEx: 35925, presentValue: 17971 },
  { year: 10, deferredCapEx: 34847, presentValue: 16141 },
  { year: 11, deferredCapEx: 33802, presentValue: 14497 },
  { year: 12, deferredCapEx: 32788, presentValue: 13020 },
];

export const calculateTotalCapEx = () => {
  return CAPEX_SCHEDULE.reduce(
    (acc, curr) => ({
      totalDeferred: acc.totalDeferred + curr.deferredCapEx,
      totalPresentValue: acc.totalPresentValue + curr.presentValue,
    }),
    { totalDeferred: 0, totalPresentValue: 0 }
  );
};

export const calculateDailyCapExSavings = (year: number = 1): number => {
  const yearData = CAPEX_SCHEDULE.find((d) => d.year === year);

  return yearData ? yearData.deferredCapEx / 365 : 0;
};
