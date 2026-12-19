# orthokit

A Hunspell-compatible spellchecker for web editors: Spellbook (Rust) compiled to
WebAssembly, a TypeScript API in a Web Worker, and editor plugins. See
[PLAN.md](PLAN.md) for the roadmap. Phases 0 (tooling) and 1 (wasm core) are in place.

## Setup

```sh
mise install
mise run lint
mise run test
```

`mise run test` downloads the pt-BR dictionary into `.cache/dicts`, builds the
wasm into `crates/orthokit-wasm/pkg`, then runs the Rust tests and a Node smoke
test. `mise run bench` records size and timing in [bench/README.md](bench/README.md).

## License

MIT, see [LICENSE](LICENSE) and [NOTICE](NOTICE).
