import { bootEngine } from "./boot.ts";
import {
	connect,
	createPortPair,
	type InitRequest,
	type Port,
	serve,
} from "./rpc.ts";
import type {
	DictionarySource,
	Source,
	Spellchecker,
	SpellcheckerOptions,
} from "./types.ts";

export type {
	DictionarySource,
	Engine,
	Misspelling,
	SkipRule,
	Source,
	Spellchecker,
	SpellcheckerOptions,
} from "./types.ts";

/**
 * A URL does not survive `postMessage`, and a relative string would resolve against
 * the worker's script URL instead of the page that wrote it.
 */
function forWorker(source: Source, transfer: Set<ArrayBuffer>): Source {
	if (source instanceof ArrayBuffer) {
		transfer.add(source);
		return source;
	}
	if (source instanceof URL) return source.href;
	if (typeof source === "string" && typeof location !== "undefined") {
		return new URL(source, location.href).href;
	}
	return source;
}

function initRequest(
	{ dictionaries, personal = [], wasm }: SpellcheckerOptions,
	worker: boolean,
): [InitRequest, Transferable[]] {
	const transfer = new Set<ArrayBuffer>();
	const wire = (source: Source) =>
		worker ? forWorker(source, transfer) : source;
	const wasmSource =
		wasm ?? new URL("./orthokit_wasm_bg.wasm", import.meta.url);
	const request: InitRequest = {
		dictionaries: dictionaries.map(
			({ lang, aff, dic }): DictionarySource => ({
				lang,
				aff: wire(aff),
				dic: wire(dic),
			}),
		),
		personal,
		wasm: wire(wasmSource) as InitRequest["wasm"],
	};
	return [request, [...transfer]];
}

export function createSpellchecker(options: SpellcheckerOptions): Spellchecker {
	const useWorker = options.worker ?? true;
	const [init, transfer] = initRequest(options, useWorker);

	let port: Port;
	let stop: () => void;
	if (useWorker) {
		const worker = new Worker(new URL("./worker.js", import.meta.url), {
			type: "module",
		});
		port = worker;
		stop = () => worker.terminate();
		worker.addEventListener("error", (event) =>
			rpc.close(new Error(event.message || "The worker failed to start")),
		);
	} else {
		const [client, server] = createPortPair();
		serve(server, bootEngine);
		port = client;
		stop = () => {};
	}
	const rpc = connect(port, init, transfer);
	const { engine } = rpc;

	return {
		ready: rpc.ready,
		check: engine.check,
		suggest: (word, { lang, limit } = {}) => engine.suggest(word, lang, limit),
		checkText: (text, { lang, skip } = {}) =>
			engine.checkText(text, lang, skip),
		addWord: engine.addWord,
		ignore: engine.ignore,
		exportPersonal: engine.exportPersonal,
		dispose() {
			stop();
			rpc.close(new Error("The spellchecker was disposed"));
		},
	};
}
