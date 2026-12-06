use elioscope_core::{build_solver::*, constraint_reality::*};

fn item(id: u32, slot: u16, ap: i32, price: Option<u64>) -> Equipment {
    Equipment {
        item_id: id,
        option: Candidate {
            slot,
            required_level: 100,
            kamas: price,
            shards: 0,
            rune_level: 0,
            sublimation: Sublimation::None,
            stats: Stats {
                ap,
                ..Stats::default()
            },
        },
        rarity: Rarity::Ordinary,
        unique_group: None,
        blocked_slots: vec![],
        criteria: None,
    }
}

fn request(candidates: Vec<Equipment>, target: i32) -> SolveRequest {
    SolveRequest {
        context: Context {
            level: 100,
            kamas_budget: Some(50),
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
        candidates,
        goals: vec![Goal {
            metric: Metric::Ap,
            target,
            mode: GoalMode::Strict,
        }],
        pinned: vec![],
        banned: vec![],
        required_slots: vec![],
        max_nodes: 1000,
    }
}

#[test]
fn pinned_and_banned_items_and_budget_constrain_the_result() {
    let mut input = request(
        vec![
            item(1, 1, 2, Some(0)),
            item(2, 1, 3, Some(0)),
            item(3, 2, 4, Some(10)),
            item(4, 2, 2, Some(40)),
            item(5, 2, 4, None),
        ],
        10,
    );
    input.pinned = vec![Pin {
        slot: 1,
        item_id: 1,
    }];
    input.banned = vec![3];
    let answer = solve(&input).unwrap();
    assert_eq!(answer.status, SolveStatus::Optimal);
    let build = answer.build.unwrap();
    assert_eq!(build.stats.ap, 10);
    assert_eq!(build.kamas, Some(40));
    assert_eq!(
        build
            .items
            .iter()
            .map(|item| item.item_id)
            .collect::<Vec<_>>(),
        [1, 4]
    );
}

#[test]
fn final_state_checks_daggers_and_blocks_incompatible_weapon_slots() {
    let mut two_handed = item(1, 1, 5, Some(4));
    two_handed.blocked_slots = vec![2];
    let mut dagger = item(3, 2, 3, Some(1));
    dagger.criteria = Some(Criterion::Stat {
        metric: Metric::Ap,
        comparison: Comparison::LessOrEqual,
        value: 11,
    });
    let mut input = request(
        vec![
            two_handed,
            item(2, 1, 1, Some(1)),
            dagger,
            item(4, 3, 2, Some(1)),
        ],
        11,
    );
    input.required_slots = vec![1, 2];
    let answer = solve(&input).unwrap();
    assert_eq!(answer.status, SolveStatus::Infeasible);
    assert!(answer.build.is_none());
    let failure = answer.condition_failure.unwrap();
    assert_eq!(failure.item_id, 3);
    assert_eq!(failure.stats.ap, 12);
    input.goals[0].target = 10;
    let build = solve(&input).unwrap().build.unwrap();
    assert_eq!(build.stats.ap, 10);
    assert_eq!(
        build
            .items
            .iter()
            .map(|item| item.item_id)
            .collect::<Vec<_>>(),
        [2, 3]
    );
}

#[test]
fn unsupported_or_unfulfilled_rules_cannot_enter_a_build() {
    let mut unverified = item(1, 1, 4, Some(1));
    unverified.criteria = Some(Criterion::Unsupported);
    let mut conditional = item(2, 1, 3, Some(2));
    conditional.criteria = Some(Criterion::All {
        rules: vec![
            Criterion::Stat {
                metric: Metric::Ap,
                comparison: Comparison::Equal,
                value: 9,
            },
            Criterion::Any {
                rules: vec![
                    Criterion::Stat {
                        metric: Metric::Mp,
                        comparison: Comparison::Greater,
                        value: 1,
                    },
                    Criterion::Stat {
                        metric: Metric::Critical,
                        comparison: Comparison::GreaterOrEqual,
                        value: 10,
                    },
                ],
            },
        ],
    });
    let mut input = request(vec![unverified, conditional], 9);
    assert_eq!(solve(&input).unwrap().status, SolveStatus::Infeasible);
    input.aptitudes.critical = 10;
    let build = solve(&input).unwrap().build.unwrap();
    assert_eq!(build.items[0].item_id, 2);
}

#[test]
fn unique_ring_families_and_relic_and_epic_limits_hold() {
    let mut catalog = vec![
        item(1, 1, 1, Some(0)),
        item(2, 2, 1, Some(0)),
        item(3, 3, 1, Some(0)),
        item(4, 4, 1, Some(0)),
        item(5, 5, 1, Some(0)),
        item(6, 6, 1, Some(0)),
    ];
    for item in &mut catalog[0..2] {
        item.unique_group = Some(7);
    }
    for item in &mut catalog[2..4] {
        item.rarity = Rarity::Relic;
    }
    for item in &mut catalog[4..6] {
        item.rarity = Rarity::Epic;
    }
    let mut input = request(catalog, 12);
    input.goals[0].mode = GoalMode::Preferred;
    let build = solve(&input).unwrap().build.unwrap();
    assert_eq!(build.stats.ap, 9);
    assert_eq!(build.items.len(), 3);
}

#[test]
fn impossible_individual_goal_degrades_but_node_limit_is_not_infeasibility() {
    let mut input = request(vec![item(1, 1, 1, Some(0))], 12);
    let result = solve(&input).unwrap();
    assert!(result.assessments[0].adjusted);
    assert_eq!(result.build.unwrap().stats.ap, 7);
    input.max_nodes = 1;
    let result = solve(&input).unwrap();
    assert_eq!(result.status, SolveStatus::LimitReached);
    assert!(result.build.is_none());
}

#[test]
fn equipment_criteria_do_not_round_negative_critical_hit_to_zero() {
    let mut ring = item(1, 1, 0, Some(0));
    ring.criteria = Some(Criterion::Stat {
        metric: Metric::Critical,
        comparison: Comparison::GreaterOrEqual,
        value: -9,
    });
    let mut input = request(vec![ring], 6);
    input.required_slots = vec![1];
    input.context.base.critical = -10;
    assert_eq!(solve(&input).unwrap().status, SolveStatus::Infeasible);
    input.context.base.critical = -9;
    assert_eq!(solve(&input).unwrap().status, SolveStatus::Optimal);
}
