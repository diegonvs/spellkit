declare module "node:fs" {
	export function readFileSync(path: URL): Uint8Array;
}

declare const process: {
	env: Record<string, string | undefined>;
	platform: string;
};
