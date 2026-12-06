use elioscope_core::formulas::*;

#[test]
fn resistance_round_trips_without_losing_a_percentage_point() {
    assert_eq!(resistance_percent(100), 20);
    assert_eq!(resistance_percent(-100), -25);
    assert_eq!(resistance_percent(i32::MAX), 90);
    assert_eq!(flat_resistance_for_percent(70), Some(540));
    assert_eq!(flat_resistance_for_percent(91), None);
    assert_eq!(flat_resistance_for_percent(i32::MIN), Some(i32::MIN));
    for percent in -100..=90 {
        let flat = flat_resistance_for_percent(percent).unwrap();
        assert!(resistance_percent(flat) >= percent);
        assert!(resistance_percent(flat - 1) < percent);
    }
    assert_eq!(apply_player_resistance_reduction(315, 600), 115);
}

#[test]
fn impact_resistance_uses_the_correct_element_and_context() {
    let resistances = Resistances {
        elemental: [200, 310, 240, 100],
        critical: 50,
        rear: 25,
    };
    assert_eq!(
        resistances.effective(ImpactElement::Stasis, true, Position::Rear),
        175
    );
    assert_eq!(
        resistances.effective(ImpactElement::Water, false, Position::Side),
        310
    );
}

#[test]
fn damage_and_inverse_share_the_same_factors() {
    let attack = Attack {
        base_damage: 100.0,
        applicable_mastery: 200,
        final_damage_percent: 20,
        position: Position::Rear,
        critical: true,
    };
    assert!((attack.damage(40).unwrap() - 337.5).abs() < 1e-9);
    assert!((attack.estimate_resistance(337.5).unwrap() - 40.0).abs() < 1e-9);
    assert_eq!(attack.estimate_resistance(0.0), None);
    assert_eq!(
        Attack {
            base_damage: f64::NAN,
            ..attack
        }
        .damage(40),
        None
    );
}

#[test]
fn effective_hp_and_willpower_handle_boundary_cases() {
    assert_eq!(total_hp(100, 150, 25), 1500.0);
    assert_eq!(effective_hp(1000.0, 50, 100, false), Some(2500.0));
    assert!((effective_hp(1000.0, 50, 100, true).unwrap() - 2941.176470588235).abs() < 1e-9);
    assert_eq!(effective_hp(f64::INFINITY, 50, 100, false), None);
    let result = resource_removal(3, 25, 0);
    assert_eq!(result.minimum, 1);
    assert_eq!(result.extra_chance, 0.875);
    assert_eq!(resource_removal(3, 0, 100).minimum, 0);
    assert_eq!(resource_removal(3, 100, 0).minimum, 3);
}

#[test]
fn tackle_sorts_applies_orientation_and_caps_both_losses() {
    let front = |lock| Tackler {
        lock,
        position: Position::Front,
    };
    let rear = |lock| Tackler {
        lock,
        position: Position::Rear,
    };
    assert_eq!(
        tackle_losses(100, 0, &[]),
        Some(TackleLosses { ap: 0, mp: 0 })
    );
    assert_eq!(
        tackle_losses(100, 100, &[front(100)]),
        Some(TackleLosses { ap: 2, mp: 2 })
    );
    assert_eq!(
        tackle_losses(100, 100, &[rear(100)]),
        Some(TackleLosses { ap: 1, mp: 1 })
    );
    assert_eq!(
        tackle_losses(100, 100, &[front(100), rear(200)]),
        tackle_losses(100, 100, &[rear(200), front(100)])
    );
    assert_eq!(
        tackle_losses(100, 0, &[front(u32::MAX)]),
        Some(TackleLosses { ap: 4, mp: 4 })
    );
    assert_eq!(
        tackle_losses(100, 1000, &[front(1)]),
        Some(TackleLosses { ap: 0, mp: 0 })
    );
    assert_eq!(tackle_losses(99, 100, &[front(100)]), None);
}
