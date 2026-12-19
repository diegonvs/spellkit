// Bundlers (Vite, webpack 5) follow these two exact patterns to the worker and the .wasm.
import { existsSync, readFileSync } from "node:fs";

const dist = new URL("../dist/", import.meta.url);
const index = readFileSync(new URL("index.js", dist), "utf8");

const patterns = {
	worker:
		/new Worker\(new URL\("\.\/worker\.js", import\.meta\.url\), \{\s*type: "module"\s*\}\)/,
	wasm: /new URL\("\.\/orthokit_wasm_bg\.wasm", import\.meta\.url\)/,
};

let failed = false;
for (const [name, pattern] of Object.entries(patterns)) {
	const found = pattern.test(index);
	console.log(
		`${found ? "ok  " : "FAIL"} dist/index.js has the ${name} URL pattern`,
	);
	failed ||= !found;
}
for (const file of ["worker.js", "orthokit_wasm_bg.wasm"]) {
	const found = existsSync(new URL(file, dist));
	console.log(`${found ? "ok  " : "FAIL"} dist/${file} exists`);
	failed ||= !found;
}
if (failed) process.exit(1);
