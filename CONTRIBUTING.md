# Contributing to orthokit

## Set up

1. Install [mise](https://mise.jdx.dev). It installs the pinned Node, pnpm, wasm-pack and
   Rust versions.
2. In the repository, run `mise install`.
3. Run `mise run test`. The first run downloads the dictionaries and builds the WebAssembly.
4. To run the browser tests, install the browsers once:
   `mise exec -- pnpm --filter @orthokit/core exec playwright install chromium firefox webkit`.

`mise run demo` starts the demo site with your changes built in. `mise tasks` lists every
other command.

## Send a change

1. Write the test first, and check that it fails.
2. Make the change.
3. Run `mise run lint`, `mise run test` and `mise run e2e`.
4. If the change affects users of a published package, run `mise exec -- pnpm changeset`.
   Choose the packages and the bump, and write one sentence for the changelog. Before 1.0, use
   `minor` for a breaking change and `patch` for everything else.
5. Commit with a [Conventional Commits](https://www.conventionalcommits.org) message, such as
   `fix(tiptap): close the menu when the editor becomes read-only`.
6. Open a pull request against `main`.

Open an issue before you add a dependency or start a large change.

## Rules

- Do not edit the `.aff` and `.dic` files. They are exact copies of the upstream
  dictionaries. Report a wrong or missing word to the upstream project.
- Do not copy Spellbook code into this repository. Send engine fixes to
  [Spellbook](https://github.com/helix-editor/spellbook).
- Do not edit the generated files in `packages/dict-*`. Edit `scripts/dicts.json` or
  `scripts/dict-packages.ts`, then run `mise run dict-packages`.
- The gzipped `.wasm` must stay under 300 KB. `mise run check-size` checks it.

[PLAN.md](PLAN.md) explains the design and the roadmap.

## Release (maintainers)

`.github/workflows/release.yml` runs on every push to `main`.

1. While `main` has changesets, the workflow keeps a "chore: version packages" pull request
   open. Merge it when you want to release.
2. After that merge, the workflow tests and packs the packages, then stages them on npm.
3. Open **Staged Packages** in your npm account settings. Review each package, then approve
   it with 2FA. Approve `@orthokit/core` first, because the others depend on it. npm does not
   let you publish the same version twice.

Until you approve or reject a staged version, later pushes to `main` try to stage it again
and npm refuses the duplicate.

### Set up the first release

npm accepts a trusted publisher only for a package that exists, so the first release uses a
token that can stage packages but not publish them.

1. In the GitHub repository settings, under **Actions > General**, turn on **Allow GitHub
   Actions to create and approve pull requests**.
2. Under **Environments**, create `npm` and limit it to the `main` branch.
3. On npmjs.com, create a granular access token for the `@orthokit` scope with **Read and
   write (stage only)** access and a short expiration. Save it as the `NPM_TOKEN` secret of
   the `npm` environment.
4. Release as described above.
5. For each package on npmjs.com, add a trusted publisher: repository `diegonvs/spellkit`,
   workflow `release.yml`, environment `npm`, with `npm stage publish` only.
6. Delete the `NPM_TOKEN` secret and revoke the token.
