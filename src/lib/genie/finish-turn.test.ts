import { describe, expect, it } from "vitest";
import { AUTO_PREVIEW_TEXT, finishTurn } from "./finish-turn";

type C = { type: string; [k: string]: unknown };
const out = (data: Record<string, unknown>, isError = false) => ({ isError, content: [{ type: "text", text: JSON.stringify({ ok: !isError, ...data }) }] });
const tool = (id: string, name: string, data: Record<string, unknown>, isError = false): C[] => [
  { type: "tool-input-available", toolCallId: id, toolName: name, input: {}, dynamic: true },
  { type: "tool-output-available", toolCallId: id, output: out(data, isError), dynamic: true },
];
const text = (t: string): C[] => [{ type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: t }, { type: "text-end", id: "t" }];

async function run(chunks: C[], preview = async () => out({ confirmation_id: "CNF-1", total: 456 }), pick?: Parameters<typeof finishTurn>[2]) {
  const s = new ReadableStream<C>({ start(c) { for (const x of chunks) c.enqueue(x); c.close(); } });
  const res: C[] = [];
  for await (const c of finishTurn(s, preview, pick) as unknown as AsyncIterable<C>) res.push(c);
  return res;
}
const said = (cs: C[]) => cs.filter((c) => c.type === "text-delta").map((c) => c.delta).join("");

describe("finishTurn", () => {
  it("adds a real preview when the cart changed and the reply only wrote one in text", async () => {
    const res = await run([...tool("a", "add_to_cart", { cart: {} }), ...text("Your order preview: 2 x Biryani = ₹456. Confirm?"), { type: "finish" }]);
    const preview = res.find((c) => c.type === "tool-output-available" && c.toolCallId === "genie-auto-preview");
    expect(preview).toBeTruthy();
    expect(said(res)).toContain(AUTO_PREVIEW_TEXT);
    expect(res.at(-1)?.type).toBe("finish");
  });

  it("adds nothing when the model previewed itself", async () => {
    const res = await run([...tool("a", "add_to_cart", {}), ...tool("b", "preview_order", { confirmation_id: "X" }), ...text("Say yes."), { type: "finish" }]);
    expect(res.some((c) => c.toolCallId === "genie-auto-preview")).toBe(false);
  });

  it("adds nothing after a refused cart change, or when the preview fails", async () => {
    let res = await run([...tool("a", "add_to_cart", { code: "diet_conflict" }, true), { type: "finish" }]);
    expect(res.some((c) => c.toolCallId === "genie-auto-preview")).toBe(false);
    res = await run([...tool("a", "add_to_cart", {}), { type: "finish" }], async () => out({ code: "cart_empty" }, true));
    expect(res.some((c) => c.toolCallId === "genie-auto-preview")).toBe(false);
  });

  it("lists the safe alternatives when nothing matched and the reply names none", async () => {
    const alternatives = [{ id: "D1", name: "Fruit Custard", restaurant: "Desi Cafe 55", price: 100, eta_minutes: 40 }];
    const res = await run([...tool("s", "search_restaurants", { nothing_matched: true, alternatives }), ...text("No safe desserts under ₹150. Try something else?"), { type: "finish" }]);
    expect(said(res)).toContain("1. **Fruit Custard** from Desi Cafe 55 · ₹100");
  });

  it("doesn't repeat alternatives the reply already named", async () => {
    const alternatives = [{ id: "D1", name: "Fruit Custard", restaurant: "Desi Cafe 55", price: 100 }];
    const res = await run([...tool("s", "search_restaurants", { nothing_matched: true, alternatives }), ...text("Try Fruit Custard instead?"), { type: "finish" }]);
    expect(said(res)).not.toContain("These fit your profile");
  });

  it("adds a pick resolved in code when the model only asked a question, then previews", async () => {
    const pick = { input: { dish_id: "D9", quantity: 2 }, add: async () => out({ cart: { total: 184 } }) };
    const res = await run([...text("How many would you like?"), { type: "finish" }], undefined, pick);
    expect(res.find((c) => c.toolCallId === "genie-auto-add")?.input).toEqual({ dish_id: "D9", quantity: 2 });
    expect(res.some((c) => c.toolCallId === "genie-auto-preview")).toBe(true);
  });

  it("doesn't add the pick again when the model already changed the cart", async () => {
    let added = 0;
    const pick = { input: { dish_id: "D9", quantity: 2 }, add: async () => (added++, out({})) };
    await run([...tool("a", "add_to_cart", {}), ...tool("b", "preview_order", { confirmation_id: "X" }), { type: "finish" }], undefined, pick);
    expect(added).toBe(0);
  });

  it("previews nothing when the code add is refused (diet, limit)", async () => {
    const pick = { input: { dish_id: "D9", quantity: 2 }, add: async () => out({ code: "diet_conflict" }, true) };
    const res = await run([...text("Which one?"), { type: "finish" }], undefined, pick);
    expect(res.some((c) => c.toolCallId === "genie-auto-preview")).toBe(false);
  });

  it("lists the cheapest safe dishes over the limit when nothing fits under it, and adds none", async () => {
    const over_limit_options = [{ id: "D5", name: "Idli Sambar", restaurant: "Dosa Hub 3", price: 180, over_limit_by: 30, same_kind: false }];
    const res = await run([...tool("s", "search_restaurants", { nothing_matched: true, alternatives: [], over_limit_options, hint: "Nothing safe for this user costs ₹150 or less in Hyderabad." }), ...text("Sorry, no desserts fit."), { type: "finish" }]);
    expect(said(res)).toContain("at any price");
    expect(said(res)).toContain("1. **Idli Sambar** from Dosa Hub 3 · ₹180 (₹30 over)");
    expect(said(res)).toContain("more than ₹150");
    expect(res.some((c) => c.toolCallId === "genie-auto-preview")).toBe(false);
  });
});
