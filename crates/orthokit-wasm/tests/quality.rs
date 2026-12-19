mod common;

use common::{pt_br, quality_rows};

#[test]
fn top_three_hit_rate_is_at_least_80_percent() {
    let checker = pt_br();
    let (mut scored, mut top1, mut top3) = (0, 0, 0);
    for row in quality_rows() {
        let skip = if checker.check(row.word) {
            Some("misspelling accepted by check".to_string())
        } else {
            row.expected
                .iter()
                .flat_map(|e| e.split(' '))
                .find(|part| !checker.check(part))
                .map(|part| format!("expected word {part:?} rejected by check"))
        };
        if let Some(reason) = skip {
            println!("quality: skipped {:?}: {reason}", row.word);
            continue;
        }
        scored += 1;
        let hit = checker
            .suggest(row.word, 3)
            .iter()
            .position(|s| row.expected.contains(&s.as_str()));
        top1 += usize::from(hit == Some(0));
        top3 += usize::from(hit.is_some());
    }
    let pct = |n: usize| 100.0 * n as f64 / scored as f64;
    println!("quality: scored {scored} rows");
    println!("quality: top-1 {top1}/{scored} = {:.1}%", pct(top1));
    println!("quality: top-3 {top3}/{scored} = {:.1}%", pct(top3));
    assert!(pct(top3) >= 80.0, "top-3 {:.1}% is below 80%", pct(top3));
}
