use elioscope_core::constraint_reality::*;

fn option(slot: u16, level: u32, kamas: Option<u64>, bonus: i32) -> Candidate {
    Candidate {
        slot,
        required_level: level,
        kamas,
        shards: 0,
        rune_level: 0,
        sublimation: Sublimation::None,
        stats: Stats {
            ap: bonus,
            resistance: [bonus * 20; 4],
            ..Stats::default()
        },
    }
}

fn context() -> Context {
    Context {
        level: 100,
        kamas_budget: Some(100),
        shard_budget: None,
        max_rune_level: 0,
        allow_standard_sublimations: false,
        allow_special_sublimations: false,
        base: Stats {
            ap: 6,
            resistance: [80; 4],
            ..Stats::default()
        },
        aptitude_ceiling: Stats::default(),
    }
}

#[test]
fn budget_level_and_slot_limits_degrade_only_impossible_goals() {
    let catalog = [
        option(1, 100, Some(100), 3),
        option(1, 100, Some(100), 2),
        option(2, 100, Some(100), 3),
        option(3, 101, Some(0), 10),
        option(4, 100, Some(101), 10),
    ];
    let goals = [
        Goal {
            metric: Metric::Ap,
            target: 12,
            mode: GoalMode::Strict,
        },
        Goal {
            metric: Metric::Ap,
            target: 9,
            mode: GoalMode::Strict,
        },
    ];
    let results = assess(&context(), &catalog, &goals).unwrap();
    assert_eq!(results[0].upper_bound, 9);
    assert_eq!(results[0].effective_target, 9);
    assert_eq!(results[0].effective_mode, GoalMode::Preferred);
    assert_eq!(results[1].effective_mode, GoalMode::Strict);
    assert!(!results[1].adjusted);
}

#[test]
fn unknown_prices_do_not_cause_false_impossibility() {
    let candidates = [option(1, 100, None, 4), option(1, 100, None, 3)];
    let goal = Goal {
        metric: Metric::Ap,
        target: 10,
        mode: GoalMode::Strict,
    };
    let mut context = context();
    context.kamas_budget = Some(0);
    assert_eq!(
        assess(&context, &candidates, &[goal]).unwrap()[0].upper_bound,
        10
    );
}

#[test]
fn resistance_uses_the_weakest_element_and_the_shared_formula() {
    let mut context = context();
    context.base.resistance = [540, 100, 540, 540];
    let goal = Goal {
        metric: Metric::AllResistances,
        target: 70,
        mode: GoalMode::Preferred,
    };
    let result = &assess(&context, &[], &[goal]).unwrap()[0];
    assert_eq!(result.upper_bound, 20);
    assert_eq!(result.required_flat_resistance, Some(540));
    assert_eq!(result.effective_target, 20);
}

#[test]
fn rune_and_sublimation_policies_filter_variants_independently() {
    let mut context = context();
    let mut a = option(1, 100, Some(0), 4);
    a.rune_level = 5;
    a.shards = 300;
    let mut b = option(2, 100, Some(0), 2);
    b.sublimation = Sublimation::Special;
    let goal = Goal {
        metric: Metric::Ap,
        target: 12,
        mode: GoalMode::Strict,
    };
    let candidates = [a, b];
    assert_eq!(
        assess(&context, &candidates, &[goal]).unwrap()[0].upper_bound,
        6
    );
    context.max_rune_level = 5;
    context.shard_budget = Some(299);
    context.allow_standard_sublimations = true;
    assert_eq!(
        assess(&context, &candidates, &[goal]).unwrap()[0].upper_bound,
        6
    );
    context.shard_budget = Some(300);
    assert_eq!(
        assess(&context, &candidates, &[goal]).unwrap()[0].upper_bound,
        10
    );
    context.allow_special_sublimations = true;
    assert_eq!(
        assess(&context, &candidates, &[goal]).unwrap()[0].upper_bound,
        12
    );
}

#[test]
fn relaxed_ceiling_never_falls_below_the_exact_optimum_on_small_catalogs() {
    let mut context = context();
    let mut catalog = [
        option(1, 100, Some(4), 4),
        option(1, 100, Some(2), 3),
        option(2, 100, Some(3), 5),
        option(2, 100, None, 1),
        option(3, 100, Some(1), 2),
    ];
    for (candidate, shards) in catalog.iter_mut().zip([1, 3, 4, 2, 0]) {
        candidate.shards = shards;
    }
    let goal = Goal {
        metric: Metric::Ap,
        target: 20,
        mode: GoalMode::Strict,
    };
    for kamas in 0..=8 {
        for shards in 0..=8 {
            context.kamas_budget = Some(kamas);
            context.shard_budget = Some(shards);
            let mut optimum = context.base.ap;
            for mask in 0..(1 << catalog.len()) {
                let mut occupied = std::collections::HashSet::new();
                let picked: Vec<_> = catalog
                    .iter()
                    .enumerate()
                    .filter_map(|(index, item)| (mask & (1 << index) != 0).then_some(item))
                    .collect();
                if picked.iter().all(|item| occupied.insert(item.slot))
                    && picked
                        .iter()
                        .map(|item| item.kamas.unwrap_or(0))
                        .sum::<u64>()
                        <= kamas
                    && picked.iter().map(|item| item.shards).sum::<u64>() <= shards
                {
                    optimum = optimum.max(
                        context.base.ap + picked.iter().map(|item| item.stats.ap).sum::<i32>(),
                    );
                }
            }
            assert!(assess(&context, &catalog, &[goal]).unwrap()[0].upper_bound >= optimum);
        }
    }
}
