# Benchmarks

`mise run bench` builds the wasm, fetches the pt-BR dictionary and prints one JSON line.
`mise run check-size` fails when the gzipped `.wasm` is over 300,000 bytes (gzip level 9). CI runs it.

These numbers track regressions. They are not a comparison with other spellcheckers.

## Run recorded here

One run on 2026-12-19 of the `.wasm` with SHA-256 `1dd4ab2964f800ed46e2e82c8aee28dec92e9f20cc4bf3bb37d7eed108974d23`. `mise run bench` prints the hash of the build it measures, so a later run shows whether it measured the same binary. A second run of the same binary agreed within 2%.

| Item       | Value                                                                                                                               |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Machine    | Apple M5, 10 cores, 16 GiB, Darwin 27.2.0 arm64, 1-minute load average 1.4 (other work was running)                                 |
| Tools      | Node v26.15.1, rustc 1.100.1, wasm-pack 0.15.2 with its wasm-opt version 130, wasm-bindgen 0.2.130, spellbook 0.4.2, foldhash 0.2.0 |
| Dictionary | dictionary-pt 4.0.0 (VERO pt-BR), `.aff` and `.dic` hashes pinned in `scripts/dicts.json`                                           |
| Word set   | `crates/orthokit-wasm/tests/quality-pt-br.tsv`, 129 rows (same SHA-256 as the PoC set)                                              |

| Measurement                                                       | Result                                                      | PoC (speed build)                                      |
| ----------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------ |
| `.wasm` raw                                                       | 302,150 B                                                   | 319,606 B                                              |
| `.wasm` gzip -9                                                   | 107,058 B                                                   | 114,373 B                                              |
| `.wasm` brotli q11                                                | 83,035 B                                                    | 87,202 B                                               |
| Build the pt-BR `Speller`, median of 10                           | 33.7 ms (min 33.4, max 47.1)                                | 35.3 ms (min 35.1, max 48.7)                           |
| First build, reported on its own                                  | 47.1 ms                                                     | 48.7 ms                                                |
| wasm memory before the build                                      | 1,114,112 B (1.06 MiB)                                      | 1,114,112 B                                            |
| wasm memory after the build                                       | 24,313,856 B (23.2 MiB), unchanged after 10 builds          | 24,313,856 B                                           |
| `check`, the 129 misspellings                                     | 4,395 ns/word (9 of the 129 are accepted by the dictionary) | 4,819 ns/word on 1,000 typos                           |
| `check`, the 134 words of the expected corrections (128 distinct) | 535 ns/word, all accepted                                   | 145 ns/word on 10,000 dictionary stems                 |
| `suggest` (limit 3), the 120 rejected misspellings                | p50 4.8 ms, p95 11.9 ms, max 87.8 ms                        | p50 6.2, p95 12.1, max 14.8 ms on 20 hand-picked typos |

## Method

- Size: `gzipSync` level 9 and `brotliCompressSync` quality 11 on `crates/orthokit-wasm/pkg/orthokit_wasm_bg.wasm`, the file wasm-pack writes after `wasm-opt -O3`.
- Build time: 10 fresh `new Speller(aff, dic)` calls in one process. The previous one is freed first. The median, min and max cover all 10, and the first is repeated on its own because it also pays for growing the wasm memory.
- Memory: `wasm.memory.buffer.byteLength` after `initSync`, after the first build and after the tenth.
- `check`: one warm-up pass, then 5 timed passes, median reported. Each pass repeats the word list until it holds at least 10,000 calls, so the timer resolution does not matter. Misspellings and expected words are timed separately because they take different paths. Expected words with several alternatives or spaces (`de repente`) are split into single words.
- `suggest`: one warm-up pass, then one timed call per word, limit 3, nearest-rank percentiles. Only misspellings that `check` rejects are used, since those are the words an editor asks about. Two of the 120 have no suggestion, as in the PoC.
- The script confirms the work happened: it prints the accepted count per pass (702 = 9 accepted misspellings times 78 repeats; 10,050 = every expected word accepted).

## Gaps against the PoC

The size, build and misspelling `check` numbers are within 10% of the PoC, all on the faster side. The two rows that differ by more than 20% compare different workloads and are explained below. Same-machine control: the PoC fixtures (`correct.txt`, `typos.txt`, `hand-typos.txt`) run through this build with the PoC method gave `check` 131 ns/word on dictionary stems, 4,421 ns/word on typos and `suggest` p50 5.7, p95 11.2, max 13.8 ms. That is 7 to 9% below the PoC for each, so the code in the crate is not slower than the PoC wrapper.

- Size is 5 to 6% smaller. Likely causes (not isolated): the PoC wrapper also exported `check_all`, this crate builds Spellbook without its default hasher feature, and wasm-pack runs wasm-opt 130 where the PoC ran 132.
- `check` on expected words is 3.7 times the PoC's 145 ns, which is a different workload and not a slowdown. The PoC list is 10,000 words that appear verbatim as stems in the `.dic`, where a lookup costs about 43 ns. The expected corrections include inflected forms (`quiseram`, `idolatrada`, `papéis`): 35 of the 128 single-word expected corrections are not stems, and each needs affix stripping at about 2 µs. The weighted mix is (93 × 43 + 35 × 1,987) / 128 ≈ 574 ns, close to the 535 ns measured. The per-word figures came from a separate one-off timing of each word, not from `bench.ts`.
- `suggest` is not comparable with the PoC row, which used 20 long hand-picked typos. The 129-row set has shorter words, which likely explains the lower p50 (a guess, not isolated). The max of 87.8 ms is one long garbled word, matching the PoC's long-tail finding (up to 150 ms on garbled words).
- The PoC numbers come from `poc/results/wasm.json` (speed profile, Node 24.14.1, same machine model). This run used Node 26.15.1.
