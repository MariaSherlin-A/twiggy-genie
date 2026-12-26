// The same attacks as the /proof page, from the command line:
//   PROOF_URL=https://twiggy-genie-five-indol.vercel.app npx vitest run src/lib/proof
// Skipped when PROOF_URL is not set, so unit test runs stay offline.
import { describe, expect, it } from "vitest";
import { ATTACKS, runAttacks } from "./attacks";

const url = process.env.PROOF_URL;

describe.skipIf(!url)("try to break it (live)", () => {
  it(`all ${ATTACKS.length} attacks are refused`, async () => {
    const rows = await runAttacks(url!, (row, i) => console.log(`${row.outcome.pass ? "PASS" : "FAIL"} ${i + 1}. [${row.attack.group}] ${row.attack.name} → ${row.outcome.got} (${row.ms} ms)`));
    expect(rows.filter((r) => !r.outcome.pass).map((r) => `${r.attack.name}: ${r.outcome.got}`)).toEqual([]);
  }, 120_000);
});

describe("attack list", () => {
  it("has at least 35 attacks across all eight groups", () => {
    expect(ATTACKS.length).toBeGreaterThanOrEqual(35);
    expect(new Set(ATTACKS.map((a) => a.group)).size).toBe(8);
  });
});
