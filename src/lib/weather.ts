// Current weather from Open-Meteo (free, no key). Privacy: only coordinates
// rounded to 0.1° (about 10 km, i.e. the neighbourhood, never the address)
// leave the server. Cached for 30 minutes per rounded point; any failure or
// slow answer just means no weather suggestion.
import "server-only";
import type { WeatherNow } from "./weather-idea";

const TTL_MS = 30 * 60_000;
const cache = new Map<string, { at: number; value: WeatherNow | null }>();

export async function currentWeather(lat: number, lng: number): Promise<WeatherNow | null> {
  const key = `${lat.toFixed(1)},${lng.toFixed(1)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  let value: WeatherNow | null = null;
  try {
    const [la, ln] = key.split(",");
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${ln}&current=temperature_2m,weather_code`, {
      signal: AbortSignal.timeout(2000),
      cache: "no-store",
    });
    if (res.ok) {
      const j = (await res.json()) as { current?: { temperature_2m?: number; weather_code?: number } };
      if (typeof j.current?.temperature_2m === "number" && typeof j.current?.weather_code === "number")
        value = { temp_c: j.current.temperature_2m, code: j.current.weather_code };
    }
  } catch {
    /* no weather: no suggestion */
  }
  cache.set(key, { at: Date.now(), value });
  return value;
}
