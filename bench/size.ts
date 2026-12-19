import { brotliCompressSync, constants, gzipSync } from "node:zlib";

export const WASM_PATH = new URL(
	"../crates/orthokit-wasm/pkg/orthokit_wasm_bg.wasm",
	import.meta.url,
);

// 300 KB, counted as 300,000 bytes, of gzip level 9 output.
export const GZIP_BUDGET_BYTES = 300_000;

export function wasmSizes(wasm: Uint8Array) {
	return {
		rawBytes: wasm.length,
		gzipBytes: gzipSync(wasm, { level: 9 }).length,
		brotliBytes: brotliCompressSync(wasm, {
			params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
		}).length,
	};
}
