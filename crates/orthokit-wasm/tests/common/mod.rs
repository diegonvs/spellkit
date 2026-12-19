#![allow(dead_code)]

use orthokit_wasm::Checker;
use std::path::PathBuf;
use std::sync::OnceLock;

pub const QUALITY_SET: &str = include_str!("../quality-pt-br.tsv");

fn dict_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../.cache/dicts/pt-BR")
}

pub fn pt_br_sources() -> (String, String) {
    let read = |name: &str| {
        let path = dict_dir().join(name);
        std::fs::read_to_string(&path)
            .unwrap_or_else(|e| panic!("{}: {e} (run `mise run fetch-dicts`)", path.display()))
    };
    (read("index.aff"), read("index.dic"))
}

pub fn new_pt_br() -> Checker {
    let (aff, dic) = pt_br_sources();
    Checker::new(&aff, &dic).unwrap_or_else(|e| panic!("pt-BR dictionary: {e}"))
}

pub fn pt_br() -> &'static Checker {
    static CHECKER: OnceLock<Checker> = OnceLock::new();
    CHECKER.get_or_init(new_pt_br)
}

pub struct Row {
    pub word: &'static str,
    pub expected: Vec<&'static str>,
}

pub fn quality_rows() -> Vec<Row> {
    QUALITY_SET
        .lines()
        .filter(|l| !l.is_empty())
        .map(|line| {
            let mut cols = line.split('\t');
            Row {
                word: cols.next().unwrap(),
                expected: cols.next().unwrap().split('|').collect(),
            }
        })
        .collect()
}
