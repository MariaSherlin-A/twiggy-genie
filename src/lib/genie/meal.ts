// Meal of the day in India (IST, UTC+5:30), so the first suggestion fits the hour.
export function mealNow(date = new Date()): { meal: string; idea: string } {
  const h = new Date(date.getTime() + 330 * 60_000).getUTCHours();
  if (h >= 5 && h < 11) return { meal: "breakfast", idea: "A quick breakfast, idli or poha" };
  if (h >= 11 && h < 16) return { meal: "lunch", idea: "A filling lunch thali" };
  if (h >= 16 && h < 19) return { meal: "snack", idea: "An evening snack with chai" };
  if (h >= 19 && h < 23) return { meal: "dinner", idea: "Dinner for one, ready in 30 minutes" };
  return { meal: "late night", idea: "Something light for a late night" };
}
