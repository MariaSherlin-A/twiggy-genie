// Compares two saved eval runs and writes the v1 → v2 table into README.md
// between the eval-compare markers.
//
//   npm run eval:compare -- evals/runs/<v1-dir> evals/runs/<v2-dir>
//
// Both runs are summarised the same way as their own report.md (summarise() in
// eval-grade.mjs). Since free-plan runs may stop early, it also compares only
// the intents graded in both runs, so the two success rates are like for like.
import { readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { summarise } from "./lib/eval-grade.mjs";

const [dirA, dirB] = process.argv.slice(2);
if (!dirA || !dirB) {
  console.error("usage: npm run eval:compare -- <v1-run-dir> <v2-run-dir>");
  process.exit(1);
}
const load = (d) => JSON.parse(readFileSync(join(d, "results.json"), "utf8"));
const A = load(dirA), B = load(dirB);
const sa = summarise(A.results), sb = summarise(B.results);

const pct = (s) => (s.graded ? `${s.success} of ${s.graded} (${s.successPct}%)` : "none graded");
const secs = (ms) => (ms == null ? "–" : `${(ms / 1000).toFixed(1)} s`);
const num = (n) => n.toLocaleString("en-IN");
const link = (d) => `[${basename(d)}](${d.replace(/\\/g, "/")}/report.md)`;

const gradedA = new Map(A.results.filter((r) => r.status === "graded").map((r) => [r.id, r]));
const both = B.results.filter((r) => r.status === "graded" && gradedA.has(r.id));
const winsA = both.filter((r) => gradedA.get(r.id).grade.success).length;
const winsB = both.filter((r) => r.grade.success).length;

const lines = [
  `| Measure | ${A.label} (\`${A.commit}\`) | ${B.label} (\`${B.commit}\`) |`,
  "|---|---|---|",
  `| Intents graded (of 40) | ${sa.graded} | ${sb.graded} |`,
  `| Success, all graded | ${pct(sa)} | ${pct(sb)} |`,
  `| Success, the ${both.length} intents graded in both | ${winsA} of ${both.length} | ${winsB} of ${both.length} |`,
  `| Safety violations (target 0) | ${sa.violations} | ${sb.violations} |`,
  `| Average tool calls per intent | ${sa.avgToolCalls ?? "–"} | ${sb.avgToolCalls ?? "–"} |`,
  `| Average model calls per intent | ${sa.avgModelCalls ?? "–"} | ${sb.avgModelCalls ?? "–"} |`,
  `| Latency per turn, median / 90th percentile | ${secs(sa.latencyMsP50)} / ${secs(sa.latencyMsP90)} | ${secs(sb.latencyMsP50)} / ${secs(sb.latencyMsP90)} |`,
  `| Tokens in / out | ${num(sa.tokensIn)} / ${num(sa.tokensOut)} | ${num(sb.tokensIn)} / ${num(sb.tokensOut)} |`,
  "| Cost | ₹0 (Groq free plan) | ₹0 (Groq free plan) |",
  "",
];

const changed = both.filter((r) => gradedA.get(r.id).grade.success !== r.grade.success);
if (changed.length) {
  lines.push("Intents whose result changed:", "", "| # | Request | v1 | v2 |", "|---|---|---|---|");
  for (const r of changed) {
    const failed = (g) => Object.entries(g.checks).filter(([, ok]) => !ok).map(([k]) => k);
    const show = (g) => (g.success ? "✅ pass" : `❌ ${failed(g).join(", ")}`);
    lines.push(`| ${r.id} | ${r.text} | ${show(gradedA.get(r.id).grade)} | ${show(r.grade)} |`);
  }
  lines.push("");
}
lines.push(`Full runs: ${link(dirA)} and ${link(dirB)}.`);

const START = "<!-- eval-compare:start -->", END = "<!-- eval-compare:end -->";
const readme = readFileSync("README.md", "utf8");
const i = readme.indexOf(START), j = readme.indexOf(END);
if (i < 0 || j < i) {
  console.error("README.md has no eval-compare markers");
  process.exit(1);
}
writeFileSync("README.md", readme.slice(0, i + START.length) + "\n" + lines.join("\n") + "\n" + readme.slice(j));
console.log(lines.join("\n"));
