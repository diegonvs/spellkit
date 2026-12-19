#![forbid(unsafe_code)]

use foldhash::fast::FixedState;
use spellbook::{Dictionary, ParseDictionaryError, ParseFlagError};
use wasm_bindgen::prelude::*;

/// Spellbook's default hasher is seeded per instance, which reorders equal-score
/// suggestions on every load. A fixed seed makes them reproducible.
pub struct Checker {
    dict: Dictionary<FixedState>,
}

impl Checker {
    pub fn new(aff: &str, dic: &str) -> Result<Self, ParseDictionaryError> {
        Dictionary::new_with_hasher(aff, dic, FixedState::with_seed(0)).map(|dict| Self { dict })
    }

    pub fn check(&self, word: &str) -> bool {
        self.dict.check(word)
    }

    /// Spellbook 0.4.2 never checks the part after the last space of a suggestion, so rules
    /// like VERO's `REP a a_` yield `o rtogafia`. Drop every suggestion with a part that is
    /// empty or not a word.
    pub fn suggest(&self, word: &str, limit: usize) -> Vec<String> {
        let mut out = Vec::new();
        self.dict.suggest(word, &mut out);
        out.retain(|s| {
            s.split(' ')
                .all(|part| !part.is_empty() && self.check(part))
        });
        out.truncate(limit);
        out
    }

    /// `Dictionary::add` reads `.dic` syntax, where an unescaped '/' starts the flags.
    pub fn add_word(&mut self, word: &str) -> Result<(), ParseFlagError> {
        self.dict.add(&word.replace('/', "\\/"))
    }
}

#[wasm_bindgen]
pub struct Speller(Checker);

#[wasm_bindgen]
impl Speller {
    #[wasm_bindgen(constructor)]
    pub fn new(aff: &str, dic: &str) -> Result<Speller, JsError> {
        Checker::new(aff, dic)
            .map(Speller)
            .map_err(|e| JsError::new(&e.to_string()))
    }

    pub fn check(&self, word: &str) -> bool {
        self.0.check(word)
    }

    pub fn suggest(&self, word: &str, limit: usize) -> Vec<String> {
        self.0.suggest(word, limit)
    }

    pub fn add_word(&mut self, word: &str) -> Result<(), JsError> {
        self.0
            .add_word(word)
            .map_err(|e| JsError::new(&e.to_string()))
    }
}
