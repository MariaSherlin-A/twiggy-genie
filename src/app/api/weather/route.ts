// GET /api/weather: the weather at the user's delivery area and a food idea
// for it (plan G17 bonus). { weather: null, idea: null } when unavailable.
import { currentUser } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { currentWeather } from "@/lib/weather";
import { weatherIdea, weatherLabel } from "@/lib/weather-idea";

export async function GET(req: Request) {
  const user = await currentUser(req);
  if (!user) return jsonError(401, "not logged in");
  const w = await currentWeather(user.lat, user.lng);
  return Response.json({
    city: user.city,
    weather: w ? { temp_c: Math.round(w.temp_c), label: weatherLabel(w.code) } : null,
    idea: w ? weatherIdea(w) : null,
  });
}
