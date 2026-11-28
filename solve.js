// solve.js — a fast line differ that answers exactly like makefun-diff 1.0.0.
//
// Written from the published patch rule:
//   * A text is cut into lines after every "\n" (a "\r" belongs to its line);
//     a final line without "\n" is still a line. Lines are equal only when
//     every code unit matches, trailing newline included.
//   * The edit script keeps the common prefix of lines, then the common
//     suffix of what is left. Between them, Myers's greedy forward search:
//     on each diagonal keep the path reaching furthest into the old text;
//     when a deletion and an insertion reach the same point, keep the
//     deletion's path; never step past either text's end; follow every run
//     of equal lines as far as it goes; the first path reaching both ends
//     is the script.
//   * The patch is the header line
//       makefun-diff/1 old=N new=M hunks=H deleted=D inserted=I
//     then per hunk a line "@ os ol ns nl" and one line per covered line,
//     "=" kept, "-" deleted, "+" inserted. Inside one run of changes the
//     deletions print before the insertions; a run shows up to 3 kept lines
//     before and after it; two runs at most 6 kept lines apart share a hunk.
//     A line whose text ends without a newline is written with one, then a
//     line "%". Identical texts are the header line alone.
//
// Implementation notes: lines are interned to small integers through one
// Map so the search compares numbers, and the search keeps its frontier in
// Int32Array snapshots (one per edit depth) so the winning path can be
// walked back exactly as the forward pass chose it.

// Cut a text into lines, each keeping its trailing "\n" when it has one.
function splitLines(text) {
  const lines = [];
  let start = 0;
  let idx = text.indexOf("\n", 0);
  while (idx !== -1) {
    lines.push(text.slice(start, idx + 1));
    start = idx + 1;
    idx = text.indexOf("\n", start);
  }
  if (start < text.length) lines.push(text.slice(start));
  return lines;
}

// Myers greedy search over the middle slices A (length N) and B (length M).
// Appends the edit script to `out` as op codes: 0 kept, 1 deleted, 2 inserted.
// Snapshots store x + 1 per diagonal so a zeroed Int32Array already reads
// as "unreachable" (0) everywhere and needs no filling pass.
function myersMiddle(A, N, B, M, out) {
  const snaps = [];
  let vPrev = null;
  let foundD = -1;

  for (let d = 0; d <= N + M; d++) {
    const v = new Int32Array(2 * d + 1);
    if (d === 0) {
      let x = 0;
      let y = 0;
      while (x < N && y < M && A[x] === B[y]) {
        x++;
        y++;
      }
      v[0] = x + 1;
      if (x >= N && y >= M) foundD = 0;
    } else {
      const poff = d - 1;
      for (let k = -d; k <= d; k += 2) {
        // Candidate landings before the snake, in stored (x + 1) units:
        // a deletion steps right from diagonal k-1, an insertion steps
        // down from diagonal k+1. The larger landing wins; a tie keeps
        // the deletion. A step is offered only while the text it
        // consumes still has a line left.
        let best = 0;
        if (k > -d) {
          const spx = vPrev[k - 1 + poff];
          if (spx > 0 && spx - 1 < N) best = spx + 1;
        }
        if (k < d) {
          const spx = vPrev[k + 1 + poff];
          if (spx > 0 && spx - 1 - (k + 1) < M && spx > best) best = spx;
        }
        if (best === 0) continue;
        let x = best - 1;
        let y = x - k;
        while (x < N && y < M && A[x] === B[y]) {
          x++;
          y++;
        }
        v[k + d] = x + 1;
        if (x >= N && y >= M) {
          foundD = d;
          break;
        }
      }
    }
    snaps.push(v);
    vPrev = v;
    if (foundD >= 0) break;
  }

  // Walk the winning path back from (N, M), re-applying the same choice
  // rule at each depth so the script is the one the forward pass picked.
  const rev = [];
  let x = N;
  let y = M;
  for (let d = foundD; d >= 1; d--) {
    const k = x - y;
    const prev = snaps[d - 1];
    const poff = d - 1;
    let xDel = -1;
    let pDel = -1;
    let xIns = -1;
    let pIns = -1;
    if (k > -d) {
      const spx = prev[k - 1 + poff];
      if (spx > 0 && spx - 1 < N) {
        xDel = spx;
        pDel = spx - 1;
      }
    }
    if (k < d) {
      const spx = prev[k + 1 + poff];
      if (spx > 0 && spx - 1 - (k + 1) < M) {
        xIns = spx - 1;
        pIns = spx - 1;
      }
    }
    let prevX;
    let prevY;
    let startX;
    let startY;
    if (xDel >= xIns) {
      prevX = pDel;
      prevY = prevX - (k - 1);
      startX = prevX + 1;
      startY = prevY;
      while (x > startX && y > startY) {
        rev.push(0);
        x--;
        y--;
      }
      rev.push(1);
    } else {
      prevX = pIns;
      prevY = prevX - (k + 1);
      startX = prevX;
      startY = prevY + 1;
      while (x > startX && y > startY) {
        rev.push(0);
        x--;
        y--;
      }
      rev.push(2);
    }
    x = prevX;
    y = prevY;
  }
  while (x > 0 && y > 0) {
    rev.push(0);
    x--;
    y--;
  }
  for (let i = rev.length - 1; i >= 0; i--) out.push(rev[i]);
}

// Append one covered line to the patch parts.
function emitLine(parts, mark, line) {
  if (line.charCodeAt(line.length - 1) === 10) {
    parts.push(mark + line);
  } else {
    parts.push(mark + line + "\n%\n");
  }
}

export function run(input) {
  const oldLines = splitLines(input.old);
  const newLines = splitLines(input.new);
  const n = oldLines.length;
  const m = newLines.length;

  // Intern every distinct line to an integer id, shared by both texts.
  const ids = new Map();
  let nextId = 0;
  const a = new Int32Array(n);
  const b = new Int32Array(m);
  for (let i = 0; i < n; i++) {
    const s = oldLines[i];
    let id = ids.get(s);
    if (id === undefined) {
      id = nextId++;
      ids.set(s, id);
    }
    a[i] = id;
  }
  for (let i = 0; i < m; i++) {
    const s = newLines[i];
    let id = ids.get(s);
    if (id === undefined) {
      id = nextId++;
      ids.set(s, id);
    }
    b[i] = id;
  }

  // Common prefix, then common suffix of the lines left.
  const minNM = n < m ? n : m;
  let p = 0;
  while (p < minNM && a[p] === b[p]) p++;
  let s = 0;
  while (s < minNM - p && a[n - 1 - s] === b[m - 1 - s]) s++;

  const N = n - p - s;
  const M = m - p - s;

  // The full op stream: prefix keeps, middle script, suffix keeps.
  const ops = [];
  for (let i = 0; i < p; i++) ops.push(0);
  if (N === 0) {
    for (let j = 0; j < M; j++) ops.push(2);
  } else if (M === 0) {
    for (let i = 0; i < N; i++) ops.push(1);
  } else {
    myersMiddle(a.subarray(p, n - s), N, b.subarray(p, m - s), M, ops);
  }
  for (let i = 0; i < s; i++) ops.push(0);

  let deleted = 0;
  let inserted = 0;
  for (let i = 0; i < ops.length; i++) {
    if (ops[i] === 1) deleted++;
    else if (ops[i] === 2) inserted++;
  }

  // Change runs: maximal stretches of non-kept ops, as [start, end).
  const runs = [];
  for (let i = 0; i < ops.length; ) {
    if (ops[i] === 0) {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < ops.length && ops[j] !== 0) j++;
    runs.push([i, j]);
    i = j;
  }

  const header = (h) =>
    "makefun-diff/1 old=" + n + " new=" + m + " hunks=" + h +
    " deleted=" + deleted + " inserted=" + inserted + "\n";

  if (runs.length === 0) return header(0);

  // Group runs into hunks: a run takes up to 3 kept lines of context on
  // each side; runs whose gap is at most 6 kept lines merge into one hunk.
  const hunks = [];
  {
    let hStart = -1;
    let hEnd = -1;
    let prevRunEnd = 0;
    for (let r = 0; r < runs.length; r++) {
      const [rs, re] = runs[r];
      const nextStart = r + 1 < runs.length ? runs[r + 1][0] : ops.length;
      const ctxAfter = Math.min(3, nextStart - re);
      if (hStart === -1) {
        hStart = rs - Math.min(3, rs - prevRunEnd);
        hEnd = re + ctxAfter;
      } else if (rs - prevRunEnd <= 6) {
        hEnd = re + ctxAfter;
      } else {
        hunks.push([hStart, hEnd]);
        hStart = rs - Math.min(3, rs - prevRunEnd);
        hEnd = re + ctxAfter;
      }
      prevRunEnd = re;
    }
    hunks.push([hStart, hEnd]);
  }

  const parts = [header(hunks.length)];
  let oi = 0; // old lines consumed so far
  let ni = 0; // new lines consumed so far
  let cursor = 0; // op index walked so far

  for (const [hs, he] of hunks) {
    // Advance the line counters over the ops before this hunk.
    while (cursor < hs) {
      if (ops[cursor] !== 2) oi++;
      if (ops[cursor] !== 1) ni++;
      cursor++;
    }
    let ol = 0;
    let nl = 0;
    for (let i = hs; i < he; i++) {
      if (ops[i] !== 2) ol++;
      if (ops[i] !== 1) nl++;
    }
    parts.push("@ " + (oi + 1) + " " + ol + " " + (ni + 1) + " " + nl + "\n");

    // Emit the hunk's lines; inside one run, deletions before insertions.
    let delBuf = [];
    let insBuf = [];
    const flush = () => {
      for (const t of delBuf) emitLine(parts, "-", t);
      for (const t of insBuf) emitLine(parts, "+", t);
      delBuf = [];
      insBuf = [];
    };
    while (cursor < he) {
      const op = ops[cursor];
      if (op === 0) {
        flush();
        emitLine(parts, "=", oldLines[oi]);
        oi++;
        ni++;
      } else if (op === 1) {
        delBuf.push(oldLines[oi]);
        oi++;
      } else {
        insBuf.push(newLines[ni]);
        ni++;
      }
      cursor++;
    }
    flush();
  }

  return parts.join("");
}
