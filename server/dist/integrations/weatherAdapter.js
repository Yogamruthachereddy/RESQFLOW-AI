import { env } from '../config/env.js';
class DemoWeatherAdapter {
    async getObservation(_lat, _lng, zoneName) {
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
class OpenMeteoWeatherAdapter {
    async getObservation(lat, lng, zoneName) {
        try {
            const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,relative_humidity_2m,rain,wind_speed_10m`;
            const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
            if (!res.ok)
                throw new Error(`Open-Meteo HTTP ${res.status}`);
            const data = (await res.json());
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
        }
        catch {
            // Fallback transparently labeled as demo fallback when live API fails
            const fallback = await new DemoWeatherAdapter().getObservation(lat, lng, zoneName);
            return {
                ...fallback,
                sourceName: 'Demo Fallback (Open-Meteo unavailable)',
            };
        }
    }
}
export function getWeatherAdapter() {
    if (env.weatherProvider === 'open-meteo') {
        return new OpenMeteoWeatherAdapter();
    }
    return new DemoWeatherAdapter();
}
