import { join } from "node:path";
import { defineConfig } from "tsdown";

// The e2e page: Tiptap and the built @orthokit/tiptap bundled into one file.
// @orthokit/core stays external; the page's import map points it at core's dist,
// so its worker and .wasm resolve next to it.
export default defineConfig({
	entry: { app: "e2e/page/app.ts" },
	outDir: "e2e/dist",
	format: "esm",
	platform: "browser",
	dts: false,
	clean: true,
	tsconfig: false,
	alias: { "@orthokit/tiptap": join(import.meta.dirname, "dist/index.js") },
	deps: {
		onlyBundle: false,
		neverBundle: ["@orthokit/core"],
		alwaysBundle: [
			/^@tiptap\//,
			/^prosemirror-/,
			/^orderedmap$/,
			/^w3c-keyname$/,
		],
	},
});
