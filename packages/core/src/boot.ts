import {
	initSync,
	Speller,
} from "../../../crates/orthokit-wasm/pkg/orthokit_wasm.js";
import { createEngine } from "./engine.ts";
import { loadBytes, loadDictionary } from "./load.ts";
import type { InitRequest } from "./rpc.ts";
import type { Engine } from "./types.ts";

const measure = (name: string, start: number) =>
	performance.measure(`orthokit:${name}`, { start, end: performance.now() });

/**
 * Fetches the .wasm and every dictionary in parallel, compiles the module, then builds
 * the Spellers. Each phase leaves a `performance` measure named `orthokit:<phase>`.
 */
export async function bootEngine(init: InitRequest): Promise<Engine> {
	const fetchStart = performance.now();
	const [wasmBytes, dictionaries] = await Promise.all([
		loadBytes(init.wasm),
		Promise.all(init.dictionaries.map(loadDictionary)),
	]);
	measure("fetch", fetchStart);

	const compileStart = performance.now();
	initSync({ module: await WebAssembly.compile(wasmBytes) });
	measure("instantiate", compileStart);

	const buildStart = performance.now();
	const engine = createEngine({ Speller }, dictionaries, init.personal);
	measure("build", buildStart);
	return engine;
}
