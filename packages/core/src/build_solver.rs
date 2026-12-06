//! Bounded search over normalized equipment variants.

use crate::constraint_reality::{
    Assessment, Candidate, Context, Goal, GoalMode, Metric, Stats, Sublimation, assess,
};
use crate::formulas::resistance_percent;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Rarity {
    #[default]
    Ordinary,
    Relic,
    Epic,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Equipment {
    pub item_id: u32,
    pub option: Candidate,
    #[serde(default)]
    pub rarity: Rarity,
    pub unique_group: Option<u32>,
    #[serde(default)]
    pub blocked_slots: Vec<u16>,
    pub criteria: Option<Criterion>,
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Comparison {
    Less,
    LessOrEqual,
    Equal,
    GreaterOrEqual,
    Greater,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Criterion {
    Stat {
        metric: Metric,
        comparison: Comparison,
        value: i32,
    },
    All {
        rules: Vec<Criterion>,
    },
    Any {
        rules: Vec<Criterion>,
    },
    /// The catalog adapter did not establish that this restriction can be evaluated.
    Unsupported,
}

impl Criterion {
    fn matches(&self, stats: Stats) -> bool {
        match self {
            Self::Stat {
                metric,
                comparison,
                value,
            } => {
                let observed = match metric {
                    Metric::Ap => stats.ap,
                    Metric::Mp => stats.mp,
                    Metric::Critical => stats.critical,
                    _ => metric_value(*metric, stats),
                };
                match comparison {
                    Comparison::Less => observed < *value,
                    Comparison::LessOrEqual => observed <= *value,
                    Comparison::Equal => observed == *value,
                    Comparison::GreaterOrEqual => observed >= *value,
                    Comparison::Greater => observed > *value,
                }
            }
            Self::All { rules } => {
                !rules.is_empty() && rules.iter().all(|rule| rule.matches(stats))
            }
            Self::Any { rules } => rules.iter().any(|rule| rule.matches(stats)),
            Self::Unsupported => false,
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct Pin {
    pub slot: u16,
    pub item_id: u32,
}

#[derive(Debug, Deserialize)]
pub struct SolveRequest {
    pub context: Context,
    /// Concrete aptitude allocation used by this search.
    #[serde(default)]
    pub aptitudes: Stats,
    pub candidates: Vec<Equipment>,
    pub goals: Vec<Goal>,
    #[serde(default)]
    pub pinned: Vec<Pin>,
    #[serde(default)]
    pub banned: Vec<u32>,
    #[serde(default)]
    pub required_slots: Vec<u16>,
    pub max_nodes: u32,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SolveStatus {
    Optimal,
    Infeasible,
    LimitReached,
    PendingQuote,
}

#[derive(Debug, Serialize)]
pub struct SelectedItem {
    pub item_id: u32,
    pub slot: u16,
    /// Index into the original candidates array, including the chosen enchantment variant.
    pub candidate_index: usize,
    pub source: ItemSource,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ItemSource {
    Owned,
    Market,
    PendingQuote,
}

#[derive(Debug, Serialize)]
pub struct Build {
    pub items: Vec<SelectedItem>,
    pub stats: Stats,
    pub kamas: Option<u64>,
    pub known_kamas: u64,
    pub budget_verified: bool,
    pub shards: u64,
}

#[derive(Debug, Serialize)]
pub struct SolveResult {
    pub status: SolveStatus,
    pub build: Option<Build>,
    pub assessments: Vec<Assessment>,
    pub visited_nodes: u32,
    /// Example of a rejected final state, when one was evaluated and no build was found.
    pub condition_failure: Option<ConditionFailure>,
}

#[derive(Debug, Serialize)]
pub struct ConditionFailure {
    pub item_id: u32,
    pub slot: u16,
    pub candidate_index: usize,
    pub stats: Stats,
}

type Totals = [i64; 7];

struct Slot {
    required: bool,
    options: Vec<Choice>,
}

#[derive(Clone, Copy)]
struct Choice {
    index: usize,
    source: ItemSource,
}

pub fn solve(request: &SolveRequest) -> Result<SolveResult, &'static str> {
    solve_with_stock(request, None)
}

pub(crate) fn solve_with_stock(
    request: &SolveRequest,
    stock: Option<&BTreeMap<u32, u32>>,
) -> Result<SolveResult, &'static str> {
    if request.max_nodes == 0 {
        return Err("max_nodes must be positive");
    }
    let mut pins = BTreeMap::new();
    for pin in &request.pinned {
        if pins
            .insert(pin.slot, pin.item_id)
            .is_some_and(|old| old != pin.item_id)
        {
            return Err("conflicting pins for the same slot");
        }
    }
    let banned: HashSet<_> = request.banned.iter().copied().collect();
    let mut slots = BTreeMap::new();
    for slot in pins.keys().chain(&request.required_slots) {
        slots.insert(
            *slot,
            Slot {
                required: true,
                options: Vec::new(),
            },
        );
    }
    let mut reality = Vec::new();
    let mut context = request.context.clone();
    context.aptitude_ceiling = request.aptitudes;
    for (index, item) in request.candidates.iter().enumerate() {
        let slot = item.option.slot;
        if item.option.rune_level > 10 {
            return Err("invalid candidate rune level");
        }
        if banned.contains(&item.item_id) || pins.get(&slot).is_some_and(|&id| id != item.item_id) {
            continue;
        }
        let mut choices = Vec::new();
        if stock.is_some_and(|counts| counts.contains_key(&item.item_id))
            && item.option.rune_level == 0
            && item.option.shards == 0
            && item.option.sublimation == Sublimation::None
        {
            let mut owned = item.option.clone();
            owned.kamas = Some(0);
            if context.allows(&owned) {
                reality.push(owned);
                choices.push(Choice {
                    index,
                    source: ItemSource::Owned,
                });
            }
        }
        if context.allows(&item.option) {
            reality.push(item.option.clone());
            if let Some(source) = item.option.kamas.map(|_| ItemSource::Market).or_else(|| {
                (stock.is_some() || context.kamas_budget.is_none())
                    .then_some(ItemSource::PendingQuote)
            }) {
                choices.push(Choice { index, source });
            }
        }
        if !choices.is_empty() {
            slots
                .entry(slot)
                .or_insert_with(|| Slot {
                    required: false,
                    options: Vec::new(),
                })
                .options
                .extend(choices);
        }
    }
    if slots.len() > 64 {
        return Err("too many equipment slots");
    }
    let assessments = assess(&context, &reality, &request.goals)?;
    let mut slots: Vec<_> = slots.into_values().collect();
    // Fill mandatory and most constrained positions first. Stable ordering keeps ties repeatable.
    slots.sort_by_key(|slot| (!slot.required, slot.options.len()));
    let base = add(totals(context.base), totals(request.aptitudes));
    let mut suffix = vec![[0; 7]; slots.len() + 1];
    for depth in (0..slots.len()).rev() {
        let mut ceiling = [0; 7];
        for choice in &slots[depth].options {
            let values = totals(request.candidates[choice.index].option.stats);
            ceiling = std::array::from_fn(|n| ceiling[n].max(values[n]));
        }
        suffix[depth] = add(suffix[depth + 1], ceiling);
    }
    let mut search = Search {
        request,
        stock,
        slots: &slots,
        suffix: &suffix,
        assessments: &assessments,
        base,
        best: None,
        condition_failure: None,
        visited: 0,
        limited: false,
    };
    search.visit(0, base, Cost::default(), &mut Vec::new());
    let status = if search.limited {
        SolveStatus::LimitReached
    } else if let Some((_, build)) = &search.best {
        if stock.is_some() && !build.budget_verified {
            SolveStatus::PendingQuote
        } else {
            SolveStatus::Optimal
        }
    } else {
        SolveStatus::Infeasible
    };
    let visited_nodes = search.visited;
    let build = search.best.map(|(_, build)| build);
    let condition_failure = if build.is_none() {
        search.condition_failure
    } else {
        None
    };
    Ok(SolveResult {
        status,
        build,
        assessments,
        visited_nodes,
        condition_failure,
    })
}

#[derive(Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord)]
struct Cost {
    unknown: u32,
    kamas: u128,
    shards: u128,
    purchases: u32,
}

impl Cost {
    fn with(self, option: &Candidate, source: ItemSource) -> Self {
        if source == ItemSource::Owned {
            return self;
        }
        Self {
            unknown: self.unknown + u32::from(option.kamas.is_none()),
            kamas: self.kamas + u128::from(option.kamas.unwrap_or(0)),
            purchases: self.purchases + 1,
            shards: self.shards + u128::from(option.shards),
        }
    }
}

struct Search<'a> {
    request: &'a SolveRequest,
    stock: Option<&'a BTreeMap<u32, u32>>,
    slots: &'a [Slot],
    suffix: &'a [Totals],
    assessments: &'a [Assessment],
    base: Totals,
    best: Option<((u64, Cost, usize), Build)>,
    condition_failure: Option<ConditionFailure>,
    visited: u32,
    limited: bool,
}

impl Search<'_> {
    fn visit(&mut self, depth: usize, current: Totals, cost: Cost, picked: &mut Vec<Choice>) {
        if self.visited >= self.request.max_nodes {
            self.limited = true;
            return;
        }
        self.visited += 1;
        let optimistic = stats(add(current, self.suffix[depth]));
        let Some(penalty) = goal_penalty(self.assessments, optimistic) else {
            return;
        };
        if self
            .best
            .as_ref()
            .is_some_and(|(score, _)| (penalty, cost, picked.len()) >= *score)
        {
            return;
        }
        if depth == self.slots.len() {
            self.evaluate(cost, picked);
            return;
        }
        for &choice in &self.slots[depth].options {
            let item = &self.request.candidates[choice.index];
            let next = cost.with(&item.option, choice.source);
            if choice.source == ItemSource::Owned {
                let already_used = picked
                    .iter()
                    .filter(|prior| {
                        prior.source == ItemSource::Owned
                            && self.request.candidates[prior.index].item_id == item.item_id
                    })
                    .count() as u32;
                let available = self
                    .stock
                    .and_then(|stock| stock.get(&item.item_id))
                    .copied()
                    .unwrap_or(0);
                if already_used >= available {
                    continue;
                }
            }
            if self
                .request
                .context
                .kamas_budget
                .is_some_and(|limit| next.kamas > u128::from(limit))
                || self
                    .request
                    .context
                    .shard_budget
                    .is_some_and(|limit| next.shards > u128::from(limit))
                || next.kamas > u128::from(u64::MAX)
                || next.shards > u128::from(u64::MAX)
                || picked
                    .iter()
                    .any(|prior| !compatible(&self.request.candidates[prior.index], item))
            {
                continue;
            }
            picked.push(choice);
            self.visit(
                depth + 1,
                add(current, totals(item.option.stats)),
                next,
                picked,
            );
            picked.pop();
            if self.limited {
                return;
            }
        }
        if !self.slots[depth].required {
            self.visit(depth + 1, current, cost, picked);
        }
    }

    fn evaluate(&mut self, cost: Cost, picked: &[Choice]) {
        // Recalculate from the selected variants instead of trusting the traversal totals.
        let selected: Vec<_> = picked
            .iter()
            .map(|choice| &self.request.candidates[choice.index])
            .collect();
        let final_stats = stats(
            selected
                .iter()
                .fold(self.base, |sum, item| add(sum, totals(item.option.stats))),
        );
        if let Some((position, item)) = selected.iter().enumerate().find(|(_, item)| {
            item.criteria
                .as_ref()
                .is_some_and(|criterion| !criterion.matches(final_stats))
        }) {
            self.condition_failure.get_or_insert(ConditionFailure {
                item_id: item.item_id,
                slot: item.option.slot,
                candidate_index: picked[position].index,
                stats: final_stats,
            });
            return;
        }
        let Some(penalty) = goal_penalty(self.assessments, final_stats) else {
            return;
        };
        let score = (penalty, cost, selected.len());
        if self.best.as_ref().is_some_and(|(best, _)| score >= *best) {
            return;
        }
        let mut items: Vec<_> = picked
            .iter()
            .zip(selected)
            .map(|(choice, item)| SelectedItem {
                item_id: item.item_id,
                slot: item.option.slot,
                candidate_index: choice.index,
                source: choice.source,
            })
            .collect();
        items.sort_unstable_by_key(|item| item.slot);
        self.best = Some((
            score,
            Build {
                items,
                stats: final_stats,
                kamas: (cost.unknown == 0).then_some(cost.kamas as u64),
                known_kamas: cost.kamas as u64,
                budget_verified: cost.unknown == 0,
                shards: cost.shards as u64,
            },
        ));
    }
}

fn compatible(a: &Equipment, b: &Equipment) -> bool {
    !a.blocked_slots.contains(&b.option.slot)
        && !b.blocked_slots.contains(&a.option.slot)
        && !(a.rarity != Rarity::Ordinary && a.rarity == b.rarity)
        && !(a.unique_group.is_some() && a.unique_group == b.unique_group)
}

fn goal_penalty(goals: &[Assessment], stats: Stats) -> Option<u64> {
    let mut penalty = 0_u64;
    for goal in goals {
        let deficit =
            (i64::from(goal.effective_target) - i64::from(metric_value(goal.metric, stats))).max(0);
        if deficit != 0 && goal.effective_mode == GoalMode::Strict {
            return None;
        }
        penalty = penalty.saturating_add(deficit as u64);
    }
    Some(penalty)
}

fn metric_value(metric: Metric, stats: Stats) -> i32 {
    match metric {
        Metric::Ap => stats.ap.max(0),
        Metric::Mp => stats.mp.max(0),
        Metric::Critical => stats.critical.clamp(0, 100),
        Metric::FireResistance => resistance_percent(stats.resistance[0]),
        Metric::WaterResistance => resistance_percent(stats.resistance[1]),
        Metric::EarthResistance => resistance_percent(stats.resistance[2]),
        Metric::AirResistance => resistance_percent(stats.resistance[3]),
        Metric::AllResistances => {
            resistance_percent(stats.resistance.into_iter().fold(i32::MAX, i32::min))
        }
    }
}

fn totals(stats: Stats) -> Totals {
    [
        stats.ap,
        stats.mp,
        stats.critical,
        stats.resistance[0],
        stats.resistance[1],
        stats.resistance[2],
        stats.resistance[3],
    ]
    .map(i64::from)
}

fn add(left: Totals, right: Totals) -> Totals {
    std::array::from_fn(|i| left[i] + right[i])
}

fn stats(values: Totals) -> Stats {
    let [ap, mp, critical, fire, water, earth, air] =
        values.map(|n| n.clamp(i64::from(i32::MIN), i64::from(i32::MAX)) as i32);
    Stats {
        ap,
        mp,
        critical,
        resistance: [fire, water, earth, air],
    }
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen(js_name = solveBuild)]
pub fn solve_build(json: &str) -> Result<String, wasm_bindgen::JsValue> {
    use wasm_bindgen::JsValue;
    let request =
        serde_json::from_str(json).map_err(|error| JsValue::from_str(&error.to_string()))?;
    let result = solve(&request).map_err(JsValue::from_str)?;
    serde_json::to_string(&result).map_err(|error| JsValue::from_str(&error.to_string()))
}
