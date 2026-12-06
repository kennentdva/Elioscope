use elioscope_core::{build_solver::*, constraint_reality::*, inventory_first::*};

fn rings() -> SolveRequest {
    SolveRequest {
        context: Context {
            level: 20,
            kamas_budget: Some(5),
            shard_budget: None,
            max_rune_level: 0,
            allow_standard_sublimations: false,
            allow_special_sublimations: false,
            base: Stats {
                ap: 6,
                ..Stats::default()
            },
            aptitude_ceiling: Stats::default(),
        },
        aptitudes: Stats::default(),
        candidates: [1, 2]
            .into_iter()
            .map(|slot| Equipment {
                item_id: 42,
                option: Candidate {
                    slot,
                    required_level: 10,
                    kamas: None,
                    shards: 0,
                    rune_level: 0,
                    sublimation: Sublimation::None,
                    stats: Stats {
                        ap: 1,
                        ..Stats::default()
                    },
                },
                rarity: Rarity::Ordinary,
                unique_group: None,
                blocked_slots: vec![],
                criteria: None,
            })
            .collect(),
        goals: vec![Goal {
            metric: Metric::Ap,
            target: 8,
            mode: GoalMode::Strict,
        }],
        pinned: vec![],
        banned: vec![],
        required_slots: vec![1, 2],
        max_nodes: 1000,
    }
}

#[test]
fn allocates_one_copy_once_and_marks_the_other_as_pending_quote() {
    let result = solve_inventory(
        &rings(),
        &[InventoryEntry {
            item_id: 42,
            quantity: 1,
        }],
    )
    .unwrap();
    assert_eq!(result.status, SolveStatus::PendingQuote);
    let build = result.build.unwrap();
    assert_eq!(
        build
            .items
            .iter()
            .filter(|item| item.source == ItemSource::Owned)
            .count(),
        1
    );
    assert_eq!(
        build
            .items
            .iter()
            .filter(|item| item.source == ItemSource::PendingQuote)
            .count(),
        1
    );
    assert_eq!(build.kamas, None);
    assert_eq!(build.known_kamas, 0);
    assert!(!build.budget_verified);
}

#[test]
fn two_owned_copies_need_no_quote_and_one_owned_copy_replaces_a_purchase() {
    let mut request = rings();
    let owned = |quantity| InventoryEntry {
        item_id: 42,
        quantity,
    };
    let build = solve_inventory(&request, &[owned(2)])
        .unwrap()
        .build
        .unwrap();
    assert!(
        build
            .items
            .iter()
            .all(|item| item.source == ItemSource::Owned)
    );
    assert_eq!(build.kamas, Some(0));
    assert!(build.budget_verified);
    for item in &mut request.candidates {
        item.option.kamas = Some(5);
    }
    let build = solve_inventory(&request, &[owned(1)])
        .unwrap()
        .build
        .unwrap();
    assert_eq!(build.kamas, Some(5));
    assert_eq!(
        build
            .items
            .iter()
            .filter(|item| item.source == ItemSource::Market)
            .count(),
        1
    );
    assert_eq!(
        solve_inventory(&request, &[]).unwrap().status,
        SolveStatus::Infeasible
    );
}
