import { describe, expect, it } from "vitest";
import { speakable } from "./speakable";

describe("speakable", () => {
  it("drops markdown and ids and reads rupees", () => {
    expect(speakable("1. **Mysore Masala Dosa (Regular)** (D2114) · ₹272 · about 24 min")).toBe("1. Mysore Masala Dosa (Regular) · 272 rupees · about 24 min");
    expect(speakable("- Total ₹2,720\n- Preview (CNF-9MREXTMW)")).toBe("Total 2,720 rupees Preview");
  });
});
