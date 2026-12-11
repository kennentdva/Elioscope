//! Session fight recorder & recap serializer.
//! Adapted from TakTik (MIT, Copyright (c) 2026 Utruna) with Elioscope enhancements:
//! - Enemy roster with exact mob counts & breed IDs from `[_FL_]`
//! - Wave counter (for Breaches / multi-wave encounters) & combat challenges
//! - Damage DoT / effect attribution (`Hemofilia`, poisons, marks) outside ally turns
//! - Hybrid Cloud/Local Ankama spell, class, and item icons

use regex::Regex;
use serde::Serialize;
use serde_json::{Value, json};
use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;

use super::farm_session::FarmSession;
use super::icons::IconCatalog;
use super::saved_fights::now_ms;

const MAX_FIGHTS: usize = 35;
const MAX_DEVOTION_NOTICES: usize = 300;
const LATE_LOOT_MS: i64 = 3000;

pub const ELEMENTS: [&str; 7] = ["Feu", "Eau", "Terre", "Air", "Neutre", "Lumière", "Stasis"];

/// The boss of a dungeon drops its chest: "Cofre de la Mazmorra Riktus de Élite".
/// The log never names the dungeon otherwise, and the screen badge can be hidden.
static DUNGEON_CHEST: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)^(?:cofre\s+de\s+la\s+mazmorra|coffre\s+du\s+donjon)\s+(.+?)\s*$|^(.+?)\s+dungeon\s+chest\s*$")
        .expect("valid regex")
});

/// Dungeon named by a chest picked up as loot, if the item is one.
pub fn dungeon_of_chest(item: &str) -> Option<String> {
    let caps = DUNGEON_CHEST.captures(item.trim())?;
    let name = caps.get(1).or_else(|| caps.get(2))?.as_str().trim();
    (!name.is_empty()).then(|| name.to_string())
}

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
    returned_seconds: Option<u32>,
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
    /// XP still missing for the next level, after this fight.
    xp_to_next: Option<u64>,
    /// Level reached, when the log announced a level-up ("total: N").
    level: Option<u32>,
}

/// Items broken into Polvo / Esquirlas, outside fights.
#[derive(Debug, Clone)]
struct BreakRecord {
    at: i64,
    objects: u64,
    resources: u64,
    items: Vec<(String, u64)>,
}

/// A pick-up seen in the last moments: it can turn out to come from breaking items.
#[derive(Debug, Clone)]
struct Pickup {
    clock: Option<i64>,
    name: String,
    quantity: u64,
    fight: Option<u64>,
}

const MAX_BREAKS: usize = 300;
/// Pick-ups this close before "you destroyed N items" are its result.
const BREAK_WINDOW_MS: i64 = 300;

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
    /// When it failed: whose turn it was and the last spell of that fighter.
    /// The log doesn't name who broke it; this is the moment it broke.
    pub turn_of: Option<String>,
    pub spell: Option<String>,
    pub ally_turn: bool,
}

/// Who was playing when a challenge broke.
#[derive(Debug, Clone, Default)]
pub struct ChallengeMoment {
    pub turn_of: Option<String>,
    pub spell: Option<String>,
    pub ally_turn: bool,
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
                returned_seconds: None,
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
    /// Active states with a level, by fighter: (fighter, state, level, source passive).
    states: Vec<(String, String, u32, Option<String>)>,
    /// Resistance changes on foes, in order: (target, element or "all", flat amount).
    resist_changes: Vec<(String, String, i64)>,
    /// Last states that ended: (fighter, state, wall-clock ms), for a short alert.
    ended_states: Vec<(String, String, i64)>,
    /// Activations of passives and effects, by fighter: (fighter, effect, count).
    procs: Vec<(String, String, u32)>,
    loot: Vec<(String, u64)>,
    consumed: Vec<ConsumedItem>,
    party: Vec<String>,
    devotion_points: u64,
    kamas: u64,
    /// Seen on screen: (in a dungeon, stasis).
    dungeon: Option<(bool, Option<u8>)>,
    /// Named by the dungeon chest in the loot.
    dungeon_name: Option<String>,
}

#[derive(Debug, Clone)]
struct ConsumedItem {
    name: String,
    quantity: u64,
    uses: u64,
}

#[derive(Serialize)]
struct DevotionNotice {
    key: String,
    at: i64,
    points: u64,
}

impl FightRecord {
    /// Still running: a failure now happened during play, not on the end screen.
    fn current_is_live(&self) -> bool {
        self.ended_at.is_none()
    }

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
    /// State → spell or passive that applied it, seen since the last take.
    learned_state_spells: Vec<(String, String)>,
    breaks: Vec<BreakRecord>,
    pickups: Vec<Pickup>,
    party: Vec<String>,
    devotion: Vec<DevotionNotice>,
    next_devotion_id: u64,
    /// Kamas, XP and gathering since the player started this session.
    pub session: FarmSession,
}

impl FightRecorder {
    /// Last spell the fighter cast in the fight in progress.
    pub fn last_spell(&self, fighter: &str) -> Option<String> {
        let fight = self.current.as_ref()?;
        let (_, record) = fight.fighters.iter().find(|(name, _)| name == fighter)?;
        record.turns.last()?.spells.last().map(|s| s.name.clone())
    }

    pub fn learn_state_spell(&mut self, state: &str, spell: &str) {
        if state != spell {
            self.learned_state_spells.push((state.to_string(), spell.to_string()));
        }
    }

    pub fn take_learned_state_spells(&mut self) -> Vec<(String, String)> {
        std::mem::take(&mut self.learned_state_spells)
    }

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
                states: Vec::new(),
                ended_states: Vec::new(),
                resist_changes: Vec::new(),
                procs: Vec::new(),
                loot: Vec::new(),
                consumed: Vec::new(),
                party: self.party.clone(),
                devotion_points: 0,
                kamas: 0,
                dungeon: None,
                dungeon_name: None,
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

    /// Breed of a fighter who was an ally in a saved fight, newest first. Used when wakfu.log
    /// stalls and no fighter list arrives (see `TurnTracker::adopt_remembered_ally`).
    pub fn past_ally(&self, name: &str) -> Option<u32> {
        self.history.iter().rev().find_map(|fight| fight.allies.get(name).copied())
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

    pub fn add_challenge(&mut self, name: &str, passed: bool, moment: ChallengeMoment) {
        let Some(fight) = self.loot_fight() else {
            return;
        };
        let failed_now = !passed && fight.current_is_live();
        if let Some(existing) = fight.challenges.iter_mut().find(|c| c.name == name) {
            existing.passed = passed;
            if failed_now && existing.turn_of.is_none() {
                existing.turn_of = moment.turn_of;
                existing.spell = moment.spell;
                existing.ally_turn = moment.ally_turn;
            }
        } else {
            let (turn_of, spell, ally_turn) = if failed_now {
                (moment.turn_of, moment.spell, moment.ally_turn)
            } else {
                (None, None, false)
            };
            fight.challenges.push(ChallengeEntry {
                name: name.to_string(),
                passed,
                turn_of,
                spell,
                ally_turn,
            });
        }
        self.changed = true;
    }

    /// A state with a level shows up or changes level on a fighter.
    pub fn set_state(&mut self, fighter: &str, state: &str, level: u32, source: Option<&str>) {
        let fight = self.fight();
        match fight.states.iter_mut().find(|(f, s, _, _)| f == fighter && s == state) {
            Some(entry) => {
                entry.2 = level;
                if source.is_some() {
                    entry.3 = source.map(str::to_string);
                }
            }
            None => fight.states.push((
                fighter.to_string(),
                state.to_string(),
                level,
                source.map(str::to_string),
            )),
        }
        self.changed = true;
    }

    pub fn end_state(&mut self, fighter: &str, state: &str) {
        if let Some(fight) = self.current.as_mut() {
            let before = fight.states.len();
            fight.states.retain(|(f, s, _, _)| !(f == fighter && s == state));
            if fight.states.len() != before {
                self.changed = true;
                fight.ended_states.push((fighter.to_string(), state.to_string(), now_ms()));
                if fight.ended_states.len() > 6 {
                    fight.ended_states.remove(0);
                }
            }
        }
    }

    /// One activation of a passive or effect for this fighter.
    pub fn add_proc(&mut self, fighter: &str, effect: &str) {
        let fight = self.fight();
        match fight.procs.iter_mut().find(|(f, e, _)| f == fighter && e == effect) {
            Some(entry) => entry.2 += 1,
            None => fight.procs.push((fighter.to_string(), effect.to_string(), 1)),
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
        // Direct only when the hit comes from the spell just cast: no tag, or the
        // tag of that spell. A beacon, glyph or trap placed earlier (Ocra's
        // `Baliza de Contacto`) is indirect even if its spell was cast this turn.
        let last = turn.spells.len().checked_sub(1);
        let spell_index = match &tags.source {
            Some(source) => last.filter(|&i| &turn.spells[i].name == source),
            None => last,
        };
        match spell_index {
            Some(index) => turn.spells[index].hits.push(hit),
            None => {
                let label = tags.source.unwrap_or_else(|| "Otros".to_string());
                add_to_el(&mut turn.others, label.clone(), amount, tags.element);
                if target_is_foe {
                    self.add_proc(fighter, &label);
                }
            }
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
        add_to_el(bucket, label.clone(), amount, tags.element);
        self.add_proc(fighter, &label);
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

    pub fn victory(&mut self, player: Option<&str>, xp: u64, levels_gained: u32, xp_to_next: Option<u64>) {
        if let Some(player) = player {
            self.session.character_xp(self.clock, player, xp, levels_gained, xp_to_next);
            self.changed = true;
        }
        if let Some(fight) = self.current.as_mut() {
            fight.victory = true;
            if let Some(player) = player {
                fight.local.insert(player.to_string());
                let rec = fight.fighter_mut(player);
                rec.xp = rec.xp.saturating_add(xp);
                rec.levels_gained = rec.levels_gained.saturating_add(levels_gained);
                if xp_to_next.is_some() {
                    rec.xp_to_next = xp_to_next;
                }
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

    pub fn returned_seconds(&mut self, name: &str, turn_id: u64, seconds: u32) {
        if let Some(fight) = &mut self.current
            && let Some(turn) = fight.fighter_mut(name).open_turn(turn_id)
            && turn.returned_seconds.is_none()
        {
            turn.returned_seconds = Some(seconds);
            self.changed = true;
        }
    }

    pub fn devotion(&mut self, points: u64) {
        if points == 0 {
            return;
        }
        if let Some(fight) = self.loot_fight() {
            fight.devotion_points = fight.devotion_points.saturating_add(points);
        } else {
            let at = now_ms();
            self.next_devotion_id += 1;
            self.devotion.push(DevotionNotice {
                key: format!("devotion:{at}:{}", self.next_devotion_id),
                at,
                points,
            });
            if self.devotion.len() > MAX_DEVOTION_NOTICES {
                self.devotion.remove(0);
            }
        }
        self.changed = true;
    }

    pub fn party_join(&mut self, name: &str) {
        if name.is_empty() || self.party.iter().any(|member| member == name) {
            return;
        }
        self.party.push(name.to_owned());
        if let Some(fight) = &mut self.current
            && !fight.party.iter().any(|member| member == name)
        {
            fight.party.push(name.to_owned());
            self.changed = true;
        }
    }

    pub fn party_leave(&mut self, name: Option<&str>) {
        match name {
            Some(name) => self.party.retain(|member| member != name),
            None => self.party.clear(),
        }
    }

    pub fn consumed(&mut self, name: &str, quantity: u64, uses: u64) {
        if name.is_empty() || (quantity == 0 && uses == 0) {
            return;
        }
        let Some(fight) = self.loot_fight() else { return };
        if let Some(item) = fight.consumed.iter_mut().find(|item| item.name == name) {
            item.quantity = item.quantity.saturating_add(quantity);
            item.uses = item.uses.saturating_add(uses);
        } else {
            fight.consumed.push(ConsumedItem { name: name.to_owned(), quantity, uses });
        }
        self.changed = true;
    }

    pub fn kamas_lost(&mut self, amount: u64) {
        self.session.kamas_lost(self.clock, amount);
        self.changed = true;
    }

    pub fn job_xp(&mut self, job: &str, xp: u64, levels: Option<u32>, to_next: Option<u64>) {
        self.session.job_xp(self.clock, job, xp, levels, to_next);
        self.changed = true;
    }

    pub fn reset_session(&mut self) {
        self.session.reset();
        self.changed = true;
    }

    pub fn loot(&mut self, item: Option<(&str, u64)>) {
        let clock = self.clock;
        if let Some((name, quantity)) = item {
            self.session.item(clock, name, quantity);
            self.changed = true;
        }
        let fight_id = self.loot_fight().map(|fight| fight.id);
        if let Some((name, quantity)) = item {
            self.remember_pickup(name, quantity, fight_id, clock);
        }
        let Some(fight) = self.loot_fight() else {
            return;
        };
        fight.victory = true;
        if let Some((name, quantity)) = item {
            add_to(&mut fight.loot, name.to_string(), quantity);
            if let Some(dungeon) = dungeon_of_chest(name) {
                let stasis = fight.dungeon.and_then(|(_, stasis)| stasis);
                fight.dungeon = Some((true, stasis));
                fight.dungeon_name = Some(dungeon);
            }
        }
        self.changed = true;
    }

    fn remember_pickup(&mut self, name: &str, quantity: u64, fight: Option<u64>, clock: Option<i64>) {
        if let Some(now) = clock {
            self.pickups.retain(|p| p.clock.is_some_and(|c| now >= c && now - c <= BREAK_WINDOW_MS));
        }
        self.pickups.push(Pickup { clock, name: name.to_string(), quantity, fight });
        if self.pickups.len() > 64 {
            self.pickups.remove(0);
        }
    }

    /// Items waiting for room in the bag (only kept if they turn out to be a break).
    pub fn waiting(&mut self, name: &str, quantity: u64) {
        let clock = self.clock;
        self.remember_pickup(name, quantity, None, clock);
    }

    /// "You destroyed N items and got M resources": the pick-ups just before are
    /// its Polvo / Esquirlas, not loot of the last fight.
    pub fn destroyed(&mut self, objects: u64, resources: u64) {
        let now = self.clock;
        let taken: Vec<Pickup> = std::mem::take(&mut self.pickups)
            .into_iter()
            .filter(|p| match (now, p.clock) {
                (Some(now), Some(c)) => now >= c && now - c <= BREAK_WINDOW_MS,
                _ => true,
            })
            .collect();
        let mut items: Vec<(String, u64)> = Vec::new();
        for pickup in &taken {
            add_to(&mut items, pickup.name.clone(), pickup.quantity);
            let Some(id) = pickup.fight else { continue };
            let fight = self.current.iter_mut().chain(self.history.iter_mut()).find(|f| f.id == id);
            if let Some(fight) = fight {
                if let Some(index) = fight.loot.iter().position(|(n, _)| *n == pickup.name) {
                    let left = fight.loot[index].1.saturating_sub(pickup.quantity);
                    if left == 0 {
                        fight.loot.remove(index);
                    } else {
                        fight.loot[index].1 = left;
                    }
                }
            }
        }
        self.breaks.push(BreakRecord { at: now_ms(), objects, resources, items });
        if self.breaks.len() > MAX_BREAKS {
            self.breaks.remove(0);
        }
        self.changed = true;
    }

    /// "X gained a level (total: N)": arrives with the end of the fight.
    pub fn level_total(&mut self, name: &str, level: u32) {
        let clock = self.clock;
        let fight = match self.current.as_mut() {
            Some(fight) => Some(fight),
            None => self.history.last_mut().filter(|last| match (clock, last.ended_clock) {
                (Some(now), Some(ended)) => now >= ended && now - ended <= 10_000,
                _ => false,
            }),
        };
        if let Some(fight) = fight {
            let rec = fight.fighter_mut(name);
            rec.level = Some(rec.level.map_or(level, |known| known.max(level)));
            self.changed = true;
        }
    }

    pub fn kamas(&mut self, amount: u64) {
        self.session.kamas_won(self.clock, amount);
        self.changed = true;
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
            && fight.consumed.is_empty()
            && fight.devotion_points == 0
            && fight
                .fighters
                .iter()
                .all(|(_, f)| f.turns.is_empty() && f.damage_outside.is_empty())
        {
            return;
        }
        fight.ended_at = Some(now_ms());
        fight.ended_clock = clock.or(fight.ended_clock);
        if fight.victory || !fight.fighters.is_empty() {
            self.session.fight_done(fight.ended_clock);
        }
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
        self.party.clear();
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
    pub fn resist_change(&mut self, target: &str, element: &str, amount: i64) {
        let fight = self.fight();
        fight.resist_changes.push((target.to_string(), element.to_string(), amount));
        self.changed = true;
    }

    /// Damage the allies did to this foe (by name) in the fight in progress.
    pub fn foe_damage(&self, name: &str) -> u64 {
        self.current.as_ref().and_then(|f| f.foes.get(name).copied()).unwrap_or(0)
    }

    /// How many resistance changes the fight in progress has, to apply only later ones.
    pub fn resist_change_count(&self) -> usize {
        self.current.as_ref().map_or(0, |f| f.resist_changes.len())
    }

    /// Records the dungeon badge read on screen. A "no badge" read never hides an
    /// earlier "in a dungeon" (the badge can be covered for a moment).
    pub fn set_dungeon(&mut self, id: u64, in_dungeon: bool, stasis: Option<u8>) -> bool {
        let fight = self
            .current
            .iter_mut()
            .chain(self.history.iter_mut())
            .find(|fight| fight.id == id);
        let Some(fight) = fight else { return false };
        let next = match fight.dungeon {
            Some((true, known)) if !in_dungeon => (true, known),
            Some((true, known)) => (true, stasis.or(known)),
            _ => (in_dungeon, stasis),
        };
        if fight.dungeon == Some(next) {
            return false;
        }
        fight.dungeon = Some(next);
        self.changed = true;
        true
    }

    /// True when the fight was already seen inside a dungeon.
    pub fn in_dungeon(&self, id: u64) -> bool {
        self.current
            .iter()
            .chain(self.history.iter())
            .any(|fight| fight.id == id && matches!(fight.dungeon, Some((true, _))))
    }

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
        let breaks: Vec<Value> = self
            .breaks
            .iter()
            .rev()
            .map(|b| json!({
                "at": b.at,
                "objects": b.objects,
                "resources": b.resources,
                "items": b.items.iter().map(|(name, quantity)| json!({
                    "name": name,
                    "quantity": quantity,
                    "icon": icons.item_icon_url(name, prefer_local, local_base),
                })).collect::<Vec<_>>(),
            }))
            .collect();
        let mut session = self.session.to_json();
        if let Some(items) = session["items"].as_array_mut() {
            for item in items {
                let icon = item["name"].as_str().and_then(|name| icons.item_icon_url(name, prefer_local, local_base));
                item["icon"] = json!(icon);
            }
        }
        json!({ "fights": fights, "breaks": breaks, "devotion": self.devotion, "session": session })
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
            Some(id) => icons.portrait_url(id, name, local_base),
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
        // Passives and effects: how many times each fired and the damage it did.
        let mut effects: Vec<(String, u32, u64)> = fight
            .procs
            .iter()
            .filter(|(f, _, _)| f == name)
            .map(|(_, e, n)| (e.clone(), *n, 0))
            .collect();
        for (label, amount, _) in record
            .turns
            .iter()
            .flat_map(|t| &t.others)
            .chain(&record.damage_outside)
        {
            match effects.iter_mut().find(|(e, _, _)| e == label) {
                Some(entry) => entry.2 += amount,
                None => effects.push((label.clone(), 0, *amount)),
            }
        }
        effects.sort_by(|a, b| b.2.cmp(&a.2).then(b.1.cmp(&a.1)));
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

        let (seconds, turns) = record.turns.iter().filter_map(|turn| turn.returned_seconds)
            .fold((0u64, 0u32), |(sum, count), value| (sum + u64::from(value), count + 1));
        fighters_json.push(json!({
            "name": name,
            "isAlly": is_ally,
            "local": fight.local.contains(name),
            "breedId": breed_id,
            "classKey": class_key,
            "classIcon": class_icon,
            "portrait": portrait,
            "female": icons.is_female(name),
            "damage": f_damage,
            "healing": f_healing,
            "armor": f_armor,
            "taken": record.taken,
            "kills": record.kills,
            "xp": record.xp,
            "levelsGained": record.levels_gained,
            "xpToNext": record.xp_to_next,
            "level": record.level,
            "turnPace": (turns > 0).then(|| json!({ "seconds": seconds, "turns": turns })),
            "lastTurnDamage": lt_damage,
            "lastTurnDirect": record.turns.last().map_or(0, TurnRecord::direct),
            "lastTurnIndirect": record.turns.last().map_or(0, TurnRecord::indirect),
            "prevTurnDirect": prev_turn.map_or(0, TurnRecord::direct),
            "prevTurnIndirect": prev_turn.map_or(0, TurnRecord::indirect),
            "prevTurnDamage": prev_turn.map_or(0, |t| t.direct() + t.indirect()),
            "effects": effects.iter().map(|(e, n, d)| json!({
                "name": e,
                "count": n,
                "damage": d,
                "description": effect_description(icons, fight, name, e),
                "icon": icons.effect_icon_url(breed_id, e, prefer_local, local_base),
            })).collect::<Vec<_>>(),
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
                "portrait": icons.portrait_url(breed_id, ally_name, local_base),
                "female": icons.is_female(ally_name),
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
        "allyCount": fight.allies.len(),
        "totalHealing": total_healing,
        "totalArmor": total_armor,
        "totalXp": total_xp,
        "kills": fight.kills,
        "isBreach": fight.waves >= 3,
        "foes": foe_names,
        "foeTotals": foes.iter().map(|(n, amt)| json!({ "name": n, "damage": amt, "icon": monster_icon(n) })).collect::<Vec<_>>(),
        "enemies": fight.enemies.iter().map(|e| json!({ "name": e.name, "breedId": e.breed_id, "count": e.count, "icon": icons.monster_icon_url(e.breed_id) })).collect::<Vec<_>>(),
        "resistChanges": fight.resist_changes.iter().map(|(t, e, a)| json!({ "target": t, "element": e, "amount": a })).collect::<Vec<_>>(),
        "endedStates": fight.ended_states.iter().map(|(f, s, at)| json!({
            "fighter": f,
            "isAlly": fight.allies.contains_key(f),
            "name": s,
            "at": at,
        })).collect::<Vec<_>>(),
        "states": fight.states.iter().map(|(f, s, level, source)| json!({
            "fighter": f,
            "isAlly": fight.allies.contains_key(f),
            "name": s,
            "level": level,
            "source": source,
            "description": icons.state_description(s),
            // Game state icon, else a spell with that name, else the passive or
            // spell that applied it (from the line, or learned from earlier fights).
            "icon": icons.state_icon_url(s, local_base)
                .or_else(|| icons.effect_icon_url(fight.allies.get(f).copied(), s, prefer_local, local_base))
                .or_else(|| source.as_deref().and_then(|src| icons.effect_icon_url(None, src, prefer_local, local_base)))
                .or_else(|| icons.learned_state_spell(s).and_then(|src| icons.effect_icon_url(None, &src, prefer_local, local_base))),
        })).collect::<Vec<_>>(),
        "mobCount": total_mob_count,
        "waves": fight.waves,
        "challenges": fight.challenges.iter().map(|c| json!({
            "name": c.name,
            "passed": c.passed,
            "turnOf": c.turn_of,
            "spell": c.spell,
            "allyTurn": c.ally_turn,
        })).collect::<Vec<_>>(),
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
        "consumed": fight.consumed.iter().map(|item| json!({
            "name": item.name,
            "quantity": item.quantity,
            "uses": item.uses,
            "icon": icons.item_icon_url(&item.name, prefer_local, local_base),
        })).collect::<Vec<_>>(),
        "party": fight.party,
        "devotionPoints": fight.devotion_points,
        "kamas": fight.kamas,
        "dungeon": fight.dungeon.map(|(in_dungeon, stasis)| json!({"inDungeon": in_dungeon, "stasis": stasis, "name": fight.dungeon_name})),
    })
}

/// Text for a passive or effect: its own description, or for a state, which
/// passive or spell puts it and what that one does. Wakfu's public data has no
/// text for class states (Afiladura, Precisión…), only for the spells.
fn effect_description(icons: &IconCatalog, fight: &FightRecord, fighter: &str, label: &str) -> Option<String> {
    let bare = label.split(" (").next().unwrap_or(label).trim();
    if let Some(text) = icons.spell_description(label).or_else(|| icons.spell_description(bare)) {
        return Some(text.to_string());
    }
    let source = fight
        .states
        .iter()
        .find(|(f, state, _, source)| f == fighter && state == bare && source.is_some())
        .and_then(|(_, _, level, source)| source.clone().map(|s| (s, *level)))
        .or_else(|| {
            fight
                .states
                .iter()
                .find(|(_, state, _, source)| state == bare && source.is_some())
                .and_then(|(_, _, level, source)| source.clone().map(|s| (s, *level)))
        });
    let (source, level) = source?;
    let mut text = format!("Estado de nivel {level}, lo activa {source}.");
    if let Some(desc) = icons.spell_description(&source) {
        text.push(' ');
        text.push_str(desc);
    }
    Some(text)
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
