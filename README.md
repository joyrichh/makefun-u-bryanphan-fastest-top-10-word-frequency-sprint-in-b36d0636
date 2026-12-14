# SpanHash Top-10 — word frequency at byte speed

[![Fastest Top-10 Word Frequency Sprint in Node competition](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![Current rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/joyrichh/makefun-u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![Reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/joyrichh/makefun-u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Entry for the make.fun bounty
[Fastest Top-10 Word Frequency Sprint in Node](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636):
read lowercase `a-z` words separated by whitespace, print the 10 most
frequent as `<word> <count>`, count descending then word lexicographically
ascending. Lowest total CPU wins, so the whole design is about not doing
work per token.

## How it is fast

The obvious implementation — `readFileSync().toString().split(/\s+/)` plus a
`Map` — allocates one string per token and hashes strings. This entry never
materializes a word until the final top 10:

- **Single-pass byte scanner** over the raw input `Buffer`. A word is a run
  of `a-z` bytes; every other byte is a separator.
- **Incremental djb2 hash** computed while scanning, with a final integer
  mix so the low bits used for table indexing are well distributed.
- **Custom open-addressing hash table** (power-of-two capacity, linear
  probing, grows ×2 at 0.7 load) keyed by `(hash, offset, length)` spans
  into the input buffer. Hash, offset, length and count live in parallel
  typed arrays; collisions are resolved by comparing spans byte-wise.
  Zero per-token allocation, zero string hashing.
- **Bounded top-10 selection** over the occupied-slot list with the full
  ordering (count desc, word asc) compared at the boundary, so ties for
  10th place are resolved exactly — no full sort of distinct words.
- Only the ≤10 winning words are turned into strings, in one output write.

Node.js standard library only, no dependencies.

## Running it

```
node main.mjs < sample.txt
```

If `/input` contains `*.in` files, each `/input/<id>.in` is processed to
`/output/<id>.out` instead. `node main.mjs <in> [out]` also works.

Example:

```
$ printf 'the quick brown fox jumps over the lazy dog the fox\n' | node main.mjs
the 3
fox 2
brown 1
dog 1
jumps 1
lazy 1
over 1
quick 1
```

## Verification

- Differential-tested against a naive `split` + `Map` reference on 2,700+
  randomized corpora (tie-heavy vocabularies, fewer than 10 distinct words,
  empty input, long words, every whitespace kind, huge counts): 0 mismatches.
- Benchmarked against the naive baseline on a ≥50 MB synthetic corpus;
  the byte scanner is multiple times faster end to end.
