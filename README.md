[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/hisoaaronc-jpg/diff-speed-entry/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/hisoaaronc-jpg/diff-speed-entry/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

# Diff two texts faster

A fast drop-in replacement for makefun-diff 1.0.0: for a case's input
`{ old, new }` it returns make.fun's own patch of the two texts, exactly as
the reference program does, in less CPU time.

## How it works

- `solve.js` is a dependency-free ES module exporting `run(input)`.
  `main.ts` is the harness driver: it reads `/input/cases.json`, answers
  each case with `run`, and writes `/output/answers.json`.
- Lines are cut after every `\n` (a `\r` stays part of its line; a last
  line without `\n` is still a line) and interned to small integers
  through one `Map`, so the search compares numbers, not strings.
- The edit script keeps the common prefix of lines, then the common
  suffix of the rest. Between them runs Myers's greedy forward search:
  on each diagonal it keeps the path reaching furthest into the old
  text, prefers the deletion when a deletion and an insertion reach the
  same point, never steps past either text's end, and follows every run
  of equal lines as far as it goes. The frontier is kept in `Int32Array`
  snapshots (one per edit depth, storing x + 1 so a zeroed array reads
  as "unreachable"), and the winning path is walked back with the same
  choice rule, reproducing the reference script exactly.
- The patch is rendered in makefun-diff's format: the
  `makefun-diff/1 old=N new=M hunks=H deleted=D inserted=I` header, then
  per hunk an `@ os ol ns nl` line and one line per covered line (`=`
  kept, `-` deleted, `+` inserted), deletions before insertions inside a
  run, up to 3 kept lines of context around a run, runs at most 6 kept
  lines apart sharing a hunk, and a `%` line after any line whose text
  ends without a newline.

Verified against the reference program on the kit's practice set
(byte-for-byte) and on thousands of generated differential cases.
