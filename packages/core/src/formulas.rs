//! Deterministic combat formulas shared by the solver and the clients.

const RESISTANCE_BASE: f64 = 0.8;
const RESISTANCE_CAP: i32 = 90;

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen(js_name = resistancePercent))]
pub fn resistance_percent(flat: i32) -> i32 {
    let raw = -100.0 * (f64::from(flat) * RESISTANCE_BASE.ln() / 100.0).exp_m1();
    // Exact powers can land just below an integer with floating-point arithmetic.
    ((raw + 1e-10).floor() as i32).min(RESISTANCE_CAP)
}

/// Returns the lowest flat resistance that reaches the requested percentage.
#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen(js_name = flatResistanceForPercent))]
pub fn flat_resistance_for_percent(percent: i32) -> Option<i32> {
    if percent > RESISTANCE_CAP {
        return None;
    }
    if percent == i32::MIN {
        return Some(i32::MIN);
    }
    let estimate =
        (100.0 * (-f64::from(percent) / 100.0).ln_1p() / RESISTANCE_BASE.ln()).ceil() as i32;
    if resistance_percent(estimate - 1) >= percent {
        Some(estimate - 1)
    } else if resistance_percent(estimate) < percent {
        Some(estimate + 1)
    } else {
        Some(estimate)
    }
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen(js_name = applyPlayerResistanceReduction))]
pub fn apply_player_resistance_reduction(flat: i32, reduction: u32) -> i32 {
    flat.saturating_sub(reduction.min(200) as i32)
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Position {
    Front,
    Side,
    Rear,
}

impl Position {
    fn damage_multiplier(self) -> f64 {
        match self {
            Self::Front => 1.0,
            Self::Side => 1.10,
            Self::Rear => 1.25,
        }
    }

    fn tackle_offset(self) -> i64 {
        match self {
            Self::Front => 0,
            Self::Side => 1,
            Self::Rear => 2,
        }
    }
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ImpactElement {
    Fire,
    Water,
    Earth,
    Air,
    Stasis,
}

pub struct Resistances {
    /// Fire, water, earth and air, in that order.
    pub elemental: [i32; 4],
    pub critical: i32,
    pub rear: i32,
}

impl Resistances {
    pub fn effective(&self, element: ImpactElement, critical: bool, position: Position) -> i32 {
        let base = match element {
            ImpactElement::Fire => self.elemental[0],
            ImpactElement::Water => self.elemental[1],
            ImpactElement::Earth => self.elemental[2],
            ImpactElement::Air => self.elemental[3],
            ImpactElement::Stasis => self.elemental.into_iter().fold(i32::MAX, i32::min),
        };
        let bonus_critical = if critical {
            i64::from(self.critical)
        } else {
            0
        };
        let bonus_rear = if position == Position::Rear {
            i64::from(self.rear)
        } else {
            0
        };
        (i64::from(base) + bonus_critical + bonus_rear)
            .clamp(i64::from(i32::MIN), i64::from(i32::MAX)) as i32
    }
}

pub struct Attack {
    pub base_damage: f64,
    pub applicable_mastery: i32,
    pub final_damage_percent: i32,
    pub position: Position,
    pub critical: bool,
}

impl Attack {
    fn unmitigated(&self) -> Option<f64> {
        if !self.base_damage.is_finite() || self.base_damage < 0.0 {
            return None;
        }
        let mastery = (1.0 + f64::from(self.applicable_mastery) / 100.0).max(0.0);
        let final_damage = (1.0 + f64::from(self.final_damage_percent) / 100.0).max(0.0);
        let critical = if self.critical { 1.25 } else { 1.0 };
        finite(
            self.base_damage
                * mastery
                * self.position.damage_multiplier()
                * critical
                * final_damage,
        )
    }

    /// Returns damage before any display rounding.
    pub fn damage(&self, resistance: i32) -> Option<f64> {
        finite(self.unmitigated()? * resistance_multiplier(resistance))
    }

    /// Estimates resistance only when resistance was the sole unknown mitigation.
    pub fn estimate_resistance(&self, observed_damage: f64) -> Option<f64> {
        let baseline = self.unmitigated()?;
        if baseline <= 0.0 || !observed_damage.is_finite() || observed_damage <= 0.0 {
            return None;
        }
        let percent = finite((1.0 - observed_damage / baseline) * 100.0)?;
        // Values above the cap indicate rounding or another mitigation source.
        (percent <= f64::from(RESISTANCE_CAP) + 1e-10)
            .then_some(percent.min(f64::from(RESISTANCE_CAP)))
    }
}

fn finite(value: f64) -> Option<f64> {
    value.is_finite().then_some(value)
}

fn resistance_multiplier(resistance: i32) -> f64 {
    (100.0 - f64::from(resistance.min(RESISTANCE_CAP))) / 100.0
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen(js_name = totalHp))]
pub fn total_hp(level: u32, flat_bonus: i32, percent_bonus: i32) -> f64 {
    let base = (50.0 + f64::from(level) * 10.0 + f64::from(flat_bonus)).max(0.0);
    base * (1.0 + f64::from(percent_bonus) / 100.0).max(0.0)
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen(js_name = receivedDamageMultiplier))]
pub fn received_damage_multiplier(blocked: bool, expert_block: bool) -> f64 {
    match (blocked, expert_block) {
        (false, _) => 1.0,
        (true, false) => 0.8,
        (true, true) => 0.68,
    }
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen(js_name = effectiveHp))]
pub fn effective_hp(
    total_hp: f64,
    resistance: i32,
    block_chance: u32,
    expert_block: bool,
) -> Option<f64> {
    if !total_hp.is_finite() || total_hp < 0.0 {
        return None;
    }
    let probability = f64::from(block_chance.min(100)) / 100.0;
    let expected = 1.0 - (1.0 - received_damage_multiplier(true, expert_block)) * probability;
    finite(total_hp / (resistance_multiplier(resistance) * expected))
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct RemovalOutcome {
    pub minimum: u32,
    /// Probability from 0 to 1 of removing one additional AP or MP.
    pub extra_chance: f64,
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen(js_name = resourceRemoval))]
pub fn resource_removal(
    base: u32,
    attacker_willpower: i32,
    target_willpower: i32,
) -> RemovalOutcome {
    let factor =
        (100 + i64::from(attacker_willpower) - i64::from(target_willpower)).clamp(0, 200) as u64;
    let numerator = u64::from(base) * factor;
    RemovalOutcome {
        minimum: (numerator / 200) as u32,
        extra_chance: (numerator % 200) as f64 / 200.0,
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Tackler {
    pub lock: u32,
    pub position: Position,
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TackleLosses {
    pub ap: u8,
    pub mp: u8,
}

/// The documented formula covers targets of level 100 or higher and up to four adjacent tacklers.
pub fn tackle_losses(level: u32, dodge: u32, tacklers: &[Tackler]) -> Option<TackleLosses> {
    if level < 100 || tacklers.len() > 4 {
        return None;
    }
    let mut locks = [0; 4];
    for (slot, tackler) in locks.iter_mut().zip(tacklers) {
        *slot = i64::from(tackler.lock);
    }
    locks.sort_unstable_by(|a, b| b.cmp(a));
    // Scale by 12 to represent weighted lock without intermediate rounding.
    let lock = locks[0] * 12 + locks[1] * 6 + locks[2] * 4 + locks[3] * 3;
    if lock == 0 {
        return Some(TackleLosses { ap: 0, mp: 0 });
    }
    let dodge = i64::from(dodge) * 12;
    let orientation = tacklers
        .iter()
        .map(|t| t.position.tackle_offset())
        .min()
        .unwrap_or(0);
    // Algebraically equivalent to floor((X + 1) * 4 - orientation).
    let total =
        ((40 * lock - 16 * dodge).div_euclid(3 * (lock + dodge)) - orientation).clamp(0, 8) as u8;
    Some(TackleLosses {
        ap: total / 2,
        mp: total.div_ceil(2),
    })
}

#[cfg(target_arch = "wasm32")]
mod web {
    use super::*;
    use wasm_bindgen::prelude::*;

    #[wasm_bindgen(js_name = effectiveResistance)]
    pub fn effective_resistance(
        elemental: &[i32],
        critical_bonus: i32,
        rear_bonus: i32,
        element: ImpactElement,
        critical: bool,
        position: Position,
    ) -> Option<i32> {
        let resistances = Resistances {
            elemental: elemental.try_into().ok()?,
            critical: critical_bonus,
            rear: rear_bonus,
        };
        Some(resistances.effective(element, critical, position))
    }

    #[wasm_bindgen(js_name = Attack)]
    pub struct WebAttack(Attack);

    #[wasm_bindgen(js_class = Attack)]
    impl WebAttack {
        #[wasm_bindgen(constructor)]
        pub fn new(
            base_damage: f64,
            applicable_mastery: i32,
            final_damage_percent: i32,
            position: Position,
            critical: bool,
        ) -> Self {
            Self(Attack {
                base_damage,
                applicable_mastery,
                final_damage_percent,
                position,
                critical,
            })
        }

        pub fn damage(&self, resistance: i32) -> Option<f64> {
            self.0.damage(resistance)
        }

        #[wasm_bindgen(js_name = estimateResistance)]
        pub fn estimate_resistance(&self, observed_damage: f64) -> Option<f64> {
            self.0.estimate_resistance(observed_damage)
        }
    }

    #[wasm_bindgen(js_name = tackleLosses)]
    pub fn web_tackle_losses(
        level: u32,
        dodge: u32,
        locks: &[u32],
        orientations: &[u8],
    ) -> Option<TackleLosses> {
        if locks.len() != orientations.len() || locks.len() > 4 {
            return None;
        }
        let tacklers = locks
            .iter()
            .zip(orientations)
            .map(|(&lock, &orientation)| {
                let position = match orientation {
                    0 => Position::Front,
                    1 => Position::Side,
                    2 => Position::Rear,
                    _ => return None,
                };
                Some(Tackler { lock, position })
            })
            .collect::<Option<Vec<_>>>()?;
        tackle_losses(level, dodge, &tacklers)
    }
}
