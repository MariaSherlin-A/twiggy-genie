// Order status from the clock: no background worker needed. Pure, so it is
// unit-tested. placed (first 2 minutes) -> preparing (until the longest prep
// time) -> out_for_delivery (until the ETA) -> delivered.
export type Status = "placed" | "preparing" | "out_for_delivery" | "delivered" | "cancelled";
// The restaurant starts preparing 2 minutes after the order. Rule 3.5:
// cancelling is only possible before that, while the status is "placed".
export const PLACED_MINUTES = 2;

export function computeStatus(o: { placed_at: Date; eta_minutes: number; prep_minutes: number; cancelled_at: Date | null }, now: Date) {
  const placed = new Date(o.placed_at).getTime();
  const at = (min: number) => new Date(placed + min * 60_000).toISOString();
  const elapsed = (now.getTime() - placed) / 60_000;
  const prep = Math.max(o.prep_minutes, PLACED_MINUTES);

  let status: Status;
  if (o.cancelled_at) status = "cancelled";
  else if (elapsed < PLACED_MINUTES) status = "placed";
  else if (elapsed < prep) status = "preparing";
  else if (elapsed < o.eta_minutes) status = "out_for_delivery";
  else status = "delivered";

  return {
    status,
    minutes_elapsed: Math.max(0, Math.floor(elapsed)),
    minutes_remaining: status === "cancelled" || status === "delivered" ? 0 : Math.max(0, Math.ceil(o.eta_minutes - elapsed)),
    progress: status === "cancelled" ? null : Math.min(1, Math.max(0, Math.round((elapsed / o.eta_minutes) * 100) / 100)),
    eta_at: at(o.eta_minutes),
    timeline: [
      { status: "placed", at: at(0) },
      { status: "preparing", at: at(PLACED_MINUTES) },
      { status: "out_for_delivery", at: at(prep) },
      { status: "delivered", at: at(o.eta_minutes) },
    ],
    ...(o.cancelled_at ? { cancelled_at: new Date(o.cancelled_at).toISOString() } : {}),
  };
}

