# Benchmarks

`mise run bench` builds the wasm, fetches the pt-BR dictionary and prints one JSON line.
`mise run check-size` fails when the gzipped `.wasm` is over 300,000 bytes (gzip level 9). CI runs it.

`mise run bench:browser` measures `@orthokit/core` in Chromium at 1× and 4× CPU and prints one JSON line (see [Browser bench](#browser-bench)). It is local only, not in CI.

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

## Browser bench

`mise run bench:browser` builds the wasm and `packages/core/dist`, serves them with `packages/core/e2e/server.ts` (br or gzip when accepted, `Cache-Control: no-store`), and drives Chromium with Playwright. It prints one JSON line to stdout and progress to stderr; `mise run -o interleave bench:browser 2>/dev/null` keeps stdout clean for redirecting.

Run recorded here: 2026-12-19, the `.wasm` with the same SHA-256 as above (`1dd4ab29...`), Apple M5 (10 cores, 16 GiB), Darwin 27.2.0 arm64, Node v26.15.1, Chromium 161.0.8219.4 (`channel: "chromium"`, new headless), Playwright 1.66.1, 1-minute load average 1.7 (other work was running). A second run the same afternoon agreed within 10% on every p50 and p95 below, except sub-millisecond figures that differed by 0.1 ms. One worker paragraph max was 2.6 ms against 0.9 ms here, a single outlier call.

### Where the throttle lands

CDP `Emulation.setCPUThrottlingRate` does not reach a dedicated worker. The same 3×10⁷-iteration loop, median of 3, in the page and in a plain worker:

| Rate | Main thread | Worker   | Main slowdown | Worker slowdown |
| ---- | ----------- | -------- | ------------- | --------------- |
| 1×   | 118.3 ms    | 118.0 ms | 1.00          | 1.00            |
| 4×   | 486.9 ms    | 124.5 ms | 4.12          | 1.06            |
| 6×   | 731.1 ms    | 124.5 ms | 6.18          | 1.06            |

So the 4× rows run the same engine inline on the throttled main thread (`createSpellchecker({ worker: false })`) as a proxy for a worker on a 4× slower CPU. The 1× rows run both, to show the proxy is fair.

### Results

Paragraph: `packages/core/test/fixtures/paragraph.txt`, 206 words, 3 typos. 10k words: the paragraph's words cycled to 10,000. Suggest: the 19 words of `bench/real-typos.txt`, limit 5 (default), 190 timed calls.

| Row (mode, CPU)  | Ready p50 (p95)  | Paragraph p50 / p95 / max | 10k words p50 / max | Suggest p50 / p95 / max | Long tasks / lags over 50 ms |
| ---------------- | ---------------- | ------------------------- | ------------------- | ----------------------- | ---------------------------- |
| worker, 1×       | 69.8 (73.3) ms   | 0.4 / 0.6 / 0.9 ms        | 12.5 / 12.9 ms      | 5.8 / 11.5 / 12.2 ms    | 0 / 0                        |
| inline proxy, 1× | 67.1 (68.1) ms   | 0.4 / 0.6 / 0.7 ms        | 12.4 / 12.5 ms      | 5.8 / 11.4 / 12.0 ms    | 0 / 1                        |
| inline proxy, 4× | 234.1 (244.6) ms | 1.2 / 2.2 / 3.7 ms        | 49.0 / 49.9 ms      | 22.5 / 45.5 / 47.8 ms   | 0 / 1                        |

Proxy against worker at 1×: paragraph p50 ratio 1.00, suggest p50 ratio 1.00, suggest p95 ratio 0.99. The worker adds no measurable overhead per call here, so the inline numbers stand for the worker's compute.

Cold start to `ready` (a fresh browser context each run, 5 runs, fetch of the worker, the `.wasm` and the pt-BR dictionary included). A page cannot read a worker's performance entries, so the breakdown comes from the inline rows, which run the same boot code (`orthokit:fetch`, `orthokit:instantiate` and `orthokit:build` measures):

| Row              | Ready p50 | Fetch .wasm and dictionary | Compile and instantiate .wasm | Build the pt-BR `Speller` |
| ---------------- | --------- | -------------------------- | ----------------------------- | ------------------------- |
| worker, 1×       | 69.8 ms   | not visible                | not visible                   | not visible               |
| inline proxy, 1× | 67.1 ms   | 20.8 ms                    | 0.6 ms                        | 45.3 ms                   |
| inline proxy, 4× | 234.1 ms  | 49.8 ms                    | 1.2 ms                        | 182.0 ms                  |

The worker's `ready` is within 4% of the inline one at 1×, so its time is the same three phases plus a worker start of about 3 ms (inferred from the difference, not measured). The inline rows block the main thread during boot by design: the 10 ms interval probe sees one lag over 50 ms in each (the 4× build alone is 182 ms). Chromium's Long Task API reported none for that boot, so the interval probe is the one that catches it, which is why both probes run. The worker row has neither.

### Against the Phase 2 targets

| Target (Chromium, 4× CPU)              | Measured                                                                                                                    | Result |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------ |
| Paragraph check under 16 ms            | p95 2.2 ms, max 3.7 ms                                                                                                      | met    |
| Suggest p95 under 100 ms               | p95 45.5 ms, max 47.8 ms                                                                                                    | met    |
| 10,000 words, no main-thread long task | 0 long tasks with the worker; the Playwright e2e asserts it with a canary, in Chromium and WebKit locally and Firefox in CI | met    |

The PoC measured suggest p95 52 ms at 4× with the speed build; this build, which keeps the same wasm, gave 45.5 ms. Firefox has no numbers: it does not launch on this machine, and CI runs only the functional e2e.

### Method

- Each row opens a new browser context per cold-start run (5) and one more for the session (1 warm-up call, then 50 paragraph checks, 1 warm-up and 5 checks of 10,000 words, 1 untimed suggest pass then 10 timed passes of the 19 typos). Round trips are timed in the page around the `await`, so they include the RPC. Percentiles are nearest rank. Suggest has 190 samples, so its p95 is the 181st. The 19-sample pass of the PoC would make p95 equal to max.
- The throttle is set on the CDP session before navigation, so load and boot are throttled too. The busy-loop table above is the proof it applied, and that it did not reach the worker.
- A 10 ms interval and the Long Task API watch the main thread for the whole session (boot included). The e2e test also runs a canary, a deliberate 100 ms block that both probes must see.
- The script checks that the paragraph row flags exactly `excessão`, `concerteza` and `ortogafia`, and prints the SHA-256 of the `.wasm`, the paragraph and `real-typos.txt`. `real-typos.txt` is the PoC file, copied unchanged.
- The compression of the static server is warmed with one unmeasured page load before the first measured one.
