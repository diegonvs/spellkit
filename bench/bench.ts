// Prints one JSON line. Run with `mise run bench`, which builds the wasm and fetches the dictionary first.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import os from "node:os";
import {
	initSync,
	Speller,
} from "../crates/orthokit-wasm/pkg/orthokit_wasm.js";
import { WASM_PATH, wasmSizes } from "./size.ts";

const repo = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, repo));
const sha256 = (bytes: Uint8Array) =>
	createHash("sha256").update(bytes).digest("hex");
const run = (cmd: string, ...args: string[]) => {
	try {
		return execFileSync(cmd, args, {
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		}).trim();
	} catch {
		return null;
	}
};

const LOAD_RUNS = 10;
const CHECK_PASSES = 5;
const CHECK_MIN_WORDS_PER_PASS = 10_000;

const round = (x: number, digits = 3) =>
	Math.round(x * 10 ** digits) / 10 ** digits;
const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);
const median = (xs: number[]) => {
	const s = sorted(xs);
	const at = (i: number) => s[i] as number;
	const mid = s.length >> 1;
	return s.length % 2 ? at(mid) : (at(mid - 1) + at(mid)) / 2;
};
// Nearest rank: the ceil(p * n)-th smallest sample.
const percentile = (xs: number[], p: number) =>
	sorted(xs)[Math.max(0, Math.ceil(p * xs.length) - 1)] as number;

const wasmBytes = readFileSync(WASM_PATH);
const affBytes = read(".cache/dicts/pt-BR/index.aff");
const dicBytes = read(".cache/dicts/pt-BR/index.dic");
const tsvBytes = read("crates/orthokit-wasm/tests/quality-pt-br.tsv");
const aff = affBytes.toString("utf8");
const dic = dicBytes.toString("utf8");
const rows = tsvBytes
	.toString("utf8")
	.split("\n")
	.filter((line) => line !== "")
	.map((line) => {
		const [word, expected] = line.split("\t") as [string, string];
		return { word, parts: expected.split("|").flatMap((e) => e.split(" ")) };
	});

const wasm = initSync({ module: wasmBytes });
const memory = { beforeBuildBytes: wasm.memory.buffer.byteLength } as Record<
	string,
	number
>;

const buildMs: number[] = [];
let speller: Speller | undefined;
for (let i = 0; i < LOAD_RUNS; i++) {
	speller?.free();
	const start = performance.now();
	speller = new Speller(aff, dic);
	buildMs.push(performance.now() - start);
	if (i === 0) memory.afterFirstBuildBytes = wasm.memory.buffer.byteLength;
}
memory.afterAllBuildsBytes = wasm.memory.buffer.byteLength;
if (!speller) throw new Error("no speller");
const checker = speller;

const misspellings = rows.map((r) => r.word);
const expectedWords = rows.flatMap((r) => r.parts);

function timeChecks(words: string[]) {
	const repeats = Math.ceil(CHECK_MIN_WORDS_PER_PASS / words.length);
	const pass = () => {
		let accepted = 0;
		for (let r = 0; r < repeats; r++) {
			for (const word of words) accepted += Number(checker.check(word));
		}
		return accepted;
	};
	pass();
	const ms: number[] = [];
	let accepted = 0;
	for (let i = 0; i < CHECK_PASSES; i++) {
		const start = performance.now();
		accepted = pass();
		ms.push(performance.now() - start);
	}
	const wordsPerPass = repeats * words.length;
	return {
		distinctWords: words.length,
		wordsPerPass,
		passes: CHECK_PASSES,
		medianMsPerPass: round(median(ms)),
		minMsPerPass: round(Math.min(...ms)),
		maxMsPerPass: round(Math.max(...ms)),
		nsPerWord: round((median(ms) * 1e6) / wordsPerPass, 1),
		acceptedPerPass: accepted,
	};
}
const check = {
	misspellings: timeChecks(misspellings),
	expectedWords: timeChecks(expectedWords),
};

const flagged = misspellings.filter((w) => !checker.check(w));
for (const word of flagged) checker.suggest(word, 3);
const suggestMs: number[] = [];
let withoutSuggestions = 0;
for (const word of flagged) {
	const start = performance.now();
	const out = checker.suggest(word, 3);
	suggestMs.push(performance.now() - start);
	if (out.length === 0) withoutSuggestions++;
}

const lock = read("Cargo.lock").toString("utf8");
const locked = (name: string) =>
	lock.match(new RegExp(`name = "${name}"\\nversion = "([^"]+)"`))?.[1];

console.log(
	JSON.stringify({
		machine: {
			cpu: (os.cpus()[0] as os.CpuInfo).model,
			cores: os.cpus().length,
			memGiB: round(os.totalmem() / 2 ** 30, 1),
			os: `${os.type()} ${os.release()} ${os.arch()}`,
			loadAvg1m: round(os.loadavg()[0] as number, 2),
		},
		tools: {
			node: process.version,
			rustc: run("rustc", "-V"),
			cargo: run("cargo", "-V"),
			wasmPack: run("wasm-pack", "--version"),
			wasmOpt: run("wasm-opt", "--version"),
			spellbook: locked("spellbook"),
			wasmBindgen: locked("wasm-bindgen"),
			foldhash: locked("foldhash"),
			commit: run("git", "rev-parse", "--short", "HEAD"),
		},
		fixtures: {
			wasmSha256: sha256(wasmBytes),
			affSha256: sha256(affBytes),
			dicSha256: sha256(dicBytes),
			qualitySetSha256: sha256(tsvBytes),
		},
		wasm: wasmSizes(wasmBytes),
		build: {
			runs: LOAD_RUNS,
			firstMs: round(buildMs[0] as number),
			medianMs: round(median(buildMs)),
			minMs: round(Math.min(...buildMs)),
			maxMs: round(Math.max(...buildMs)),
			allMs: buildMs.map((x) => round(x)),
		},
		memory,
		check,
		suggest: {
			limit: 3,
			samples: flagged.length,
			p50Ms: round(percentile(suggestMs, 0.5)),
			p95Ms: round(percentile(suggestMs, 0.95)),
			maxMs: round(Math.max(...suggestMs)),
			withoutSuggestions,
		},
	}),
);
