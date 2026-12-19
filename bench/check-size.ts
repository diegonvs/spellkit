import { readFileSync } from "node:fs";
import { GZIP_BUDGET_BYTES, WASM_PATH, wasmSizes } from "./size.ts";

const { gzipBytes } = wasmSizes(readFileSync(WASM_PATH));
console.log(`gzipped .wasm: ${gzipBytes} bytes, budget ${GZIP_BUDGET_BYTES}`);
if (gzipBytes > GZIP_BUDGET_BYTES) {
	console.error(`over budget by ${gzipBytes - GZIP_BUDGET_BYTES} bytes`);
	process.exit(1);
}
