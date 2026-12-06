//! Admissible upper bounds for preflight checks before joint build search.

use crate::formulas::{flat_resistance_for_percent, resistance_percent};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize)]
#[serde(default)]
pub struct Stats {
    pub ap: i32,
    pub mp: i32,
    pub critical: i32,
    /// Flat resistance in fire, water, earth and air order.
    pub resistance: [i32; 4],
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Sublimation {
    None,
    Standard,
    Special,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Candidate {
    /// A concrete equip position. Emit an option per eligible position.
    pub slot: u16,
    pub required_level: u32,
    /// Incremental cost. Use zero for a piece already owned and None for unknown prices.
    pub kamas: Option<u64>,
    pub shards: u64,
    pub rune_level: u8,
    pub sublimation: Sublimation,
    /// Complete contribution of this variant, including its selected enchantments.
    pub stats: Stats,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Context {
    pub level: u32,
    pub kamas_budget: Option<u64>,
    pub shard_budget: Option<u64>,
    pub max_rune_level: u8,
    pub allow_standard_sublimations: bool,
    pub allow_special_sublimations: bool,
    pub base: Stats,
    /// Independent per-stat aptitude ceilings. They need not be simultaneously achievable.
    pub aptitude_ceiling: Stats,
}

impl Context {
    pub(crate) fn allows(&self, option: &Candidate) -> bool {
        option.required_level <= self.level
            && option.rune_level <= self.max_rune_level
            && self
                .kamas_budget
                .is_none_or(|budget| option.kamas.unwrap_or(0) <= budget)
            && self
                .shard_budget
                .is_none_or(|budget| option.shards <= budget)
            && match option.sublimation {
                Sublimation::None => true,
                Sublimation::Standard => self.allow_standard_sublimations,
                Sublimation::Special => self.allow_special_sublimations,
            }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum Metric {
    Ap,
    Mp,
    Critical,
    FireResistance,
    WaterResistance,
    EarthResistance,
    AirResistance,
    AllResistances,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum GoalMode {
    Strict,
    Preferred,
}

#[derive(Clone, Copy, Debug, Deserialize)]
pub struct Goal {
    pub metric: Metric,
    pub target: i32,
    pub mode: GoalMode,
}

#[derive(Debug, Serialize)]
pub struct Assessment {
    pub metric: Metric,
    pub requested_target: i32,
    pub requested_mode: GoalMode,
    /// Optimistic ceiling, not evidence of a legal combination.
    pub upper_bound: i32,
    pub effective_target: i32,
    pub effective_mode: GoalMode,
    pub adjusted: bool,
    pub required_flat_resistance: Option<i32>,
}

/// Values omitted from the catalog or aptitude ceilings can invalidate any upper bound.
/// Supply complete, additive candidates for the requested level and settings.
pub fn assess(
    context: &Context,
    catalog: &[Candidate],
    goals: &[Goal],
) -> Result<Vec<Assessment>, &'static str> {
    if context.level == 0
        || context.max_rune_level > 10
        || catalog.iter().any(|option| option.rune_level > 10)
    {
        return Err("invalid level or rune level");
    }
    let eligible: Vec<&Candidate> = catalog
        .iter()
        .filter(|option| context.allows(option))
        .collect();

    let total = |stat| total_bound(context, &eligible, stat);
    let flat_bound = |index| total(Stat::Resistance(index));
    let mut cache = HashMap::new();
    Ok(goals
        .iter()
        .map(|goal| {
            let upper_bound = *cache
                .entry(goal.metric)
                .or_insert_with(|| match goal.metric {
                    Metric::Ap => total(Stat::Ap).max(0),
                    Metric::Mp => total(Stat::Mp).max(0),
                    Metric::Critical => total(Stat::Critical).clamp(0, 100),
                    Metric::FireResistance => resistance_percent(flat_bound(0)),
                    Metric::WaterResistance => resistance_percent(flat_bound(1)),
                    Metric::EarthResistance => resistance_percent(flat_bound(2)),
                    Metric::AirResistance => resistance_percent(flat_bound(3)),
                    Metric::AllResistances => {
                        resistance_percent((0..4).map(flat_bound).min().unwrap_or(0))
                    }
                });
            let adjusted = goal.target > upper_bound;
            let required_flat_resistance = match goal.metric {
                Metric::Ap | Metric::Mp | Metric::Critical => None,
                _ => flat_resistance_for_percent(goal.target),
            };
            Assessment {
                metric: goal.metric,
                requested_target: goal.target,
                requested_mode: goal.mode,
                upper_bound,
                effective_target: goal.target.min(upper_bound),
                effective_mode: if adjusted {
                    GoalMode::Preferred
                } else {
                    goal.mode
                },
                adjusted,
                required_flat_resistance,
            }
        })
        .collect())
}

#[derive(Clone, Copy)]
enum Stat {
    Ap,
    Mp,
    Critical,
    Resistance(usize),
}

impl Stat {
    fn get(self, stats: Stats) -> i32 {
        match self {
            Self::Ap => stats.ap,
            Self::Mp => stats.mp,
            Self::Critical => stats.critical,
            Self::Resistance(index) => stats.resistance[index],
        }
    }
}

fn total_bound(context: &Context, eligible: &[&Candidate], stat: Stat) -> i32 {
    let mut slots = HashMap::<u16, u64>::new();
    let positive: Vec<(&Candidate, u64)> = eligible
        .iter()
        .filter_map(|&option| {
            let value = stat.get(option.stats);
            (value > 0).then_some((option, value as u64))
        })
        .collect();
    for &(option, value) in &positive {
        let best = slots.entry(option.slot).or_default();
        *best = (*best).max(value);
    }
    let mut bound: u64 = slots.values().sum();
    // Each relaxation ignores different constraints. The smallest bound is still optimistic.
    if let Some(budget) = context.kamas_budget {
        bound = bound.min(fractional_bound(
            budget,
            positive
                .iter()
                .map(|(option, value)| (option.kamas.unwrap_or(0), *value)),
        ));
    }
    if let Some(budget) = context.shard_budget {
        bound = bound.min(fractional_bound(
            budget,
            positive
                .iter()
                .map(|(option, value)| (option.shards, *value)),
        ));
    }
    let total = i128::from(stat.get(context.base))
        + i128::from(stat.get(context.aptitude_ceiling))
        + i128::from(bound);
    total.clamp(i128::from(i32::MIN), i128::from(i32::MAX)) as i32
}

fn fractional_bound(mut budget: u64, options: impl Iterator<Item = (u64, u64)>) -> u64 {
    let mut paid = Vec::new();
    let mut total = 0_u64;
    for (cost, value) in options {
        if cost == 0 {
            total = total.saturating_add(value);
        } else {
            paid.push((cost, value));
        }
    }
    paid.sort_unstable_by(|&(cost_a, value_a), &(cost_b, value_b)| {
        (u128::from(value_b) * u128::from(cost_a)).cmp(&(u128::from(value_a) * u128::from(cost_b)))
    });
    for (cost, value) in paid {
        if cost > budget {
            // Integral stats permit flooring an optimistic fractional maximum.
            let partial = u128::from(value) * u128::from(budget) / u128::from(cost);
            return total.saturating_add(partial as u64);
        }
        budget -= cost;
        total = total.saturating_add(value);
    }
    total
}

#[cfg(target_arch = "wasm32")]
mod web {
    use super::*;
    use wasm_bindgen::prelude::*;

    #[derive(Deserialize)]
    struct Input {
        context: Context,
        candidates: Vec<Candidate>,
        goals: Vec<Goal>,
    }

    #[wasm_bindgen(js_name = assessBuildGoals)]
    pub fn assess_build_goals(json: &str) -> Result<String, JsValue> {
        let input: Input =
            serde_json::from_str(json).map_err(|error| JsValue::from_str(&error.to_string()))?;
        let result =
            assess(&input.context, &input.candidates, &input.goals).map_err(JsValue::from_str)?;
        serde_json::to_string(&result).map_err(|error| JsValue::from_str(&error.to_string()))
    }
}
