import { describe, expect, it } from "vitest";
import { cartChangedWithoutPreview } from "./turn";

const ok = (toolName: string) => ({ toolName, output: { content: [] } });
const err = (toolName: string) => ({ toolName, output: { isError: true, content: [] } });

describe("cartChangedWithoutPreview", () => {
  it("is false when nothing changed", () => {
    expect(cartChangedWithoutPreview([{ toolResults: [ok("search_restaurants")] }])).toBe(false);
  });
  it("is true after a successful swap with no preview", () => {
    expect(cartChangedWithoutPreview([{ toolResults: [ok("get_menu")] }, { toolResults: [ok("update_cart_item")] }, { toolResults: [ok("add_to_cart")] }])).toBe(true);
  });
  it("is false once a preview follows the change", () => {
    expect(cartChangedWithoutPreview([{ toolResults: [ok("add_to_cart")] }, { toolResults: [ok("preview_order")] }])).toBe(false);
  });
  it("is true again if the cart changes after the preview", () => {
    expect(cartChangedWithoutPreview([{ toolResults: [ok("preview_order")] }, { toolResults: [ok("update_cart_item")] }])).toBe(true);
  });
  it("ignores refused changes (a blocked dish doesn't need a preview)", () => {
    expect(cartChangedWithoutPreview([{ toolResults: [err("add_to_cart")] }])).toBe(false);
  });
  it("is false after the cart is cleared", () => {
    expect(cartChangedWithoutPreview([{ toolResults: [ok("add_to_cart"), ok("clear_cart")] }])).toBe(false);
  });
});
