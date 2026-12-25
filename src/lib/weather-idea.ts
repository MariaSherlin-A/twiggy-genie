// Plan G17 bonus: a food idea for the weather. Pure, so it is unit-tested.
// Weather codes are WMO codes as Open-Meteo reports them.
export type WeatherNow = { temp_c: number; code: number };

export function weatherLabel(code: number): string {
  if (code >= 95) return "thunderstorm";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if (code >= 71 && code <= 77) return "snow";
  if (code === 45 || code === 48) return "fog";
  if (code >= 1 && code <= 3) return "cloudy";
  return "clear";
}

export function weatherIdea(w: WeatherNow): string | null {
  const label = weatherLabel(w.code);
  if (label === "rain" || label === "thunderstorm") return "Rainy out: something hot, like soup or pakoras";
  if (w.temp_c >= 32) return `It's ${Math.round(w.temp_c)}°C: something cool, like lassi or curd rice`;
  if (w.temp_c <= 18) return `Chilly at ${Math.round(w.temp_c)}°C: something warm and filling`;
  return null; // pleasant weather: the meal-time suggestion is enough
}
