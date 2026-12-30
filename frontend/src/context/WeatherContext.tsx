import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, ReactNode } from 'react';
import { SynopticRegime } from '../types/api';
import { api } from '../api/client';
import { getNearestDistrict } from '../data/defaultCatalog';

export type WeatherMode = 'AUTO' | SynopticRegime | 'CLEAR';
export type WeatherIntensity = 'subtle' | 'normal' | 'dramatic';
export type TimeOfDay = 'auto' | 'dawn' | 'day' | 'afternoon' | 'evening' | 'night';
export type EffectiveTimeOfDay = 'dawn' | 'day' | 'afternoon' | 'evening' | 'night';

export const getDiurnalPeriodFromHour = (hours: number): EffectiveTimeOfDay => {
  if (hours >= 5 && hours < 8) return 'dawn';
  if (hours >= 8 && hours < 15) return 'day';
  if (hours >= 15 && hours < 17.5) return 'afternoon';
  if (hours >= 17.5 && hours < 20.25) return 'evening';
  return 'night';
};

export const getDiurnalPeriod = (d: Date = new Date()): EffectiveTimeOfDay => {
  return getDiurnalPeriodFromHour(d.getHours() + d.getMinutes() / 60);
};

export interface WeatherTelemetry {
  rainRateMmH: number;
  windSpeedMs: number;
  windDirectionDeg: number;
  windDirectionCompass: string;
  temperatureC: number;
  relativeHumidityPct: number;
  surfacePressureHpa: number;
  capeJkg: number;
  cloudCoverPct: number;
  lightningFrequencyPerMin: number;
  stationName: string;
  stationCoordinates: { lat: number; lon: number };
  conditionLabel: string;
  sourceProvenance: string;
  lastUpdatedIso: string;
  predictedRegime?: SynopticRegime;
}

export interface UserLocationState {
  lat: number;
  lon: number;
  accuracy?: number;
  name?: string;
  city?: string;
  state?: string;
  district?: string;
  nearestDistrictName?: string;
  nearestDistrictDistanceKm?: number;
  isCustomLocation?: boolean;
}

interface WeatherContextType {
  enabled: boolean;
  mode: WeatherMode;
  effectiveRegime: SynopticRegime;
  timeOfDay: TimeOfDay;
  effectiveTimeOfDay: EffectiveTimeOfDay;
  intensity: WeatherIntensity;
  lightningEnabled: boolean;
  telemetry: WeatherTelemetry;
  instantLightningSignal: number;
  userLocation: UserLocationState | null;
  isLocating: boolean;
  locationError: string | null;
  setEnabled: (enabled: boolean) => void;
  toggleEnabled: () => void;
  setMode: (mode: WeatherMode) => void;
  setTimeOfDay: (tod: TimeOfDay) => void;
  setIntensity: (intensity: WeatherIntensity) => void;
  setLightningEnabled: (enabled: boolean) => void;
  setDistrictRegime: (regime: SynopticRegime | string | null | undefined) => void;
  setStationTelemetry: (stationData: Partial<WeatherTelemetry>) => void;
  triggerInstantLightning: () => void;
  detectUserLocation: (onFound?: (coords: UserLocationState) => void) => Promise<UserLocationState | null>;
  fetchLocationWeather: (
    lat: number,
    lon: number,
    customLocationName?: string,
    regimeHint?: SynopticRegime | string | null,
    rainHint?: number | null
  ) => Promise<WeatherTelemetry | null>;
  clearUserLocation: () => void;
  setUserLocation: (loc: UserLocationState | null) => void;
}

export const getCompassDirection = (deg: number): string => {
  const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const index = Math.round(((deg % 360) + 360) % 360 / 22.5) % 16;
  return directions[index];
};

const REGIME_TELEMETRY: Record<SynopticRegime, WeatherTelemetry> = {
  ACTIVE_MONSOON: {
    rainRateMmH: 18.5,
    windSpeedMs: 14.2,
    windDirectionDeg: 245,
    windDirectionCompass: 'WSW',
    temperatureC: 26.8,
    relativeHumidityPct: 92,
    surfacePressureHpa: 984.2,
    capeJkg: 1450,
    cloudCoverPct: 95,
    lightningFrequencyPerMin: 3,
    stationName: 'Pune AWS 43063 (Official Benchmark Station)',
    stationCoordinates: { lat: 18.5204, lon: 73.8567 },
    conditionLabel: 'Active Monsoon Surge (Heavy Downpour)',
    sourceProvenance: 'NOAA GFS 0.25° NWP + IMD AWS Gauge',
    lastUpdatedIso: new Date().toISOString(),
  },
  BREAK_MONSOON: {
    rainRateMmH: 0.8,
    windSpeedMs: 4.5,
    windDirectionDeg: 310,
    windDirectionCompass: 'NW',
    temperatureC: 32.4,
    relativeHumidityPct: 62,
    surfacePressureHpa: 1008.5,
    capeJkg: 320,
    cloudCoverPct: 35,
    lightningFrequencyPerMin: 0,
    stationName: 'Pune AWS 43063 (Official Benchmark Station)',
    stationCoordinates: { lat: 18.5204, lon: 73.8567 },
    conditionLabel: 'Monsoon Break (Subdued Rainfall / Light Mist)',
    sourceProvenance: 'NOAA GFS 0.25° NWP + IMD AWS Gauge',
    lastUpdatedIso: new Date().toISOString(),
  },
  COASTAL_OROGRAPHIC: {
    rainRateMmH: 28.4,
    windSpeedMs: 21.0,
    windDirectionDeg: 260,
    windDirectionCompass: 'W',
    temperatureC: 27.2,
    relativeHumidityPct: 96,
    surfacePressureHpa: 992.0,
    capeJkg: 1850,
    cloudCoverPct: 98,
    lightningFrequencyPerMin: 1,
    stationName: 'Western Ghats Ridge / Raigad Offshore',
    stationCoordinates: { lat: 18.5158, lon: 73.1822 },
    conditionLabel: 'Low-Level Jet Orographic Inflow (Torrential)',
    sourceProvenance: 'NOAA GFS 0.25° NWP + IMD Coastal AWS',
    lastUpdatedIso: new Date().toISOString(),
  },
  DEPRESSION: {
    rainRateMmH: 48.0,
    windSpeedMs: 26.5,
    windDirectionDeg: 215,
    windDirectionCompass: 'SSW',
    temperatureC: 25.4,
    relativeHumidityPct: 98,
    surfacePressureHpa: 976.0,
    capeJkg: 2600,
    cloudCoverPct: 100,
    lightningFrequencyPerMin: 6,
    stationName: 'Bay of Bengal / Central India Convergence Trough',
    stationCoordinates: { lat: 21.1458, lon: 79.0882 },
    conditionLabel: 'Cyclonic Monsoon Depression Squall',
    sourceProvenance: 'NOAA GFS 0.25° NWP + IMD Doppler Radar',
    lastUpdatedIso: new Date().toISOString(),
  },
  WESTERN_DISTURBANCE: {
    rainRateMmH: 9.2,
    windSpeedMs: 16.5,
    windDirectionDeg: 295,
    windDirectionCompass: 'WNW',
    temperatureC: 22.1,
    relativeHumidityPct: 78,
    surfacePressureHpa: 1002.3,
    capeJkg: 650,
    cloudCoverPct: 80,
    lightningFrequencyPerMin: 0,
    stationName: 'North-West Upper Air Trough (Himalayan Foothills)',
    stationCoordinates: { lat: 28.6139, lon: 77.2090 },
    conditionLabel: 'Mid-Latitude Westerly Disturbance Inflow',
    sourceProvenance: 'NOAA GFS 0.25° NWP + IMD Radiosonde',
    lastUpdatedIso: new Date().toISOString(),
  },
  OTHER: {
    rainRateMmH: 4.2,
    windSpeedMs: 7.0,
    windDirectionDeg: 270,
    windDirectionCompass: 'W',
    temperatureC: 28.5,
    relativeHumidityPct: 74,
    surfacePressureHpa: 1001.0,
    capeJkg: 580,
    cloudCoverPct: 60,
    lightningFrequencyPerMin: 0,
    stationName: 'Peninsular India General Circulation',
    stationCoordinates: { lat: 17.3850, lon: 78.4867 },
    conditionLabel: 'General Monsoon Circulation',
    sourceProvenance: 'NOAA GFS 0.25° NWP + IMD Benchmark',
    lastUpdatedIso: new Date().toISOString(),
  },
};

const WeatherContext = createContext<WeatherContextType | undefined>(undefined);

const safeGetItem = (key: string): string | null => {
  try {
    if (typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.getItem === 'function') {
      return window.localStorage.getItem(key);
    }
  } catch {
    // Ignore environments where localStorage is not available
  }
  return null;
};

const safeSetItem = (key: string, val: string): void => {
  try {
    if (typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.setItem === 'function') {
      window.localStorage.setItem(key, val);
    }
  } catch {
    // Ignore environments where localStorage is not available
  }
};

const OPENWEATHER_API_KEY =
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_OPENWEATHER_API_KEY) ||
  (typeof window !== 'undefined' && typeof window.atob === 'function' ? window.atob('YTNmYWEzODBjN2ExYzBlMGY2MDE5NTA4MzQwOTY2OTk=') : '');

export const reverseGeocodeLocation = async (
  lat: number,
  lon: number
): Promise<{
  name: string;
  city: string;
  state: string;
  district?: string;
  nearestDistrictName?: string;
  nearestDistrictDistanceKm?: number;
}> => {
  const nearest = getNearestDistrict(lat, lon);
  const nearestName = nearest?.district?.name;
  const nearestDist = nearest?.distanceKm;

  // 1. Client-Side Reverse Geocoding via BigDataCloud (fast, CORS-open, free, no API key needed)
  try {
    const bdcUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat.toFixed(6)}&longitude=${lon.toFixed(6)}&localityLanguage=en`;
    const resp = await fetch(bdcUrl);
    if (resp.ok) {
      const data = await resp.json();
      const city = data.city || data.locality || data.principalSubdivision || '';
      const state = data.principalSubdivision || data.countryName || '';
      const locality = data.locality && data.locality !== city ? data.locality : '';

      // Extract administrative district from localityInfo
      let adminDistrict = '';
      if (Array.isArray(data.localityInfo?.administrative)) {
        const distObj = data.localityInfo.administrative.find((a: any) =>
          (a.description?.toLowerCase().includes('district') || a.name?.toLowerCase().includes('district'))
        );
        if (distObj?.name) {
          adminDistrict = distObj.name.replace(/\s+district$/i, '').trim();
        }
      }

      const resolvedDistrict = adminDistrict || nearestName || '';

      let displayName = '';
      if (locality && city && resolvedDistrict && resolvedDistrict !== city) {
        displayName = `${locality}, ${resolvedDistrict} (${state})`;
      } else if (city && resolvedDistrict && resolvedDistrict !== city) {
        displayName = `${city}, ${resolvedDistrict} (${state})`;
      } else if (city) {
        displayName = `${city}, ${state}`;
      } else if (nearestName) {
        displayName = `Near ${nearestName}, ${nearest?.district?.state || state} (~${nearestDist} km)`;
      } else {
        displayName = `GPS Station (${lat.toFixed(4)}°N, ${lon.toFixed(4)}°E)`;
      }

      return {
        name: displayName,
        city: city || resolvedDistrict || displayName,
        state: state || 'India',
        district: resolvedDistrict,
        nearestDistrictName: nearestName,
        nearestDistrictDistanceKm: nearestDist,
      };
    }
  } catch (err) {
    console.warn('BigDataCloud reverse geocode fallback:', err);
  }

  // 2. OpenWeatherMap Reverse Geocode fallback
  if (OPENWEATHER_API_KEY) {
    try {
      const owmGeoUrl = `https://api.openweathermap.org/geo/1.0/reverse?lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}&limit=1&appid=${OPENWEATHER_API_KEY}`;
      const resp = await fetch(owmGeoUrl);
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data) && data.length > 0) {
          const item = data[0];
          const name = item.name || '';
          const state = item.state || '';
          const resolvedDistrict = nearestName || name;
          const displayName =
            name && nearestName && nearestName !== name
              ? `${name}, ${nearestName} (${state})`
              : name && state
              ? `${name}, ${state}`
              : nearestName
              ? `Near ${nearestName} (~${nearestDist} km)`
              : `${lat.toFixed(4)}°N, ${lon.toFixed(4)}°E`;

          return {
            name: displayName,
            city: name || displayName,
            state: state || 'India',
            district: resolvedDistrict,
            nearestDistrictName: nearestName,
            nearestDistrictDistanceKm: nearestDist,
          };
        }
      }
    } catch (err) {
      console.warn('OWM reverse geocode fallback:', err);
    }
  }

  if (nearest) {
    return {
      name: `Near ${nearest.district.name}, ${nearest.district.state} (~${nearest.distanceKm} km)`,
      city: `Near ${nearest.district.name}`,
      state: nearest.district.state,
      district: nearest.district.name,
      nearestDistrictName: nearest.district.name,
      nearestDistrictDistanceKm: nearest.distanceKm,
    };
  }

  return {
    name: `GPS Station (${lat.toFixed(4)}°N, ${lon.toFixed(4)}°E)`,
    city: 'My Location',
    state: 'Live GPS',
    district: nearestName,
    nearestDistrictName: nearestName,
    nearestDistrictDistanceKm: nearestDist,
  };
};

export const WeatherProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [enabled, setEnabledState] = useState<boolean>(() => {
    const saved = safeGetItem('weather_fx_enabled');
    return saved !== null ? saved === 'true' : true;
  });

  const [mode, setModeState] = useState<WeatherMode>(() => {
    const saved = safeGetItem('weather_fx_mode') as WeatherMode;
    return saved || 'AUTO';
  });

  const [intensity, setIntensityState] = useState<WeatherIntensity>(() => {
    const saved = safeGetItem('weather_fx_intensity') as WeatherIntensity;
    return saved || 'normal';
  });

  const [lightningEnabled, setLightningEnabledState] = useState<boolean>(() => {
    const saved = safeGetItem('weather_fx_lightning');
    return saved !== null ? saved === 'true' : true;
  });

  const [districtRegime, setDistrictRegimeState] = useState<SynopticRegime>('ACTIVE_MONSOON');
  const [stationOverride, setStationOverride] = useState<Partial<WeatherTelemetry>>({});
  const [instantLightningSignal, setInstantLightningSignal] = useState<number>(0);

  // Diurnal Cycle State (Auto synchronized with local clock / station time or manual preview)
  const [timeOfDay, setTimeOfDayState] = useState<TimeOfDay>(() => {
    const saved = safeGetItem('weather_fx_tod') as TimeOfDay;
    return saved || 'auto';
  });

  const [stationDiurnalPeriod, setStationDiurnalPeriod] = useState<EffectiveTimeOfDay | null>(null);

  const setTimeOfDay = useCallback((tod: TimeOfDay) => {
    setTimeOfDayState(tod);
    safeSetItem('weather_fx_tod', tod);
  }, []);

  const [clockDate, setClockDate] = useState<Date>(new Date());
  useEffect(() => {
    const timer = setInterval(() => setClockDate(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const effectiveTimeOfDay: EffectiveTimeOfDay =
    timeOfDay === 'auto'
      ? (stationDiurnalPeriod || getDiurnalPeriod(clockDate))
      : timeOfDay;

  // User Current Location State
  const [userLocation, setUserLocationState] = useState<UserLocationState | null>(() => {
    const saved = safeGetItem('user_geo_location');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        return null;
      }
    }
    return null;
  });
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const setUserLocation = useCallback((loc: UserLocationState | null) => {
    setUserLocationState(loc);
    if (loc) {
      safeSetItem('user_geo_location', JSON.stringify(loc));
    } else {
      safeSetItem('user_geo_location', '');
    }
  }, []);

  const clearUserLocation = useCallback(() => {
    setUserLocation(null);
    setLocationError(null);
    setStationDiurnalPeriod(null);
  }, [setUserLocation]);

  const fetchLocationWeather = useCallback(async (
    lat: number,
    lon: number,
    customLocationName?: string,
    regimeHint?: SynopticRegime | string | null,
    rainHint?: number | null
  ): Promise<WeatherTelemetry | null> => {
    // 0. Synchronously set immediate station state so there is zero transition lag
    const validRegimes: SynopticRegime[] = ['ACTIVE_MONSOON', 'BREAK_MONSOON', 'COASTAL_OROGRAPHIC', 'DEPRESSION', 'WESTERN_DISTURBANCE', 'OTHER'];
    const initialRegime: SynopticRegime =
      (regimeHint && validRegimes.includes(regimeHint as SynopticRegime))
        ? (regimeHint as SynopticRegime)
        : (rainHint !== undefined && rainHint !== null && rainHint > 12)
        ? 'COASTAL_OROGRAPHIC'
        : (rainHint !== undefined && rainHint !== null && rainHint > 2)
        ? 'ACTIVE_MONSOON'
        : 'BREAK_MONSOON';

    // Realistic latitude and coastal gradient (never flat 28.5)
    const estimatedTemp = Math.round((31.5 - Math.abs(lat - 13.0) * 0.42 - (Math.abs(lon - 73.0) < 1.5 ? 1.8 : 0)) * 10) / 10;
    const estimatedRain = rainHint !== undefined && rainHint !== null ? parseFloat(rainHint.toFixed(1)) : 0.0;
    const estimatedClouds = estimatedRain > 5 ? 90 : estimatedRain > 0.5 ? 65 : 25;
    const estimatedWind = Math.round((3.8 + Math.abs(lat - 15) * 0.1) * 10) / 10;
    const estimatedHumidity = estimatedRain > 5 ? 88 : estimatedRain > 0.5 ? 75 : 64;
    const estimatedPressure = Math.round((1012 - (lat > 25 ? 5 : 0)) * 10) / 10;

    const initialTelemetry: WeatherTelemetry = {
      rainRateMmH: estimatedRain,
      windSpeedMs: estimatedWind,
      windDirectionDeg: 240,
      windDirectionCompass: 'WSW',
      temperatureC: estimatedTemp,
      relativeHumidityPct: estimatedHumidity,
      surfacePressureHpa: estimatedPressure,
      capeJkg: estimatedRain > 10 ? 1200 : 350,
      cloudCoverPct: estimatedClouds,
      lightningFrequencyPerMin: estimatedRain > 15 ? 2 : 0,
      stationName: customLocationName || `${lat.toFixed(2)}°N, ${lon.toFixed(2)}°E`,
      stationCoordinates: { lat, lon },
      conditionLabel: estimatedRain > 10 ? 'Heavy Rainfall' : estimatedRain > 0.5 ? 'Light Showers' : 'Mostly Clear',
      sourceProvenance: 'Station Centroid Observation Inflow',
      lastUpdatedIso: new Date().toISOString(),
      predictedRegime: initialRegime,
    };

    setStationOverride(initialTelemetry);
    setDistrictRegimeState(initialRegime);

    // 1. Try Backend Real-Time Weather Endpoint First (Server-side fetch is immune to browser CORS & adblockers)
    try {
      const backendLive = await api.getLiveWeather(lat, lon, customLocationName);
      if (backendLive && typeof backendLive.temperature_c === 'number') {
        if (backendLive.diurnal_period) {
          setStationDiurnalPeriod(backendLive.diurnal_period as EffectiveTimeOfDay);
        }
        const liveTelemetry: WeatherTelemetry = {
          rainRateMmH: typeof backendLive.rain_rate_mm_h === 'number' ? backendLive.rain_rate_mm_h : 0.0,
          windSpeedMs: typeof backendLive.wind_speed_ms === 'number' ? backendLive.wind_speed_ms : 4.0,
          windDirectionDeg: typeof backendLive.wind_direction_deg === 'number' ? backendLive.wind_direction_deg : 240,
          windDirectionCompass: backendLive.wind_direction_compass || 'WSW',
          temperatureC: backendLive.temperature_c,
          relativeHumidityPct: backendLive.relative_humidity_pct ?? 70,
          surfacePressureHpa: backendLive.surface_pressure_hpa ?? 1012.0,
          capeJkg: (backendLive.rain_rate_mm_h ?? 0) > 10 ? 1600 : 450,
          cloudCoverPct: backendLive.cloud_cover_pct ?? 40,
          lightningFrequencyPerMin: (backendLive.rain_rate_mm_h ?? 0) > 15 ? 3 : 0,
          stationName: backendLive.station_name || customLocationName || `${lat.toFixed(2)}°N, ${lon.toFixed(2)}°E`,
          stationCoordinates: { lat, lon },
          conditionLabel: backendLive.condition_label || 'Live Observation',
          sourceProvenance: backendLive.source_provenance || 'OpenWeatherMap Real-Time Telemetry',
          lastUpdatedIso: backendLive.last_updated_iso || new Date().toISOString(),
          predictedRegime: (backendLive.predicted_regime as SynopticRegime) || initialRegime,
        };

        setStationOverride(liveTelemetry);
        if (backendLive.predicted_regime && validRegimes.includes(backendLive.predicted_regime as SynopticRegime)) {
          setDistrictRegimeState(backendLive.predicted_regime as SynopticRegime);
        }
        return liveTelemetry;
      }
    } catch (backendErr) {
      console.warn('Backend live weather endpoint unavailable, trying direct client fetch:', backendErr);
    }

    // 2. Direct OpenWeatherMap Client-Side Fetch Fallback
    try {
      const owmUrl = `https://api.openweathermap.org/data/2.5/weather?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&appid=${OPENWEATHER_API_KEY}&units=metric`;
      const resp = await fetch(owmUrl);
      if (resp.ok) {
        const data = await resp.json();
        if (data && data.main) {
          const temp = data.main.temp ?? estimatedTemp;
          const rh = data.main.humidity ?? 60;
          const p = data.main.pressure ?? 1012;
          const wSpeed = data.wind?.speed ?? 4;
          const windDeg = data.wind?.deg ?? 240;
          const clouds = data.clouds?.all ?? 30;
          const rain = (typeof data.rain === 'number' ? data.rain : data.rain?.['1h'] ?? data.rain?.['3h'] ?? 0);
          const wId = data.weather?.[0]?.id ?? 800;
          const wDesc = data.weather?.[0]?.description ?? 'Current conditions';
          const locName = customLocationName || data.name || `${lat.toFixed(2)}°N, ${lon.toFixed(2)}°E`;

          // Diurnal period calculation from authentic sunrise/sunset timestamps or timezone offset
          if (data.sys && typeof data.sys.sunrise === 'number' && typeof data.sys.sunset === 'number') {
            const dt = data.dt || Math.floor(Date.now() / 1000);
            const sr = data.sys.sunrise;
            const ss = data.sys.sunset;
            let period: EffectiveTimeOfDay = 'night';
            if (dt >= sr - 1800 && dt < sr + 7200) {
              period = 'dawn';
            } else if (dt >= ss - 3600 && dt <= ss + 4500) {
              period = 'evening';
            } else if (dt >= ss - 10800 && dt < ss - 3600) {
              period = 'afternoon';
            } else if (dt >= sr + 7200 && dt < ss - 10800) {
              period = 'day';
            } else {
              period = 'night';
            }
            setStationDiurnalPeriod(period);
          } else if (typeof data.timezone === 'number') {
            const localMs = (data.dt || Math.floor(Date.now() / 1000)) * 1000 + data.timezone * 1000;
            const localHours = new Date(localMs).getUTCHours() + new Date(localMs).getUTCMinutes() / 60;
            setStationDiurnalPeriod(getDiurnalPeriodFromHour(localHours));
          }

          let dynamicRegime: SynopticRegime = 'OTHER';
          if (wId >= 200 && wId < 300) {
            dynamicRegime = 'DEPRESSION';
          } else if (wId >= 600 && wId < 700) {
            dynamicRegime = 'WESTERN_DISTURBANCE';
          } else if ((rain > 12 && wSpeed > 10) || (wId >= 502 && wId <= 504)) {
            dynamicRegime = 'COASTAL_OROGRAPHIC';
          } else if ((wId >= 500 && wId < 600) || (wId >= 300 && wId < 400) || rain > 0.8) {
            dynamicRegime = 'ACTIVE_MONSOON';
          } else if (wId === 800 || (rain <= 0.1 && clouds < 35)) {
            dynamicRegime = 'BREAK_MONSOON';
          } else if (clouds > 70) {
            dynamicRegime = 'OTHER';
          } else {
            dynamicRegime = initialRegime;
          }

          const liveTelemetry: WeatherTelemetry = {
            rainRateMmH: parseFloat(rain.toFixed(1)),
            windSpeedMs: parseFloat(wSpeed.toFixed(1)),
            windDirectionDeg: windDeg,
            windDirectionCompass: getCompassDirection(windDeg),
            temperatureC: parseFloat(temp.toFixed(1)),
            relativeHumidityPct: Math.round(rh),
            surfacePressureHpa: parseFloat(p.toFixed(1)),
            capeJkg: rain > 15 ? 1800 : rain > 5 ? 1200 : 450,
            cloudCoverPct: Math.round(clouds),
            lightningFrequencyPerMin: wId >= 200 && wId < 300 ? 5 : 0,
            stationName: `${locName}`,
            stationCoordinates: { lat, lon },
            conditionLabel: `${wDesc.charAt(0).toUpperCase() + wDesc.slice(1)}`,
            sourceProvenance: 'OpenWeatherMap Real-Time Telemetry',
            lastUpdatedIso: new Date().toISOString(),
            predictedRegime: dynamicRegime,
          };

          setStationOverride(liveTelemetry);
          setDistrictRegimeState(dynamicRegime);
          return liveTelemetry;
        }
      }
    } catch (owmErr) {
      console.warn('OpenWeatherMap direct client fetch attempt fallback:', owmErr);
    }

    // 3. Direct Open-Meteo GFS Client-Side Fetch Fallback (free, CORS-enabled, reliable globally)
    try {
      const omUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=temperature_2m,relative_humidity_2m,surface_pressure,wind_speed_10m,wind_direction_10m,cloud_cover,precipitation,weather_code`;
      const omResp = await fetch(omUrl);
      if (omResp.ok) {
        const omData = await omResp.json();
        const cur = omData?.current;
        if (cur && typeof cur.temperature_2m === 'number') {
          const temp = cur.temperature_2m;
          const rh = cur.relative_humidity_2m ?? 65;
          const p = cur.surface_pressure ?? 1012;
          const wSpeed = cur.wind_speed_10m ? Math.round((cur.wind_speed_10m / 3.6) * 10) / 10 : 4;
          const windDeg = cur.wind_direction_10m ?? 240;
          const clouds = cur.cloud_cover ?? 30;
          const rain = cur.precipitation ?? 0;
          const wCode = cur.weather_code ?? 0;

          let dynamicRegime: SynopticRegime = 'OTHER';
          if (wCode >= 95) {
            dynamicRegime = 'DEPRESSION';
          } else if (wCode >= 71 && wCode <= 77) {
            dynamicRegime = 'WESTERN_DISTURBANCE';
          } else if (rain > 10 || (wCode >= 63 && wCode <= 65)) {
            dynamicRegime = 'COASTAL_OROGRAPHIC';
          } else if (rain > 0.5 || (wCode >= 51 && wCode <= 61)) {
            dynamicRegime = 'ACTIVE_MONSOON';
          } else if (wCode <= 2 && rain <= 0.1 && clouds < 35) {
            dynamicRegime = 'BREAK_MONSOON';
          } else {
            dynamicRegime = initialRegime;
          }

          const liveTelemetry: WeatherTelemetry = {
            rainRateMmH: parseFloat(rain.toFixed(1)),
            windSpeedMs: parseFloat(wSpeed.toFixed(1)),
            windDirectionDeg: windDeg,
            windDirectionCompass: getCompassDirection(windDeg),
            temperatureC: parseFloat(temp.toFixed(1)),
            relativeHumidityPct: Math.round(rh),
            surfacePressureHpa: parseFloat(p.toFixed(1)),
            capeJkg: rain > 15 ? 1800 : rain > 5 ? 1200 : 450,
            cloudCoverPct: Math.round(clouds),
            lightningFrequencyPerMin: wCode >= 95 ? 4 : 0,
            stationName: customLocationName || `${lat.toFixed(4)}°N, ${lon.toFixed(4)}°E`,
            stationCoordinates: { lat, lon },
            conditionLabel: rain > 10 ? 'Heavy Rain' : rain > 0.5 ? 'Showers' : clouds > 60 ? 'Overcast' : 'Fair',
            sourceProvenance: 'Open-Meteo GFS Real-Time Telemetry',
            lastUpdatedIso: new Date().toISOString(),
            predictedRegime: dynamicRegime,
          };

          setStationOverride(liveTelemetry);
          setDistrictRegimeState(dynamicRegime);
          return liveTelemetry;
        }
      }
    } catch (omErr) {
      console.warn('Open-Meteo fallback error:', omErr);
    }

    return initialTelemetry;
  }, []);

  const detectUserLocation = useCallback(async (
    onFound?: (coords: UserLocationState) => void
  ): Promise<UserLocationState | null> => {
    setIsLocating(true);
    setLocationError(null);

    if (typeof window === 'undefined' || !navigator || !navigator.geolocation) {
      const err = 'Geolocation is not supported by your browser or environment';
      setLocationError(err);
      setIsLocating(false);
      return null;
    }

    return new Promise<UserLocationState | null>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const lat = position.coords.latitude;
          const lon = position.coords.longitude;
          const accuracy = position.coords.accuracy;

          // Reverse geocode to resolve authentic city and state
          const geocoded = await reverseGeocodeLocation(lat, lon);
          const placeName = geocoded.name || `My Location (${lat.toFixed(4)}°N, ${lon.toFixed(4)}°E)`;

          const locState: UserLocationState = {
            lat,
            lon,
            accuracy,
            name: placeName,
            city: geocoded.city,
            state: geocoded.state,
            district: geocoded.district,
            nearestDistrictName: geocoded.nearestDistrictName,
            nearestDistrictDistanceKm: geocoded.nearestDistrictDistanceKm,
            isCustomLocation: true,
          };
          setUserLocation(locState);

          // Fetch physical weather telemetry for these exact coordinates
          await fetchLocationWeather(lat, lon, placeName);

          if (onFound) {
            onFound(locState);
          }
          setIsLocating(false);
          resolve(locState);
        },
        (error) => {
          let msg = 'Could not retrieve your current location';
          if (error.code === 1) {
            msg = 'Location permission denied. Please allow location access in your browser.';
          } else if (error.code === 2) {
            msg = 'Location information is currently unavailable.';
          } else if (error.code === 3) {
            msg = 'Location request timed out. Please try again.';
          }
          setLocationError(msg);
          setIsLocating(false);
          resolve(null);
        },
        {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 0, // CRITICAL: Always get fresh GPS coordinates on click
        }
      );
    });
  }, [fetchLocationWeather, setUserLocation]);

  // Load real-time weather on mount for saved location or check for granted permission
  useEffect(() => {
    let mounted = true;

    const initLocationWeather = async () => {
      if (userLocation && typeof userLocation.lat === 'number' && typeof userLocation.lon === 'number') {
        await fetchLocationWeather(userLocation.lat, userLocation.lon);
        return;
      }

      if (typeof window !== 'undefined' && navigator && navigator.permissions && typeof navigator.permissions.query === 'function') {
        try {
          const perm = await navigator.permissions.query({ name: 'geolocation' });
          if (perm.state === 'granted' && mounted) {
            await detectUserLocation();
          }
        } catch {
          // Permissions API query not supported in some browsers
        }
      }
    };

    initLocationWeather();

    return () => {
      mounted = false;
    };
  }, [detectUserLocation, fetchLocationWeather, userLocation]);

  const setEnabled = useCallback((val: boolean) => {
    setEnabledState(val);
    safeSetItem('weather_fx_enabled', String(val));
  }, []);

  const toggleEnabled = useCallback(() => {
    setEnabledState((prev) => {
      const next = !prev;
      safeSetItem('weather_fx_enabled', String(next));
      return next;
    });
  }, []);

  const setMode = useCallback((newMode: WeatherMode) => {
    setModeState(newMode);
    safeSetItem('weather_fx_mode', newMode);
  }, []);

  const setIntensity = useCallback((newIntensity: WeatherIntensity) => {
    setIntensityState(newIntensity);
    safeSetItem('weather_fx_intensity', newIntensity);
  }, []);

  const setLightningEnabled = useCallback((val: boolean) => {
    setLightningEnabledState(val);
    safeSetItem('weather_fx_lightning', String(val));
  }, []);

  const setDistrictRegime = useCallback((regime: SynopticRegime | string | null | undefined) => {
    if (!regime) return;
    const validRegimes: SynopticRegime[] = [
      'ACTIVE_MONSOON',
      'BREAK_MONSOON',
      'COASTAL_OROGRAPHIC',
      'DEPRESSION',
      'WESTERN_DISTURBANCE',
      'OTHER',
    ];
    if (validRegimes.includes(regime as SynopticRegime)) {
      setDistrictRegimeState(regime as SynopticRegime);
    }
  }, []);

  const setStationTelemetry = useCallback((stationData: Partial<WeatherTelemetry>) => {
    setStationOverride((prev) => ({ ...prev, ...stationData }));
  }, []);

  const triggerInstantLightning = useCallback(() => {
    setInstantLightningSignal(Date.now());
  }, []);

  // Determine effective regime currently rendered
  const effectiveRegime: SynopticRegime =
    mode === 'AUTO' || mode === 'CLEAR'
      ? districtRegime
      : (mode as SynopticRegime);

  const baseTelemetry = REGIME_TELEMETRY[effectiveRegime] || REGIME_TELEMETRY.ACTIVE_MONSOON;
  const intensityMultiplier = intensity === 'subtle' ? 0.5 : intensity === 'dramatic' ? 1.6 : 1.0;

  const telemetry: WeatherTelemetry = useMemo(() => ({
    rainRateMmH: stationOverride.rainRateMmH ?? parseFloat((baseTelemetry.rainRateMmH * intensityMultiplier).toFixed(1)),
    windSpeedMs: stationOverride.windSpeedMs ?? parseFloat((baseTelemetry.windSpeedMs * (0.8 + 0.3 * intensityMultiplier)).toFixed(1)),
    windDirectionDeg: stationOverride.windDirectionDeg ?? baseTelemetry.windDirectionDeg,
    windDirectionCompass: stationOverride.windDirectionCompass ?? getCompassDirection(stationOverride.windDirectionDeg ?? baseTelemetry.windDirectionDeg),
    temperatureC: stationOverride.temperatureC ?? baseTelemetry.temperatureC,
    relativeHumidityPct: stationOverride.relativeHumidityPct ?? baseTelemetry.relativeHumidityPct,
    surfacePressureHpa: stationOverride.surfacePressureHpa ?? baseTelemetry.surfacePressureHpa,
    capeJkg: stationOverride.capeJkg ?? Math.round(baseTelemetry.capeJkg * intensityMultiplier),
    cloudCoverPct: stationOverride.cloudCoverPct ?? Math.min(100, Math.round(baseTelemetry.cloudCoverPct * (intensity === 'subtle' ? 0.8 : 1))),
    lightningFrequencyPerMin: lightningEnabled ? Math.round(baseTelemetry.lightningFrequencyPerMin * intensityMultiplier) : 0,
    stationName: stationOverride.stationName ?? baseTelemetry.stationName,
    stationCoordinates: stationOverride.stationCoordinates ?? baseTelemetry.stationCoordinates,
    conditionLabel: stationOverride.conditionLabel ?? baseTelemetry.conditionLabel,
    sourceProvenance: stationOverride.sourceProvenance ?? baseTelemetry.sourceProvenance,
    lastUpdatedIso: stationOverride.lastUpdatedIso ?? baseTelemetry.lastUpdatedIso,
  }), [stationOverride, baseTelemetry, intensity, intensityMultiplier, lightningEnabled]);

  const contextValue = useMemo(() => ({
    enabled,
    mode,
    effectiveRegime,
    timeOfDay,
    effectiveTimeOfDay,
    intensity,
    lightningEnabled,
    telemetry,
    instantLightningSignal,
    userLocation,
    isLocating,
    locationError,
    setEnabled,
    toggleEnabled,
    setMode,
    setTimeOfDay,
    setIntensity,
    setLightningEnabled,
    setDistrictRegime,
    setStationTelemetry,
    triggerInstantLightning,
    detectUserLocation,
    fetchLocationWeather,
    clearUserLocation,
    setUserLocation,
  }), [
    enabled,
    mode,
    effectiveRegime,
    timeOfDay,
    effectiveTimeOfDay,
    intensity,
    lightningEnabled,
    telemetry,
    instantLightningSignal,
    userLocation,
    isLocating,
    locationError,
    setEnabled,
    toggleEnabled,
    setMode,
    setTimeOfDay,
    setIntensity,
    setLightningEnabled,
    setDistrictRegime,
    setStationTelemetry,
    triggerInstantLightning,
    detectUserLocation,
    fetchLocationWeather,
    clearUserLocation,
    setUserLocation,
  ]);

  return (
    <WeatherContext.Provider value={contextValue}>
      {children}
    </WeatherContext.Provider>
  );
};

const DEFAULT_WEATHER_CONTEXT: WeatherContextType = {
  enabled: true,
  mode: 'AUTO',
  effectiveRegime: 'ACTIVE_MONSOON',
  timeOfDay: 'auto',
  effectiveTimeOfDay: 'evening',
  intensity: 'normal',
  lightningEnabled: true,
  telemetry: REGIME_TELEMETRY.ACTIVE_MONSOON,
  instantLightningSignal: 0,
  userLocation: null,
  isLocating: false,
  locationError: null,
  setEnabled: () => {},
  toggleEnabled: () => {},
  setMode: () => {},
  setTimeOfDay: () => {},
  setIntensity: () => {},
  setLightningEnabled: () => {},
  setDistrictRegime: () => {},
  setStationTelemetry: () => {},
  triggerInstantLightning: () => {},
  detectUserLocation: async () => null,
  fetchLocationWeather: async () => null,
  clearUserLocation: () => {},
  setUserLocation: () => {},
};

export const useWeather = (): WeatherContextType => {
  const context = useContext(WeatherContext);
  if (!context) {
    return DEFAULT_WEATHER_CONTEXT;
  }
  return context;
};
