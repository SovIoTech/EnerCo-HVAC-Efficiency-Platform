const P_ATM = 101325;

const AIR_DENSITY = 0.075;

function saturationPressurePsi(tempF: number): number {
  const tempC = (tempF - 32) * (5 / 9);

  const satPressurePa =
    611.21 * Math.exp((18.678 - tempC / 234.5) * (tempC / (257.14 + tempC)));
  return satPressurePa * 0.000145038;
}

function humidityRatio(tempF: number, rh: number): number {
  const pSat = saturationPressurePsi(tempF);
  const pAtmPsi = P_ATM * 0.000145038;
  const pWater = (rh / 100) * pSat;
  return 0.62198 * (pWater / (pAtmPsi - pWater));
}

export function enthalpy(tempF: number, rh: number): number {
  const W = humidityRatio(tempF, rh);
  return 0.24 * tempF + W * (1061 + 0.444 * tempF);
}

export function cToF(tempC: number): number {
  return tempC * (9 / 5) + 32;
}

export function coolingTons(
  returnTempF: number,
  returnRH: number,
  supplyTempF: number,
  supplyRH: number,
  cfm: number,
): number | null {
  if (cfm <= 0) return null;

  const hReturn = enthalpy(returnTempF, returnRH);
  const hSupply = enthalpy(supplyTempF, supplyRH);
  const deltaH = hReturn - hSupply;

  if (deltaH <= 0) return null;

  const qTotal = AIR_DENSITY * cfm * 60 * deltaH;
  return qTotal / 12000;
}

export function calculateEER(tons: number, powerKw: number): number | null {
  if (tons <= 0 || powerKw <= 0) return null;
  const kwPerTon = powerKw / tons;
  return 12 / kwPerTon;
}

export function computeEER(params: {
  returnTempC: number;
  returnRH: number;
  supplyTempC: number;
  supplyRH: number;
  powerKw: number;
  cfm: number;
}): { tons: number; eer: number; kwPerTon: number } | null {
  const returnTempF = cToF(params.returnTempC);
  const supplyTempF = cToF(params.supplyTempC);

  const tons = coolingTons(
    returnTempF,
    params.returnRH,
    supplyTempF,
    params.supplyRH,
    params.cfm,
  );
  if (tons === null || tons <= 0) return null;

  const eer = calculateEER(tons, params.powerKw);
  if (eer === null) return null;

  return {
    tons,
    eer,
    kwPerTon: params.powerKw / tons,
  };
}

export function computeWaterSideEER(params: {
  supplyWaterTempC: number;
  returnWaterTempC: number;
  flowRateGPM: number;
  powerKw: number;
}): { tons: number; eer: number; kwPerTon: number } | null {
  if (params.flowRateGPM <= 0 || params.powerKw <= 0) return null;

  const supplyF = cToF(params.supplyWaterTempC);
  const returnF = cToF(params.returnWaterTempC);
  const deltaT = returnF - supplyF;

  if (deltaT <= 0) return null;

  const qTotal = 500 * params.flowRateGPM * deltaT;
  const tons = qTotal / 12000;

  if (tons <= 0) return null;

  const kwPerTon = params.powerKw / tons;
  const eer = 12 / kwPerTon;

  return { tons, eer, kwPerTon };
}
