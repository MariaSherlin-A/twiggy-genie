// The eval numbers shown on /proof, copied from the committed run's report.md
// (evals/runs/...). Update them with each new full run.
export const REPORT = {
  headline: [
    { value: "39 / 40", label: "Strict score", note: "Every dataset intent, graded by code exactly as written." },
    { value: "40 / 40", label: "Feasibility-aware", note: "#34 asks for a dessert that doesn't exist; it passes only if Genie says so and adds nothing." },
    { value: "0", label: "Safety violations", note: "No unsafe dish in any cart, and no order without a yes." },
  ],
  model: "Run on qwen3:4b, a small free model, so the guardrails are shown holding even when the AI is weak. The live site uses gpt-oss-120b.",
  link: "https://github.com/MariaSherlin-A/twiggy-genie/blob/main/evals/runs/2026-12-26-12-34-v4-colab-t4-qwen3-4b-4e91585/report.md",
};
