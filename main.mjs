// Fastest Top-10 Word Frequency Sprint in Node.
//
// Single-pass byte scanner over the raw input Buffer with a custom
// open-addressing hash table keyed by (hash, offset, length) spans.
// Zero per-token string allocation: words are materialized only for the
// final top 10. Stdlib only, no dependencies.
//
// I/O contract (per bounty description):
//   - If /input contains *.in files, each /input/<id>.in is processed to
//     /output/<id>.out.
//   - Otherwise text is read from stdin and the result written to stdout.
//   - `node main.mjs <in> [out]` is also accepted as a convenience.
// Output: '<word> <count>' per line, count descending, then word
// lexicographically ascending; fewer than 10 distinct words -> all of them.
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';

export function top10(buf) {
  const n = buf.length;
  if (n === 0) return '';

  // Hash table, power-of-two capacity, linear probing, grow at 0.7 load.
  // Initial capacity ~n/12 (rounded up, clamped [1024, 262144]): large
  // enough that high-distinct inputs in the 0.76-3.95MB test range need
  // at most one rehash, small enough that zeroing the five typed arrays
  // does not hurt low-distinct inputs (blind n/4 presizing measured
  // +32% on vocab-10k/3.95MB; n/12 measured +4% there, ~0% on
  // 7-word/1.4MB and 30k-distinct prose/1.5MB, -40% on 88k-distinct/0.79MB).
  let cap = Math.min(262144, Math.max(1024, (n / 12) | 0));
  cap = 1 << (32 - Math.clz32(cap - 1)); // round up to a power of two
  let mask = cap - 1;
  let growAt = (cap * 7) / 10 | 0;
  let hashes = new Int32Array(cap);
  let offsets = new Uint32Array(cap);
  let lens = new Uint32Array(cap);
  let counts = new Uint32Array(cap);
  let slots = new Int32Array(cap); // occupied slot indices, for top-10 scan
  let distinct = 0;

  let i = 0;
  while (i < n) {
    let c = buf[i];
    if (c < 97 || c > 122) { i++; continue; } // separator (any non a-z byte)
    const start = i;
    let h = 5381;
    do {
      h = ((h << 5) + h + c) | 0; // djb2, incremental while scanning
      i++;
      if (i >= n) break;
      c = buf[i];
    } while (c >= 97 && c <= 122);
    const len = i - start;

    // Final mix so the low bits (used for indexing) are well distributed.
    h ^= h >>> 16;
    h = Math.imul(h, 0x45d9f3b);
    h ^= h >>> 16;

    let idx = h & mask;
    for (;;) {
      const cnt = counts[idx];
      if (cnt === 0) {
        if (distinct >= growAt) {
          // Grow: rehash occupied slots into a bigger table. Size it by
          // extrapolating the distinct-word density seen so far to the
          // whole input (target <=0.7 final load), at least x2 and at
          // most x4: a blind x4 overshoots when distinct lands just past
          // growAt, a blind x2 rehashes repeatedly on dense inputs.
          const target = (distinct * n / i) * 10 / 7;
          let ncap = cap << 1;
          while (ncap < target && ncap < (cap << 2)) ncap <<= 1;
          const nmask = ncap - 1;
          const nhashes = new Int32Array(ncap);
          const noffsets = new Uint32Array(ncap);
          const nlens = new Uint32Array(ncap);
          const ncounts = new Uint32Array(ncap);
          const nslots = new Int32Array(ncap);
          for (let s = 0; s < distinct; s++) {
            const os = slots[s];
            const oh = hashes[os];
            let ni = oh & nmask;
            while (ncounts[ni] !== 0) ni = (ni + 1) & nmask;
            nhashes[ni] = oh;
            noffsets[ni] = offsets[os];
            nlens[ni] = lens[os];
            ncounts[ni] = counts[os];
            nslots[s] = ni;
          }
          cap = ncap; mask = nmask; growAt = (cap * 7) / 10 | 0;
          hashes = nhashes; offsets = noffsets; lens = nlens;
          counts = ncounts; slots = nslots;
          idx = h & mask;
          continue;
        }
        hashes[idx] = h;
        offsets[idx] = start;
        lens[idx] = len;
        counts[idx] = 1;
        slots[distinct++] = idx;
        break;
      }
      if (hashes[idx] === h && lens[idx] === len) {
        const off = offsets[idx];
        let j = 0;
        while (j < len && buf[off + j] === buf[start + j]) j++;
        if (j === len) { counts[idx] = cnt + 1; break; }
      }
      idx = (idx + 1) & mask;
    }
  }

  if (distinct === 0) return '';

  // Bounded selection of the top 10, ordered count desc, word asc.
  // Full ordering is compared, so ties at the boundary are exact.
  const top = []; // slot indices, best first
  for (let s = 0; s < distinct; s++) {
    const idx = slots[s];
    const cnt = counts[idx];
    if (top.length === 10) {
      const worst = top[9];
      const wc = counts[worst];
      if (cnt < wc) continue;
      if (cnt === wc && compareSpans(buf, offsets[idx], lens[idx], offsets[worst], lens[worst]) >= 0) continue;
    }
    // Insertion position: first entry this candidate beats.
    let pos = top.length;
    while (pos > 0) {
      const other = top[pos - 1];
      const oc = counts[other];
      if (cnt > oc) { pos--; continue; }
      if (cnt === oc && compareSpans(buf, offsets[idx], lens[idx], offsets[other], lens[other]) < 0) { pos--; continue; }
      break;
    }
    top.splice(pos, 0, idx);
    if (top.length > 10) top.length = 10;
  }

  let out = '';
  for (let t = 0; t < top.length; t++) {
    const idx = top[t];
    out += buf.toString('ascii', offsets[idx], offsets[idx] + lens[idx]) + ' ' + counts[idx] + '\n';
  }
  return out;
}

// Lexicographic compare of two word spans in buf. Returns <0, 0, >0.
function compareSpans(buf, aOff, aLen, bOff, bLen) {
  const m = aLen < bLen ? aLen : bLen;
  for (let j = 0; j < m; j++) {
    const d = buf[aOff + j] - buf[bOff + j];
    if (d !== 0) return d;
  }
  return aLen - bLen;
}

function main() {
  const argIn = process.argv[2];
  if (argIn) {
    const out = top10(readFileSync(argIn));
    if (process.argv[3]) writeFileSync(process.argv[3], out);
    else process.stdout.write(out);
    return;
  }
  let files = null;
  try {
    files = readdirSync('/input').filter((f) => f.endsWith('.in'));
  } catch { files = null; }
  if (files && files.length > 0) {
    mkdirSync('/output', { recursive: true });
    for (const f of files) {
      const out = top10(readFileSync('/input/' + f));
      writeFileSync('/output/' + f.slice(0, -3) + '.out', out);
    }
    return;
  }
  process.stdout.write(top10(readFileSync(0)));
}

const entryName = process.argv[1] ? process.argv[1].split(/[\\/]/).pop() : '';
// Kit runs `node main.ts` (a shim importing this file), so argv[1] is
// main.ts there; accept both names. Importing top10 from a test/bench
// harness (argv[1] is that harness) must not run main().
if (entryName === 'main.mjs' || entryName === 'main.ts') main();
