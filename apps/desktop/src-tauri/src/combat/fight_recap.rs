//! Session fight recorder & recap serializer.
//! Adapted from TakTik (MIT, Copyright (c) 2026 Utruna) with Elioscope enhancements:
//! - Enemy roster with exact mob counts & breed IDs from `[_FL_]`
//! - Wave counter (for Breaches / multi-wave encounters) & combat challenges
//! - Damage DoT / effect attribution (`Hemofilia`, poisons, marks) outside ally turns
//! - Hybrid Cloud/Local Ankama spell, class, and item icons

use regex::Regex;
use serde_json::{Value, json};
use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;

use super::icons::IconCatalog;
use super::saved_fights::now_ms;

const MAX_FIGHTS: usize = 35;
const LATE_LOOT_MS: i64 = 3000;

pub const ELEMENTS: [&str; 7] = ["Feu", "Eau", "Terre", "Air", "Neutre", "Lumière", "Stasis"];

static PARENTHESES: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\(([^()]*)\)").expect("valid regex"));

#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct EffectTags {
    pub element: Option<String>,
    pub source: Option<String>,
    pub lifesteal: bool,
    pub blocked: bool,
}

pub fn parse_tags(rest: &str) -> EffectTags {
    let mut tags = EffectTags::default();
    for group in PARENTHESES.captures_iter(rest) {
        let text = group[1].trim();
        let word = text.split(" - ").next().unwrap_or(text).trim();
        if text.ends_with("Vol de vie") {
            tags.lifesteal = true;
        }
        if text == "Parade !" {
            tags.blocked = true;
            continue;
        }
        if ELEMENTS.contains(&word) {
            if tags.element.is_none() {
                tags.element = Some(word.to_string());
            }
        } else if !text.is_empty() {
            tags.source = Some(text.to_string());
        }
    }
    tags
}

pub fn canonical_element(el: Option<&str>) -> &'static str {
    match el {
        Some("Feu") => "fire",
        Some("Eau") => "water",
        Some("Terre") => "earth",
        Some("Air") => "air",
        Some("Lumière") => "light",
        Some("Stasis") => "stasis",
        Some("Neutre") => "neutral",
        _ => "chromatic",
    }
}

#[derive(Debug, Clone)]
struct Hit {
    amount: u64,
    element: Option<String>,
    target: String,
    blocked: bool,
}

#[derive(Debug, Clone)]
struct SpellCast {
    name: String,
    crit: bool,
    caster: String,
    summoning_spell: Option<String>,
    hits: Vec<Hit>,
    heals: Vec<Hit>,
    shields: Vec<Hit>,
}

impl TurnRecord {
    /// Damage from the spells cast this turn.
    fn direct(&self) -> u64 {
        self.spells.iter().flat_map(|s| &s.hits).map(|h| h.amount).sum()
    }

    /// Damage not tied to a spell cast this turn: bleeds, poisons, glyphs,
    /// beacons, passives, and effects that ticked after the turn ended.
    fn indirect(&self) -> u64 {
        self.others.iter().map(|(_, amount, _)| amount).sum()
    }
}

#[derive(Debug, Clone)]
struct TurnRecord {
    turn_id: u64,
    spells: Vec<SpellCast>,
    /// DoTs, indirect damage, poisons, glyphs not tied to a spell cast this turn.
    others: Vec<(String, u64, Option<String>)>,
    heal_others: Vec<(String, u64)>,
    shield_others: Vec<(String, u64)>,
}

#[derive(Debug, Clone, Default)]
struct FighterRecord {
    turns: Vec<TurnRecord>,
    heal_outside: Vec<(String, u64)>,
    shield_outside: Vec<(String, u64)>,
    /// Delayed damage (e.g. Hemofilia / poison) landing outside this fighter's turn.
    damage_outside: Vec<(String, u64, Option<String>)>,
    taken: u64,
    kills: u32,
    xp: u64,
    levels_gained: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Support {
    Heal,
    Armor,
}

#[derive(Debug, Clone)]
pub struct EnemyEntry {
    pub name: String,
    pub breed_id: u32,
    pub count: u32,
}

#[derive(Debug, Clone)]
pub struct ChallengeEntry {
    pub name: String,
    pub passed: bool,
}

fn add_to(list: &mut Vec<(String, u64)>, label: String, amount: u64) {
    match list.iter_mut().find(|(l, _)| *l == label) {
        Some((_, total)) => *total += amount,
        None => list.push((label, amount)),
    }
}

fn add_to_el(
    list: &mut Vec<(String, u64, Option<String>)>,
    label: String,
    amount: u64,
    element: Option<String>,
) {
    match list.iter_mut().find(|(l, _, _)| *l == label) {
        Some((_, total, el)) => {
            *total += amount;
            if el.is_none() {
                *el = element;
            }
        }
        None => list.push((label, amount, element)),
    }
}

impl FighterRecord {
    fn turn_mut(&mut self, turn_id: u64) -> &mut TurnRecord {
        if self.turns.last().is_none_or(|t| t.turn_id != turn_id) {
            self.turns.push(TurnRecord {
                turn_id,
                spells: Vec::new(),
                others: Vec::new(),
                heal_others: Vec::new(),
                shield_others: Vec::new(),
            });
        }
        self.turns.last_mut().expect("just pushed")
    }

    fn open_turn(&mut self, turn_id: u64) -> Option<&mut TurnRecord> {
        self.turns.last_mut().filter(|t| t.turn_id == turn_id)
    }
}

#[derive(Debug, Clone)]
struct FightRecord {
    id: u64,
    wakfu_fight_id: Option<String>,
    started_at: i64,
    ended_at: Option<i64>,
    started_clock: Option<i64>,
    ended_clock: Option<i64>,
    victory: bool,
    observed_damage: u64,
    allies: HashMap<String, u32>,
    local: HashSet<String>,
    enemies: Vec<EnemyEntry>,
    waves: u32,
    kills: u32,
    challenges: Vec<ChallengeEntry>,
    fighters: Vec<(String, FighterRecord)>,
    foes: HashMap<String, u64>,
    effect_owners: HashMap<String, String>,
    loot: Vec<(String, u64)>,
    kamas: u64,
}

impl FightRecord {
    fn fighter_mut(&mut self, name: &str) -> &mut FighterRecord {
        let index = match self.fighters.iter().position(|(n, _)| n == name) {
            Some(index) => index,
            None => {
                self.fighters
                    .push((name.to_string(), FighterRecord::default()));
                self.fighters.len() - 1
            }
        };
        &mut self.fighters[index].1
    }
}

#[derive(Default)]
pub struct FightRecorder {
    clock: Option<i64>,
    current: Option<FightRecord>,
    history: Vec<FightRecord>,
    next_id: u64,
    unseen: HashSet<u64>,
    changed: bool,
}

impl FightRecorder {
    pub fn set_clock(&mut self, ms_since_midnight: Option<i64>) {
        if ms_since_midnight.is_some() {
            self.clock = ms_since_midnight;
        }
    }

    fn fight(&mut self) -> &mut FightRecord {
        let clock = self.clock;
        if self.current.is_none() {
            self.next_id += 1;
            self.current = Some(FightRecord {
                id: self.next_id,
                wakfu_fight_id: None,
                started_at: now_ms(),
                ended_at: None,
                started_clock: clock,
                ended_clock: None,
                victory: false,
                observed_damage: 0,
                allies: HashMap::new(),
                local: HashSet::new(),
                enemies: Vec::new(),
                waves: 1,
                kills: 0,
                challenges: Vec::new(),
                fighters: Vec::new(),
                foes: HashMap::new(),
                effect_owners: HashMap::new(),
                loot: Vec::new(),
                kamas: 0,
            });
        }
        let fight = self.current.as_mut().expect("just set");
        if clock.is_some() {
            fight.ended_clock = clock;
        }
        fight
    }

    pub fn start(&mut self, wakfu_fight_id: Option<String>) {
        self.finish();
        let f = self.fight();
        f.wakfu_fight_id = wakfu_fight_id;
        self.changed = true;
    }

    pub fn observe_damage(&mut self, amount: u64) {
        let fight = self.fight();
        fight.observed_damage = fight.observed_damage.saturating_add(amount);
        self.changed = true;
    }

    pub fn add_ally(&mut self, name: &str, breed_id: u32) {
        let entry = self
            .fight()
            .allies
            .entry(name.to_string())
            .or_insert(breed_id);
        if breed_id != 0 {
            *entry = breed_id;
        }
        self.changed = true;
    }

    pub fn add_enemy(&mut self, name: &str, breed_id: u32, is_reinforcement: bool) {
        let fight = self.fight();
        if is_reinforcement {
            fight.waves = fight.waves.saturating_add(1);
        }
        if let Some(existing) = fight
            .enemies
            .iter_mut()
            .find(|e| e.breed_id == breed_id && e.name == name)
        {
            existing.count += 1;
        } else {
            fight.enemies.push(EnemyEntry {
                name: name.to_string(),
                breed_id,
                count: 1,
            });
        }
        self.changed = true;
    }

    pub fn add_challenge(&mut self, name: &str, passed: bool) {
        let Some(fight) = self.loot_fight() else {
            return;
        };
        if let Some(existing) = fight.challenges.iter_mut().find(|c| c.name == name) {
            existing.passed = passed;
        } else {
            fight.challenges.push(ChallengeEntry {
                name: name.to_string(),
                passed,
            });
        }
        self.changed = true;
    }

    /// A state put on a foe by this ally; the latest one wins.
    pub fn set_effect_owner(&mut self, effect: &str, owner: &str) {
        if let Some(fight) = self.current.as_mut() {
            fight.effect_owners.insert(effect.to_string(), owner.to_string());
        }
    }

    pub fn effect_owner(&self, effect: &str) -> Option<String> {
        self.current
            .as_ref()
            .and_then(|f| f.effect_owners.get(effect).cloned())
    }

    pub fn sole_ally(&self) -> Option<String> {
        let fight = self.current.as_ref()?;
        if fight.allies.len() == 1 {
            fight.allies.keys().next().cloned()
        } else {
            None
        }
    }

    pub fn cast(
        &mut self,
        fighter: &str,
        turn_id: u64,
        caster: &str,
        spell: &str,
        crit: bool,
        summoning_spell: Option<String>,
    ) {
        let fight = self.fight();
        fight
            .effect_owners
            .entry(spell.to_string())
            .or_insert_with(|| fighter.to_string());
        fight
            .fighter_mut(fighter)
            .turn_mut(turn_id)
            .spells
            .push(SpellCast {
                name: spell.to_string(),
                crit,
                caster: caster.to_string(),
                summoning_spell,
                hits: Vec::new(),
                heals: Vec::new(),
                shields: Vec::new(),
            });
        self.changed = true;
    }

    pub fn hit(
        &mut self,
        fighter: &str,
        turn_id: u64,
        target: &str,
        amount: u64,
        tags: EffectTags,
        target_is_foe: bool,
    ) {
        let fight = self.fight();
        if target_is_foe {
            *fight.foes.entry(target.to_string()).or_insert(0) += amount;
        }
        if let Some(source) = &tags.source {
            if target_is_foe {
                fight
                    .effect_owners
                    .entry(source.clone())
                    .or_insert_with(|| fighter.to_string());
            }
        }
        let turn = fight.fighter_mut(fighter).turn_mut(turn_id);
        let hit = Hit {
            amount,
            element: tags.element.clone(),
            target: target.to_string(),
            blocked: tags.blocked,
        };
        let spell_index = match &tags.source {
            Some(source) => turn.spells.iter().rposition(|s| &s.name == source),
            None => turn.spells.len().checked_sub(1),
        };
        match spell_index {
            Some(index) => turn.spells[index].hits.push(hit),
            None => add_to_el(
                &mut turn.others,
                tags.source.unwrap_or_else(|| "Otros".to_string()),
                amount,
                tags.element,
            ),
        }
        self.changed = true;
    }

    /// Delayed damage (e.g. Sram's `Hemofilia` bleed, poisons, glyphs) landing on a foe
    /// outside the owning ally's turn.
    pub fn hit_outside(
        &mut self,
        fighter: &str,
        target: &str,
        amount: u64,
        tags: EffectTags,
        target_is_foe: bool,
    ) {
        let fight = self.fight();
        if target_is_foe {
            *fight.foes.entry(target.to_string()).or_insert(0) += amount;
        }
        let label = tags.source.unwrap_or_else(|| "Efectos / DoT".to_string());
        // Damage that ticks after the ally's turn (bleeds, poisons, glyphs, beacons
        // at the start of the enemy turn) belongs to that ally's last turn, so the
        // Turn counter and the turn breakdown include it.
        let record = fight.fighter_mut(fighter);
        let bucket = match record.turns.last_mut() {
            Some(turn) => &mut turn.others,
            None => &mut record.damage_outside,
        };
        add_to_el(bucket, label, amount, tags.element);
        self.changed = true;
    }

    pub fn observe_effect(&mut self, effect: &str, ally_turn_owner: &str) {
        if let Some(fight) = self.current.as_mut() {
            fight
                .effect_owners
                .entry(effect.to_string())
                .or_insert_with(|| ally_turn_owner.to_string());
        }
    }

    pub fn heal(
        &mut self,
        turn: Option<(&str, u64)>,
        healed: &str,
        target: &str,
        amount: u64,
        tags: EffectTags,
    ) -> Option<String> {
        self.support(Support::Heal, turn, healed, target, amount, tags)
    }

    pub fn armor(
        &mut self,
        turn: Option<(&str, u64)>,
        gainer: &str,
        target: &str,
        amount: u64,
        tags: EffectTags,
    ) -> Option<String> {
        self.support(Support::Armor, turn, gainer, target, amount, tags)
    }

    fn support(
        &mut self,
        kind: Support,
        turn: Option<(&str, u64)>,
        healed: &str,
        target: &str,
        amount: u64,
        tags: EffectTags,
    ) -> Option<String> {
        if amount == 0 {
            return None;
        }
        let fight = self.fight();
        let casts_this_turn = |fight: &mut FightRecord, source: &str| {
            turn.is_some_and(|(owner, id)| {
                fight
                    .fighter_mut(owner)
                    .open_turn(id)
                    .is_some_and(|t| t.spells.iter().any(|s| s.name == source))
            })
        };
        let healer = if tags.lifesteal {
            Some(healed.to_string())
        } else {
            match &tags.source {
                Some(source) if !casts_this_turn(fight, source) => fight
                    .effect_owners
                    .get(source)
                    .cloned()
                    .or_else(|| turn.map(|(owner, _)| owner.to_string())),
                _ => turn.map(|(owner, _)| owner.to_string()),
            }
        };
        let healer = healer.or_else(|| (kind == Support::Armor).then(|| healed.to_string()));
        let healer = healer?;
        let hit = Hit {
            amount,
            element: tags.element,
            target: target.to_string(),
            blocked: tags.blocked,
        };
        let label = tags.source.clone().unwrap_or_else(|| {
            match kind {
                Support::Armor => "Armadura",
                Support::Heal if tags.lifesteal => "Robo de vida",
                Support::Heal => "Curas",
            }
            .to_string()
        });
        let open = turn.filter(|(owner, _)| *owner == healer).map(|(_, id)| id);
        let record = fight.fighter_mut(&healer);
        match open.and_then(|id| record.open_turn(id)) {
            Some(turn) => {
                let spell_index = match &tags.source {
                    Some(source) => turn.spells.iter().rposition(|s| &s.name == source),
                    None => turn.spells.len().checked_sub(1),
                };
                match (spell_index, kind) {
                    (Some(index), Support::Heal) => turn.spells[index].heals.push(hit),
                    (Some(index), Support::Armor) => turn.spells[index].shields.push(hit),
                    (None, Support::Heal) => add_to(&mut turn.heal_others, label, amount),
                    (None, Support::Armor) => add_to(&mut turn.shield_others, label, amount),
                }
            }
            None => match kind {
                Support::Heal => add_to(&mut record.heal_outside, label, amount),
                Support::Armor => add_to(&mut record.shield_outside, label, amount),
            },
        }
        self.changed = true;
        Some(healer)
    }

    pub fn taken(&mut self, fighter: &str, amount: u64) {
        self.fight().fighter_mut(fighter).taken += amount;
        self.changed = true;
    }

    pub fn victory(&mut self, player: Option<&str>, xp: u64, levels_gained: u32) {
        if let Some(fight) = self.current.as_mut() {
            fight.victory = true;
            if let Some(player) = player {
                fight.local.insert(player.to_string());
                let rec = fight.fighter_mut(player);
                rec.xp = rec.xp.saturating_add(xp);
                rec.levels_gained = rec.levels_gained.saturating_add(levels_gained);
            }
            self.changed = true;
        }
    }

    pub fn record_kill(&mut self, killer: Option<&str>) {
        let Some(fight) = self.current.as_mut() else {
            return;
        };
        fight.kills = fight.kills.saturating_add(1);
        if let Some(name) = killer {
            fight.fighter_mut(name).kills = fight.fighter_mut(name).kills.saturating_add(1);
        }
        self.changed = true;
    }

    pub fn loot(&mut self, item: Option<(&str, u64)>) {
        let Some(fight) = self.loot_fight() else {
            return;
        };
        fight.victory = true;
        if let Some((name, quantity)) = item {
            add_to(&mut fight.loot, name.to_string(), quantity);
        }
        self.changed = true;
    }

    pub fn kamas(&mut self, amount: u64) {
        let Some(fight) = self.loot_fight() else {
            return;
        };
        fight.victory = true;
        fight.kamas += amount;
        self.changed = true;
    }

    fn loot_fight(&mut self) -> Option<&mut FightRecord> {
        if self.current.is_some() {
            return self.current.as_mut();
        }
        let clock = self.clock?;
        let last = self.history.last_mut()?;
        let ended = last.ended_clock?;
        (clock >= ended && clock - ended <= LATE_LOOT_MS).then_some(last)
    }

    pub fn finish(&mut self) {
        let clock = self.clock;
        let Some(mut fight) = self.current.take() else {
            return;
        };
        if fight.observed_damage == 0
            && fight
                .fighters
                .iter()
                .all(|(_, f)| f.turns.is_empty() && f.damage_outside.is_empty())
        {
            return;
        }
        fight.ended_at = Some(now_ms());
        fight.ended_clock = clock.or(fight.ended_clock);
        self.unseen.insert(fight.id);
        self.history.push(fight);
        if self.history.len() > MAX_FIGHTS {
            let dropped = self.history.remove(0);
            self.unseen.remove(&dropped.id);
        }
        self.changed = true;
    }

    pub fn reset(&mut self) {
        self.current = None;
        self.history.clear();
        self.unseen.clear();
        self.changed = true;
    }

    pub fn hud_activity_state(&self) -> (bool, Option<i64>) {
        if self.current.is_some() {
            return (true, None);
        }
        let ended = self.history.last().and_then(|f| f.ended_at);
        (false, ended)
    }

    /// Id of the fight in progress, if any.
    pub fn current_fight_id(&self) -> Option<u64> {
        self.current.as_ref().map(|fight| fight.id)
    }

    pub fn take_changed(&mut self) -> bool {
        std::mem::take(&mut self.changed)
    }

    pub fn delete(&mut self, id: u64) -> bool {
        let Some(index) = self.history.iter().position(|f| f.id == id) else {
            return false;
        };
        self.history.remove(index);
        self.unseen.remove(&id);
        self.changed = true;
        true
    }

    pub fn to_json(
        &self,
        icons: &IconCatalog,
        prefer_local: bool,
        local_base: Option<&str>,
    ) -> Value {
        let fights: Vec<Value> = self
            .current
            .iter()
            .chain(self.history.iter().rev())
            .map(|fight| serialize_fight(fight, &self.unseen, icons, prefer_local, local_base))
            .collect();
        json!({ "fights": fights })
    }
}

fn serialize_fight(
    fight: &FightRecord,
    unseen: &HashSet<u64>,
    icons: &IconCatalog,
    prefer_local: bool,
    local_base: Option<&str>,
) -> Value {
    let mut elements_map: HashMap<&'static str, u64> = HashMap::new();
    let mut total_damage: u64 = 0;
    let mut total_healing: u64 = 0;
    let mut total_armor: u64 = 0;
    let mut total_xp: u64 = 0;

    // Monster picture by name, from the `[_FL_]` breed number.
    let monster_icon = |name: &str| {
        fight
            .enemies
            .iter()
            .find(|e| e.name == name)
            .and_then(|e| icons.monster_icon_url(e.breed_id))
    };

    let mut fighters_json = Vec::new();
    for (name, record) in &fight.fighters {
        let is_ally = fight.allies.contains_key(name);
        let breed_id = fight.allies.get(name).copied();
        let class_key = breed_id.and_then(IconCatalog::class_key_of_breed);
        let class_icon = breed_id.and_then(|id| icons.breed_icon_url(id, prefer_local, local_base));
        let portrait = match breed_id {
            Some(id) => icons.portrait_url(id, local_base),
            None => monster_icon(name),
        };

        let mut f_damage: u64 = 0;
        let mut f_healing: u64 = 0;
        let mut f_armor: u64 = 0;
        let mut f_casts: u64 = 0;
        let mut f_crits: u64 = 0;
        let mut f_blocks: u64 = 0;
        let mut f_elements: HashMap<&'static str, u64> = HashMap::new();

        let turns_json: Vec<Value> = record
            .turns
            .iter()
            .map(|turn| {
                let spells_json: Vec<Value> = turn
                    .spells
                    .iter()
                    .map(|spell| {
                        f_casts += 1;
                        if spell.crit {
                            f_crits += 1;
                        }
                        for h in &spell.hits {
                            f_damage += h.amount;
                            if h.blocked {
                                f_blocks += 1;
                            }
                            let el = canonical_element(h.element.as_deref());
                            *f_elements.entry(el).or_insert(0) += h.amount;
                            if is_ally {
                                *elements_map.entry(el).or_insert(0) += h.amount;
                            }
                        }
                        for h in &spell.heals {
                            f_healing += h.amount;
                        }
                        for s in &spell.shields {
                            f_armor += s.amount;
                        }
                        let icon_url = icons
                            .spell_icon_url(breed_id, &spell.name, prefer_local, local_base)
                            .or_else(|| {
                                spell.summoning_spell.as_deref().and_then(|sum| {
                                    icons.spell_icon_url(breed_id, sum, prefer_local, local_base)
                                })
                            });
                        json!({
                            "name": spell.name,
                            "crit": spell.crit,
                            "summon": spell.caster != *name,
                            "caster": spell.caster,
                            "icon": icon_url,
                            "description": icons.spell_description(&spell.name),
                            "hits": hits_json(&spell.hits),
                            "heals": hits_json(&spell.heals),
                            "shields": hits_json(&spell.shields),
                        })
                    })
                    .collect();

                for (_, amt, el) in &turn.others {
                    f_damage += *amt;
                    let c_el = canonical_element(el.as_deref());
                    *f_elements.entry(c_el).or_insert(0) += *amt;
                    if is_ally {
                        *elements_map.entry(c_el).or_insert(0) += *amt;
                    }
                }
                for (_, amt) in &turn.heal_others {
                    f_healing += *amt;
                }
                for (_, amt) in &turn.shield_others {
                    f_armor += *amt;
                }

                json!({
                    "turnId": turn.turn_id,
                    "direct": turn.direct(),
                    "indirect": turn.indirect(),
                    "spells": spells_json,
                    "others": labelled_el_json(&turn.others),
                    "healOthers": labelled_json(&turn.heal_others),
                    "shieldOthers": labelled_json(&turn.shield_others),
                })
            })
            .collect();

        for (_, amt, el) in &record.damage_outside {
            f_damage += *amt;
            let c_el = canonical_element(el.as_deref());
            *f_elements.entry(c_el).or_insert(0) += *amt;
            if is_ally {
                *elements_map.entry(c_el).or_insert(0) += *amt;
            }
        }
        for (_, amt) in &record.heal_outside {
            f_healing += *amt;
        }
        for (_, amt) in &record.shield_outside {
            f_armor += *amt;
        }

        if is_ally {
            total_damage += f_damage;
            total_healing += f_healing;
            total_armor += f_armor;
            total_xp = total_xp.saturating_add(record.xp);
        }

        let prev_turn = record.turns.len().checked_sub(2).map(|i| &record.turns[i]);
        // Compute latest-turn breakdown for coherent HUD Turn mode
        let mut lt_damage: u64 = 0;
        let mut lt_healing: u64 = 0;
        let mut lt_armor: u64 = 0;
        let mut lt_elements: HashMap<&'static str, u64> = HashMap::new();
        if let Some(last_turn) = record.turns.last() {
            for sp in &last_turn.spells {
                for h in &sp.hits {
                    lt_damage += h.amount;
                    *lt_elements
                        .entry(canonical_element(h.element.as_deref()))
                        .or_insert(0) += h.amount;
                }
                for h in &sp.heals {
                    lt_healing += h.amount;
                }
                for s in &sp.shields {
                    lt_armor += s.amount;
                }
            }
            for (_, amt, el) in &last_turn.others {
                lt_damage += *amt;
                *lt_elements
                    .entry(canonical_element(el.as_deref()))
                    .or_insert(0) += *amt;
            }
            for (_, amt) in &last_turn.heal_others {
                lt_healing += *amt;
            }
            for (_, amt) in &last_turn.shield_others {
                lt_armor += *amt;
            }
        }
        let mut lt_el_vec: Vec<(&str, u64)> = lt_elements.into_iter().collect();
        lt_el_vec.sort_by(|a, b| b.1.cmp(&a.1));

        let mut f_el_vec: Vec<(&str, u64)> = f_elements.into_iter().collect();
        f_el_vec.sort_by(|a, b| b.1.cmp(&a.1));

        fighters_json.push(json!({
            "name": name,
            "isAlly": is_ally,
            "local": fight.local.contains(name),
            "breedId": breed_id,
            "classKey": class_key,
            "classIcon": class_icon,
            "portrait": portrait,
            "damage": f_damage,
            "healing": f_healing,
            "armor": f_armor,
            "taken": record.taken,
            "kills": record.kills,
            "xp": record.xp,
            "levelsGained": record.levels_gained,
            "lastTurnDamage": lt_damage,
            "lastTurnDirect": record.turns.last().map_or(0, TurnRecord::direct),
            "lastTurnIndirect": record.turns.last().map_or(0, TurnRecord::indirect),
            "prevTurnDirect": prev_turn.map_or(0, TurnRecord::direct),
            "prevTurnIndirect": prev_turn.map_or(0, TurnRecord::indirect),
            "prevTurnDamage": prev_turn.map_or(0, |t| t.direct() + t.indirect()),
            "damageDirect": record.turns.iter().map(TurnRecord::direct).sum::<u64>(),
            "damageIndirect": record.turns.iter().map(TurnRecord::indirect).sum::<u64>()
                + record.damage_outside.iter().map(|(_, a, _)| a).sum::<u64>(),
            "lastTurnHealing": lt_healing,
            "lastTurnArmor": lt_armor,
            "lastTurnElements": lt_el_vec.iter().map(|(e, a)| json!({ "element": e, "amount": a })).collect::<Vec<_>>(),
            "casts": f_casts,
            "crits": f_crits,
            "blocks": f_blocks,
            "elements": f_el_vec.iter().map(|(e, a)| json!({ "element": e, "amount": a })).collect::<Vec<_>>(),
            "damageOutside": labelled_el_json(&record.damage_outside),
            "healOutside": labelled_json(&record.heal_outside),
            "shieldOutside": labelled_json(&record.shield_outside),
            "turns": turns_json,
        }));
    }

    // Include allies that joined (`[_FL_]`) even if they haven't cast a spell yet
    for (ally_name, &breed_id) in &fight.allies {
        if !fight.fighters.iter().any(|(n, _)| n == ally_name) {
            fighters_json.push(json!({
                "name": ally_name,
                "isAlly": true,
                "local": fight.local.contains(ally_name),
                "breedId": breed_id,
                "classKey": IconCatalog::class_key_of_breed(breed_id),
                "classIcon": icons.breed_icon_url(breed_id, prefer_local, local_base),
                "portrait": icons.portrait_url(breed_id, local_base),
                "damage": 0,
                "healing": 0,
                "armor": 0,
                "taken": 0,
                "kills": 0,
                "xp": 0,
                "levelsGained": 0,
                "lastTurnDamage": 0,
                "lastTurnHealing": 0,
                "lastTurnArmor": 0,
                "lastTurnElements": [],
                "casts": 0,
                "crits": 0,
                "blocks": 0,
                "elements": [],
                "damageOutside": [],
                "healOutside": [],
                "shieldOutside": [],
                "turns": [],
            }));
        }
    }

    let mut foes: Vec<(&String, &u64)> = fight.foes.iter().collect();
    foes.sort_by(|a, b| b.1.cmp(a.1));
    let mut foe_names: Vec<String> = foes.iter().map(|(n, _)| (*n).clone()).collect();
    for e in &fight.enemies {
        if !foe_names.contains(&e.name) {
            foe_names.push(e.name.clone());
        }
    }

    let mut el_vec: Vec<(&str, u64)> = elements_map.into_iter().collect();
    el_vec.sort_by(|a, b| b.1.cmp(&a.1));

    let duration_sec = match (fight.started_clock, fight.ended_clock) {
        (Some(s), Some(e)) => {
            let diff = if e >= s { e - s } else { (86_400_000 - s) + e };
            (diff / 1000).max(0) as u64
        }
        _ => 0,
    };

    let total_mob_count: u32 = fight.enemies.iter().map(|e| e.count).sum();

    json!({
        "id": fight.id,
        "wakfuFightId": fight.wakfu_fight_id,
        "live": fight.ended_at.is_none(),
        "startedAt": fight.started_at,
        "endedAt": fight.ended_at,
        "startedClock": fight.started_clock,
        "endedClock": fight.ended_clock,
        "durationSec": duration_sec,
        "victory": fight.victory,
        "isNew": unseen.contains(&fight.id),
        "totalDamage": total_damage,
        "observedDamage": fight.observed_damage,
        "totalHealing": total_healing,
        "totalArmor": total_armor,
        "totalXp": total_xp,
        "kills": fight.kills,
        "isBreach": fight.waves >= 3,
        "foes": foe_names,
        "foeTotals": foes.iter().map(|(n, amt)| json!({ "name": n, "damage": amt, "icon": monster_icon(n) })).collect::<Vec<_>>(),
        "enemies": fight.enemies.iter().map(|e| json!({ "name": e.name, "breedId": e.breed_id, "count": e.count, "icon": icons.monster_icon_url(e.breed_id) })).collect::<Vec<_>>(),
        "mobCount": total_mob_count,
        "waves": fight.waves,
        "challenges": fight.challenges.iter().map(|c| json!({ "name": c.name, "passed": c.passed })).collect::<Vec<_>>(),
        "elements": el_vec.iter().map(|(e, a)| json!({ "element": e, "amount": a })).collect::<Vec<_>>(),
        "fighters": fighters_json,
        "loot": fight.loot.iter().map(|(name, quantity)| {
            json!({
                "name": name,
                "quantity": quantity,
                "gfxId": icons.item_gfx_id(name),
                "icon": icons.item_icon_url(name, prefer_local, local_base),
            })
        }).collect::<Vec<_>>(),
        "kamas": fight.kamas,
    })
}

fn hits_json(hits: &[Hit]) -> Vec<Value> {
    hits.iter()
        .map(|hit| {
            json!({
                "amount": hit.amount,
                "element": canonical_element(hit.element.as_deref()),
                "target": hit.target,
                "blocked": hit.blocked,
            })
        })
        .collect()
}

fn labelled_json(list: &[(String, u64)]) -> Vec<Value> {
    list.iter()
        .map(|(label, amount)| json!({ "label": label, "amount": amount }))
        .collect()
}

fn labelled_el_json(list: &[(String, u64, Option<String>)]) -> Vec<Value> {
    list.iter()
        .map(|(label, amount, el)| {
            json!({
                "label": label,
                "amount": amount,
                "element": canonical_element(el.as_deref()),
            })
        })
        .collect()
}
