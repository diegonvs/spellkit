#!/bin/sh
# Playwright e2e of every package and app that has one. Arguments (--project=NAME, -g TEXT) go to every run.
set -e
pnpm --filter @orthokit/core exec playwright test "$@"
pnpm --filter @orthokit/tiptap run e2e "$@"
pnpm --filter @orthokit/demo run e2e "$@"
