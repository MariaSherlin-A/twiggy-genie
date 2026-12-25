// Answer choices shown as a dropdown under Genie's question, so the user picks
// instead of typing. Built in code from the plan and the catalogue, so they
// only ever name cuisines that really have restaurants in the user's city.
import type { Plan } from "./checklist";

export type Choices = {
  kind: "cuisine" | "cart_item" | "confirm_total";
  label: string;
  /** What the picker shows, and the message each pick sends. */
  options: { label: string; send: string }[];
};

type RestaurantLite = { city: string; cuisine: string; is_open: boolean };

export function askChoices(plan: Plan, restaurants: Iterable<RestaurantLite>, city: string): Choices | null {
  if (plan.mode !== "ask") return null;
  if (plan.reason === "vague_request") {
    const count = new Map<string, number>();
    for (const r of restaurants) if (r.city === city && r.is_open) count.set(r.cuisine, (count.get(r.cuisine) ?? 0) + 1);
    const cuisines = [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c);
    if (!cuisines.length) return null;
    return {
      kind: "cuisine",
      label: `Pick a cuisine available in ${city}`,
      options: cuisines.map((c) => ({ label: c, send: `${c}, please` })),
    };
  }
  if (plan.reason === "which_item" && plan.options.length) {
    return { kind: "cart_item", label: "Which item?", options: plan.options.map((n) => ({ label: n, send: `The ${n}` })) };
  }
  if (plan.reason === "reconfirm_total") {
    return {
      kind: "confirm_total",
      label: "Your answer",
      options: [
        { label: "Yes, place the order", send: "Yes, place the order" },
        { label: "No, let me change it", send: "No, let me change the order" },
      ],
    };
  }
  return null;
}
