import { describe, expect, it } from "vitest";
import { AUTO_PREVIEW_TEXT, finishTurn } from "./finish-turn";

type C = { type: string; [k: string]: unknown };
const out = (data: Record<string, unknown>, isError = false) => ({ isError, content: [{ type: "text", text: JSON.stringify({ ok: !isError, ...data }) }] });
const tool = (id: string, name: string, data: Record<string, unknown>, isError = false): C[] => [
  { type: "tool-input-available", toolCallId: id, toolName: name, input: {}, dynamic: true },
  { type: "tool-output-available", toolCallId: id, output: out(data, isError), dynamic: true },
];
const text = (t: string): C[] => [{ type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: t }, { type: "text-end", id: "t" }];

async function run(chunks: C[], preview = async () => out({ confirmation_id: "CNF-1", total: 456 })) {
  const s = new ReadableStream<C>({ start(c) { for (const x of chunks) c.enqueue(x); c.close(); } });
  const res: C[] = [];
  for await (const c of finishTurn(s, preview) as unknown as AsyncIterable<C>) res.push(c);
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
});
