# Draft issue for helix-editor/spellbook

Not posted yet. `crates/orthokit-wasm` works around this bug by filtering suggestions (see `Checker::suggest`); once Spellbook fixes it upstream, the filter can go.

Title: `suggest` returns REP suggestions whose part after the last space is not a word

## Summary

`try_rep_suggestion` checks every space-separated part of a REP candidate except the last one, then pushes the candidate. With a dictionary that has REP rules ending in a space, `suggest` returns splits such as `o rtogafia` for `ortogafia`, even though `check("rtogafia")` is false. Hunspell checks the last part; Nuspell has the same loop as Spellbook.

## Reproduction

spellbook 0.4.2 and the pt-BR VERO dictionary from the npm package `dictionary-pt@4.0.0` (`index.aff` sha256 `a9f3621b…`, `index.dic` sha256 `32e2edd8…`). Its `.aff` has 28 REP rules whose replacement ends in `_`, for example `REP a a_`, `REP e e_` and `REP o o_`.

```rust
let dict = spellbook::Dictionary::new(&aff, &dic).unwrap();
assert!(!dict.check("rtogafia"));
let mut out = Vec::new();
dict.suggest("ortogafia", &mut out);
assert_eq!(out[0], "o rtogafia"); // first suggestion; "ortografia" is third
```

Other results from the same dictionary: `mendingo` → `me ndingo`, `largatixa` → `la rgatixa`, and `exceção` → `"exceção "` with a trailing space, because the empty last part is never checked.

## Where

- Spellbook `src/suggester.rs`, `try_rep_suggestion` (lines 468–499 in 0.4.2): the loop breaks at `None => break` (line 494) and then runs `out.push(String::from(word))` (line 498) without checking `word[i..]`.
- Nuspell v5.1.9 `src/nuspell/suggester.cxx`, `Suggester::try_rep_suggestion` (lines 314–332): same shape.
- Hunspell `src/hunspell/suggestmgr.cxx`, `SuggestMgr::replchars` (line 503 onward): after a part before a space passes `checkword`, it calls `testsug` on `candidate.substr(sp + 1)` (lines 546–547), which only keeps words that pass `checkword`.

## Effect beyond the junk entries

A REP result counts as a high-quality suggestion (`suggester.rs` 334–337), and the ngram fallback runs only when there is none (205–207). So the junk splits also stop ngram suggestions. On a set of 120 common pt-BR misspellings, checking the last part as Hunspell does raised top-3 hits from 86.7% (with the junk filtered out afterwards) to 88.3%, and two words (`cabelelera`, `cabelerera`) went from no usable suggestion to `cabeleireira`. Native suggest p95 rose from 17 ms to 115 ms on that set, because ngram now runs for those words.

## Proposed fix

Check the remainder after the loop and return early when it fails, matching Hunspell. I can open a PR with this change and a test against a small `.aff` with `REP a a_`.
