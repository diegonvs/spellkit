mod common;

use common::{new_pt_br, pt_br, pt_br_sources, quality_rows};
use orthokit_wasm::Checker;

fn assert_all(words: &[&str], expected: bool) {
    for word in words {
        assert_eq!(pt_br().check(word), expected, "check({word:?})");
    }
}

#[test]
fn accepts_a_correct_word_and_rejects_a_misspelling() {
    assert_all(&["ortografia"], true);
    assert_all(&["ortogafia"], false);
}

#[test]
fn suggests_the_correction_for_ortogafia() {
    let suggestions = pt_br().suggest("ortogafia", 3);
    assert!(
        suggestions.contains(&"ortografia".to_string()),
        "{suggestions:?}"
    );
}

#[test]
fn accepts_hyphenated_words_and_clitics() {
    assert_all(&["guarda-chuva", "dar-lhe", "fazia-se", "dá-lo"], true);
}

#[test]
fn accepts_capitalised_proper_nouns() {
    assert_all(&["Lisboa", "São", "Paulo"], true);
}

#[test]
fn accepts_a_sentence_initial_capital() {
    assert_all(&["Ortografia"], true);
}

#[test]
fn an_invalid_aff_is_an_error_with_a_message() {
    let (_, dic) = pt_br_sources();
    let Err(error) = Checker::new("SET UTF-8\nPFX A Y many\n", &dic) else {
        panic!("a malformed .aff was accepted");
    };
    assert!(error.to_string().contains(".aff"), "{error}");
}

#[test]
fn add_word_keeps_a_slash_inside_the_word() {
    let mut checker = new_pt_br();
    assert!(!checker.check("orthokit/wasm"));
    checker.add_word("orthokit/wasm").unwrap();
    assert!(checker.check("orthokit/wasm"));
    assert!(!checker.check("orthokit"));
}

#[test]
fn suggestions_are_identical_across_two_loads() {
    let (first, second) = (new_pt_br(), new_pt_br());
    for row in quality_rows() {
        assert_eq!(
            first.suggest(row.word, 50),
            second.suggest(row.word, 50),
            "suggest({:?})",
            row.word
        );
    }
}

#[test]
fn every_part_of_every_suggestion_is_a_word() {
    let checker = pt_br();
    let mut seen = 0;
    for row in quality_rows() {
        for suggestion in checker.suggest(row.word, 100) {
            seen += 1;
            for part in suggestion.split(' ') {
                assert!(
                    !part.is_empty() && checker.check(part),
                    "suggest({:?}) returned {suggestion:?}, part {part:?} is not a word",
                    row.word
                );
            }
        }
    }
    assert!(seen > 0);
}

#[test]
fn suggest_respects_the_limit() {
    assert_eq!(pt_br().suggest("ortogafia", 2).len(), 2);
    assert!(pt_br().suggest("ortogafia", 0).is_empty());
}
