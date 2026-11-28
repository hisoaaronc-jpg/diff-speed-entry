// main.ts — the program the harness runs. Reads every case from
// /input/cases.json, answers each with solve.js's run, and writes the
// answers, in the cases' order, to /output/answers.json.
import { readFileSync, writeFileSync } from "node:fs";
import { setFlagsFromString } from "node:v8";

setFlagsFromString("--no-incremental-marking");

const { run } = await import("./solve.js");

const cases = JSON.parse(readFileSync("/input/cases.json", "utf8"));
const answers = new Array(cases.length);
for (let i = 0; i < cases.length; i++) {
  answers[i] = run(cases[i].input);
}
writeFileSync("/output/answers.json", JSON.stringify(answers));
