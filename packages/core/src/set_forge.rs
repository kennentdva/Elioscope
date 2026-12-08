//! SetForge: builds a whole Wakfu set from zero.
//!
//! The player gives a level, the elements and damage masteries they play, hard
//! minimums (11 AP, 5 MP, 30 % critical…) and an ordered list of priorities.
//! The engine picks one piece per slot from the full catalog, respecting
//! Wakfu's equipment rules (one epic, one relic, two different rings, a
//! two-handed weapon frees no second hand), and returns a few distinct sets.
//!
//! Search: the best candidates per slot for these goals, then a greedy set
//! improved piece by piece (with paired moves for epic/relic and two-handed
//! weapons) from several deterministic starts. It is a heuristic: results are
//! good sets, not a proof of the best one, and the result says so.

use crate::formulas::resistance_percent;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};

/// Characteristics, in the order of `scripts/prepare-solver-catalog.ts`.
pub const KEYS: [&str; 33] = [
    "hp", "ap", "mp", "wp", "range", "critical", "block", "dodge", "tackle", "initiative", "willpower",
    "mastery_elemental", "mastery_fire", "mastery_water", "mastery_earth", "mastery_air",
    "mastery_melee", "mastery_distance", "mastery_critical", "mastery_rear", "mastery_berserk", "mastery_heal",
    "res_elemental", "res_fire", "res_water", "res_earth", "res_air", "res_critical", "res_rear",
    "armor_given", "armor_received", "wisdom", "prospecting",
];
const N: usize = KEYS.len();
const MASTERY_ELEMENTAL: usize = 11;
const MASTERY_FIRE: usize = 12;
const RES_ELEMENTAL: usize = 22;
const RES_FIRE: usize = 23;

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Rarity {
    Ordinary,
    Relic,
    Epic,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
pub struct Spread {
    pub value: i32,
    pub elements: u8,
}

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
pub struct Characteristics {
    #[serde(flatten)]
    pub values: HashMap<String, i32>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub random_masteries: Vec<Spread>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub random_resistances: Vec<Spread>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Piece {
    pub item_id: u32,
    pub level: u32,
    pub slot_ids: Vec<u32>,
    #[serde(default)]
    pub blocked_slots: Vec<u32>,
    pub rarity: Rarity,
    pub characteristics: Characteristics,
    /// Equip conditions not checked by a person yet.
    #[serde(default)]
    pub unverified: bool,
    /// Nation weapon or ring: needs a nation and a PvP rank.
    #[serde(default)]
    pub nation: bool,
    /// The player already has a copy: it costs nothing.
    #[serde(default)]
    pub owned: bool,
    /// Known market price in kamas; `None` when nobody recorded one.
    #[serde(default)]
    pub kamas: Option<u64>,
    /// Rarities of one item share it: Wakfu never lets two of them be worn together.
    #[serde(default)]
    pub family: Option<u32>,
}

/// What the set is measured by: a characteristic or a derived total.
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case", tag = "kind", content = "key")]
pub enum Target {
    /// A raw characteristic such as `ap` or `hp`.
    Stat(String),
    /// Elemental mastery of the weakest chosen element plus the chosen damage masteries.
    Mastery,
    /// Flat resistance of the weakest element.
    ResistanceMin,
    /// Pieces the player already has.
    Owned,
    /// Kamas left unspent: minus the known price of the pieces to buy. A budget
    /// is a minimum of `-budget`. Pieces without a known price count as 0 and
    /// are reported apart.
    Savings,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Minimum {
    pub target: Target,
    pub value: i32,
}

#[derive(Clone, Debug, Deserialize)]
pub struct ForgeRequest {
    /// Highest piece level allowed (the character level).
    pub level: u32,
    /// Lowest piece level considered; pieces far below the level are rarely useful.
    #[serde(default)]
    pub min_level: u32,
    /// Chosen elements: 0 fire, 1 water, 2 earth, 3 air.
    pub elements: Vec<u8>,
    /// Damage masteries that count for this character, e.g. `mastery_melee`, `mastery_rear`.
    #[serde(default)]
    pub damage_masteries: Vec<String>,
    /// Character without equipment (level HP, 6 AP, 3 MP, 6 WP…).
    #[serde(default)]
    pub base: Characteristics,
    #[serde(default)]
    pub minimums: Vec<Minimum>,
    /// Most important first.
    pub priorities: Vec<Target>,
    pub pieces: Vec<Piece>,
    #[serde(default)]
    pub pinned: BTreeMap<u32, u32>,
    #[serde(default)]
    pub banned: Vec<u32>,
    /// Slots left empty on purpose (a costume, a mount the player won't use).
    #[serde(default)]
    pub skipped_slots: Vec<u32>,
    #[serde(default = "default_proposals")]
    pub proposals: usize,
    /// Nation pieces are left out unless the player has the rank for them.
    #[serde(default)]
    pub allow_nation: bool,
}

fn default_proposals() -> usize {
    3
}

#[derive(Clone, Debug, Serialize)]
pub struct ForgedItem {
    pub slot: u32,
    pub item_id: u32,
    pub unverified: bool,
    pub owned: bool,
    /// Known price when it has to be bought.
    pub kamas: Option<u64>,
}

#[derive(Clone, Debug, Serialize)]
pub struct Shortfall {
    pub target: Target,
    pub wanted: i32,
    pub reached: i32,
    /// True when no set of this catalog can reach it, whatever else is given up:
    /// the best piece of every slot together stays below `wanted`.
    pub impossible: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct Proposal {
    /// "priority" (first goal rules), "balanced" (trades a little of it), or "alternative".
    pub style: &'static str,
    pub items: Vec<ForgedItem>,
    pub totals: BTreeMap<String, i32>,
    /// Elemental mastery of the weakest chosen element plus damage masteries.
    pub mastery: i32,
    /// Flat resistance per element (fire, water, earth, air) with random resistances placed.
    pub resistance: [i32; 4],
    pub resistance_percent: [i32; 4],
    /// Minimums this set does not reach. Empty when all are met.
    pub shortfalls: Vec<Shortfall>,
    pub unverified_pieces: usize,
    /// Pieces already owned, known kamas to spend on the rest, and pieces to buy with no known price.
    pub owned_pieces: usize,
    pub kamas: u64,
    pub unpriced_pieces: usize,
}

#[derive(Clone, Debug, Serialize)]
pub struct ForgeResult {
    pub proposals: Vec<Proposal>,
    /// Pieces that passed level and slot filters.
    pub considered: usize,
    /// Always "heuristic": good sets, not a proof of the best one.
    pub method: &'static str,
}

/// Totals of a set: flat characteristics and random-element pools by element count.
#[derive(Clone, Copy)]
struct Sum {
    v: [i64; N],
    /// Random masteries summed by their element count (index 1..=4).
    rm: [i64; 5],
    rr: [i64; 5],
    /// Known price of the pieces to buy, pieces owned, pieces to buy without a price.
    kamas: i64,
    owned: i64,
    unpriced: i64,
}

impl Sum {
    fn zero() -> Self {
        Self { v: [0; N], rm: [0; 5], rr: [0; 5], kamas: 0, owned: 0, unpriced: 0 }
    }
    fn add(&mut self, other: &Sum, sign: i64) {
        for i in 0..N {
            self.v[i] += sign * other.v[i];
        }
        for i in 0..5 {
            self.rm[i] += sign * other.rm[i];
            self.rr[i] += sign * other.rr[i];
        }
        self.kamas += sign * other.kamas;
        self.owned += sign * other.owned;
        self.unpriced += sign * other.unpriced;
    }
}

fn to_sum(c: &Characteristics) -> Result<Sum, String> {
    let mut sum = Sum::zero();
    for (key, value) in &c.values {
        let index = KEYS.iter().position(|k| k == key).ok_or_else(|| format!("característica desconocida: {key}"))?;
        sum.v[index] += i64::from(*value);
    }
    for spread in &c.random_masteries {
        sum.rm[usize::from(spread.elements.clamp(1, 4))] += i64::from(spread.value);
    }
    for spread in &c.random_resistances {
        sum.rr[usize::from(spread.elements.clamp(1, 4))] += i64::from(spread.value);
    }
    Ok(sum)
}

/// How the set is judged, precomputed from the request.
struct Judge {
    elements: Vec<usize>,
    damage: Vec<usize>,
    minimums: Vec<(Target, i64)>,
    priorities: Vec<(Target, f64)>,
}

impl Judge {
    fn stat_index(key: &str) -> Option<usize> {
        KEYS.iter().position(|k| *k == key)
    }

    /// Mastery of the weakest chosen element. A random mastery over `n` elements
    /// reaches `min(n, k)` of the `k` chosen ones; spread evenly that is
    /// `value × min(n, k) / k` on each, exact when `n ≥ k`.
    fn mastery(&self, s: &Sum) -> i64 {
        let k = self.elements.len().max(1) as i64;
        let spread: i64 = (1..=4).map(|n| s.rm[n] * (n as i64).min(k) / k).sum();
        let weakest = self
            .elements
            .iter()
            .map(|&e| s.v[MASTERY_FIRE + e])
            .min()
            .unwrap_or(0);
        s.v[MASTERY_ELEMENTAL] + weakest + spread + self.damage.iter().map(|&i| s.v[i]).sum::<i64>()
    }

    /// Flat resistance per element, placing random resistances where the set is weakest.
    fn resistances(s: &Sum) -> [i64; 4] {
        let mut res: [i64; 4] = std::array::from_fn(|e| s.v[RES_ELEMENTAL] + s.v[RES_FIRE + e]);
        // Larger spreads first; each spread lands on its `n` weakest elements,
        // poured 10 at a time as a player would. Over 4 elements order doesn't matter.
        for n in (1..=4).rev() {
            let mut left = s.rr[n];
            if n == 4 {
                res = res.map(|r| r + left);
                continue;
            }
            while left > 0 {
                let mut order = [0usize, 1, 2, 3];
                order.sort_by_key(|&e| res[e]);
                // The n weakest stay the weakest until they reach the next one:
                // pour every 10 up to there at once (same result, far fewer rounds).
                let gap = res[order[n]] - res[order[n - 1]];
                let step = left.min((gap / 10 * 10).max(10));
                for &e in order.iter().take(n) {
                    res[e] += step;
                }
                left -= step;
            }
            // A penalty (negative spread) lands on the n strongest, where it hurts least.
            while left < 0 {
                let mut order = [0usize, 1, 2, 3];
                order.sort_by_key(|&e| std::cmp::Reverse(res[e]));
                let gap = res[order[n - 1]] - res[order[n]];
                let step = (-left).min((gap / 10 * 10).max(10));
                for &e in order.iter().take(n) {
                    res[e] -= step;
                }
                left += step;
            }
        }
        res
    }

    fn value(&self, target: &Target, s: &Sum) -> i64 {
        match target {
            Target::Stat(key) => Self::stat_index(key).map_or(0, |i| s.v[i]),
            Target::Mastery => self.mastery(s),
            Target::ResistanceMin => Self::resistances(s).into_iter().min().unwrap_or(0),
            Target::Owned => s.owned,
            Target::Savings => -s.kamas,
        }
    }
}

struct Forge<'a> {
    request: &'a ForgeRequest,
    judge: Judge,
    pieces: Vec<(usize, Sum)>,
    /// Candidate piece indexes per slot (indexes into `pieces`).
    slots: Vec<(u32, Vec<usize>)>,
    /// The few best candidates per slot, tried two at a time when single changes stall.
    top: Vec<Vec<usize>>,
    /// Upper bound per raw characteristic: base plus the best piece of every slot.
    ceiling: HashMap<Target, i64>,
    base: Sum,
    /// Typical reach of each target, to compare points of PA with points of mastery.
    scale: HashMap<Target, f64>,
}

type Set = Vec<Option<usize>>;

impl<'a> Forge<'a> {
    fn piece(&self, index: usize) -> &'a Piece {
        &self.request.pieces[self.pieces[index].0]
    }

    fn total(&self, set: &Set) -> Sum {
        let mut total = self.base;
        for &choice in set.iter().flatten() {
            total.add(&self.pieces[choice].1, 1);
        }
        total
    }

    /// Higher is better. Missing minimums weigh far more than any priority.
    fn score(&self, set: &Set) -> f64 {
        self.score_sum(&self.total(set))
    }

    fn score_sum(&self, total: &Sum) -> f64 {
        let total = *total;
        let mut score = 0.0;
        for (target, wanted) in &self.judge.minimums {
            let reached = self.judge.value(target, &total);
            if reached < *wanted {
                let scale = self.scale.get(target).copied().unwrap_or(1.0);
                score -= 1000.0 * ((wanted - reached) as f64 / scale + 0.05);
            }
        }
        for (target, weight) in &self.judge.priorities {
            let scale = self.scale.get(target).copied().unwrap_or(1.0);
            score += weight * self.judge.value(target, &total) as f64 / scale;
        }
        score
    }

    /// Wakfu rules between two pieces placed in two slots.
    fn compatible(&self, a: usize, slot_a: u32, b: usize, slot_b: u32) -> bool {
        let (pa, pb) = (self.piece(a), self.piece(b));
        !pa.blocked_slots.contains(&slot_b)
            && !pb.blocked_slots.contains(&slot_a)
            && !(pa.rarity != Rarity::Ordinary && pa.rarity == pb.rarity)
            && pa.item_id != pb.item_id
            && (pa.family.is_none() || pa.family != pb.family)
    }

    fn fits(&self, set: &Set, position: usize, choice: usize) -> bool {
        let slot = self.slots[position].0;
        set.iter().enumerate().all(|(other, picked)| {
            other == position || picked.is_none_or(|p| self.compatible(choice, slot, p, self.slots[other].0))
        })
    }

    /// Places `choice` at `position`, emptying whatever it can't live with
    /// (the second hand of a two-handed weapon, the other epic or relic).
    fn place(&self, set: &Set, position: usize, choice: Option<usize>) -> Option<(Set, Vec<usize>)> {
        let mut next = set.clone();
        next[position] = choice;
        let mut emptied = Vec::new();
        if let Some(choice) = choice {
            let slot = self.slots[position].0;
            for other in 0..next.len() {
                if other != position
                    && next[other].is_some_and(|p| !self.compatible(choice, slot, p, self.slots[other].0))
                {
                    if self.request.pinned.contains_key(&self.slots[other].0) {
                        return None;
                    }
                    next[other] = None;
                    emptied.push(other);
                }
            }
        }
        Some((next, emptied))
    }

    /// Best piece for each of `positions` while they are empty, keeping the rest.
    fn refill(&self, mut set: Set, positions: impl IntoIterator<Item = usize>) -> Set {
        for position in positions {
            if set[position].is_some() {
                continue;
            }
            // A piece that changes nothing still beats an empty slot (ties keep the first).
            let total = self.total(&set);
            let mut best = (self.score_sum(&total) - 1e-9, None);
            for &choice in &self.slots[position].1 {
                if self.fits(&set, position, choice) {
                    let mut trial = total;
                    trial.add(&self.pieces[choice].1, 1);
                    let score = self.score_sum(&trial);
                    if score > best.0 {
                        best = (score, Some(choice));
                    }
                }
            }
            set[position] = best.1;
        }
        set
    }

    /// Piece-by-piece improvement until no single change (with its forced
    /// removals and the refill of what they freed) improves the set.
    fn improve(&self, mut set: Set) -> Set {
        let mut current = self.score(&set);
        for _ in 0..40 {
            let mut improved = false;
            for position in 0..set.len() {
                if self.request.pinned.contains_key(&self.slots[position].0) {
                    continue;
                }
                let options = self.slots[position].1.iter().copied().map(Some).chain([None]);
                for choice in options {
                    if choice == set[position] {
                        continue;
                    }
                    let Some((placed, emptied)) = self.place(&set, position, choice) else { continue };
                    if emptied.is_empty() {
                        // Plain swap: judge it from the totals before building anything.
                        let mut total = self.total(&set);
                        if let Some(old) = set[position] {
                            total.add(&self.pieces[old].1, -1);
                        }
                        if let Some(new) = choice {
                            total.add(&self.pieces[new].1, 1);
                        }
                        let score = self.score_sum(&total);
                        if score > current + 1e-9 {
                            set = placed;
                            current = score;
                            improved = true;
                        }
                        continue;
                    }
                    let trial = self.refill(placed, emptied);
                    let score = self.score(&trial);
                    if score > current + 1e-9 {
                        set = trial;
                        current = score;
                        improved = true;
                    }
                }
            }
            if !improved && !self.pair_move(&mut set, &mut current) {
                break;
            }
        }
        set
    }

    /// Two pieces changed together: what a single change can't see, like
    /// trading AP in one slot for MP in another to keep a minimum.
    fn pair_move(&self, set: &mut Set, current: &mut f64) -> bool {
        let free: Vec<usize> = (0..set.len())
            .filter(|&p| !self.request.pinned.contains_key(&self.slots[p].0))
            .collect();
        let mut best: Option<(f64, Set)> = None;
        for (n, &a) in free.iter().enumerate() {
            for &b in &free[n + 1..] {
                for &ca in &self.top[a] {
                    if Some(ca) == set[a] {
                        continue;
                    }
                    let Some((first, emptied)) = self.place(set, a, Some(ca)) else { continue };
                    let first_total = self.total(&first);
                    for &cb in &self.top[b] {
                        if Some(cb) == first[b] || !self.fits(&first, b, cb) {
                            continue;
                        }
                        let bar = best.as_ref().map_or(*current + 1e-9, |(s, _)| *s);
                        if emptied.is_empty() {
                            // Nothing to refill: score the swap from the totals, build the set only if it wins.
                            let mut total = first_total;
                            if let Some(old) = first[b] {
                                total.add(&self.pieces[old].1, -1);
                            }
                            total.add(&self.pieces[cb].1, 1);
                            let score = self.score_sum(&total);
                            if score > bar {
                                let mut trial = first.clone();
                                trial[b] = Some(cb);
                                best = Some((score, trial));
                            }
                            continue;
                        }
                        let mut trial = first.clone();
                        trial[b] = Some(cb);
                        let trial = self.refill(trial, emptied.iter().copied());
                        let score = self.score(&trial);
                        if score > bar {
                            best = Some((score, trial));
                        }
                    }
                }
            }
        }
        match best {
            Some((score, trial)) => {
                *set = trial;
                *current = score;
                true
            }
            None => false,
        }
    }
}

pub fn forge(request: &ForgeRequest) -> Result<ForgeResult, String> {
    if request.elements.is_empty() || request.elements.iter().any(|&e| e > 3) {
        return Err("elige de 1 a 4 elementos".into());
    }
    if request.priorities.is_empty() {
        return Err("indica al menos una prioridad".into());
    }
    let mut elements: Vec<usize> = request.elements.iter().map(|&e| usize::from(e)).collect();
    elements.sort_unstable();
    elements.dedup();
    let damage = request
        .damage_masteries
        .iter()
        .map(|key| match key.as_str() {
            "mastery_melee" | "mastery_distance" | "mastery_critical" | "mastery_rear" | "mastery_berserk"
            | "mastery_heal" => Judge::stat_index(key).ok_or_else(|| key.clone()),
            other => Err(other.to_string()),
        })
        .collect::<Result<Vec<_>, _>>()
        .map_err(|key| format!("dominio de daño desconocido: {key}"))?;
    for target in request.priorities.iter().chain(request.minimums.iter().map(|m| &m.target)) {
        if let Target::Stat(key) = target {
            Judge::stat_index(key).ok_or_else(|| format!("característica desconocida: {key}"))?;
        }
    }
    // Weights are set per reading below ("priority" / "balanced").
    let priorities = request
        .priorities
        .iter()
        .enumerate()
        .map(|(i, t)| (t.clone(), 0.5f64.powi(i as i32)))
        .collect();
    let judge = Judge {
        elements,
        damage,
        minimums: request.minimums.iter().map(|m| (m.target.clone(), i64::from(m.value))).collect(),
        priorities,
    };

    let banned: HashSet<_> = request.banned.iter().copied().collect();
    let mut pieces = Vec::new();
    for (index, piece) in request.pieces.iter().enumerate() {
        let pinned_here = piece.slot_ids.iter().any(|slot| request.pinned.get(slot) == Some(&piece.item_id));
        // Pets and mounts carry level 0 and are read at their maximum: the floor doesn't apply.
        let below_floor = piece.level > 0 && piece.level < request.min_level;
        let nation_locked = piece.nation && !request.allow_nation;
        if !pinned_here && (piece.level > request.level || below_floor || nation_locked || banned.contains(&piece.item_id)) {
            continue;
        }
        let mut sum = to_sum(&piece.characteristics)?;
        if piece.owned {
            sum.owned = 1;
        } else {
            match piece.kamas {
                Some(kamas) => sum.kamas = i64::try_from(kamas).map_err(|_| "precio fuera de rango".to_string())?,
                None => sum.unpriced = 1,
            }
        }
        pieces.push((index, sum));
    }
    let base = to_sum(&request.base)?;

    let mut slot_ids: Vec<u32> = (1..=15).filter(|slot| !request.skipped_slots.contains(slot)).collect();
    slot_ids.retain(|slot| *slot != 15 || request.pinned.contains_key(&15));
    let mut forge = Forge {
        request,
        judge,
        pieces,
        slots: Vec::new(),
        top: Vec::new(),
        ceiling: HashMap::new(),
        base,
        scale: HashMap::new(),
    };

    // Scale: what the best piece of each slot can add, summed. Keeps 1 AP and
    // 100 mastery comparable without hand-tuned weights.
    let targets: Vec<Target> = forge
        .judge
        .priorities
        .iter()
        .map(|(t, _)| t.clone())
        .chain(forge.judge.minimums.iter().map(|(t, _)| t.clone()))
        .collect();
    for target in &targets {
        let mut reach = 0i64;
        for &slot in &slot_ids {
            let best = forge
                .pieces
                .iter()
                .filter(|(i, _)| request.pieces[*i].slot_ids.contains(&slot))
                .map(|(_, s)| forge.judge.value(target, s) - forge.judge.value(target, &Sum::zero()))
                .max()
                .unwrap_or(0);
            reach += best.max(0);
        }
        if *target == Target::Savings {
            // Cost has no gain to reach: compare it with the dearest piece of every slot.
            reach = slot_ids
                .iter()
                .map(|&slot| {
                    forge
                        .pieces
                        .iter()
                        .filter(|(i, _)| request.pieces[*i].slot_ids.contains(&slot))
                        .map(|(_, s)| s.kamas)
                        .max()
                        .unwrap_or(0)
                })
                .sum();
        }
        forge.scale.insert(target.clone(), (reach as f64).max(1.0));
        if matches!(target, Target::Stat(_)) {
            // Provable bound: the best ordinary piece of every slot, plus the
            // best gain of one epic and of one relic anywhere.
            let gain = |slot: u32, rarity: Option<Rarity>| {
                forge
                    .pieces
                    .iter()
                    .filter(|(i, _)| {
                        let piece = &request.pieces[*i];
                        piece.slot_ids.contains(&slot) && rarity.is_none_or(|r| piece.rarity == r)
                    })
                    .map(|(_, s)| forge.judge.value(target, s))
                    .max()
                    .unwrap_or(0)
                    .max(0)
            };
            let mut bound = forge.judge.value(target, &forge.base);
            let (mut epic, mut relic) = (0, 0);
            for &slot in &slot_ids {
                let ordinary = gain(slot, Some(Rarity::Ordinary));
                bound += ordinary;
                epic = i64::max(epic, gain(slot, Some(Rarity::Epic)) - ordinary);
                relic = i64::max(relic, gain(slot, Some(Rarity::Relic)) - ordinary);
            }
            forge.ceiling.insert(target.clone(), bound + epic + relic);
        }
    }

    // Candidates per slot: the best by these goals, plus the best for each
    // minimum and priority so a rare need (range, WP) is not cut early.
    const KEEP: usize = 60;
    const PER_TARGET: usize = 4;
    const PAIR: usize = 6;
    for &slot in &slot_ids {
        let mut indexes: Vec<usize> = (0..forge.pieces.len())
            .filter(|&i| forge.piece(i).slot_ids.contains(&slot))
            .collect();
        if let Some(&id) = request.pinned.get(&slot) {
            indexes.retain(|&i| forge.piece(i).item_id == id);
            forge.top.push(Vec::new());
            forge.slots.push((slot, indexes));
            continue;
        }
        let alone = |i: usize| {
            let mut score = 0.0;
            for (target, weight) in &forge.judge.priorities {
                score += weight * forge.judge.value(target, &forge.pieces[i].1) as f64
                    / forge.scale.get(target).copied().unwrap_or(1.0);
            }
            for (target, _) in &forge.judge.minimums {
                score += 2.0 * forge.judge.value(target, &forge.pieces[i].1) as f64
                    / forge.scale.get(target).copied().unwrap_or(1.0);
            }
            score
        };
        let mut kept: Vec<usize> = Vec::new();
        let mut by_score = indexes.clone();
        by_score.sort_by(|&a, &b| alone(b).total_cmp(&alone(a)).then(a.cmp(&b)));
        kept.extend(by_score.iter().take(KEEP));
        let mut top: Vec<usize> = by_score.iter().copied().take(PAIR).collect();
        for target in &targets {
            let mut by_target = indexes.clone();
            by_target.sort_by_key(|&i| (std::cmp::Reverse(forge.judge.value(target, &forge.pieces[i].1)), i));
            kept.extend(by_target.iter().take(PER_TARGET));
            top.extend(by_target.iter().take(2));
        }
        top.sort_unstable();
        top.dedup();
        forge.top.push(top);
        kept.sort_unstable();
        kept.dedup();
        forge.slots.push((slot, kept));
    }
    let considered = forge.slots.iter().map(|(_, c)| c.len()).sum();

    // Two readings of the priority order, each with several starts: the best
    // set, then the best set without each of its pieces (real alternatives).
    //  - "priority": the first goal rules, later ones mostly break ties (what
    //    an experienced player does: mastery first, resistance from runes).
    //  - "balanced": gives a little of the first goal for a lot of the next.
    let empty: Set = forge
        .slots
        .iter()
        .map(|(slot, c)| request.pinned.get(slot).and_then(|_| c.first().copied()))
        .collect();
    let all = 0..empty.len();
    let wanted = request.proposals.clamp(1, 5);
    let mut found: Vec<(&'static str, f64, Set)> = Vec::new();
    for (style, ratio) in [("priority", 0.05f64), ("balanced", 0.5)] {
        for (i, (_, weight)) in forge.judge.priorities.iter_mut().enumerate() {
            *weight = ratio.powi(i as i32);
        }
        let first = forge.improve(forge.refill(empty.clone(), all.clone()));
        let mut runs = vec![(forge.score(&first), first.clone())];
        // Alternatives come from the strict reading; the balanced one adds its best set.
        let alternatives = if style == "priority" { wanted + 1 } else { 0 };
        for position in 0..first.len() {
            if runs.len() > alternatives {
                break;
            }
            let Some(choice) = first[position] else { continue };
            if request.pinned.contains_key(&forge.slots[position].0) {
                continue;
            }
            let mut without = forge.slots.clone();
            without[position].1.retain(|&c| c != choice);
            let mut top_without = forge.top.clone();
            top_without[position].retain(|&c| c != choice);
            let saved = std::mem::replace(&mut forge.slots, without);
            let saved_top = std::mem::replace(&mut forge.top, top_without);
            // Warm start: the best set without that piece, refilled and improved.
            let mut start = first.clone();
            start[position] = None;
            let alt = forge.improve(forge.refill(start, [position]));
            forge.slots = saved;
            forge.top = saved_top;
            runs.push((forge.score(&alt), alt));
        }
        // The best run of this reading leads it (a variant can beat the first start).
        runs.sort_by(|a, b| b.0.total_cmp(&a.0));
        found.extend(runs.into_iter().map(|(score, set)| (style, score, set)));
    }
    // Order: best strict set, best balanced set, then the alternatives.
    let heads: Vec<usize> = ["priority", "balanced"]
        .iter()
        .filter_map(|style| found.iter().position(|(s, _, _)| s == style))
        .collect();
    let order = heads.iter().copied().chain((0..found.len()).filter(|i| !heads.contains(i)));
    let mut proposals: Vec<Proposal> = Vec::new();
    let mut seen: Vec<Vec<u32>> = Vec::new();
    for index in order {
        if proposals.len() >= wanted {
            break;
        }
        let (style, _, set) = &found[index];
        // Distinct sets only: at least two pieces not in any set already kept
        // (the same two rings swapped between hands is the same set).
        let ids: Vec<u32> = set.iter().flatten().map(|&c| forge.piece(c).item_id).collect();
        if seen.iter().any(|kept: &Vec<u32>| ids.iter().filter(|id| !kept.contains(id)).count() < 2) {
            continue;
        }
        let style = if heads.contains(&index) { *style } else { "alternative" };
        proposals.push(forge.describe(set, style));
        seen.push(ids);
    }
    Ok(ForgeResult { proposals, considered, method: "heuristic" })
}

impl Forge<'_> {
    fn describe(&self, set: &Set, style: &'static str) -> Proposal {
        let total = self.total(set);
        let resistance = Judge::resistances(&total).map(|r| r as i32);
        let shortfalls = self
            .judge
            .minimums
            .iter()
            .filter_map(|(target, wanted)| {
                let reached = self.judge.value(target, &total);
                (reached < *wanted).then(|| Shortfall {
                    target: target.clone(),
                    wanted: *wanted as i32,
                    reached: reached as i32,
                    impossible: self.ceiling.get(target).is_some_and(|ceiling| ceiling < wanted),
                })
            })
            .collect();
        let items: Vec<ForgedItem> = set
            .iter()
            .enumerate()
            .filter_map(|(position, choice)| {
                choice.map(|c| ForgedItem {
                    slot: self.slots[position].0,
                    item_id: self.piece(c).item_id,
                    unverified: self.piece(c).unverified,
                    owned: self.piece(c).owned,
                    kamas: (!self.piece(c).owned).then_some(self.piece(c).kamas).flatten(),
                })
            })
            .collect();
        Proposal {
            style,
            unverified_pieces: items.iter().filter(|i| i.unverified).count(),
            owned_pieces: total.owned as usize,
            kamas: total.kamas.max(0) as u64,
            unpriced_pieces: total.unpriced as usize,
            items,
            totals: KEYS
                .iter()
                .zip(total.v)
                .filter(|(_, v)| *v != 0)
                .map(|(k, v)| ((*k).to_string(), v as i32))
                .collect(),
            mastery: self.judge.mastery(&total) as i32,
            resistance,
            resistance_percent: resistance.map(resistance_percent),
            shortfalls,
        }
    }
}

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen(js_name = forgeSet)]
pub fn forge_set(json: &str) -> Result<String, wasm_bindgen::JsValue> {
    use wasm_bindgen::JsValue;
    let request: ForgeRequest = serde_json::from_str(json).map_err(|error| JsValue::from_str(&error.to_string()))?;
    let result = forge(&request).map_err(|error| JsValue::from_str(&error))?;
    serde_json::to_string(&result).map_err(|error| JsValue::from_str(&error.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    const FIRST_WEAPON: u32 = 1;
    const SECOND_HAND: u32 = 2;

    fn piece(id: u32, slot: u32, rarity: Rarity, values: &[(&str, i32)]) -> Piece {
        Piece {
            item_id: id,
            level: 100,
            slot_ids: vec![slot],
            blocked_slots: vec![],
            rarity,
            characteristics: Characteristics {
                values: values.iter().map(|(k, v)| ((*k).to_string(), *v)).collect(),
                ..Default::default()
            },
            unverified: false,
            nation: false,
            owned: false,
            kamas: None,
            family: None,
        }
    }

    fn request(pieces: Vec<Piece>) -> ForgeRequest {
        ForgeRequest {
            level: 100,
            min_level: 0,
            elements: vec![0],
            damage_masteries: vec![],
            base: Characteristics::default(),
            minimums: vec![],
            priorities: vec![Target::Mastery],
            pieces,
            pinned: BTreeMap::new(),
            banned: vec![],
            skipped_slots: vec![],
            proposals: 1,
            allow_nation: false,
        }
    }

    #[test]
    fn owned_pieces_and_a_budget_steer_the_set() {
        let mut req = request(vec![
            Piece { kamas: Some(900_000), ..piece(1, 9, Rarity::Ordinary, &[("mastery_elemental", 300)]) },
            Piece { owned: true, ..piece(2, 9, Rarity::Ordinary, &[("mastery_elemental", 260)]) },
            Piece { kamas: Some(50_000), ..piece(3, 10, Rarity::Ordinary, &[("mastery_elemental", 200)]) },
            piece(4, 10, Rarity::Ordinary, &[("mastery_elemental", 150)]),
        ]);
        let p = &forge(&req).unwrap().proposals[0];
        assert_eq!((p.mastery, p.kamas, p.owned_pieces, p.unpriced_pieces), (500, 950_000, 0, 0));

        // What the player has first: the owned helmet wins over a better one to buy.
        req.priorities = vec![Target::Owned, Target::Mastery];
        let p = &forge(&req).unwrap().proposals[0];
        assert!(p.items.iter().any(|i| i.item_id == 2 && i.owned));

        // A budget of 100k: the dear helmet can't be bought.
        req.priorities = vec![Target::Mastery];
        req.minimums = vec![Minimum { target: Target::Savings, value: -100_000 }];
        let p = &forge(&req).unwrap().proposals[0];
        assert!(p.shortfalls.is_empty());
        assert_eq!((p.mastery, p.kamas, p.owned_pieces), (460, 50_000, 1));
    }

    #[test]
    fn nation_pieces_wait_for_the_player_to_allow_them() {
        let mut req = request(vec![
            Piece { nation: true, ..piece(1, 9, Rarity::Ordinary, &[("mastery_elemental", 500)]) },
            piece(2, 9, Rarity::Ordinary, &[("mastery_elemental", 100)]),
        ]);
        assert_eq!(forge(&req).unwrap().proposals[0].items[0].item_id, 2);
        req.allow_nation = true;
        assert_eq!(forge(&req).unwrap().proposals[0].items[0].item_id, 1);
    }

    #[test]
    fn a_minimum_wins_over_a_bigger_priority() {
        let mut req = request(vec![
            piece(1, 9, Rarity::Ordinary, &[("mastery_elemental", 200)]),
            piece(2, 9, Rarity::Ordinary, &[("mastery_elemental", 120), ("ap", 1)]),
        ]);
        req.minimums = vec![Minimum { target: Target::Stat("ap".into()), value: 1 }];
        let result = forge(&req).unwrap();
        assert_eq!(result.proposals[0].items[0].item_id, 2);
        assert!(result.proposals[0].shortfalls.is_empty());
    }

    #[test]
    fn only_one_epic_and_two_different_rings() {
        let req = request(vec![
            piece(1, 9, Rarity::Epic, &[("mastery_elemental", 300)]),
            piece(2, 10, Rarity::Epic, &[("mastery_elemental", 250)]),
            piece(3, 10, Rarity::Ordinary, &[("mastery_elemental", 100)]),
            Piece { slot_ids: vec![3, 4], ..piece(4, 3, Rarity::Ordinary, &[("mastery_elemental", 90)]) },
            Piece { slot_ids: vec![3, 4], ..piece(5, 3, Rarity::Ordinary, &[("mastery_elemental", 40)]) },
        ]);
        let p = &forge(&req).unwrap().proposals[0];
        let ids: Vec<u32> = p.items.iter().map(|i| i.item_id).collect();
        assert!(ids.contains(&1) && ids.contains(&3) && !ids.contains(&2), "{ids:?}");
        assert!(ids.contains(&4) && ids.contains(&5), "the same ring is never worn twice: {ids:?}");
        assert_eq!(p.mastery, 300 + 100 + 90 + 40);
    }

    #[test]
    fn two_rarities_of_one_ring_are_never_worn_together() {
        let ring = |id, mastery| Piece { slot_ids: vec![3, 4], family: Some(7), ..piece(id, 3, Rarity::Ordinary, &[("mastery_elemental", mastery)]) };
        let req = request(vec![ring(7, 90), ring(8, 80), Piece { slot_ids: vec![3, 4], ..piece(9, 3, Rarity::Ordinary, &[("mastery_elemental", 10)]) }]);
        let ids: Vec<u32> = forge(&req).unwrap().proposals[0].items.iter().map(|i| i.item_id).collect();
        assert!(ids.contains(&9) && (ids.contains(&7) != ids.contains(&8)), "{ids:?}");
    }

    #[test]
    fn a_two_handed_weapon_is_weighed_against_weapon_plus_second_hand() {
        let mut two_handed = piece(1, FIRST_WEAPON, Rarity::Ordinary, &[("mastery_elemental", 250)]);
        two_handed.blocked_slots = vec![SECOND_HAND];
        let req = request(vec![
            two_handed,
            piece(2, FIRST_WEAPON, Rarity::Ordinary, &[("mastery_elemental", 150)]),
            piece(3, SECOND_HAND, Rarity::Ordinary, &[("mastery_elemental", 80)]),
        ]);
        let p = &forge(&req).unwrap().proposals[0];
        assert_eq!(p.items.len(), 1);
        assert_eq!(p.items[0].item_id, 1);
    }

    #[test]
    fn says_when_a_minimum_is_out_of_reach_for_the_whole_catalog() {
        let mut req = request(vec![
            piece(1, 9, Rarity::Ordinary, &[("ap", 1)]),
            piece(2, 10, Rarity::Ordinary, &[("ap", 1), ("mp", 1)]),
        ]);
        req.minimums = vec![
            Minimum { target: Target::Stat("ap".into()), value: 3 },
            Minimum { target: Target::Stat("mp".into()), value: 1 },
        ];
        let p = &forge(&req).unwrap().proposals[0];
        assert_eq!(p.shortfalls.len(), 1);
        assert!(p.shortfalls[0].impossible, "2 AP is all this catalog has");
        assert_eq!(p.shortfalls[0].reached, 2);
    }

    #[test]
    fn a_trade_between_two_slots_is_found_to_keep_a_minimum() {
        // Helmet A gives the AP; to keep 1 MP the cape must change too.
        let mut req = request(vec![
            piece(1, 9, Rarity::Ordinary, &[("mastery_elemental", 100), ("mp", 1)]),
            piece(2, 9, Rarity::Ordinary, &[("mastery_elemental", 50), ("ap", 1)]),
            piece(3, 10, Rarity::Ordinary, &[("mastery_elemental", 100)]),
            piece(4, 10, Rarity::Ordinary, &[("mastery_elemental", 40), ("mp", 1)]),
        ]);
        req.minimums = vec![
            Minimum { target: Target::Stat("ap".into()), value: 1 },
            Minimum { target: Target::Stat("mp".into()), value: 1 },
        ];
        let p = &forge(&req).unwrap().proposals[0];
        assert!(p.shortfalls.is_empty(), "{:?}", p.shortfalls);
        assert_eq!(p.mastery, 90);
    }

    #[test]
    fn random_masteries_count_for_the_chosen_elements() {
        let mut req = request(vec![Piece {
            characteristics: Characteristics {
                random_masteries: vec![Spread { value: 100, elements: 2 }],
                ..Default::default()
            },
            ..piece(1, 9, Rarity::Ordinary, &[])
        }]);
        req.elements = vec![0, 1];
        assert_eq!(forge(&req).unwrap().proposals[0].mastery, 100);
        req.elements = vec![0, 1, 2, 3];
        assert_eq!(forge(&req).unwrap().proposals[0].mastery, 50);
    }

    #[test]
    fn random_resistances_go_to_the_weakest_elements() {
        let mut req = request(vec![Piece {
            characteristics: Characteristics {
                values: [("res_fire".to_string(), 40)].into(),
                random_resistances: vec![Spread { value: 30, elements: 3 }],
                ..Default::default()
            },
            ..piece(1, 9, Rarity::Ordinary, &[])
        }]);
        req.priorities = vec![Target::ResistanceMin];
        let p = &forge(&req).unwrap().proposals[0];
        assert_eq!(p.resistance, [40, 30, 30, 30]);
    }
    #[test]
    fn a_negative_random_resistance_lands_on_the_strongest_elements() {
        let mut s = Sum::zero();
        s.v[RES_FIRE] = 50;
        s.v[RES_FIRE + 1] = 30;
        s.v[RES_FIRE + 2] = 10;
        s.v[RES_FIRE + 3] = 0;
        s.rr[1] = -20;
        assert_eq!(Judge::resistances(&s), [30, 30, 10, 0]);
        s.rr[1] = 0;
        s.rr[2] = 20;
        assert_eq!(Judge::resistances(&s), [50, 30, 30, 20]);
    }
}

#[cfg(test)]
mod timing {
    /// `FORGE_REQUEST=path cargo test --release --lib timing -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn time_a_real_request() {
        let path = std::env::var("FORGE_REQUEST").expect("FORGE_REQUEST");
        let request: super::ForgeRequest = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
        let started = std::time::Instant::now();
        let result = super::forge(&request).unwrap();
        let masteries: Vec<i32> = result.proposals.iter().map(|p| p.mastery).collect();
        println!("forge {:?} masteries {masteries:?}", started.elapsed());
    }

}
