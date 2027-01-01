# 0002: @orthokit/tiptap, a ProseMirror plugin owns the misspellings

Status: accepted. Designed on 2026-12-20 before implementation; implemented in PR #6 (Phase 5), open at the time of writing. The sections up to "Deviations" are the design as written before any code; "Deviations" records what changed during implementation and why.

## Shapes considered

- **A (chosen).** A ProseMirror plugin owns the state: a `DecorationSet` of misspellings, a set of dirty textblock ranges, and a per-word suggestion cache. Every transaction maps the decorations and the dirty ranges through `tr.mapping`, and marks the textblocks it touched as dirty. A scheduler (200 ms debounce, visible blocks first) sends each dirty textblock's text to `spellchecker.checkText` and writes the result back with a meta transaction, but only if that block's text is still the text it sent; a stale answer is dropped and the block stays dirty.
- **B (rejected).** Keep misspellings outside the editor state and recompute positions from `onUpdate`. Positions would drift between the answer and the next keystroke, which is the "decorations jump" the Done-when forbids, and undo would not know about them.

## Types

```ts
interface SpellcheckOptions {
  spellchecker: Spellchecker;          // from @orthokit/core, created by the app (it owns dispose)
  lang?: string;                       // default language; a node's `lang` attribute overrides it
  debounceMs?: number;                 // default 200
  contextMenu?: boolean;               // default true: a small built-in menu; false for a headless app
  className?: string;                  // default "orthokit-misspelling"
}

interface MisspellingAt { from: number; to: number; word: string; lang: string; suggestions(): Promise<string[]> }

// editor.storage.spellcheck
interface SpellcheckStorage { misspellingAt(pos: number): MisspellingAt | null }

// commands
setSpellcheckLanguage(lang: string)                      // rechecks the whole document
replaceMisspelling(from: number, to: number, text: string) // a normal transaction, so it is undoable
addToDictionary(word: string)                            // spellchecker.addWord, then recheck blocks containing the word
ignoreWord(word: string)                                 // spellchecker.ignore, then the same recheck
```

## Mapping text to positions

A textblock's text is `node.textBetween(0, node.content.size, undefined, "\uFFFC")`: every leaf inline node (hard break, image, mention) becomes one character, so a UTF-16 offset from `checkText` plus the block's start position is a document position. The language of a block is the nearest ancestor-or-self `lang` attribute, else the extension's `lang`, else none (core then accepts a word any loaded dictionary accepts).

## Suggestions

Looked up on demand for the menu, and precomputed while the page is idle (`requestIdleCallback`, falling back to a timeout) for flagged words in visible blocks. Cache per word and lang; cleared by `addToDictionary` and `ignoreWord`.

## Built-in menu

On `contextmenu` over a decoration: prevent the native menu, show a small absolutely positioned list (suggestions, "Add to dictionary", "Ignore"), keyboard reachable (arrow keys, Enter, Escape), plain DOM with class names and no styling beyond position. The plugin also sets `spellcheck="false"` on the editable element.

## Package

`packages/tiptap` (`@orthokit/tiptap`), peer dependencies `@tiptap/core` and `@tiptap/pm` (^3) and `@orthokit/core`; built with tsdown like core.

## Decisions

- The app creates and disposes the `Spellchecker`; the extension never owns it, so one spellchecker can serve several editors.
- No language detection (PLAN.md lists it after v0.1).

## Deviations

Reviewed after implementation (2026-12-20), all accepted:

- Text extraction loops over the block's children and writes one U+FFFC per position of every non-text inline node (`LEAF.repeat(child.nodeSize)`) instead of `textBetween`. It is identical for leaves and stays position-exact for an inline node with content.
- Dirty tracking keeps sorted textblock start positions, not ranges. Each transaction maps them, drops deleted ones and adds the textblocks each step touched. Ranges needed merging and left leftovers that covered no block, which would make the scheduler loop.
- In-flight jobs (`{ id, pos, text, lang }`) live in plugin state and are mapped through every transaction; a result carries only the job id. An answer is accepted only when the node at the mapped position still has the same text and the same resolved language, so a block that moved while its check was in flight is still matched, and a language change invalidates old answers without flicker.
- A failed `checkText` (for example a `lang` with no loaded dictionary) marks the block checked with no underlines and is not retried, which avoids an endless loop. The error is logged with `console.error`; there is no `onError` option yet.
- The built-in menu opens once suggestions resolve (usually a cache hit), focuses the first item, shows "No suggestions" when empty, uses English labels, and rechecks that the range still holds the word before replacing it. It is not clamped to the viewport.
- `replaceMisspelling` uses `tr.insertText(text, from, to)` with `closeHistory`, so the replacement is always its own undo step.
- Idle prefetch takes at most 30 underlined words per scheduler run from the visible part of the editor.
- The public `SpellcheckStorage` type exposes only `misspellingAt`; the suggestions cache also lives in `editor.storage.spellcheck` at runtime.
- `mise run e2e` runs core's and tiptap's Playwright suites (through `scripts/e2e.sh`, because mise passes extra arguments only to a task's last command).
