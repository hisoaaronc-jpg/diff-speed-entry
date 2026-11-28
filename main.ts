// main.ts — the program the harness runs. Reads every case from the
// input directory's cases.json, answers each with solve.js's run, and
// writes the answers, in the cases' order, to the output directory's
// answers.json. In the grading container the input directory is /input
// and the output directory is /output; outside a container the
// MAKEFUN_INPUT_DIR and MAKEFUN_OUTPUT_DIR environment variables stand
// in for them.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setFlagsFromString } from "node:v8";

setFlagsFromString("--no-incremental-marking");

const { run } = await import("./solve.js");

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

const cases = JSON.parse(readFileSync(join(inputDir, "cases.json"), "utf8"));
const answers = new Array(cases.length);
for (let i = 0; i < cases.length; i++) {
  answers[i] = run(cases[i].input);
}
writeFileSync(join(outputDir, "answers.json"), JSON.stringify(answers));
