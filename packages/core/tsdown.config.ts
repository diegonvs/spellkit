import { defineConfig } from "tsdown";

export default defineConfig({
	entry: ["src/index.ts", "src/worker.ts"],
	format: "esm",
	platform: "browser",
	dts: true,
	clean: true,
	copy: [
		{
			from: "../../crates/orthokit-wasm/pkg/orthokit_wasm_bg.wasm",
			to: "dist",
		},
	],
});
