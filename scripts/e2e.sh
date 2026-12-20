#!/bin/sh
# Playwright e2e of every package that has one. Arguments (--project=NAME, -g TEXT) go to both runs.
set -e
pnpm --filter @orthokit/core exec playwright test "$@"
pnpm --filter @orthokit/tiptap run e2e "$@"
