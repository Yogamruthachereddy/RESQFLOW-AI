import { env } from '../config/env.js';

export interface WeatherSnapshot {
  rainfallMmHr: number;
  windSpeedKmh: number;
  temperatureC: number;
  humidityPct: number;
  forecastSummary: string;
  sourceName: string;
  isSimulated: boolean;
  observedAt: string;
}

export interface WeatherAdapter {
  getObservation(lat: number, lng: number, zoneName: string): Promise<WeatherSnapshot>;
}

class DemoWeatherAdapter implements WeatherAdapter {
  async getObservation(_lat: number, _lng: number, zoneName: string): Promise<WeatherSnapshot> {
    return {
      rainfallMmHr: 64.5,
      windSpeedKmh: 58.0,
      temperatureC: 25.4,
      humidityPct: 94,
      forecastSummary: `Simulated Demo Feed: Heavy monsoonal squall over ${zoneName}; river catchment rising 0.4m over next 6h.`,
      sourceName: 'Operation Blue Horizon Demo Weather Provider (Simulated)',
      isSimulated: true,
      observedAt: new Date().toISOString(),
    };
  }
}

class OpenMeteoWeatherAdapter implements WeatherAdapter {
  async getObservation(lat: number, lng: number, zoneName: string): Promise<WeatherSnapshot> {
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,relative_humidity_2m,rain,wind_speed_10m`;
      const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
      const data = (await res.json()) as {
        current?: { temperature_2m?: number; relative_humidity_2m?: number; rain?: number; wind_speed_10m?: number };
      };
      const c = data.current ?? {};
      return {
        rainfallMmHr: c.rain ?? 0,
        windSpeedKmh: c.wind_speed_10m ?? 0,
        temperatureC: c.temperature_2m ?? 26,
        humidityPct: c.relative_humidity_2m ?? 75,
        forecastSummary: `Live Open-Meteo observation near ${zoneName}`,
        sourceName: 'Open-Meteo Live API',
        isSimulated: false,
        observedAt: new Date().toISOString(),
      };
    } catch {
      // Fallback transparently labeled as demo fallback when live API fails
      const fallback = await new DemoWeatherAdapter().getObservation(lat, lng, zoneName);
      return {
        ...fallback,
        sourceName: 'Demo Fallback (Open-Meteo unavailable)',
      };
    }
  }
}

export function getWeatherAdapter(): WeatherAdapter {
  if (env.weatherProvider === 'open-meteo') {
    return new OpenMeteoWeatherAdapter();
  }
  return new DemoWeatherAdapter();
}
