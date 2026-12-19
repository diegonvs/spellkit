import {
	initSync,
	Speller,
} from "../../../crates/orthokit-wasm/pkg/orthokit_wasm.js";
import { readBytes, wasmUrl } from "./support.ts";

initSync({ module: readBytes(wasmUrl()) });

export const wasm = { Speller };
